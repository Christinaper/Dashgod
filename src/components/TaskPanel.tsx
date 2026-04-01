// src/components/TaskPanel.tsx
import { useState } from "react";
import styles from "./TaskPanel.module.css";

interface Task { id: number; text: string; done: boolean; }

const SEED: Task[] = [
  { id: 1, text: "review shoot from yesterday", done: false },
  { id: 2, text: "set up NR presets for ISO 3200", done: false },
  { id: 3, text: "connect Anthropic API key", done: false },
];

export default function TaskPanel() {
  const [tasks, setTasks] = useState<Task[]>(SEED);
  const [draft, setDraft] = useState("");

  const toggle = (id: number) =>
    setTasks((t) => t.map((x) => (x.id === id ? { ...x, done: !x.done } : x)));

  const add = () => {
    if (!draft.trim()) return;
    setTasks((t) => [...t, { id: Date.now(), text: draft.trim(), done: false }]);
    setDraft("");
  };

  const remove = (id: number) => setTasks((t) => t.filter((x) => x.id !== id));

  const open = tasks.filter((t) => !t.done);
  const done = tasks.filter((t) => t.done);

  return (
    <div className={styles.root}>
      <div className="panel-label">
        tasks
        <span className={styles.count}>{open.length} open</span>
      </div>

      <div className={styles.list}>
        {open.map((t) => (
          <div key={t.id} className={styles.item} onClick={() => toggle(t.id)}>
            <span className={styles.box}>□</span>
            <span className={styles.text}>{t.text}</span>
            <button className={styles.del} onClick={(e) => { e.stopPropagation(); remove(t.id); }}>×</button>
          </div>
        ))}
        {done.map((t) => (
          <div key={t.id} className={`${styles.item} ${styles.done}`} onClick={() => toggle(t.id)}>
            <span className={styles.box}>▪</span>
            <span className={styles.text}>{t.text}</span>
          </div>
        ))}
      </div>

      <div className={styles.addRow}>
        <input
          className={styles.input}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="new task…"
        />
      </div>
    </div>
  );
}