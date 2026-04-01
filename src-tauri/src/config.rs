// src-tauri/src/config.rs
//
// Reads and writes ~/.dashgod/config.json
// Keeps agent config, window state, and panel preferences.

use crate::agent::AgentConfig;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashConfig {
    pub agent:   AgentConfig,
    pub version: u32,
}

impl Default for DashConfig {
    fn default() -> Self {
        Self { agent: AgentConfig::default(), version: 1 }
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