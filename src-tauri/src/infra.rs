// src-tauri/src/infra.rs
//
// Infrastructure monitoring:
//   - Clash Verge REST API (localhost:9090)
//   - WSL2 service liveness via `wsl -e systemctl is-active <service>`
//   - Discord bot log tail from a WSL2 path

use serde::{Deserialize, Serialize};
use std::process::Command;

// ── types ─────────────────────────────────────────────────────────────────────

#[derive(Clone, Serialize, Debug)]
pub struct ClashStatus {
    pub reachable:    bool,
    pub connections:  u64,
    pub upload_mb:    f64,
    pub download_mb:  f64,
    pub active_proxy: String,
    pub error: Option<String>,
}

#[derive(Clone, Serialize, Debug)]
pub struct ServiceStatus {
    pub name:   String,
    pub active: bool,
    pub label:  String, // display label
}

#[derive(Clone, Serialize, Debug)]
pub struct InfraSnapshot {
    pub clash:    ClashStatus,
    pub services: Vec<ServiceStatus>,
    pub bot_log:  Vec<String>, // last N lines
}

// ── Clash ─────────────────────────────────────────────────────────────────────

pub async fn poll_clash(port: u16, secret: Option<&str>) -> ClashStatus {
    let client  = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(2))
        .build()
        .unwrap_or_default();

    let base = format!("http://127.0.0.1:{}", port);

    // build request with optional secret header
    let build_req = |url: &str| {
        let mut r = client.get(url);
        if let Some(s) = secret {
            r = r.header("Authorization", format!("Bearer {}", s));
        }
        r
    };

    // fetch /connections
    let conns_url = format!("{}/connections", base);
    let conns = build_req(&conns_url)
        .send()
        .await
        .ok()
        .and_then(|r| {
            // block on json — we're already in async context via tokio
            futures::executor::block_on(r.json::<serde_json::Value>()).ok()
        });

    let (reachable, connections, upload_mb, download_mb) = if let Some(v) = &conns {
        let n    = v["connections"].as_array().map(|a| a.len() as u64).unwrap_or(0);
        let up   = v["uploadTotal"].as_u64().unwrap_or(0) as f64 / 1_048_576.0;
        let down = v["downloadTotal"].as_u64().unwrap_or(0) as f64 / 1_048_576.0;
        (true, n, up, down)
    } else {
        (false, 0, 0.0, 0.0)
    };

    // fetch active proxy from /proxies/GLOBAL
    let proxy_url = format!("{}/proxies/GLOBAL", base);
    let active_proxy = build_req(&proxy_url)
        .send()
        .await
        .ok()
        .and_then(|r| futures::executor::block_on(r.json::<serde_json::Value>()).ok())
        .and_then(|v| v["now"].as_str().map(|s| s.to_string()))
        .unwrap_or_else(|| "—".into());

    ClashStatus { reachable, connections, upload_mb, download_mb, active_proxy, error:None }
}

// ── WSL2 services ─────────────────────────────────────────────────────────────

/// Check if a systemd service is active inside WSL2.
/// Uses `wsl -e systemctl is-active <name>` on Windows,
/// or `systemctl is-active <name>` on Linux/macOS (native).
pub fn check_wsl_service(name: &str) -> ServiceStatus {
    #[cfg(target_os = "windows")]
    let output = Command::new("wsl")
        .args(["-e", "systemctl", "is-active", name])
        .output();

    #[cfg(not(target_os = "windows"))]
    let output = Command::new("systemctl")
        .args(["is-active", name])
        .output();

    let active = output
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|s| s.trim() == "active")
        .unwrap_or(false);

    ServiceStatus {
        name:  name.to_string(),
        active,
        label: name.to_string(),
    }
}

/// Lightweight alternative: check if a process name is running in WSL2.
/// More reliable than systemctl when service is run without systemd.
pub fn check_wsl_process(display_name: &str, process_grep: &str) -> ServiceStatus {
    #[cfg(target_os = "windows")]
    let output = Command::new("wsl")
        .args(["-e", "pgrep", "-f", process_grep])
        .output();

    #[cfg(not(target_os = "windows"))]
    let output = Command::new("pgrep")
        .args(["-f", process_grep])
        .output();

    let active = output
        .ok()
        .map(|o| o.status.success())
        .unwrap_or(false);

    ServiceStatus {
        name:  process_grep.to_string(),
        active,
        label: display_name.to_string(),
    }
}

// ── Discord bot log tail ───────────────────────────────────────────────────────

/// Read last N lines from a log file, handling WSL paths.
/// `log_path` can be a WSL path like `/home/user/bot/bot.log`
/// or a Windows path like `\\wsl$\Ubuntu\home\user\bot\bot.log`
pub fn tail_log(log_path: &str, lines: usize) -> Vec<String> {
    // On Windows, convert /home/... → \\wsl$\Ubuntu\home\...
    #[cfg(target_os = "windows")]
    let resolved = if log_path.starts_with('/') {
        // Try reading via wsl cat
        let output = Command::new("wsl")
            .args(["-e", "tail", "-n", &lines.to_string(), log_path])
            .output();
        if let Ok(o) = output {
            return String::from_utf8_lossy(&o.stdout)
                .lines()
                .map(|l| l.to_string())
                .collect();
        }
        return vec!["[log] could not read WSL path".into()];
    } else {
        log_path.to_string()
    };

    #[cfg(not(target_os = "windows"))]
    let resolved = log_path.to_string();

    // Native file read + tail
    match std::fs::read_to_string(&resolved) {
        Ok(content) => {
            let all: Vec<&str> = content.lines().collect();
            let start = if all.len() > lines { all.len() - lines } else { 0 };
            all[start..].iter().map(|l| l.to_string()).collect()
        }
        Err(e) => vec![format!("[log] {}", e)],
    }
}

// ── combined snapshot ─────────────────────────────────────────────────────────

pub async fn snapshot(
    clash_port:   u16,
    clash_secret: Option<String>,
    wsl_services: Vec<(String, String)>, // (display_name, process_grep)
    bot_log_path: Option<String>,
) -> InfraSnapshot {
    let clash    = poll_clash(clash_port, clash_secret.as_deref()).await;
    let services = wsl_services
        .iter()
        .map(|(name, grep)| check_wsl_process(name, grep))
        .collect();
    let bot_log  = bot_log_path
        .map(|p| tail_log(&p, 8))
        .unwrap_or_default();

    InfraSnapshot { clash, services, bot_log }
}