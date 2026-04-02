// src/components/TaskPanel.tsx
import { useState, useEffect } from "react";
import styles from "./TaskPanel.module.css";

interface Task {
  id: number; text: string; done: boolean;
  list: "today" | "backlog"; doneAt?: string;
}

const SEED: Task[] = [
  { id:1, text:"set up watch_roots in settings", done:false, list:"today"   },
  { id:2, text:"configure bot log path",          done:false, list:"today"   },
  { id:3, text:"write Soul.md v2",                done:false, list:"backlog" },
  { id:4, text:"VPS initial setup",               done:false, list:"backlog" },
  { id:5, text:"Docker compose for bot",          done:false, list:"backlog" },
  { id:6, text:"photo preset git init",           done:false, list:"backlog" },
  { id:7, text:"WSL2 snapshot backup",            done:false, list:"backlog" },
];

const KEY = "vigil:tasks";
const load  = (): Task[] => { try { const r = localStorage.getItem(KEY); if (r) return JSON.parse(r); } catch {} return SEED; };
const persist = (t: Task[]) => { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch {} };
const ts = () => new Date().toTimeString().slice(0,5);

type Tab = "today" | "backlog";

export default function TaskPanel() {
  const [tasks,    setTasks]    = useState<Task[]>(load);
  const [tab,      setTab]      = useState<Tab>("today");
  const [doneOpen, setDoneOpen] = useState(false);
  const [draft,    setDraft]    = useState("");

  useEffect(() => persist(tasks), [tasks]);

  const mut = (fn: (t: Task[]) => Task[]) => setTasks(fn);

  const toggle   = (id: number) => mut(ts2 => ts2.map(t =>
    t.id===id ? {...t, done:!t.done, doneAt:!t.done?ts():undefined} : t));
  const remove   = (id: number) => mut(ts2 => ts2.filter(t => t.id!==id));
  const pickToday= (id: number) => mut(ts2 => ts2.map(t => t.id===id?{...t,list:"today" as Tab}:t));
  const add = () => {
    if (!draft.trim()) return;
    mut(ts2 => [...ts2, {id:Date.now(), text:draft.trim(), done:false, list:tab}]);
    setDraft("");
  };

  const open = tasks.filter(t => t.list===tab && !t.done);
  const done = tasks.filter(t => t.list===tab &&  t.done);

  return (
    <div className={styles.root}>
      <div className={styles.tabs}>
        {(["today","backlog"] as Tab[]).map(t => (
          <button key={t}
            className={`${styles.tab} ${tab===t?styles.active:""}`}
            onClick={() => setTab(t)}>
            {t}
            <span className={styles.cnt}>{tasks.filter(x=>x.list===t&&!x.done).length}</span>
          </button>
        ))}
      </div>

      <div className={styles.list}>
        {open.map(t => (
          <div key={t.id} className={styles.item}>
            <button className={styles.chk} onClick={()=>toggle(t.id)}>□</button>
            <span className={styles.txt}>{t.text}</span>
            {tab==="backlog" && (
              <button className={styles.pick} onClick={()=>pickToday(t.id)} title="→ today">→</button>
            )}
            <button className={styles.del} onClick={()=>remove(t.id)}>×</button>
          </div>
        ))}
        {open.length===0 && (
          <div className={styles.empty}>
            {tab==="today" ? "nothing for today · pick from backlog →" : "backlog clear"}
          </div>
        )}
        {done.length>0 && (
          <>
            <button className={styles.doneToggle} onClick={()=>setDoneOpen(o=>!o)}>
              {doneOpen?"▾":"▸"} done <span className={styles.cnt}>{done.length}</span>
            </button>
            {doneOpen && done.map(t => (
              <div key={t.id} className={`${styles.item} ${styles.done}`}>
                <button className={styles.chk} onClick={()=>toggle(t.id)}>▪</button>
                <span className={styles.txt}>{t.text}</span>
                {t.doneAt && <span className={styles.doneAt}>{t.doneAt}</span>}
                <button className={styles.del} onClick={()=>remove(t.id)}>×</button>
              </div>
            ))}
          </>
        )}
      </div>

      <div className={styles.addRow}>
        <input className={styles.input} value={draft}
          onChange={e=>setDraft(e.target.value)}
          onKeyDown={e=>e.key==="Enter"&&add()}
          placeholder={`+ ${tab}…`} />
      </div>
    </div>
  );
}