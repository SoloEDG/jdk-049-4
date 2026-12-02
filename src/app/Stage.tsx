import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { Minus, Plus, ScanLine } from "lucide-react";
import { clamp, toWorld, viewport } from "@/shared/space";
import type { LayerMode, Point, Pose, Room, RoomRun } from "@/shared/types";
import { hitFilter, limitPose, nudge } from "@/features/filter";
import { drawPlate, makeTexture } from "@/features/patterns";

interface Props {
  room: Room;
  run: RoomRun;
  mode: LayerMode;
  zoom: number;
  ready: boolean;
  onZoom: (zoom: number) => void;
  onPose: (pose: Pose) => void;
  onScan: (point: Point) => void;
}
export function Stage({
  room,
  run,
  mode,
  zoom,
  ready,
  onZoom,
  onPose,
  onScan,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{
    pointer: number;
    anchor: Point;
    pose: Pose;
    moved: boolean;
  } | null>(null);
  const [size, setSize] = useState({ width: 960, height: 600 });
  const view = viewport(size.width, size.height, zoom);
  const texture = useMemo(
    () => makeTexture(room, run.rail, run.pose, mode),
    [room, run.rail, run.pose, mode],
  );
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      }),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const node = canvas.current;
    const ctx = node?.getContext("2d");
    if (!node || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    node.width = Math.max(1, Math.round(size.width * dpr));
    node.height = Math.max(1, Math.round(size.height * dpr));
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "#242a24";
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.translate(view.x, view.y);
    ctx.scale(view.scale, view.scale);
    drawPlate(ctx, texture, run.pose, ready);
  }, [size, view.x, view.y, view.scale, texture, run.pose, ready]);
  function point(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return toWorld(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      view,
    );
  }
  return (
    <section className="stage" aria-label="光学观察台">
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="可拖动滤片的莫尔纹画布"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          const anchor = point(event);
          if (mode === "plate" || !hitFilter(anchor, run.pose)) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            pointer: event.pointerId,
            anchor,
            pose: run.pose,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start || start.pointer !== event.pointerId) return;
          const where = point(event);
          const dx = where.x - start.anchor.x,
            dy = where.y - start.anchor.y;
          if (!start.moved && Math.hypot(dx, dy) < 2) return;
          start.moved = true;
          onPose(
            limitPose({
              ...start.pose,
              x: start.pose.x + dx,
              y: start.pose.y + dy,
            }),
          );
        }}
        onPointerUp={(event) => {
          const start = drag.current;
          if (!start || start.pointer !== event.pointerId) return;
          drag.current = null;
          if (!start.moved) onScan(point(event));
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onKeyDown={(event) => {
          if (mode === "plate") return;
          const direction = {
            ArrowLeft: ["x", -1],
            ArrowRight: ["x", 1],
            ArrowUp: ["y", -1],
            ArrowDown: ["y", 1],
            "[": ["angle", -1],
            "]": ["angle", 1],
          } as const;
          const input = direction[event.key as keyof typeof direction];
          if (!input) return;
          event.preventDefault();
          onPose(
            nudge(run.pose, input[0], input[1] * (event.shiftKey ? 10 : 1)),
          );
        }}
      />
      <div className="stage-label">
        <ScanLine size={16} />
        <span>观察台 / {room.code}</span>
      </div>
      <div className="zoom-control" aria-label="画面缩放">
        <button
          onClick={() => onZoom(clamp(zoom - 0.25, 1, 2))}
          disabled={zoom <= 1}
          aria-label="缩小"
          title="缩小"
        >
          <Minus size={17} />
        </button>
        <output>{Math.round(zoom * 100)}%</output>
        <button
          onClick={() => onZoom(clamp(zoom + 0.25, 1, 2))}
          disabled={zoom >= 2}
          aria-label="放大"
          title="放大"
        >
          <Plus size={17} />
        </button>
      </div>
    </section>
  );
}
