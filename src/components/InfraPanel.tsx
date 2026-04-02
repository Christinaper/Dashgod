// src/components/InfraPanel.tsx
// K9s-style: color dot = health at a glance. Text is secondary.
// Numbers not words. Error detail behind a tap.

import { useEffect, useState } from "react";
import { IS_TAURI } from "../hooks/useTauri";
import styles from "./InfraPanel.module.css";

interface ClashStatus {
  reachable:    boolean;
  connections:  number;
  upload_mb:    number;
  download_mb:  number;
  active_proxy: string;
  error?:       string;
}
interface ServiceStatus { label: string; active: boolean; }
interface InfraSnapshot {
  clash:    ClashStatus;
  services: ServiceStatus[];
  bot_log:  string[];
}

const MOCK: InfraSnapshot = {
  clash:    { reachable: true, connections: 12, upload_mb: 34.2,
              download_mb: 210.5, active_proxy: "HK-01" },
  services: [
    { label: "discord-bot", active: true  },
    { label: "docker",      active: false },
  ],
  bot_log: [
    "14:01 [INFO] /status received",
    "14:03 [INFO] soul context — 4 memories",
    "14:18 [WARN] rate limit, retry 5s",
    "14:18 [INFO] retry ok",
  ],
};

export default function InfraPanel() {
  const [snap,      setSnap]      = useState<InfraSnapshot>(MOCK);
  const [errOpen,   setErrOpen]   = useState(false);
  const [logOpen,   setLogOpen]   = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    if (!IS_TAURI) return;
    setRefreshing(true);
    const { invoke } = await import("@tauri-apps/api/core");
    const s = await invoke<InfraSnapshot>("get_infra").catch(() => null);
    if (s) setSnap(s);
    setRefreshing(false);
  };

  useEffect(() => {
    refresh();
    if (!IS_TAURI) return;
    let off: (() => void) | null = null;
    (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      off = await listen<InfraSnapshot>("infra://snapshot", e => setSnap(e.payload));
    })();
    return () => { off?.(); };
  }, []);

  const { clash, services, bot_log } = snap;

  return (
    <div className={styles.root}>
      <div className="panel-label">
        infra
        <button className={styles.refresh} onClick={refresh}>
          {refreshing ? "…" : "↺"}
        </button>
      </div>

      <div className={styles.grid}>

        {/* Clash row */}
        <div className={styles.row}>
          <span
            className={styles.dot}
            style={{ color: clash.reachable ? "var(--green)" : "var(--red)" }}
          >●</span>
          <span className={styles.label}>clash</span>
          {clash.reachable ? (
            <span className={styles.value}>
              <span className={styles.num}>{clash.connections}</span>
              <span className={styles.unit}>conn</span>
              <span className={styles.proxy}>{clash.active_proxy}</span>
            </span>
          ) : (
            <span className={styles.errLine}>
              ✗
              {clash.error && (
                <button
                  className={styles.why}
                  onClick={() => setErrOpen(o => !o)}
                >{errOpen ? "▾" : "▸"} why</button>
              )}
            </span>
          )}
        </div>

        {/* traffic sub-row */}
        {clash.reachable && (
          <div className={styles.traffic}>
            <span>↑{clash.upload_mb.toFixed(0)}MB</span>
            <span>↓{clash.download_mb.toFixed(0)}MB</span>
          </div>
        )}

        {/* error detail */}
        {!clash.reachable && errOpen && clash.error && (
          <div className={styles.errDetail}>{clash.error}</div>
        )}

        {/* service dots */}
        {services.map(s => (
          <div key={s.label} className={styles.row}>
            <span
              className={styles.dot}
              style={{ color: s.active ? "var(--green)" : "var(--red)" }}
            >●</span>
            <span className={styles.label}>{s.label}</span>
            <span
              className={styles.value}
              style={{ color: s.active ? "var(--dim)" : "var(--red)" }}
            >{s.active ? "up" : "down"}</span>
          </div>
        ))}

        {/* bot log toggle */}
        {bot_log.length > 0 && (
          <div className={styles.logSection}>
            <button
              className={styles.logToggle}
              onClick={() => setLogOpen(o => !o)}
            >
              {logOpen ? "▾" : "▸"} log
              <span className={styles.logMeta}>
                {bot_log[bot_log.length - 1]?.slice(0, 28)}…
              </span>
            </button>
            {logOpen && (
              <div className={styles.logLines}>
                {bot_log.map((l, i) => {
                  const cls = l.includes("[WARN]")  ? styles.warn
                            : l.includes("[ERROR]") ? styles.err
                            : styles.logLine;
                  return <div key={i} className={cls}>{l}</div>;
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}