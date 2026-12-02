import type { Point, Room } from "@/shared/types";
const offsets: Point[] = [
  { x: -31, y: 17 },
  { x: 0, y: 0 },
  { x: 33, y: -14 },
];
export function patternCenter(room: Room, rail: number): Point {
  const reference = offsets[room.requiredRail];
  const current = offsets[rail] ?? offsets[0];
  return {
    x: room.target.x + current.x - reference.x,
    y: room.target.y + current.y - reference.y,
  };
}
export function phaseBias(room: Room, rail: number) {
  if (room.requiredRail === rail) return 0;
  return room.period * (rail < room.requiredRail ? 0.29 : -0.34);
}
