import type { AnomalyVerdict } from "../model/types";

export type AnnounceLevel = "off" | "key" | "detail";

export interface LogEntry {
  id: string;
  cls: AnomalyVerdict["cls"];
  title: string;
  detail: string;
  at: number;
}

interface HubHandlers {
  speak: (text: string) => void;
  log: (entry: LogEntry) => void;
}

const MIN_SPEAK_INTERVAL_MS = 1100;
const COALESCE_WINDOW_MS = 2600;

/**
 * 播报节流中枢：
 * - off：只保留节奏，不做文字播报；
 * - key（默认）：只播报真缺口 / 掉采样 / 绕侧双触 / 交会等语义要点；
 * - detail：在要点之外，把连续条纹拍聚合成计数再播报，避免逐点淹没。
 */
export class AnnounceHub {
  private level: AnnounceLevel;
  private readonly handlers: HubHandlers;
  private lastSpeakAt = 0;
  private pending: string | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private lastKey = "";
  private repeatCount = 0;
  private lastRepeatAt = 0;
  private tickAggregate = 0;
  private tickFlushAt = 0;

  constructor(level: AnnounceLevel, handlers: HubHandlers) {
    this.level = level;
    this.handlers = handlers;
  }

  setLevel(level: AnnounceLevel) {
    this.level = level;
    if (level === "off" && this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
      this.pending = null;
    }
  }

  verdict(v: AnomalyVerdict) {
    this.handlers.log({
      id: v.id,
      cls: v.cls,
      title: v.title,
      detail: v.detail,
      at: Date.now(),
    });
    if (this.level === "off") return;
    const now = Date.now();
    if (this.lastKey === v.title && now - this.lastRepeatAt < COALESCE_WINDOW_MS) {
      this.repeatCount += 1;
      this.lastRepeatAt = now;
      this.queueSpeak(`${v.title}，第 ${this.repeatCount + 1} 次`);
    } else {
      this.lastKey = v.title;
      this.repeatCount = 1;
      this.lastRepeatAt = now;
      this.queueSpeak(`${v.title}。${v.detail}`);
    }
  }

  /** detail 模式下聚合连续脉冲计数 */
  ticks(count: number) {
    if (this.level !== "detail" || count <= 0) return;
    this.tickAggregate += count;
    const now = Date.now();
    if (now - this.tickFlushAt > 1500 && this.tickAggregate > 0) {
      this.tickFlushAt = now;
      const n = this.tickAggregate;
      this.tickAggregate = 0;
      this.queueSpeak(`连续条纹边界 ${n} 个`);
    }
  }

  milestone(text: string) {
    if (this.level === "off") return;
    this.queueSpeak(text, true);
  }

  private queueSpeak(text: string, immediate = false) {
    if (this.level === "off") return;
    const now = Date.now();
    const wait = immediate ? 0 : Math.max(0, MIN_SPEAK_INTERVAL_MS - (now - this.lastSpeakAt));
    if (wait === 0) {
      this.flushSpeak(text);
      return;
    }
    // 节流期内只保留最新一条，避免播报堆积
    this.pending = text;
    if (this.flushTimer === null) {
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        if (this.pending) {
          const next = this.pending;
          this.pending = null;
          this.flushSpeak(next);
        }
      }, wait);
    }
  }

  private flushSpeak(text: string) {
    this.lastSpeakAt = Date.now();
    this.handlers.speak(text);
  }

  dispose() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
  }
}
