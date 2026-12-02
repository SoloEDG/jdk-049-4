import { RotateCcw, ScanLine } from "lucide-react";
import type { Pose } from "@/shared/types";
import { adjustPose } from "../model/adjust";
const controls = [
  { key: "x", label: "横向", min: 300, max: 660, unit: "格" },
  { key: "y", label: "纵向", min: 175, max: 425, unit: "格" },
  { key: "angle", label: "转角", min: -40, max: 40, unit: "°" },
] as const;
export function FilterControls({
  pose,
  onPose,
  onReset,
}: {
  pose: Pose;
  onPose: (pose: Pose) => void;
  onReset: () => void;
}) {
  return (
    <section className="control-section">
      <div className="section-heading">
        <h2>
          <ScanLine size={17} /> 透明滤片
        </h2>
        <button
          type="button"
          className="icon-button"
          onClick={onReset}
          title="复位滤片"
          aria-label="复位滤片"
        >
          <RotateCcw size={16} />
        </button>
      </div>
      {controls.map(({ key, label, min, max, unit }) => (
        <label className="range-row" key={key}>
          <span>{label}</span>
          <input
            type="range"
            min={min}
            max={max}
            value={Math.round(pose[key])}
            onChange={(e) =>
              onPose(adjustPose(pose, key, Number(e.currentTarget.value)))
            }
            aria-label={label}
          />
          <output>
            {Math.round(pose[key])}
            {unit}
          </output>
        </label>
      ))}
    </section>
  );
}
