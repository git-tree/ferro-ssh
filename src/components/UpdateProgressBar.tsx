import type { AppUpdateProgress } from "../lib/appUpdate";

interface UpdateProgressBarProps {
  progress: AppUpdateProgress | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export default function UpdateProgressBar({ progress }: UpdateProgressBarProps) {
  const percent =
    progress && progress.total && progress.total > 0
      ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
      : null;

  return (
    <div className="update-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? undefined}>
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
  );
}
