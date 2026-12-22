use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

use keyring::Entry;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tokio::sync::{mpsc, oneshot};

pub const CONNECTIONS_FILE: &str = "connections.json";
pub const FOLDERS_FILE: &str = "folders.json";
pub const KNOWN_HOSTS_FILE: &str = "known_hosts.json";
const KEYRING_SERVICE: &str = "com.ferrossh.desktop";
pub(crate) const FOLDER_COLORS: [&str; 6] = ["mint", "sky", "violet", "amber", "rose", "slate"];

pub(crate) fn is_valid_folder_color(color: &str) -> bool {
    FOLDER_COLORS.contains(&color)
        || (color.len() == 7
            && color.starts_with('#')
            && color[1..].chars().all(|c| c.is_ascii_hexdigit()))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AuthType {
    Password,
    Key,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    pub id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub auth_type: AuthType,
    #[serde(default)]
    pub key_path: Option<String>,
    #[serde(default)]
    pub folder_id: Option<String>,
    #[serde(default)]
    pub has_password: bool,
    #[serde(default)]
    pub has_passphrase: bool,
    #[serde(default)]
    pub created_at: u64,
    #[serde(default)]
    pub updated_at: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionInput {
    pub id: Option<String>,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub auth_type: AuthType,
    #[serde(default)]
    pub key_path: Option<String>,
    #[serde(default)]
    pub folder_id: Option<String>,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub passphrase: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub id: String,
    pub name: String,
    pub color: String,
    #[serde(default)]
    pub created_at: u64,
    #[serde(default)]
    pub updated_at: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderInput {
    pub id: Option<String>,
    pub name: String,
    #[serde(default = "default_folder_color")]
    pub color: String,
}

fn default_folder_color() -> String {
    "mint".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnownHost {
    pub host: String,
    pub port: u16,
    pub algorithm: String,
    pub fingerprint: String,
    pub public_key: String,
    #[serde(default)]
    pub added_at: u64,
}

#[derive(Debug, Clone)]
pub enum SessionCommand {
    Input(Vec<u8>),
    Resize { cols: u16, rows: u16 },
    Disconnect,
}

#[derive(Default)]
pub struct AppState {
    pub connections: Mutex<Vec<Connection>>,
    pub folders: Mutex<Vec<Folder>>,
    pub known_hosts: Mutex<HashMap<String, KnownHost>>,
    pub pending_keys: Mutex<HashMap<String, oneshot::Sender<bool>>>,
    pub sessions: Mutex<HashMap<String, mpsc::UnboundedSender<SessionCommand>>>,
}

pub fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取应用数据目录：{e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建应用数据目录 {}：{e}", dir.display()))?;
    Ok(dir)
}

fn read_json<T: for<'de> Deserialize<'de>>(path: &PathBuf) -> Result<Option<T>, String> {
    match fs::read_to_string(path) {
        Ok(raw) => {
            if raw.trim().is_empty() {
                return Ok(None);
            }
            serde_json::from_str(&raw)
                .map(Some)
                .map_err(|e| format!("无法解析数据文件 {}：{e}", path.display()))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("无法读取数据文件 {}：{e}", path.display())),
    }
}

fn write_json<T: Serialize>(app: &AppHandle, file: &str, value: &T) -> Result<(), String> {
    let dir = data_dir(app)?;
    let path = dir.join(file);
    let pretty = serde_json::to_string_pretty(value).map_err(|e| format!("无法序列化连接配置：{e}"))?;
    fs::write(&path, pretty).map_err(|e| format!("无法写入 {}：{e}", path.display()))
}

pub fn load_state(app: &AppHandle) -> Result<(), String> {
    let dir = data_dir(app)?;
    let state = app.state::<AppState>();

    if let Some(connections) = read_json::<Vec<Connection>>(&dir.join(CONNECTIONS_FILE))? {
        *state.connections.lock().unwrap() = connections;
    }
    if let Some(folders) = read_json::<Vec<Folder>>(&dir.join(FOLDERS_FILE))? {
        *state.folders.lock().unwrap() = folders;
    }
    {
        let folder_ids: std::collections::HashSet<String> = state
            .folders
            .lock()
            .unwrap()
            .iter()
            .map(|folder| folder.id.clone())
            .collect();
        let mut connections = state.connections.lock().unwrap();
        for connection in connections.iter_mut() {
            if let Some(folder_id) = connection.folder_id.as_deref() {
                if !folder_ids.contains(folder_id) {
                    connection.folder_id = None;
                }
            }
        }
    }
    if let Some(hosts) = read_json::<HashMap<String, KnownHost>>(&dir.join(KNOWN_HOSTS_FILE))? {
        *state.known_hosts.lock().unwrap() = hosts;
    }
    Ok(())
}

pub(crate) fn persist_connections(app: &AppHandle, connections: &[Connection]) -> Result<(), String> {
    write_json(app, CONNECTIONS_FILE, &connections)
}

pub(crate) fn persist_folders(app: &AppHandle, folders: &[Folder]) -> Result<(), String> {
    write_json(app, FOLDERS_FILE, &folders)
}

pub fn persist_known_hosts(app: &AppHandle, hosts: &HashMap<String, KnownHost>) -> Result<(), String> {
    write_json(app, KNOWN_HOSTS_FILE, hosts)
}

fn entry(id: &str, kind: &str) -> Result<Entry, String> {
    Entry::new(KEYRING_SERVICE, &format!("{id}:{kind}"))
        .map_err(|e| format!("无法访问系统凭据存储：{e}"))
}

pub fn get_secret(id: &str, kind: &str) -> Result<Option<String>, String> {
    match entry(id, kind)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("无法从系统凭据存储读取密钥：{e}")),
    }
}

    pub(crate) fn set_secret(id: &str, kind: &str, value: &str) -> Result<(), String> {
    entry(id, kind)?
        .set_password(value)
        .map_err(|e| format!("无法写入系统凭据存储：{e}"))
}

    pub(crate) fn delete_secret(id: &str, kind: &str) {
    if let Ok(entry) = entry(id, kind) {
        match entry.delete_credential() {
            Ok(()) => {}
            Err(keyring::Error::NoEntry) => {}
            Err(e) => eprintln!("[ferro-ssh] 清理凭据 {kind} 失败：{e}"),
        }
    }
}

#[tauri::command]
pub fn list_connections(app: AppHandle) -> Result<Vec<Connection>, String> {
    let state = app.state::<AppState>();
    let list = state.connections.lock().unwrap().clone();
    Ok(list)
}

#[tauri::command]
pub fn list_folders(app: AppHandle) -> Result<Vec<Folder>, String> {
    let state = app.state::<AppState>();
    let folders = state.folders.lock().unwrap().clone();
    Ok(folders)
}

#[tauri::command]
pub fn save_folder(app: AppHandle, input: FolderInput) -> Result<Folder, String> {
    let state = app.state::<AppState>();
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err("请填写文件夹名称".into());
    }
    if name.chars().count() > 40 {
        return Err("文件夹名称不能超过 40 个字符".into());
    }
    if name.chars().any(char::is_control) {
        return Err("文件夹名称包含无效字符".into());
    }
    if !is_valid_folder_color(&input.color) {
        return Err("不支持的文件夹颜色".into());
    }

    let id = input
        .id
        .clone()
        .filter(|id| !id.trim().is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let existing = {
        state
            .folders
            .lock()
            .unwrap()
            .iter()
            .find(|folder| folder.id == id)
            .cloned()
    };
    {
        let folders = state.folders.lock().unwrap();
        if folders
            .iter()
            .any(|folder| folder.id != id && folder.name.to_lowercase() == name.to_lowercase())
        {
            return Err(format!("已存在名为“{name}”的文件夹"));
        }
    }

    let now = now_millis();
    let saved = Folder {
        id: id.clone(),
        name,
        color: input.color.clone(),
        created_at: existing.as_ref().map(|folder| folder.created_at).unwrap_or(now),
        updated_at: now,
    };
    let snapshot = {
        let mut folders = state.folders.lock().unwrap();
        if let Some(slot) = folders.iter_mut().find(|folder| folder.id == id) {
            *slot = saved.clone();
        } else {
            folders.push(saved.clone());
        }
        folders.clone()
    };
    persist_folders(&app, &snapshot)?;
    Ok(saved)
}

#[tauri::command]
pub fn delete_folder(app: AppHandle, id: String) -> Result<(), String> {
    let state = app.state::<AppState>();
    let folder_snapshot = {
        let mut folders = state.folders.lock().unwrap();
        let Some(index) = folders.iter().position(|folder| folder.id == id) else {
            return Err("文件夹不存在或已被删除".into());
        };
        folders.remove(index);
        folders.clone()
    };
    let now = now_millis();
    let connection_snapshot = {
        let mut connections = state.connections.lock().unwrap();
        for connection in connections.iter_mut() {
            if connection.folder_id.as_deref() == Some(id.as_str()) {
                connection.folder_id = None;
                connection.updated_at = now;
            }
        }
        connections.clone()
    };
    persist_folders(&app, &folder_snapshot)?;
    persist_connections(&app, &connection_snapshot)?;
    Ok(())
}

#[tauri::command]
pub fn save_connection(app: AppHandle, input: ConnectionInput) -> Result<Connection, String> {
    let state = app.state::<AppState>();
    let id = input
        .id
        .clone()
        .filter(|id| !id.trim().is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

    let host = input.host.trim().to_string();
    let username = input.username.trim().to_string();
    let key_path = input
        .key_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.trim_matches('"').to_string());

    if host.is_empty() {
        return Err("请填写服务器地址".into());
    }
    if host.chars().any(char::is_whitespace) {
        return Err("服务器地址不能包含空格".into());
    }
    if input.port == 0 {
        return Err("端口必须在 1 到 65535 之间".into());
    }
    if username.is_empty() {
        return Err("请填写用户名".into());
    }
    if username.chars().any(char::is_whitespace) {
        return Err("用户名不能包含空格".into());
    }
    let folder_id = input
        .folder_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    if let Some(folder_id) = folder_id.as_deref() {
        if !state
            .folders
            .lock()
            .unwrap()
            .iter()
            .any(|folder| folder.id == folder_id)
        {
            return Err("所选文件夹不存在或已被删除".into());
        }
    }

    let existing = {
        state
            .connections
            .lock()
            .unwrap()
            .iter()
            .find(|c| c.id == id)
            .cloned()
    };

    let mut has_password = existing.as_ref().map(|c| c.has_password).unwrap_or(false);
    let mut has_passphrase = existing.as_ref().map(|c| c.has_passphrase).unwrap_or(false);

    match input.auth_type {
        AuthType::Password => {
            if let Some(password) = input.password.as_deref().filter(|p| !p.is_empty()) {
                set_secret(&id, "password", password)?;
                has_password = true;
            }
            if !has_password {
                return Err("请输入 SSH 密码".into());
            }
        }
        AuthType::Key => {
            if key_path.is_none() {
                return Err("请选择或填写私钥文件路径".into());
            }
            if let Some(passphrase) = input.passphrase.as_deref().filter(|p| !p.is_empty()) {
                set_secret(&id, "passphrase", passphrase)?;
                has_passphrase = true;
            }
        }
    }

    let name = {
        let trimmed = input.name.trim();
        if trimmed.is_empty() {
            if username.is_empty() {
                host.clone()
            } else {
                format!("{username}@{host}")
            }
        } else {
            trimmed.to_string()
        }
    };

    let now = now_millis();
    let saved = Connection {
        id: id.clone(),
        name,
        host,
        port: input.port,
        username,
        auth_type: input.auth_type,
        key_path: if input.auth_type == AuthType::Key { key_path } else { existing.as_ref().and_then(|c| c.key_path.clone()) },
        folder_id,
        has_password,
        has_passphrase,
        created_at: existing.as_ref().map(|c| c.created_at).unwrap_or(now),
        updated_at: now,
    };

    let snapshot = {
        let mut list = state.connections.lock().unwrap();
        if let Some(slot) = list.iter_mut().find(|c| c.id == id) {
            *slot = saved.clone();
        } else {
            list.push(saved.clone());
        }
        list.clone()
    };
    persist_connections(&app, &snapshot)?;
    Ok(saved)
}

#[tauri::command]
pub fn delete_connection(app: AppHandle, id: String) -> Result<(), String> {
    let state = app.state::<AppState>();
    let snapshot = {
        let mut list = state.connections.lock().unwrap();
        let Some(index) = list.iter().position(|c| c.id == id) else {
            return Err("连接不存在或已被删除".into());
        };
        list.remove(index);
        list.clone()
    };
    persist_connections(&app, &snapshot)?;
    delete_secret(&id, "password");
    delete_secret(&id, "passphrase");
    Ok(())
}

#[tauri::command]
pub fn duplicate_connection(app: AppHandle, id: String) -> Result<Connection, String> {
    let state = app.state::<AppState>();
    let source = {
        let list = state.connections.lock().unwrap();
        list.iter()
            .find(|connection| connection.id == id)
            .cloned()
            .ok_or_else(|| "连接不存在或已被删除".to_string())?
    };

    let new_id = uuid::Uuid::new_v4().to_string();
    let now = now_millis();
    let mut duplicated = Connection {
        id: new_id.clone(),
        name: format!("{}_复制", source.name),
        host: source.host.clone(),
        port: source.port,
        username: source.username.clone(),
        auth_type: source.auth_type,
        key_path: source.key_path.clone(),
        folder_id: source.folder_id.clone(),
        has_password: false,
        has_passphrase: false,
        created_at: now,
        updated_at: now,
    };

    // The old behavior stops at metadata; users expect "duplicate" to also
    // duplicate the saved password / passphrase so the copy connects directly.
    if let Some(password) = get_secret(&source.id, "password")? {
        set_secret(&new_id, "password", &password)?;
        duplicated.has_password = true;
    }
    if let Some(passphrase) = get_secret(&source.id, "passphrase")? {
        if let Err(error) = set_secret(&new_id, "passphrase", &passphrase) {
            delete_secret(&new_id, "password");
            return Err(error);
        }
        duplicated.has_passphrase = true;
    }

    let snapshot = {
        let mut list = state.connections.lock().unwrap();
        let position = list
            .iter()
            .position(|connection| connection.id == source.id)
            .map(|index| index + 1)
            .unwrap_or(list.len());
        list.insert(position, duplicated.clone());
        list.clone()
    };
    if let Err(error) = persist_connections(&app, &snapshot) {
        state
            .connections
            .lock()
            .unwrap()
            .retain(|connection| connection.id != new_id);
        delete_secret(&new_id, "password");
        delete_secret(&new_id, "passphrase");
        return Err(error);
    }
    Ok(duplicated)
}

#[tauri::command]
pub fn move_connection(
    app: AppHandle,
    connection_id: String,
    folder_id: Option<String>,
) -> Result<Connection, String> {
    let state = app.state::<AppState>();
    let folder_id = folder_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    if let Some(folder_id) = folder_id.as_deref() {
        if !state
            .folders
            .lock()
            .unwrap()
            .iter()
            .any(|folder| folder.id == folder_id)
        {
            return Err("目标文件夹不存在或已被删除".into());
        }
    }

    let now = now_millis();
    let (moved, snapshot) = {
        let mut connections = state.connections.lock().unwrap();
        let Some(connection) = connections.iter_mut().find(|item| item.id == connection_id) else {
            return Err("连接不存在或已被删除".into());
        };
        if connection.folder_id == folder_id {
            return Ok(connection.clone());
        }
        connection.folder_id = folder_id;
        connection.updated_at = now;
        (connection.clone(), connections.clone())
    };
    persist_connections(&app, &snapshot)?;
    Ok(moved)
}

pub fn expand_tilde(path: &str) -> PathBuf {
    if path == "~" || path.starts_with("~/") || path.starts_with("~\\") {
        if let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
            let mut result = PathBuf::from(home);
            let rest = path[1..].trim_start_matches(['/', '\\']);
            if !rest.is_empty() {
                result.push(rest);
            }
            return result;
        }
    }
    PathBuf::from(path)
}
