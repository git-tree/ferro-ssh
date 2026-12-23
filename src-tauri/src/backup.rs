use std::{
    collections::{HashMap, HashSet},
    fs,
    num::NonZeroU32,
};

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use ring::{
    aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM},
    pbkdf2,
    rand::{SecureRandom, SystemRandom},
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use uuid::Uuid;
use zeroize::Zeroize;

use crate::state::{
    delete_secret, get_secret, is_valid_folder_color, now_millis, persist_connections,
    persist_folders, persist_known_hosts, set_secret, AppState, AuthType, Connection, Folder,
    KnownHost,
};

const BACKUP_FORMAT: &str = "ferro-ssh-backup";
const BACKUP_VERSION: u32 = 1;
const BACKUP_SCHEMA: u32 = 1;
const BACKUP_KDF: &str = "PBKDF2-HMAC-SHA256";
const BACKUP_CIPHER: &str = "AES-256-GCM";
const PBKDF2_ITERATIONS: u32 = 600_000;
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const KEY_LEN: usize = 32;
const TAG_LEN: usize = 16;
const MAX_BACKUP_BYTES: u64 = 32 * 1024 * 1024;

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupEnvelope {
    format: String,
    version: u32,
    kdf: String,
    iterations: u32,
    cipher: String,
    salt: String,
    nonce: String,
    ciphertext: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupConnection {
    #[serde(flatten)]
    connection: Connection,
    #[serde(default)]
    password: Option<String>,
    #[serde(default)]
    passphrase: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupPayload {
    schema: u32,
    exported_at: u64,
    app_version: String,
    includes_secrets: bool,
    connections: Vec<BackupConnection>,
    folders: Vec<Folder>,
    known_hosts: HashMap<String, KnownHost>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupExportResult {
    pub path: String,
    pub connection_count: usize,
    pub folder_count: usize,
    pub secret_count: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupImportResult {
    pub imported_connections: usize,
    pub skipped_connections: usize,
    pub imported_folders: usize,
    pub skipped_folders: usize,
    pub imported_secrets: usize,
    pub imported_known_hosts: usize,
    pub restored_folder_assignments: usize,
}

fn validate_new_password(password: &str) -> Result<(), String> {
    let length = password.chars().count();
    if length < 8 {
        return Err("备份密码至少需要 8 个字符".into());
    }
    if length > 256 {
        return Err("备份密码不能超过 256 个字符".into());
    }
    Ok(())
}

fn encrypt_payload(plaintext: &[u8], password: &str) -> Result<BackupEnvelope, String> {
    let rng = SystemRandom::new();
    let mut salt = [0u8; SALT_LEN];
    rng.fill(&mut salt)
        .map_err(|_| "无法生成备份加密所需的随机盐".to_string())?;
    let mut nonce_bytes = [0u8; NONCE_LEN];
    rng.fill(&mut nonce_bytes)
        .map_err(|_| "无法生成备份加密所需的随机数".to_string())?;

    let mut key = [0u8; KEY_LEN];
    let iterations = NonZeroU32::new(PBKDF2_ITERATIONS).expect("backup iteration count is non-zero");
    pbkdf2::derive(
        pbkdf2::PBKDF2_HMAC_SHA256,
        iterations,
        &salt,
        password.as_bytes(),
        &mut key,
    );

    let encrypted = (|| -> Result<Vec<u8>, String> {
        let unbound = UnboundKey::new(&AES_256_GCM, &key)
            .map_err(|_| "无法初始化备份加密算法".to_string())?;
        let sealing_key = LessSafeKey::new(unbound);
        let mut sealed = plaintext.to_vec();
        sealing_key
            .seal_in_place_append_tag(
                Nonce::assume_unique_for_key(nonce_bytes),
                Aad::empty(),
                &mut sealed,
            )
            .map_err(|_| "备份加密失败".to_string())?;
        Ok(sealed)
    })();
    key.zeroize();
    let ciphertext = encrypted?;

    Ok(BackupEnvelope {
        format: BACKUP_FORMAT.into(),
        version: BACKUP_VERSION,
        kdf: BACKUP_KDF.into(),
        iterations: PBKDF2_ITERATIONS,
        cipher: BACKUP_CIPHER.into(),
        salt: BASE64.encode(salt),
        nonce: BASE64.encode(nonce_bytes),
        ciphertext: BASE64.encode(ciphertext),
    })
}

fn decrypt_payload(envelope: &BackupEnvelope, password: &str) -> Result<Vec<u8>, String> {
    if envelope.format != BACKUP_FORMAT {
        return Err("不是有效的 Ferro SSH 备份文件".into());
    }
    if envelope.version != BACKUP_VERSION {
        return Err("不支持这个备份文件的版本".into());
    }
    if envelope.kdf != BACKUP_KDF || envelope.cipher != BACKUP_CIPHER {
        return Err("不支持这个备份文件使用的加密算法".into());
    }
    if envelope.iterations < 100_000 || envelope.iterations > 5_000_000 {
        return Err("备份文件的密钥派生参数无效".into());
    }

    let salt = BASE64
        .decode(&envelope.salt)
        .map_err(|_| "备份文件的盐值格式无效".to_string())?;
    if salt.len() < 8 || salt.len() > 128 {
        return Err("备份文件的盐值长度无效".into());
    }
    let nonce_vec = BASE64
        .decode(&envelope.nonce)
        .map_err(|_| "备份文件的随机数格式无效".to_string())?;
    let nonce_bytes: [u8; NONCE_LEN] = nonce_vec
        .try_into()
        .map_err(|_| "备份文件的随机数长度无效".to_string())?;
    let mut sealed = BASE64
        .decode(&envelope.ciphertext)
        .map_err(|_| "备份文件的数据格式无效".to_string())?;
    if sealed.len() < TAG_LEN {
        return Err("备份文件的数据不完整".into());
    }

    let iterations =
        NonZeroU32::new(envelope.iterations).ok_or_else(|| "备份文件的加密参数无效".to_string())?;
    let mut key = [0u8; KEY_LEN];
    pbkdf2::derive(
        pbkdf2::PBKDF2_HMAC_SHA256,
        iterations,
        &salt,
        password.as_bytes(),
        &mut key,
    );

    let decrypted = (|| -> Result<Vec<u8>, String> {
        let unbound = UnboundKey::new(&AES_256_GCM, &key)
            .map_err(|_| "无法初始化备份解密算法".to_string())?;
        let opening_key = LessSafeKey::new(unbound);
        let plaintext = opening_key
            .open_in_place(
                Nonce::assume_unique_for_key(nonce_bytes),
                Aad::empty(),
                &mut sealed,
            )
            .map_err(|_| "备份密码错误，或者备份文件已损坏 / 被篡改".to_string())?;
        Ok(plaintext.to_vec())
    })();
    key.zeroize();
    decrypted
}

fn cleanup_imported_secrets(ids: &[String]) {
    for id in ids {
        delete_secret(id, "password");
        delete_secret(id, "passphrase");
    }
}

fn sanitize_backup_folder(mut folder: Folder, now: u64) -> Option<Folder> {
    folder.id = folder.id.trim().to_string();
    folder.name = folder.name.trim().to_string();
    folder.color = folder.color.trim().to_string();
    if folder.id.is_empty()
        || folder.name.is_empty()
        || folder.name.chars().count() > 40
        || folder.name.chars().any(char::is_control)
        || !is_valid_folder_color(&folder.color)
    {
        return None;
    }
    if folder.created_at == 0 {
        folder.created_at = now;
    }
    Some(folder)
}

fn resolve_folder_id(folder_id: Option<&str>, known_folder_ids: &HashSet<String>) -> Option<String> {
    folder_id
        .map(str::trim)
        .filter(|id| !id.is_empty() && known_folder_ids.contains(*id))
        .map(str::to_string)
}

fn merge_backup_folders(
    current: Vec<Folder>,
    backup_folders: Vec<Folder>,
    now: u64,
) -> (Vec<Folder>, usize, usize, bool) {
    let original_ids: Vec<String> = current.iter().map(|folder| folder.id.clone()).collect();
    let mut folders_by_id: HashMap<String, Folder> = current
        .into_iter()
        .map(|folder| (folder.id.clone(), folder))
        .collect();
    let mut backup_order = Vec::new();
    let mut imported_folders = 0usize;
    let mut skipped_folders = 0usize;

    for folder in backup_folders {
        let Some(folder) = sanitize_backup_folder(folder, now) else {
            skipped_folders += 1;
            continue;
        };
        if !backup_order.iter().any(|id| id == &folder.id) {
            backup_order.push(folder.id.clone());
        }
        if folders_by_id.contains_key(&folder.id) {
            skipped_folders += 1;
            continue;
        }
        folders_by_id.insert(folder.id.clone(), folder);
        imported_folders += 1;
    }

    let mut next_folders = Vec::with_capacity(folders_by_id.len());
    let mut seen = HashSet::new();
    for id in backup_order.iter().chain(original_ids.iter()) {
        if seen.insert(id.clone()) {
            if let Some(folder) = folders_by_id.remove(id) {
                next_folders.push(folder);
            }
        }
    }
    next_folders.extend(folders_by_id.into_values());
    let folders_changed = imported_folders > 0
        || next_folders
            .iter()
            .map(|folder| folder.id.as_str())
            .ne(original_ids.iter().map(String::as_str));
    (next_folders, imported_folders, skipped_folders, folders_changed)
}

#[tauri::command]
pub fn export_backup(
    app: AppHandle,
    path: String,
    password: String,
    include_secrets: bool,
) -> Result<BackupExportResult, String> {
    validate_new_password(&password)?;
    let target = path.trim();
    if target.is_empty() {
        return Err("请选择备份文件保存位置".into());
    }

    let state = app.state::<AppState>();
    let connections = state.connections.lock().unwrap().clone();
    let folders = state.folders.lock().unwrap().clone();
    let known_hosts = state.known_hosts.lock().unwrap().clone();

    let mut entries = Vec::with_capacity(connections.len());
    let mut secret_count = 0usize;
    for mut connection in connections {
        let password_secret = if include_secrets && matches!(connection.auth_type, AuthType::Password)
        {
            get_secret(&connection.id, "password")?
        } else {
            None
        };
        let passphrase_secret = if include_secrets && matches!(connection.auth_type, AuthType::Key) {
            get_secret(&connection.id, "passphrase")?
        } else {
            None
        };
        secret_count += usize::from(password_secret.is_some()) + usize::from(passphrase_secret.is_some());
        connection.has_password = password_secret.is_some();
        connection.has_passphrase = passphrase_secret.is_some();
        entries.push(BackupConnection {
            connection,
            password: password_secret,
            passphrase: passphrase_secret,
        });
    }
    let connection_count = entries.len();
    let folder_count = folders.len();
    let payload = BackupPayload {
        schema: BACKUP_SCHEMA,
        exported_at: now_millis(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        includes_secrets: include_secrets,
        connections: entries,
        folders,
        known_hosts,
    };
    let plaintext = serde_json::to_vec(&payload).map_err(|e| format!("无法生成备份数据：{e}"))?;
    let envelope = encrypt_payload(&plaintext, &password)?;
    let output = serde_json::to_vec_pretty(&envelope).map_err(|e| format!("无法编码备份文件：{e}"))?;
    fs::write(target, output).map_err(|e| format!("无法写入备份文件：{e}"))?;

    Ok(BackupExportResult {
        path: target.to_string(),
        connection_count,
        folder_count,
        secret_count,
    })
}

#[tauri::command]
pub fn import_backup(
    app: AppHandle,
    path: String,
    password: String,
) -> Result<BackupImportResult, String> {
    if password.is_empty() {
        return Err("请输入备份密码".into());
    }
    let target = path.trim();
    if target.is_empty() {
        return Err("请选择要导入的备份文件".into());
    }
    let metadata = fs::metadata(target).map_err(|e| format!("无法读取备份文件：{e}"))?;
    if !metadata.is_file() {
        return Err("所选路径不是备份文件".into());
    }
    if metadata.len() > MAX_BACKUP_BYTES {
        return Err("备份文件过大，无法导入".into());
    }
    let raw = fs::read_to_string(target).map_err(|e| format!("无法读取备份文件：{e}"))?;
    let envelope: BackupEnvelope =
        serde_json::from_str(&raw).map_err(|_| "不是有效的 Ferro SSH 备份文件".to_string())?;
    let mut plaintext = decrypt_payload(&envelope, &password)?;
    let payload: BackupPayload = serde_json::from_slice(&plaintext)
        .map_err(|_| "备份文件解密成功，但备份内容格式无效".to_string())?;
    plaintext.zeroize();
    if payload.schema != BACKUP_SCHEMA {
        return Err("不支持这个备份内容的数据结构版本".into());
    }

    let state = app.state::<AppState>();
    let now = now_millis();
    let current_folders = state.folders.lock().unwrap().clone();
    let mut next_connections = state.connections.lock().unwrap().clone();
    let mut next_hosts = state.known_hosts.lock().unwrap().clone();
    let (next_folders, imported_folders, skipped_folders, folders_changed) =
        merge_backup_folders(current_folders, payload.folders, now);
    let known_folder_ids: HashSet<String> = next_folders.iter().map(|folder| folder.id.clone()).collect();
    let mut known_connection_ids: HashSet<String> =
        next_connections.iter().map(|item| item.id.clone()).collect();
    let mut known_host_keys: HashSet<String> = next_hosts.keys().cloned().collect();

    let mut imported_connections = 0usize;
    let mut skipped_connections = 0usize;
    let mut imported_secrets = 0usize;
    let mut restored_folder_assignments = 0usize;
    let mut touched_secret_ids: Vec<String> = Vec::new();
    for item in payload.connections {
        let BackupConnection {
            mut connection,
            password: password_secret,
            passphrase: passphrase_secret,
        } = item;
        connection.id = connection.id.trim().to_string();
        if connection.id.is_empty() {
            connection.id = Uuid::new_v4().to_string();
        }
        connection.name = connection.name.trim().to_string();
        connection.host = connection.host.trim().to_string();
        connection.username = connection.username.trim().to_string();
        connection.key_path = connection
            .key_path
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string);
        let has_valid_key_path = connection
            .key_path
            .as_deref()
            .is_some_and(|value| !value.is_empty());
        let invalid = connection.host.is_empty()
            || connection.host.chars().any(char::is_whitespace)
            || connection.port == 0
            || connection.username.is_empty()
            || connection.username.chars().any(char::is_whitespace)
            || connection.name.chars().any(char::is_control)
            || (matches!(connection.auth_type, AuthType::Key) && !has_valid_key_path);
        if invalid {
            skipped_connections += 1;
            continue;
        }
        if connection.name.is_empty() {
            connection.name = format!("{}@{}", connection.username, connection.host);
        }
        let restored_folder_id =
            resolve_folder_id(connection.folder_id.as_deref(), &known_folder_ids);
        if known_connection_ids.contains(&connection.id) {
            if let Some(existing) = next_connections
                .iter_mut()
                .find(|item| item.id == connection.id)
            {
                if existing.folder_id != restored_folder_id {
                    existing.folder_id = restored_folder_id;
                    existing.updated_at = now;
                    restored_folder_assignments += 1;
                }
            }
            skipped_connections += 1;
            continue;
        }
        connection.folder_id = restored_folder_id;

        match connection.auth_type {
            AuthType::Password => {
                if let Some(secret) = password_secret.as_deref().filter(|value| !value.is_empty()) {
                    if let Err(error) = set_secret(&connection.id, "password", secret) {
                        cleanup_imported_secrets(&touched_secret_ids);
                        return Err(error);
                    }
                    touched_secret_ids.push(connection.id.clone());
                    imported_secrets += 1;
                    connection.has_password = true;
                } else {
                    connection.has_password = false;
                }
                connection.has_passphrase = false;
            }
            AuthType::Key => {
                if let Some(secret) = passphrase_secret.as_deref().filter(|value| !value.is_empty()) {
                    if let Err(error) = set_secret(&connection.id, "passphrase", secret) {
                        cleanup_imported_secrets(&touched_secret_ids);
                        return Err(error);
                    }
                    touched_secret_ids.push(connection.id.clone());
                    imported_secrets += 1;
                    connection.has_passphrase = true;
                } else {
                    connection.has_passphrase = false;
                }
                connection.has_password = false;
            }
        }
        if connection.created_at == 0 {
            connection.created_at = now;
        }
        connection.updated_at = now;
        known_connection_ids.insert(connection.id.clone());
        next_connections.push(connection);
        imported_connections += 1;
    }

    let mut imported_known_hosts = 0usize;
    for (key, known_host) in payload.known_hosts {
        if known_host_keys.contains(&key) {
            continue;
        }
        if known_host.host.trim().is_empty()
            || known_host.port == 0
            || known_host.algorithm.trim().is_empty()
            || known_host.fingerprint.trim().is_empty()
            || known_host.public_key.trim().is_empty()
        {
            continue;
        }
        let mut known_host = known_host;
        if known_host.added_at == 0 {
            known_host.added_at = now;
        }
        known_host_keys.insert(key.clone());
        next_hosts.insert(key, known_host);
        imported_known_hosts += 1;
    }

    if folders_changed {
        persist_folders(&app, &next_folders)?;
        *state.folders.lock().unwrap() = next_folders;
    }
    if imported_connections > 0 || restored_folder_assignments > 0 {
        if let Err(error) = persist_connections(&app, &next_connections) {
            cleanup_imported_secrets(&touched_secret_ids);
            return Err(error);
        }
        *state.connections.lock().unwrap() = next_connections;
    }
    if imported_known_hosts > 0 {
        persist_known_hosts(&app, &next_hosts)?;
        *state.known_hosts.lock().unwrap() = next_hosts;
    }

    Ok(BackupImportResult {
        imported_connections,
        skipped_connections,
        imported_folders,
        skipped_folders,
        imported_secrets,
        imported_known_hosts,
        restored_folder_assignments,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encrypted_backup_round_trips_and_hides_plaintext() {
        let plaintext = br#"{"connections":[{"host":"secret.example.test","password":"hunter2"}]}"#;
        let envelope = encrypt_payload(plaintext, "correct horse battery staple").unwrap();
        assert_eq!(envelope.format, BACKUP_FORMAT);
        assert_eq!(envelope.version, BACKUP_VERSION);
        let serialized = serde_json::to_string(&envelope).unwrap();
        assert!(!serialized.contains("secret.example.test"));
        assert!(!serialized.contains("hunter2"));
        assert!(!serialized.contains("password"));
        let decrypted = decrypt_payload(&envelope, "correct horse battery staple").unwrap();
        assert_eq!(decrypted, plaintext);
    }

    #[test]
    fn wrong_password_and_tampering_are_rejected() {
        let plaintext = b"sensitive connection backup";
        let mut envelope = encrypt_payload(plaintext, "password-123456").unwrap();
        assert!(decrypt_payload(&envelope, "wrong-password").is_err());

        let mut ciphertext = BASE64.decode(&envelope.ciphertext).unwrap();
        ciphertext[0] ^= 0x01;
        envelope.ciphertext = BASE64.encode(ciphertext);
        assert!(decrypt_payload(&envelope, "password-123456").is_err());
    }

    #[test]
    fn short_passwords_are_rejected_for_export() {
        assert!(validate_new_password("short").is_err());
        assert!(validate_new_password("long-enough").is_ok());
    }

    fn folder(id: &str, name: &str, color: &str) -> Folder {
        Folder {
            id: id.into(),
            name: name.into(),
            color: color.into(),
            created_at: 1,
            updated_at: 1,
        }
    }

    #[test]
    fn restores_hex_colored_folders_and_backup_order() {
        let current = vec![folder("local", "本地", "mint")];
        let backup = vec![
            folder("ops", "运维", "#e4c6d0"),
            folder("db", "数据库", "#4b64a6"),
        ];
        let (next, imported, skipped, changed) = merge_backup_folders(current, backup, 10);
        assert_eq!(imported, 2);
        assert_eq!(skipped, 0);
        assert!(changed);
        assert_eq!(
            next.iter().map(|item| item.id.as_str()).collect::<Vec<_>>(),
            vec!["ops", "db", "local"]
        );
        assert_eq!(next[0].color, "#e4c6d0");
    }

    #[test]
    fn keeps_existing_folder_but_restores_backup_order() {
        let current = vec![folder("local", "本地", "mint"), folder("ops", "旧名字", "sky")];
        let backup = vec![folder("ops", "运维", "#e4c6d0")];
        let (next, imported, skipped, changed) = merge_backup_folders(current, backup, 10);
        assert_eq!(imported, 0);
        assert_eq!(skipped, 1);
        assert!(changed);
        assert_eq!(
            next.iter().map(|item| item.id.as_str()).collect::<Vec<_>>(),
            vec!["ops", "local"]
        );
        assert_eq!(next[0].name, "旧名字");
    }

    #[test]
    fn restores_connection_folder_assignment() {
        let known = HashSet::from(["ops".to_string()]);
        assert_eq!(
            resolve_folder_id(Some(" ops "), &known).as_deref(),
            Some("ops")
        );
        assert_eq!(resolve_folder_id(Some("missing"), &known), None);
    }
}
