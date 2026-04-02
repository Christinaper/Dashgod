// src/components/AgentPanel.tsx
import { useRef, useState, useEffect } from "react";
import Mascot, { MascotState } from "./Mascot";
import SettingsPanel from "./SettingsPanel";
import { useAgent, useConfig } from "../hooks/useTauri";
import styles from "./AgentPanel.module.css";

interface Props {
  onMascotStateChange?: (s: MascotState) => void;
}

export default function AgentPanel({onMascotStateChange}: Props) {
  const { messages, streaming, streamBuffer, error, send, clear } = useAgent();
  const { config } = useConfig();

  const [input,        setInput]        = useState("");
  const [chatOpen,     setChatOpen]     = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const inputRef  = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const mascotState: MascotState =
    streaming         ? "thinking"  :
    chatOpen          ? "listening" : "idle";

  // auto-scroll on new tokens
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [streamBuffer, messages.length]);

  // focus input when chat opens
  useEffect(() => {
    if (chatOpen) setTimeout(() => inputRef.current?.focus(), 60);
  }, [chatOpen]);

  // 在 mascotState 变化时通知父层：
  useEffect(() => {
    onMascotStateChange?.(mascotState);
  }, [mascotState]);

  const handleSend = () => {
    if (!input.trim() || streaming) return;
    send(input);
    setInput("");
  };

  const handleMascot = () => {
    if (!chatOpen) setChatOpen(true);
    else if (!streaming) inputRef.current?.focus();
  };

  const providerLabel = config.provider === "anthropic" ? "claude" :
                        config.provider === "ollama"    ? config.model :
                        config.model;

  return (
    <div className={styles.root}>

      {/* settings overlay */}
      {settingsOpen && (
        <SettingsPanel onClose={() => setSettingsOpen(false)} />
      )}

      {/* top bar */}
      <div className={styles.topBar}>
        <span className={styles.provLabel}>
          {config.has_key || config.provider === "ollama"
            ? <span className={styles.provActive}>● {providerLabel}</span>
            : <span className={styles.provWarn}>○ no key — open settings</span>
          }
        </span>
        <div className={styles.topActions}>
          {messages.length > 0 && (
            <button className={styles.iconBtn} onClick={clear} title="clear chat">
              ⌫
            </button>
          )}
          <button
            className={styles.iconBtn}
            onClick={() => setSettingsOpen(true)}
            title="settings"
          >
            ⚙
          </button>
        </div>
      </div>

      {/* mascot */}
      <div className={styles.mascotArea}>
        <Mascot state={mascotState} onClick={handleMascot} />
        {!chatOpen && (
          <div className={styles.idleHint}>
            {streaming ? "thinking…" : "click to talk"}
          </div>
        )}
      </div>

      {/* chat area */}
      {chatOpen && (
        <div className={styles.chat}>
          <div className={styles.messages} ref={scrollRef}>
            {messages.length === 0 && (
              <div className={styles.emptyHint}>
                say something…
              </div>
            )}

            {messages.map((m, i) => (
              <div
                key={i}
                className={`${styles.msg} ${m.role === "user" ? styles.user : styles.assistant}`}
              >
                <span className={styles.role}>
                  {m.role === "user" ? "you" : providerLabel}
                </span>
                <span className={styles.content}>{m.content}</span>
              </div>
            ))}

            {/* streaming buffer */}
            {streaming && streamBuffer && (
              <div className={`${styles.msg} ${styles.assistant}`}>
                <span className={styles.role}>{providerLabel}</span>
                <span className={styles.content}>
                  {streamBuffer}
                  <span className={styles.cursor}>▌</span>
                </span>
              </div>
            )}

            {/* thinking indicator (before first token) */}
            {streaming && !streamBuffer && (
              <div className={`${styles.msg} ${styles.assistant}`}>
                <span className={styles.role}>{providerLabel}</span>
                <span className={styles.thinking}>
                  <span>·</span><span>·</span><span>·</span>
                </span>
              </div>
            )}

            {error && (
              <div className={styles.error}>⚠ {error}</div>
            )}
          </div>

          <div className={styles.inputRow}>
            <input
              ref={inputRef}
              className={styles.input}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
                if (e.key === "Escape") setChatOpen(false);
              }}
              placeholder="ask anything… (esc to close)"
              disabled={streaming}
            />
            <button
              className={styles.sendBtn}
              onClick={handleSend}
              disabled={streaming || !input.trim()}
            >
              →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}