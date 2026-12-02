import { FILTER, PLATE, WORLD } from "@/shared/space";
import type { LayerMode, Pose, Room } from "@/shared/types";
import { hitFilter } from "@/features/filter";
import { filterPhase, platePhase } from "./optics";

const textureWidth = 768;
const textureHeight = 480;
export function makeTexture(
  room: Room,
  rail: number,
  pose: Pose,
  mode: LayerMode,
) {
  const texture = document.createElement("canvas");
  texture.width = textureWidth;
  texture.height = textureHeight;
  const ctx = texture.getContext("2d");
  if (!ctx) return texture;
  const data = ctx.createImageData(textureWidth, textureHeight);
  for (let row = 0; row < textureHeight; row++) {
    const y = ((row + 0.5) * WORLD.height) / textureHeight;
    for (let col = 0; col < textureWidth; col++) {
      const x = ((col + 0.5) * WORLD.width) / textureWidth;
      const point = { x, y };
      const base =
        x >= PLATE.x &&
        x <= PLATE.x + PLATE.width &&
        y >= PLATE.y &&
        y <= PLATE.y + PLATE.height;
      const filter = hitFilter(point, pose);
      if (!base && !filter) continue;
      const i = (row * textureWidth + col) * 4;
      let shade = 0;
      const a =
        base && mode !== "filter" ? platePhase(room, rail, point) : null;
      const b =
        filter && mode !== "plate" ? filterPhase(room, pose, point) : null;
      if (a !== null && b !== null) {
        // The low-frequency difference term survives optical averaging of the carriers.
        shade =
          0.56 +
          0.3 * Math.cos(a - b) +
          0.09 * Math.cos(a) +
          0.045 * Math.cos(b);
      } else if (a !== null) {
        shade = 0.54 + 0.25 * Math.cos(a);
      } else if (b !== null) {
        shade = 0.6 + 0.17 * Math.cos(b);
      } else {
        continue;
      }
      const light = Math.min(1, Math.max(0, shade));
      data.data[i] = 28 + 126 * light;
      data.data[i + 1] = 37 + 144 * light;
      data.data[i + 2] = 27 + 97 * light;
      data.data[i + 3] = 255;
    }
  }
  ctx.putImageData(data, 0, 0);
  return texture;
}
export function drawPlate(
  ctx: CanvasRenderingContext2D,
  texture: HTMLCanvasElement,
  pose: Pose,
  ready: boolean,
) {
  ctx.fillStyle = "#242a24";
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  ctx.strokeStyle = "#394438";
  ctx.lineWidth = 1;
  for (let x = 0; x < WORLD.width; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, WORLD.height);
    ctx.stroke();
  }
  for (let y = 0; y < WORLD.height; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD.width, y);
    ctx.stroke();
  }
  ctx.shadowColor = "#101710";
  ctx.shadowBlur = 32;
  ctx.fillStyle = "#111a12";
  ctx.fillRect(PLATE.x - 14, PLATE.y - 14, PLATE.width + 28, PLATE.height + 28);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#91a27c";
  ctx.strokeRect(
    PLATE.x - 14,
    PLATE.y - 14,
    PLATE.width + 28,
    PLATE.height + 28,
  );
  ctx.drawImage(texture, 0, 0, WORLD.width, WORLD.height);
  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.rotate((pose.angle * Math.PI) / 180);
  ctx.strokeStyle = ready ? "#e7ff96" : "#bdcf9a";
  ctx.lineWidth = 2;
  ctx.strokeRect(
    -FILTER.width / 2,
    -FILTER.height / 2,
    FILTER.width,
    FILTER.height,
  );
  ctx.fillStyle = ready ? "#e7ff96" : "#9eb181";
  for (const x of [-FILTER.width / 2, FILTER.width / 2]) {
    for (const y of [-FILTER.height / 2, FILTER.height / 2]) {
      ctx.fillRect(x - 4, y - 4, 8, 8);
    }
  }
  ctx.restore();
  ctx.strokeStyle = "#70816b";
  ctx.beginPath();
  ctx.moveTo(140, 548);
  ctx.lineTo(820, 548);
  for (let x = 140; x <= 820; x += 20) {
    ctx.moveTo(x, 548);
    ctx.lineTo(x, x % 100 === 40 ? 561 : 554);
  }
  ctx.stroke();
  ctx.font = "11px monospace";
  ctx.fillStyle = "#bcc8a4";
  ctx.fillText("0", 140, 579);
  ctx.fillText("300", 433, 579);
  ctx.fillText("600", 733, 579);
}
