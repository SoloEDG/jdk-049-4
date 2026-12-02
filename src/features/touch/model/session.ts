import type { Room, SymbolName } from "../../../shared/types";
import {
  MIN_BOUNDARY_CONTACTS,
  MIN_PATH_LENGTH,
  createTactileField,
  type TactileField,
} from "./field";
import { compareSignatures, type SignatureCompare } from "./signature";
import { TraceProcessor, type ProcessDelta, type ScanOptions } from "./scan";
import type {
  AnomalyVerdict,
  Beat,
  Contact,
  GapSignature,
  InputKind,
  ScanStats,
  TraceSample,
  TouchRecord,
} from "./types";

export interface SessionSnapshot {
  stats: ScanStats;
  boundaryContacts: number;
  pathLength: number;
  match: SignatureCompare;
  signature: GapSignature;
  inputKinds: InputKind[];
  verdictCount: number;
}

/**
 * 一次完整的触探记录会话：可包含多个笔画（鼠标拖动 / 触屏滑动 / 键盘按住）。
 * 真实输入逐样本进入；只有实际跨过边界才会累积 contact。
 */
export class TouchScanSession {
  readonly roomId: string;
  readonly glyph: SymbolName;
  readonly field: TactileField;
  scale: number;
  readonly inputKinds = new Set<InputKind>();

  private current: TraceProcessor | null = null;
  private strokeResults: ReturnType<TraceProcessor["finish"]>[] = [];
  private allContacts: Contact[] = [];
  private allVerdicts: AnomalyVerdict[] = [];
  private allBeats: Beat[] = [];
  private totalPathLength = 0;
  private totalDurationMs = 0;
  private totalSamples = 0;
  private totalRidge = 0;
  private totalEdge = 0;
  private totalCoalesced = 0;
  private peakSpeed = 0;
  private createdAt = Date.now();

  constructor(room: Room, scale = 1, options: ScanOptions = {}) {
    this.roomId = room.id;
    this.glyph = room.glyph;
    this.field = createTactileField(room);
    this.scale = scale;
    this.scanOptions = options;
  }

  private scanOptions: ScanOptions;

  beginStroke(input: InputKind) {
    this.inputKinds.add(input);
    this.current = new TraceProcessor(this.field, {
      ...this.scanOptions,
      scale: this.scale,
      input,
    });
  }

  /** 若尚未开始笔画（例如鼠标悬停探扫），用样本自带输入自动开笔 */
  addSample(sample: TraceSample): ProcessDelta | null {
    if (!this.current) {
      this.beginStroke(sample.input ?? "pointer-mouse");
    }
    const delta = this.current!.addSample(sample);
    for (const c of delta.contacts) this.allContacts.push(c);
    for (const v of delta.verdicts) this.allVerdicts.push(v);
    for (const b of delta.beats) this.allBeats.push(b);
    return delta;
  }

  endStroke() {
    if (!this.current) return;
    const result = this.current.finish();
    this.strokeResults.push(result);
    this.totalPathLength += result.stats.pathLength;
    this.totalDurationMs += result.stats.durationMs;
    this.totalSamples += result.stats.samples;
    this.totalRidge += result.stats.ridgeCrossings;
    this.totalEdge += result.stats.edgeContacts;
    this.totalCoalesced += result.stats.coalesced;
    this.peakSpeed = Math.max(this.peakSpeed, result.stats.peakSpeed);
    this.current = null;
  }

  setScale(scale: number) {
    this.scale = scale;
    this.current?.setScale(scale);
  }

  reset() {
    this.current = null;
    this.strokeResults = [];
    this.allContacts = [];
    this.allVerdicts = [];
    this.allBeats = [];
    this.totalPathLength = 0;
    this.totalDurationMs = 0;
    this.totalSamples = 0;
    this.totalRidge = 0;
    this.totalEdge = 0;
    this.totalCoalesced = 0;
    this.peakSpeed = 0;
    this.createdAt = Date.now();
  }

  /** 选择最能代表本室印纹的一笔签名：优先顺序匹配的笔画 */
  private bestSignatureAndMatch(): { signature: GapSignature; match: SignatureCompare } {
    const candidates: GapSignature[] = this.strokeResults.map((r) => r.signature);
    if (this.current) candidates.push(this.current.finish().signature);
    let best: { signature: GapSignature; match: SignatureCompare } | null = null;
    for (const sig of candidates) {
      const match = compareSignatures(sig, this.field.canonical);
      if (match.match) return { signature: sig, match };
      if (!best || sig.marks.length > best.signature.marks.length) {
        best = { signature: sig, match };
      }
    }
    return best ?? {
      signature: this.field.canonical,
      match: compareSignatures(this.field.canonical, this.field.canonical),
    };
  }

  snapshot(): SessionSnapshot {
    const { signature, match } = this.bestSignatureAndMatch();
    const live = this.current?.finish().stats;
    const boundaryContacts = this.allContacts.length;
    const stats: ScanStats = {
      samples: this.totalSamples + (live?.samples ?? 0),
      pathLength: this.totalPathLength + (live?.pathLength ?? 0),
      durationMs: this.totalDurationMs + (live?.durationMs ?? 0),
      ridgeCrossings: this.totalRidge + (live?.ridgeCrossings ?? 0),
      edgeContacts: this.totalEdge + (live?.edgeContacts ?? 0),
      boundaryContacts,
      nativeRateHz: 0,
      outputRateHz: 0,
      peakSpeed: Math.max(this.peakSpeed, live?.peakSpeed ?? 0),
      coalesced: this.totalCoalesced + (live?.coalesced ?? 0),
    };
    const sec = stats.durationMs / 1000;
    stats.nativeRateHz = sec > 0 ? stats.ridgeCrossings / sec : 0;
    stats.outputRateHz = sec > 0 ? this.allBeats.length / sec : 0;
    return {
      stats,
      boundaryContacts: stats.boundaryContacts,
      pathLength: stats.pathLength,
      match,
      signature,
      inputKinds: [...this.inputKinds],
      verdictCount: this.allVerdicts.length,
    };
  }

  get verdicts(): AnomalyVerdict[] {
    return this.allVerdicts;
  }

  get beats(): Beat[] {
    return this.allBeats;
  }

  toRecord(outputs: { haptic: boolean; audio: boolean }): TouchRecord {
    const snap = this.snapshot();
    const sufficient =
      snap.boundaryContacts >= MIN_BOUNDARY_CONTACTS &&
      snap.pathLength >= MIN_PATH_LENGTH;
    return {
      roomId: this.roomId,
      glyph: this.glyph,
      createdAt: this.createdAt,
      inputKinds: [...this.inputKinds],
      scale: this.scale,
      haptic: outputs.haptic,
      audio: outputs.audio,
      contacts: this.allContacts,
      verdicts: this.allVerdicts,
      signature: snap.signature,
      stats: snap.stats,
      sufficient,
      signatureMatched: snap.match.match,
      matchFirstDiff: snap.match.firstDiffIndex,
    };
  }
}

/** 提交闸门：真实边界接触足够 + 缺口顺序匹配 + 房间归属一致 */
export function isTouchRecordSubmittable(record: TouchRecord, room: Room): boolean {
  return (
    record.roomId === room.id &&
    record.glyph === room.glyph &&
    record.sufficient &&
    record.signatureMatched
  );
}

export const TOUCH_GATE = {
  minBoundaryContacts: MIN_BOUNDARY_CONTACTS,
  minPathLength: MIN_PATH_LENGTH,
};
