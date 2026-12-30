import { Download, LoaderCircle, RefreshCw } from "lucide-react";
import { formatUpdateDate, type AppUpdateInfo, type AppUpdateProgress } from "../lib/appUpdate";
import UpdateProgressBar from "./UpdateProgressBar";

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
        启动后会自动检查 GitHub 发布的新版本。发现更新后可在这里下载并安装，安装和升级都会请求管理员权限，完成后 Ferro SSH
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
          {update.date && <small>{formatUpdateDate(update.date)}</small>}
          <p>{update.notes}</p>
        </div>
      )}
      {installing && <UpdateProgressBar progress={progress} />}
    </div>
  );
}
