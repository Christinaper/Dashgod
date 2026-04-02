// src/components/InfraPanel.tsx
import { useEffect, useState } from "react";
import { IS_TAURI } from "../hooks/useTauri";
import styles from "./InfraPanel.module.css";

interface ClashStatus {
  reachable:    boolean;
  connections:  number;
  upload_mb:    number;
  download_mb:  number;
  active_proxy: string;
}
interface ServiceStatus { name: string; active: boolean; label: string; }
interface InfraSnapshot {
  clash:    ClashStatus;
  services: ServiceStatus[];
  bot_log:  string[];
}

const MOCK: InfraSnapshot = {
  clash: { reachable: true, connections: 12, upload_mb: 34.2,
           download_mb: 210.5, active_proxy: "HK-01" },
  services: [
    { name: "discord-bot", active: true,  label: "discord-bot" },
    { name: "docker",      active: false, label: "docker"      },
  ],
  bot_log: [
    "14:01:22 [INFO] command /status received",
    "14:01:22 [INFO] responded to user#1234",
    "14:03:11 [INFO] soul context loaded — 4 memories",
    "14:18:44 [WARN] rate limit hit, retry in 5s",
    "14:18:50 [INFO] retry ok",
  ],
};

export default function InfraPanel() {
  const [snap,    setSnap]    = useState<InfraSnapshot>(MOCK);
  const [logOpen, setLogOpen] = useState(false);

  useEffect(() => {
    if (!IS_TAURI) return;

    // initial fetch
    (async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      const s = await invoke<InfraSnapshot>("get_infra").catch(() => null);
      if (s) setSnap(s);
    })();

    // subscribe to 15s tick
    let off: (() => void) | null = null;
    (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      off = await listen<InfraSnapshot>("infra://snapshot", (e) => setSnap(e.payload));
    })();
    return () => { off?.(); };
  }, []);

  const { clash, services, bot_log } = snap;

  return (
    <div className={styles.root}>
      <div className="panel-label">infra</div>

      {/* Clash */}
      <div className={styles.row}>
        <span className={styles.dot}
              style={{ color: clash.reachable ? "var(--green)" : "var(--red)" }}>
          ●
        </span>
        <span className={styles.label}>clash</span>
        <span className={styles.value}>
          {clash.reachable
            ? <>{clash.connections} conn · {clash.active_proxy}</>
            : "unreachable"}
        </span>
      </div>

      {clash.reachable && (
        <div className={styles.subrow}>
          <span className={styles.dim}>↑ {clash.upload_mb.toFixed(1)} MB</span>
          <span className={styles.dim}>↓ {clash.download_mb.toFixed(1)} MB</span>
        </div>
      )}

      {/* WSL services */}
      {services.map((s) => (
        <div key={s.name} className={styles.row}>
          <span className={styles.dot}
                style={{ color: s.active ? "var(--green)" : "var(--red)" }}>
            ●
          </span>
          <span className={styles.label}>{s.label}</span>
          <span className={styles.value} style={{ color: s.active ? "var(--sub)" : "var(--red)" }}>
            {s.active ? "running" : "stopped"}
          </span>
        </div>
      ))}

      {/* bot log */}
      {bot_log.length > 0 && (
        <div className={styles.logSection}>
          <button
            className={styles.logToggle}
            onClick={() => setLogOpen((o) => !o)}
          >
            {logOpen ? "▾" : "▸"} bot log
            <span className={styles.logCount}>{bot_log.length} lines</span>
          </button>
          {logOpen && (
            <div className={styles.logLines}>
              {bot_log.map((line, i) => (
                <div key={i} className={styles.logLine}>
                  {line}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}