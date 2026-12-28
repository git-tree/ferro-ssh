import type { SftpUploadProgress } from "../types";

export const SFTP_UPLOAD_MAX_BYTES = 2 * 1024 * 1024 * 1024;
export const SFTP_UPLOAD_CHUNK_BYTES = 256 * 1024;

export function formatUploadBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function uploadLimitError(fileName: string, sizeBytes: number): string | null {
  if (sizeBytes > SFTP_UPLOAD_MAX_BYTES) {
    return `文件 ${fileName} 超过 2 GB 上限`;
  }
  return null;
}

export function uploadProgressPercent(progress: SftpUploadProgress | null): number | null {
  if (!progress || progress.overallTotal <= 0) return null;
  return Math.min(100, Math.round((progress.overallTransferred / progress.overallTotal) * 100));
}

export function uploadProgressLabel(progress: SftpUploadProgress | null): string {
  if (!progress) return "正在准备上传…";
  const percent = uploadProgressPercent(progress);
  const current = `${formatUploadBytes(progress.overallTransferred)} / ${formatUploadBytes(progress.overallTotal)}`;
  const filePart =
    progress.fileCount > 1
      ? `${progress.fileName}（${progress.fileIndex}/${progress.fileCount}）`
      : progress.fileName;
  return percent === null ? `${filePart} · ${current}` : `${filePart} · ${current} · ${percent}%`;
}
