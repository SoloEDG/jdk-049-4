import type { Point, SymbolName } from "../../../shared/types";

/** 输入来源：鼠标 / 手写笔 / 触屏 / 键盘 */
export type InputKind =
  | "pointer-mouse"
  | "pointer-pen"
  | "touch"
  | "keyboard";

/** 探扫采样点（字段坐标系，单位与房间纹距一致） */
export interface TraceSample extends Point {
  /** performance.now() 毫秒时间戳 */
  t: number;
  input?: InputKind;
}

/** 接触点类型：普通条纹边界 / 符号粗带边缘 / 两带交会 */
export type ContactKind = "ridge" | "band-edge" | "junction";
export type EdgeSide = "enter" | "exit";

export type AnomalyClass =
  | "normal"
  | "true-gap"
  | "sample-drop"
  | "detour-double"
  | "intersection";

/** 判读结论（真缺口 / 掉采样 / 绕侧双触 / 交会） */
export interface AnomalyVerdict {
  id: string;
  cls: Exclude<AnomalyClass, "normal">;
  t: number;
  x: number;
  y: number;
  title: string;
  detail: string;
  /** 关联的规范缺口标记 id */
  featureId?: string;
  /** 涉及的接触序号 */
  contactSeqs: number[];
  evidence: {
    missingBeats?: number;
    gapPeriods?: number;
    deviation?: number;
    sameRef?: string;
    coarseSampling?: boolean;
  };
}

export interface Contact {
  seq: number;
  t: number;
  x: number;
  y: number;
  kind: ContactKind;
  /** 经过的条纹格序号（相位坐标 s = k * period） */
  ridgeIndex?: number;
  /** 关联粗带 / 条纹 id */
  refId?: string;
  edge?: EdgeSide;
  /** 落在符号粗带内部的细条纹交叉：不产生脉冲，但保留记录 */
  suppressed?: boolean;
  verdict?: AnomalyClass;
}

export type BeatKind = "tick" | "edge" | "junction" | "accent";

/** 输出节奏拍：振动与声音共用同一份时间线 */
export interface Beat {
  id: number;
  /** 轨迹时间（毫秒） */
  t: number;
  kind: BeatKind;
  strength: number;
  /** 振动时长 / 音频包络时长（毫秒） */
  durMs: number;
  /** 可听回退的基频 */
  freq: number;
  /** 被速率上限合并的拍数 */
  coalesced?: number;
}

/** 缺口标记：沿规范扫线读出的一处条纹中断（缺口顺序的最小单元） */
export interface GapMark {
  id: string;
  order: number;
  /** 沿扫线方向的区间（字段坐标） */
  x0: number;
  x1: number;
  y: number;
  width: number;
  /** 宽度折合的纹距倍数 */
  periods: number;
}

export interface GapSignature {
  glyph: SymbolName | "scripted";
  laneY: number;
  x0: number;
  x1: number;
  marks: GapMark[];
}

export interface ScanStats {
  samples: number;
  pathLength: number;
  durationMs: number;
  ridgeCrossings: number;
  edgeContacts: number;
  /** 实际边界接触数：条纹交叉 + 粗带边缘 */
  boundaryContacts: number;
  /** 原生条纹脉冲频率（不含尺度折算） */
  nativeRateHz: number;
  /** 最终输出拍频率（尺度 + 上限之后） */
  outputRateHz: number;
  peakSpeed: number;
  coalesced: number;
}

export interface ScanResult {
  contacts: Contact[];
  beats: Beat[];
  verdicts: AnomalyVerdict[];
  signature: GapSignature;
  stats: ScanStats;
}

/** 可提交的触探记录 */
export interface TouchRecord {
  roomId: string;
  glyph: SymbolName;
  createdAt: number;
  inputKinds: InputKind[];
  /** 读图尺度（读格间距倍率） */
  scale: number;
  haptic: boolean;
  audio: boolean;
  contacts: Contact[];
  verdicts: AnomalyVerdict[];
  signature: GapSignature;
  stats: ScanStats;
  /** 接触充分性（真实输入跨过足够边界） */
  sufficient: boolean;
  /** 缺口顺序与本室规范印纹一致 */
  signatureMatched: boolean;
  matchFirstDiff?: number;
}

/** 输出通道开关：单一振动 + 节奏等价声音回退 */
export interface OutputSettings {
  haptic: boolean;
  audio: boolean;
}

/** 核对报告中的一行 */
export interface CheckRow {
  id: string;
  name: string;
  pass: boolean;
  detail: string;
  metrics?: Record<string, number | string>;
}

export interface TouchCheckReport {
  ok: boolean;
  rows: CheckRow[];
  rooms: string[];
}
