// src/components/AgentPanel.tsx
import { useRef, useState, useEffect, useCallback } from "react";
import AsciiMascot, { MascotState } from "./AsciiMascot";
import SettingsPanel from "./SettingsPanel";
import { useAgent, useConfig, useExport, TaskForExport } from "../hooks/useTauri";
import styles from "./AgentPanel.module.css";

interface Props {
  onMascotStateChange?: (s: MascotState) => void;
  getTasks?: () => TaskForExport[];
}

export default function AgentPanel({ onMascotStateChange, getTasks }: Props) {
  const { messages, streaming, streamBuffer, error, send, clear } = useAgent();
  const { config }                                                 = useConfig();
  const { exporting, exportSnapshot }                              = useExport();

  const [input,        setInput]        = useState("");
  const [chatOpen,     setChatOpen]     = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportMd,     setExportMd]     = useState<string | null>(null);
  const [copied,       setCopied]       = useState(false);

  const inputRef  = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const mascotState: MascotState =
    exporting  ? "thinking"  :
    streaming  ? "thinking"  :
    chatOpen   ? "listening" : "idle";

  useEffect(() => { onMascotStateChange?.(mascotState); }, [mascotState]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [streamBuffer, messages.length]);

  useEffect(() => {
    if (chatOpen) setTimeout(() => inputRef.current?.focus(), 60);
  }, [chatOpen]);

  const providerLabel = config.provider === "anthropic" ? "claude"
                      : config.provider === "ollama"    ? config.model
                      : config.model;

  // ── export ──────────────────────────────────────────────────────────────────

  const handleExport = useCallback(async () => {
    const tasks = getTasks?.() ?? [];
    const result = await exportSnapshot(tasks);
    if (result) setExportMd(result.markdown);
  }, [getTasks, exportSnapshot]);

  const handleCopy = useCallback(() => {
    if (!exportMd) return;
    navigator.clipboard.writeText(exportMd).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [exportMd]);

  // ── send with context ────────────────────────────────────────────────────────

  const handleSend = useCallback(async () => {
    if (!input.trim() || streaming) return;
    const query = input;
    setInput("");

    // auto-inject fresh context on every message
    const tasks  = getTasks?.() ?? [];
    const result = await exportSnapshot(tasks);
    const ctx    = result?.llm_context;

    await send(query, ctx);
  }, [input, streaming, getTasks, exportSnapshot, send]);

  return (
    <div className={styles.root}>

      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}

      {/* top bar */}
      <div className={styles.topBar}>
        <span className={styles.provLabel}>
          {config.has_key || config.provider === "ollama"
            ? <span className={styles.provActive}>● {providerLabel}</span>
            : <span className={styles.provWarn}>○ no key</span>
          }
        </span>
        <div className={styles.topActions}>
          {/* export button */}
          <button
            className={styles.iconBtn}
            onClick={handleExport}
            disabled={exporting}
            title="export snapshot as markdown"
          >
            {exporting ? "…" : "↓"}
          </button>
          {messages.length > 0 && (
            <button className={styles.iconBtn} onClick={clear} title="clear chat">⌫</button>
          )}
          <button className={styles.iconBtn} onClick={() => setSettingsOpen(true)} title="settings">⚙</button>
        </div>
      </div>

      {/* mascot */}
      <div className={styles.mascotArea}>
        <AsciiMascot state={mascotState} onClick={() => { setChatOpen(o => !o); setExportMd(null); }} />
        {!chatOpen && (
          <div className={styles.idleHint}>
            {exporting ? "gathering state…" : streaming ? "thinking…" : "click to ask"}
          </div>
        )}
      </div>

      {/* export preview */}
      {exportMd && !chatOpen && (
        <div className={styles.exportArea}>
          <div className={styles.exportHeader}>
            <span className={styles.exportTitle}>snapshot.md</span>
            <button className={styles.copyBtn} onClick={handleCopy}>
              {copied ? "✓ copied" : "copy"}
            </button>
            <button className={styles.iconBtn} onClick={() => setExportMd(null)}>×</button>
          </div>
          <pre className={styles.exportPre}>{exportMd}</pre>
        </div>
      )}

      {/* chat */}
      {chatOpen && (
        <div className={styles.chat}>
          <div className={styles.messages} ref={scrollRef}>
            {messages.length === 0 && (
              <div className={styles.emptyHint}>
                ask anything — vigil state is auto-injected as context
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className={`${styles.msg} ${m.role === "user" ? styles.user : styles.asst}`}>
                <span className={styles.role}>{m.role === "user" ? "you" : providerLabel}</span>
                <span className={styles.content}>{m.content}</span>
              </div>
            ))}

            {streaming && streamBuffer && (
              <div className={`${styles.msg} ${styles.asst}`}>
                <span className={styles.role}>{providerLabel}</span>
                <span className={styles.content}>
                  {streamBuffer}<span className={styles.cursor}>▌</span>
                </span>
              </div>
            )}

            {streaming && !streamBuffer && (
              <div className={`${styles.msg} ${styles.asst}`}>
                <span className={styles.role}>{providerLabel}</span>
                <span className={styles.thinking}><span>·</span><span>·</span><span>·</span></span>
              </div>
            )}

            {error && <div className={styles.error}>⚠ {error}</div>}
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
              placeholder="ask vigil… (esc close)"
              disabled={streaming || exporting}
            />
            <button
              className={styles.sendBtn}
              onClick={handleSend}
              disabled={streaming || exporting || !input.trim()}
            >→</button>
          </div>
        </div>
      )}
    </div>
  );
}