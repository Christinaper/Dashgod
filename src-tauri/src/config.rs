// src-tauri/src/config.rs
//
// Reads and writes ~/.dashgod/config.json
// Keeps agent config, window state, and panel preferences.

use crate::agent::AgentConfig;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InfraConfig {
    pub clash_port:   u16,
    pub clash_secret: Option<String>,
    pub watch_roots:  Vec<String>,           // dirs to scan for git repos
    pub bot_log_path: Option<String>,        // WSL path to Discord bot log
    pub wsl_services: Vec<(String, String)>, // (display_name, grep_pattern)
}

impl Default for InfraConfig {
    fn default() -> Self {
        Self {
            clash_port:   7897,
            clash_secret: None,
            watch_roots:  vec![],
            bot_log_path: Some(String::from("/home/saki/projects/Agent_Bot/bot.log")),
            wsl_services: vec![
                ("discord-bot".into(), "python.*bot".into()),
            ],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashConfig {
    pub agent:   AgentConfig,
    pub infra:   InfraConfig,
    pub version: u32,
}

impl Default for DashConfig {
    fn default() -> Self {
        Self {
            agent:   AgentConfig::default(),
            infra:   InfraConfig::default(),
            version: 1,
        }
    }
}

fn config_path() -> PathBuf {
    let mut p = dirs_next::home_dir().unwrap_or_else(|| PathBuf::from("."));
    p.push(".dashgod");
    std::fs::create_dir_all(&p).ok();
    p.push("config.json");
    p
}

pub fn load() -> DashConfig {
    let path = config_path();
    if let Ok(text) = std::fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<DashConfig>(&text) {
            return cfg;
        }
    }
    DashConfig::default()
}

pub fn save(cfg: &DashConfig) -> Result<(), String> {
    let path = config_path();
    let text = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    std::fs::write(&path, text).map_err(|e| e.to_string())
}