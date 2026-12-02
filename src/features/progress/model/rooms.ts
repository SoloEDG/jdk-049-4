import type { Room } from "@/shared/types";
export const rooms: Room[] = [
  {
    id: "prism",
    name: "棱镜室",
    material: "青绿栅板",
    code: "01",
    glyph: "diamond",
    token: "菱形印记",
    period: 11,
    angle: 0,
    target: { x: 480, y: 292 },
    initial: { x: 575, y: 252, angle: 12 },
    requiredRail: 1,
  },
  {
    id: "turn",
    name: "逆转廊",
    material: "斜向栅板",
    code: "02",
    glyph: "arrow",
    token: "回转箭纹",
    period: 12,
    angle: -16,
    target: { x: 519, y: 300 },
    initial: { x: 430, y: 345, angle: 2 },
    requiredRail: 2,
  },
  {
    id: "vault",
    name: "封存库",
    material: "横向栅板",
    code: "03",
    glyph: "gate",
    token: "封库印纹",
    period: 10,
    angle: 18,
    target: { x: 450, y: 274 },
    initial: { x: 560, y: 340, angle: 5 },
    requiredRail: 1,
  },
];
export function getRoom(id: string) {
  return rooms.find((room) => room.id === id) ?? rooms[0];
}
