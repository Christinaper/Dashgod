// src/App.tsx
import { useState } from "react";
import SysPanel      from "./components/SysPanel";
import TaskPanel     from "./components/TaskPanel";
import InfraPanel    from "./components/InfraPanel";
import ActivitySummary from "./components/ActivitySummary";
import AgentPanel    from "./components/AgentPanel";
import AsciiMascot, { MascotState } from "./components/AsciiMascot";
import { useSysStats, closeWindow, minimizeWindow, dragWindow } from "./hooks/useTauri";
import styles from "./App.module.css";

export default function App() {
  const stats                       = useSysStats();
  const [mascotState, setMascotState] = useState<MascotState>("idle");
  // const [tasks, setTasks] = useState<Task[]>(loadTasks());

  return (
    <div className={styles.shell}>

      {/* ── title bar ─────────────────────────────────────────────────────── */}
      <div
        className={styles.titleBar}
        data-tauri-drag-region
        onMouseDown={() => dragWindow()}
      >
        <span className={styles.appName}>vigil</span>
        <span className={styles.titleSep}>·</span>
        <span className={styles.cpuBadge}>
          cpu {stats.cpu_usage.toFixed(0)}%
        </span>
        <span className={styles.memBadge}>
          mem {stats.mem_pct.toFixed(0)}%
        </span>
        <div className={styles.spacer} />
        <button className={styles.winBtn} onClick={minimizeWindow}>–</button>
        <button className={styles.winBtn}
                style={{ color: "var(--red)" }}
                onClick={closeWindow}>×</button>
      </div>

      {/* ── main layout C ─────────────────────────────────────────────────── */}
      {/* left: 3 stacked panels | right: agent panel */}
      <div className={styles.layout}>

        {/* left column */}
        <div className={styles.leftCol}>

          {/* row 1: sys stats */}
          <div className={styles.slot} style={{ flex: "0 0 auto" }}>
            <SysPanel />
          </div>

          {/* row 2: infra (clash + services + bot log) */}
          <div className={styles.slot}>
            <InfraPanel />
          </div>

          {/* row 3: today activity stream */}
          <div className={styles.slot}>
            <ActivitySummary />
          </div>

        </div>

        {/* right column: tasks + agent */}
        <div className={styles.rightCol}>

          {/* top: task list */}
          <div className={styles.taskSlot}>
            <TaskPanel />
          </div>

          {/* bottom: agent panel */}
          <div className={styles.agentSlot}>
            <AgentPanel onMascotStateChange={setMascotState} />
          </div>

        </div>
      </div>

      {/* ── status bar ────────────────────────────────────────────────────── */}
      <div className={styles.statusBar}>
        <AsciiMascot state={mascotState} />
        <span className={styles.sbSep}>·</span>
        <span className={styles.sbItem}>{stats.timestamp}</span>
        <span className={styles.sbSep}>·</span>
        <span className={styles.sbItem}>
          {stats.mem_used_gb.toFixed(1)}/{stats.mem_total_gb.toFixed(0)} GB
        </span>
        <div className={styles.sbSpacer} />
        <span className={styles.sbItem} style={{ color: "var(--dim)" }}>
          vigil v0.3
        </span>
      </div>

    </div>
  );
}