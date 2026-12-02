import type { GapSignature } from "./types";

export interface SignatureCompare {
  match: boolean;
  /** 第一个顺序不一致的标记下标；完全一致为 -1 */
  firstDiffIndex: number;
  reason: string;
  /** 逐标记的归一化位置偏差 */
  positionDrift: number;
  widthDrift: number;
}

const POS_TOL = 0.035; // 归一化位置容差（约 6.7 / 192 字段单位）
const WIDTH_TOL_PERIODS = 0.55;

export function normalizedPosition(sig: GapSignature, x: number) {
  return (x - sig.x0) / (sig.x1 - sig.x0);
}

/**
 * 比较两份缺口顺序签名。
 * 手速只改变拍的时间，读图尺度只做单调空间折算，
 * 因此同一符号在不同手速 / 尺度下必须得到相同的缺口顺序。
 */
export function compareSignatures(
  actual: GapSignature,
  expected: GapSignature,
): SignatureCompare {
  const a = actual.marks;
  const e = expected.marks;
  if (a.length !== e.length) {
    const i = Math.min(a.length, e.length);
    return {
      match: false,
      firstDiffIndex: i,
      reason: `缺口数量不同：读出 ${a.length} 处，规范印纹 ${e.length} 处（第 ${i + 1} 处起局部不同）`,
      positionDrift: 1,
      widthDrift: 99,
    };
  }
  let positionDrift = 0;
  let widthDrift = 0;
  for (let i = 0; i < e.length; i++) {
    const am = a[i];
    const em = e[i];
    const ap = normalizedPosition(actual, (am.x0 + am.x1) / 2);
    const ep = normalizedPosition(expected, (em.x0 + em.x1) / 2);
    const pd = Math.abs(ap - ep);
    const wd = Math.abs(am.periods - em.periods);
    positionDrift = Math.max(positionDrift, pd);
    widthDrift = Math.max(widthDrift, wd);
    if (pd > POS_TOL || wd > WIDTH_TOL_PERIODS) {
      return {
        match: false,
        firstDiffIndex: i,
        reason: `第 ${i + 1} 处缺口位置 / 宽度与规范印纹不符（位置偏差 ${(pd * 100).toFixed(1)}%，宽度差 ${wd.toFixed(2)} 纹距）`,
        positionDrift: pd,
        widthDrift: wd,
      };
    }
  }
  return {
    match: true,
    firstDiffIndex: -1,
    reason: `${e.length} 处缺口的顺序与间距全部一致`,
    positionDrift,
    widthDrift,
  };
}

/** 仅比较顺序 id 序列（用于记录归属） */
export function orderKey(sig: GapSignature): string {
  return sig.marks.map((m) => `${m.order}:${Math.round(m.x0)}-${Math.round(m.x1)}`).join("|");
}
