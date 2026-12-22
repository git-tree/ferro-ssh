/** Persisted pane widths for the resizable connection center, SFTP browser, and AI assistant. */

export const SIDEBAR_WIDTH_STORAGE_KEY = "ferro.sidebarWidth.v1";
export const FILE_PANEL_WIDTH_STORAGE_KEY = "ferro.filePanelWidth.v1";
export const AI_PANEL_WIDTH_STORAGE_KEY = "ferro.aiPanelWidth.v1";

export const SIDEBAR_MIN_WIDTH = 240;
export const SIDEBAR_DEFAULT_MAX_WIDTH = 540;
export const FILE_PANEL_MIN_WIDTH = 220;
export const FILE_PANEL_DEFAULT_MAX_WIDTH = 560;
export const AI_PANEL_MIN_WIDTH = 280;
export const AI_PANEL_DEFAULT_MAX_WIDTH = 560;
export const MIN_TERMINAL_WIDTH = 320;

export function clampSidebarWidth(value: number, viewportWidth: number): number {
  const safeViewport = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1320;
  const max = Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_DEFAULT_MAX_WIDTH, safeViewport - 480));
  const safeValue = Number.isFinite(value) ? value : SIDEBAR_MIN_WIDTH;
  return Math.round(Math.min(max, Math.max(SIDEBAR_MIN_WIDTH, safeValue)));
}

export function clampFilePanelWidth(value: number, workspaceRowWidth: number): number {
  const safeRow = Number.isFinite(workspaceRowWidth) && workspaceRowWidth > 0 ? workspaceRowWidth : 900;
  const max = Math.min(
    FILE_PANEL_DEFAULT_MAX_WIDTH,
    Math.max(FILE_PANEL_MIN_WIDTH, safeRow - MIN_TERMINAL_WIDTH),
  );
  const safeValue = Number.isFinite(value) ? value : FILE_PANEL_MIN_WIDTH;
  return Math.round(Math.min(max, Math.max(FILE_PANEL_MIN_WIDTH, safeValue)));
}

export function defaultAiPanelWidth(viewportWidth: number): number {
  const safeViewport = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1320;
  return Math.round(Math.min(390, Math.max(310, safeViewport * 0.24)));
}

export function clampAiPanelWidth(value: number, workspaceRowWidth: number): number {
  const safeRow = Number.isFinite(workspaceRowWidth) && workspaceRowWidth > 0 ? workspaceRowWidth : 900;
  const max = Math.min(
    AI_PANEL_DEFAULT_MAX_WIDTH,
    Math.max(AI_PANEL_MIN_WIDTH, safeRow - MIN_TERMINAL_WIDTH),
  );
  const safeValue = Number.isFinite(value) ? value : AI_PANEL_MIN_WIDTH;
  return Math.round(Math.min(max, Math.max(AI_PANEL_MIN_WIDTH, safeValue)));
}

function readStoredWidth(key: string): number | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function readSidebarWidth(): number | null {
  return readStoredWidth(SIDEBAR_WIDTH_STORAGE_KEY);
}

export function readFilePanelWidth(): number | null {
  return readStoredWidth(FILE_PANEL_WIDTH_STORAGE_KEY);
}

export function readAiPanelWidth(): number | null {
  return readStoredWidth(AI_PANEL_WIDTH_STORAGE_KEY);
}

export function saveSidebarWidth(width: number): void {
  try {
    localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(Math.round(width)));
  } catch {
    // Resizing still works for the current session when storage is unavailable.
  }
}

export function saveFilePanelWidth(width: number): void {
  try {
    localStorage.setItem(FILE_PANEL_WIDTH_STORAGE_KEY, String(Math.round(width)));
  } catch {
    // Resizing still works for the current session when storage is unavailable.
  }
}

export function saveAiPanelWidth(width: number): void {
  try {
    localStorage.setItem(AI_PANEL_WIDTH_STORAGE_KEY, String(Math.round(width)));
  } catch {
    // Resizing still works for the current session when storage is unavailable.
  }
}

export function clearSidebarWidth(): void {
  try {
    localStorage.removeItem(SIDEBAR_WIDTH_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}

export function clearFilePanelWidth(): void {
  try {
    localStorage.removeItem(FILE_PANEL_WIDTH_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}

export function clearAiPanelWidth(): void {
  try {
    localStorage.removeItem(AI_PANEL_WIDTH_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}
