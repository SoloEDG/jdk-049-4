import { useEffect, useMemo, useRef } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { Keyboard, MousePointer2, Hand } from "lucide-react";
import type { Room, Point } from "../../../shared/types";
import { clampToField, createTactileField } from "../model/field";
import type { InputKind, TraceSample } from "../model/types";
import {
  computeTouchView,
  canvasToField,
  drawTouchFrame,
  makeTouchTexture,
  type TouchView,
} from "../lib/paintTouch";
import type { TouchProbeApi } from "./useTouchProbe";

interface Props {
  room: Room;
  probe: TouchProbeApi;
}

const KEY_DIR: Record<string, Point & { speed?: number }> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};
const KEY_SPEED = 36;
const KEY_FAST_SPEED = 118;

export function TouchReader({ room, probe }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const field = useMemo(() => createTactileField(room), [room]);
  const texture = useMemo(() => makeTouchTexture(field), [field]);
  const viewRef = useRef<TouchView | null>(null);
  const probePosRef = useRef<Point | null>(null);
  const trailRef = useRef<Point[]>([]);
  const dragRef = useRef<{ pointerId: number; input: InputKind } | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const shiftRef = useRef(false);
  const keyRafRef = useRef<number | null>(null);
  const lastKeyFrameRef = useRef(0);
  const probeApiRef = useRef(probe);
  probeApiRef.current = probe;

  // 渲染循环 + 尺寸自适应
  useEffect(() => {
    const node = canvasRef.current;
    if (!node) return;
    const ctx = node.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let dpr = Math.min(2, window.devicePixelRatio || 1);
    const observer = new ResizeObserver(() => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
    });
    observer.observe(node);
    const frame = (now: number) => {
      const w = node.clientWidth;
      const h = node.clientHeight;
      if (w > 0 && h > 0) {
        const bw = Math.round(w * dpr);
        const bh = Math.round(h * dpr);
        if (node.width !== bw || node.height !== bh) {
          node.width = bw;
          node.height = bh;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const view = computeTouchView(w, h, field);
        viewRef.current = view;
        drawTouchFrame(ctx, {
          view,
          texture,
          field,
          probe: probePosRef.current,
          trail: trailRef.current,
          now,
          pulseAt: probeApiRef.current.pulseAtRef.current,
        });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [field, texture]);

  const toField = (event: ReactPointerEvent<HTMLCanvasElement>): Point => {
    const node = event.currentTarget;
    const rect = node.getBoundingClientRect();
    const view = viewRef.current ?? computeTouchView(rect.width, rect.height, field);
    const p = canvasToField(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      view,
    );
    return clampToField(p, field);
  };

  const pushSample = (p: Point, input: InputKind) => {
    probePosRef.current = p;
    const trail = trailRef.current;
    const last = trail[trail.length - 1];
    if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 0.7) {
      trail.push(p);
      if (trail.length > 700) trail.splice(0, trail.length - 700);
    }
    const sample: TraceSample = { x: p.x, y: p.y, t: performance.now(), input };
    probeApiRef.current.handleSample(sample);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    probeApiRef.current.unlockAudio();
    const input: InputKind =
      event.pointerType === "touch"
        ? "touch"
        : event.pointerType === "pen"
          ? "pointer-pen"
          : "pointer-mouse";
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, input };
    probeApiRef.current.beginStroke(input);
    pushSample(toField(event), input);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const p = toField(event);
    const drag = dragRef.current;
    if (drag && drag.pointerId === event.pointerId) {
      pushSample(p, drag.input);
      return;
    }
    // 鼠标悬停即可探扫（触屏无悬停，必须按下拖动）
    if (event.pointerType === "mouse" && event.buttons === 0) {
      pushSample(p, "pointer-mouse");
    }
  };

  const finishPointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    probeApiRef.current.endStroke();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const stopKeyboardLoop = () => {
    if (keyRafRef.current !== null) {
      cancelAnimationFrame(keyRafRef.current);
      keyRafRef.current = null;
    }
    keysRef.current.clear();
    shiftRef.current = false;
    probeApiRef.current.endStroke();
  };

  const startKeyboardLoop = () => {
    if (keyRafRef.current !== null) return;
    lastKeyFrameRef.current = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(64, now - lastKeyFrameRef.current);
      lastKeyFrameRef.current = now;
      let dx = 0;
      let dy = 0;
      for (const key of keysRef.current) {
        const dir = KEY_DIR[key];
        if (dir) {
          dx += dir.x;
          dy += dir.y;
        }
      }
      if (dx !== 0 || dy !== 0) {
        const len = Math.hypot(dx, dy) || 1;
        const speed = shiftRef.current ? KEY_FAST_SPEED : KEY_SPEED;
        const current = probePosRef.current ?? { x: field.laneY === 0 ? -80 : 0, y: field.laneY };
        const next = clampToField(
          {
            x: current.x + (dx / len) * speed * (dt / 1000),
            y: current.y + (dy / len) * speed * (dt / 1000),
          },
          field,
        );
        pushSample(next, "keyboard");
      }
      keyRafRef.current = requestAnimationFrame(tick);
    };
    keyRafRef.current = requestAnimationFrame(tick);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
    if (event.key === "Shift") {
      shiftRef.current = true;
      return;
    }
    const dir = KEY_DIR[event.key];
    if (!dir) return;
    event.preventDefault();
    probeApiRef.current.unlockAudio();
    if (keysRef.current.size === 0) {
      probeApiRef.current.beginStroke("keyboard");
      const start = probePosRef.current ?? { x: field.xRange[0] + 10, y: field.laneY };
      probePosRef.current = start;
    }
    keysRef.current.add(event.key);
    startKeyboardLoop();
  };

  const onKeyUp = (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
    if (event.key === "Shift") {
      shiftRef.current = false;
      return;
    }
    if (!KEY_DIR[event.key]) return;
    keysRef.current.delete(event.key);
    if (keysRef.current.size === 0) stopKeyboardLoop();
  };

  useEffect(() => () => stopKeyboardLoop(), []);

  return (
    <section className="stage touch-stage" aria-label="指尖读纹观察台">
      <canvas
        ref={canvasRef}
        className="touch-canvas"
        tabIndex={0}
        role="application"
        aria-label="指尖读图探扫面：鼠标按住拖动、触屏滑动，或聚焦后用方向键沿虚线扫线探扫；按住 Shift 加速"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onLostPointerCapture={() => {
          if (dragRef.current) {
            dragRef.current = null;
            probeApiRef.current.endStroke();
          }
        }}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={stopKeyboardLoop}
      />
      <div className="stage-label">
        <Hand size={16} />
        <span>指尖读纹 / {room.code} · {room.name}</span>
      </div>
      <div className="touch-input-hints" aria-hidden="true">
        <span>
          <MousePointer2 size={13} /> 鼠标拖动 / 悬停
        </span>
        <span>
          <Hand size={13} /> 触屏滑动
        </span>
        <span>
          <Keyboard size={13} /> 方向键 + Shift 加速
        </span>
      </div>
    </section>
  );
}
