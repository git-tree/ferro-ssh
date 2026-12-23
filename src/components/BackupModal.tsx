import { useEffect, useState, type FormEvent } from "react";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  ArchiveRestore,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  LockKeyhole,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import * as api from "../lib/api";
import type { BackupExportResult, BackupImportResult, Connection, Folder } from "../types";

interface BackupModalProps {
  connections: Connection[];
  folders: Folder[];
  onClose: () => void;
  onNotify: (message: string, tone?: "info" | "success" | "error") => void;
  onImported: () => Promise<void> | void;
}

type BackupTab = "export" | "import";
type BusyState = "pick" | "export" | "import" | null;

function timestampForFilename(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
}

function fileLabel(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

export default function BackupModal({
  connections,
  folders,
  onClose,
  onNotify,
  onImported,
}: BackupModalProps) {
  const [tab, setTab] = useState<BackupTab>("export");
  const [exportPassword, setExportPassword] = useState("");
  const [exportConfirm, setExportConfirm] = useState("");
  const [showExportPassword, setShowExportPassword] = useState(false);
  const [includeSecrets, setIncludeSecrets] = useState(true);
  const [importPath, setImportPath] = useState("");
  const [importPassword, setImportPassword] = useState("");
  const [showImportPassword, setShowImportPassword] = useState(false);
  const [busy, setBusy] = useState<BusyState>(null);
  const [error, setError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<BackupExportResult | null>(null);
  const [importResult, setImportResult] = useState<BackupImportResult | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && busy === null) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  const switchTab = (next: BackupTab) => {
    if (busy !== null) return;
    setTab(next);
    setError(null);
  };

  const handleExport = async (event: FormEvent) => {
    event.preventDefault();
    if (busy !== null) return;
    setError(null);
    setExportResult(null);
    if (exportPassword.length < 8) {
      setError("备份密码至少需要 8 个字符。");
      return;
    }
    if (exportPassword !== exportConfirm) {
      setError("两次输入的备份密码不一致。");
      return;
    }

    let target: string | null = null;
    try {
      setBusy("pick");
      target = await saveDialog({
        title: "导出加密备份",
        defaultPath: `ferro-ssh-backup-${timestampForFilename()}.ferrobackup`,
        filters: [{ name: "Ferro SSH 加密备份", extensions: ["ferrobackup"] }],
      });
    } catch (dialogError) {
      setBusy(null);
      setError(`无法打开保存对话框：${api.errorMessage(dialogError)}`);
      return;
    }
    if (!target) {
      setBusy(null);
      return;
    }
    if (!target.toLowerCase().endsWith(".ferrobackup")) {
      target = `${target}.ferrobackup`;
    }

    setBusy("export");
    try {
      const result = await api.exportBackup(target, exportPassword, includeSecrets);
      setExportResult(result);
      setExportPassword("");
      setExportConfirm("");
      onNotify(
        `已导出加密备份：${result.connectionCount} 个连接、${result.folderCount} 个文件夹${
          includeSecrets ? `、${result.secretCount} 项凭据` : "（不含已保存密码）"
        }`,
        "success",
      );
    } catch (exportError) {
      setError(api.errorMessage(exportError));
    } finally {
      setBusy(null);
    }
  };

  const pickImportFile = async () => {
    if (busy !== null) return;
    setError(null);
    setBusy("pick");
    try {
      const selected = await openDialog({
        title: "选择 Ferro SSH 备份文件",
        multiple: false,
        directory: false,
        filters: [{ name: "Ferro SSH 加密备份", extensions: ["ferrobackup", "json"] }],
      });
      if (typeof selected === "string") {
        setImportPath(selected);
        setImportResult(null);
      }
    } catch (dialogError) {
      setError(`无法打开文件选择器：${api.errorMessage(dialogError)}`);
    } finally {
      setBusy(null);
    }
  };

  const handleImport = async (event: FormEvent) => {
    event.preventDefault();
    if (busy !== null) return;
    setError(null);
    setImportResult(null);
    if (!importPath) {
      setError("请先选择要导入的备份文件。");
      return;
    }
    if (!importPassword) {
      setError("请输入导出备份时设置的密码。");
      return;
    }
    setBusy("import");
    try {
      const result = await api.importBackup(importPath, importPassword);
      setImportResult(result);
      setImportPassword("");
      await onImported();
      const changed =
        result.importedConnections +
        result.importedFolders +
        result.importedKnownHosts +
        result.restoredFolderAssignments;
      onNotify(
        changed > 0
          ? `备份已导入：新增 ${result.importedConnections} 个连接、${result.importedFolders} 个文件夹` +
              (result.restoredFolderAssignments > 0
                ? `，恢复 ${result.restoredFolderAssignments} 个连接的文件夹位置`
                : "")
          : "备份已解密，但没有新增数据（相同 ID 的连接 / 文件夹已存在）",
        changed > 0 ? "success" : "info",
      );
    } catch (importError) {
      setError(api.errorMessage(importError));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="modal-backdrop backup-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && busy === null) onClose();
      }}
    >
      <div
        className="modal-card backup-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-modal-title"
      >
        <div className="modal-header">
          <div className="modal-header-icon backup-header-icon">
            <ArchiveRestore size={20} />
          </div>
          <div className="modal-header-copy">
            <h2 id="backup-modal-title">备份与恢复</h2>
            <p>加密导出连接配置、文件夹、主机指纹和可选凭据；导入时合并到当前数据</p>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            disabled={busy !== null}
            aria-label="关闭备份与恢复"
          >
            <X size={18} />
          </button>
        </div>

        <div className="backup-tabs" role="tablist" aria-label="备份与恢复">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "export"}
            className={tab === "export" ? "is-active" : ""}
            onClick={() => switchTab("export")}
            disabled={busy !== null}
          >
            <Download size={15} />
            导出加密备份
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "import"}
            className={tab === "import" ? "is-active" : ""}
            onClick={() => switchTab("import")}
            disabled={busy !== null}
          >
            <Upload size={15} />
            导入并恢复
          </button>
        </div>

        <div className="modal-body backup-modal-body">
          {tab === "export" ? (
            <form className="backup-form" onSubmit={handleExport} noValidate>
              <div className="backup-summary">
                <span className="backup-summary-icon">
                  <FileArchive size={18} />
                </span>
                <div>
                  <strong>将导出 {connections.length} 个连接、{folders.length} 个文件夹</strong>
                  <span>同时包含已验证的主机指纹；备份文件本身全部加密，无法直接查看内容。</span>
                </div>
              </div>

              <div className="backup-password-grid">
                <div className="field">
                  <label htmlFor="backup-export-password">设置备份密码</label>
                  <div className="backup-password-wrap">
                    <input
                      id="backup-export-password"
                      type={showExportPassword ? "text" : "password"}
                      value={exportPassword}
                      onChange={(event) => setExportPassword(event.target.value)}
                      placeholder="至少 8 个字符"
                      autoComplete="new-password"
                      maxLength={256}
                      disabled={busy !== null}
                    />
                    <button
                      type="button"
                      className="backup-eye-btn"
                      onClick={() => setShowExportPassword((value) => !value)}
                      title={showExportPassword ? "隐藏备份密码" : "显示备份密码"}
                      aria-label={showExportPassword ? "隐藏备份密码" : "显示备份密码"}
                    >
                      {showExportPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  <span className="field-hint">忘记备份密码后无法恢复文件内容，请妥善保管。</span>
                </div>
                <div className="field">
                  <label htmlFor="backup-export-confirm">确认备份密码</label>
                  <div className="backup-password-wrap">
                    <input
                      id="backup-export-confirm"
                      type={showExportPassword ? "text" : "password"}
                      value={exportConfirm}
                      onChange={(event) => setExportConfirm(event.target.value)}
                      placeholder="再次输入备份密码"
                      autoComplete="new-password"
                      maxLength={256}
                      disabled={busy !== null}
                    />
                  </div>
                  <span className="field-hint">
                    {exportConfirm.length > 0
                      ? exportConfirm === exportPassword
                        ? "两次输入一致"
                        : "两次输入的密码不一致"
                      : "备份密码不会作为连接凭据保存。"}
                  </span>
                </div>
              </div>

              <label className={`backup-include ${includeSecrets ? "is-checked" : ""}`}>
                <input
                  type="checkbox"
                  checked={includeSecrets}
                  onChange={(event) => setIncludeSecrets(event.target.checked)}
                  disabled={busy !== null}
                />
                <span className="backup-include-copy">
                  <strong>包含已保存的 SSH 密码与私钥口令</strong>
                  <small>
                    勾选后可从系统凭据管理器读取并加密进备份，导入到新电脑后可直接使用已保存的密码。
                    关闭后仍会加密导出连接配置，但导入后需要重新输入密码 / 口令。
                  </small>
                </span>
              </label>

              <div className="backup-crypto-note">
                <ShieldCheck size={17} />
                <div>
                  <strong>AES-256-GCM 认证加密</strong>
                  <span>
                    加密密钥由你的备份密码通过 PBKDF2-HMAC-SHA256（600,000 次迭代）和随机盐派生。
                    没有备份密码无法解密或篡改备份内容。
                  </span>
                </div>
              </div>

              {error && <div className="backup-error" role="alert">{error}</div>}

              {exportResult && (
                <div className="backup-success" role="status">
                  <CheckCircle2 size={18} />
                  <div>
                    <strong>加密备份已保存</strong>
                    <span>
                      包含 {exportResult.connectionCount} 个连接、{exportResult.folderCount} 个文件夹
                      {includeSecrets ? `、${exportResult.secretCount} 项已保存凭据` : "（未包含密码 / 口令）"}。
                    </span>
                    <code title={exportResult.path}>{exportResult.path}</code>
                  </div>
                </div>
              )}

              <div className="backup-form-actions">
                <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy !== null}>
                  关闭
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy !== null}>
                  <LockKeyhole size={15} />
                  {busy === "pick"
                    ? "请选择保存位置…"
                    : busy === "export"
                      ? "正在加密并写入…"
                      : "选择位置并导出加密备份"}
                </button>
              </div>
            </form>
          ) : (
            <form className="backup-form" onSubmit={handleImport} noValidate>
              <div className="backup-import-steps">
                <div className="backup-step">
                  <span className="backup-step-number">1</span>
                  <div>
                    <strong>选择加密备份文件</strong>
                    <span>文件扩展名通常为 .ferrobackup；选择后输入导出时设置的备份密码。</span>
                  </div>
                </div>
              </div>

              <div className={`backup-file-picker ${importPath ? "has-file" : ""}`}>
                <FileArchive size={17} />
                <span className="backup-file-name" title={importPath || undefined}>
                  {importPath ? fileLabel(importPath) : "尚未选择备份文件"}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void pickImportFile()}
                  disabled={busy !== null}
                >
                  {importPath ? "更换文件" : "选择备份文件…"}
                </button>
              </div>

              <div className="field">
                <label htmlFor="backup-import-password">备份密码</label>
                <div className="backup-password-wrap">
                  <input
                    id="backup-import-password"
                    type={showImportPassword ? "text" : "password"}
                    value={importPassword}
                    onChange={(event) => setImportPassword(event.target.value)}
                    placeholder="输入导出备份时设置的密码"
                    autoComplete="off"
                    maxLength={256}
                    disabled={busy !== null}
                  />
                  <button
                    type="button"
                    className="backup-eye-btn"
                    onClick={() => setShowImportPassword((value) => !value)}
                    title={showImportPassword ? "隐藏备份密码" : "显示备份密码"}
                    aria-label={showImportPassword ? "隐藏备份密码" : "显示备份密码"}
                  >
                    {showImportPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <span className="field-hint">密码只在本次解密时使用，不会保存到本机。</span>
              </div>

              <div className="backup-crypto-note import-note">
                <ShieldCheck size={17} />
                <div>
                  <strong>合并导入，不会删除现有数据</strong>
                  <span>
                    备份中的连接 / 文件夹会新增到当前列表；与现有 ID 相同的项目会跳过，不覆盖当前配置。
                    连接所属文件夹和文件夹顺序会按备份恢复。导入的连接如果包含已保存凭据，也会写入系统凭据管理器。
                  </span>
                </div>
              </div>

              {error && <div className="backup-error" role="alert">{error}</div>}

              {importResult && (
                <div className="backup-success" role="status">
                  <CheckCircle2 size={18} />
                  <div>
                    <strong>备份已成功解密并导入</strong>
                    <span>
                      新增 {importResult.importedConnections} 个连接、{importResult.importedFolders} 个文件夹、
                      {importResult.importedSecrets} 项凭据、{importResult.importedKnownHosts} 条主机指纹
                      {importResult.restoredFolderAssignments > 0
                        ? `，恢复 ${importResult.restoredFolderAssignments} 个连接的文件夹位置`
                        : ""}
                      。
                      {importResult.skippedConnections + importResult.skippedFolders > 0 &&
                        ` 跳过已存在或无效的连接 ${importResult.skippedConnections} 个、文件夹 ${importResult.skippedFolders} 个。`}
                    </span>
                  </div>
                </div>
              )}

              <div className="backup-form-actions">
                <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy !== null}>
                  关闭
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy !== null || !importPath}>
                  <Upload size={15} />
                  {busy === "import" ? "正在解密并导入…" : "解密并导入备份"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
