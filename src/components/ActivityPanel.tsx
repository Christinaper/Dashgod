// src/components/ActivityPanel.tsx
import { useEffect, useState } from "react";
import { IS_TAURI } from "../hooks/useTauri";
import styles from "./ActivityPanel.module.css";

interface ActivityEvent {
  kind:    "commit" | "botevent" | "note" | "system";
  time:    string;
  source:  string;
  summary: string;
  detail?: string;
}
interface DaySummary {
  commit_count: number;
  repos_active: string[];
  first_commit: string | null;
  last_commit:  string | null;
}

const MOCK_EVENTS: ActivityEvent[] = [
  { kind: "commit", time: "09:14", source: "dashgod",      summary: "a3f2c1d feat: infra panel layout" },
  { kind: "commit", time: "10:02", source: "dashgod",      summary: "8b1e92a fix: clash api timeout" },
  { kind: "commit", time: "11:38", source: "discord-bot",  summary: "2d4f8aa refactor: soul.md context loader" },
  { kind: "commit", time: "13:55", source: "dashgod",      summary: "c9a3f12 feat: activity stream panel" },
];
const MOCK_SUMMARY: DaySummary = {
  commit_count: 4, repos_active: ["dashgod", "discord-bot"],
  first_commit: "09:14", last_commit: "13:55",
};

const KIND_COLOR: Record<string, string> = {
  commit:   "var(--green)",
  botevent: "var(--blue)",
  note:     "var(--amber)",
  system:   "var(--dim)",
};
const KIND_PREFIX: Record<string, string> = {
  commit:   "git",
  botevent: "bot",
  note:     "note",
  system:   "sys",
};

export default function ActivityPanel() {
  const [events,  setEvents]  = useState<ActivityEvent[]>(MOCK_EVENTS);
  const [summary, setSummary] = useState<DaySummary>(MOCK_SUMMARY);

  useEffect(() => {
    if (!IS_TAURI) return;
    (async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      const [evs, sum] = await Promise.all([
        invoke<ActivityEvent[]>("get_activity").catch(() => []),
        invoke<DaySummary>("get_day_summary").catch(() => MOCK_SUMMARY),
      ]);
      if (evs.length) setEvents(evs);
      setSummary(sum);
    })();

    let off1: (() => void) | null = null;
    let off2: (() => void) | null = null;
    (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      off1 = await listen<ActivityEvent[]>("activity://events",  (e) => setEvents(e.payload));
      off2 = await listen<DaySummary>     ("activity://summary", (e) => setSummary(e.payload));
    })();
    return () => { off1?.(); off2?.(); };
  }, []);

  return (
    <div className={styles.root}>
      <div className="panel-label">
        today
        <span className={styles.countPill}>
          {summary.commit_count} commits
        </span>
      </div>

      {/* summary strip */}
      <div className={styles.summaryStrip}>
        {summary.repos_active.map((r) => (
          <span key={r} className={styles.repoTag}>{r}</span>
        ))}
        {summary.first_commit && (
          <span className={styles.timeRange}>
            {summary.first_commit} → {summary.last_commit}
          </span>
        )}
      </div>

      {/* event stream */}
      <div className={styles.stream}>
        {events.length === 0 && (
          <div className={styles.empty}>
            no activity yet today
            {!IS_TAURI && " · add watch_roots in settings"}
          </div>
        )}
        {events.map((e, i) => (
          <div key={i} className={styles.event}>
            <span className={styles.time}>{e.time}</span>
            <span
              className={styles.kind}
              style={{ color: KIND_COLOR[e.kind] ?? "var(--dim)" }}
            >
              {KIND_PREFIX[e.kind] ?? e.kind}
            </span>
            <span className={styles.source}>{e.source}</span>
            <span className={styles.summary}>{e.summary}</span>
          </div>
        ))}
      </div>
    </div>
  );
}