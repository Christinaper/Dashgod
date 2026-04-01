// src-tauri/src/agent.rs
//
// Unified streaming agent layer.
// All providers are normalised to the same token-stream interface.
// Front-end never knows which provider is active.

use futures_util::StreamExt;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

// ── public types ──────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Anthropic,
    Openai,
    Ollama,
    Custom, // any OpenAI-compatible endpoint
}

impl std::fmt::Display for Provider {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        match self {
            Provider::Anthropic => write!(f, "anthropic"),
            Provider::Openai    => write!(f, "openai"),
            Provider::Ollama    => write!(f, "ollama"),
            Provider::Custom    => write!(f, "custom"),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentConfig {
    pub provider:    Provider,
    pub model:       String,
    pub api_key:     Option<String>, // None = use env / keychain
    pub base_url:    Option<String>, // override endpoint
    pub system:      Option<String>, // system prompt
    pub max_tokens:  u32,
}

impl Default for AgentConfig {
    fn default() -> Self {
        Self {
            provider:   Provider::Anthropic,
            model:      "claude-sonnet-4-5".into(),
            api_key:    None,
            base_url:   None,
            system:     Some("You are a helpful assistant embedded in a desktop dashboard. Be concise. The user is a developer and photographer.".into()),
            max_tokens: 1024,
        }
    }
}

// Token event payload
#[derive(Clone, Serialize)]
pub struct TokenEvent {
    pub token: String,
    pub done:  bool,
}

// ── entry point ───────────────────────────────────────────────────────────────

pub async fn stream_chat(
    app:      &AppHandle,
    config:   &AgentConfig,
    messages: Vec<AgentMessage>,
) -> Result<(), String> {
    match config.provider {
        Provider::Anthropic => stream_anthropic(app, config, messages).await,
        Provider::Openai | Provider::Ollama | Provider::Custom => {
            stream_openai_compat(app, config, messages).await
        }
    }
}

// ── Anthropic SSE ─────────────────────────────────────────────────────────────

async fn stream_anthropic(
    app:      &AppHandle,
    config:   &AgentConfig,
    messages: Vec<AgentMessage>,
) -> Result<(), String> {
    let api_key = resolve_key(config, "ANTHROPIC_API_KEY")?;
    let base    = config.base_url.as_deref()
        .unwrap_or("https://api.anthropic.com");
    let url     = format!("{}/v1/messages", base.trim_end_matches('/'));

    let mut body = serde_json::json!({
        "model":      config.model,
        "max_tokens": config.max_tokens,
        "stream":     true,
        "messages":   messages,
    });

    if let Some(sys) = &config.system {
        body["system"] = serde_json::Value::String(sys.clone());
    }

    let client   = Client::new();
    let response = client
        .post(&url)
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .header("content-type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("request failed: {e}"))?;

    if !response.status().is_success() {
        let status = response.status();
        let text   = response.text().await.unwrap_or_default();
        return Err(format!("anthropic {status}: {text}"));
    }

    let mut stream  = response.bytes_stream();
    let mut leftover = String::new();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("stream error: {e}"))?;
        leftover.push_str(&String::from_utf8_lossy(&bytes));

        // SSE lines come as "data: {...}\n\n"
        while let Some(pos) = leftover.find('\n') {
            let line = leftover[..pos].trim().to_string();
            leftover = leftover[pos + 1..].to_string();

            if let Some(data) = line.strip_prefix("data: ") {
                if data == "[DONE]" {
                    emit_done(app);
                    return Ok(());
                }
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(data) {
                    // content_block_delta → delta.text
                    if let Some(text) = v
                        .get("delta")
                        .and_then(|d| d.get("text"))
                        .and_then(|t| t.as_str())
                    {
                        emit_token(app, text);
                    }
                    // stop_reason = end_turn
                    if v.get("type").and_then(|t| t.as_str()) == Some("message_stop") {
                        emit_done(app);
                        return Ok(());
                    }
                }
            }
        }
    }

    emit_done(app);
    Ok(())
}

// ── OpenAI-compatible SSE (OpenAI, Ollama, Together, Groq, …) ─────────────────

async fn stream_openai_compat(
    app:      &AppHandle,
    config:   &AgentConfig,
    messages: Vec<AgentMessage>,
) -> Result<(), String> {
    let base = config.base_url.as_deref().unwrap_or(match config.provider {
        Provider::Openai => "https://api.openai.com",
        Provider::Ollama => "http://localhost:11434",
        _                => "https://api.openai.com",
    });
    let url = format!("{}/v1/chat/completions", base.trim_end_matches('/'));

    // Build messages array, prepend system if set
    let mut msgs: Vec<serde_json::Value> = Vec::new();
    if let Some(sys) = &config.system {
        msgs.push(serde_json::json!({ "role": "system", "content": sys }));
    }
    msgs.extend(messages.iter().map(|m| {
        serde_json::json!({ "role": m.role, "content": m.content })
    }));

    let body = serde_json::json!({
        "model":      config.model,
        "max_tokens": config.max_tokens,
        "stream":     true,
        "messages":   msgs,
    });

    let mut req = Client::new().post(&url).json(&body);

    // Ollama needs no auth; others need Bearer token
    if config.provider != Provider::Ollama {
        let key_env = match config.provider {
            Provider::Openai => "OPENAI_API_KEY",
            _                => "LLM_API_KEY",
        };
        let api_key = resolve_key(config, key_env)?;
        req = req.header("Authorization", format!("Bearer {api_key}"));
    }

    let response = req
        .send()
        .await
        .map_err(|e| format!("request failed: {e}"))?;

    if !response.status().is_success() {
        let status = response.status();
        let text   = response.text().await.unwrap_or_default();
        return Err(format!("{} {status}: {text}", config.provider));
    }

    let mut stream   = response.bytes_stream();
    let mut leftover = String::new();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("stream error: {e}"))?;
        leftover.push_str(&String::from_utf8_lossy(&bytes));

        while let Some(pos) = leftover.find('\n') {
            let line = leftover[..pos].trim().to_string();
            leftover = leftover[pos + 1..].to_string();

            if let Some(data) = line.strip_prefix("data: ") {
                if data.trim() == "[DONE]" {
                    emit_done(app);
                    return Ok(());
                }
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(data) {
                    if let Some(text) = v
                        .get("choices")
                        .and_then(|c| c.get(0))
                        .and_then(|c| c.get("delta"))
                        .and_then(|d| d.get("content"))
                        .and_then(|t| t.as_str())
                    {
                        if !text.is_empty() {
                            emit_token(app, text);
                        }
                    }
                    // finish_reason = stop
                    let done = v
                        .get("choices")
                        .and_then(|c| c.get(0))
                        .and_then(|c| c.get("finish_reason"))
                        .and_then(|r| r.as_str())
                        .map(|r| r == "stop" || r == "length")
                        .unwrap_or(false);
                    if done {
                        emit_done(app);
                        return Ok(());
                    }
                }
            }
        }
    }

    emit_done(app);
    Ok(())
}

// ── helpers ───────────────────────────────────────────────────────────────────

fn resolve_key(config: &AgentConfig, env_var: &str) -> Result<String, String> {
    // Priority: config field → env var
    if let Some(key) = &config.api_key {
        if !key.is_empty() {
            return Ok(key.clone());
        }
    }
    std::env::var(env_var).map_err(|_| {
        format!(
            "no API key found — set {} env var or add key in Settings",
            env_var
        )
    })
}

fn emit_token(app: &AppHandle, token: &str) {
    let _ = app.emit("agent://token", TokenEvent {
        token: token.to_string(),
        done:  false,
    });
}

fn emit_done(app: &AppHandle) {
    let _ = app.emit("agent://token", TokenEvent {
        token: String::new(),
        done:  true,
    });
}