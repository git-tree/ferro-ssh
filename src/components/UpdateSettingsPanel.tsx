import { Download, LoaderCircle, RefreshCw } from "lucide-react";
import type { AppUpdateInfo, AppUpdateProgress } from "../lib/appUpdate";

interface UpdateSettingsPanelProps {
  currentVersion: string;
  update: AppUpdateInfo | null;
  checking: boolean;
  installing: boolean;
  progress: AppUpdateProgress | null;
  status: string;
  onCheck: () => void;
  onInstall: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export default function UpdateSettingsPanel({
  currentVersion,
  update,
  checking,
  installing,
  progress,
  status,
  onCheck,
  onInstall,
}: UpdateSettingsPanelProps) {
  const percent =
    progress && progress.total && progress.total > 0
      ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
      : null;

  return (
    <div className="settings-section update-settings-card">
      <div className="settings-section-head">
        <span className="settings-section-icon update">
          <Download size={18} />
        </span>
        <div>
          <strong>软件更新</strong>
          <span>当前版本 v{currentVersion}</span>
        </div>
      </div>
      <p className="settings-section-copy">
        启动后会自动检查 GitHub 发布的新版本。发现更新后可在这里下载并安装，安装完成后 Ferro SSH
        会重新启动。当前已打开的 SSH 会话会在升级时断开。
      </p>
      <div className="update-settings-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onCheck}
          disabled={checking || installing}
        >
          {checking ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
          {checking ? "正在检查…" : "检查更新"}
        </button>
        {update && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={onInstall}
            disabled={checking || installing}
          >
            {installing ? <LoaderCircle size={14} className="spin" /> : <Download size={14} />}
            {installing ? "正在升级…" : `升级到 v${update.version}`}
          </button>
        )}
      </div>
      {status && <p className="update-settings-status">{status}</p>}
      {update && (
        <div className="update-release-card">
          <strong>新版本 v{update.version}</strong>
          {update.date && <small>{update.date}</small>}
          <p>{update.notes}</p>
        </div>
      )}
      {installing && (
        <div className="update-progress">
          <div className="update-progress-bar">
            <span style={{ width: `${percent ?? 12}%` }} />
          </div>
          <small>
            {progress
              ? progress.total
                ? `${formatBytes(progress.downloaded)} / ${formatBytes(progress.total)}`
                : `已下载 ${formatBytes(progress.downloaded)}`
              : "正在准备下载…"}
            {percent !== null ? ` · ${percent}%` : ""}
          </small>
        </div>
      )}
    </div>
  );
}
