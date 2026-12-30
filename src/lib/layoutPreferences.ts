/** Persisted pane widths for the resizable workspace panels. */

export const SIDEBAR_WIDTH_STORAGE_KEY = "ferro.sidebarWidth.v1";
export const FILE_PANEL_WIDTH_STORAGE_KEY = "ferro.filePanelWidth.v1";
export const AI_PANEL_WIDTH_STORAGE_KEY = "ferro.aiPanelWidth.v1";
export const STATUS_PANEL_WIDTH_STORAGE_KEY = "ferro.statusPanelWidth.v1";
export const QUICK_COMMANDS_WIDTH_STORAGE_KEY = "ferro.quickCommandsWidth.v1";
export const EDITOR_HEIGHT_STORAGE_KEY = "ferro.editorHeight.v1";
export const EDITOR_PREVIEW_WIDTH_STORAGE_KEY = "ferro.editorPreviewWidth.v1";

export const SIDEBAR_MIN_WIDTH = 240;
export const SIDEBAR_DEFAULT_MAX_WIDTH = 540;
export const FILE_PANEL_MIN_WIDTH = 220;
export const FILE_PANEL_DEFAULT_MAX_WIDTH = 560;
export const AI_PANEL_MIN_WIDTH = 280;
export const AI_PANEL_DEFAULT_MAX_WIDTH = 560;
export const STATUS_PANEL_MIN_WIDTH = 260;
export const STATUS_PANEL_DEFAULT_MAX_WIDTH = 560;
export const QUICK_COMMANDS_MIN_WIDTH = 240;
export const QUICK_COMMANDS_DEFAULT_WIDTH = 320;
export const QUICK_COMMANDS_DEFAULT_MAX_WIDTH = 560;
export const MIN_TERMINAL_WIDTH = 320;
export const EDITOR_MIN_HEIGHT = 220;
export const MIN_TERMINAL_HEIGHT = 140;
export const EDITOR_DEFAULT_RATIO = 0.46;
export const EDITOR_PREVIEW_MIN_WIDTH = 160;
export const EDITOR_PREVIEW_DEFAULT_WIDTH = 260;
export const EDITOR_PREVIEW_MAX_WIDTH = 480;
export const EDITOR_MAIN_MIN_WIDTH = 280;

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

export function defaultStatusPanelWidth(viewportWidth: number): number {
  const safeViewport = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1320;
  return Math.round(Math.min(372, Math.max(306, safeViewport * 0.25)));
}

export function clampStatusPanelWidth(value: number, maxWidth: number): number {
  const max = Math.max(
    STATUS_PANEL_MIN_WIDTH,
    Math.min(STATUS_PANEL_DEFAULT_MAX_WIDTH, Number.isFinite(maxWidth) ? maxWidth : STATUS_PANEL_DEFAULT_MAX_WIDTH),
  );
  const safeValue = Number.isFinite(value) ? value : STATUS_PANEL_MIN_WIDTH;
  return Math.round(Math.min(max, Math.max(STATUS_PANEL_MIN_WIDTH, safeValue)));
}

export function defaultRemoteEditorHeight(workspaceHeight: number): number {
  const safeWorkspace = Number.isFinite(workspaceHeight) && workspaceHeight > 0 ? workspaceHeight : 720;
  return Math.round(safeWorkspace * EDITOR_DEFAULT_RATIO);
}

export function clampEditorPreviewWidth(value: number, editorBodyWidth: number): number {
  const safeBody = Number.isFinite(editorBodyWidth) && editorBodyWidth > 0 ? editorBodyWidth : 900;
  const max = Math.max(
    EDITOR_PREVIEW_MIN_WIDTH,
    Math.min(EDITOR_PREVIEW_MAX_WIDTH, safeBody - EDITOR_MAIN_MIN_WIDTH),
  );
  const safeValue = Number.isFinite(value) ? value : EDITOR_PREVIEW_DEFAULT_WIDTH;
  return Math.round(Math.min(max, Math.max(EDITOR_PREVIEW_MIN_WIDTH, safeValue)));
}

export function clampRemoteEditorHeight(value: number, workspaceHeight: number): number {
  const safeWorkspace = Number.isFinite(workspaceHeight) && workspaceHeight > 0 ? workspaceHeight : 720;
  const max = Math.max(EDITOR_MIN_HEIGHT, safeWorkspace - MIN_TERMINAL_HEIGHT);
  const fallback = defaultRemoteEditorHeight(safeWorkspace);
  const safeValue = Number.isFinite(value) ? value : fallback;
  return Math.round(Math.min(max, Math.max(EDITOR_MIN_HEIGHT, safeValue)));
}

export function clampQuickCommandsWidth(value: number, maxWidth: number): number {
  const max = Math.max(
    QUICK_COMMANDS_MIN_WIDTH,
    Math.min(
      QUICK_COMMANDS_DEFAULT_MAX_WIDTH,
      Number.isFinite(maxWidth) ? maxWidth : QUICK_COMMANDS_DEFAULT_MAX_WIDTH,
    ),
  );
  const safeValue = Number.isFinite(value) ? value : QUICK_COMMANDS_DEFAULT_WIDTH;
  return Math.round(Math.min(max, Math.max(QUICK_COMMANDS_MIN_WIDTH, safeValue)));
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

export function readStatusPanelWidth(): number | null {
  return readStoredWidth(STATUS_PANEL_WIDTH_STORAGE_KEY);
}

export function readQuickCommandsWidth(): number | null {
  return readStoredWidth(QUICK_COMMANDS_WIDTH_STORAGE_KEY);
}

export function readEditorHeight(): number | null {
  return readStoredWidth(EDITOR_HEIGHT_STORAGE_KEY);
}

export function readEditorPreviewWidth(): number | null {
  return readStoredWidth(EDITOR_PREVIEW_WIDTH_STORAGE_KEY);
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

export function saveStatusPanelWidth(width: number): void {
  try {
    localStorage.setItem(STATUS_PANEL_WIDTH_STORAGE_KEY, String(Math.round(width)));
  } catch {
    // Resizing still works for the current session when storage is unavailable.
  }
}

export function saveQuickCommandsWidth(width: number): void {
  try {
    localStorage.setItem(QUICK_COMMANDS_WIDTH_STORAGE_KEY, String(Math.round(width)));
  } catch {
    // Resizing still works for the current session when storage is unavailable.
  }
}

export function saveEditorHeight(height: number): void {
  try {
    localStorage.setItem(EDITOR_HEIGHT_STORAGE_KEY, String(Math.round(height)));
  } catch {
    // Resizing still works for the current session when storage is unavailable.
  }
}

export function saveEditorPreviewWidth(width: number): void {
  try {
    localStorage.setItem(EDITOR_PREVIEW_WIDTH_STORAGE_KEY, String(Math.round(width)));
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

export function clearStatusPanelWidth(): void {
  try {
    localStorage.removeItem(STATUS_PANEL_WIDTH_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}

export function clearQuickCommandsWidth(): void {
  try {
    localStorage.removeItem(QUICK_COMMANDS_WIDTH_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}

export function clearEditorHeight(): void {
  try {
    localStorage.removeItem(EDITOR_HEIGHT_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}

export function clearEditorPreviewWidth(): void {
  try {
    localStorage.removeItem(EDITOR_PREVIEW_WIDTH_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}
