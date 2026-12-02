import { Layers3 } from "lucide-react";
import type { LayerMode } from "@/shared/types";
const modes: { id: LayerMode; text: string }[] = [
  { id: "combined", text: "叠合" },
  { id: "plate", text: "底板" },
  { id: "filter", text: "滤片" },
];
export function LayerControls({
  mode,
  onMode,
}: {
  mode: LayerMode;
  onMode: (mode: LayerMode) => void;
}) {
  return (
    <section className="control-section">
      <div className="section-heading">
        <h2>
          <Layers3 size={17} /> 图案层
        </h2>
      </div>
      <div className="segmented" role="group" aria-label="图案层视图">
        {modes.map((m) => (
          <button
            key={m.id}
            onClick={() => onMode(m.id)}
            aria-pressed={mode === m.id}
          >
            {m.text}
          </button>
        ))}
      </div>
    </section>
  );
}
