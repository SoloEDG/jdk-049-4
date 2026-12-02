import { MoveHorizontal } from "lucide-react";
import { detents } from "../model/detents";
export function RailControl({
  rail,
  onRail,
}: {
  rail: number;
  onRail: (rail: number) => void;
}) {
  return (
    <section className="control-section">
      <div className="section-heading">
        <h2>
          <MoveHorizontal size={17} /> 移动机关
        </h2>
        <span>三段滑轨</span>
      </div>
      <div className="segmented" role="group" aria-label="底板滑轨">
        {detents.map((d) => (
          <button
            key={d.id}
            onClick={() => onRail(d.id)}
            aria-pressed={rail === d.id}
          >
            {d.label}
          </button>
        ))}
      </div>
    </section>
  );
}
