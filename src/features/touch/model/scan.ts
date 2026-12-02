import type { Point } from "../../../shared/types";
import type { InputKind, TraceSample } from "./types";
import {
  DETOUR_MIN_DEVIATION,
  JUNCTION_RADIUS,
  MAX_PULSE_HZ,
  buildSignature,
  junctionAt,
  phaseCoordinate,
  type TactileField,
} from "./field";
import type {
  AnomalyVerdict,
  Beat,
  BeatKind,
  Contact,
  GapMark,
  ScanResult,
  ScanStats,
} from "./types";

export interface ScanOptions {
  /** 读图尺度：输出读格间距 = period * scale（默认 1 = 原生纹距） */
  scale?: number;
  /** 单输出通道有限脉冲速率上限 */
  capHz?: number;
  /** interpolate：沿线段解析求交（实时探扫默认，不丢交叉）；point：仅在采样点判接触（复现掉采样） */
  detector?: "interpolate" | "point";
  /** point 检测器认为“压在条纹上”的半宽（字段单位） */
  ridgeHalfWidth?: number;
  input?: InputKind;
}

export interface ProcessDelta {
  contacts: Contact[];
  beats: Beat[];
  verdicts: AnomalyVerdict[];
}

interface TimedEvent {
  t: number;
  order: number;
  build: (seq: number) => Contact;
}

const TICK: { strength: number; durMs: number; freq: number } = {
  strength: 0.6,
  durMs: 12,
  freq: 1560,
};
const EDGE: { strength: number; durMs: number; freq: number } = {
  strength: 0.92,
  durMs: 22,
  freq: 2140,
};
const JUNCTION_BEAT: { strength: number; durMs: number; freq: number } = {
  strength: 1,
  durMs: 46,
  freq: 920,
};

/** 把折线按固定弧长步长重采样为带时间戳的探扫样本 */
export function resamplePath(
  path: Point[],
  step: number,
  speed: number,
  startT = 0,
  input?: InputKind,
): TraceSample[] {
  const out: TraceSample[] = [];
  if (path.length === 0) return out;
  out.push({ ...path[0], t: startT, input });
  let traveled = 0;
  let target = step;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    const segStart = traveled;
    const segEnd = traveled + segLen;
    while (segLen > 1e-9 && target <= segEnd + 1e-9) {
      const u = Math.min(1, Math.max(0, (target - segStart) / segLen));
      out.push({
        x: a.x + (b.x - a.x) * u,
        y: a.y + (b.y - a.y) * u,
        t: startT + (target / speed) * 1000,
        input,
      });
      target += step;
    }
    traveled = segEnd;
  }
  const last = path[path.length - 1];
  const tail = out[out.length - 1];
  if (Math.hypot(tail.x - last.x, tail.y - last.y) > 0.5) {
    out.push({ ...last, t: startT + (traveled / speed) * 1000, input });
  }
  return out;
}

/** 沿规范扫线生成匀速直线样本（两种手速核对用） */
export function straightLaneSamples(
  field: TactileField,
  speed: number,
  opts: { from?: number; to?: number; step?: number; startT?: number; input?: InputKind } = {},
): TraceSample[] {
  const from = opts.from ?? field.xRange[0] + 4;
  const to = opts.to ?? field.xRange[1] - 4;
  return resamplePath(
    [
      { x: from, y: field.laneY },
      { x: to, y: field.laneY },
    ],
    opts.step ?? 2,
    speed,
    opts.startT ?? 0,
    opts.input,
  );
}

/**
 * 增量探扫处理器：一个笔画（一次按下到抬起 / 一组按住的方向键）一个实例。
 * 实时输入逐样本调用 addSample；核对脚本用 scanTrace 一次喂入。
 */
export class TraceProcessor {
  readonly field: TactileField;
  private scale: number;
  private readonly minBeatGapMs: number;
  private readonly detector: "interpolate" | "point";
  private readonly ridgeHalfWidth: number;
  readonly input?: InputKind;

  contacts: Contact[] = [];
  beats: Beat[] = [];
  verdicts: AnomalyVerdict[] = [];
  samples: TraceSample[] = [];
  structuralMarks: GapMark[] = [];

  private nextSeq = 0;
  private nextBeatId = 0;
  private verdictSeq = 0;
  private prevSample: TraceSample | null = null;
  private lastEmittedBeat: Beat | null = null;
  private nextTickS: number | null = null;
  private coalesced = 0;
  private pathLength = 0;
  private peakSpeed = 0;
  private ridgeCrossings = 0;
  private edgeContacts = 0;
  private seenRidge = new Map<number, { contact: Contact; s: number }>();
  private firedJunctions = new Set<string>();
  private openBand: { contact: Contact; p: Point } | null = null;

  constructor(field: TactileField, options: ScanOptions = {}) {
    this.field = field;
    this.scale = Math.max(0.25, options.scale ?? 1);
    const capHz = options.capHz ?? MAX_PULSE_HZ;
    this.minBeatGapMs = 1000 / capHz;
    this.detector = options.detector ?? "interpolate";
    this.ridgeHalfWidth = options.ridgeHalfWidth ?? 1.4;
    this.input = options.input;
  }

  setScale(scale: number) {
    this.scale = Math.max(0.25, scale);
    // 尺度改变后重新对齐读格游标，避免跨尺度的旧相位污染
    this.nextTickS = null;
  }

  addSample(sample: TraceSample): ProcessDelta {
    const delta: ProcessDelta = { contacts: [], beats: [], verdicts: [] };
    const sampleWithInput = this.input ? { ...sample, input: sample.input ?? this.input } : sample;
    this.samples.push(sampleWithInput);
    const prev = this.prevSample;
    this.prevSample = sampleWithInput;
    if (!prev) return delta;
    const dtMs = Math.max(0, sampleWithInput.t - prev.t);
    const dist = Math.hypot(sampleWithInput.x - prev.x, sampleWithInput.y - prev.y);
    this.pathLength += dist;
    if (dtMs > 0) this.peakSpeed = Math.max(this.peakSpeed, dist / (dtMs / 1000));

    const events: TimedEvent[] = [];
    if (this.detector === "interpolate") {
      this.collectRidgeCrossings(prev, sampleWithInput, events);
    } else {
      this.collectPointRidge(sampleWithInput, events);
    }
    this.collectMaskTransitions(prev, sampleWithInput, events);
    events.sort((a, b) => a.t - b.t || a.order - b.order);

    for (const ev of events) {
      const contact = ev.build(this.nextSeq++);
      this.contacts.push(contact);
      delta.contacts.push(contact);
      this.processContact(contact, delta);
    }
    return delta;
  }

  /** 解析求交：线段与条纹格线 s = k·period 的全部交点（半开区间，边界不重复） */
  private collectRidgeCrossings(a: TraceSample, b: TraceSample, events: TimedEvent[]) {
    const p = this.field.period;
    const sa = phaseCoordinate(this.field, a);
    const sb = phaseCoordinate(this.field, b);
    const ds = sb - sa;
    if (Math.abs(ds) < 1e-9) return;
    const kMin = Math.floor(Math.min(sa, sb) / p) - 1;
    const kMax = Math.ceil(Math.max(sa, sb) / p) + 1;
    let order = 0;
    for (let k = kMin; k <= kMax; k++) {
      const target = k * p;
      let u: number;
      if (ds > 0) {
        if (!(sa < target && target <= sb)) continue;
        u = (target - sa) / ds;
      } else {
        if (!(sb <= target && target < sa)) continue;
        u = (target - sa) / ds;
      }
      if (u < 0 || u > 1) continue;
      const t = a.t + (b.t - a.t) * u;
      const point = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
      this.ridgeCrossings++;
      const inside = this.field.mask(point);
      const orderRef = order++;
      events.push({
        t,
        order: orderRef,
        build: (seq) => ({
          seq,
          t,
          x: point.x,
          y: point.y,
          kind: "ridge",
          ridgeIndex: k,
          refId: `ridge-${k}`,
          suppressed: inside,
        }),
      });
    }
  }

  /** 采样点检测器：仅当样本点落在条纹邻域才记录（稀疏采样会漏掉夹在样本间的条纹） */
  private collectPointRidge(s: TraceSample, events: TimedEvent[]) {
    const p = this.field.period;
    const sv = phaseCoordinate(this.field, s);
    const k = Math.round(sv / p);
    const d = Math.abs(sv - k * p);
    if (d > this.ridgeHalfWidth) return;
    const last = this.contacts[this.contacts.length - 1];
    if (last?.kind === "ridge" && last.ridgeIndex === k) return;
    this.ridgeCrossings++;
    const inside = this.field.mask(s);
    events.push({
      t: s.t,
      order: 0,
      build: (seq) => ({
        seq,
        t: s.t,
        x: s.x,
        y: s.y,
        kind: "ridge",
        ridgeIndex: k,
        refId: `ridge-${k}`,
        suppressed: inside,
      }),
    });
  }

  /** 沿线段步进查找遮罩（符号粗带）进出边缘，二分 refinement */
  private collectMaskTransitions(a: TraceSample, b: TraceSample, events: TimedEvent[]) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-9) return;
    const steps = Math.max(1, Math.ceil(len / 1.1));
    let prevU = 0;
    let prevIn = this.field.mask(a);
    let order = 1000;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const p = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
      const inNow = this.field.mask(p);
      if (inNow !== prevIn) {
        let lo = prevU;
        let hi = u;
        for (let it = 0; it < 6; it++) {
          const mid = (lo + hi) / 2;
          const mp = { x: a.x + (b.x - a.x) * mid, y: a.y + (b.y - a.y) * mid };
          if (this.field.mask(mp) === prevIn) lo = mid;
          else hi = mid;
        }
        const uEdge = (lo + hi) / 2;
        const edgePoint = {
          x: a.x + (b.x - a.x) * uEdge,
          y: a.y + (b.y - a.y) * uEdge,
        };
        const t = a.t + (b.t - a.t) * uEdge;
        const side: "enter" | "exit" = inNow ? "enter" : "exit";
        this.edgeContacts++;
        const junction = junctionAt(this.field, edgePoint);
        events.push({
          t,
          order: order++,
          build: (seq) => ({
            seq,
            t,
            x: edgePoint.x,
            y: edgePoint.y,
            kind: junction ? "junction" : "band-edge",
            refId: this.field.fakePatch?.id ?? `${this.field.glyph}-band`,
            edge: side,
          }),
        });
      }
      prevU = u;
      prevIn = inNow;
    }
  }

  private processContact(contact: Contact, delta: ProcessDelta) {
    const junction = junctionAt(this.field, contact);
    let junctionBeatEmitted = false;
    if (junction && !this.firedJunctions.has(junction.id)) {
      this.firedJunctions.add(junction.id);
      const verdict = this.makeVerdict("intersection", contact, [contact.seq], {
        sameRef: junction.id,
      });
      contact.verdict = "intersection";
      delta.verdicts.push(verdict);
      this.verdicts.push(verdict);
      this.emitBeat(contact.t, "junction", JUNCTION_BEAT, delta);
      junctionBeatEmitted = true;
    }
    if (contact.kind === "ridge") {
      this.handleRidge(contact, delta);
      return;
    }
    // 粗带边缘 / 交会边缘
    if (!junctionBeatEmitted) {
      this.emitBeat(
        contact.t,
        contact.kind === "junction" ? "junction" : "edge",
        contact.kind === "junction" ? JUNCTION_BEAT : EDGE,
        delta,
      );
    }
    if (contact.edge === "enter") {
      this.openBand = { contact, p: { x: contact.x, y: contact.y } };
    } else if (contact.edge === "exit") {
      this.closeBand(contact, delta);
    }
  }

  private handleRidge(contact: Contact, delta: ProcessDelta) {
    const k = contact.ridgeIndex ?? 0;
    const seen = this.seenRidge.get(k);
    if (seen) {
      // 同一条纹被接触两次：检查两次之间路径相对纹线的横向偏离
      const deviation = this.pathDeviationBetween(seen.contact.t, contact.t, k);
      if (deviation >= DETOUR_MIN_DEVIATION) {
        const verdict = this.makeVerdict(
          "detour-double",
          contact,
          [seen.contact.seq, contact.seq],
          { deviation, sameRef: contact.refId },
        );
        seen.contact.verdict = "detour-double";
        contact.verdict = "detour-double";
        delta.verdicts.push(verdict);
        this.verdicts.push(verdict);
      }
    } else {
      this.seenRidge.set(k, { contact, s: k * this.field.period });
    }

    if (contact.suppressed) return; // 粗带内部的细条纹不产生节奏拍
    this.planTick(contact, delta);

    // 规则纹格中的单拍空洞：缺少恰好一个条纹序号，且该处无结构带
    const prevTick = [...this.contacts]
      .reverse()
      .find((c) => c.kind === "ridge" && !c.suppressed && c.seq < contact.seq);
    if (prevTick && prevTick.ridgeIndex !== undefined && contact.ridgeIndex !== undefined) {
      const gap = contact.ridgeIndex - prevTick.ridgeIndex;
      if (gap >= 2) {
        const mid = { x: (prevTick.x + contact.x) / 2, y: (prevTick.y + contact.y) / 2 };
        const structural = this.field.mask(mid) || this.openBand !== null;
        const coarse = this.detector === "point" || this.coarseSamples();
        if (!structural) {
          const verdict = this.makeVerdict(
            "sample-drop",
            contact,
            [prevTick.seq, contact.seq],
            { missingBeats: gap - 1, coarseSampling: coarse },
          );
          prevTick.verdict = "sample-drop";
          contact.verdict = "sample-drop";
          delta.verdicts.push(verdict);
          this.verdicts.push(verdict);
        }
      }
    }
  }

  /** 两次接触之间的采样折线相对同一条纹线的最大法向偏离 */
  private pathDeviationBetween(t0: number, t1: number, k: number) {
    const target = k * this.field.period;
    let maxDev = 0;
    for (const s of this.samples) {
      if (s.t < t0 || s.t > t1) continue;
      maxDev = Math.max(maxDev, Math.abs(phaseCoordinate(this.field, s) - target));
    }
    return maxDev;
  }

  private coarseSamples() {
    if (this.samples.length < 4) return false;
    let seg = 0;
    let n = 0;
    for (let i = 1; i < this.samples.length; i++) {
      const a = this.samples[i - 1];
      const b = this.samples[i];
      if (b.t - a.t > 0) {
        seg += Math.hypot(b.x - a.x, b.y - a.y);
        n++;
      }
    }
    return n > 0 && seg / n > this.field.period * 0.45;
  }

  /** 读图尺度格网：输出拍间距 = period * scale（单调折算，顺序不变） */
  private planTick(contact: Contact, delta: ProcessDelta) {
    const s = phaseCoordinate(this.field, contact);
    if (this.nextTickS === null) this.nextTickS = s;
    if (s + 1e-6 < this.nextTickS) return;
    this.nextTickS = s + this.field.period * this.scale;
    this.emitBeat(contact.t, "tick", TICK, delta);
  }

  private emitBeat(
    t: number,
    kind: BeatKind,
    preset: { strength: number; durMs: number; freq: number },
    delta: ProcessDelta,
  ) {
    const beat: Beat = {
      id: this.nextBeatId++,
      t,
      kind,
      strength: preset.strength,
      durMs: preset.durMs,
      freq: preset.freq,
    };
    // 有限脉冲速率：相邻输出拍最小间隔，过密则合并到上一拍（不改变先后顺序）
    const last = this.lastEmittedBeat;
    if (last && beat.t - last.t < this.minBeatGapMs - 0.5) {
      last.coalesced = (last.coalesced ?? 0) + 1;
      last.strength = Math.min(1, last.strength + 0.15);
      last.durMs = Math.max(last.durMs, beat.durMs);
      if (kind !== "tick") {
        last.kind = kind;
        last.freq = preset.freq;
      }
      this.coalesced++;
      return;
    }
    this.beats.push(beat);
    this.lastEmittedBeat = beat;
    delta.beats.push(beat);
  }

  private closeBand(exit: Contact, delta: ProcessDelta) {
    const open = this.openBand;
    this.openBand = null;
    const enterP = open?.p ?? { x: exit.x, y: exit.y };
    const width = Math.hypot(exit.x - enterP.x, exit.y - enterP.y);
    const periods = width / this.field.period;
    const center = { x: (exit.x + enterP.x) / 2, y: (exit.y + enterP.y) / 2 };
    const matched = this.field.canonical.marks.find(
      (m) =>
        Math.abs(m.y - this.field.laneY) <= JUNCTION_RADIUS + 4 &&
        center.x >= m.x0 - 4 &&
        center.x <= m.x1 + 4,
    );
    const mark: GapMark = {
      id: matched?.id ?? `trace-mark-${this.structuralMarks.length}`,
      order: this.structuralMarks.length,
      x0: Math.min(enterP.x, exit.x),
      x1: Math.max(enterP.x, exit.x),
      y: center.y,
      width,
      periods,
    };
    this.structuralMarks.push(mark);
    const verdict = this.makeVerdict(
      "true-gap",
      exit,
      open ? [open.contact.seq, exit.seq] : [exit.seq],
      { gapPeriods: periods },
    );
    verdict.featureId = mark.id;
    exit.verdict = "true-gap";
    if (open) open.contact.verdict = "true-gap";
    delta.verdicts.push(verdict);
    this.verdicts.push(verdict);
  }

  private makeVerdict(
    cls: AnomalyVerdict["cls"],
    at: Contact,
    contactSeqs: number[],
    evidence: AnomalyVerdict["evidence"],
  ): AnomalyVerdict {
    const id = `v-${this.verdictSeq++}`;
    const titles: Record<AnomalyVerdict["cls"], { title: string; detail: string }> = {
      "true-gap": {
        title: "真缺口 · 条纹中断",
        detail: `一处真实条纹中断，跨度约 ${(evidence.gapPeriods ?? 0).toFixed(1)} 个纹距；同一位置重复扫查稳定复现。`,
      },
      "sample-drop": {
        title: "掉了一次采样",
        detail:
          "规则纹格中恰好少 1 个脉冲（约 1 个纹距），纹线本身连续；放慢手速、增大采样密度或调小尺度可恢复。",
      },
      "detour-double": {
        title: "绕侧 · 两次接触",
        detail: `同一条纹被接触两次，路径横向偏离 ${(evidence.deviation ?? 0).toFixed(0)} 单位；判为从旁边绕行，不计为新缺口。`,
      },
      intersection: {
        title: "两带交会",
        detail: "两条粗带在此交会，接触区加宽；节奏以加重长拍提示。",
      },
    };
    const text = titles[cls];
    return {
      id,
      cls,
      t: at.t,
      x: at.x,
      y: at.y,
      title: text.title,
      detail: text.detail,
      contactSeqs,
      evidence,
    };
  }

  finish(): ScanResult {
    const durationMs =
      this.samples.length > 1 ? this.samples[this.samples.length - 1].t - this.samples[0].t : 0;
    const sec = durationMs / 1000;
    const stats: ScanStats = {
      samples: this.samples.length,
      pathLength: this.pathLength,
      durationMs,
      ridgeCrossings: this.ridgeCrossings,
      edgeContacts: this.edgeContacts,
      boundaryContacts: this.ridgeCrossings + this.edgeContacts,
      nativeRateHz: sec > 0 ? this.ridgeCrossings / sec : 0,
      outputRateHz: sec > 0 ? this.beats.length / sec : 0,
      peakSpeed: this.peakSpeed,
      coalesced: this.coalesced,
    };
    const signature = buildSignature(
      this.field.glyph,
      this.field.laneY,
      this.structuralMarks,
      this.field.xRange[0] + 4,
      this.field.xRange[1] - 4,
    );
    return {
      contacts: this.contacts,
      beats: this.beats,
      verdicts: this.verdicts,
      signature,
      stats,
    };
  }
}

/** 一次性扫描整条轨迹（核对脚本 / 自动核对使用） */
export function scanTrace(
  samples: TraceSample[],
  field: TactileField,
  options: ScanOptions = {},
): ScanResult {
  const processor = new TraceProcessor(field, options);
  for (const sample of samples) processor.addSample(sample);
  return processor.finish();
}

/** 供 UI 把判定类别映射为中文短标签 */
export const VERDICT_LABEL: Record<AnomalyVerdict["cls"], string> = {
  "true-gap": "真缺口",
  "sample-drop": "采样丢失",
  "detour-double": "绕侧双触",
  intersection: "两带交会",
};

export { JUNCTION_RADIUS };
