import type { Pose } from "@/shared/types";
import { limitPose } from "../lib/pose";
export function adjustPose(pose: Pose, key: keyof Pose, value: number): Pose {
  if (!Number.isFinite(value)) return pose;
  return limitPose({ ...pose, [key]: value });
}
export function nudge(pose: Pose, key: keyof Pose, delta: number): Pose {
  return adjustPose(pose, key, pose[key] + delta);
}
