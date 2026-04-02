// src/components/ActivitySummary.tsx
// One-line today summary. No scrollable list —副屏扫一眼原则.
// Lives in the left column as a compact strip.

import { useEffect, useState } from "react";
import { IS_TAURI } from "../hooks/useTauri";
import styles from "./ActivitySummary.module.css";

interface DaySummary {
  commit_count: number;
  repos_active: string[];
  first_commit: string | null;
  last_commit:  string | null;
}

const MOCK: DaySummary = {
  commit_count: 4,
  repos_active: ["vigil", "discord-bot"],
  first_commit: "09:14",
  last_commit:  "14:02",
};

export default function ActivitySummary() {
  const [summary, setSummary] = useState<DaySummary>(MOCK);

  useEffect(() => {
    if (!IS_TAURI) return;
    (async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      const s = await invoke<DaySummary>("get_day_summary").catch(() => null);
      if (s) setSummary(s);
    })();

    let off: (() => void) | null = null;
    (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      off = await listen<DaySummary>("activity://summary", e => setSummary(e.payload));
    })();
    return () => { off?.(); };
  }, []);

  // Build one-liner
  const { commit_count, repos_active, first_commit, last_commit } = summary;

  const repoStr = repos_active.length > 0
    ? repos_active.join(", ")
    : "—";

  const timeRange = first_commit && last_commit
    ? `${first_commit} → ${last_commit}`
    : first_commit
    ? `since ${first_commit}`
    : null;

  return (
    <div className={styles.root}>
      <div className="panel-label">today</div>
      <div className={styles.line}>
        {commit_count === 0 ? (
          <span className={styles.zero}>no commits yet</span>
        ) : (
          <>
            <span className={styles.count}>{commit_count}</span>
            <span className={styles.sep}>commits</span>
            <span className={styles.repos}>{repoStr}</span>
            {timeRange && (
              <>
                <span className={styles.sep}>·</span>
                <span className={styles.time}>{timeRange}</span>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}