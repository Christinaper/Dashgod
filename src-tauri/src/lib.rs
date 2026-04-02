// src-tauri/src/lib.rs

mod agent;
mod config;
mod infra;
mod activity;
mod export;

use agent::{AgentMessage, Provider};
use config::DashConfig;
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use sysinfo::System;
use tauri::{AppHandle, Emitter, State};
use tokio::time::{interval, Duration};

// ── state ─────────────────────────────────────────────────────────────────────

pub struct AppState {
    sys:    Mutex<System>,
    config: Mutex<DashConfig>,
}

// ── sys stats ─────────────────────────────────────────────────────────────────

#[derive(Clone, Serialize)]
struct SysStats {
    cpu_usage:    f32,
    mem_used_gb:  f32,
    mem_total_gb: f32,
    mem_pct:      f32,
    timestamp:    String,
}

fn build_stats(sys: &System) -> SysStats {
    let cpu   = sys.global_cpu_usage();
    let used  = sys.used_memory()  as f32 / 1_073_741_824.0;
    let total = sys.total_memory() as f32 / 1_073_741_824.0;
    let pct   = if total > 0.0 { used / total * 100.0 } else { 0.0 };
    SysStats {
        cpu_usage: cpu, mem_used_gb: used, mem_total_gb: total, mem_pct: pct,
        timestamp: chrono::Local::now().format("%H:%M:%S").to_string(),
    }
}

// ── window commands ───────────────────────────────────────────────────────────

#[tauri::command]
fn drag_window(window: tauri::Window)     { let _ = window.start_dragging(); }
#[tauri::command]
fn close_window(window: tauri::Window)    { let _ = window.close(); }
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
    provider:     String,
    model:        String,
    base_url:     Option<String>,
    system:       Option<String>,
    max_tokens:   u32,
    has_key:      bool,
    clash_port:   u16,
    watch_roots:  Vec<String>,
    bot_log_path: Option<String>,
    wsl_services: Vec<[String; 2]>,
}

#[tauri::command]
fn get_config(state: State<AppState>) -> ConfigView {
    let cfg = state.config.lock().unwrap();
    let a   = &cfg.agent;
    let i   = &cfg.infra;
    ConfigView {
        provider:     a.provider.to_string(),
        model:        a.model.clone(),
        base_url:     a.base_url.clone(),
        system:       a.system.clone(),
        max_tokens:   a.max_tokens,
        has_key:      a.api_key.as_ref().map(|k| !k.is_empty()).unwrap_or(false),
        clash_port:   i.clash_port,
        watch_roots:  i.watch_roots.clone(),
        bot_log_path: i.bot_log_path.clone(),
        wsl_services: i.wsl_services.iter()
            .map(|(a, b)| [a.clone(), b.clone()])
            .collect(),
    }
}

#[derive(Deserialize)]
struct ConfigUpdate {
    provider:     String,
    model:        String,
    api_key:      Option<String>,
    base_url:     Option<String>,
    system:       Option<String>,
    max_tokens:   u32,
    clash_port:   Option<u16>,
    clash_secret: Option<String>,
    watch_roots:  Option<Vec<String>>,
    bot_log_path: Option<String>,
    wsl_services: Option<Vec<[String; 2]>>,
}

#[tauri::command]
fn save_config(update: ConfigUpdate, state: State<AppState>) -> Result<(), String> {
    let mut cfg = state.config.lock().unwrap();
    cfg.agent = agent::AgentConfig {
        provider: match update.provider.as_str() {
            "openai" => Provider::Openai,
            "ollama" => Provider::Ollama,
            "custom" => Provider::Custom,
            _        => Provider::Anthropic,
        },
        model:      update.model,
        api_key:    update.api_key.filter(|k| !k.is_empty()),
        base_url:   update.base_url.filter(|u| !u.is_empty()),
        system:     update.system.filter(|s| !s.is_empty()),
        max_tokens: update.max_tokens,
    };
    if let Some(p)  = update.clash_port   { cfg.infra.clash_port   = p; }
    if let Some(s)  = update.clash_secret { cfg.infra.clash_secret = Some(s); }
    if let Some(r)  = update.watch_roots  { cfg.infra.watch_roots  = r; }
    if let Some(lp) = update.bot_log_path { cfg.infra.bot_log_path = Some(lp); }
    if let Some(sv) = update.wsl_services {
        cfg.infra.wsl_services = sv.into_iter()
            .map(|a| (a[0].clone(), a[1].clone()))
            .collect();
    }
    config::save(&cfg)
}

// ── infra command ─────────────────────────────────────────────────────────────

#[tauri::command]
async fn get_infra(state: State<'_, AppState>) -> Result<infra::InfraSnapshot, String> {
    let (port, secret, services, log_path) = {
        let cfg = state.config.lock().unwrap();
        (cfg.infra.clash_port, cfg.infra.clash_secret.clone(),
         cfg.infra.wsl_services.clone(), cfg.infra.bot_log_path.clone())
    };
    Ok(infra::snapshot(port, secret, services, log_path).await)
}

// ── activity commands ─────────────────────────────────────────────────────────

#[tauri::command]
fn get_activity(state: State<AppState>) -> Vec<activity::ActivityEvent> {
    let roots = state.config.lock().unwrap().infra.watch_roots.clone();
    let mut repos: Vec<String> = roots.iter()
        .flat_map(|r| activity::discover_repos(r))
        .collect();
    repos.dedup();
    activity::collect_git_commits(&repos)
}

#[tauri::command]
fn get_day_summary(state: State<AppState>) -> activity::DaySummary {
    let events = get_activity(state);
    activity::day_summary(&events)
}

// ── export command ────────────────────────────────────────────────────────────

#[derive(Deserialize)]
struct ExportRequest {
    tasks: Vec<export::Task>,  // passed from frontend localStorage
}

#[derive(Serialize)]
struct ExportResult {
    markdown:    String,
    llm_context: String,
}

#[tauri::command]
async fn vigil_export(
    request: ExportRequest,
    state:   State<'_, AppState>,
) -> Result<ExportResult, String> {
    // gather all state
    let (port, secret, services, log_path, roots) = {
        let cfg = state.config.lock().unwrap();
        (cfg.infra.clash_port, cfg.infra.clash_secret.clone(),
         cfg.infra.wsl_services.clone(), cfg.infra.bot_log_path.clone(),
         cfg.infra.watch_roots.clone())
    };

    let infra_snap = infra::snapshot(port, secret, services, log_path).await;

    let mut repos: Vec<String> = roots.iter()
        .flat_map(|r| activity::discover_repos(r))
        .collect();
    repos.dedup();
    let events  = activity::collect_git_commits(&repos);
    let summary = activity::day_summary(&events);

    let (cpu, mem_pct, mem_used, mem_total) = {
        let mut sys = state.sys.lock().unwrap();
        sys.refresh_all();
        let cpu       = sys.global_cpu_usage();
        let used      = sys.used_memory()  as f32 / 1_073_741_824.0;
        let total     = sys.total_memory() as f32 / 1_073_741_824.0;
        let pct       = if total > 0.0 { used / total * 100.0 } else { 0.0 };
        (cpu, pct, used, total)
    };

    let snap = export::build_snapshot(
        cpu, mem_pct, mem_used, mem_total,
        &infra_snap, &summary, &events, &request.tasks,
    );

    Ok(ExportResult {
        markdown:    export::to_markdown(&snap),
        llm_context: export::to_llm_context(&snap),
    })
}

// ── agent command (with optional context injection) ───────────────────────────

#[derive(Deserialize)]
struct ChatRequest {
    messages:       Vec<AgentMessage>,
    vigil_context:  Option<String>,  // injected by frontend before sending
}

#[tauri::command]
async fn agent_chat(
    request: ChatRequest,
    app:     AppHandle,
    state:   State<'_, AppState>,
) -> Result<(), String> {
    let mut cfg = state.config.lock().unwrap().agent.clone();
    drop(state);

    // Prepend vigil context to system prompt so Claude is situationally aware
    if let Some(ctx) = request.vigil_context {
        let base_system = cfg.system.clone().unwrap_or_default();
        cfg.system = Some(format!(
            "{}\n\n---\n{}\n---",
            base_system, ctx
        ));
    }

    agent::stream_chat(&app, &cfg, request.messages).await
}

// ── background ticks ──────────────────────────────────────────────────────────

async fn sys_tick(app: AppHandle) {
    let mut t = interval(Duration::from_secs(1));
    let mut sys = System::new_all();
    loop { t.tick().await; sys.refresh_all(); let _ = app.emit("sys://stats", build_stats(&sys)); }
}

async fn infra_tick(app: AppHandle, state: Arc<AppState>) {
    let mut t = interval(Duration::from_secs(15));
    loop {
        t.tick().await;
        let (port, secret, services, log_path) = {
            let cfg = state.config.lock().unwrap();
            (cfg.infra.clash_port, cfg.infra.clash_secret.clone(),
             cfg.infra.wsl_services.clone(), cfg.infra.bot_log_path.clone())
        };
        let snap = infra::snapshot(port, secret, services, log_path).await;
        let _ = app.emit("infra://snapshot", snap);
    }
}

async fn activity_tick(app: AppHandle, state: Arc<AppState>) {
    let mut t = interval(Duration::from_secs(60));
    loop {
        t.tick().await;
        let roots = state.config.lock().unwrap().infra.watch_roots.clone();
        let mut repos: Vec<String> = roots.iter()
            .flat_map(|r| activity::discover_repos(r))
            .collect();
        repos.dedup();
        let events  = activity::collect_git_commits(&repos);
        let summary = activity::day_summary(&events);
        let _ = app.emit("activity://events",  events);
        let _ = app.emit("activity://summary", summary);
    }
}

// ── setup ─────────────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let cfg = config::load();

    let state_arc = Arc::new(AppState {
        sys:    Mutex::new(System::new_all()),
        config: Mutex::new(cfg),
    });

    let state_arc2 = state_arc.clone();
    let state_arc3 = state_arc.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(AppState {
            sys:    Mutex::new(System::new_all()),
            config: Mutex::new(config::load()),
        })
        .invoke_handler(tauri::generate_handler![
            drag_window, close_window, minimize_window,
            get_sys_stats, get_config, save_config,
            get_infra, get_activity, get_day_summary,
            vigil_export,
            agent_chat,
        ])
        .setup(move |app| {
            let h = app.handle().clone();
            tauri::async_runtime::spawn(sys_tick(h.clone()));
            tauri::async_runtime::spawn(infra_tick(h.clone(), state_arc2));
            tauri::async_runtime::spawn(activity_tick(h, state_arc3));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error running vigil");
}