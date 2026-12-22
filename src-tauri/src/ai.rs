use std::{fs, time::Duration};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::AppHandle;

use crate::state::{data_dir, delete_secret, get_secret, set_secret};

const AI_SETTINGS_FILE: &str = "ai-settings.json";
const AI_KEY_ID: &str = "ferro-ssh-ai";
const AI_KEY_KIND: &str = "api-key";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredAiSettings {
    #[serde(default = "default_base_url")]
    base_url: String,
    #[serde(default = "default_model")]
    model: String,
}

impl Default for StoredAiSettings {
    fn default() -> Self {
        Self {
            base_url: default_base_url(),
            model: default_model(),
        }
    }
}

fn default_base_url() -> String {
    "https://api.openai.com/v1".to_string()
}

fn default_model() -> String {
    "gpt-4o-mini".to_string()
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSettingsView {
    pub base_url: String,
    pub model: String,
    pub has_api_key: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiSettingsInput {
    pub base_url: String,
    pub model: String,
    #[serde(default)]
    pub api_key: Option<String>,
    #[serde(default)]
    pub clear_api_key: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    pub messages: Vec<AiMessage>,
    #[serde(default)]
    pub temperature: Option<f32>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatResult {
    pub content: String,
    pub model: String,
}

fn settings_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(data_dir(app)?.join(AI_SETTINGS_FILE))
}

fn load_settings(app: &AppHandle) -> Result<StoredAiSettings, String> {
    let path = settings_path(app)?;
    match fs::read_to_string(&path) {
        Ok(raw) if !raw.trim().is_empty() => serde_json::from_str(&raw)
            .map_err(|error| format!("无法解析 AI 设置：{error}")),
        Ok(_) => Ok(StoredAiSettings::default()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            Ok(StoredAiSettings::default())
        }
        Err(error) => Err(format!("无法读取 AI 设置：{error}")),
    }
}

fn save_settings(app: &AppHandle, settings: &StoredAiSettings) -> Result<(), String> {
    let path = settings_path(app)?;
    let raw = serde_json::to_string_pretty(settings)
        .map_err(|error| format!("无法编码 AI 设置：{error}"))?;
    fs::write(&path, raw).map_err(|error| format!("无法保存 AI 设置：{error}"))
}

fn settings_view(settings: &StoredAiSettings) -> Result<AiSettingsView, String> {
    let has_api_key = get_secret(AI_KEY_ID, AI_KEY_KIND)?.is_some();
    Ok(AiSettingsView {
        base_url: settings.base_url.clone(),
        model: settings.model.clone(),
        has_api_key,
    })
}

fn validate_base_url(value: &str) -> Result<String, String> {
    let trimmed = value.trim().trim_end_matches('/').to_string();
    if trimmed.is_empty() {
        return Err("请填写 API 接口地址，例如 https://api.openai.com/v1".into());
    }
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("API 接口地址必须以 http:// 或 https:// 开头".into());
    }
    if trimmed.chars().any(char::is_whitespace) {
        return Err("API 接口地址不能包含空格".into());
    }
    Ok(trimmed)
}

#[tauri::command]
pub fn get_ai_settings(app: AppHandle) -> Result<AiSettingsView, String> {
    let settings = load_settings(&app)?;
    settings_view(&settings)
}

#[tauri::command]
pub fn save_ai_settings(app: AppHandle, input: AiSettingsInput) -> Result<AiSettingsView, String> {
    let base_url = validate_base_url(&input.base_url)?;
    let model = input.model.trim().to_string();
    if model.is_empty() {
        return Err("请填写模型名称，例如 gpt-4o-mini 或 deepseek-chat".into());
    }
    if model.chars().count() > 120 {
        return Err("模型名称过长".into());
    }
    if input.clear_api_key {
        delete_secret(AI_KEY_ID, AI_KEY_KIND);
    } else if let Some(api_key) = input.api_key.as_deref().map(str::trim).filter(|value| !value.is_empty()) {
        if api_key.chars().count() > 512 {
            return Err("API Key 过长".into());
        }
        set_secret(AI_KEY_ID, AI_KEY_KIND, api_key)?;
    }
    let settings = StoredAiSettings { base_url, model };
    save_settings(&app, &settings)?;
    settings_view(&settings)
}

fn extract_text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Array(parts) => {
            let pieces: Vec<String> = parts
                .iter()
                .filter_map(|part| {
                    part.get("text")
                        .and_then(Value::as_str)
                        .or_else(|| part.get("content").and_then(Value::as_str))
                        .map(str::to_string)
                })
                .collect();
            if pieces.is_empty() {
                None
            } else {
                Some(pieces.join(""))
            }
        }
        _ => None,
    }
}

fn friendly_status_message(status: u16, detail: Option<&str>) -> String {
    let base = match status {
        400 => "请求参数无效，可能所选模型不支持该接口",
        401 => "API Key 无效或已过期，请到设置中重新填写",
        402 => "账户额度不足，请检查服务商余额",
        403 => "没有权限调用这个模型或接口",
        404 => "接口地址或模型不存在，请检查 Base URL 和模型名称",
        408 => "模型服务响应超时",
        413 => "对话内容太长，请减少终端上下文或开启新对话",
        429 => "请求过于频繁或额度不足，请稍后再试",
        500..=599 => "模型服务暂时不可用，请稍后再试",
        _ => "模型服务返回了错误",
    };
    match detail.filter(|value| !value.trim().is_empty()) {
        Some(detail) => {
            let mut shortened: String = detail.chars().take(300).collect();
            if detail.chars().count() > 300 {
                shortened.push('…');
            }
            format!("{base}（{shortened}）")
        }
        None => format!("{base}（HTTP {status}）"),
    }
}

#[tauri::command]
pub async fn ai_chat(app: AppHandle, request: AiChatRequest) -> Result<AiChatResult, String> {
    if request.messages.is_empty() {
        return Err("对话内容为空".into());
    }
    let settings = load_settings(&app)?;
    let api_key = get_secret(AI_KEY_ID, AI_KEY_KIND)?
        .ok_or_else(|| "尚未配置 AI 的 API Key，请先在设置 → AI 助手中填写".to_string())?;
    let endpoint = if settings.base_url.ends_with("/chat/completions") {
        settings.base_url.clone()
    } else {
        format!("{}/chat/completions", settings.base_url)
    };

    let mut body = json!({
        "model": settings.model,
        "messages": request.messages,
        "stream": false
    });
    if let Some(temperature) = request.temperature {
        body["temperature"] = json!(temperature.clamp(0.0, 2.0));
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(150))
        .build()
        .map_err(|error| format!("无法初始化 AI 请求客户端：{error}"))?;
    let response = client
        .post(&endpoint)
        .header("Authorization", format!("Bearer {api_key}"))
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|error| {
            if error.is_timeout() {
                "AI 请求超时（150 秒），请检查网络、代理或缩短对话上下文".to_string()
            } else if error.is_connect() {
                format!("无法连接 AI 接口 {endpoint}：{error}")
            } else {
                format!("AI 请求失败：{error}")
            }
        })?;

    let status = response.status();
    let raw = response
        .text()
        .await
        .map_err(|error| format!("读取 AI 响应失败：{error}"))?;
    let parsed: Value = serde_json::from_str(&raw).unwrap_or(Value::Null);
    if !status.is_success() {
        let detail = parsed
            .pointer("/error/message")
            .and_then(Value::as_str)
            .or_else(|| parsed.get("message").and_then(Value::as_str))
            .or_else(|| parsed.get("detail").and_then(Value::as_str));
        return Err(friendly_status_message(status.as_u16(), detail));
    }

    let content = parsed
        .pointer("/choices/0/message/content")
        .and_then(extract_text)
        .or_else(|| parsed.pointer("/choices/0/text").and_then(Value::as_str).map(str::to_string))
        .ok_or_else(|| "AI 返回了无法解析的内容，请检查模型是否兼容 OpenAI Chat Completions 接口".to_string())?;
    let model = parsed
        .get("model")
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or_else(|| settings.model.clone());
    Ok(AiChatResult { content, model })
}
