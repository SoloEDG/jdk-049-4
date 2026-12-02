import type { Point } from "../../../shared/types";
import { phaseCoordinate, type TactileField } from "../model/field";

export const SURFACE_PAD = 30;

export interface TouchView {
  cssWidth: number;
  cssHeight: number;
  /** 字段坐标 → CSS 像素的缩放 */
  k: number;
  /** 字段原点在 CSS 像素中的位置 */
  ox: number;
  oy: number;
}

export function computeTouchView(cssWidth: number, cssHeight: number, field: TactileField): TouchView {
  const fw = field.xRange[1] - field.xRange[0];
  const fh = field.yRange[1] - field.yRange[0];
  const k = Math.min((cssWidth - SURFACE_PAD * 2) / fw, (cssHeight - SURFACE_PAD * 2) / fh);
  return { cssWidth, cssHeight, k, ox: cssWidth / 2, oy: cssHeight / 2 };
}

export function fieldToCanvas(p: Point, view: TouchView): Point {
  return { x: view.ox + p.x * view.k, y: view.oy + p.y * view.k };
}

export function canvasToField(p: Point, view: TouchView): Point {
  return { x: (p.x - view.ox) / view.k, y: (p.y - view.oy) / view.k };
}

/** 生成触觉场的可视伴生纹理（细纹 + 符号粗带），与节奏引擎使用同一字段定义 */
export function makeTouchTexture(field: TactileField, width = 800, height = 560): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const image = ctx.createImageData(width, height);
  const [x0, x1] = field.xRange;
  const [y0, y1] = field.yRange;
  for (let row = 0; row < height; row++) {
    const y = y0 + ((row + 0.5) / height) * (y1 - y0);
    for (let col = 0; col < width; col++) {
      const x = x0 + ((col + 0.5) / width) * (x1 - x0);
      const p = { x, y };
      const phase = (phaseCoordinate(field, p) * 2 * Math.PI) / field.period;
      const ridge = 0.5 + 0.5 * Math.cos(phase);
      const onBand = field.mask(p);
      let r: number, g: number, b: number;
      if (onBand) {
        // 符号粗带：酸绿底 + 保留细纹起伏
        const mix = 0.55 + 0.25 * ridge;
        r = 40 + (214 - 40) * mix + 18 * ridge;
        g = 52 + (238 - 52) * mix + 16 * ridge;
        b = 34 + (152 - 34) * mix;
      } else {
        r = 24 + 58 * ridge;
        g = 31 + 72 * ridge;
        b = 24 + 48 * ridge;
      }
      const i = (row * width + col) * 4;
      image.data[i] = Math.min(255, r);
      image.data[i + 1] = Math.min(255, g);
      image.data[i + 2] = Math.min(255, b);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export interface FrameDrawState {
  view: TouchView;
  texture: HTMLCanvasElement | null;
  field: TactileField;
  probe: Point | null;
  trail: Point[];
  now: number;
  /** 最近一次输出脉冲的墙钟时间（performance.now），用于扩散环 */
  pulseAt: number;
}

/** 每帧绘制：表面纹理、规范扫线、探扫轨迹、探针与脉冲扩散环 */
export function drawTouchFrame(ctx: CanvasRenderingContext2D, state: FrameDrawState) {
  const { view, texture, field, probe, trail, now, pulseAt } = state;
  const { cssWidth: w, cssHeight: h } = view;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#1c231c";
  ctx.fillRect(0, 0, w, h);

  // 细网格底
  ctx.strokeStyle = "rgba(120,140,104,0.10)";
  ctx.lineWidth = 1;
  const grid = 24;
  for (let x = 0; x < w; x += grid) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += grid) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }

  const topLeft = fieldToCanvas({ x: field.xRange[0], y: field.yRange[1] }, view);
  const bottomRight = fieldToCanvas({ x: field.xRange[1], y: field.yRange[0] }, view);
  const rect = {
    x: topLeft.x,
    y: topLeft.y,
    w: bottomRight.x - topLeft.x,
    h: bottomRight.y - topLeft.y,
  };

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 26;
  ctx.fillStyle = "#11180f";
  ctx.fillRect(rect.x - 10, rect.y - 10, rect.w + 20, rect.h + 20);
  ctx.restore();

  if (texture) {
    ctx.drawImage(texture, rect.x, rect.y, rect.w, rect.h);
  }
  ctx.strokeStyle = "#8fa27c";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

  // 规范探扫线
  const laneA = fieldToCanvas({ x: field.xRange[0] + 2, y: field.laneY }, view);
  const laneB = fieldToCanvas({ x: field.xRange[1] - 2, y: field.laneY }, view);
  ctx.save();
  ctx.strokeStyle = "rgba(231,255,150,0.75)";
  ctx.lineWidth = 1.6;
  ctx.setLineDash([9, 8]);
  ctx.beginPath();
  ctx.moveTo(laneA.x, laneA.y);
  ctx.lineTo(laneB.x, laneB.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "rgba(231,255,150,0.9)";
  for (const [p, dir] of [
    [laneA, 1],
    [laneB, -1],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(p.x + dir * 10, p.y);
    ctx.lineTo(p.x - dir * 2, p.y - 5);
    ctx.lineTo(p.x - dir * 2, p.y + 5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.font = "12px 'IBM Plex Mono', monospace";
  ctx.fillStyle = "#e7ff96";
  ctx.fillText(`探扫线 · ${field.laneLabel}`, laneA.x + 4, laneA.y - 10);
  ctx.restore();

  // 轨迹
  if (trail.length > 1) {
    ctx.save();
    ctx.strokeStyle = "rgba(217,238,152,0.55)";
    ctx.lineWidth = 2.2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    const first = fieldToCanvas(trail[0], view);
    ctx.moveTo(first.x, first.y);
    for (const p of trail.slice(1)) {
      const c = fieldToCanvas(p, view);
      ctx.lineTo(c.x, c.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 探针 + 最近脉冲扩散环
  if (probe) {
    const c = fieldToCanvas(probe, view);
    const age = pulseAt ? now - pulseAt : 9999;
    if (age < 240) {
      const t = age / 240;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 8 + t * 22, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(231,255,150,${0.55 * (1 - t)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(c.x, c.y, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = "#e7ff96";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#263527";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c.x, c.y, 12, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(231,255,150,0.5)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}
