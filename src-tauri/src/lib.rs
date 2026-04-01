// src-tauri/src/lib.rs

mod agent;
mod config;

use agent::{AgentConfig, AgentMessage, Provider};
use config::DashConfig;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use sysinfo::System;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::time::{interval, Duration};

// ── app state ─────────────────────────────────────────────────────────────────

pub struct AppState {
    sys:    Mutex<System>,
    config: Mutex<DashConfig>,
}

// ── sysinfo ───────────────────────────────────────────────────────────────────

#[derive(Clone, Serialize)]
struct SysStats {
    cpu_usage:    f32,
    mem_used_gb:  f32,
    mem_total_gb: f32,
    mem_pct:      f32,
    timestamp:    String,
}

fn build_stats(sys: &System) -> SysStats {
    let cpu       = sys.global_cpu_usage();
    let used      = sys.used_memory() as f32 / 1_073_741_824.0;
    let total     = sys.total_memory() as f32 / 1_073_741_824.0;
    let pct       = if total > 0.0 { used / total * 100.0 } else { 0.0 };
    let timestamp = chrono::Local::now().format("%H:%M:%S").to_string();
    SysStats { cpu_usage: cpu, mem_used_gb: used, mem_total_gb: total, mem_pct: pct, timestamp }
}

// ── commands ──────────────────────────────────────────────────────────────────

#[tauri::command]
fn drag_window(window: tauri::Window) { let _ = window.start_dragging(); }

#[tauri::command]
fn close_window(window: tauri::Window) { let _ = window.close(); }

#[tauri::command]
fn minimize_window(window: tauri::Window) { let _ = window.minimize(); }

#[tauri::command]
fn get_sys_stats(state: State<AppState>) -> SysStats {
    let mut sys = state.sys.lock().unwrap();
    sys.refresh_all();
    build_stats(&sys)
}

// ── config commands ───────────────────────────────────────────────────────────

#[derive(Serialize)]
struct ConfigView {
    provider:   String,
    model:      String,
    base_url:   Option<String>,
    system:     Option<String>,
    max_tokens: u32,
    has_key:    bool,   // don't send the actual key to frontend
}

#[tauri::command]
fn get_config(state: State<AppState>) -> ConfigView {
    let cfg = state.config.lock().unwrap();
    let a   = &cfg.agent;
    ConfigView {
        provider:   a.provider.to_string(),
        model:      a.model.clone(),
        base_url:   a.base_url.clone(),
        system:     a.system.clone(),
        max_tokens: a.max_tokens,
        has_key:    a.api_key.as_ref().map(|k| !k.is_empty()).unwrap_or(false),
    }
}

#[derive(Deserialize)]
struct ConfigUpdate {
    provider:   String,
    model:      String,
    api_key:    Option<String>,
    base_url:   Option<String>,
    system:     Option<String>,
    max_tokens: u32,
}

#[tauri::command]
fn save_config(update: ConfigUpdate, state: State<AppState>) -> Result<(), String> {
    let mut cfg = state.config.lock().unwrap();
    let provider = match update.provider.as_str() {
        "openai"    => Provider::Openai,
        "ollama"    => Provider::Ollama,
        "custom"    => Provider::Custom,
        _           => Provider::Anthropic,
    };
    cfg.agent = AgentConfig {
        provider,
        model:      update.model,
        api_key:    update.api_key.filter(|k| !k.is_empty()),
        base_url:   update.base_url.filter(|u| !u.is_empty()),
        system:     update.system.filter(|s| !s.is_empty()),
        max_tokens: update.max_tokens,
    };
    config::save(&cfg)
}

// ── agent command ─────────────────────────────────────────────────────────────

#[derive(Deserialize)]
struct ChatRequest {
    messages: Vec<AgentMessage>,
}

#[tauri::command]
async fn agent_chat(
    request: ChatRequest,
    app:     AppHandle,
    state:   State<'_, AppState>,
) -> Result<(), String> {
    let cfg = state.config.lock().unwrap().agent.clone();
    drop(state); // release lock before await

    agent::stream_chat(&app, &cfg, request.messages).await
}

// ── background sys tick ───────────────────────────────────────────────────────

async fn sys_tick(app: AppHandle) {
    let mut ticker = interval(Duration::from_secs(1));
    let mut sys    = System::new_all();
    loop {
        ticker.tick().await;
        sys.refresh_all();
        let _ = app.emit("sys://stats", build_stats(&sys));
    }
}

// ── setup ─────────────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let cfg = config::load();

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(AppState {
            sys:    Mutex::new(System::new_all()),
            config: Mutex::new(cfg),
        })
        .invoke_handler(tauri::generate_handler![
            drag_window,
            close_window,
            minimize_window,
            get_sys_stats,
            get_config,
            save_config,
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