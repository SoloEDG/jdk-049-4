export type Point = { x: number; y: number };
export type Pose = Point & { angle: number };
export type LayerMode = "combined" | "plate" | "filter";
export type ReadMode = "visual" | "touch";
export type SymbolName = "diamond" | "arrow" | "gate";
export interface Room {
  id: string;
  name: string;
  material: string;
  code: string;
  glyph: SymbolName;
  token: string;
  period: number;
  angle: number;
  target: Point;
  initial: Pose;
  requiredRail: number;
}
export interface RoomRun {
  pose: Pose;
  rail: number;
  hints: number;
}
export interface Finding {
  roomId: string;
  token: string;
  rail: number;
  pose: Pose;
}
export interface GameSave {
  active: string;
  rooms: Record<string, RoomRun>;
  findings: Finding[];
}
export interface Viewport {
  width: number;
  height: number;
  scale: number;
  x: number;
  y: number;
}
