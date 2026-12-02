import type { Point, SymbolName } from "@/shared/types";
export function glyphInk(glyph: SymbolName, point: Point) {
  const x = point.x,
    y = point.y;
  if (glyph === "diamond") {
    const d = Math.abs(x) + Math.abs(y) * 1.18;
    return (d > 55 && d < 79) || (Math.abs(x) < 8 && Math.abs(y) < 8);
  }
  if (glyph === "arrow") {
    const r = Math.hypot(x, y);
    return (
      (r > 42 && r < 61 && (x < 26 || y > 2)) ||
      (x > 20 &&
        x < 78 &&
        y > -24 &&
        y < 25 &&
        Math.abs(y + 8) < (x - 17) * 0.56)
    );
  }
  return (
    (Math.abs(x) > 44 && Math.abs(x) < 62 && Math.abs(y) < 53) ||
    (Math.abs(x) < 62 && y > -54 && y < -37) ||
    (Math.abs(x) < 14 && Math.abs(y - 22) < 14)
  );
}
