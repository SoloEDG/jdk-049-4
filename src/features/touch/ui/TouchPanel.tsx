import {
  Check,
  CircleCheck,
  FlaskConical,
  RotateCcw,
  Send,
  TriangleAlert,
  Vibrate,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { Room } from "../../../shared/types";
import { MAX_PULSE_HZ, MIN_BOUNDARY_CONTACTS, MIN_PATH_LENGTH } from "../model/field";
import type { AnnounceLevel } from "../lib/announce";
import type { TouchProbeApi } from "./useTouchProbe";

interface Props {
  room: Room;
  ready: boolean;
  collected: boolean;
  probe: TouchProbeApi;
}

const ANNOUNCE_LEVELS: { id: AnnounceLevel; label: string; title: string }[] = [
  { id: "off", label: "仅节奏", title: "关闭文字播报，只保留振动与节奏声音" },
  { id: "key", label: "要点", title: "只播报缺口、掉采样、绕侧、交会等要点（默认）" },
  { id: "detail", label: "逐点聚合", title: "额外把连续条纹拍聚合计数播报，避免逐点淹没" },
];

const LOG_CLASS: Record<string, string> = {
  "true-gap": "log-gap",
  "sample-drop": "log-drop",
  "detour-double": "log-detour",
  intersection: "log-junction",
};

export function TouchPanel({ room, ready, collected, probe }: Props) {
  const { snap } = probe;
  const contacts = snap.boundaryContacts;
  const pathLength = snap.pathLength;
  const contactsOk = contacts >= MIN_BOUNDARY_CONTACTS;
  const lengthOk = pathLength >= MIN_PATH_LENGTH;
  const match = snap.match;
  const canSubmit =
    !collected && ready && contactsOk && lengthOk && match.match;

  let blockReason = "";
  if (collected) blockReason = "本室线索已收录，触探入口与视觉入口共用同一归属";
  else if (!ready)
    blockReason = "机关状态未校合：请先用滑轨与滤片控件校合（与视觉入口同一机关状态）";
  else if (!contactsOk || !lengthOk)
    blockReason = `实际边界接触不足：${contacts}/${MIN_BOUNDARY_CONTACTS} 个边界、路径 ${pathLength.toFixed(
      0,
    )}/${MIN_PATH_LENGTH} 单位，继续沿探扫线扫查`;
  else if (!match.match)
    blockReason = `缺口顺序与本室印纹不一致：${match.reason}`;
  else blockReason = "边界接触充分且缺口顺序一致，可以提交触探记录";

  const ratePct = Math.min(100, (snap.stats.outputRateHz / MAX_PULSE_HZ) * 100);
  const rateOver = snap.stats.outputRateHz > MAX_PULSE_HZ + 0.05;

  return (
    <section className="control-section touch-panel" aria-label="指尖读纹控制">
      <div className="section-heading">
        <h2>
          <Vibrate size={17} /> 指尖读纹
        </h2>
        <span>{collected ? "已归属" : canSubmit ? "可提交" : "探扫中"}</span>
      </div>

      <div className="output-toggles" role="group" aria-label="节奏输出通道">
        <button
          type="button"
          className={`toggle-chip ${probe.haptic ? "is-on" : ""}`}
          aria-pressed={probe.haptic}
          disabled={!probe.hapticSupported}
          title={
            probe.hapticSupported
              ? "单一振动输出：脉冲与声音同节奏"
              : "本设备无振动 API，已使用节奏等价声音回退"
          }
          onClick={() => probe.setHaptic(!probe.haptic)}
        >
          <Vibrate size={15} /> 振动{probe.hapticSupported ? "" : "·不可用"}
        </button>
        <button
          type="button"
          className={`toggle-chip ${probe.audio ? "is-on" : ""}`}
          aria-pressed={probe.audio}
          title="节奏等价的可听回退（与振动同一时间线）"
          onClick={() => probe.setAudio(!probe.audio)}
        >
          {probe.audio ? <Volume2 size={15} /> : <VolumeX size={15} />} 节奏声音
        </button>
      </div>
      {!probe.hapticSupported && (
        <p className="touch-note">未检测到振动输出，已由节奏等价的声音回退承担同样的脉冲序列。</p>
      )}

      <label className="range-row touch-scale-row">
        <span>读图尺度</span>
        <input
          type="range"
          min={0.5}
          max={4}
          step={0.25}
          value={probe.scale}
          onChange={(e) => probe.setScale(Number(e.currentTarget.value))}
          aria-label="读图尺度：每拍跨越的纹距倍率"
        />
        <output>×{probe.scale.toFixed(2)}</output>
      </label>
      <p className="touch-note">
        尺度越大，每拍跨越越多纹距、脉率越低；尺度只做单调折算，<strong>缺口先后顺序不变</strong>。
      </p>

      <div className="touch-meters" aria-label="探扫速率与接触统计">
        <div className="meter-line">
          <span>原生纹频</span>
          <b>{snap.stats.nativeRateHz.toFixed(1)} Hz</b>
        </div>
        <div className="meter-line">
          <span>输出脉率 / 上限 {MAX_PULSE_HZ}Hz</span>
          <b className={rateOver ? "rate-over" : ""}>{snap.stats.outputRateHz.toFixed(1)} Hz</b>
        </div>
        <div className="touch-meter-bar" aria-hidden="true">
          <i style={{ width: `${ratePct}%` }} className={rateOver ? "over" : ""} />
          <em style={{ left: "100%" }} />
        </div>
        <div className="meter-line">
          <span>真实边界接触</span>
          <b className={contactsOk ? "ok-text" : ""}>
            {contacts} / {MIN_BOUNDARY_CONTACTS}
          </b>
        </div>
        <div className="meter-line">
          <span>探扫路径长度</span>
          <b className={lengthOk ? "ok-text" : ""}>
            {pathLength.toFixed(0)} / {MIN_PATH_LENGTH}
          </b>
        </div>
        {snap.stats.coalesced > 0 && (
          <p className="touch-note">速率上限已合并 {snap.stats.coalesced} 个过密拍，可调大读图尺度或放慢手速。</p>
        )}
      </div>

      <div className="announce-row" role="group" aria-label="播报详略">
        {ANNOUNCE_LEVELS.map((level) => (
          <button
            key={level.id}
            type="button"
            className={probe.announce === level.id ? "is-active" : ""}
            aria-pressed={probe.announce === level.id}
            title={level.title}
            onClick={() => probe.setAnnounce(level.id)}
          >
            {level.label}
          </button>
        ))}
      </div>

      <div className="rhythm-block">
        <div className="rhythm-heading">
          <span>节奏轨（振动 / 声音同源）</span>
          <button type="button" className="text-button" onClick={probe.resetRecord} title="清除本次触探记录">
            <RotateCcw size={12} /> 清除记录
          </button>
        </div>
        <div className="rhythm-track" aria-hidden="true">
          {probe.rhythm.length === 0 ? (
            <span className="rhythm-empty">探扫后这里出现脉冲节奏</span>
          ) : (
            probe.rhythm.map((mark) => (
              <i
                key={mark.id}
                className={`rm rm-${mark.kind}`}
                style={{ height: `${5 + mark.strength * 15}px` }}
              />
            ))
          )}
        </div>
      </div>

      <ul className="touch-log" aria-label="实时判读记录">
        {probe.log.length === 0 && (
          <li className="touch-log-empty">
            沿画布虚线横向探扫：普通条纹是均匀短拍；真缺口、采样丢失、绕侧双触与两带交会会在这里分别标注。
          </li>
        )}
        {probe.log.slice(0, 8).map((entry) => (
          <li key={entry.id} className={LOG_CLASS[entry.cls] ?? ""}>
            <span className="log-dot" />
            <div>
              <strong>{entry.title}</strong>
              <p>{entry.detail}</p>
            </div>
          </li>
        ))}
      </ul>

      <div className="touch-check">
        <button
          type="button"
          className="check-button"
          onClick={probe.runCheck}
          disabled={probe.check.status === "running"}
        >
          <FlaskConical size={15} />
          {probe.check.status === "running"
            ? "核对中…"
            : probe.check.status === "done"
              ? "重新运行双速 / 假符核对"
              : "双速同符 · 假符核对"}
        </button>
        {probe.check.status === "done" && (
          <div className="check-report" role="status" aria-label="核对结果">
            <p className={probe.check.report.ok ? "check-ok" : "check-fail"}>
              {probe.check.report.ok ? <CircleCheck size={15} /> : <TriangleAlert size={15} />}
              {probe.check.report.ok
                ? `全部 ${probe.check.report.rows.length} 项核对通过`
                : `有 ${probe.check.report.rows.filter((r) => !r.pass).length} 项未通过`}
            </p>
            <ul>
              {probe.check.report.rows.map((r) => (
                <li key={r.id} className={r.pass ? "check-row pass" : "check-row fail"}>
                  {r.pass ? <Check size={13} /> : <X size={13} />}
                  <div>
                    <strong>{r.name}</strong>
                    <span>{r.detail}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="touch-submit">
        <button
          type="button"
          className="scan-button touch-submit-button"
          disabled={!canSubmit}
          onClick={() => probe.submitRecord()}
          aria-describedby="touch-submit-reason"
        >
          {collected ? <CircleCheck size={16} /> : <Send size={15} />}
          {collected ? "线索已收录" : "提交触探记录"}
        </button>
        <p id="touch-submit-reason" className={`touch-submit-reason ${canSubmit ? "ok" : ""}`}>
          {blockReason}
        </p>
      </div>
      <div aria-live="polite" className="touch-live">
        {probe.announcement}
      </div>
      <p className="touch-room-tag">
        当前归属：{room.code} · {room.token}
      </p>
    </section>
  );
}
