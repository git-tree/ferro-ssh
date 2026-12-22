use std::{
    fmt, io,
    sync::Arc,
    time::{Duration, Instant},
};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use russh_sftp::client::SftpSession;
use russh::{
    client,
    keys::{load_secret_key, ssh_key::HashAlg, PrivateKeyWithHashAlg, PublicKeyOrCertificate},
    ChannelMsg, Disconnect,
};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::{
    io::AsyncWriteExt,
    sync::{mpsc, oneshot},
};

use crate::state::{
    expand_tilde, get_secret, now_millis, persist_known_hosts, AppState, AuthType, Connection,
    KnownHost, SessionCommand,
};

#[derive(Debug)]
pub(crate) struct ConnectError(pub(crate) String);

impl fmt::Display for ConnectError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for ConnectError {}

impl From<russh::Error> for ConnectError {
    fn from(value: russh::Error) -> Self {
        ConnectError(friendly_ssh_error(&value))
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct StatusEvent {
    session_id: String,
    status: String,
    message: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct HostKeyEvent {
    session_id: String,
    host: String,
    port: u16,
    fingerprint: String,
    algorithm: String,
    changed: bool,
    previous_fingerprint: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DataEvent {
    session_id: String,
    data: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExitEvent {
    session_id: String,
    code: Option<u32>,
    signal: Option<String>,
    message: String,
}

struct ClientHandler {
    app: AppHandle,
    session_id: String,
    host: String,
    port: u16,
}

impl client::Handler for ClientHandler {
    type Error = ConnectError;

    async fn check_server_key(
        &mut self,
        server_public_key: &PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        let key = server_public_key.public_key();
        let fingerprint = key.fingerprint(HashAlg::Sha256).to_string();
        let algorithm = key.algorithm().to_string();
        let encoded = key
            .to_openssh()
            .map_err(|e| ConnectError(format!("无法读取服务器主机密钥：{e}")))?;
        let identity = host_identity(&self.host, self.port);
        let state = self.app.state::<AppState>();

        let known = state.known_hosts.lock().unwrap().get(&identity).cloned();
        let mut previous_fingerprint = None;
        if let Some(known) = known {
            if known.public_key == encoded {
                return Ok(true);
            }
            previous_fingerprint = Some(known.fingerprint.clone());
        }

        let (tx, rx) = oneshot::channel();
        {
            let mut pending = state.pending_keys.lock().unwrap();
            if let Some(old) = pending.insert(self.session_id.clone(), tx) {
                let _ = old.send(false);
            }
        }

        let _ = self.app.emit(
            "ssh-host-key",
            HostKeyEvent {
                session_id: self.session_id.clone(),
                host: self.host.clone(),
                port: self.port,
                fingerprint: fingerprint.clone(),
                algorithm: algorithm.clone(),
                changed: previous_fingerprint.is_some(),
                previous_fingerprint,
            },
        );

        let accepted = tokio::time::timeout(Duration::from_secs(170), rx)
            .await
            .ok()
            .and_then(|r| r.ok())
            .unwrap_or(false);
        state.pending_keys.lock().unwrap().remove(&self.session_id);

        if !accepted {
            return Err(ConnectError(
                "已取消连接：未信任服务器的主机密钥".to_string(),
            ));
        }

        let snapshot = {
            let mut hosts = state.known_hosts.lock().unwrap();
            hosts.insert(
                identity,
                KnownHost {
                    host: self.host.clone(),
                    port: self.port,
                    algorithm,
                    fingerprint,
                    public_key: encoded,
                    added_at: now_millis(),
                },
            );
            hosts.clone()
        };
        if let Err(e) = persist_known_hosts(&self.app, &snapshot) {
            eprintln!("[ferro-ssh] 保存主机指纹失败：{e}");
        }
        Ok(true)
    }
}

pub(crate) fn host_identity(host: &str, port: u16) -> String {
    let host = host
        .trim()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .to_ascii_lowercase();
    if port == 22 {
        host
    } else {
        format!("[{host}]:{port}")
    }
}

pub(crate) fn friendly_ssh_error(error: &russh::Error) -> String {
    let raw = error.to_string();
    if raw.contains("No common") {
        "SSH 算法协商失败：客户端与服务器没有共同支持的算法".to_string()
    } else if matches!(error, russh::Error::Disconnect) {
        "服务器断开了连接".to_string()
    } else if raw.contains("Connection reset") || raw.contains("Broken pipe") {
        "连接被服务器重置".to_string()
    } else {
        format!("SSH 协议错误：{raw}")
    }
}

pub(crate) fn friendly_io_error(error: &io::Error) -> String {
    match error.kind() {
        io::ErrorKind::ConnectionRefused => {
            "连接被拒绝，请检查主机地址、端口以及服务器防火墙".to_string()
        }
        io::ErrorKind::TimedOut => "连接超时，请检查网络和服务器防火墙".to_string(),
        io::ErrorKind::ConnectionReset | io::ErrorKind::ConnectionAborted => {
            "连接被服务器重置".to_string()
        }
        io::ErrorKind::PermissionDenied => "网络连接被系统拒绝".to_string(),
        _ => error.to_string(),
    }
}

fn emit_status(app: &AppHandle, session_id: &str, status: &str, message: &str) {
    let _ = app.emit(
        "ssh-status",
        StatusEvent {
            session_id: session_id.to_string(),
            status: status.to_string(),
            message: message.to_string(),
        },
    );
}

fn emit_data(app: &AppHandle, session_id: &str, data: &[u8]) {
    let _ = app.emit(
        "ssh-data",
        DataEvent {
            session_id: session_id.to_string(),
            data: STANDARD.encode(data),
        },
    );
}

#[tauri::command]
pub async fn ssh_connect(
    app: AppHandle,
    session_id: String,
    connection_id: String,
    cols: u32,
    rows: u32,
) -> Result<(), String> {
    let state = app.state::<AppState>();
    let connection = {
        let list = state.connections.lock().unwrap();
        list.iter().find(|c| c.id == connection_id).cloned()
    }
    .ok_or_else(|| "找不到该连接配置，可能已被删除".to_string())?;

    if state.sessions.lock().unwrap().contains_key(&session_id) {
        return Err("该会话已经存在".to_string());
    }

    emit_status(
        &app,
        &session_id,
        "connecting",
        &format!("正在连接 {}:{}…", connection.host, connection.port),
    );

    let result = connect_and_spawn(app.clone(), session_id.clone(), connection, cols, rows).await;
    if result.is_err() {
        state.pending_keys.lock().unwrap().remove(&session_id);
    }
    result
}

async fn connect_and_spawn(
    app: AppHandle,
    session_id: String,
    connection: Connection,
    cols: u32,
    rows: u32,
) -> Result<(), String> {
    let cols = if cols == 0 { 80 } else { cols.clamp(20, 500) };
    let rows = if rows == 0 { 24 } else { rows.clamp(5, 300) };

    let mut addresses = tokio::net::lookup_host((connection.host.as_str(), connection.port))
        .await
        .map_err(|e| format!("无法解析服务器地址“{}”：{e}", connection.host))?;
    let address = addresses
        .next()
        .ok_or_else(|| format!("服务器地址“{}”没有可用的 IP 地址", connection.host))?;

    let socket = tokio::time::timeout(
        Duration::from_secs(15),
        tokio::net::TcpStream::connect(address),
    )
    .await
    .map_err(|_| {
        format!(
            "连接 {}:{} 超时（15 秒），请检查地址、端口和网络",
            connection.host, connection.port
        )
    })?
    .map_err(|e| {
        format!(
            "无法连接到 {}:{}：{}",
            connection.host,
            connection.port,
            friendly_io_error(&e)
        )
    })?;
    let _ = socket.set_nodelay(true);

    let config = Arc::new(client::Config {
        inactivity_timeout: None,
        ..Default::default()
    });
    let handler = ClientHandler {
        app: app.clone(),
        session_id: session_id.clone(),
        host: connection.host.clone(),
        port: connection.port,
    };

    let mut handle = tokio::time::timeout(
        Duration::from_secs(180),
        client::connect_stream(config, socket, handler),
    )
    .await
    .map_err(|_| "SSH 握手超时，请检查服务器的 SSH 服务是否正常".to_string())?
    .map_err(|e| e.to_string())?;

    emit_status(&app, &session_id, "connecting", "正在进行身份认证…");
    authenticate(&mut handle, &connection).await?;

    // When the remote shell is bash / zsh, install a tiny prompt hook that
    // emits OSC 7 on every prompt. This gives the file panel the shell's real
    // cwd (pushd/popd, symlinks, functions, scripts...) instead of guessing
    // from locally typed `cd` commands. Failure is silent: the command-input
    // fallback still works on servers without SFTP or with other shells.
    let realtime_cwd_command = prepare_shell_integration(&mut handle).await;

    emit_status(&app, &session_id, "connecting", "正在打开远程终端…");
    let channel = handle
        .channel_open_session()
        .await
        .map_err(|e| format!("无法打开 SSH 会话通道：{}", friendly_ssh_error(&e)))?;
    channel
        .request_pty(
            false,
            "xterm-256color",
            cols,
            rows,
            0,
            0,
            &[],
        )
        .await
        .map_err(|e| format!("无法申请远程伪终端：{}", friendly_ssh_error(&e)))?;
    channel
        .request_shell(true)
        .await
        .map_err(|e| format!("无法启动远程 Shell：{}", friendly_ssh_error(&e)))?;
    if let Some(command) = realtime_cwd_command {
        // The sourced file installs the prompt hook and then clears this
        // short echoed line, so the terminal looks clean.
        let _ = channel.data_bytes(command.into_bytes()).await;
    }

    let (tx, rx) = mpsc::unbounded_channel::<SessionCommand>();
    {
        let state = app.state::<AppState>();
        state.sessions.lock().unwrap().insert(session_id.clone(), tx);
    }

    emit_status(
        &app,
        &session_id,
        "connected",
        &format!(
            "已连接 {}@{}:{}",
            connection.username, connection.host, connection.port
        ),
    );

    let app_for_task = app.clone();
    let session_for_task = session_id.clone();
    tokio::spawn(async move {
        run_session(app_for_task, session_for_task, handle, channel, rx).await;
    });

    Ok(())
}

const SHELL_RC_SCRIPT: &str = r#"# Ferro SSH realtime directory integration (bash / zsh)
__ferro_osc7() { printf '\033]7;file://localhost%s\a' "$PWD"; }
if [ -n "${BASH_VERSION-}" ]; then
  case "$(declare -p PROMPT_COMMAND 2>/dev/null)" in
    "declare -a"*) PROMPT_COMMAND=(__ferro_osc7 "${PROMPT_COMMAND[@]}") ;;
    *) PROMPT_COMMAND="__ferro_osc7${PROMPT_COMMAND:+;$PROMPT_COMMAND}" ;;
  esac
elif [ -n "${ZSH_VERSION-}" ]; then
  precmd_functions+=(__ferro_osc7)
fi
__ferro_osc7
printf '\033[1A\r\033[2K'
"#;

const FISH_RC_SCRIPT: &str = r#"# Ferro SSH realtime directory integration (fish)
function __ferro_osc7 --on-variable PWD
    printf '\033]7;file://localhost%s\a' "$PWD"
end
__ferro_osc7
printf '\033[1A\r\033[2K'
"#;

const POSIX_RC_SCRIPT: &str = r#"# Ferro SSH realtime directory integration (POSIX sh / dash / ksh)
__ferro_osc7() { printf '\033]7;file://localhost%s\a' "$PWD"; }
case "${PS1-}" in
  *'$(__ferro_osc7)'*) ;;
  *) PS1="${PS1}\$(__ferro_osc7)" ;;
esac
__ferro_osc7
printf '\033[1A\r\033[2K'
"#;

async fn detect_remote_shell(handle: &mut client::Handle<ClientHandler>) -> Option<String> {
    let mut channel = handle.channel_open_session().await.ok()?;
    channel
        .exec(true, b"printf '%s' \"$SHELL\"".to_vec())
        .await
        .ok()?;
    let mut output = Vec::new();
    let mut exit_code: Option<u32> = None;
    loop {
        match tokio::time::timeout(Duration::from_secs(2), channel.wait()).await {
            Ok(Some(ChannelMsg::Data { data })) => output.extend_from_slice(&data),
            Ok(Some(ChannelMsg::ExtendedData { data, .. })) => output.extend_from_slice(&data),
            Ok(Some(ChannelMsg::ExitStatus { exit_status })) => exit_code = Some(exit_status),
            Ok(Some(ChannelMsg::Close)) | Ok(None) => break,
            Ok(Some(ChannelMsg::Failure)) => {
                let _ = channel.close().await;
                return None;
            }
            Ok(Some(_)) => {}
            Err(_) => {
                let _ = channel.close().await;
                return None;
            }
        }
    }
    let _ = channel.close().await;
    if exit_code.unwrap_or(0) != 0 {
        return None;
    }
    let shell = String::from_utf8_lossy(&output).trim().to_string();
    if shell.is_empty() {
        None
    } else {
        Some(shell)
    }
}

async fn upload_shell_rc(
    handle: &mut client::Handle<ClientHandler>,
    rc_file: &str,
    rc_script: &str,
) -> bool {
    let channel = match handle.channel_open_session().await {
        Ok(channel) => channel,
        Err(_) => return false,
    };
    if channel.request_subsystem(true, "sftp").await.is_err() {
        let _ = channel.close().await;
        return false;
    }
    let session = match tokio::time::timeout(
        Duration::from_secs(5),
        SftpSession::new(channel.into_stream()),
    )
    .await
    {
        Ok(Ok(session)) => session,
        _ => return false,
    };
    session.set_timeout(10);
    let home = session
        .canonicalize(".")
        .await
        .unwrap_or_else(|_| "/".to_string());
    let path = format!("{}/{rc_file}", home.trim_end_matches('/'));
    let mut file = match session.create(path).await {
        Ok(file) => file,
        Err(_) => {
            let _ = session.close().await;
            return false;
        }
    };
    if file.write_all(rc_script.as_bytes()).await.is_err() {
        let _ = file.close().await;
        let _ = session.close().await;
        return false;
    }
    let _ = file.close().await;
    let _ = session.close().await;
    true
}

fn integration_shell(shell: &str) -> Option<(&'static str, &'static str, &'static str)> {
    let first = shell.split_whitespace().next().unwrap_or("");
    let name = first.rsplit('/').next().unwrap_or("").to_ascii_lowercase();
    match name.as_str() {
        "bash" | "zsh" => Some((".ferro_ssh_rc", SHELL_RC_SCRIPT, ". ~/.ferro_ssh_rc\r")),
        "fish" => Some((".ferro_ssh_rc.fish", FISH_RC_SCRIPT, "source ~/.ferro_ssh_rc.fish\r")),
        "sh" | "dash" | "ash" | "ksh" | "ksh93" | "mksh" | "yash" => Some((
            ".ferro_ssh_rc.sh",
            POSIX_RC_SCRIPT,
            ". ~/.ferro_ssh_rc.sh\r",
        )),
        _ => None,
    }
}

async fn prepare_shell_integration(handle: &mut client::Handle<ClientHandler>) -> Option<String> {
    let Some(shell) = detect_remote_shell(handle).await else {
        return None;
    };
    let (rc_file, rc_script, source_command) = integration_shell(&shell)?;
    if upload_shell_rc(handle, rc_file, rc_script).await {
        Some(source_command.to_string())
    } else {
        None
    }
}

pub(crate) async fn authenticate<H: client::Handler>(
    handle: &mut client::Handle<H>,
    connection: &Connection,
) -> Result<(), String> {
    match connection.auth_type {
        AuthType::Password => {
            let password = get_secret(&connection.id, "password")?.ok_or_else(|| {
                "未找到已保存的密码，请编辑该连接并重新填写密码".to_string()
            })?;
            let result = handle
                .authenticate_password(connection.username.clone(), password)
                .await
                .map_err(|e| format!("身份认证失败：{}", friendly_ssh_error(&e)))?;
            if !result.success() {
                return Err("认证失败：用户名或密码不正确，或服务器未开放密码登录".to_string());
            }
        }
        AuthType::Key => {
            let key_path_text = connection.key_path.as_deref().unwrap_or("").trim();
            if key_path_text.is_empty() {
                return Err("该连接没有配置私钥文件路径".to_string());
            }
            let path = expand_tilde(key_path_text);
            if !path.is_file() {
                return Err(format!(
                    "找不到私钥文件 {}，请检查路径；可以通过“浏览”选择文件，或使用 ~ 表示用户目录",
                    path.display()
                ));
            }
            let passphrase = get_secret(&connection.id, "passphrase")?;
            let private_key = load_secret_key(&path, passphrase.as_deref()).map_err(|e| {
                let mut message = format!("无法加载私钥 {}：{e}", path.display());
                if passphrase.is_some() {
                    message.push_str("（请检查私钥口令是否正确）");
                } else {
                    message.push_str("（若私钥设置有口令，请在连接中填写）");
                }
                message
            })?;
            let rsa_hash = handle
                .best_supported_rsa_hash()
                .await
                .map_err(|e| format!("SSH 算法协商失败：{}", friendly_ssh_error(&e)))?
                .flatten();
            let result = handle
                .authenticate_publickey(
                    connection.username.clone(),
                    PrivateKeyWithHashAlg::new(Arc::new(private_key), rsa_hash),
                )
                .await
                .map_err(|e| format!("公钥认证失败：{}", friendly_ssh_error(&e)))?;
            if !result.success() {
                return Err(
                    "认证失败：服务器拒绝了该私钥，请确认对应的公钥已加入服务器的 authorized_keys"
                        .to_string(),
                );
            }
        }
    }
    Ok(())
}

async fn run_session(
    app: AppHandle,
    session_id: String,
    handle: client::Handle<ClientHandler>,
    mut channel: russh::Channel<client::Msg>,
    mut rx: mpsc::UnboundedReceiver<SessionCommand>,
) {
    let started = Instant::now();
    let mut exit_code: Option<u32> = None;
    let mut exit_signal: Option<String> = None;
    let mut message = "连接已关闭".to_string();

    loop {
        tokio::select! {
            command = rx.recv() => {
                match command {
                    Some(SessionCommand::Input(bytes)) => {
                        if let Err(e) = channel.data_bytes(bytes).await {
                            message = format!("发送终端输入失败：{}", friendly_ssh_error(&e));
                            break;
                        }
                    }
                    Some(SessionCommand::Resize { cols, rows }) => {
                        if let Err(e) = channel.window_change(cols as u32, rows as u32, 0, 0).await {
                            eprintln!("[ferro-ssh] 调整终端尺寸失败：{e}");
                        }
                    }
                    Some(SessionCommand::Disconnect) | None => {
                        let _ = channel.eof().await;
                        let _ = channel.close().await;
                        message = "已断开连接".to_string();
                        break;
                    }
                }
            }
            event = channel.wait() => {
                match event {
                    Some(ChannelMsg::Data { data }) => emit_data(&app, &session_id, &data),
                    Some(ChannelMsg::ExtendedData { data, ext }) => {
                        if ext == 1 {
                            emit_data(&app, &session_id, &data);
                        }
                    }
                    Some(ChannelMsg::ExitStatus { exit_status }) => exit_code = Some(exit_status),
                    Some(ChannelMsg::ExitSignal { signal_name, error_message, .. }) => {
                        exit_signal = Some(format!("{signal_name:?}"));
                        if !error_message.is_empty() {
                            message = error_message;
                        }
                    }
                    Some(ChannelMsg::Failure) => {
                        message = "服务器拒绝了 Shell 会话请求，请检查该账号的登录 Shell 配置".to_string();
                        break;
                    }
                    Some(ChannelMsg::Close) => break,
                    Some(ChannelMsg::Eof) => {}
                    Some(_) => {}
                    None => break,
                }
            }
        }
    }

    {
        let state = app.state::<AppState>();
        state.sessions.lock().unwrap().remove(&session_id);
    }
    let _ = handle
        .disconnect(Disconnect::ByApplication, "", "en")
        .await;

    let elapsed = started.elapsed();
    let final_message = if exit_code == Some(0) || exit_signal.is_some() {
        format!("远程终端会话已结束（耗时 {} 秒）", elapsed.as_secs())
    } else if exit_code.is_some() {
        format!("远程终端会话已退出（耗时 {} 秒）", elapsed.as_secs())
    } else {
        message
    };

    let _ = app.emit(
        "ssh-exit",
        ExitEvent {
            session_id,
            code: exit_code,
            signal: exit_signal,
            message: final_message,
        },
    );
}

#[tauri::command]
pub fn ssh_write(app: AppHandle, session_id: String, data: String) -> Result<(), String> {
    let state = app.state::<AppState>();
    let sender = {
        state
            .sessions
            .lock()
            .unwrap()
            .get(&session_id)
            .cloned()
    }
    .ok_or_else(|| "会话尚未连接或已经关闭".to_string())?;
    sender
        .send(SessionCommand::Input(data.into_bytes()))
        .map_err(|_| "会话已经关闭".to_string())
}

#[tauri::command]
pub fn ssh_resize(
    app: AppHandle,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    if cols == 0 || rows == 0 {
        return Ok(());
    }
    let state = app.state::<AppState>();
    let sender = {
        state
            .sessions
            .lock()
            .unwrap()
            .get(&session_id)
            .cloned()
    }
    .ok_or_else(|| "会话尚未连接或已经关闭".to_string())?;
    sender
        .send(SessionCommand::Resize { cols, rows })
        .map_err(|_| "会话已经关闭".to_string())
}

#[tauri::command]
pub fn ssh_disconnect(app: AppHandle, session_id: String) {
    let state = app.state::<AppState>();
    if let Some(pending) = state.pending_keys.lock().unwrap().remove(&session_id) {
        let _ = pending.send(false);
    }
    let sender = { state.sessions.lock().unwrap().get(&session_id).cloned() };
    if let Some(sender) = sender {
        let _ = sender.send(SessionCommand::Disconnect);
    }
}

#[tauri::command]
pub fn ssh_host_key_response(
    app: AppHandle,
    session_id: String,
    accept: bool,
) -> Result<(), String> {
    let sender = app
        .state::<AppState>()
        .pending_keys
        .lock()
        .unwrap()
        .remove(&session_id);
    match sender {
        Some(sender) => sender
            .send(accept)
            .map_err(|_| "主机密钥确认请求已结束，请重新连接".to_string()),
        None => Err("主机密钥确认请求已过期，请重新连接".to_string()),
    }
}
