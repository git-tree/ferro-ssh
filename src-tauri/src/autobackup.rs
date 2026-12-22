use std::{
    fs,
    path::{Path, PathBuf},
};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use ring::rand::{SecureRandom, SystemRandom};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::{
    backup::{export_backup, import_backup, BackupExportResult, BackupImportResult},
    state::{data_dir, get_secret, now_millis, set_secret},
};

const SETTINGS_FILE: &str = "backup-settings.json";
const AUTO_KEY_ID: &str = "ferro-ssh-auto-backup";
const AUTO_KEY_KIND: &str = "system-key";
const DEFAULT_RETENTION_DAYS: u32 = 7;
const MAX_RETENTION_DAYS: u32 = 365;

fn default_enabled() -> bool {
    true
}

fn default_retention_days() -> u32 {
    DEFAULT_RETENTION_DAYS
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredBackupSettings {
    #[serde(default = "default_enabled")]
    enabled: bool,
    #[serde(default)]
    directory: Option<String>,
    #[serde(default = "default_retention_days")]
    retention_days: u32,
    #[serde(default)]
    last_backup_at: Option<u64>,
    #[serde(default)]
    last_backup_day: Option<String>,
    #[serde(default)]
    last_backup_path: Option<String>,
}

impl Default for StoredBackupSettings {
    fn default() -> Self {
        Self {
            enabled: default_enabled(),
            directory: None,
            retention_days: DEFAULT_RETENTION_DAYS,
            last_backup_at: None,
            last_backup_day: None,
            last_backup_path: None,
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoBackupSettingsView {
    pub enabled: bool,
    pub directory: String,
    pub default_directory: String,
    pub uses_default_directory: bool,
    pub retention_days: u32,
    pub last_backup_at: Option<u64>,
    pub last_backup_day: Option<String>,
    pub last_backup_path: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoBackupSettingsInput {
    pub enabled: bool,
    #[serde(default)]
    pub directory: Option<String>,
    pub retention_days: u32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoBackupRunResult {
    pub day: String,
    pub path: String,
    pub connection_count: usize,
    pub folder_count: usize,
    pub secret_count: usize,
    pub removed_directory_count: usize,
    pub created_at: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoBackupItem {
    pub day: String,
    pub path: String,
    pub size_bytes: u64,
    pub modified_at: u64,
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join(SETTINGS_FILE))
}

fn default_root(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|error| format!("无法获取自动备份的默认目录：{error}"))?;
    Ok(base.join("Backups"))
}

fn load_settings(app: &AppHandle) -> Result<StoredBackupSettings, String> {
    let path = settings_path(app)?;
    match fs::read_to_string(&path) {
        Ok(raw) if !raw.trim().is_empty() => {
            let mut settings: StoredBackupSettings = serde_json::from_str(&raw)
                .map_err(|error| format!("无法解析自动备份设置：{error}"))?;
            settings.retention_days = settings.retention_days.clamp(1, MAX_RETENTION_DAYS);
            Ok(settings)
        }
        Ok(_) => Ok(StoredBackupSettings::default()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            Ok(StoredBackupSettings::default())
        }
        Err(error) => Err(format!("无法读取自动备份设置：{error}")),
    }
}

fn save_settings(app: &AppHandle, settings: &StoredBackupSettings) -> Result<(), String> {
    let path = settings_path(app)?;
    let raw = serde_json::to_string_pretty(settings)
        .map_err(|error| format!("无法编码自动备份设置：{error}"))?;
    fs::write(&path, raw).map_err(|error| format!("无法保存自动备份设置：{error}"))
}

fn resolved_root(app: &AppHandle, settings: &StoredBackupSettings) -> Result<PathBuf, String> {
    match settings.directory.as_deref().map(str::trim).filter(|value| !value.is_empty()) {
        Some(directory) => Ok(PathBuf::from(directory)),
        None => default_root(app),
    }
}

fn settings_view(
    app: &AppHandle,
    settings: &StoredBackupSettings,
) -> Result<AutoBackupSettingsView, String> {
    let default_directory = default_root(app)?;
    let directory = resolved_root(app, settings)?;
    Ok(AutoBackupSettingsView {
        enabled: settings.enabled,
        directory: directory.to_string_lossy().to_string(),
        default_directory: default_directory.to_string_lossy().to_string(),
        uses_default_directory: settings
            .directory
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .is_none(),
        retention_days: settings.retention_days,
        last_backup_at: settings.last_backup_at,
        last_backup_day: settings.last_backup_day.clone(),
        last_backup_path: settings.last_backup_path.clone(),
    })
}

/// A strict YYYY-MM-DD check. The day string is also used in file names so we
/// never accept separators, drive prefixes or arbitrary user text here.
fn is_day_string(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.len() != 10
        || bytes[4] != b'-'
        || bytes[7] != b'-'
        || !bytes
            .iter()
            .enumerate()
            .all(|(index, byte)| index == 4 || index == 7 || byte.is_ascii_digit())
    {
        return false;
    }
    let month: u32 = value[5..7].parse().unwrap_or(0);
    let day: u32 = value[8..10].parse().unwrap_or(0);
    (1..=12).contains(&month) && (1..=31).contains(&day)
}

fn backup_path(root: &Path, day: &str) -> PathBuf {
    root.join(day)
        .join(format!("ferro-ssh-{day}.ferrobackup"))
}

#[tauri::command]
pub fn get_auto_backup_settings(app: AppHandle) -> Result<AutoBackupSettingsView, String> {
    let settings = load_settings(&app)?;
    settings_view(&app, &settings)
}

#[tauri::command]
pub fn update_auto_backup_settings(
    app: AppHandle,
    input: AutoBackupSettingsInput,
) -> Result<AutoBackupSettingsView, String> {
    if input.retention_days == 0 || input.retention_days > MAX_RETENTION_DAYS {
        return Err(format!("备份保留天数必须在 1 到 {MAX_RETENTION_DAYS} 之间"));
    }
    let directory = input
        .directory
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string);
    if let Some(dir) = directory.as_deref() {
        let path = PathBuf::from(dir);
        if !path.is_absolute() {
            return Err("自定义备份目录必须使用绝对路径".into());
        }
        fs::create_dir_all(&path)
            .map_err(|error| format!("无法创建或访问备份目录 {}：{error}", path.display()))?;
    }
    let mut settings = load_settings(&app)?;
    settings.enabled = input.enabled;
    settings.directory = directory;
    settings.retention_days = input.retention_days;
    save_settings(&app, &settings)?;
    settings_view(&app, &settings)
}

fn auto_backup_key(create: bool) -> Result<Option<String>, String> {
    if let Some(key) = get_secret(AUTO_KEY_ID, AUTO_KEY_KIND)? {
        if key.len() >= 8 {
            return Ok(Some(key));
        }
    }
    if !create {
        return Ok(None);
    }
    let rng = SystemRandom::new();
    let mut key_bytes = [0u8; 32];
    rng.fill(&mut key_bytes)
        .map_err(|_| "无法生成自动备份的随机密钥".to_string())?;
    let key = STANDARD.encode(key_bytes);
    set_secret(AUTO_KEY_ID, AUTO_KEY_KIND, &key)?;
    Ok(Some(key))
}

#[tauri::command]
pub fn run_auto_backup(
    app: AppHandle,
    day: String,
    cutoff_day: String,
    reason: Option<String>,
) -> Result<AutoBackupRunResult, String> {
    if !is_day_string(&day) || !is_day_string(&cutoff_day) {
        return Err("自动备份日期格式无效".into());
    }
    let mut settings = load_settings(&app)?;
    if !settings.enabled {
        return Err("自动备份已关闭".into());
    }
    let root = resolved_root(&app, &settings)?;
    fs::create_dir_all(&root)
        .map_err(|error| format!("无法创建自动备份目录 {}：{error}", root.display()))?;
    let target = backup_path(&root, &day);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("无法创建当天的备份目录 {}：{error}", parent.display()))?;
    }

    let key = auto_backup_key(true)?
        .ok_or_else(|| "无法获取本机的自动备份密钥".to_string())?;
    let exported: BackupExportResult = export_backup(
        app.clone(),
        target.to_string_lossy().to_string(),
        key,
        true,
    )?;

    // Only touch files / directories created by Ferro's automatic backup
    // layout. A user-chosen directory may contain unrelated files.
    let mut removed_directory_count = 0usize;
    if let Ok(entries) = fs::read_dir(&root) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if !is_day_string(&name) || name.as_str() >= cutoff_day.as_str() {
                continue;
            }
            let old_file = entry.path().join(format!("ferro-ssh-{name}.ferrobackup"));
            if old_file.exists() && fs::remove_file(&old_file).is_ok() {
                removed_directory_count += 1;
                let _ = fs::remove_dir(entry.path());
            }
        }
    }

    let now = now_millis();
    settings.last_backup_at = Some(now);
    settings.last_backup_day = Some(day.clone());
    settings.last_backup_path = Some(target.to_string_lossy().to_string());
    save_settings(&app, &settings)?;
    if let Some(reason) = reason.filter(|value| !value.trim().is_empty()) {
        eprintln!("[ferro-ssh] 自动备份已完成（{reason}）：{}", target.display());
    }

    Ok(AutoBackupRunResult {
        day,
        path: exported.path,
        connection_count: exported.connection_count,
        folder_count: exported.folder_count,
        secret_count: exported.secret_count,
        removed_directory_count,
        created_at: now,
    })
}

#[tauri::command]
pub fn list_auto_backups(app: AppHandle) -> Result<Vec<AutoBackupItem>, String> {
    let settings = load_settings(&app)?;
    let root = resolved_root(&app, &settings)?;
    let mut items = Vec::new();
    let Ok(entries) = fs::read_dir(&root) else {
        return Ok(items);
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !is_day_string(&name) {
            continue;
        }
        let path = entry.path().join(format!("ferro-ssh-{name}.ferrobackup"));
        let Ok(metadata) = fs::metadata(&path) else {
            continue;
        };
        if !metadata.is_file() {
            continue;
        }
        let modified_at = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis() as u64)
            .unwrap_or(0);
        items.push(AutoBackupItem {
            day: name,
            path: path.to_string_lossy().to_string(),
            size_bytes: metadata.len(),
            modified_at,
        });
    }
    items.sort_by(|left, right| right.day.cmp(&left.day));
    Ok(items)
}

#[tauri::command]
pub fn import_auto_backup(app: AppHandle, path: String) -> Result<BackupImportResult, String> {
    let key = auto_backup_key(false)?
        .ok_or_else(|| "这台电脑还没有自动备份密钥，无法恢复自动备份".to_string())?;
    import_backup(app, path, key)
}

#[cfg(test)]
mod tests {
    use super::is_day_string;

    #[test]
    fn validates_day_names() {
        assert!(is_day_string("2026-12-21"));
        assert!(is_day_string("2024-02-29"));
        assert!(!is_day_string("2026-13-01"));
        assert!(!is_day_string("../../evil"));
        assert!(!is_day_string("2026-1-1"));
        assert!(!is_day_string("2026-12-21 "));
    }
}
