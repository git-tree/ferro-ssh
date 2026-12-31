import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";

export interface AppUpdateInfo {
  version: string;
  currentVersion: string;
  notes: string;
  date: string | null;
}

export interface AppUpdateProgress {
  downloaded: number;
  total: number | null;
}

export async function readAppVersion(): Promise<string> {
  try {
    return await getVersion();
  } catch {
    return "0.9.23";
  }
}

export { formatUpdateDate, parseUpdateDate } from "./updateDate";

function friendlyUpdateError(error: unknown): Error {
  const raw =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : error && typeof error === "object" && "message" in error
          ? String((error as { message?: unknown }).message ?? error)
          : String(error);
  if (/error sending request|failed to fetch|network|timed out|dns|tls handshake/i.test(raw)) {
    return new Error("无法连接更新服务器，请确认网络正常，并且 GitHub 已发布更新清单");
  }
  if (/404|not found|could not fetch/i.test(raw)) {
    return new Error("还没有发布更新清单，请稍后再试");
  }
  if (/signature|minisign|verify/i.test(raw)) {
    return new Error("更新包签名校验失败，已停止安装");
  }
  if (/access denied|os error 5|os error 1223|elevation|administrator|拒绝访问|cancelled by user|canceled by user/i.test(raw)) {
    return new Error("升级需要管理员权限，请在 Windows 提示中允许后再试");
  }
  return error instanceof Error ? error : new Error(raw);
}

export async function checkAppUpdate(): Promise<AppUpdateInfo | null> {
  try {
    return await invoke<AppUpdateInfo | null>("check_app_update");
  } catch (error) {
    throw friendlyUpdateError(error);
  }
}

export async function installAppUpdate(
  onProgress?: (progress: AppUpdateProgress) => void,
): Promise<void> {
  const unlisten = onProgress
    ? await listen<AppUpdateProgress>("app-update://progress", (event) => {
        onProgress(event.payload);
      })
    : null;
  try {
    await invoke("install_app_update");
    await relaunch();
  } catch (error) {
    throw friendlyUpdateError(error);
  } finally {
    unlisten?.();
  }
}

export function clearPendingAppUpdate() {
  // Pending updates are kept in the Rust backend until install or the next check.
}
