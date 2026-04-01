// src/components/SettingsPanel.tsx
import { useState, useEffect } from "react";
import { useConfig, AgentConfigUpdate, Provider } from "../hooks/useTauri";
import styles from "./SettingsPanel.module.css";

const PROVIDERS: { value: Provider; label: string; hint: string }[] = [
  { value: "anthropic", label: "Anthropic",
    hint: "api.anthropic.com — Claude models" },
  { value: "openai",    label: "OpenAI",
    hint: "api.openai.com — GPT models" },
  { value: "ollama",    label: "Ollama (local)",
    hint: "localhost:11434 — no key needed" },
  { value: "custom",    label: "Custom endpoint",
    hint: "any OpenAI-compatible API" },
];

const DEFAULT_MODELS: Record<Provider, string> = {
  anthropic: "claude-sonnet-4-5",
  openai:    "gpt-4o",
  ollama:    "llama3",
  custom:    "your-model-id",
};

interface Props { onClose: () => void; }

export default function SettingsPanel({ onClose }: Props) {
  const { config, saving, saved, save } = useConfig();

  const [provider,   setProvider]   = useState<Provider>("anthropic");
  const [model,      setModel]      = useState("");
  const [apiKey,     setApiKey]     = useState("");
  const [baseUrl,    setBaseUrl]    = useState("");
  const [system,     setSystem]     = useState("");
  const [maxTokens,  setMaxTokens]  = useState(1024);
  const [showKey,    setShowKey]    = useState(false);

  // hydrate from loaded config
  useEffect(() => {
    setProvider(config.provider);
    setModel(config.model);
    setBaseUrl(config.base_url ?? "");
    setSystem(config.system ?? "");
    setMaxTokens(config.max_tokens);
    // don't show the key value — only whether one exists
  }, [config]);

  const handleProviderChange = (p: Provider) => {
    setProvider(p);
    if (!model || model === DEFAULT_MODELS[provider]) {
      setModel(DEFAULT_MODELS[p]);
    }
    if (p === "ollama") setBaseUrl("http://localhost:11434");
  };

  const handleSave = async () => {
    const update: AgentConfigUpdate = {
      provider, model, api_key: apiKey, base_url: baseUrl,
      system, max_tokens: maxTokens,
    };
    await save(update);
    if (apiKey) setApiKey(""); // clear after saving
  };

  const provInfo = PROVIDERS.find(p => p.value === provider);

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.panel} onClick={e => e.stopPropagation()}>

        <div className={styles.header}>
          <span className={styles.title}>settings</span>
          <button className={styles.close} onClick={onClose}>×</button>
        </div>

        {/* provider */}
        <div className={styles.section}>
          <div className={styles.label}>provider</div>
          <div className={styles.providerGrid}>
            {PROVIDERS.map(p => (
              <button
                key={p.value}
                className={`${styles.provBtn} ${provider === p.value ? styles.provActive : ""}`}
                onClick={() => handleProviderChange(p.value)}
              >
                {p.label}
              </button>
            ))}
          </div>
          {provInfo && (
            <div className={styles.hint}>{provInfo.hint}</div>
          )}
        </div>

        {/* model */}
        <div className={styles.section}>
          <div className={styles.label}>model</div>
          <input
            className={styles.input}
            value={model}
            onChange={e => setModel(e.target.value)}
            placeholder={DEFAULT_MODELS[provider]}
          />
        </div>

        {/* api key — hidden for ollama */}
        {provider !== "ollama" && (
          <div className={styles.section}>
            <div className={styles.label}>
              api key
              {config.has_key && (
                <span className={styles.keySet}>● saved</span>
              )}
            </div>
            <div className={styles.keyRow}>
              <input
                className={styles.input}
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={e => setApiKey(e.target.value)}
                placeholder={config.has_key ? "leave blank to keep existing" : "sk-…"}
              />
              <button
                className={styles.showBtn}
                onClick={() => setShowKey(s => !s)}
              >
                {showKey ? "hide" : "show"}
              </button>
            </div>
          </div>
        )}

        {/* base url — shown for ollama + custom */}
        {(provider === "ollama" || provider === "custom") && (
          <div className={styles.section}>
            <div className={styles.label}>base url</div>
            <input
              className={styles.input}
              value={baseUrl}
              onChange={e => setBaseUrl(e.target.value)}
              placeholder="http://localhost:11434"
            />
          </div>
        )}

        {/* system prompt */}
        <div className={styles.section}>
          <div className={styles.label}>system prompt</div>
          <textarea
            className={styles.textarea}
            value={system}
            onChange={e => setSystem(e.target.value)}
            rows={3}
            placeholder="You are a helpful assistant…"
          />
        </div>

        {/* max tokens */}
        <div className={styles.section}>
          <div className={styles.label}>
            max tokens
            <span className={styles.tokenVal}>{maxTokens}</span>
          </div>
          <input
            type="range"
            min={256}
            max={4096}
            step={256}
            value={maxTokens}
            onChange={e => setMaxTokens(Number(e.target.value))}
            className={styles.slider}
          />
        </div>

        {/* save */}
        <div className={styles.footer}>
          <button className={styles.saveBtn} onClick={handleSave} disabled={saving}>
            {saving ? "saving…" : saved ? "✓ saved" : "save"}
          </button>
          {saved && (
            <span className={styles.savedNote}>config written to ~/.dashgod/config.json</span>
          )}
        </div>

      </div>
    </div>
  );
}