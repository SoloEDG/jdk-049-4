import type { Room } from "@/shared/types";
export const detents = [
  { id: 0, label: "左挡" },
  { id: 1, label: "中挡" },
  { id: 2, label: "右挡" },
];
export function validDetent(value: number) {
  return detents.some((detent) => detent.id === value);
}
export function plateSeated(room: Room, rail: number) {
  return rail === room.requiredRail;
}
