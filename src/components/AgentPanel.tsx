import { useRef, useState } from "react";
import Mascot, { MascotState } from "./Mascot";
import { useAgent } from "../hooks/useTauri";
import styles from "./AgentPanel.module.css";

export default function AgentPanel() {
  const { messages, streaming, streamBuffer, send } = useAgent();
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const mascotState: MascotState =
    streaming ? "thinking" :
    open ? "listening" : "idle";

  const handleSend = () => {
    send(input);
    setInput("");
  };

  const handleMascotClick = () => {
    setOpen(o => !o);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  return (
    <div className={styles.root}>
      <div className={styles.mascotArea}>
        <Mascot state={mascotState} onClick={handleMascotClick} />
        {!open && (
          <div className={styles.hint}>
            {streaming ? "thinking…" : "click to talk"}
          </div>
        )}
      </div>

      {open && (
        <div className={styles.chatArea}>
          <div className={styles.messages} ref={scrollRef}>
            {messages.map((m, i) => (
              <div key={i} className={`${styles.msg} ${m.role === "user" ? styles.user : styles.assistant}`}>
                <span className={styles.role}>{m.role === "user" ? "you" : "claude"}</span>
                <span className={styles.content}>{m.content}</span>
              </div>
            ))}
            {streaming && streamBuffer && (
              <div className={`${styles.msg} ${styles.assistant}`}>
                <span className={styles.role}>claude</span>
                <span className={styles.content}>{streamBuffer}<span className={styles.cursor}>▌</span></span>
              </div>
            )}
          </div>
          <div className={styles.inputRow}>
            <input
              ref={inputRef}
              className={styles.input}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && !e.shiftKey && handleSend()}
              placeholder="ask claude…"
              disabled={streaming}
            />
            <button className={styles.send} onClick={handleSend} disabled={streaming}>→</button>
          </div>
        </div>
      )}
    </div>
  );
}