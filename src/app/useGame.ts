import { useEffect, useState } from "react";
import type { LayerMode, Point, Pose, ReadMode } from "@/shared/types";
import {
  currentRun,
  getRoom,
  hasFinding,
  isOpen,
  loadGame,
  saveGame,
  updateRun,
  collect,
  freshRun,
} from "@/features/progress";
import { inspect, scan } from "@/features/clues";
import { validDetent } from "@/features/mechanism";
import { isTouchRecordSubmittable } from "@/features/touch/model/session";
import type { TouchRecord } from "@/features/touch/model/types";
export function useGame() {
  const [game, setGame] = useState(loadGame);
  const [mode, setMode] = useState<LayerMode>("combined");
  const [readMode, setReadMode] = useState<ReadMode>("visual");
  const [zoom, setZoom] = useState(1);
  const [saved, setSaved] = useState(true);
  const room = getRoom(game.active);
  const run = currentRun(game);
  const reading = inspect(room, run, mode);
  const mechanism = inspect(room, run, "combined");
  const collected = hasFinding(game, room.id);
  useEffect(() => {
    setSaved(saveGame(game));
  }, [game]);
  const select = (id: string) => {
    if (!isOpen(game, id)) return;
    setGame((prev) => ({ ...prev, active: id }));
    setMode("combined");
    setZoom(1);
  };
  const pose = (value: Pose) =>
    setGame((prev) => updateRun(prev, { pose: value }));
  const setRail = (rail: number) => {
    if (validDetent(rail)) setGame((prev) => updateRun(prev, { rail }));
  };
  const onScan = (point?: Point) =>
    setGame((prev) => {
      const finding = scan(getRoom(prev.active), currentRun(prev), mode, point);
      return finding ? collect(prev, finding) : prev;
    });
  /**
   * 指尖触探记录提交：与视觉入口共用同一机关校合状态、
   * 同一 room.token 线索归属与 collect → 解锁链路；
   * 额外要求记录本身满足真实边界接触与缺口顺序闸门。
   */
  const submitTouch = (record: TouchRecord): boolean => {
    const activeRoom = getRoom(game.active);
    const activeRun = currentRun(game);
    const aligned = inspect(activeRoom, activeRun, "combined");
    if (!aligned.ready || !isTouchRecordSubmittable(record, activeRoom)) return false;
    setGame((prev) =>
      collect(prev, {
        roomId: activeRoom.id,
        token: activeRoom.token,
        pose: { ...activeRun.pose },
        rail: activeRun.rail,
      }),
    );
    return true;
  };
  return {
    game,
    mode,
    setMode,
    readMode,
    setReadMode,
    zoom,
    setZoom,
    saved,
    room,
    run,
    reading,
    mechanism,
    collected,
    select,
    pose,
    setRail,
    onScan,
    submitTouch,
    reset: () =>
      setGame((prev) => updateRun(prev, { pose: freshRun(prev.active).pose })),
    hint: () =>
      setGame((prev) =>
        updateRun(prev, { hints: Math.min(3, currentRun(prev).hints + 1) }),
      ),
  };
}
