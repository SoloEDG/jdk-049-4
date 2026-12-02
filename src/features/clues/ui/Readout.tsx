import { CircleHelp, Crosshair, Check } from "lucide-react";
import type { Room } from "@/shared/types";
import { hintFor } from "../lib/hints";
interface Props {
  room: Room;
  hints: number;
  ready: boolean;
  collected: boolean;
  quality: number;
  onScan: () => void;
  onHint: () => void;
}
export function Readout({
  room,
  hints,
  ready,
  collected,
  quality,
  onScan,
  onHint,
}: Props) {
  const hint = hintFor(room, hints);
  return (
    <section className="control-section readout">
      <div className="section-heading">
        <h2>
          <Crosshair size={17} /> 隐藏信息
        </h2>
        <span>{collected ? "已收录" : ready ? "可辨识" : "未校合"}</span>
      </div>
      <div className="meter">
        <meter min="0" max="100" value={quality} aria-label="校合度" />
        <output>{quality}%</output>
      </div>
      <div className="scan-actions">
        <button
          className="scan-button"
          onClick={onScan}
          disabled={collected || !ready}
        >
          {collected ? <Check size={16} /> : <Crosshair size={16} />}{" "}
          {collected ? "采证完成" : "采集印记"}
        </button>
        <button
          className="icon-button"
          onClick={onHint}
          title="查看提示"
          aria-label="查看提示"
          disabled={hints >= 3}
        >
          <CircleHelp size={20} />
        </button>
      </div>
      {hint && (
        <p className="hint" role="status">
          {hint}
        </p>
      )}
    </section>
  );
}
