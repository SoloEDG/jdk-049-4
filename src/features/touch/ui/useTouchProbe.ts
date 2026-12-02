import { useCallback, useEffect, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import type { Room } from "../../../shared/types";
import { TouchScanSession, type SessionSnapshot } from "../model/session";
import { runTouchSelfCheck } from "../verify/selfCheck";
import { PulseBus } from "../lib/pulseBus";
import { AnnounceHub, type AnnounceLevel, type LogEntry } from "../lib/announce";
import type { Beat, TouchCheckReport, TouchRecord, TraceSample } from "../model/types";

export interface RhythmMark {
  id: number;
  kind: Beat["kind"];
  strength: number;
}

export type CheckState =
  | { status: "idle" }
  | { status: "running" }
  | { status: "done"; report: TouchCheckReport };

export interface TouchProbeApi {
  sessionRef: MutableRefObject<TouchScanSession | null>;
  pulseAtRef: MutableRefObject<number>;
  hapticSupported: boolean;
  scale: number;
  setScale: (value: number) => void;
  haptic: boolean;
  setHaptic: (value: boolean) => void;
  audio: boolean;
  setAudio: (value: boolean) => void;
  announce: AnnounceLevel;
  setAnnounce: (level: AnnounceLevel) => void;
  announcement: string;
  log: LogEntry[];
  rhythm: RhythmMark[];
  snap: SessionSnapshot;
  check: CheckState;
  unlockAudio: () => void;
  beginStroke: (input: TraceSample["input"]) => void;
  endStroke: () => void;
  handleSample: (sample: TraceSample) => void;
  resetRecord: () => void;
  runCheck: () => void;
  submitRecord: () => boolean;
}

export function useTouchProbe(
  room: Room,
  onCollect: (record: TouchRecord) => boolean,
): TouchProbeApi {
  const sessionRef = useRef<TouchScanSession | null>(null);
  if (sessionRef.current === null) {
    sessionRef.current = new TouchScanSession(room, 1);
  }
  const busRef = useRef<PulseBus | null>(null);
  if (busRef.current === null) busRef.current = new PulseBus();
  const hubRef = useRef<AnnounceHub | null>(null);
  if (hubRef.current === null) {
    hubRef.current = new AnnounceHub("key", {
      speak: (text) => setAnnouncement(text),
      log: (entry) => setLog((prev) => [entry, ...prev].slice(0, 30)),
    });
  }
  const pulseAtRef = useRef(0);
  const onCollectRef = useRef(onCollect);
  onCollectRef.current = onCollect;
  const settingsRef = useRef({ haptic: true, audio: true });

  const [scale, setScaleState] = useState(1);
  const [haptic, setHaptic] = useState(true);
  const [audio, setAudio] = useState(true);
  const [announce, setAnnounceState] = useState<AnnounceLevel>("key");
  const [announcement, setAnnouncement] = useState("");
  const [log, setLog] = useState<LogEntry[]>([]);
  const [rhythm, setRhythm] = useState<RhythmMark[]>([]);
  const [snap, setSnap] = useState<SessionSnapshot>(() => sessionRef.current!.snapshot());
  const [check, setCheck] = useState<CheckState>({ status: "idle" });
  settingsRef.current = { haptic, audio };

  // 切换档案室时重建会话与临时状态（TouchReader 同时按 room.id 重挂载）
  useEffect(() => {
    sessionRef.current = new TouchScanSession(room, scale);
    setLog([]);
    setRhythm([]);
    setAnnouncement("");
    setCheck({ status: "idle" });
    pulseAtRef.current = 0;
    setSnap(sessionRef.current.snapshot());
    // 仅在房间变化时重建
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id]);

  useEffect(() => {
    sessionRef.current?.setScale(scale);
  }, [scale]);

  useEffect(() => {
    hubRef.current?.setLevel(announce);
  }, [announce]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (sessionRef.current) setSnap(sessionRef.current.snapshot());
    }, 160);
    return () => window.clearInterval(id);
  }, [room.id]);

  useEffect(() => () => hubRef.current?.dispose(), []);

  const unlockAudio = useCallback(() => {
    busRef.current?.unlock();
  }, []);

  const beginStroke = useCallback((input: TraceSample["input"]) => {
    busRef.current?.unlock();
    if (input === "touch" || input === "pointer-mouse" || input === "pointer-pen" || input === "keyboard") {
      sessionRef.current?.beginStroke(input);
    }
  }, []);

  const endStroke = useCallback(() => {
    sessionRef.current?.endStroke();
    if (sessionRef.current) setSnap(sessionRef.current.snapshot());
  }, []);

  const handleSample = useCallback((sample: TraceSample) => {
    const session = sessionRef.current;
    const bus = busRef.current;
    const hub = hubRef.current;
    if (!session || !bus || !hub) return;
    const delta = session.addSample(sample);
    if (!delta) return;
    if (delta.beats.length > 0) {
      pulseAtRef.current = performance.now();
      const settings = settingsRef.current;
      for (const beat of delta.beats) bus.play(beat, settings);
      setRhythm((prev) =>
        [
          ...prev,
          ...delta.beats.map((b) => ({ id: b.id, kind: b.kind, strength: b.strength })),
        ].slice(-48),
      );
      hub.ticks(delta.beats.length);
    }
    for (const verdict of delta.verdicts) hub.verdict(verdict);
  }, []);

  const resetRecord = useCallback(() => {
    sessionRef.current?.reset();
    setLog([]);
    setRhythm([]);
    setAnnouncement("");
    pulseAtRef.current = 0;
    if (sessionRef.current) setSnap(sessionRef.current.snapshot());
  }, []);

  const runCheck = useCallback(() => {
    setCheck((prev) => {
      if (prev.status === "running") return prev;
      window.setTimeout(() => {
        const report = runTouchSelfCheck(room);
        setCheck({ status: "done", report });
      }, 40);
      return { status: "running" };
    });
  }, [room]);

  const submitRecord = useCallback((): boolean => {
    const session = sessionRef.current;
    if (!session) return false;
    session.endStroke();
    const record = session.toRecord({ haptic: settingsRef.current.haptic, audio: settingsRef.current.audio });
    const ok = onCollectRef.current(record);
    if (ok) {
      hubRef.current?.milestone(`触探记录已提交，线索归属「${room.token}」并与视觉入口共享解锁结果`);
    }
    setSnap(session.snapshot());
    return ok;
  }, [room.token]);

  const setHapticSetting = useCallback((value: boolean) => {
    setHaptic(value);
    settingsRef.current = { ...settingsRef.current, haptic: value };
    if (value) busRef.current?.unlock();
  }, []);

  const setAudioSetting = useCallback((value: boolean) => {
    setAudio(value);
    settingsRef.current = { ...settingsRef.current, audio: value };
    if (value) busRef.current?.unlock();
  }, []);

  return {
    sessionRef,
    pulseAtRef,
    hapticSupported: busRef.current?.hapticSupported ?? false,
    scale,
    setScale: setScaleState,
    haptic,
    setHaptic: setHapticSetting,
    audio,
    setAudio: setAudioSetting,
    announce,
    setAnnounce: setAnnounceState,
    announcement,
    log,
    rhythm,
    snap,
    check,
    unlockAudio,
    beginStroke,
    endStroke,
    handleSample,
    resetRecord,
    runCheck,
    submitRecord,
  };
}
