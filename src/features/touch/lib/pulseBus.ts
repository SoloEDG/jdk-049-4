import type { Beat, OutputSettings } from "../model/types";

/**
 * 单振动输出 + 节奏等价的可听回退。
 * 两条通道消费同一份 Beat 时间线（相同时间点、相同时长、相同强弱语义），
 * 因此无论设备是否支持振动，回退声音的节奏与振动完全等价。
 */
export class PulseBus {
  private ctx: AudioContext | null = null;
  private audioBlocked = false;
  readonly hapticSupported: boolean;

  constructor() {
    this.hapticSupported =
      typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
  }

  /** 必须在用户手势（按下 / 按键 / 点击开关）中调用以解锁音频 */
  unlock() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) {
        this.audioBlocked = true;
        return;
      }
      try {
        this.ctx = new Ctor();
      } catch {
        this.audioBlocked = true;
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  play(beat: Beat, settings: OutputSettings) {
    if (settings.haptic && this.hapticSupported) {
      try {
        navigator.vibrate(Math.round(Math.min(60, Math.max(8, beat.durMs))));
      } catch {
        /* 振动不可用时静默，音频回退仍在 */
      }
    }
    if (settings.audio) this.playTone(beat);
  }

  private playTone(beat: Beat) {
    if (this.audioBlocked) return;
    const ctx = this.ctx;
    // 音频上下文未在手势中解锁时不调度，避免恢复时突发叠音
    if (!ctx || ctx.state !== "running") return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = beat.kind === "junction" ? "triangle" : "sine";
    osc.frequency.setValueAtTime(beat.freq, t0);
    const dur = Math.max(0.012, beat.durMs / 1000);
    const vol = 0.045 + 0.07 * Math.min(1, beat.strength);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }
}
