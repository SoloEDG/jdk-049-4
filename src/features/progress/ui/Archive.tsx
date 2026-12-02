import { Bookmark, Check } from "lucide-react";
import type { Finding } from "@/shared/types";
import { getRoom, rooms } from "../model/rooms";
export function Archive({ findings }: { findings: Finding[] }) {
  return (
    <section className="archive" aria-label="线索档案">
      <div className="section-heading">
        <h2>
          <Bookmark size={16} /> 线索档案
        </h2>
        {findings.length === rooms.length && <span>已通关</span>}
      </div>
      {findings.length === 0 ? (
        <p>尚未收录印记</p>
      ) : (
        <ul>
          {findings.map((f) => (
            <li key={f.roomId}>
              <Check size={14} />
              <strong>{f.token}</strong>
              <span>{getRoom(f.roomId).name}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
