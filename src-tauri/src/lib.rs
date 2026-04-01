// src-tauri/src/lib.rs
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use sysinfo::System;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::time::{interval, Duration};

// ── types ─────────────────────────────────────────────────────────────────────

#[derive(Clone, Serialize)]
pub struct SysStats {
    cpu_usage: f32,
    mem_used_gb: f32,
    mem_total_gb: f32,
    mem_pct: f32,
    timestamp: String,
}

#[derive(Clone, Serialize)]
pub struct AgentToken {
    pub token: String,
    pub done: bool,
}

#[derive(Clone, Serialize)]
pub struct AgentError {
    pub message: String,
}

#[derive(Deserialize)]
pub struct AgentRequest {
    pub messages: Vec<AgentMessage>,
}

#[derive(Deserialize, Serialize, Clone)]
pub struct AgentMessage {
    pub role: String,
    pub content: String,
}

pub struct SysState(pub Mutex<System>);

// ── commands ──────────────────────────────────────────────────────────────────

/// Window drag (called from JS on mousedown on the title bar area)
#[tauri::command]
fn drag_window(window: tauri::Window) {
    let _ = window.start_dragging();
}

/// Minimise / close helpers
#[tauri::command]
fn close_window(window: tauri::Window) {
    let _ = window.close();
}

#[tauri::command]
fn minimize_window(window: tauri::Window) {
    let _ = window.minimize();
}

/// One-shot system snapshot (frontend can also use the emitted event stream)
#[tauri::command]
fn get_sys_stats(state: State<SysState>) -> SysStats {
    let mut sys = state.0.lock().unwrap();
    sys.refresh_all();
    build_stats(&sys)
}

fn build_stats(sys: &System) -> SysStats {
    let cpu = sys.global_cpu_usage();
    let mem_used = sys.used_memory() as f32 / 1_073_741_824.0;
    let mem_total = sys.total_memory() as f32 / 1_073_741_824.0;
    let mem_pct = if mem_total > 0.0 { mem_used / mem_total * 100.0 } else { 0.0 };
    let now = chrono::Local::now().format("%H:%M:%S").to_string();
    SysStats { cpu_usage: cpu, mem_used_gb: mem_used, mem_total_gb: mem_total, mem_pct, timestamp: now }
}

/// ── Agent stub ───────────────────────────────────────────────────────────────
///
/// Replace this command with a real Anthropic API call when ready.
/// The command emits `agent://token` events so the frontend streams tokens
/// exactly the same way it will with the real API.
///
/// Real implementation skeleton is provided below as comments.
#[tauri::command]
async fn agent_chat(
    app: AppHandle,
    request: AgentRequest,
) -> Result<(), String> {
    // ── STUB: simulated streaming response ───────────────────────────────────
    // Replace the block below with the real Anthropic API call.
    // The emit contract (`agent://token` + `agent://done`) stays identical.

    let last_user_msg = request
        .messages
        .iter()
        .filter(|m| m.role == "user")
        .last()
        .map(|m| m.content.clone())
        .unwrap_or_default();

    let stub_reply = format!(
        "[ stub ] received: \"{}\"\n\nTo connect Claude API, replace the stub block in `src-tauri/src/lib.rs → agent_chat()` with the real streaming HTTP call shown in the README.",
        &last_user_msg[..last_user_msg.len().min(60)]
    );

    // Simulate token-by-token streaming
    for word in stub_reply.split_inclusive(' ') {
        tokio::time::sleep(Duration::from_millis(28)).await;
        let _ = app.emit(
            "agent://token",
            AgentToken { token: word.to_string(), done: false },
        );
    }
    let _ = app.emit("agent://token", AgentToken { token: String::new(), done: true });

    Ok(())

    // ── REAL IMPLEMENTATION (uncomment + fill API key) ────────────────────────
    //
    // use reqwest::Client;
    // use futures_util::StreamExt;
    //
    // let api_key = std::env::var("ANTHROPIC_API_KEY")
    //     .map_err(|_| "ANTHROPIC_API_KEY not set".to_string())?;
    //
    // let client = Client::new();
    // let body = serde_json::json!({
    //     "model": "claude-opus-4-5",
    //     "max_tokens": 1024,
    //     "stream": true,
    //     "messages": request.messages
    // });
    //
    // let mut stream = client
    //     .post("https://api.anthropic.com/v1/messages")
    //     .header("x-api-key", &api_key)
    //     .header("anthropic-version", "2023-06-01")
    //     .header("content-type", "application/json")
    //     .json(&body)
    //     .send()
    //     .await
    //     .map_err(|e| e.to_string())?
    //     .bytes_stream();
    //
    // while let Some(chunk) = stream.next().await {
    //     let bytes = chunk.map_err(|e| e.to_string())?;
    //     let text = String::from_utf8_lossy(&bytes);
    //     for line in text.lines() {
    //         if let Some(data) = line.strip_prefix("data: ") {
    //             if data == "[DONE]" {
    //                 let _ = app.emit("agent://token",
    //                     AgentToken { token: String::new(), done: true });
    //                 break;
    //             }
    //             if let Ok(v) = serde_json::from_str::<serde_json::Value>(data) {
    //                 if let Some(t) = v["delta"]["text"].as_str() {
    //                     let _ = app.emit("agent://token",
    //                         AgentToken { token: t.to_string(), done: false });
    //                 }
    //             }
    //         }
    //     }
    // }
    // Ok(())
}

// ── background ticker ─────────────────────────────────────────────────────────

async fn sys_tick(app: AppHandle) {
    let mut ticker = interval(Duration::from_secs(1));
    let mut sys = System::new_all();
    loop {
        ticker.tick().await;
        sys.refresh_all();
        let stats = build_stats(&sys);
        let _ = app.emit("sys://stats", stats);
    }
}

// ── setup ─────────────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(SysState(Mutex::new(System::new_all())))
        .invoke_handler(tauri::generate_handler![
            drag_window,
            close_window,
            minimize_window,
            get_sys_stats,
            agent_chat,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(sys_tick(handle));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error running dashgod");
}