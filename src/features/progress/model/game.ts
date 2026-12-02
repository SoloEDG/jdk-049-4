import type { Finding, GameSave, RoomRun } from "@/shared/types";
import { getRoom, rooms } from "./rooms";
export function freshRun(id: string): RoomRun {
  return { pose: { ...getRoom(id).initial }, rail: 0, hints: 0 };
}
export function freshGame(): GameSave {
  return { active: rooms[0].id, rooms: {}, findings: [] };
}
export function hasFinding(game: GameSave, id: string) {
  return game.findings.some((f) => f.roomId === id);
}
export function isOpen(game: GameSave, id: string) {
  const index = rooms.findIndex((room) => room.id === id);
  return index === 0 || (index > 0 && hasFinding(game, rooms[index - 1].id));
}
export function currentRun(game: GameSave): RoomRun {
  return game.rooms[game.active] ?? freshRun(game.active);
}
export function updateRun(game: GameSave, patch: Partial<RoomRun>): GameSave {
  return {
    ...game,
    rooms: { ...game.rooms, [game.active]: { ...currentRun(game), ...patch } },
  };
}
export function collect(game: GameSave, finding: Finding): GameSave {
  if (finding.roomId !== game.active || hasFinding(game, finding.roomId))
    return game;
  return { ...game, findings: [...game.findings, finding] };
}
