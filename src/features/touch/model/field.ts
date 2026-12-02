import type { Point, Room, SymbolName } from "../../../shared/types";
import { glyphInk } from "../../patterns/lib/glyph";
import { clamp } from "../../../shared/space";
import type { GapMark, GapSignature } from "./types";

/** 单振动输出 / 可听回退共用的有限脉冲速率上限（Hz） */
export const MAX_PULSE_HZ = 12;
/** 提交触探记录所需的最少真实边界接触数 */
export const MIN_BOUNDARY_CONTACTS = 10;
/** 提交触探记录所需的最小探扫路径长度（字段单位） */
export const MIN_PATH_LENGTH = 100;
/** 规范扫线的横向容差 */
export const LANE_TOLERANCE = 7;
/** 绕行判定的最小横向偏离（字段单位） */
export const DETOUR_MIN_DEVIATION = 6;
/** 交会标记半径 */
export const JUNCTION_RADIUS = 9;

/**
 * 每个字形的规范探扫线（在 glyph.ts 的字形坐标系中，原点为印纹中心）。
 * 选线原则：横穿最多的结构带与缺口，且经过两带交会处附近。
 */
export const CANONICAL_LANE: Record<
  SymbolName,
  { y: number; label: string; hint: string }
> = {
  diamond: {
    y: 0,
    label: "菱心横线",
    hint: "依次穿过左环、菱心点、右环，两处对称缺口",
  },
  arrow: {
    y: -8,
    label: "箭身中线",
    hint: "穿过左侧弧段与右侧箭首，中间一处长缺口",
  },
  gate: {
    y: 22,
    label: "库门横档线",
    hint: "穿过左柱、中柱、右柱，两处对称缺口",
  },
};

/** 两带交会的登记位置（来自 gate 顶栏与侧柱的真实重叠区） */
export const EXTRA_JUNCTIONS: Partial<Record<SymbolName, Point[]>> = {
  gate: [
    { x: -53, y: -45 },
    { x: 53, y: -45 },
  ],
};

export interface MaskPatch {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** true = 补成墨带（把一个局部缺口填断）；false = 挖出缺口 */
  fill: boolean;
  id: string;
}

/** 假符相对真符的“一处局部缺口不同”补丁（每个字形恰好改一处） */
export const FAKE_PATCH: Record<SymbolName, MaskPatch> = {
  diamond: { id: "fake-diamond-gap-1", x0: -31, x1: -23, y0: -7, y1: 7, fill: true },
  arrow: { id: "fake-arrow-gap-1", x0: -12, x1: -6, y0: -16, y1: 0, fill: true },
  gate: { id: "fake-gate-gap-1", x0: -30, x1: -24, y0: 15, y1: 29, fill: true },
};

export interface JunctionMark extends Point {
  id: string;
  radius: number;
}

export interface TactileField {
  key: string;
  glyph: SymbolName | "scripted";
  period: number;
  /** 条纹法线相对 x 轴的夹角（度），与 optics.platePhase 一致 */
  angleDeg: number;
  xRange: [number, number];
  yRange: [number, number];
  /** 符号粗带遮罩：true 表示该处是连续粗带（细条纹被中断） */
  mask: (p: Point) => boolean;
  laneY: number;
  laneLabel: string;
  junctions: JunctionMark[];
  /** 沿规范扫线提取的有序中断标记（缺口顺序的规范答案） */
  canonical: GapSignature;
  /** 本次场是否为局部缺口被改过的假符 */
  fakePatch?: MaskPatch;
}

/** 条纹相位坐标：沿法线方向的距离 */
export function phaseCoordinate(field: Pick<TactileField, "angleDeg">, p: Point) {
  const r = (field.angleDeg * Math.PI) / 180;
  return p.x * Math.cos(r) + p.y * Math.sin(r);
}

/** 直线扫过条纹的原生脉冲频率：f = v·|cosθ| / period */
export function crossingRate(
  speed: number,
  period: number,
  angleDeg = 0,
  scanAngleDeg = 0,
) {
  const theta = ((angleDeg - scanAngleDeg) * Math.PI) / 180;
  return (Math.abs(speed * Math.cos(theta)) / period);
}

interface Run {
  x0: number;
  x1: number;
  ink: boolean;
}

/** 沿一条水平扫线采样遮罩，做游程编码 */
export function sampleLaneRuns(
  mask: (p: Point) => boolean,
  y: number,
  x0 = -96,
  x1 = 96,
  step = 0.25,
): Run[] {
  const runs: Run[] = [];
  let cur = mask({ x: x0, y });
  let start = x0;
  for (let x = x0 + step; x <= x1 + 1e-9; x += step) {
    const ink = mask({ x: Math.min(x, x1), y });
    if (ink !== cur) {
      runs.push({ x0: start, x1: x, ink: cur });
      cur = ink;
      start = x;
    }
  }
  runs.push({ x0: start, x1, ink: cur });
  return runs.filter((r) => r.x1 - r.x0 >= 0.5);
}

/**
 * 从扫线墨带游程构造有序“缺口标记”。
 * 每条墨带就是细条纹序列中一处真实的条纹中断（真缺口），
 * 按 x 顺序编号；速度与读图尺度都不改变该顺序。
 */
export function marksFromRuns(
  runs: Run[],
  y: number,
  period: number,
): GapMark[] {
  return runs
    .filter((r) => r.ink && r.x1 - r.x0 >= 5)
    .sort((a, b) => a.x0 - b.x0)
    .map((r, order) => {
      const width = r.x1 - r.x0;
      return {
        id: `mark-${order}`,
        order,
        x0: r.x0,
        x1: r.x1,
        y,
        width,
        periods: width / period,
      };
    });
}

export function buildSignature(
  glyph: GapSignature["glyph"],
  laneY: number,
  marks: GapMark[],
  x0 = -96,
  x1 = 96,
): GapSignature {
  return { glyph, laneY, x0, x1, marks: marks.map((m) => ({ ...m })) };
}

function patchedMask(
  base: (p: Point) => boolean,
  patch: MaskPatch | undefined,
): (p: Point) => boolean {
  if (!patch) return base;
  return (p) => {
    const inPatch =
      p.x >= patch.x0 && p.x <= patch.x1 && p.y >= patch.y0 && p.y <= patch.y1;
    if (inPatch) return patch.fill;
    return base(p);
  };
}

/** 为某个档案室的字形构建触觉场（与视觉入口共用同一 glyphInk 定义） */
export function createTactileField(
  room: Room,
  options: { fake?: boolean; patch?: MaskPatch } = {},
): TactileField {
  const lane = CANONICAL_LANE[room.glyph];
  const patch = options.patch ?? (options.fake ? FAKE_PATCH[room.glyph] : undefined);
  const baseMask = (p: Point) => glyphInk(room.glyph, p);
  const mask = patchedMask(baseMask, patch);
  const runs = sampleLaneRuns(mask, lane.y);
  const marks = marksFromRuns(runs, lane.y, room.period);
  const junctions: JunctionMark[] = (EXTRA_JUNCTIONS[room.glyph] ?? []).map(
    (p, i) => ({ id: `junction-${i}`, x: p.x, y: p.y, radius: JUNCTION_RADIUS }),
  );
  return {
    key: `${room.id}:${patch ? patch.id : "canonical"}`,
    glyph: room.glyph,
    period: room.period,
    angleDeg: room.angle,
    xRange: [-100, 100],
    yRange: [-70, 70],
    mask,
    laneY: lane.y,
    laneLabel: lane.label,
    junctions,
    canonical: buildSignature(room.glyph, lane.y, marks),
    fakePatch: patch,
  };
}

/** 构造局部缺口被改过的假符场（核对用） */
export function createFakeField(room: Room): TactileField {
  return createTactileField(room, { fake: true });
}

/** 脚本化场：用于三态判别等确定性 archetype（无字形遮罩时为纯连续纹格） */
export function createScriptedField(
  spec: {
    key?: string;
    period?: number;
    angleDeg?: number;
    laneY?: number;
    mask?: (p: Point) => boolean;
    junctions?: JunctionMark[];
    marks?: GapMark[];
  } = {},
): TactileField {
  const period = spec.period ?? 10;
  const laneY = spec.laneY ?? 0;
  const mask = spec.mask ?? (() => false);
  const runs = sampleLaneRuns(mask, laneY, -96, 96);
  const marks = spec.marks ?? marksFromRuns(runs, laneY, period);
  return {
    key: spec.key ?? "scripted",
    glyph: "scripted",
    period,
    angleDeg: spec.angleDeg ?? 0,
    xRange: [-100, 100],
    yRange: [-70, 70],
    mask,
    laneY,
    laneLabel: "脚本扫线",
    junctions: spec.junctions ?? [],
    canonical: buildSignature("scripted", laneY, marks),
  };
}

export function clampToField(p: Point, field: TactileField): Point {
  return {
    x: clamp(p.x, field.xRange[0] + 2, field.xRange[1] - 2),
    y: clamp(p.y, field.yRange[0] + 2, field.yRange[1] - 2),
  };
}

/** 查找点附近的登记交会标记 */
export function junctionAt(field: TactileField, p: Point): JunctionMark | undefined {
  return field.junctions.find(
    (j) => Math.hypot(j.x - p.x, j.y - p.y) <= j.radius,
  );
}
