import { useEffect, useState, type FormEvent } from "react";
import { Bot, CheckCircle2, Eye, EyeOff, KeyRound, LoaderCircle, Save, Sparkles } from "lucide-react";
import type { AiSettingsInput, AiSettingsView } from "../types";

interface AiSettingsPanelProps {
  settings: AiSettingsView | null;
  busy: boolean;
  onSave: (input: AiSettingsInput) => Promise<boolean>;
}

const PROVIDERS = [
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
  {
    id: "ollama",
    label: "Ollama 本机",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "qwen2.5:7b",
  },
];

export default function AiSettingsPanel({ settings, busy, onSave }: AiSettingsPanelProps) {
  const [baseUrl, setBaseUrl] = useState(settings?.baseUrl ?? "https://api.openai.com/v1");
  const [model, setModel] = useState(settings?.model ?? "gpt-4o-mini");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [clearKey, setClearKey] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setBaseUrl(settings.baseUrl);
    setModel(settings.model);
  }, [settings?.baseUrl, settings?.model]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!baseUrl.trim()) {
      setError("请填写 API 接口地址");
      return;
    }
    if (!model.trim()) {
      setError("请填写模型名称");
      return;
    }
    setError(null);
    const saved = await onSave({
      baseUrl: baseUrl.trim(),
      model: model.trim(),
      apiKey: apiKey.trim() || null,
      clearApiKey: clearKey,
    });
    if (saved) {
      setApiKey("");
      setClearKey(false);
    }
  };

  return (
    <div className="settings-body ai-settings-panel">
      <div className="settings-section">
        <div className="settings-section-head">
          <span className="settings-section-icon ai">
            <Bot size={18} />
          </span>
          <div>
            <strong>OpenAI 兼容 Chat Completions 接口</strong>
            <span>API Key 只保存在系统凭据管理器中，不会写入配置文件或发送给其他服务</span>
          </div>
        </div>
        <p className="settings-section-copy">
          支持 OpenAI、DeepSeek、Ollama 等兼容服务。终端上下文由你手动勾选是否附带；AI 返回的命令不会自动执行，
          需要你在对话里点击“发送到终端”确认。
        </p>

        <div className="ai-provider-presets">
          {PROVIDERS.map((provider) => (
            <button
              key={provider.id}
              type="button"
              onClick={() => {
                setBaseUrl(provider.baseUrl);
                setModel(provider.model);
                setError(null);
              }}
              disabled={busy}
              title={`${provider.baseUrl} · ${provider.model}`}
            >
              <Sparkles size={12} />
              {provider.label}
            </button>
          ))}
        </div>

        <form className="ai-settings-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="ai-base-url">API Base URL</label>
            <input
              id="ai-base-url"
              type="url"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="https://api.openai.com/v1"
              spellCheck={false}
              autoComplete="off"
              disabled={busy}
            />
            <span className="field-hint">
              填写到 /v1 之类的版本前缀即可，实际会请求 <code>Base URL/chat/completions</code>。
            </span>
          </div>

          <div className="ai-settings-two-columns">
            <div className="field">
              <label htmlFor="ai-model">模型名称</label>
              <input
                id="ai-model"
                type="text"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder="gpt-4o-mini"
                spellCheck={false}
                autoComplete="off"
                disabled={busy}
              />
            </div>
            <div className="field">
              <label htmlFor="ai-api-key">
                API Key
                {settings?.hasApiKey && (
                  <span className="ai-key-saved">
                    <CheckCircle2 size={11} />
                    已保存在系统凭据管理器
                  </span>
                )}
              </label>
              <div className="ai-key-input-wrap">
                <KeyRound size={14} className="ai-key-input-icon" />
                <input
                  id="ai-api-key"
                  type={showKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder={settings?.hasApiKey ? "留空保持当前 Key" : "粘贴 API Key"}
                  spellCheck={false}
                  autoComplete="off"
                  disabled={busy}
                />
                <button
                  type="button"
                  className="ai-key-visibility"
                  onClick={() => setShowKey((previous) => !previous)}
                  aria-label={showKey ? "隐藏 API Key" : "显示 API Key"}
                  title={showKey ? "隐藏 API Key" : "显示 API Key"}
                >
                  {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>
          </div>

          {settings?.hasApiKey && (
            <label className="ai-clear-key">
              <input
                type="checkbox"
                checked={clearKey}
                onChange={(event) => setClearKey(event.target.checked)}
                disabled={busy}
              />
              清除已保存的 API Key（之后需要重新填写才能继续使用 AI）
            </label>
          )}

          {error && <div className="ai-settings-error">{error}</div>}

          <div className="settings-action-row">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? <LoaderCircle size={14} className="spin" /> : <Save size={14} />}
              {busy ? "保存中…" : "保存 AI 设置"}
            </button>
          </div>
        </form>
      </div>

      <div className="settings-info-strip">
        <Sparkles size={15} />
        <span>
          AI 操作采用“先建议、再确认”：返回的可执行命令会出现在对话的代码块中，点击“发送到终端”才会写入当前已连接的
          SSH 终端。终端里的输出可能包含不可信文本，系统提示已要求 AI 只把它当分析数据。
        </span>
      </div>
    </div>
  );
}
