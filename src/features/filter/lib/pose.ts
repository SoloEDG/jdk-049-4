import { clamp, FILTER } from "@/shared/space";
import type { Point, Pose } from "@/shared/types";
export function localPoint(point: Point, pose: Pose): Point {
  const r = (pose.angle * Math.PI) / 180;
  const dx = point.x - pose.x;
  const dy = point.y - pose.y;
  return {
    x: Math.cos(r) * dx + Math.sin(r) * dy,
    y: -Math.sin(r) * dx + Math.cos(r) * dy,
  };
}
export function hitFilter(point: Point, pose: Pose) {
  const local = localPoint(point, pose);
  return (
    Math.abs(local.x) <= FILTER.width / 2 &&
    Math.abs(local.y) <= FILTER.height / 2
  );
}
export function limitPose(pose: Pose): Pose {
  return {
    x: clamp(pose.x, 300, 660),
    y: clamp(pose.y, 175, 425),
    angle: clamp(pose.angle, -40, 40),
  };
}
