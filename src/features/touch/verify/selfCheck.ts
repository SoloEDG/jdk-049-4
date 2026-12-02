import { rooms } from "../../progress/model/rooms";
import type { Room } from "../../../shared/types";
import {
  MAX_PULSE_HZ,
  createFakeField,
  createScriptedField,
  createTactileField,
  crossingRate,
} from "../model/field";
import { compareSignatures } from "../model/signature";
import {
  resamplePath,
  scanTrace,
  straightLaneSamples,
} from "../model/scan";
import { TouchScanSession } from "../model/session";
import type { CheckRow, TouchCheckReport } from "../model/types";

const SLOW_SPEED = 20;
const FAST_SPEED = 140;
const MID_SPEED = 70;

function row(id: string, name: string, pass: boolean, detail: string, metrics?: CheckRow["metrics"]): CheckRow {
  return { id, name, pass, detail, metrics };
}

/** 贪心对齐两份签名的标记中心，定位假符改动的局部位置 */
function localizeMutation(real: { x0: number; x1: number; marks: { x0: number; x1: number }[] }, fake: typeof real) {
  const norm = (x: number, s: { x0: number; x1: number }) => (x - s.x0) / (s.x1 - s.x0);
  const rc = real.marks.map((m) => (m.x0 + m.x1) / 2);
  const fc = fake.marks.map((m) => (m.x0 + m.x1) / 2);
  let i = 0;
  let j = 0;
  while (i < rc.length && j < fc.length) {
    if (Math.abs(norm(rc[i], real) - norm(fc[j], fake)) < 0.05) {
      i++;
      j++;
    } else {
      return { index: j, realCenter: rc[i] ?? null, fakeCenter: fc[j] ?? null };
    }
  }
  return { index: j, realCenter: rc[i] ?? null, fakeCenter: fc[j] ?? null };
}

/** 单个档案室的核对：密度定律 / 同符双速 / 尺度上限 / 假符 / 记录闸门 */
export function runRoomChecks(room: Room): CheckRow[] {
  const rows: CheckRow[] = [];
  const field = createTactileField(room);
  const slowSamples = straightLaneSamples(field, SLOW_SPEED, { step: 2 });
  const fastSamples = straightLaneSamples(field, FAST_SPEED, { step: 2 });
  const slow = scanTrace(slowSamples, field, { scale: 1 });
  const fast = scanTrace(fastSamples, field, { scale: 1 });

  // 1) 脉冲密度：手速与纹距的因果律
  const expectedSlow = crossingRate(SLOW_SPEED, room.period, room.angle);
  const expectedFast = crossingRate(FAST_SPEED, room.period, room.angle);
  const countSame = slow.stats.ridgeCrossings === fast.stats.ridgeCrossings;
  const rateRatio = slow.stats.nativeRateHz > 0 ? fast.stats.nativeRateHz / slow.stats.nativeRateHz : 0;
  const speedRatio = FAST_SPEED / SLOW_SPEED;
  const spacingDense = crossingRate(60, 10, room.angle);
  const spacingSparse = crossingRate(60, 12, room.angle);
  const speedMonotone = crossingRate(30, room.period, room.angle) < crossingRate(90, room.period, room.angle);
  const densityPass =
    countSame &&
    Math.abs(rateRatio - speedRatio) / speedRatio < 0.06 &&
    spacingDense > spacingSparse &&
    speedMonotone &&
    Math.abs(slow.stats.nativeRateHz - expectedSlow) < 0.6 &&
    Math.abs(fast.stats.nativeRateHz - expectedFast) < 1.2;
  rows.push(
    row(
      `density-${room.id}`,
      "密度随速度与纹距变化",
      densityPass,
      `同一路径两速交叉数均为 ${slow.stats.ridgeCrossings}；慢扫 ${slow.stats.nativeRateHz.toFixed(2)}Hz、快扫 ${fast.stats.nativeRateHz.toFixed(2)}Hz（理论 ${expectedSlow.toFixed(2)}/${expectedFast.toFixed(2)}），速率比 ${rateRatio.toFixed(2)}≈手速比 ${speedRatio.toFixed(1)}；纹距 10 比 12 更密。`,
      {
        slowHz: Number(slow.stats.nativeRateHz.toFixed(2)),
        fastHz: Number(fast.stats.nativeRateHz.toFixed(2)),
        crossingCount: slow.stats.ridgeCrossings,
      },
    ),
  );

  // 2) 同一符号两种手速：缺口顺序必须一致
  const crossSpeed = compareSignatures(slow.signature, fast.signature);
  const slowCanonical = compareSignatures(slow.signature, field.canonical);
  const fastCanonical = compareSignatures(fast.signature, field.canonical);
  const slowClasses = slow.verdicts.map((v) => v.cls).join(",");
  const fastClasses = fast.verdicts.map((v) => v.cls).join(",");
  const dualPass =
    crossSpeed.match && slowCanonical.match && fastCanonical.match && slowClasses === fastClasses;
  rows.push(
    row(
      `dual-speed-${room.id}`,
      "同符双速 · 缺口顺序不变",
      dualPass,
      `慢扫读出 ${slow.signature.marks.length} 处中断、快扫 ${fast.signature.marks.length} 处，顺序与位置一致（${crossSpeed.reason}）；两速判读类别序列相同：${slowClasses || "无"}。`,
      { marks: slow.signature.marks.length, positionDrift: Number(crossSpeed.positionDrift.toFixed(4)) },
    ),
  );

  // 3) 有限脉冲速率下调整读图尺度
  const fastScale2 = scanTrace(fastSamples, field, { scale: 2 });
  const cap1 = fast.stats.outputRateHz;
  const cap2 = fastScale2.stats.outputRateHz;
  const orderKept = compareSignatures(fastScale2.signature, fast.signature).match;
  const timesOrdered = fastScale2.beats.every((b, i, arr) => i === 0 || b.t >= arr[i - 1].t);
  const capPass =
    cap1 <= MAX_PULSE_HZ + 0.05 &&
    cap2 <= MAX_PULSE_HZ + 0.05 &&
    orderKept &&
    timesOrdered &&
    fastScale2.beats.length <= fast.beats.length + 1;
  rows.push(
    row(
      `scale-cap-${room.id}`,
      "有限脉率下调整读图尺度",
      capPass,
      `上限 ${MAX_PULSE_HZ}Hz：原生尺度快扫输出 ${cap1.toFixed(2)}Hz（合并 ${fast.stats.coalesced} 拍）；尺度 ×2 后 ${cap2.toFixed(2)}Hz、${fastScale2.beats.length} 拍，缺口顺序仍与 ×1 一致，拍时间保持单调。`,
      { hzAtScale1: Number(cap1.toFixed(2)), hzAtScale2: Number(cap2.toFixed(2)), coalesced: fast.stats.coalesced },
    ),
  );

  // 4) 局部缺口不同的假符必须被识别
  const fakeField = createFakeField(room);
  const fakeSamples = straightLaneSamples(fakeField, MID_SPEED, { step: 2 });
  const fake = scanTrace(fakeSamples, fakeField, { scale: 1 });
  const realMid = scanTrace(straightLaneSamples(field, MID_SPEED, { step: 2 }), field, { scale: 1 });
  const fakeCompare = compareSignatures(fake.signature, field.canonical);
  const realMidMatch = compareSignatures(realMid.signature, field.canonical);
  const localized = localizeMutation(field.canonical, fakeField.canonical);
  const patch = fakeField.fakePatch!;
  const patchHit = fakeField.canonical.marks.some(
    (m) => (m.x0 + m.x1) / 2 >= patch.x0 - 2 && (m.x0 + m.x1) / 2 <= patch.x1 + 2,
  );
  const fakePass =
    !fakeCompare.match && fakeCompare.firstDiffIndex >= 0 && realMidMatch.match && patchHit;
  rows.push(
    row(
      `fake-${room.id}`,
      "局部缺口不同的假符被拒",
      fakePass,
      `真符中速核对通过（${realMidMatch.reason}）；假符在补丁 ${patch.id}（x∈[${patch.x0},${patch.x1}]）处多出一处中断，签名比较于第 ${fakeCompare.firstDiffIndex + 1} 处失败：${fakeCompare.reason}；变异定位到标记序 ${localized.index}。`,
      {
        realMarks: field.canonical.marks.length,
        fakeMarks: fakeField.canonical.marks.length,
        firstDiff: fakeCompare.firstDiffIndex + 1,
      },
    ),
  );

  // 5) 触探记录提交闸门：真实扫够边界且顺序匹配才可提交
  const session = new TouchScanSession(room, 1);
  session.beginStroke("pointer-mouse");
  for (const s of slowSamples) session.addSample(s);
  session.endStroke();
  const record = session.toRecord({ haptic: true, audio: true });
  const gateOk = record.sufficient && record.signatureMatched;
  const shortSession = new TouchScanSession(room, 1);
  shortSession.beginStroke("touch");
  const short = resamplePath([{ x: -12, y: field.laneY }, { x: 12, y: field.laneY }], 2, 30);
  for (const s of short) shortSession.addSample(s);
  shortSession.endStroke();
  const shortRecord = shortSession.toRecord({ haptic: true, audio: true });
  const gateRejectsShort = !shortRecord.sufficient;
  rows.push(
    row(
      `record-gate-${room.id}`,
      "触探记录提交闸门",
      gateOk && gateRejectsShort,
      `完整扫线：${record.stats.boundaryContacts} 个真实边界接触、路径 ${record.stats.pathLength.toFixed(0)} 单位，记录${record.signatureMatched ? "通过" : "未通过"}缺口顺序校验，可提交并归属「${room.token}」；短扫仅 ${shortRecord.stats.boundaryContacts} 个边界，闸门拒绝提交。`,
      {
        boundaryContacts: record.stats.boundaryContacts,
        pathLength: Number(record.stats.pathLength.toFixed(0)),
        shortContacts: shortRecord.stats.boundaryContacts,
      },
    ),
  );

  return rows;
}

/** 三态判别 + 交会的确定性 archetype 核对（与实时探扫共用同一判读管线） */
export function runTrioChecks(): CheckRow[] {
  const rows: CheckRow[] = [];

  // A. 真缺口：diamond 规范线穿过三处真实条纹中断
  const diamond = createTactileField(rooms[0]);
  const gapTrace = scanTrace(straightLaneSamples(diamond, 60, { step: 2 }), diamond, { scale: 1 });
  const gapVerdicts = gapTrace.verdicts.filter((v) => v.cls === "true-gap");
  const gapPass = gapVerdicts.length >= 3 && gapVerdicts.every((v) => (v.evidence.gapPeriods ?? 0) > 1.1);
  rows.push(
    row(
      "trio-true-gap",
      "区分 · 真缺口",
      gapPass,
      `直线扫过菱形印纹，判出 ${gapVerdicts.length} 处真缺口（条纹中断），折合纹距 ${gapVerdicts.map((v) => (v.evidence.gapPeriods ?? 0).toFixed(1)).join("/")}；位置随字形固定，双速复现。`,
      { count: gapVerdicts.length },
    ),
  );

  // B. 掉了一次采样：稀疏采样点检测器漏掉夹在样本间的条纹，纹格本身连续
  const plain = createScriptedField({ period: 10 });
  const sparse = resamplePath([{ x: -60, y: 0 }, { x: 60, y: 0 }], 7, 30);
  const dropTrace = scanTrace(sparse, plain, { detector: "point", ridgeHalfWidth: 1.4 });
  const dropVerdicts = dropTrace.verdicts.filter((v) => v.cls === "sample-drop");
  const dropPass = dropVerdicts.length >= 1 && !dropTrace.verdicts.some((v) => v.cls === "true-gap");
  rows.push(
    row(
      "trio-sample-drop",
      "区分 · 掉一次采样",
      dropPass,
      `7 单位步长的稀疏采样在连续纹格中漏检 ${dropVerdicts.length} 个拍洞，每个仅缺 1 个格序、无结构遮罩，判为采样丢失而非真缺口；放慢 / 加密采样即可恢复。`,
      { drops: dropVerdicts.length, contacts: dropTrace.contacts.length },
    ),
  );

  // C. 从旁边绕开的两次接触：同一条纹（同一格序）被绕行路径接触两次
  const loopPath = [
    { x: -40, y: 0 },
    { x: -12, y: 0 },
    { x: -12, y: 18 },
    { x: 0, y: 18 },
    { x: 12, y: 18 },
    { x: 12, y: -18 },
    { x: 0, y: -18 },
    { x: -12, y: -18 },
    { x: -12, y: 0 },
    { x: -40, y: 0 },
  ];
  const loopSamples = resamplePath(loopPath, 2, 40);
  const detourTrace = scanTrace(loopSamples, plain, { scale: 1 });
  const detourVerdicts = detourTrace.verdicts.filter((v) => v.cls === "detour-double");
  const detourPass =
    detourVerdicts.length >= 1 &&
    detourVerdicts.some((v) => (v.evidence.deviation ?? 0) >= 6) &&
    !detourTrace.verdicts.some((v) => v.cls === "true-gap");
  rows.push(
    row(
      "trio-detour",
      "区分 · 绕侧两次接触",
      detourPass,
      `绕行回路让同一条纹被接触两次，最大横向偏离 ${Math.max(...detourVerdicts.map((v) => v.evidence.deviation ?? 0)).toFixed(0)} 单位，判为「绕侧双触」并归并为一次绕行，不记为缺口。`,
      { detours: detourVerdicts.length },
    ),
  );

  // D. 两带交会：gate 顶栏与左右侧柱在 y=-45 交会
  const gate = createTactileField(rooms[2]);
  const junctionSamples = resamplePath(
    [
      { x: -70, y: -45 },
      { x: 70, y: -45 },
    ],
    2,
    60,
  );
  const junctionTrace = scanTrace(junctionSamples, gate, { scale: 1 });
  const junctionVerdicts = junctionTrace.verdicts.filter((v) => v.cls === "intersection");
  const junctionPass = junctionVerdicts.length >= 2;
  rows.push(
    row(
      "trio-junction",
      "区分 · 两带交会",
      junctionPass,
      `沿顶栏横线扫过封存库，在左右两个交会点各识别一次两带交会（共 ${junctionVerdicts.length} 次），输出加重长拍与「两带交会」播报。`,
      { junctions: junctionVerdicts.length },
    ),
  );

  return rows;
}

/** 界面「核对」按钮使用：核对当前档案室 + 三态 archetype */
export function runTouchSelfCheck(room: Room): TouchCheckReport {
  const rows = [...runRoomChecks(room), ...runTrioChecks()];
  return { ok: rows.every((r) => r.pass), rows, rooms: [room.id] };
}

/** 命令行 / npm script 使用：核对全部档案室 */
export function runAllTouchChecks(): TouchCheckReport {
  const rows = [...rooms.flatMap((room) => runRoomChecks(room)), ...runTrioChecks()];
  return { ok: rows.every((r) => r.pass), rows, rooms: rooms.map((r) => r.id) };
}
