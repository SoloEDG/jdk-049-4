import type { Point, Pose, Room } from "@/shared/types";
import { patternCenter, phaseBias } from "@/features/mechanism";
import { localPoint } from "@/features/filter";
import { glyphInk } from "./glyph";
export function platePhase(room: Room, rail: number, point: Point) {
  const center = patternCenter(room, rail);
  const radians = (room.angle * Math.PI) / 180;
  const x = point.x - center.x;
  const y = point.y - center.y;
  const offset = glyphInk(room.glyph, { x, y }) ? room.period / 2 : 0;
  return (
    ((x * Math.cos(radians) +
      y * Math.sin(radians) +
      phaseBias(room, rail) +
      offset) *
      2 *
      Math.PI) /
    room.period
  );
}
export function filterPhase(room: Room, pose: Pose, point: Point) {
  return (localPoint(point, pose).x * 2 * Math.PI) / room.period;
}
export function alignment(room: Room, rail: number, pose: Pose) {
  const center = patternCenter(room, rail);
  const distance = Math.hypot(center.x - pose.x, center.y - pose.y);
  const angle = Math.abs(room.angle - pose.angle);
  const filter = filterPhase(room, pose, center);
  const plate = (phaseBias(room, rail) * 2 * Math.PI) / room.period;
  const contrast = Math.abs(Math.cos(plate - filter));
  return { center, distance, angle, contrast };
}
