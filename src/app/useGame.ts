import { useEffect, useState } from "react";
import type { LayerMode, Point, Pose } from "@/shared/types";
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
export function useGame() {
  const [game, setGame] = useState(loadGame);
  const [mode, setMode] = useState<LayerMode>("combined");
  const [zoom, setZoom] = useState(1);
  const [saved, setSaved] = useState(true);
  const room = getRoom(game.active);
  const run = currentRun(game);
  const reading = inspect(room, run, mode);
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
  return {
    game,
    mode,
    setMode,
    zoom,
    setZoom,
    saved,
    room,
    run,
    reading,
    collected,
    select,
    pose,
    setRail,
    onScan,
    reset: () =>
      setGame((prev) => updateRun(prev, { pose: freshRun(prev.active).pose })),
    hint: () =>
      setGame((prev) =>
        updateRun(prev, { hints: Math.min(3, currentRun(prev).hints + 1) }),
      ),
  };
}
