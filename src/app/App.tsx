import { AudioLines, BookOpen, CircleCheck, ChevronRight } from "lucide-react";
import { FilterControls } from "@/features/filter";
import { RailControl } from "@/features/mechanism";
import { LayerControls } from "@/features/patterns";
import { Readout } from "@/features/clues";
import { Archive, RoomMap, rooms } from "@/features/progress";
import { ReadModeSwitch, TouchPanel, TouchReader, useTouchProbe } from "@/features/touch";
import { useGame } from "./useGame";
import { Stage } from "./Stage";

export function App() {
  const s = useGame();
  const touch = useTouchProbe(s.room, s.submitTouch);
  const next = rooms[rooms.findIndex((room) => room.id === s.room.id) + 1];
  return (
    <>
      <header className="topbar">
        <div className="identity">
          <span className="mark">
            <AudioLines size={25} />
          </span>
          <div>
            <h1>条纹档案</h1>
            <p>FRINGE ARCHIVE</p>
          </div>
        </div>
        <span className="save-state">
          <CircleCheck size={15} />{" "}
          {s.saved ? "本地进度已保存" : "本地进度保存失败"}
        </span>
      </header>
      <main className="layout">
        <aside className="left-rail">
          <RoomMap game={s.game} onSelect={s.select} />
          <Archive findings={s.game.findings} />
        </aside>
        <section className="work">
          <header className="room-title">
            <div>
              <p>
                档案室 <ChevronRight size={12} /> {s.room.code}
              </p>
              <h2>{s.room.name}</h2>
            </div>
            <span className="material">
              <BookOpen size={15} /> {s.room.material}
            </span>
          </header>
          <ReadModeSwitch value={s.readMode} onChange={s.setReadMode} />
          {s.readMode === "visual" ? (
            <Stage
              key={s.room.id}
              room={s.room}
              run={s.run}
              mode={s.mode}
              zoom={s.zoom}
              ready={s.reading.ready}
              onZoom={s.setZoom}
              onPose={s.pose}
              onScan={s.onScan}
            />
          ) : (
            <TouchReader key={s.room.id} room={s.room} probe={touch} />
          )}
          <footer className="stage-footer">
            <span>
              <i className={s.reading.ready ? "ready-dot" : ""} />
              {s.reading.ready ? "印记可辨识" : "滤片待校合"}
            </span>
            {s.collected && next && (
              <button className="next" onClick={() => s.select(next.id)}>
                进入{next.name}
                <ChevronRight size={16} />
              </button>
            )}
            {s.game.findings.length === rooms.length && (
              <strong>全部档案室已解锁</strong>
            )}
          </footer>
        </section>
        <aside className="instrument" aria-label="操作面板">
          <LayerControls mode={s.mode} onMode={s.setMode} />
          <FilterControls pose={s.run.pose} onPose={s.pose} onReset={s.reset} />
          <RailControl rail={s.run.rail} onRail={s.setRail} />
          {s.readMode === "touch" && (
            <TouchPanel
              room={s.room}
              ready={s.mechanism.ready}
              collected={s.collected}
              probe={touch}
            />
          )}
          <Readout
            room={s.room}
            hints={s.run.hints}
            ready={s.reading.ready}
            collected={s.collected}
            quality={s.reading.quality}
            onHint={s.hint}
            onScan={() => s.onScan()}
          />
        </aside>
      </main>
    </>
  );
}
