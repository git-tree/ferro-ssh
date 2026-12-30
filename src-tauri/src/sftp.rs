use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{Arc, OnceLock},
    time::{Duration, Instant},
};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use russh::{
    client,
    keys::PublicKeyOrCertificate,
    Disconnect,
};
use russh_sftp::client::fs::File as SftpFile;
use russh_sftp::client::SftpSession;
use russh_sftp::protocol::FileAttributes;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio::sync::Mutex as AsyncMutex;
use uuid::Uuid;

use crate::{
    ssh::{authenticate, host_identity, ConnectError},
    state::AppState,
};

const SFTP_EDIT_CHUNK_MAX: u64 = 1024 * 1024;
const SFTP_UPLOAD_CHUNK: usize = 64 * 1024;
const SFTP_PROGRESS_STEP: u64 = 256 * 1024;
const SFTP_REQUEST_TIMEOUT_SECS: u64 = 120;

struct SftpClientHandler {
    app: AppHandle,
    host: String,
    port: u16,
}

impl client::Handler for SftpClientHandler {
    type Error = ConnectError;

    async fn check_server_key(
        &mut self,
        server_public_key: &PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        // The file browser is opened from an already authenticated terminal.
        // Reuse that pinned key, but never prompt for a new trust decision here.
        let key = server_public_key.public_key();
        let encoded = key
            .to_openssh()
            .map_err(|error| ConnectError(format!("无法读取服务器主机密钥：{error}")))?;
        let identity = host_identity(&self.host, self.port);
        let state = self.app.state::<AppState>();
        let known = state.known_hosts.lock().unwrap().get(&identity).cloned();
        match known {
            Some(known) if known.public_key == encoded => Ok(true),
            Some(_) => Err(ConnectError(
                "服务器主机指纹与已保存记录不一致，请先在终端中重新确认主机指纹。".into(),
            )),
            None => Err(ConnectError(
                "尚未确认该服务器的主机指纹，请先正常连接一次终端再打开文件面板。".into(),
            )),
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_symlink: bool,
    pub size: u64,
    pub modified_at: u64,
    pub permissions: Option<u32>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpListResult {
    pub path: String,
    pub parent_path: Option<String>,
    pub entries: Vec<SftpEntry>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpTransferResult {
    pub remote_path: String,
    pub file_name: String,
    pub size_bytes: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpLocalFileInfo {
    pub path: String,
    pub file_name: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpUploadProgress {
    pub connection_id: String,
    pub file_name: String,
    pub file_index: u32,
    pub file_count: u32,
    pub transferred: u64,
    pub total: u64,
    pub overall_transferred: u64,
    pub overall_total: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpReadFileResult {
    pub remote_path: String,
    pub file_name: String,
    pub size_bytes: u64,
    pub data_base64: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpReadFileRangeResult {
    pub remote_path: String,
    pub file_name: String,
    pub size_bytes: u64,
    pub offset: u64,
    pub data_base64: String,
    pub eof: bool,
}

fn join_remote(directory: &str, name: &str) -> String {
    let trimmed = directory.trim_end_matches('/');
    if trimmed.is_empty() {
        format!("/{name}")
    } else {
        format!("{trimmed}/{name}")
    }
}

fn parent_remote(path: &str) -> Option<String> {
    let trimmed = path.trim_end_matches('/');
    if trimmed.is_empty() {
        return None;
    }
    match trimmed.rfind('/') {
        Some(0) => Some("/".to_string()),
        Some(index) => Some(trimmed[..index].to_string()),
        None => Some(".".to_string()),
    }
}

fn valid_entry_name(name: &str) -> bool {
    !name.is_empty()
        && name != "."
        && name != ".."
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains('\0')
}

async fn open_sftp(
    app: &AppHandle,
    connection_id: &str,
) -> Result<(client::Handle<SftpClientHandler>, SftpSession), String> {
    let state = app.state::<AppState>();
    let connection = {
        let list = state.connections.lock().unwrap();
        list.iter()
            .find(|item| item.id == connection_id)
            .cloned()
            .ok_or_else(|| "找不到该连接配置，可能已被删除".to_string())?
    };

    let mut addresses = tokio::net::lookup_host((connection.host.as_str(), connection.port))
        .await
        .map_err(|error| format!("无法解析服务器地址“{}”：{error}", connection.host))?;
    let address = addresses
        .next()
        .ok_or_else(|| format!("服务器地址“{}”没有可用的 IP 地址", connection.host))?;
    let socket = tokio::time::timeout(
        Duration::from_secs(15),
        tokio::net::TcpStream::connect(address),
    )
    .await
    .map_err(|_| format!("连接文件服务超时：{}:{}", connection.host, connection.port))?
    .map_err(|error| {
        format!(
            "无法连接到文件服务 {}:{}：{}",
            connection.host,
            connection.port,
            crate::ssh::friendly_io_error(&error)
        )
    })?;
    let _ = socket.set_nodelay(true);

    let config = Arc::new(client::Config {
        inactivity_timeout: None,
        ..Default::default()
    });
    let handler = SftpClientHandler {
        app: app.clone(),
        host: connection.host.clone(),
        port: connection.port,
    };
    let mut handle = tokio::time::timeout(
        Duration::from_secs(180),
        client::connect_stream(config, socket, handler),
    )
    .await
    .map_err(|_| "文件服务 SSH 握手超时".to_string())?
    .map_err(|error| format!("文件服务 SSH 握手失败：{error}"))?;

    authenticate(&mut handle, &connection).await?;

    let channel = handle
        .channel_open_session()
        .await
        .map_err(|error| format!("无法打开文件服务通道：{error}"))?;
    channel
        .request_subsystem(true, "sftp")
        .await
        .map_err(|error| format!("服务器不支持 SFTP 子系统：{error}"))?;
    let session = tokio::time::timeout(
        Duration::from_secs(20),
        SftpSession::new(channel.into_stream()),
    )
    .await
    .map_err(|_| "SFTP 初始化超时：服务器可能未启用 SFTP 子系统".to_string())?
    .map_err(|error| format!("无法初始化 SFTP：{error}"))?;
    session.set_timeout(SFTP_REQUEST_TIMEOUT_SECS);
    Ok((handle, session))
}

async fn close_sftp(handle: &mut client::Handle<SftpClientHandler>, session: SftpSession) {
    let _ = session.close().await;
    let _ = handle
        .disconnect(Disconnect::ByApplication, "", "en")
        .await;
}

fn sftp_error(context: &str, error: impl std::fmt::Display) -> String {
    format!("{context}：{error}")
}

fn remote_file_name(path: &str) -> String {
    path.trim_end_matches('/')
        .rsplit('/')
        .next()
        .filter(|value| !value.is_empty())
        .unwrap_or("file")
        .to_string()
}

fn validate_remote_file_path(path: &str) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() || trimmed == "/" || trimmed == "." || trimmed == ".." {
        return Err("请选择要编辑的远程文件".into());
    }
    if trimmed.contains('\0') {
        return Err("远程路径包含不支持的字符".into());
    }
    Ok(trimmed.trim_end_matches('/').to_string())
}

#[tauri::command]
pub async fn sftp_list(
    app: AppHandle,
    connection_id: String,
    path: Option<String>,
) -> Result<SftpListResult, String> {
    let started = Instant::now();
    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result: Result<SftpListResult, String> = async {
        let requested = path
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty());
        let resolved = match requested {
            Some(value) => value.to_string(),
            None => match session.canonicalize(".").await {
                Ok(value) if !value.is_empty() => value,
                _ => match session.expand_path(".").await {
                    Ok(Some(value)) if !value.is_empty() => value,
                    _ => "/".to_string(),
                },
            },
        };
        let read_dir = session
            .read_dir(resolved.clone())
            .await
            .map_err(|error| sftp_error(&format!("无法读取远程目录 {resolved}"), error))?;
        let mut entries = Vec::new();
        for entry in read_dir {
            let name = entry.file_name();
            let metadata = entry.metadata();
            let file_type = entry.file_type();
            entries.push(SftpEntry {
                name: name.clone(),
                path: join_remote(&resolved, &name),
                is_dir: file_type.is_dir(),
                is_symlink: file_type.is_symlink(),
                size: metadata.size.unwrap_or(0),
                modified_at: metadata.mtime.map(|value| value as u64 * 1000).unwrap_or(0),
                permissions: metadata.permissions.map(|value| value & 0o777),
            });
        }
        entries.sort_by(|left, right| {
            right
                .is_dir
                .cmp(&left.is_dir)
                .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
        });
        Ok(SftpListResult {
            parent_path: parent_remote(&resolved),
            path: resolved,
            entries,
        })
    }
    .await;
    close_sftp(&mut handle, session).await;
    eprintln!(
        "[ferro-ssh] sftp list finished in {} ms",
        started.elapsed().as_millis()
    );
    result
}

fn local_file_name(path: &str) -> Result<(String, PathBuf), String> {
    let local_path = Path::new(path);
    let metadata = std::fs::metadata(local_path).map_err(|error| format!("无法读取本地文件 {path}：{error}"))?;
    if !metadata.is_file() {
        return Err(format!("只能上传普通文件：{path}"));
    }
    let name = local_path
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .ok_or_else(|| format!("无法获取文件名：{path}"))?;
    if !valid_entry_name(&name) {
        return Err(format!("文件名包含不支持的字符：{name}"));
    }
    Ok((name, local_path.to_path_buf()))
}

fn emit_upload_progress(app: &AppHandle, progress: SftpUploadProgress) {
    let _ = app.emit("sftp-upload://progress", progress);
}

async fn write_remote_with_progress<R>(
    app: &AppHandle,
    connection_id: &str,
    file_name: &str,
    file_index: u32,
    file_count: u32,
    overall_offset: u64,
    overall_total: u64,
    total: u64,
    mut reader: R,
    remote: &mut (impl tokio::io::AsyncWrite + Unpin),
) -> Result<u64, String>
where
    R: tokio::io::AsyncRead + Unpin,
{
    let mut buffer = vec![0_u8; SFTP_UPLOAD_CHUNK];
    let mut transferred = 0_u64;
    let mut last_emitted = 0_u64;
    emit_upload_progress(
        app,
        SftpUploadProgress {
            connection_id: connection_id.to_string(),
            file_name: file_name.to_string(),
            file_index,
            file_count,
            transferred,
            total,
            overall_transferred: overall_offset,
            overall_total,
        },
    );
    loop {
        let read = reader
            .read(&mut buffer)
            .await
            .map_err(|error| format!("读取 {file_name} 失败：{error}"))?;
        if read == 0 {
            break;
        }
        remote
            .write_all(&buffer[..read])
            .await
            .map_err(|error| format!("上传 {file_name} 失败：{error}"))?;
        transferred += read as u64;
        if transferred == total || transferred.saturating_sub(last_emitted) >= SFTP_PROGRESS_STEP {
            emit_upload_progress(
                app,
                SftpUploadProgress {
                    connection_id: connection_id.to_string(),
                    file_name: file_name.to_string(),
                    file_index,
                    file_count,
                    transferred,
                    total,
                    overall_transferred: overall_offset + transferred,
                    overall_total,
                },
            );
            last_emitted = transferred;
        }
    }
    if last_emitted != transferred {
        emit_upload_progress(
            app,
            SftpUploadProgress {
                connection_id: connection_id.to_string(),
                file_name: file_name.to_string(),
                file_index,
                file_count,
                transferred,
                total,
                overall_transferred: overall_offset + transferred,
                overall_total,
            },
        );
    }
    Ok(transferred)
}

#[tauri::command]
pub fn sftp_local_file_info(local_paths: Vec<String>) -> Result<Vec<SftpLocalFileInfo>, String> {
    local_paths
        .iter()
        .map(|path| {
            let (file_name, local_path) = local_file_name(path)?;
            let size_bytes = std::fs::metadata(&local_path)
                .map_err(|error| format!("无法读取本地文件大小：{error}"))?
                .len();
            Ok(SftpLocalFileInfo {
                path: path.clone(),
                file_name,
                size_bytes,
            })
        })
        .collect()
}

#[tauri::command]
pub async fn sftp_upload_local(
    app: AppHandle,
    connection_id: String,
    local_paths: Vec<String>,
    remote_dir: String,
) -> Result<Vec<SftpTransferResult>, String> {
    if local_paths.is_empty() {
        return Ok(Vec::new());
    }
    let prepared = local_paths
        .iter()
        .map(|path| local_file_name(path))
        .collect::<Result<Vec<_>, _>>()?;
    let mut sized = Vec::new();
    let mut overall_total = 0_u64;
    for (name, local_path) in prepared {
        let size_bytes = tokio::fs::metadata(&local_path)
            .await
            .map_err(|error| format!("无法读取本地文件大小：{error}"))?
            .len();
        overall_total += size_bytes;
        sized.push((name, local_path, size_bytes));
    }
    let file_count = sized.len() as u32;
    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result: Result<Vec<SftpTransferResult>, String> = async {
        let mut uploaded = Vec::new();
        let mut overall_offset = 0_u64;
        for (index, (name, local_path, size_bytes)) in sized.into_iter().enumerate() {
            let remote_path = join_remote(&remote_dir, &name);
            let local = tokio::fs::File::open(&local_path)
                .await
                .map_err(|error| format!("无法打开本地文件 {}：{error}", local_path.display()))?;
            let mut remote = session
                .create(remote_path.clone())
                .await
                .map_err(|error| sftp_error(&format!("无法创建远程文件 {remote_path}"), error))?;
            if let Err(error) = write_remote_with_progress(
                &app,
                &connection_id,
                &name,
                (index as u32) + 1,
                file_count,
                overall_offset,
                overall_total,
                size_bytes,
                local,
                &mut remote,
            )
            .await
            {
                drop(remote);
                let _ = session.remove_file(&remote_path).await;
                return Err(sftp_error(&format!("上传 {name} 失败"), error));
            }
            remote
                .close()
                .await
                .map_err(|error| sftp_error(&format!("上传完成后关闭 {name} 失败"), error))?;
            overall_offset += size_bytes;
            uploaded.push(SftpTransferResult {
                remote_path,
                file_name: name,
                size_bytes,
            });
        }
        Ok(uploaded)
    }
    .await;
    close_sftp(&mut handle, session).await;
    result
}

#[tauri::command]
pub async fn sftp_upload_bytes(
    app: AppHandle,
    connection_id: String,
    remote_dir: String,
    file_name: String,
    data_base64: String,
) -> Result<SftpTransferResult, String> {
    if !valid_entry_name(&file_name) {
        return Err("文件名包含不支持的字符".into());
    }
    let data = STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|_| "上传数据编码无效".to_string())?;
    let remote_path = join_remote(&remote_dir, &file_name);
    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result: Result<SftpTransferResult, String> = async {
        let mut remote = session
            .create(remote_path.clone())
            .await
            .map_err(|error| sftp_error(&format!("无法创建远程文件 {remote_path}"), error))?;
        let total = data.len() as u64;
        if let Err(error) = write_remote_with_progress(
            &app,
            &connection_id,
            &file_name,
            1,
            1,
            0,
            total,
            total,
            std::io::Cursor::new(data),
            &mut remote,
        )
        .await
        {
            drop(remote);
            let _ = session.remove_file(&remote_path).await;
            return Err(sftp_error(&format!("上传 {file_name} 失败"), error));
        }
        remote
            .close()
            .await
            .map_err(|error| sftp_error(&format!("上传完成后关闭 {file_name} 失败"), error))?;
        Ok(SftpTransferResult {
            remote_path,
            file_name,
            size_bytes: total,
        })
    }
    .await;
    close_sftp(&mut handle, session).await;
    result
}

struct PendingSftpUpload {
    handle: client::Handle<SftpClientHandler>,
    session: SftpSession,
    remote: SftpFile,
    remote_path: String,
    file_name: String,
    connection_id: String,
    transferred: u64,
    total: u64,
    file_index: u32,
    file_count: u32,
    overall_offset: u64,
    overall_total: u64,
    last_emitted: u64,
}

fn upload_jobs() -> &'static AsyncMutex<HashMap<String, PendingSftpUpload>> {
    static JOBS: OnceLock<AsyncMutex<HashMap<String, PendingSftpUpload>>> = OnceLock::new();
    JOBS.get_or_init(|| AsyncMutex::new(HashMap::new()))
}

fn emit_pending_progress(app: &AppHandle, job: &PendingSftpUpload) {
    emit_upload_progress(
        app,
        SftpUploadProgress {
            connection_id: job.connection_id.clone(),
            file_name: job.file_name.clone(),
            file_index: job.file_index,
            file_count: job.file_count,
            transferred: job.transferred,
            total: job.total,
            overall_transferred: job.overall_offset + job.transferred,
            overall_total: job.overall_total,
        },
    );
}

async fn abort_pending_upload(job: PendingSftpUpload) {
    let PendingSftpUpload {
        mut handle,
        session,
        remote,
        remote_path,
        ..
    } = job;
    drop(remote);
    let _ = session.remove_file(&remote_path).await;
    close_sftp(&mut handle, session).await;
}

#[tauri::command]
pub async fn sftp_upload_begin(
    app: AppHandle,
    connection_id: String,
    remote_dir: String,
    file_name: String,
    size_bytes: u64,
    file_index: u32,
    file_count: u32,
    overall_offset: u64,
    overall_total: u64,
) -> Result<String, String> {
    if !valid_entry_name(&file_name) {
        return Err("文件名包含不支持的字符".into());
    }
    let remote_path = join_remote(&remote_dir, &file_name);
    let (handle, session) = open_sftp(&app, &connection_id).await?;
    let remote = match session.create(remote_path.clone()).await {
        Ok(file) => file,
        Err(error) => {
            let mut handle = handle;
            close_sftp(&mut handle, session).await;
            return Err(sftp_error(&format!("无法创建远程文件 {remote_path}"), error));
        }
    };
    let upload_id = Uuid::new_v4().to_string();
    let job = PendingSftpUpload {
        handle,
        session,
        remote,
        remote_path,
        file_name: file_name.clone(),
        connection_id,
        transferred: 0,
        total: size_bytes,
        file_index: file_index.max(1),
        file_count: file_count.max(1),
        overall_offset,
        overall_total: overall_total.max(size_bytes),
        last_emitted: 0,
    };
    emit_pending_progress(&app, &job);
    upload_jobs().lock().await.insert(upload_id.clone(), job);
    Ok(upload_id)
}

#[tauri::command]
pub async fn sftp_upload_chunk(
    app: AppHandle,
    upload_id: String,
    data_base64: String,
) -> Result<u64, String> {
    let data = STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|_| "上传数据编码无效".to_string())?;
    let mut jobs = upload_jobs().lock().await;
    let job = jobs
        .get_mut(&upload_id)
        .ok_or_else(|| "上传任务不存在或已经结束".to_string())?;
    if job.transferred + data.len() as u64 > job.total {
        return Err(format!("上传 {} 失败：写入数据超过文件大小", job.file_name));
    }
    if let Err(error) = job.remote.write_all(&data).await {
        return Err(sftp_error(&format!("上传 {} 失败", job.file_name), error));
    }
    job.transferred += data.len() as u64;
    if job.transferred == job.total
        || job.transferred.saturating_sub(job.last_emitted) >= SFTP_PROGRESS_STEP
    {
        emit_pending_progress(&app, job);
        job.last_emitted = job.transferred;
    }
    Ok(job.transferred)
}

#[tauri::command]
pub async fn sftp_upload_finish(
    app: AppHandle,
    upload_id: String,
) -> Result<SftpTransferResult, String> {
    let mut job = upload_jobs()
        .lock()
        .await
        .remove(&upload_id)
        .ok_or_else(|| "上传任务不存在或已经结束".to_string())?;
    if job.transferred != job.total {
        let file_name = job.file_name.clone();
        abort_pending_upload(job).await;
        return Err(format!("上传 {file_name} 失败：文件没有传完"));
    }
    if job.last_emitted != job.transferred {
        emit_pending_progress(&app, &job);
    }
    if let Err(error) = job.remote.flush().await {
        let file_name = job.file_name.clone();
        abort_pending_upload(job).await;
        return Err(sftp_error(&format!("上传完成后写入 {file_name} 失败"), error));
    }
    let remote_path = job.remote_path.clone();
    let file_name = job.file_name.clone();
    let size_bytes = job.total;
    let PendingSftpUpload {
        mut handle,
        session,
        remote,
        ..
    } = job;
    let close_file = remote
        .close()
        .await
        .map_err(|error| sftp_error(&format!("上传完成后关闭 {file_name} 失败"), error));
    close_sftp(&mut handle, session).await;
    close_file?;
    Ok(SftpTransferResult {
        remote_path,
        file_name,
        size_bytes,
    })
}

#[tauri::command]
pub async fn sftp_upload_abort(upload_id: String) -> Result<(), String> {
    if let Some(job) = upload_jobs().lock().await.remove(&upload_id) {
        abort_pending_upload(job).await;
    }
    Ok(())
}

async fn download_remote_file(
    session: &SftpSession,
    remote_path: &str,
    local_path: &Path,
) -> Result<u64, String> {
    let mut remote = session
        .open(remote_path.to_string())
        .await
        .map_err(|error| sftp_error(&format!("无法打开远程文件 {remote_path}"), error))?;
    let size_bytes = session
        .metadata(remote_path.to_string())
        .await
        .ok()
        .and_then(|metadata| metadata.size)
        .unwrap_or(0);
    if let Some(parent) = local_path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| format!("无法创建本地目录 {}：{error}", parent.display()))?;
    }
    let mut local = tokio::fs::File::create(local_path)
        .await
        .map_err(|error| format!("无法创建本地文件 {}：{error}", local_path.display()))?;
    if let Err(error) = tokio::io::copy(&mut remote, &mut local).await {
        drop(local);
        let _ = tokio::fs::remove_file(local_path).await;
        return Err(sftp_error(&format!("下载 {remote_path} 失败"), error));
    }
    local
        .flush()
        .await
        .map_err(|error| format!("写入本地文件失败：{error}"))?;
    let _ = remote.close().await;
    Ok(size_bytes)
}

async fn download_remote_dir(
    session: &SftpSession,
    remote_root: &str,
    local_root: &Path,
) -> Result<(u64, u64), String> {
    tokio::fs::create_dir_all(local_root)
        .await
        .map_err(|error| format!("无法创建本地文件夹 {}：{error}", local_root.display()))?;

    let mut stack = vec![(remote_root.to_string(), local_root.to_path_buf())];
    let mut file_count = 0_u64;
    let mut size_bytes = 0_u64;

    while let Some((remote_dir, local_dir)) = stack.pop() {
        let entries = session
            .read_dir(remote_dir.clone())
            .await
            .map_err(|error| sftp_error(&format!("无法读取远程目录 {remote_dir}"), error))?;
        for entry in entries {
            let name = entry.file_name().to_string();
            if !valid_entry_name(&name) {
                return Err(format!("远程名称包含不支持的字符：{name}"));
            }
            let remote_child = join_remote(&remote_dir, &name);
            let local_child = local_dir.join(&name);
            let file_type = entry.file_type();
            let is_dir = if file_type.is_symlink() {
                session
                    .metadata(remote_child.clone())
                    .await
                    .map(|metadata| metadata.is_dir() || metadata.file_type().is_dir())
                    .unwrap_or(false)
            } else {
                file_type.is_dir()
            };

            if is_dir {
                if file_type.is_symlink() {
                    // Avoid following directory links into cycles.
                    continue;
                }
                tokio::fs::create_dir_all(&local_child)
                    .await
                    .map_err(|error| format!("无法创建本地文件夹 {}：{error}", local_child.display()))?;
                stack.push((remote_child, local_child));
                continue;
            }

            size_bytes += download_remote_file(session, &remote_child, &local_child).await?;
            file_count += 1;
        }
    }

    Ok((file_count, size_bytes))
}

#[tauri::command]
pub async fn sftp_download_file(
    app: AppHandle,
    connection_id: String,
    remote_path: String,
    local_path: String,
) -> Result<SftpTransferResult, String> {
    if local_path.trim().is_empty() {
        return Err("请选择下载保存位置".into());
    }
    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result: Result<SftpTransferResult, String> = async {
        let metadata = session
            .metadata(remote_path.clone())
            .await
            .map_err(|error| sftp_error(&format!("无法读取远程路径 {remote_path}"), error))?;
        if metadata.is_dir() || metadata.file_type().is_dir() {
            return Err("这是文件夹，请使用文件夹下载".into());
        }
        let size_bytes = download_remote_file(&session, &remote_path, Path::new(&local_path)).await?;
        let file_name = remote_file_name(&remote_path);
        Ok(SftpTransferResult {
            remote_path,
            file_name,
            size_bytes,
        })
    }
    .await;
    close_sftp(&mut handle, session).await;
    result
}

#[tauri::command]
pub async fn sftp_download_dir(
    app: AppHandle,
    connection_id: String,
    remote_path: String,
    local_parent: String,
) -> Result<SftpTransferResult, String> {
    if local_parent.trim().is_empty() {
        return Err("请选择下载保存位置".into());
    }
    let remote_path = remote_path.trim().trim_end_matches('/').to_string();
    if remote_path.is_empty() || remote_path == "." || remote_path == ".." {
        return Err("请选择要下载的远程文件夹".into());
    }
    let folder_name = remote_file_name(&remote_path);
    if !valid_entry_name(&folder_name) {
        return Err(format!("文件夹名包含不支持的字符：{folder_name}"));
    }
    let local_parent_path = PathBuf::from(local_parent.trim());
    let parent_metadata = tokio::fs::metadata(&local_parent_path)
        .await
        .map_err(|error| format!("无法读取本地目录 {}：{error}", local_parent_path.display()))?;
    if !parent_metadata.is_dir() {
        return Err("请选择一个本地文件夹作为保存位置".into());
    }
    let local_root = local_parent_path.join(&folder_name);

    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result: Result<SftpTransferResult, String> = async {
        let metadata = session
            .metadata(remote_path.clone())
            .await
            .map_err(|error| sftp_error(&format!("无法读取远程路径 {remote_path}"), error))?;
        if !(metadata.is_dir() || metadata.file_type().is_dir()) {
            return Err("这不是文件夹，请使用文件下载".into());
        }
        let (_file_count, size_bytes) = download_remote_dir(&session, &remote_path, &local_root).await?;
        Ok(SftpTransferResult {
            remote_path,
            file_name: folder_name,
            size_bytes,
        })
    }
    .await;
    close_sftp(&mut handle, session).await;
    result
}

#[tauri::command]
pub async fn sftp_read_file(
    app: AppHandle,
    connection_id: String,
    remote_path: String,
) -> Result<SftpReadFileResult, String> {
    let remote_path = validate_remote_file_path(&remote_path)?;
    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result: Result<SftpReadFileResult, String> = async {
        let metadata = session
            .metadata(remote_path.clone())
            .await
            .map_err(|error| sftp_error(&format!("无法读取远程文件 {remote_path}"), error))?;
        if metadata.is_dir() || metadata.file_type().is_dir() {
            return Err("不能打开文件夹进行编辑".into());
        }
        let data = session
            .read(remote_path.clone())
            .await
            .map_err(|error| sftp_error(&format!("读取远程文件 {remote_path} 失败"), error))?;
        Ok(SftpReadFileResult {
            file_name: remote_file_name(&remote_path),
            size_bytes: data.len() as u64,
            data_base64: STANDARD.encode(&data),
            remote_path,
        })
    }
    .await;
    close_sftp(&mut handle, session).await;
    result
}

#[tauri::command]
pub async fn sftp_read_file_range(
    app: AppHandle,
    connection_id: String,
    remote_path: String,
    offset: u64,
    length: u64,
) -> Result<SftpReadFileRangeResult, String> {
    let remote_path = validate_remote_file_path(&remote_path)?;
    if length == 0 || length > SFTP_EDIT_CHUNK_MAX {
        return Err("分段读取长度无效".into());
    }
    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result: Result<SftpReadFileRangeResult, String> = async {
        let metadata = session
            .metadata(remote_path.clone())
            .await
            .map_err(|error| sftp_error(&format!("无法读取远程文件 {remote_path}"), error))?;
        if metadata.is_dir() || metadata.file_type().is_dir() {
            return Err("不能打开文件夹进行编辑".into());
        }
        let size_bytes = metadata.size.unwrap_or(0);
        if offset >= size_bytes {
            return Ok(SftpReadFileRangeResult {
                file_name: remote_file_name(&remote_path),
                size_bytes,
                offset,
                data_base64: String::new(),
                eof: true,
                remote_path,
            });
        }
        let mut remote = session
            .open(remote_path.clone())
            .await
            .map_err(|error| sftp_error(&format!("无法打开远程文件 {remote_path}"), error))?;
        remote
            .seek(std::io::SeekFrom::Start(offset))
            .await
            .map_err(|error| sftp_error(&format!("无法定位远程文件 {remote_path}"), error))?;
        let want = length.min(size_bytes.saturating_sub(offset)) as usize;
        let mut data = vec![0_u8; want];
        let mut read = 0;
        while read < want {
            let n = remote
                .read(&mut data[read..])
                .await
                .map_err(|error| sftp_error(&format!("读取远程文件 {remote_path} 失败"), error))?;
            if n == 0 {
                break;
            }
            read += n;
        }
        data.truncate(read);
        let _ = remote.close().await;
        let next = offset + read as u64;
        Ok(SftpReadFileRangeResult {
            file_name: remote_file_name(&remote_path),
            size_bytes,
            offset,
            data_base64: STANDARD.encode(&data),
            eof: next >= size_bytes,
            remote_path,
        })
    }
    .await;
    close_sftp(&mut handle, session).await;
    result
}

#[tauri::command]
pub async fn sftp_write_file(
    app: AppHandle,
    connection_id: String,
    remote_path: String,
    data_base64: String,
) -> Result<SftpTransferResult, String> {
    let remote_path = validate_remote_file_path(&remote_path)?;
    let data = STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|_| "保存数据编码无效".to_string())?;
    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result: Result<SftpTransferResult, String> = async {
        let metadata = session
            .metadata(remote_path.clone())
            .await
            .map_err(|error| sftp_error(&format!("无法读取远程文件 {remote_path}"), error))?;
        if metadata.is_dir() || metadata.file_type().is_dir() {
            return Err("不能把内容写入文件夹".into());
        }
        session
            .write(remote_path.clone(), &data)
            .await
            .map_err(|error| sftp_error(&format!("保存远程文件 {remote_path} 失败"), error))?;
        Ok(SftpTransferResult {
            file_name: remote_file_name(&remote_path),
            size_bytes: data.len() as u64,
            remote_path,
        })
    }
    .await;
    close_sftp(&mut handle, session).await;
    result
}

#[tauri::command]
pub async fn sftp_create_dir(
    app: AppHandle,
    connection_id: String,
    remote_parent: String,
    name: String,
) -> Result<String, String> {
    if !valid_entry_name(&name) {
        return Err("文件夹名称包含不支持的字符".into());
    }
    let target = join_remote(&remote_parent, &name);
    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result = session
        .create_dir(target.clone())
        .await
        .map(|_| target)
        .map_err(|error| sftp_error("新建远程文件夹失败", error));
    close_sftp(&mut handle, session).await;
    result
}

#[tauri::command]
pub async fn sftp_create_file(
    app: AppHandle,
    connection_id: String,
    remote_parent: String,
    name: String,
) -> Result<String, String> {
    if !valid_entry_name(&name) {
        return Err("文件名包含不支持的字符".into());
    }
    let target = join_remote(&remote_parent, &name);
    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result: Result<String, String> = async {
        if session
            .try_exists(target.clone())
            .await
            .map_err(|error| sftp_error("无法检查目标路径", error))?
        {
            return Err(format!("同名文件或文件夹已存在：{name}"));
        }
        let file = session
            .create(target.clone())
            .await
            .map_err(|error| sftp_error(&format!("无法创建远程文件 {target}"), error))?;
        file.close()
            .await
            .map_err(|error| sftp_error(&format!("无法完成远程文件创建 {target}"), error))?;
        Ok(target)
    }
    .await;
    close_sftp(&mut handle, session).await;
    result
}

#[tauri::command]
pub async fn sftp_rename(
    app: AppHandle,
    connection_id: String,
    remote_path: String,
    new_name: String,
) -> Result<String, String> {
    if !valid_entry_name(&new_name) {
        return Err("新名称包含不支持的字符".into());
    }
    let old_path = remote_path.trim_end_matches('/').to_string();
    let parent = parent_remote(&old_path).ok_or_else(|| "不能重命名根目录".to_string())?;
    let new_path = join_remote(&parent, &new_name);
    if new_path == old_path {
        return Ok(new_path);
    }
    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result: Result<String, String> = async {
        if session
            .try_exists(new_path.clone())
            .await
            .map_err(|error| sftp_error("无法检查目标路径", error))?
        {
            return Err(format!("目标名称已存在：{new_name}"));
        }
        session
            .rename(old_path, new_path.clone())
            .await
            .map_err(|error| sftp_error("重命名失败", error))?;
        Ok(new_path)
    }
    .await;
    close_sftp(&mut handle, session).await;
    result
}

#[tauri::command]
pub async fn sftp_delete(
    app: AppHandle,
    connection_id: String,
    remote_path: String,
) -> Result<(), String> {
    let path = remote_path.trim_end_matches('/').to_string();
    if path.is_empty() || path == "." || path == ".." {
        return Err("不能删除根目录".into());
    }
    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result: Result<(), String> = async {
        let metadata = session
            .symlink_metadata(path.clone())
            .await
            .map_err(|error| sftp_error(&format!("无法读取远程路径 {path}"), error))?;
        if !metadata.is_dir() {
            session
                .remove_file(path.clone())
                .await
                .map_err(|error| sftp_error(&format!("删除文件失败 {path}"), error))?;
            return Ok(());
        }

        // Iterative post-order delete so nested folders are emptied bottom-up.
        let mut stack: Vec<(String, bool)> = vec![(path.clone(), false)];
        while let Some((current, visited)) = stack.pop() {
            if visited {
                session
                    .remove_dir(current.clone())
                    .await
                    .map_err(|error| sftp_error(&format!("删除文件夹失败 {current}"), error))?;
                continue;
            }
            let entries = session
                .read_dir(current.clone())
                .await
                .map_err(|error| sftp_error(&format!("无法读取待删除的文件夹 {current}"), error))?;
            stack.push((current.clone(), true));
            for entry in entries {
                let name = entry.file_name();
                let child = join_remote(&current, &name);
                if entry.file_type().is_dir() {
                    stack.push((child, false));
                } else {
                    session
                        .remove_file(child.clone())
                        .await
                        .map_err(|error| sftp_error(&format!("删除文件失败 {child}"), error))?;
                }
            }
        }
        Ok(())
    }
    .await;
    close_sftp(&mut handle, session).await;
    result
}

#[tauri::command]
pub async fn sftp_chmod(
    app: AppHandle,
    connection_id: String,
    remote_path: String,
    mode: u32,
) -> Result<u32, String> {
    if mode > 0o777 {
        return Err("权限值必须在 000 - 777 之间".into());
    }
    let (mut handle, session) = open_sftp(&app, &connection_id).await?;
    let result: Result<u32, String> = async {
        let existing = session
            .symlink_metadata(remote_path.clone())
            .await
            .map_err(|error| sftp_error(&format!("无法读取远程路径 {remote_path}"), error))?;
        let type_bits = existing.permissions.unwrap_or(0) & 0o170000;
        let attributes = FileAttributes {
            permissions: Some(type_bits | (mode & 0o777)),
            ..Default::default()
        };
        session
            .set_metadata(remote_path.clone(), attributes)
            .await
            .map_err(|error| sftp_error(&format!("修改权限失败 {remote_path}"), error))?;
        Ok(mode & 0o777)
    }
    .await;
    close_sftp(&mut handle, session).await;
    result
}
