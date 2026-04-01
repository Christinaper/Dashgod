import { useState, useEffect, useRef } from "react";
import styles from "./LogPanel.module.css";

interface LogLine { id: number; text: string; level: "info"|"ok"|"warn"|"dim"; }

const BOOT: LogLine[] = [
  { id:1, text:"── dashgod v0.1 ──", level:"dim" },
  { id:2, text:"✓ tauri runtime ready", level:"ok" },
  { id:3, text:"✓ sys stats emitting 1Hz", level:"ok" },
  { id:4, text:"⊙ agent stub active — connect API in lib.rs", level:"warn" },
];

export default function LogPanel({ extraLines }: { extraLines?: LogLine[] }) {
  const [lines, setLines] = useState<LogLine[]>(BOOT);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (extraLines?.length) setLines(l => [...l, ...extraLines]);
  }, [extraLines]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior:"smooth" }); }, [lines]);

  const colorClass = (l: LogLine["level"]) =>
    l==="ok"?"green": l==="warn"?"amber": l==="dim"?"dim":"sub";

  return (
    <div className={styles.root}>
      <div className="panel-label">log</div>
      <div className={styles.scroll}>
        {lines.map(l => (
          <div key={l.id} className={`${styles.line} ${styles[colorClass(l)]}`}>
            {l.text}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}