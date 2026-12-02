import { ArrowUpRight, Check, Lock } from "lucide-react";
import type { GameSave } from "@/shared/types";
import { hasFinding, isOpen } from "../model/game";
import { rooms } from "../model/rooms";
export function RoomMap({
  game,
  onSelect,
}: {
  game: GameSave;
  onSelect: (id: string) => void;
}) {
  return (
    <nav className="room-map" aria-label="关卡进度">
      <div className="section-heading">
        <h2>档案室</h2>
        <span>
          {game.findings.length} / {rooms.length} 枚印记
        </span>
      </div>
      {rooms.map((room) => {
        const open = isOpen(game, room.id);
        const done = hasFinding(game, room.id);
        return (
          <button
            key={room.id}
            onClick={() => onSelect(room.id)}
            disabled={!open}
            aria-current={room.id === game.active ? "step" : undefined}
            className="room-row"
          >
            <span className="room-no">{room.code}</span>
            <span className="room-text">
              <strong>{room.name}</strong>
              <small>{room.material}</small>
            </span>
            {done ? (
              <Check size={17} aria-label="已采证" />
            ) : open ? (
              <ArrowUpRight size={17} />
            ) : (
              <Lock size={14} aria-label="未开启" />
            )}
          </button>
        );
      })}
    </nav>
  );
}
