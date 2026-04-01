// src/components/SysPanel.tsx
import { useMemo } from "react";
import { useSysStats } from "../hooks/useTauri";
import styles from "./SysPanel.module.css";

const HISTORY_LEN = 40;
const history: number[] = Array(HISTORY_LEN).fill(0);

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const w = 120, h = 28;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = h - (v / max) * (h - 2) - 1;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  return (
    <svg width={w} height={h} style={{ display: "block", overflow: "visible" }}>
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth="1"
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity="0.7"
      />
      {values.length > 0 && (
        <circle
          cx={w}
          cy={h - (values[values.length - 1] / max) * (h - 2) - 1}
          r="2"
          fill={color}
        />
      )}
    </svg>
  );
}

export default function SysPanel() {
  const stats = useSysStats();

  // keep rolling history
  useMemo(() => {
    history.push(stats.cpu_usage);
    if (history.length > HISTORY_LEN) history.shift();
  }, [stats.cpu_usage]);

  const cpuSnap = [...history];

  return (
    <div className={styles.root}>
      <div className="panel-label">system</div>

      {/* clock */}
      <div className={styles.clock}>{stats.timestamp}</div>

      {/* CPU */}
      <div className={styles.metric}>
        <div className={styles.metricRow}>
          <span className="muted">cpu</span>
          <span className="green">{stats.cpu_usage.toFixed(1)}%</span>
        </div>
        <Sparkline values={cpuSnap} color="var(--green)" />
      </div>

      {/* mem */}
      <div className={styles.metric}>
        <div className={styles.metricRow}>
          <span className="muted">mem</span>
          <span className="blue">{stats.mem_pct.toFixed(0)}%</span>
        </div>
        <div className={styles.barTrack}>
          <div
            className={styles.barFill}
            style={{
              width: `${stats.mem_pct.toFixed(0)}%`,
              background: stats.mem_pct > 85 ? "var(--red)" : "var(--blue)",
            }}
          />
        </div>
        <div className={styles.barSub}>
          {stats.mem_used_gb.toFixed(1)} / {stats.mem_total_gb.toFixed(0)} GB
        </div>
      </div>

      {/* uptime placeholder */}
      <div className={styles.metric}>
        <div className={styles.metricRow}>
          <span className="muted">net</span>
          <span className="sub">— kb/s</span>
        </div>
        <div className={styles.placeholder}>add sysinfo network in lib.rs</div>
      </div>
    </div>
  );
}