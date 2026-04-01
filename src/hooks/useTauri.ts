// src/hooks/useTauri.ts
// Wraps all Tauri API calls. Falls back to mock data when running in browser
// (vite dev without tauri), so you can develop the UI standalone.

import { useEffect, useRef, useState } from "react";

const IS_TAURI = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

// ── types ─────────────────────────────────────────────────────────────────────

export interface SysStats {
  cpu_usage: number;
  mem_used_gb: number;
  mem_total_gb: number;
  mem_pct: number;
  timestamp: string;
}

export interface AgentMessage {
  role: "user" | "assistant";
  content: string;
}

// ── mock data for browser dev ─────────────────────────────────────────────────

function mockStats(): SysStats {
  const now = new Date();
  return {
    cpu_usage: 20 + Math.random() * 40,
    mem_used_gb: 8 + Math.random() * 4,
    mem_total_gb: 16,
    mem_pct: 50 + Math.random() * 25,
    timestamp: now.toTimeString().slice(0, 8),
  };
}

// ── useSysStats ───────────────────────────────────────────────────────────────

export function useSysStats() {
  const [stats, setStats] = useState<SysStats>(mockStats());

  useEffect(() => {
    if (!IS_TAURI) {
      const id = setInterval(() => setStats(mockStats()), 1000);
      return () => clearInterval(id);
    }
    // Tauri path
    let unlisten: (() => void) | null = null;
    (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      unlisten = await listen<SysStats>("sys://stats", (e) => setStats(e.payload));
    })();
    return () => { unlisten?.(); };
  }, []);

  return stats;
}

// ── useAgent ─────────────────────────────────────────────────────────────────

export function useAgent() {
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [streamBuffer, setStreamBuffer] = useState("");
  const unlistenRef = useRef<(() => void) | null>(null);

  const send = async (userText: string) => {
    if (streaming || !userText.trim()) return;

    const userMsg: AgentMessage = { role: "user", content: userText };
    const nextMsgs = [...messages, userMsg];
    setMessages(nextMsgs);
    setStreaming(true);
    setStreamBuffer("");

    if (!IS_TAURI) {
      // Browser mock: stream a fake reply word by word
      const reply = `[ browser mock ] You said: "${userText}". In Tauri mode this calls the agent_chat Rust command, which streams tokens via the agent://token event.`;
      let buf = "";
      for (const word of reply.split(" ")) {
        await new Promise((r) => setTimeout(r, 40));
        buf += (buf ? " " : "") + word;
        setStreamBuffer(buf);
      }
      setMessages([...nextMsgs, { role: "assistant", content: buf }]);
      setStreamBuffer("");
      setStreaming(false);
      return;
    }

    // Tauri path
    const { invoke } = await import("@tauri-apps/api/core");
    const { listen } = await import("@tauri-apps/api/event");

    let buf = "";
    unlistenRef.current = await listen<{ token: string; done: boolean }>(
      "agent://token",
      (e) => {
        if (e.payload.done) {
          setMessages((prev) => [...prev, { role: "assistant", content: buf }]);
          setStreamBuffer("");
          setStreaming(false);
          unlistenRef.current?.();
        } else {
          buf += e.payload.token;
          setStreamBuffer(buf);
        }
      }
    );

    try {
      await invoke("agent_chat", { request: { messages: nextMsgs } });
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `error: ${String(err)}` },
      ]);
      setStreaming(false);
      unlistenRef.current?.();
    }
  };

  return { messages, streaming, streamBuffer, send };
}

// ── window controls ───────────────────────────────────────────────────────────

export async function closeWindow() {
  if (!IS_TAURI) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("close_window");
}

export async function minimizeWindow() {
  if (!IS_TAURI) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("minimize_window");
}

export async function dragWindow() {
  if (!IS_TAURI) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("drag_window");
}