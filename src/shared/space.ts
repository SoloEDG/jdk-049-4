import type { Point, Viewport } from "./types";
export const WORLD = { width: 960, height: 600 };
export const PLATE = { x: 150, y: 97, width: 660, height: 408 };
export const FILTER = { width: 480, height: 308 };
export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}
export function viewport(
  width: number,
  height: number,
  zoom: number,
): Viewport {
  const scale = Math.min(width / WORLD.width, height / WORLD.height) * zoom;
  return {
    width,
    height,
    scale,
    x: (width - WORLD.width * scale) / 2,
    y: (height - WORLD.height * scale) / 2,
  };
}
export function toWorld(point: Point, view: Viewport): Point {
  return {
    x: (point.x - view.x) / view.scale,
    y: (point.y - view.y) / view.scale,
  };
}
export function inside(
  point: Point,
  rect: { x: number; y: number; width: number; height: number },
) {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}
