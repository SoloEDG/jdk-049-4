import type { Room } from "@/shared/types";
export function hintFor(room: Room, count: number) {
  const detent = ["左挡", "中挡", "右挡"][room.requiredRail];
  if (count < 1) return null;
  if (count === 1)
    return "切到叠合视图，先切换滑轨，观察哪一挡的条纹最容易汇合。";
  if (count === 2) return `滑轨调至${detent}，滤片转角约为 ${room.angle}°。`;
  return `${detent} · 横向 ${room.target.x} · 纵向 ${room.target.y} · 转角 ${room.angle}°`;
}
