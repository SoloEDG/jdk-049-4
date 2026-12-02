import { Eye, Hand } from "lucide-react";
import type { ReadMode } from "../../../shared/types";

interface Props {
  value: ReadMode;
  onChange: (mode: ReadMode) => void;
}

const OPTIONS: { id: ReadMode; label: string; icon: typeof Eye; desc: string }[] = [
  { id: "visual", label: "视觉观察", icon: Eye, desc: "看莫尔细纹与印记" },
  { id: "touch", label: "指尖读纹", icon: Hand, desc: "脉冲 / 声音探扫" },
];

export function ReadModeSwitch({ value, onChange }: Props) {
  return (
    <div className="read-mode-bar">
      <div className="read-mode-switch" role="group" aria-label="读图方式">
        {OPTIONS.map((option) => {
          const Icon = option.icon;
          const active = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              className={active ? "is-active" : ""}
              aria-pressed={active}
              onClick={() => onChange(option.id)}
            >
              <Icon size={16} />
              <span>
                <strong>{option.label}</strong>
                <small>{option.desc}</small>
              </span>
            </button>
          );
        })}
      </div>
      <p className="read-mode-note">
        两种入口共用滑轨机关状态、线索归属与档案室解锁；指尖记录需实际跨过足够边界才能提交。
      </p>
    </div>
  );
}
