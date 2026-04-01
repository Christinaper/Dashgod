# dashgod

Secondary screen dashboard — Tauri + React + Rust.  
TUI aesthetic. Local-first. Multi-provider LLM agent.

## Stack

| Layer    | Tech                          |
|----------|-------------------------------|
| Frontend | React 18 + TypeScript + Vite  |
| Desktop  | Tauri v2 (WebView2 / WebKit)  |
| Backend  | Rust — sysinfo, reqwest       |
| Styling  | CSS Modules + JetBrains Mono  |

## Quick start

```bash
# 1. Clone and install JS deps
git clone https://github.com/you/dashgod
cd dashgod
npm install

# 2. (Optional) set API key for fallback
cp .env.example .env.local
# edit .env.local, add ANTHROPIC_API_KEY or OPENAI_API_KEY

# 3a. Browser preview — no Rust needed
npm run dev

# 3b. Full Tauri desktop app
npm run tauri dev
```

## Rust requirements (for Tauri)

- **Windows**: MSVC Build Tools + WebView2 (Win11 includes it)
- **macOS**: Xcode Command Line Tools
- **Linux**: `libwebkit2gtk-4.1-dev libssl-dev libayatana-appindicator3-dev`

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

## Agent / LLM setup

API keys are stored in `~/.dashgod/config.json` (outside repo, never committed).  
Set them via the **Settings panel (⚙)** inside the app, or via environment variables.

| Provider        | Env var             | Default base URL                  |
|-----------------|---------------------|-----------------------------------|
| Anthropic       | `ANTHROPIC_API_KEY` | `https://api.anthropic.com`       |
| OpenAI          | `OPENAI_API_KEY`    | `https://api.openai.com`          |
| Ollama (local)  | _(none needed)_     | `http://localhost:11434`          |
| Custom          | `LLM_API_KEY`       | set in Settings                   |

## Project layout

```
dashgod/
├── src/                    # React frontend
│   ├── components/
│   │   ├── Mascot.tsx      # Canvas animated character
│   │   ├── AgentPanel.tsx  # Chat + mascot
│   │   ├── SettingsPanel.tsx
│   │   ├── SysPanel.tsx
│   │   ├── TaskPanel.tsx
│   │   └── LogPanel.tsx
│   ├── hooks/
│   │   └── useTauri.ts     # Tauri API wrapper + browser fallback
│   └── styles/global.css
├── src-tauri/
│   ├── src/
│   │   ├── main.rs
│   │   ├── lib.rs          # Tauri commands, sys tick
│   │   ├── agent.rs        # Multi-provider streaming LLM
│   │   └── config.rs       # ~/.dashgod/config.json persistence
│   ├── Cargo.toml
│   └── tauri.conf.json
├── .env.example            # Template — copy to .env.local
└── .gitignore
```

## Config file

`~/.dashgod/config.json` — created on first launch, never in repo:

```json
{
  "agent": {
    "provider": "anthropic",
    "model": "claude-sonnet-4-5",
    "api_key": "sk-ant-...",
    "base_url": null,
    "system": "You are a helpful assistant...",
    "max_tokens": 1024
  },
  "version": 1
}
```
