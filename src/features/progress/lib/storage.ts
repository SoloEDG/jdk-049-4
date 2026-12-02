import type { GameSave } from "@/shared/types";
import { freshGame, isOpen } from "../model/game";
import { getRoom, rooms } from "../model/rooms";
const key = "jdk-049-fringe-archive-v1";
export function loadGame(): GameSave {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return freshGame();
    const data = JSON.parse(raw) as GameSave;
    if (
      !data.rooms ||
      !Array.isArray(data.findings) ||
      !rooms.some((r) => r.id === data.active)
    )
      return freshGame();
    if (
      !data.findings.every(
        (f) =>
          typeof f.roomId === "string" &&
          f.token === getRoom(f.roomId).token &&
          f.pose &&
          Number.isFinite(f.pose.angle),
      )
    )
      return freshGame();
    for (const run of Object.values(data.rooms)) {
      if (
        !run.pose ||
        ![run.pose.x, run.pose.y, run.pose.angle, run.rail, run.hints].every(
          Number.isFinite,
        )
      )
        return freshGame();
      if (![0, 1, 2].includes(run.rail)) return freshGame();
    }
    return isOpen(data, data.active) ? data : { ...data, active: rooms[0].id };
  } catch {
    return freshGame();
  }
}
export function saveGame(game: GameSave) {
  try {
    localStorage.setItem(key, JSON.stringify(game));
    return true;
  } catch {
    return false;
  }
}
