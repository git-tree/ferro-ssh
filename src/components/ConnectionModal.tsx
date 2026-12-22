import { useEffect, useState, type FormEvent } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  ChevronDown,
  CircleAlert,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Server,
  ShieldCheck,
  X,
} from "lucide-react";
import { errorMessage } from "../lib/api";
import type { AuthType, Connection, ConnectionDraft, ConnectionInput, Folder as FolderModel } from "../types";
import TtyFace from "./TtyFace";

interface ConnectionModalProps {
  mode: "create" | "edit";
  connection?: Connection;
  draft?: ConnectionDraft;
  folders: FolderModel[];
  onClose: () => void;
  onSubmit: (input: ConnectionInput, connectAfter: boolean) => Promise<void>;
}

interface InitialValues {
  name: string;
  host: string;
  port: string;
  username: string;
  authType: AuthType;
  keyPath: string;
  folderId: string;
}

function initialValues(mode: "create" | "edit", connection?: Connection, draft?: ConnectionDraft): InitialValues {
  if (mode === "edit" && connection) {
    return {
      name: connection.name,
      host: connection.host,
      port: String(connection.port),
      username: connection.username,
      authType: connection.authType,
      keyPath: connection.keyPath ?? "",
      folderId: connection.folderId ?? "",
    };
  }
  return {
    name: draft?.name ?? "",
    host: draft?.host ?? "",
    port: String(draft?.port ?? 22),
    username: draft?.username ?? "",
    authType: draft?.authType ?? (draft?.keyPath ? "key" : "password"),
    keyPath: draft?.keyPath ?? "",
    folderId: draft?.folderId ?? "",
  };
}

export default function ConnectionModal({
  mode,
  connection,
  draft,
  folders,
  onClose,
  onSubmit,
}: ConnectionModalProps) {
  const initial = initialValues(mode, connection, draft);
  const [name, setName] = useState(initial.name);
  const [host, setHost] = useState(initial.host);
  const [port, setPort] = useState(initial.port);
  const [username, setUsername] = useState(initial.username);
  const [authType, setAuthType] = useState<AuthType>(initial.authType);
  const [keyPath, setKeyPath] = useState(initial.keyPath);
  const [folderId, setFolderId] = useState(initial.folderId);
  const [password, setPassword] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [showSecrets, setShowSecrets] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"save" | "connect" | null>(null);
  const [browsing, setBrowsing] = useState(false);

  const hasSavedPassword = mode === "edit" && Boolean(connection?.hasPassword);
  const hasSavedPassphrase = mode === "edit" && Boolean(connection?.hasPassphrase);
  const busy = saving !== null || browsing;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose, saving]);

  const validate = (): string | null => {
    if (!host.trim()) return "请填写服务器地址";
    if (/\s/.test(host.trim())) return "服务器地址不能包含空格";
    if (!/^\d+$/.test(port.trim())) return "端口必须是数字";
    const portNumber = Number(port.trim());
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
      return "端口必须在 1 到 65535 之间";
    }
    if (!username.trim()) return "请填写用户名";
    if (/\s/.test(username.trim())) return "用户名不能包含空格";
    if (authType === "password") {
      if (!password && !hasSavedPassword) return "请输入 SSH 密码";
    } else if (!keyPath.trim()) {
      return "请选择或填写私钥文件路径";
    }
    return null;
  };

  const submit = async (connectAfter: boolean) => {
    if (busy) return;
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setSaving(connectAfter ? "connect" : "save");
    try {
      await onSubmit(
        {
          id: mode === "edit" ? connection?.id ?? null : null,
          name: name.trim(),
          host: host.trim(),
          port: Number(port.trim()),
          username: username.trim(),
          authType,
          keyPath: authType === "key" ? keyPath.trim() : null,
          folderId: folderId || null,
          password: authType === "password" && password ? password : null,
          passphrase: authType === "key" && passphrase ? passphrase : null,
        },
        connectAfter,
      );
    } catch (submitError) {
      setError(errorMessage(submitError));
      setSaving(null);
    }
  };

  const browseKey = async () => {
    if (busy) return;
    setBrowsing(true);
    setError(null);
    try {
      const selected = await openDialog({
        multiple: false,
        directory: false,
        title: "选择 SSH 私钥文件",
      });
      if (typeof selected === "string" && selected) {
        setKeyPath(selected);
        setAuthType("key");
      }
    } catch (dialogError) {
      setError(`无法打开文件选择器：${errorMessage(dialogError)}`);
    } finally {
      setBrowsing(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submit(true);
  };

  const title = mode === "edit" ? "编辑 SSH 连接" : "新建 SSH 连接";
  const subtitle =
    mode === "edit"
      ? "更新后的配置将用于之后建立的连接"
      : "填写服务器信息，保存后即可打开终端";
  const autoFocusPassword = host.trim() !== "" && authType === "password";

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="modal-card connection-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="connection-modal-title"
      >
        <div className="modal-header">
          <div className="modal-header-icon">
            {mode === "edit" ? <Server size={20} /> : <Server size={20} />}
          </div>
          <div className="modal-header-copy">
            <h2 id="connection-modal-title">{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            disabled={saving !== null}
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        </div>

        <form className="modal-form" onSubmit={handleSubmit} noValidate>
          <div className="modal-body">
            <div className="field">
              <label htmlFor="conn-name">
                连接名称 <span className="label-optional">可选</span>
              </label>
              <input
                id="conn-name"
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="例如：生产服务器、我的实验室"
                maxLength={60}
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
              />
              <span className="field-hint">留空时将使用用户名和主机地址作为名称</span>
            </div>

            <div className="field-row host-row">
              <div className="field">
                <label htmlFor="conn-host">主机地址</label>
                <input
                  id="conn-host"
                  type="text"
                  value={host}
                  onChange={(event) => setHost(event.target.value)}
                  placeholder="192.168.1.10 或 server.example.com"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  autoFocus={!autoFocusPassword}
                  disabled={busy}
                />
              </div>
              <div className="field port-field">
                <label htmlFor="conn-port">端口</label>
                <input
                  id="conn-port"
                  type="text"
                  inputMode="numeric"
                  value={port}
                  onChange={(event) => setPort(event.target.value.replace(/[^\d]/g, "").slice(0, 5))}
                  placeholder="22"
                  autoComplete="off"
                  disabled={busy}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="conn-username">用户名</label>
              <input
                id="conn-username"
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="root"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                disabled={busy}
              />
            </div>

            <div className="field">
              <label htmlFor="conn-folder">
                所属文件夹 <span className="label-optional">可选</span>
              </label>
              <div className="select-wrap">
                <Folder size={14} className="select-leading-icon" aria-hidden="true" />
                <select
                  id="conn-folder"
                  value={folderId}
                  onChange={(event) => setFolderId(event.target.value)}
                  disabled={busy}
                >
                  <option value="">未分组</option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="select-chevron" aria-hidden="true" />
              </div>
              <span className="field-hint">选择文件夹后，这个连接会归入左侧对应的文件夹</span>
            </div>

            <div className="field">
              <label>认证方式</label>
              <div className="auth-switch" role="group" aria-label="认证方式">
                <button
                  type="button"
                  className={authType === "password" ? "active" : ""}
                  aria-pressed={authType === "password"}
                  onClick={() => {
                    setAuthType("password");
                    setError(null);
                  }}
                  disabled={busy}
                >
                  <LockKeyhole size={15} />
                  <span>
                    <strong>密码认证</strong>
                    <small>使用用户名与密码登录</small>
                  </span>
                </button>
                <button
                  type="button"
                  className={authType === "key" ? "active" : ""}
                  aria-pressed={authType === "key"}
                  onClick={() => {
                    setAuthType("key");
                    setError(null);
                  }}
                  disabled={busy}
                >
                  <KeyRound size={15} />
                  <span>
                    <strong>私钥认证</strong>
                    <small>使用本地 SSH 私钥登录</small>
                  </span>
                </button>
              </div>
            </div>

            {authType === "password" ? (
              <div className="field">
                <label htmlFor="conn-password">SSH 密码</label>
                <div className="input-with-action">
                  <input
                    id="conn-password"
                    type={showSecrets ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={
                      hasSavedPassword ? "已安全保存，留空则保持不变" : "输入该账号的 SSH 密码"
                    }
                    autoComplete="new-password"
                    autoFocus={autoFocusPassword}
                    disabled={busy}
                  />
                  <button
                    type="button"
                    className="input-action"
                    onClick={() => setShowSecrets((value) => !value)}
                    aria-label={showSecrets ? "隐藏密码" : "显示密码"}
                    title={showSecrets ? "隐藏密码" : "显示密码"}
                    tabIndex={-1}
                  >
                    {showSecrets ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <span className="field-hint">
                  {hasSavedPassword
                    ? "已保存的密码不会显示；如需更换，请输入新密码。"
                    : "密码将保存到系统凭据管理器，不会明文写入配置文件。"}
                </span>
              </div>
            ) : (
              <>
                <div className="field">
                  <label htmlFor="conn-key-path">私钥文件</label>
                  <div className="input-with-button">
                    <input
                      id="conn-key-path"
                      type="text"
                      value={keyPath}
                      onChange={(event) => setKeyPath(event.target.value)}
                      placeholder="C:\Users\you\.ssh\id_ed25519 或 ~/.ssh/id_ed25519"
                      autoComplete="off"
                      spellCheck={false}
                      disabled={busy}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm browse-button"
                      onClick={() => void browseKey()}
                      disabled={busy}
                    >
                      {browsing ? <LoaderCircle size={14} className="spin" /> : <FolderOpen size={14} />}
                      浏览
                    </button>
                  </div>
                  <span className="field-hint">
                    支持 OpenSSH 格式的 ed25519、RSA、ECDSA 私钥，可使用 ~ 表示用户目录。
                  </span>
                </div>
                <div className="field">
                  <label htmlFor="conn-passphrase">
                    私钥口令 <span className="label-optional">可选</span>
                  </label>
                  <div className="input-with-action">
                    <input
                      id="conn-passphrase"
                      type={showSecrets ? "text" : "password"}
                      value={passphrase}
                      onChange={(event) => setPassphrase(event.target.value)}
                      placeholder={
                        hasSavedPassphrase ? "已安全保存，留空则保持不变" : "私钥未加密时留空即可"
                      }
                      autoComplete="new-password"
                      disabled={busy}
                    />
                    <button
                      type="button"
                      className="input-action"
                      onClick={() => setShowSecrets((value) => !value)}
                      aria-label={showSecrets ? "隐藏口令" : "显示口令"}
                      title={showSecrets ? "隐藏口令" : "显示口令"}
                      tabIndex={-1}
                    >
                      {showSecrets ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <span className="field-hint">私钥生成时设置了口令才需要填写，口令同样会安全保存。</span>
                </div>
              </>
            )}

            <div className="modal-note">
              <ShieldCheck size={16} />
              <span>
                密码与私钥口令保存在系统凭据管理器；服务器地址、端口、用户名等配置保存在本机应用数据目录。
              </span>
            </div>
          </div>

          <div className="modal-footer">
            {error && (
              <div className="form-error" role="alert">
            <TtyFace mood="error" size={19} alt="" />
                <span>{error}</span>
              </div>
            )}
            <div className="modal-footer-actions">
              <button type="button" className="btn btn-text" onClick={onClose} disabled={saving !== null}>
                取消
              </button>
              <div className="modal-footer-spacer" />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void submit(false)}
                disabled={busy}
              >
                {saving === "save" ? <LoaderCircle size={15} className="spin" /> : null}
                {saving === "save" ? "保存中…" : mode === "edit" ? "保存修改" : "仅保存"}
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {saving === "connect" ? (
                  <LoaderCircle size={15} className="spin" />
                ) : (
                  <KeyRound size={15} />
                )}
                {saving === "connect" ? "正在保存…" : "保存并连接"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
