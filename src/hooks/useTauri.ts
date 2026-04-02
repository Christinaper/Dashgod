// src/hooks/useTauri.ts
import { useEffect, useRef, useState, useCallback } from "react";

export const IS_TAURI =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

// ── types ─────────────────────────────────────────────────────────────────────

export interface SysStats {
  cpu_usage:    number;
  mem_used_gb:  number;
  mem_total_gb: number;
  mem_pct:      number;
  timestamp:    string;
}

export interface AgentMessage {
  role:    "user" | "assistant";
  content: string;
}

export type Provider = "anthropic" | "openai" | "ollama" | "custom";

export interface AgentConfigView {
  provider:   Provider;
  model:      string;
  base_url:   string;
  system:     string;
  max_tokens: number;
  has_key:    boolean;
}

export interface AgentConfigUpdate {
  provider:   Provider;
  model:      string;
  api_key:    string;
  base_url:   string;
  system:     string;
  max_tokens: number;
}

// ── mock helpers ──────────────────────────────────────────────────────────────

function mockStats(): SysStats {
  return {
    cpu_usage:    20 + Math.random() * 40,
    mem_used_gb:  8  + Math.random() * 4,
    mem_total_gb: 16,
    mem_pct:      50 + Math.random() * 25,
    timestamp:    new Date().toTimeString().slice(0, 8),
  };
}

const DEFAULT_CFG: AgentConfigView = {
  provider:   "anthropic",
  model:      "claude-sonnet-4-5",
  base_url:   "",
  system:     "You are a helpful assistant in a desktop dashboard. Be concise.",
  max_tokens: 1024,
  has_key:    false,
};

// ── useSysStats ───────────────────────────────────────────────────────────────

export function useSysStats(): SysStats {
  const [stats, setStats] = useState<SysStats>(mockStats());
  useEffect(() => {
    if (!IS_TAURI) {
      const id = setInterval(() => setStats(mockStats()), 1000);
      return () => clearInterval(id);
    }
    let off: (() => void) | null = null;
    (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      off = await listen<SysStats>("sys://stats", (e) => setStats(e.payload));
    })();
    return () => { off?.(); };
  }, []);
  return stats;
}

// ── useAgent ──────────────────────────────────────────────────────────────────

export function useAgent() {
  const [messages,     setMessages]     = useState<AgentMessage[]>([]);
  const [streaming,    setStreaming]     = useState(false);
  const [streamBuffer, setStreamBuffer] = useState("");
  const [error,        setError]        = useState<string | null>(null);
  const offRef = useRef<(() => void) | null>(null);

  const send = useCallback(async (userText: string, vigilContext?: string) => {
    if (streaming || !userText.trim()) return;
    setError(null);
    const history: AgentMessage[] = [
      ...messages,
      { role: "user", content: userText },
    ];
    setMessages(history);
    setStreaming(true);
    setStreamBuffer("");

    if (!IS_TAURI) {
      // browser mock — simulates token stream
      const reply =
        `[browser mock] You said: "${userText.slice(0, 60)}"\n\n` +
        `In Tauri mode this calls agent_chat → Rust → your configured LLM provider.\n` +
        `Open Settings (⚙) to choose provider and enter your API key.`;
      let buf = "";
      for (const ch of reply) {
        await new Promise((r) => setTimeout(r, 10));
        buf += ch;
        setStreamBuffer(buf);
      }
      setMessages([...history, { role: "assistant", content: buf }]);
      setStreamBuffer("");
      setStreaming(false);
      return;
    }

    const { invoke } = await import("@tauri-apps/api/core");
    const { listen  } = await import("@tauri-apps/api/event");

    let buf = "";
    offRef.current = await listen<{ token: string; done: boolean }>(
      "agent://token",
      (e) => {
        if (e.payload.done) {
          setMessages((p) => [...p, { role: "assistant", content: buf }]);
          setStreamBuffer("");
          setStreaming(false);
          offRef.current?.();
        } else {
          buf += e.payload.token;
          setStreamBuffer(buf);
        }
      }
    );

    try {
      await invoke("agent_chat", { request: { messages: history, vigil_context: vigilContext ?? null } });
    } catch (err) {
      const msg = String(err);
      setError(msg);
      setMessages((p) => [...p, { role: "assistant", content: `⚠ ${msg}` }]);
      setStreaming(false);
      offRef.current?.();
    }
  }, [messages, streaming]);

  const clear = useCallback(() => {
    setMessages([]); setStreamBuffer(""); setError(null);
  }, []);

  return { messages, streaming, streamBuffer, error, send, clear };
}

// ── useConfig ─────────────────────────────────────────────────────────────────

export function useConfig() {
  const [config,  setConfig]  = useState<AgentConfigView>(DEFAULT_CFG);
  const [saving,  setSaving]  = useState(false);
  const [saved,   setSaved]   = useState(false);

  const fetch = useCallback(async () => {
    if (!IS_TAURI) return;
    const { invoke } = await import("@tauri-apps/api/core");
    const cfg = await invoke<AgentConfigView>("get_config");
    setConfig(cfg);
  }, []);

  useEffect(() => { fetch(); }, [fetch]);

  const save = useCallback(async (u: AgentConfigUpdate) => {
    setSaving(true);
    if (IS_TAURI) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("save_config", { update: u });
      await fetch();
    } else {
      setConfig({ ...u, has_key: u.api_key.length > 0 });
    }
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2200);
  }, [fetch]);

  return { config, saving, saved, save };
}

export interface ExportResult {
  markdown:    string;
  llm_context: string;
}

export interface TaskForExport {
  id:      number;
  text:    string;
  done:    boolean;
  list:    string;
  doneAt?: string;
}

// ── useExport ─────────────────────────────────────────────────────────────────

export function useExport() {
  const [exporting, setExporting] = useState(false);

  const exportSnapshot = async (tasks: TaskForExport[]): Promise<ExportResult | null> => {
    setExporting(true);
    try {
      if (!IS_TAURI) {
        // browser mock
        const md = `# vigil snapshot\n_${new Date().toLocaleString()}_\n\n## system\n- cpu ~30%  mem ~60%\n\n## tasks\n**today**\n${tasks.filter(t=>t.list==="today"&&!t.done).map(t=>`- [ ] ${t.text}`).join("\n")}\n`;
        return { markdown: md, llm_context: `[vigil context]\ntasks_today=[${tasks.filter(t=>t.list==="today"&&!t.done).map(t=>t.text).join("|")}]` };
      }
      const { invoke } = await import("@tauri-apps/api/core");
      return await invoke<ExportResult>("vigil_export", { request: { tasks } });
    } catch (e) {
      console.error("export failed", e);
      return null;
    } finally {
      setExporting(false);
    }
  };

  return { exporting, exportSnapshot };
}

// ── window ────────────────────────────────────────────────────────────────────
async function inv(cmd: string) {  
if (!IS_TAURI) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke(cmd);
}
export const closeWindow    = () => inv("close_window");
export const minimizeWindow = () => inv("minimize_window");
export const dragWindow     = () => inv("drag_window");