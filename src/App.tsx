import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { House, Monitor, Plus, Radio } from "lucide-react";
import BackupModal from "./components/BackupModal";
import AiAssistantPanel from "./components/AiAssistantPanel";
import ConnectionModal from "./components/ConnectionModal";
import ConfirmDialog from "./components/ConfirmDialog";
import FileBrowserPanel from "./components/FileBrowserPanel";
import RemoteFileEditor from "./components/RemoteFileEditor";
import FolderModal from "./components/FolderModal";
import FolderView from "./components/FolderView";
import HostKeyModal from "./components/HostKeyModal";
import SessionGroupView from "./components/SessionGroupView";
import ResizeHandle from "./components/ResizeHandle";
import QuickCommandModal from "./components/QuickCommandModal";
import QuickCommandsPanel from "./components/QuickCommandsPanel";
import ServerStatusPanel from "./components/ServerStatusPanel";
import SettingsModal, { type SettingsTab } from "./components/SettingsModal";
import UpdateBanner from "./components/UpdateBanner";
import UpdateProgressBar from "./components/UpdateProgressBar";
import Sidebar from "./components/Sidebar";
import TabBar from "./components/TabBar";
import TerminalPane from "./components/TerminalPane";
import TerminalPaletteModal from "./components/TerminalPaletteModal";
import ToastStack, { type ToastItem } from "./components/ToastStack";
import type { TtyFaceMood } from "./components/TtyFace";
import Welcome from "./components/Welcome";
import * as api from "./lib/api";
import {
  checkAppUpdate,
  installAppUpdate,
  readAppVersion,
  type AppUpdateInfo,
  type AppUpdateProgress,
} from "./lib/appUpdate";
import { readDefaultAppIcon, writeDefaultAppIcon } from "./lib/appIcon";
import { broadcastTargetIdsForWorkspace } from "./lib/broadcastScope";
import { rememberSshCloseConfirmed, shouldConfirmSshClose } from "./lib/sshCloseConfirm";
import { reorderWorkspaceTabs, type TabDropPlace } from "./lib/tabOrder";
import {
  readSystemTheme,
  readThemePreference,
  resolveTheme,
  writeThemePreference,
} from "./lib/appTheme";
import {
  commandPayload,
  readQuickCommands,
  removeQuickCommand,
  upsertQuickCommand,
  writeQuickCommands,
  type QuickCommand,
  type QuickCommandInput,
} from "./lib/quickCommands";
import {
  APP_BACKGROUND_DEFAULTS,
  clearAppBackgroundImage,
  isAppBackgroundActive,
  loadAppBackground,
  normalizeBackgroundOptions,
  prepareBackgroundDataUrl,
  saveAppBackgroundImage,
  saveAppBackgroundOptions,
  terminalBackgroundAlphaForPalette,
  type AppBackgroundOptions,
  type AppBackgroundSettings,
} from "./lib/appBackground";
import {
  AI_PANEL_DEFAULT_MAX_WIDTH,
  AI_PANEL_MIN_WIDTH,
  clearAiPanelWidth,
  clearEditorHeight,
  clearFilePanelWidth,
  clearQuickCommandsWidth,
  clearSidebarWidth,
  clearStatusPanelWidth,
  clampAiPanelWidth,
  clampFilePanelWidth,
  clampQuickCommandsWidth,
  clampRemoteEditorHeight,
  clampSidebarWidth,
  clampStatusPanelWidth,
  defaultAiPanelWidth,
  defaultRemoteEditorHeight,
  defaultStatusPanelWidth,
  EDITOR_MIN_HEIGHT,
  FILE_PANEL_DEFAULT_MAX_WIDTH,
  FILE_PANEL_MIN_WIDTH,
  MIN_TERMINAL_HEIGHT,
  MIN_TERMINAL_WIDTH,
  QUICK_COMMANDS_DEFAULT_MAX_WIDTH,
  QUICK_COMMANDS_DEFAULT_WIDTH,
  QUICK_COMMANDS_MIN_WIDTH,
  readAiPanelWidth,
  readEditorHeight,
  readFilePanelWidth,
  readQuickCommandsWidth,
  readSidebarWidth,
  readStatusPanelWidth,
  saveAiPanelWidth,
  saveEditorHeight,
  saveFilePanelWidth,
  saveQuickCommandsWidth,
  saveSidebarWidth,
  saveStatusPanelWidth,
  SIDEBAR_DEFAULT_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  STATUS_PANEL_DEFAULT_MAX_WIDTH,
  STATUS_PANEL_MIN_WIDTH,
} from "./lib/layoutPreferences";
import { parseSshCommand } from "./lib/quickConnect";
import {
  readHighlightRules,
  writeHighlightRules,
  type TerminalHighlightRule,
} from "./lib/terminalHighlight";
import {
  readTerminalPalettePreference,
  resolveTerminalPalette,
  writeTerminalPalettePreference,
  type TerminalPalettePreference,
} from "./lib/terminalThemes";
import type {
  AiSettingsInput,
  AiSettingsView,
  AutoBackupItem,
  AutoBackupRunResult,
  AutoBackupSettingsInput,
  AutoBackupSettingsView,
  Connection,
  ConnectionDraft,
  ConnectionInput,
  Folder as FolderModel,
  FolderInput,
  FolderTab,
  HomeTab,
  HostKeyRequest,
  SessionGroupTab,
  SessionStatus,
  SftpEntry,
  TabInfo as TerminalTab,
  Theme,
  ThemePreference,
  WorkspaceTab,
} from "./types";

type ModalState =
  | { mode: "create"; draft?: ConnectionDraft }
  | { mode: "edit"; connection: Connection };

type FolderModalState = { mode: "create" } | { mode: "edit"; folder: FolderModel };

const HOME_TAB: HomeTab = { kind: "home", id: "home" };
let toastSequence = 0;

function createSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function createTerminalTab(connection: Connection, groupId: string | null = null): TerminalTab {
  return {
    kind: "terminal",
    id: createSessionId(),
    groupId,
    connectionId: connection.id,
    name: connection.name,
    username: connection.username,
    host: connection.host,
    port: connection.port,
    status: "connecting",
    statusMessage: "正在准备终端…",
  };
}

function localDayString(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function backupCutoffDay(days: number, date = new Date()): string {
  const cutoff = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  cutoff.setDate(cutoff.getDate() - Math.max(0, days - 1));
  return localDayString(cutoff);
}

function resolveRemotePath(base: string | null | undefined, relative: string): string | null {
  if (relative.startsWith("/")) return normalizeRemotePath(relative);
  if (!base) return null;
  return normalizeRemotePath(`${base}/${relative}`);
}

function normalizeRemotePath(path: string): string {
  const parts: string[] = [];
  for (const segment of path.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  return `/${parts.join("/")}` || "/";
}

type CdTarget =
  | { kind: "home" }
  | { kind: "home-relative" | "absolute" | "relative"; value: string };

/** Best-effort extraction of the target from a simple interactive `cd` command. */
function parseCdTarget(command: string): CdTarget | null {
  const trimmed = command.trim();
  if (!/^cd(?:\s|$)/.test(trimmed)) return null;
  let rest = trimmed.slice(2).trim();
  if (!rest) return { kind: "home" };
  if (rest.startsWith("--")) rest = rest.slice(2).trim();
  const first = rest.split(/\s*(?:&&|;)\s*/)[0]?.trim() ?? "";
  if (!first || first === "-") return null;
  let target = first;
  if (
    (target.startsWith('"') && target.endsWith('"')) ||
    (target.startsWith("'") && target.endsWith("'"))
  ) {
    target = target.slice(1, -1);
  }
  if (!target) return null;
  if (target === "~") return { kind: "home" };
  if (target.startsWith("~/")) return { kind: "home-relative", value: target.slice(2) };
  if (target.startsWith("/")) return { kind: "absolute", value: target };
  return { kind: "relative", value: target };
}

function EmptyWorkspace({ onOpenHome, onNew }: { onOpenHome: () => void; onNew: () => void }) {
  return (
    <div className="empty-workspace">
      <div className="empty-workspace-art">
        <span className="empty-workspace-ring" />
        <span className="empty-workspace-icon">
          <Monitor size={30} strokeWidth={1.55} />
        </span>
      </div>
      <div className="empty-workspace-eyebrow">WORKSPACE</div>
      <h2>没有打开的标签</h2>
      <p>点击左侧的文件夹查看 SSH 列表，或点击一个连接直接打开终端。</p>
      <div className="empty-workspace-actions">
        <button type="button" className="btn btn-primary" onClick={onOpenHome}>
          <House size={15} />
          打开首页
        </button>
        <button type="button" className="btn btn-secondary" onClick={onNew}>
          <Plus size={15} />
          新建连接
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [folders, setFolders] = useState<FolderModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [tabs, setTabs] = useState<WorkspaceTab[]>([HOME_TAB]);
  const [activeId, setActiveId] = useState<string | null>("home");
  const [themePreference, setThemePreference] = useState<ThemePreference>(readThemePreference);
  const [systemTheme, setSystemTheme] = useState<Theme>(readSystemTheme);
  const theme = resolveTheme(themePreference, systemTheme);
  const [defaultAppIcon, setDefaultAppIcon] = useState<TtyFaceMood>(readDefaultAppIcon);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [folderModal, setFolderModal] = useState<FolderModalState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Connection | null>(null);
  const [folderDeleteTarget, setFolderDeleteTarget] = useState<FolderModel | null>(null);
  const [connectionClosePrompt, setConnectionClosePrompt] = useState<
    | { mode: "one"; id: string; title: string }
    | { mode: "all"; count: number }
    | { mode: "session"; id: string; title: string }
    | { mode: "group-sessions"; groupId: string; title: string; count: number }
    | null
  >(null);
  const [appClosePrompt, setAppClosePrompt] = useState(false);
  const [skipSshCloseConfirm, setSkipSshCloseConfirm] = useState(() => !shouldConfirmSshClose());
  const allowAppCloseRef = useRef(false);
  const [windowMaximized, setWindowMaximized] = useState(false);
  const [hostKeyQueue, setHostKeyQueue] = useState<HostKeyRequest[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [draggingConnectionId, setDraggingConnectionId] = useState<string | null>(null);
  const [broadcastEnabled, setBroadcastEnabled] = useState(false);
  const [palettePreference, setPalettePreference] =
    useState<TerminalPalettePreference>(readTerminalPalettePreference);
  const [paletteModalOpen, setPaletteModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [connectionCenterCollapsed, setConnectionCenterCollapsed] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>("appearance");
  const [currentVersion, setCurrentVersion] = useState("0.9.4");
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateInfo | null>(null);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<AppUpdateProgress | null>(null);
  const [updateStatus, setUpdateStatus] = useState("");
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [updateInstallPrompt, setUpdateInstallPrompt] = useState(false);
  const [aiSettings, setAiSettings] = useState<AiSettingsView | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [serverStatusOpen, setServerStatusOpen] = useState(false);
  const [quickCommandsOpen, setQuickCommandsOpen] = useState(false);
  const [quickCommands, setQuickCommands] = useState<QuickCommand[]>(readQuickCommands);
  const [quickCommandModal, setQuickCommandModal] = useState<
    | { mode: "create"; command?: string }
    | { mode: "edit"; item: QuickCommand }
    | null
  >(null);
  const [quickCommandDeleteTarget, setQuickCommandDeleteTarget] = useState<QuickCommand | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState<number | null>(readSidebarWidth);
  const [filePanelWidth, setFilePanelWidth] = useState<number | null>(readFilePanelWidth);
  const [aiPanelWidth, setAiPanelWidth] = useState<number | null>(readAiPanelWidth);
  const [statusPanelWidth, setStatusPanelWidth] = useState<number | null>(readStatusPanelWidth);
  const [quickCommandsWidth, setQuickCommandsWidth] = useState<number | null>(readQuickCommandsWidth);
  const [editorHeight, setEditorHeight] = useState<number | null>(readEditorHeight);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
  const [workspaceMainHeight, setWorkspaceMainHeight] = useState(0);
  const workspaceMainRef = useRef<HTMLDivElement | null>(null);
  const [appBackground, setAppBackground] = useState<AppBackgroundSettings>(loadAppBackground);
  const [backgroundBusy, setBackgroundBusy] = useState(false);
  const [autoBackupSettings, setAutoBackupSettings] =
    useState<AutoBackupSettingsView | null>(null);
  const [autoBackups, setAutoBackups] = useState<AutoBackupItem[]>([]);
  const [autoBackupBusy, setAutoBackupBusy] = useState<string | null>(null);
  const [filePanelOpen, setFilePanelOpen] = useState(() => {
    try {
      return localStorage.getItem("ferro.filePanelOpen") !== "false";
    } catch {
      return true;
    }
  });
  const [filePanelFollow, setFilePanelFollow] = useState(() => {
    try {
      return localStorage.getItem("ferro.filePanelFollow") !== "false";
    } catch {
      return true;
    }
  });
  const [filePanelPaths, setFilePanelPaths] = useState<Record<string, string | null>>({});
  const [editingFile, setEditingFile] = useState<{ connectionId: string; entry: SftpEntry } | null>(
    null,
  );
  const [filePanelRefreshNonce, setFilePanelRefreshNonce] = useState(0);
  const [focusedSessionByGroup, setFocusedSessionByGroup] = useState<Record<string, string>>({});
  const [highlightRules, setHighlightRules] =
    useState<TerminalHighlightRule[]>(readHighlightRules);
  const tabsRef = useRef<WorkspaceTab[]>([HOME_TAB]);
  tabsRef.current = tabs;
  const hadOpenSshRef = useRef(false);
  const autoBackupSettingsRef = useRef<AutoBackupSettingsView | null>(null);
  autoBackupSettingsRef.current = autoBackupSettings;
  const autoBackupRunningRef = useRef(false);
  const filePanelPathsRef = useRef<Record<string, string | null>>({});
  filePanelPathsRef.current = filePanelPaths;
  const filePanelFollowRef = useRef(filePanelFollow);
  filePanelFollowRef.current = filePanelFollow;
  const terminalInputBuffersRef = useRef<Map<string, string>>(new Map());
  const terminalCwdsRef = useRef<Record<string, string>>({});
  const [realtimeCwdSessionIds, setRealtimeCwdSessionIds] = useState<Set<string>>(
    () => new Set(),
  );

  const pushToast = useCallback((message: string, tone: ToastItem["tone"] = "info") => {
    const id = ++toastSequence;
    setToasts((previous) => [...previous.slice(-3), { id, message, tone }]);
    window.setTimeout(
      () => {
        setToasts((previous) => previous.filter((toast) => toast.id !== id));
      },
      tone === "error" ? 6000 : 3600,
    );
  }, []);

  const runUpdateCheck = useCallback(async (manual: boolean) => {
    setUpdateChecking(true);
    if (manual) setUpdateStatus("正在检查新版本…");
    try {
      const update = await checkAppUpdate();
      setAvailableUpdate(update);
      if (update) {
        setUpdateBannerDismissed(false);
        setUpdateStatus(`发现新版本 v${update.version}`);
        if (manual) pushToast(`发现新版本 v${update.version}`, "success");
      } else {
        setUpdateStatus("当前已是最新版本");
        if (manual) pushToast("当前已是最新版本", "success");
      }
    } catch (error) {
      const message = api.errorMessage(error);
      setUpdateStatus(`检查更新失败：${message}`);
      if (manual) pushToast(`检查更新失败：${message}`, "error");
    } finally {
      setUpdateChecking(false);
    }
  }, [pushToast]);

  const confirmInstallUpdate = async () => {
    if (!availableUpdate) return;
    setUpdateInstalling(true);
    setUpdateProgress(null);
    setUpdateStatus(`正在下载 v${availableUpdate.version}…`);
    try {
      allowAppCloseRef.current = true;
      await installAppUpdate((progress) => setUpdateProgress(progress));
    } catch (error) {
      allowAppCloseRef.current = false;
      const message = api.errorMessage(error);
      setUpdateInstalling(false);
      setUpdateStatus(`升级失败：${message}`);
      pushToast(`升级失败：${message}`, "error");
      setUpdateInstallPrompt(false);
    }
  };

  const confirmAppClose = async () => {
    allowAppCloseRef.current = true;
    setAppClosePrompt(false);
    try {
      await getCurrentWindow().destroy();
    } catch (error) {
      allowAppCloseRef.current = false;
      pushToast(`无法关闭软件：${api.errorMessage(error)}`, "error");
    }
  };

  useEffect(() => {
    const handleViewportResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", handleViewportResize);
    return () => window.removeEventListener("resize", handleViewportResize);
  }, []);

  const resetBackgroundOptions = () => {
    setAppBackground((previous) => {
      const next = { ...previous, ...APP_BACKGROUND_DEFAULTS };
      saveAppBackgroundOptions(next);
      return next;
    });
    pushToast("已恢复背景图片默认设置", "success");
  };

  const updateBackgroundOptions = (patch: Partial<AppBackgroundOptions>) => {
    setAppBackground((previous) => {
      const normalized = normalizeBackgroundOptions({ ...previous, ...patch });
      saveAppBackgroundOptions(normalized);
      return { ...previous, ...normalized };
    });
  };

  const chooseBackgroundImage = async () => {
    if (backgroundBusy) return;
    setBackgroundBusy(true);
    try {
      const selected = await openDialog({
        multiple: false,
        directory: false,
        title: "选择全局背景图片",
        filters: [
          { name: "图片", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif"] },
        ],
      });
      if (typeof selected !== "string") return;
      const rawImage = await api.readBackgroundImage(selected);
      const dataUrl = await prepareBackgroundDataUrl(rawImage);
      const segments = selected.split(/[\\/]/);
      const fileName = segments[segments.length - 1] || "本地图片";
      if (!saveAppBackgroundImage(dataUrl, fileName)) {
        throw new Error("图片无法保存到本地存储，请换一张较小的图片再试");
      }
      setAppBackground((previous) => {
        const next = { ...previous, dataUrl, fileName, enabled: true };
        saveAppBackgroundOptions(next);
        return next;
      });
      pushToast(`已设置全局背景：${fileName}`, "success");
    } catch (error) {
      pushToast(`选择背景图片失败：${api.errorMessage(error)}`, "error");
    } finally {
      setBackgroundBusy(false);
    }
  };

  const clearBackgroundImage = () => {
    clearAppBackgroundImage();
    setAppBackground((previous) => ({ ...previous, dataUrl: null, fileName: null }));
    pushToast("已移除全局背景图片", "info");
  };

  const refreshData = useCallback(async () => {
    try {
      const [connectionList, folderList] = await Promise.all([api.listConnections(), api.listFolders()]);
      setConnections(connectionList);
      setFolders(folderList);
    } catch (error) {
      pushToast(`加载本地数据失败：${api.errorMessage(error)}`, "error");
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  useEffect(() => {
    void readAppVersion().then(setCurrentVersion);
    const timer = window.setTimeout(() => {
      void runUpdateCheck(false);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [runUpdateCheck]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const syncSystemTheme = () => setSystemTheme(media.matches ? "light" : "dark");
    syncSystemTheme();
    media.addEventListener("change", syncSystemTheme);
    return () => media.removeEventListener("change", syncSystemTheme);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "light" ? "#f3f6fa" : "#0a0d13");
    writeThemePreference(themePreference);
    void getCurrentWindow()
      .setTheme(themePreference === "system" ? null : theme)
      .catch(() => undefined);
  }, [theme, themePreference]);

  useEffect(() => {
    writeDefaultAppIcon(defaultAppIcon);
    void api.setAppIcon(defaultAppIcon).catch((error) => {
      console.warn("[ferro-ssh] failed to apply default window icon", error);
    });
  }, [defaultAppIcon]);

  useEffect(() => {
    let unlisten: UnlistenFn | null = null;
    let cancelled = false;
    void (async () => {
      try {
        const un = await listen<HostKeyRequest>("ssh-host-key", (event) => {
          if (
            !tabsRef.current.some(
              (tab) => tab.kind === "terminal" && tab.id === event.payload.sessionId,
            )
          ) {
            return;
          }
          setHostKeyQueue((queue) => {
            if (queue.some((item) => item.sessionId === event.payload.sessionId)) return queue;
            return [...queue, event.payload];
          });
        });
        if (cancelled) {
          un();
        } else {
          unlisten = un;
        }
      } catch (error) {
        pushToast(`无法监听主机指纹请求：${api.errorMessage(error)}`, "error");
      }
    })();
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [pushToast]);

  const terminalPalette = useMemo(
    () => resolveTerminalPalette(palettePreference, theme),
    [palettePreference, theme],
  );

  useEffect(() => {
    writeTerminalPalettePreference(palettePreference);
  }, [palettePreference]);

  useEffect(() => {
    writeHighlightRules(highlightRules);
  }, [highlightRules]);

  useEffect(() => {
    let cancelled = false;
    void api
      .getAiSettings()
      .then((settings) => {
        if (!cancelled) setAiSettings(settings);
      })
      .catch((error) => {
        if (!cancelled) pushToast(`加载 AI 设置失败：${api.errorMessage(error)}`, "error");
      });
    return () => {
      cancelled = true;
    };
  }, [pushToast]);

  const saveAiSettings = async (input: AiSettingsInput): Promise<boolean> => {
    setAiBusy(true);
    try {
      const next = await api.saveAiSettings(input);
      setAiSettings(next);
      pushToast("AI 设置已保存", "success");
      return true;
    } catch (error) {
      pushToast(`保存 AI 设置失败：${api.errorMessage(error)}`, "error");
      return false;
    } finally {
      setAiBusy(false);
    }
  };

  const runAiCommand = async (sessionId: string, command: string) => {
    const firstLine = command.split(/\r?\n/)[0] ?? command;
    await api.writeSession(sessionId, `${command.trimEnd()}\r`);
    pushToast(
      `已发送 AI 命令到终端：${firstLine.length > 46 ? `${firstLine.slice(0, 46)}…` : firstLine}`,
      "success",
    );
  };

  useEffect(() => {
    writeQuickCommands(quickCommands);
  }, [quickCommands]);

  const persistQuickCommand = (input: QuickCommandInput) => {
    setQuickCommands((previous) => upsertQuickCommand(previous, input));
    setQuickCommandModal(null);
    setQuickCommandsOpen(true);
    pushToast(input.id ? "快捷指令已更新" : "已添加到快捷指令", "success");
  };

  const sendQuickCommand = async (item: QuickCommand) => {
    const session = activeFocusedSession;
    if (!session || session.status !== "connected") {
      pushToast("请先打开并连接一个 SSH 终端", "info");
      return;
    }
    const payload = commandPayload(item.command);
    const targets = broadcastActive
      ? broadcastTargetIds.filter((id) => id !== session.id)
      : [];
    try {
      await api.writeSession(session.id, payload);
      for (const targetId of targets) {
        await api.writeSession(targetId, payload).catch(() => undefined);
      }
      pushToast(
        broadcastActive
          ? `已发送「${item.name}」到 ${targets.length + 1} 个会话`
          : `已发送「${item.name}」`,
        "success",
      );
    } catch (error) {
      pushToast(`发送快捷指令失败：${api.errorMessage(error)}`, "error");
    }
  };

  const openQuickCommandFromSelection = (command: string) => {
    setQuickCommandModal({ mode: "create", command });
  };

  useEffect(() => {
    try {
      localStorage.setItem("ferro.filePanelOpen", String(filePanelOpen));
    } catch {
      // Layout preference is a convenience only.
    }
  }, [filePanelOpen]);

  useEffect(() => {
    try {
      localStorage.setItem("ferro.filePanelFollow", String(filePanelFollow));
    } catch {
      // Follow preference is a convenience only.
    }
  }, [filePanelFollow]);

  const updateFilePanelPath = useCallback((workspaceId: string, path: string | null) => {
    if (!workspaceId) return;
    setFilePanelPaths((previous) => {
      if (previous[workspaceId] === path) return previous;
      const next = { ...previous, [workspaceId]: path };
      filePanelPathsRef.current = next;
      return next;
    });
  }, []);

  const handleGroupFocus = useCallback((groupId: string, sessionId: string) => {
    setFocusedSessionByGroup((previous) =>
      previous[groupId] === sessionId ? previous : { ...previous, [groupId]: sessionId },
    );
  }, []);

  const recordTerminalCwd = useCallback(
    (sessionId: string, path: string) => {
      terminalCwdsRef.current[sessionId] = path;
      if (filePanelFollowRef.current) updateFilePanelPath(sessionId, path);
    },
    [updateFilePanelPath],
  );

  const handleTerminalCwdReported = useCallback(
    (sessionId: string, path: string) => {
      // OSC 7 reports the real shell cwd after every prompt, including cd inside
      // functions, pushd/popd, tab completion, symlinks and scripts.
      recordTerminalCwd(sessionId, path);
      setRealtimeCwdSessionIds((previous) =>
        previous.has(sessionId) ? previous : new Set(previous).add(sessionId),
      );
    },
    [recordTerminalCwd],
  );

  const handleTerminalInput = useCallback(
    (sessionId: string, data: string) => {
      const terminal = tabsRef.current.find(
        (tab): tab is TerminalTab => tab.kind === "terminal" && tab.id === sessionId,
      );
      if (!terminal) return;
      let buffer = terminalInputBuffersRef.current.get(sessionId) ?? "";
      const submitted: string[] = [];
      for (const character of data) {
        if (character === "\r" || character === "\n") {
          if (buffer.trim()) submitted.push(buffer);
          buffer = "";
        } else if (character === "\u007f" || character === "\b") {
          buffer = buffer.slice(0, -1);
        } else if (character === "\u0015" || character === "\u0003") {
          buffer = "";
        } else if (character >= " ") {
          buffer += character;
        }
      }
      terminalInputBuffersRef.current.set(sessionId, buffer);
      if (submitted.length === 0) return;
      for (const command of submitted) {
        const target = parseCdTarget(command);
        if (!target) continue;
        if (target.kind === "home") {
          delete terminalCwdsRef.current[sessionId];
          if (filePanelFollowRef.current) updateFilePanelPath(sessionId, null);
        } else if (target.kind === "absolute") {
          recordTerminalCwd(sessionId, normalizeRemotePath(target.value));
        } else if (target.kind === "relative") {
          const base =
            terminalCwdsRef.current[sessionId] ?? filePanelPathsRef.current[sessionId];
          const resolved = resolveRemotePath(base, target.value);
          if (resolved) recordTerminalCwd(sessionId, resolved);
        }
      }
    },
    [recordTerminalCwd, updateFilePanelPath],
  );

  const loadAutoBackupState = useCallback(async () => {
    try {
      const [settings, backups] = await Promise.all([
        api.getAutoBackupSettings(),
        api.listAutoBackups(),
      ]);
      setAutoBackupSettings(settings);
      autoBackupSettingsRef.current = settings;
      setAutoBackups(backups);
    } catch (error) {
      pushToast(`加载自动备份设置失败：${api.errorMessage(error)}`, "error");
    }
  }, [pushToast]);

  useEffect(() => {
    void loadAutoBackupState();
  }, [loadAutoBackupState]);

  const autoBackupQueuedRef = useRef(false);
  const runAutoBackup = useCallback(
    async (reason: string): Promise<AutoBackupRunResult | null> => {
      const settings = autoBackupSettingsRef.current;
      if (!settings?.enabled) {
        if (reason === "manual") {
          pushToast("自动备份已关闭，请先在设置中开启", "info");
        }
        return null;
      }
      if (autoBackupRunningRef.current) {
        autoBackupQueuedRef.current = true;
        if (reason === "manual") {
          pushToast("自动备份正在进行，本次完成后会再更新一次", "info");
        }
        return null;
      }
      autoBackupRunningRef.current = true;
      if (reason === "manual") setAutoBackupBusy("running");
      try {
        const now = new Date();
        const day = localDayString(now);
        const cutoffDay = backupCutoffDay(settings.retentionDays, now);
        const result = await api.runAutoBackup(day, cutoffDay, reason);
        const [nextSettings, nextBackups] = await Promise.all([
          api.getAutoBackupSettings(),
          api.listAutoBackups(),
        ]);
        setAutoBackupSettings(nextSettings);
        autoBackupSettingsRef.current = nextSettings;
        setAutoBackups(nextBackups);
        if (reason === "manual") {
          pushToast(
            `自动备份完成：${result.connectionCount} 个连接、${result.folderCount} 个文件夹已加密保存` +
              (result.removedDirectoryCount > 0
                ? `，清理了 ${result.removedDirectoryCount} 份过期备份`
                : ""),
            "success",
          );
        }
        return result;
      } catch (error) {
        pushToast(`自动备份失败：${api.errorMessage(error)}`, "error");
        return null;
      } finally {
        autoBackupRunningRef.current = false;
        if (reason === "manual") setAutoBackupBusy(null);
        if (autoBackupQueuedRef.current) {
          autoBackupQueuedRef.current = false;
          const latest = autoBackupSettingsRef.current;
          if (latest?.enabled) {
            window.setTimeout(() => {
              void runAutoBackup("follow-up");
            }, 10);
          }
        }
      }
    },
    [pushToast],
  );

  useEffect(() => {
    if (loading || !autoBackupSettings) return;
    if (!autoBackupSettings.enabled) return;
    if (autoBackupSettings.lastBackupDay === localDayString()) return;
    void runAutoBackup("scheduled");
  }, [
    loading,
    autoBackupSettings?.enabled,
    autoBackupSettings?.lastBackupDay,
    runAutoBackup,
  ]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const latest = autoBackupSettingsRef.current;
      if (!latest?.enabled || autoBackupRunningRef.current) return;
      if (latest.lastBackupDay !== localDayString()) {
        void runAutoBackup("daily-rollover");
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [runAutoBackup]);

  const updateAutoBackupSettings = async (input: AutoBackupSettingsInput): Promise<boolean> => {
    setAutoBackupBusy("saving");
    try {
      const next = await api.updateAutoBackupSettings(input);
      setAutoBackupSettings(next);
      autoBackupSettingsRef.current = next;
      setAutoBackups(await api.listAutoBackups());
      pushToast("自动备份设置已保存", "success");
      if (next.enabled && next.lastBackupDay !== localDayString()) {
        void runAutoBackup("settings-updated");
      }
      return true;
    } catch (error) {
      pushToast(`保存自动备份设置失败：${api.errorMessage(error)}`, "error");
      return false;
    } finally {
      setAutoBackupBusy(null);
    }
  };

  const restoreAutoBackup = async (path: string): Promise<boolean> => {
    setAutoBackupBusy("restore");
    try {
      const result = await api.importAutoBackup(path);
      await refreshData();
      setAutoBackups(await api.listAutoBackups());
      pushToast(
        `已从自动备份恢复：新增 ${result.importedConnections} 个连接、${result.importedFolders} 个文件夹` +
          (result.importedSecrets > 0 ? `、${result.importedSecrets} 项凭据` : "") +
          (result.restoredFolderAssignments > 0
            ? `，恢复 ${result.restoredFolderAssignments} 个连接的文件夹位置`
            : ""),
        "success",
      );
      return true;
    } catch (error) {
      pushToast(`恢复自动备份失败：${api.errorMessage(error)}`, "error");
      return false;
    } finally {
      setAutoBackupBusy(null);
    }
  };

  const openHome = useCallback(() => {
    if (tabsRef.current.some((tab) => tab.kind === "home")) {
      setActiveId("home");
      return;
    }
    const next = [HOME_TAB, ...tabsRef.current];
    tabsRef.current = next;
    setTabs(next);
    setActiveId("home");
  }, []);

  const openFolder = useCallback((folder: FolderModel) => {
    const current = tabsRef.current;
    const existing = current.find(
      (tab): tab is FolderTab => tab.kind === "folder" && tab.folderId === folder.id,
    );
    if (existing) {
      setActiveId(existing.id);
      return;
    }
    const folderTab: FolderTab = {
      kind: "folder",
      id: `folder:${folder.id}`,
      folderId: folder.id,
    };
    const next = [...current, folderTab];
    tabsRef.current = next;
    setTabs(next);
    setActiveId(folderTab.id);
  }, []);

  const openSession = useCallback((connection: Connection): string => {
    const current = tabsRef.current;
    const groupId = `workspace:${createSessionId()}`;
    const workspace: SessionGroupTab = {
      kind: "group",
      id: groupId,
      title: connection.name,
      mode: "connection",
      connectionId: connection.id,
    };
    const nextTab = createTerminalTab(connection, groupId);
    const next = [...current, workspace, nextTab];
    tabsRef.current = next;
    setTabs(next);
    setActiveId(groupId);
    return groupId;
  }, []);

  const openSelectedSessions = useCallback(
    (selected: Connection[]) => {
      const unique = selected.filter(
        (connection, index, list) =>
          list.findIndex((item) => item.id === connection.id) === index,
      );
      if (unique.length === 0) return;
      const current = tabsRef.current;

      if (unique.length === 1) {
        openSession(unique[0]);
        pushToast("已打开 1 个 SSH 会话", "success");
        return;
      }

      const groupId = `group:${createSessionId()}`;
      const groupTab: SessionGroupTab = {
        kind: "group",
        id: groupId,
        title: "并发会话",
        mode: "tiled",
      };
      const newTabs = unique.map((connection) => createTerminalTab(connection, groupId));
      const next = [...current, groupTab, ...newTabs];
      tabsRef.current = next;
      setTabs(next);
      setActiveId(groupId);
      pushToast(
        `已在同一窗口并发打开 ${unique.length} 个 SSH 会话，可开启「同步输入」一起发送命令`,
        "success",
      );
    },
    [openSession, pushToast],
  );

  const addSessionToWorkspace = useCallback((
    group: SessionGroupTab,
    connectionId?: string | null,
  ): string | null => {
    const targetConnectionId = connectionId ?? group.connectionId;
    if (!targetConnectionId) return null;
    const connection = connections.find((item) => item.id === targetConnectionId);
    if (!connection) {
      pushToast("这个连接配置已被删除，无法新建同机会话", "error");
      return null;
    }
    const current = tabsRef.current;
    if (!current.some((tab) => tab.kind === "group" && tab.id === group.id)) return null;
    const newTab = createTerminalTab(connection, group.id);
    const next = [...current, newTab];
    tabsRef.current = next;
    setTabs(next);
    setActiveId(group.id);
    return newTab.id;
  }, [connections, pushToast]);

  const updateTabStatus = useCallback(
    (sessionId: string, status: SessionStatus, message: string) => {
      setTabs((previous) =>
        previous.map((tab) =>
          tab.kind === "terminal" && tab.id === sessionId
            ? { ...tab, status, statusMessage: message }
            : tab,
        ),
      );
    },
    [],
  );

  useEffect(() => {
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    void win
      .onCloseRequested((event) => {
        if (allowAppCloseRef.current) return;
        event.preventDefault();
        setAppClosePrompt(true);
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => undefined);
    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    void win
      .isMaximized()
      .then(setWindowMaximized)
      .catch(() => undefined);
    void win
      .onResized(() => {
        void win
          .isMaximized()
          .then(setWindowMaximized)
          .catch(() => undefined);
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => undefined);
    return () => {
      unlisten?.();
    };
  }, []);

  const toggleWindowMaximize = async () => {
    const win = getCurrentWindow();
    try {
      if (await win.isMaximized()) await win.unmaximize();
      else await win.maximize();
      setWindowMaximized(await win.isMaximized());
    } catch (error) {
      pushToast(`无法切换窗口大小：${api.errorMessage(error)}`, "error");
    }
  };

  const reorderTabs = useCallback((draggedId: string, targetId: string, place: TabDropPlace) => {
    const next = reorderWorkspaceTabs(tabsRef.current, draggedId, targetId, place);
    if (next === tabsRef.current) return;
    tabsRef.current = next;
    setTabs(next);
  }, []);

  const closeTab = (id: string) => {
    const current = tabsRef.current;
    const closing = current.find((tab) => tab.id === id);
    if (!closing) return;
    const closingIds = new Set<string>([id]);

    if (closing.kind === "group") {
      for (const tab of current) {
        if (tab.kind === "terminal" && tab.groupId === closing.id) closingIds.add(tab.id);
      }
    } else if (closing.kind === "terminal" && closing.groupId) {
      const siblings = current.filter(
        (tab) => tab.kind === "terminal" && tab.groupId === closing.groupId,
      );
      if (siblings.length <= 1) closingIds.add(closing.groupId);
    }

    const firstIndex = current.findIndex((tab) => closingIds.has(tab.id));
    const next = current.filter((tab) => !closingIds.has(tab.id));
    tabsRef.current = next;
    setTabs(next);
    setActiveId((currentActive) => {
      if (currentActive && !closingIds.has(currentActive) && next.some((tab) => tab.id === currentActive)) {
        return currentActive;
      }
      return next[Math.min(firstIndex, next.length - 1)]?.id ?? null;
    });

    const terminalIds = current
      .filter((tab): tab is TerminalTab => tab.kind === "terminal" && closingIds.has(tab.id))
      .map((tab) => tab.id);
    if (terminalIds.length > 0) {
      const closingSessions = new Set(terminalIds);
      setHostKeyQueue((queue) =>
        queue.filter((request) => !closingSessions.has(request.sessionId)),
      );
      for (const sessionId of terminalIds) void api.disconnectSession(sessionId);
    }
  };

  type ConnectionClosePrompt =
    | { mode: "one"; id: string; title: string }
    | { mode: "all"; count: number }
    | { mode: "session"; id: string; title: string }
    | { mode: "group-sessions"; groupId: string; title: string; count: number };

  const executeConnectionClose = (prompt: ConnectionClosePrompt) => {
    if (prompt.mode === "one" || prompt.mode === "session") {
      closeTab(prompt.id);
    } else if (prompt.mode === "group-sessions") {
      closeTab(prompt.groupId);
    } else {
      const ids = tabsRef.current
        .filter((tab) => tab.kind === "group" || (tab.kind === "terminal" && !tab.groupId))
        .map((tab) => tab.id);
      for (const id of ids) closeTab(id);
    }
  };

  const requestConnectionClose = (prompt: ConnectionClosePrompt) => {
    if (skipSshCloseConfirm) {
      executeConnectionClose(prompt);
      return;
    }
    setConnectionClosePrompt(prompt);
  };

  const requestCloseConnectionTab = (id: string) => {
    const tab = tabsRef.current.find((item) => item.id === id);
    if (!tab) return;
    if (tab.kind === "group") {
      requestConnectionClose({ mode: "one", id, title: tab.title });
      return;
    }
    if (tab.kind === "terminal") {
      requestConnectionClose({ mode: "one", id, title: tab.name });
      return;
    }
    closeTab(id);
  };

  const requestCloseAllConnections = () => {
    const count = tabsRef.current.filter(
      (tab) => tab.kind === "group" || (tab.kind === "terminal" && !tab.groupId),
    ).length;
    if (count === 0) return;
    requestConnectionClose({ mode: "all", count });
  };

  const confirmConnectionClose = async () => {
    const prompt = connectionClosePrompt;
    if (!prompt) return;
    rememberSshCloseConfirmed();
    setSkipSshCloseConfirm(true);
    executeConnectionClose(prompt);
    setConnectionClosePrompt(null);
  };

  const requestCloseSession = (id: string) => {
    const current = tabsRef.current;
    const tab = current.find((item) => item.id === id);
    if (!tab || tab.kind !== "terminal") {
      closeTab(id);
      return;
    }
    if (!tab.groupId) {
      requestConnectionClose({ mode: "one", id, title: tab.name });
      return;
    }
    const group = current.find((item) => item.kind === "group" && item.id === tab.groupId);
    const siblings = current.filter(
      (item): item is TerminalTab => item.kind === "terminal" && item.groupId === tab.groupId,
    );
    const index = siblings.findIndex((item) => item.id === id);
    const groupTitle = group && group.kind === "group" ? group.title : tab.name;
    const title =
      group && group.kind === "group" && group.mode === "connection"
        ? `${groupTitle} · 会话 ${index + 1}`
        : tab.name;
    requestConnectionClose({ mode: "session", id, title });
  };

  const requestCloseAllSessions = (groupId: string) => {
    const current = tabsRef.current;
    const group = current.find((item) => item.kind === "group" && item.id === groupId);
    if (!group || group.kind !== "group") return;
    const count = current.filter(
      (item) => item.kind === "terminal" && item.groupId === groupId,
    ).length;
    if (count === 0) return;
    requestConnectionClose({
      mode: "group-sessions",
      groupId,
      title: group.title,
      count,
    });
  };

  const reconnectTab = (tab: TerminalTab) => {
    const connection = connections.find((item) => item.id === tab.connectionId);
    if (!connection) {
      pushToast("这个连接配置已被删除，无法重新连接", "error");
      return;
    }
    if (tab.groupId) {
      const replacement = createTerminalTab(connection, tab.groupId);
      const current = tabsRef.current;
      const index = current.findIndex((item) => item.id === tab.id);
      const next = [...current];
      if (index >= 0) next[index] = replacement;
      else next.push(replacement);
      tabsRef.current = next;
      setTabs(next);
      setHostKeyQueue((queue) => queue.filter((request) => request.sessionId !== tab.id));
      void api.disconnectSession(tab.id);
      return;
    }
    closeTab(tab.id);
    openSession(connection);
  };

  const saveConnection = async (input: ConnectionInput, connectAfter: boolean) => {
    const saved = await api.saveConnection(input);
    setConnections((previous) => {
      const exists = previous.some((connection) => connection.id === saved.id);
      return exists
        ? previous.map((connection) => (connection.id === saved.id ? saved : connection))
        : [...previous, saved];
    });
    setTabs((previous) => {
      const groupChanged = previous.some(
        (tab) =>
          tab.kind === "group" &&
          tab.mode === "connection" &&
          tab.connectionId === saved.id &&
          tab.title !== saved.name,
      );
      if (!groupChanged) return previous;
      const next = previous.map((tab) =>
        tab.kind === "group" &&
        tab.mode === "connection" &&
        tab.connectionId === saved.id
          ? { ...tab, title: saved.name }
          : tab,
      );
      tabsRef.current = next;
      return next;
    });
    setModal(null);
    if (connectAfter) {
      openSession(saved);
      pushToast(`已保存「${saved.name}」，正在建立连接…`, "success");
    } else {
      pushToast(`连接「${saved.name}」已保存`, "success");
    }
    void runAutoBackup(input.id ? "connection-updated" : "connection-added");
  };

  const duplicateConnection = async (target: Connection) => {
    try {
      const copy = await api.duplicateConnection(target.id);
      setConnections((previous) => {
        const sourceIndex = previous.findIndex((connection) => connection.id === target.id);
        const next = [...previous];
        next.splice(sourceIndex >= 0 ? sourceIndex + 1 : next.length, 0, copy);
        return next;
      });
      const includedSecret =
        (copy.hasPassword && target.hasPassword) || (copy.hasPassphrase && target.hasPassphrase);
      pushToast(
        includedSecret
          ? `已复制连接「${copy.name}」，已同时复制保存的密码 / 口令`
          : `已复制连接「${copy.name}」`,
        "success",
      );
      void runAutoBackup("connection-duplicated");
    } catch (error) {
      pushToast(`复制连接失败：${api.errorMessage(error)}`, "error");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    try {
      await api.deleteConnection(target.id);
      setConnections((previous) => previous.filter((connection) => connection.id !== target.id));
      setDeleteTarget(null);
      pushToast(`已删除连接「${target.name}」`, "success");
      void runAutoBackup("connection-deleted");
    } catch (error) {
      pushToast(`删除失败：${api.errorMessage(error)}`, "error");
    }
  };

  const saveFolder = async (input: FolderInput) => {
    const saved = await api.saveFolder(input);
    setFolders((previous) => {
      const exists = previous.some((folder) => folder.id === saved.id);
      return exists
        ? previous.map((folder) => (folder.id === saved.id ? saved : folder))
        : [...previous, saved];
    });
    setFolderModal(null);
    pushToast(
      input.id ? `文件夹「${saved.name}」已更新` : `文件夹「${saved.name}」已创建`,
      "success",
    );
    void runAutoBackup("folder-saved");
  };

  const confirmDeleteFolder = async () => {
    if (!folderDeleteTarget) return;
    const target = folderDeleteTarget;
    try {
      await api.deleteFolder(target.id);
      setFolders((previous) => previous.filter((folder) => folder.id !== target.id));
      setConnections((previous) =>
        previous.map((connection) =>
          connection.folderId === target.id ? { ...connection, folderId: null } : connection,
        ),
      );
      const relatedTabs = tabsRef.current.filter(
        (tab): tab is FolderTab => tab.kind === "folder" && tab.folderId === target.id,
      );
      for (const tab of relatedTabs) closeTab(tab.id);
      setFolderDeleteTarget(null);
      pushToast(`已删除文件夹「${target.name}」，其中的连接已移至未分组`, "success");
      void runAutoBackup("folder-deleted");
    } catch (error) {
      pushToast(`删除文件夹失败：${api.errorMessage(error)}`, "error");
    }
  };

  const moveConnection = async (connectionId: string, folderId: string | null) => {
    setDraggingConnectionId(null);
    try {
      const moved = await api.moveConnection(connectionId, folderId);
      setConnections((previous) =>
        previous.map((connection) => (connection.id === moved.id ? moved : connection)),
      );
      const targetName = folderId
        ? folders.find((folder) => folder.id === folderId)?.name ?? "文件夹"
        : "未分组";
      pushToast(`已将「${moved.name}」移动到「${targetName}」`, "success");
      void runAutoBackup("connection-moved");
    } catch (error) {
      pushToast(`移动连接失败：${api.errorMessage(error)}`, "error");
    }
  };

  const effectiveActiveId =
    activeId && tabs.some((tab) => tab.id === activeId)
      ? activeId
      : tabs[tabs.length - 1]?.id ?? null;
  const activeTab = tabs.find((tab) => tab.id === effectiveActiveId) ?? null;
  const activeFolderId = activeTab?.kind === "folder" ? activeTab.folderId : null;
  const activeFolder = activeFolderId
    ? folders.find((folder) => folder.id === activeFolderId) ?? null
    : null;
  const terminalWorkspaceActive = activeTab?.kind === "terminal" || activeTab?.kind === "group";

  useEffect(() => {
    const node = workspaceMainRef.current;
    if (!node) return;
    const update = () => setWorkspaceMainHeight(node.clientHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [terminalWorkspaceActive]);

  const handleQuickConnect = (raw: string): boolean => {
    const parsed = parseSshCommand(raw);
    if (!parsed.ok) {
      pushToast(parsed.error, "error");
      return false;
    }
    const { host, port, username, keyPath } = parsed.value;
    if (username) {
      const match = connections.find(
        (connection) =>
          connection.host.toLowerCase() === host.toLowerCase() &&
          connection.port === port &&
          connection.username === username &&
          (!keyPath || connection.authType === "key"),
      );
      if (match) {
        openSession(match);
        return true;
      }
    }
    setModal({
      mode: "create",
      draft: {
        host,
        port,
        username: username ?? "",
        authType: keyPath ? "key" : "password",
        keyPath: keyPath ?? "",
        folderId: activeFolderId,
      },
    });
    return true;
  };

  const respondHostKey = async (accept: boolean) => {
    const request = hostKeyQueue[0];
    if (!request) return;
    setHostKeyQueue((queue) => queue.filter((item) => item.sessionId !== request.sessionId));
    try {
      await api.respondHostKey(request.sessionId, accept);
    } catch (error) {
      pushToast(`主机指纹确认失败：${api.errorMessage(error)}`, "error");
    }
  };

  const terminalTabs = useMemo(
    () => tabs.filter((tab): tab is TerminalTab => tab.kind === "terminal"),
    [tabs],
  );

  useEffect(() => {
    const hasOpenSsh = terminalTabs.length > 0;
    if (hasOpenSsh !== hadOpenSshRef.current) {
      hadOpenSshRef.current = hasOpenSsh;
      setConnectionCenterCollapsed(hasOpenSsh);
    }
  }, [terminalTabs.length]);
  const singleTerminalTabs = useMemo(
    () => terminalTabs.filter((tab) => !tab.groupId),
    [terminalTabs],
  );
  const groupTabs = useMemo(
    () => tabs.filter((tab): tab is SessionGroupTab => tab.kind === "group"),
    [tabs],
  );
  const activeWorkspaceId =
    activeTab?.kind === "group" || activeTab?.kind === "terminal" ? activeTab.id : null;
  const activeFocusedSession = useMemo(() => {
    if (activeTab?.kind === "terminal") return activeTab;
    if (activeTab?.kind === "group") {
      const focusedId = focusedSessionByGroup[activeTab.id];
      if (focusedId) {
        return terminalTabs.find((tab) => tab.id === focusedId && tab.groupId === activeTab.id) ?? null;
      }
      const children = terminalTabs.filter((tab) => tab.groupId === activeTab.id);
      return children.length === 1 ? children[0] : null;
    }
    return null;
  }, [activeTab, focusedSessionByGroup, terminalTabs]);
  const activeSftpSession =
    activeFocusedSession?.status === "connected" ? activeFocusedSession : null;
  const activeSftpConnectionId = activeSftpSession?.connectionId ?? null;
  const activeSftpConnection =
    connections.find((connection) => connection.id === activeSftpConnectionId) ?? null;
  const activeAiSession =
    activeFocusedSession?.status === "connected" ? activeFocusedSession : null;
  const activeFilePathOwnerId = activeFocusedSession?.id ?? activeWorkspaceId;
  const toggleFilePanelFollow = () => {
    const next = !filePanelFollow;
    setFilePanelFollow(next);
    if (next && activeFilePathOwnerId) {
      const actualCwd = terminalCwdsRef.current[activeFilePathOwnerId];
      if (actualCwd) updateFilePanelPath(activeFilePathOwnerId, actualCwd);
    }
  };
  const showFilePanel = Boolean(
    terminalWorkspaceActive && filePanelOpen && activeWorkspaceId && activeSftpSession,
  );

  const broadcastTargetIds = useMemo(
    () => broadcastTargetIdsForWorkspace(activeTab, terminalTabs),
    [activeTab, terminalTabs],
  );
  const broadcastActive = broadcastEnabled && broadcastTargetIds.length >= 2;

  useEffect(() => {
    if (broadcastEnabled && broadcastTargetIds.length < 2) {
      setBroadcastEnabled(false);
      pushToast("同步输入已关闭：当前窗口里已连接的 SSH 会话不足 2 个", "info");
    }
  }, [broadcastEnabled, broadcastTargetIds.length, pushToast]);

  const toggleBroadcast = () => {
    if (broadcastActive) {
      setBroadcastEnabled(false);
      pushToast("同步输入已关闭", "info");
      return;
    }
    if (broadcastTargetIds.length < 2) {
      pushToast("当前窗口至少连接 2 个 SSH 会话后才能开启同步输入", "info");
      return;
    }
    setBroadcastEnabled(true);
    pushToast(`同步输入已开启：将发送到当前窗口的 ${broadcastTargetIds.length} 个已连接会话`, "success");
  };

  const liveConnectionIds = useMemo(
    () =>
      new Set(
        terminalTabs
          .filter((tab) => tab.status === "connected" || tab.status === "connecting")
          .map((tab) => tab.connectionId),
      ),
    [terminalTabs],
  );

  const hostKeyRequest = hostKeyQueue[0] ?? null;
  const activeFolderConnections =
    activeFolderId === null
      ? []
      : connections.filter((connection) => connection.folderId === activeFolderId);

  const sidebarMaxWidth = Math.max(
    SIDEBAR_MIN_WIDTH,
    Math.min(SIDEBAR_DEFAULT_MAX_WIDTH, viewportWidth - 480),
  );
  const effectiveSidebarWidth = connectionCenterCollapsed
    ? 58
    : clampSidebarWidth(
        sidebarWidth ?? Math.max(290, Math.min(520, viewportWidth * 0.23)),
        viewportWidth,
      );
  const workspaceAvailableWidth = Math.max(0, viewportWidth - effectiveSidebarWidth);
  const reservedFileWidth = showFilePanel ? FILE_PANEL_MIN_WIDTH : 0;
  const availableForAiPanel = Math.max(
    AI_PANEL_MIN_WIDTH,
    workspaceAvailableWidth - reservedFileWidth - MIN_TERMINAL_WIDTH,
  );
  const aiPanelMaxWidth = Math.min(
    AI_PANEL_DEFAULT_MAX_WIDTH,
    Math.max(AI_PANEL_MIN_WIDTH, availableForAiPanel),
  );
  const effectiveAiPanelWidth = clampAiPanelWidth(
    aiPanelWidth ?? defaultAiPanelWidth(viewportWidth),
    availableForAiPanel,
  );
  const availableForStatusPanel = Math.max(
    STATUS_PANEL_MIN_WIDTH,
    workspaceAvailableWidth - reservedFileWidth - MIN_TERMINAL_WIDTH,
  );
  const statusPanelMaxWidth = Math.min(
    STATUS_PANEL_DEFAULT_MAX_WIDTH,
    Math.max(STATUS_PANEL_MIN_WIDTH, availableForStatusPanel),
  );
  const effectiveStatusPanelWidth = clampStatusPanelWidth(
    statusPanelWidth ?? defaultStatusPanelWidth(viewportWidth),
    statusPanelMaxWidth,
  );
  const reservedContentWidth = terminalWorkspaceActive ? MIN_TERMINAL_WIDTH : 240;
  const availableForQuickCommands = Math.max(
    QUICK_COMMANDS_MIN_WIDTH,
    workspaceAvailableWidth - reservedFileWidth - reservedContentWidth,
  );
  const quickCommandsMaxWidth = Math.min(
    QUICK_COMMANDS_DEFAULT_MAX_WIDTH,
    Math.max(QUICK_COMMANDS_MIN_WIDTH, availableForQuickCommands),
  );
  const effectiveQuickCommandsWidth = clampQuickCommandsWidth(
    quickCommandsWidth ?? QUICK_COMMANDS_DEFAULT_WIDTH,
    quickCommandsMaxWidth,
  );
  const sidePanelEstimate =
    (aiPanelOpen && terminalWorkspaceActive ? effectiveAiPanelWidth : 0) +
    (serverStatusOpen && terminalWorkspaceActive ? effectiveStatusPanelWidth : 0) +
    (quickCommandsOpen ? effectiveQuickCommandsWidth : 0);
  const availableForFilePanel = Math.max(
    FILE_PANEL_MIN_WIDTH,
    workspaceAvailableWidth - sidePanelEstimate,
  );
  const filePanelMaxWidth = Math.min(
    FILE_PANEL_DEFAULT_MAX_WIDTH,
    Math.max(FILE_PANEL_MIN_WIDTH, availableForFilePanel - MIN_TERMINAL_WIDTH),
  );
  const effectiveFilePanelWidth = clampFilePanelWidth(
    filePanelWidth ?? Math.min(340, Math.max(258, viewportWidth * 0.21)),
    availableForFilePanel,
  );
  const shellStyle = {
    "--sidebar-width": `${effectiveSidebarWidth}px`,
    "--status-panel-width": `${effectiveStatusPanelWidth}px`,
    "--quick-commands-width": `${effectiveQuickCommandsWidth}px`,
  } as CSSProperties;
  const workspaceRowStyle = {
    "--file-panel-width": `${effectiveFilePanelWidth}px`,
    "--ai-panel-width": `${effectiveAiPanelWidth}px`,
    "--status-panel-width": `${effectiveStatusPanelWidth}px`,
  } as CSSProperties;
  const editorMaxHeight = Math.max(
    EDITOR_MIN_HEIGHT,
    (workspaceMainHeight > 0 ? workspaceMainHeight : 720) - MIN_TERMINAL_HEIGHT,
  );
  const effectiveEditorHeight = clampRemoteEditorHeight(
    editorHeight ?? defaultRemoteEditorHeight(workspaceMainHeight),
    workspaceMainHeight,
  );
  const workspaceMainStyle = {
    "--remote-editor-height": `${effectiveEditorHeight}px`,
  } as CSSProperties;
  const backgroundActive = isAppBackgroundActive(appBackground);
  const terminalBackgroundAlpha = terminalBackgroundAlphaForPalette(
    backgroundActive,
    terminalPalette.colors.background,
  );
  const activeMonitorConnectionId = activeFocusedSession?.connectionId ?? null;
  const activeMonitorConnection =
    connections.find((connection) => connection.id === activeMonitorConnectionId) ?? null;
  const monitorSessionConnected = activeFocusedSession?.status === "connected";

  return (
    <div
      className={`app-shell ${backgroundActive ? "has-app-background" : ""}`}
      style={shellStyle}
    >
      {backgroundActive && (
        <div className="app-background-layer" aria-hidden="true">
          <div
            className="app-background-image"
            style={{
              backgroundImage: `url("${appBackground.dataUrl}")`,
              backgroundSize: appBackground.fit,
              opacity: appBackground.opacity / 100,
              filter: appBackground.blur > 0 ? `blur(${appBackground.blur}px)` : undefined,
              transform: `scale(${1 + Math.min(0.08, appBackground.blur / 300)})`,
            }}
          />
          <div
            className="app-background-dim"
            style={{ opacity: appBackground.dim / 100 }}
          />
        </div>
      )}
      <Sidebar
        connections={connections}
        folders={folders}
        loading={loading}
        centerCollapsed={connectionCenterCollapsed}
        onToggleCenter={() => setConnectionCenterCollapsed((previous) => !previous)}
        appIcon={defaultAppIcon}
        liveConnectionIds={liveConnectionIds}
        activeFolderId={activeFolderId}
        draggingConnectionId={draggingConnectionId}
        onOpenHome={openHome}
        onNew={() => setModal({ mode: "create" })}
        onNewFolder={() => setFolderModal({ mode: "create" })}
        onEditFolder={(folder) => setFolderModal({ mode: "edit", folder })}
        onDeleteFolder={(folder) => setFolderDeleteTarget(folder)}
        onOpenFolder={openFolder}
        onNewInFolder={(folder) =>
          setModal({ mode: "create", draft: { folderId: folder.id } })
        }
        onEdit={(connection) => setModal({ mode: "edit", connection })}
        onDelete={(connection) => setDeleteTarget(connection)}
        onDuplicate={duplicateConnection}
        onNotify={pushToast}
        onConnect={openSession}
        onQuickConnect={handleQuickConnect}
        onConnectionDragStart={setDraggingConnectionId}
        onConnectionDragEnd={() => setDraggingConnectionId(null)}
        onMoveConnection={moveConnection}
      />

      {!connectionCenterCollapsed && (
        <ResizeHandle
          className="sidebar-resize-handle"
          label="调整连接中心宽度"
          value={effectiveSidebarWidth}
          min={SIDEBAR_MIN_WIDTH}
          max={sidebarMaxWidth}
          onChange={(next) => setSidebarWidth(clampSidebarWidth(next, viewportWidth))}
          onCommit={(next) => {
            const clamped = clampSidebarWidth(next, viewportWidth);
            setSidebarWidth(clamped);
            saveSidebarWidth(clamped);
          }}
          onReset={() => {
            setSidebarWidth(null);
            clearSidebarWidth();
          }}
        />
      )}

      <main className="workspace">
        {availableUpdate && !updateBannerDismissed && (
          <UpdateBanner
            version={availableUpdate.version}
            onOpen={() => {
              setSettingsInitialTab("update");
              setSettingsOpen(true);
            }}
            onDismiss={() => setUpdateBannerDismissed(true)}
          />
        )}
        <TabBar
          tabs={tabs}
          folders={folders}
          activeId={effectiveActiveId}
          onSelect={setActiveId}
          onClose={closeTab}
          onCloseConnection={requestCloseConnectionTab}
          onReorder={reorderTabs}
          onCloseAllConnections={requestCloseAllConnections}
          onToggleWindowMaximize={() => void toggleWindowMaximize()}
          windowMaximized={windowMaximized}
          onNew={() => setModal({ mode: "create" })}
          onOpenHome={openHome}
          connectedCount={broadcastTargetIds.length}
          broadcastEnabled={broadcastActive}
          onToggleBroadcast={toggleBroadcast}
          theme={theme}
          themePreference={themePreference}
          terminalPalette={terminalPalette}
          palettePreference={palettePreference}
          onSelectTheme={setThemePreference}
          onSelectPalettePreference={setPalettePreference}
          onOpenPalette={() => setPaletteModalOpen(true)}
          onOpenSettings={() => {
            setSettingsInitialTab("appearance");
            setSettingsOpen(true);
          }}
          filePanelOpen={filePanelOpen}
          terminalWorkspaceActive={terminalWorkspaceActive}
          onToggleFilePanel={() => setFilePanelOpen((previous) => !previous)}
          aiPanelOpen={aiPanelOpen}
          onToggleAiPanel={() =>
            setAiPanelOpen((previous) => {
              const next = !previous;
              if (next) {
                setServerStatusOpen(false);
                setQuickCommandsOpen(false);
              }
              return next;
            })
          }
          serverStatusOpen={serverStatusOpen}
          onToggleServerStatus={() =>
            setServerStatusOpen((previous) => {
              const next = !previous;
              if (next) {
                setAiPanelOpen(false);
                setQuickCommandsOpen(false);
              }
              return next;
            })
          }
          quickCommandsOpen={quickCommandsOpen}
          onToggleQuickCommands={() =>
            setQuickCommandsOpen((previous) => {
              const next = !previous;
              if (next) {
                setAiPanelOpen(false);
                setServerStatusOpen(false);
              }
              return next;
            })
          }
        />

        <div className="workspace-content">
          {activeTab?.kind === "home" && (
            <Welcome
              connections={connections}
              loading={loading}
              onNew={() => setModal({ mode: "create" })}
              onConnect={openSession}
              onClose={() => closeTab("home")}
            />
          )}

          {activeTab?.kind === "folder" && activeFolder && (
            <FolderView
              key={activeFolder.id}
              folder={activeFolder}
              connections={activeFolderConnections}
              liveConnectionIds={liveConnectionIds}
              draggingConnectionId={draggingConnectionId}
              onConnect={openSession}
              onConnectMany={openSelectedSessions}
              onNotify={pushToast}
              onNew={(folder) => setModal({ mode: "create", draft: { folderId: folder.id } })}
              onEditConnection={(connection) => setModal({ mode: "edit", connection })}
              onDeleteConnection={(connection) => setDeleteTarget(connection)}
              onDuplicateConnection={duplicateConnection}
              onEditFolder={(folder) => setFolderModal({ mode: "edit", folder })}
              onConnectionDragStart={setDraggingConnectionId}
              onConnectionDragEnd={() => setDraggingConnectionId(null)}
            />
          )}

          {!activeTab && (
            <EmptyWorkspace
              onOpenHome={openHome}
              onNew={() => setModal({ mode: "create" })}
            />
          )}

          <div
            className={`terminal-workspace-row ${terminalWorkspaceActive ? "is-visible" : ""} ${
              showFilePanel ? "has-file-panel" : ""
            }`}
            style={workspaceRowStyle}
            aria-hidden={!terminalWorkspaceActive}
          >
            {showFilePanel && activeFilePathOwnerId && activeSftpConnectionId && activeSftpConnection && (
              <>
                <FileBrowserPanel
                  key={`${activeFilePathOwnerId}:${activeSftpConnectionId}`}
                  connectionId={activeSftpConnectionId}
                  connectionName={activeSftpConnection.name}
                  requestedPath={filePanelPaths[activeFilePathOwnerId] ?? null}
                  followTerminal={filePanelFollow}
                  realtimeFollow={realtimeCwdSessionIds.has(activeFilePathOwnerId)}
                  onToggleFollow={toggleFilePanelFollow}
                  onPathResolved={(path) => updateFilePanelPath(activeFilePathOwnerId, path)}
                  onClose={() => setFilePanelOpen(false)}
                  onNotify={pushToast}
                  onOpenFile={(entry) =>
                    setEditingFile({ connectionId: activeSftpConnectionId, entry })
                  }
                  refreshNonce={filePanelRefreshNonce}
                />
                <ResizeHandle
                  className="file-panel-resize-handle"
                  label="调整远程文件浏览器宽度"
                  value={effectiveFilePanelWidth}
                  min={FILE_PANEL_MIN_WIDTH}
                  max={filePanelMaxWidth}
                  onChange={(next) =>
                    setFilePanelWidth(clampFilePanelWidth(next, availableForFilePanel))
                  }
                  onCommit={(next) => {
                    const clamped = clampFilePanelWidth(next, availableForFilePanel);
                    setFilePanelWidth(clamped);
                    saveFilePanelWidth(clamped);
                  }}
                  onReset={() => {
                    setFilePanelWidth(null);
                    clearFilePanelWidth();
                  }}
                />
              </>
            )}

            <div
              className="terminal-workspace-main"
              ref={workspaceMainRef}
              style={workspaceMainStyle}
            >
          {editingFile && terminalWorkspaceActive && (
            <>
            <RemoteFileEditor
              key={`${editingFile.connectionId}:${editingFile.entry.path}`}
              connectionId={editingFile.connectionId}
              entry={editingFile.entry}
              appTheme={theme}
              onClose={() => setEditingFile(null)}
              onSaved={() => setFilePanelRefreshNonce((current) => current + 1)}
              onNotify={pushToast}
            />
            <ResizeHandle
              className="remote-editor-resize-handle"
              orientation="horizontal"
              label="调整远程编辑器高度"
              value={effectiveEditorHeight}
              min={EDITOR_MIN_HEIGHT}
              max={editorMaxHeight}
              onChange={(next) =>
                setEditorHeight(clampRemoteEditorHeight(next, workspaceMainHeight))
              }
              onCommit={(next) => {
                const clamped = clampRemoteEditorHeight(next, workspaceMainHeight);
                setEditorHeight(clamped);
                saveEditorHeight(clamped);
              }}
              onReset={() => {
                setEditorHeight(null);
                clearEditorHeight();
              }}
            />
            </>
          )}
          {terminalWorkspaceActive && broadcastActive && (
            <div className="broadcast-bar" role="status">
              <span className="broadcast-bar-icon">
                <Radio size={15} />
              </span>
              <span className="broadcast-bar-copy">
                <strong>同步输入已开启</strong>
                <span>当前终端的输入会同时发送到本窗口的 {broadcastTargetIds.length} 个已连接会话</span>
              </span>
              <button
                type="button"
                className="broadcast-bar-off"
                onClick={() => {
                  setBroadcastEnabled(false);
                  pushToast("同步输入已关闭", "info");
                }}
              >
                关闭同步
              </button>
            </div>
          )}

          <div
            className={`terminal-stack ${activeTab?.kind === "terminal" ? "is-visible" : ""}`}
            aria-hidden={activeTab?.kind !== "terminal"}
          >
            {singleTerminalTabs.map((tab) => (
              <TerminalPane
                key={tab.id}
                tab={tab}
                active={activeTab?.kind === "terminal" && tab.id === activeTab.id}
                focused={activeTab?.kind === "terminal" && tab.id === activeTab.id}
                palette={terminalPalette}
                terminalBackgroundAlpha={terminalBackgroundAlpha}
                highlightRules={highlightRules}
                onStatus={updateTabStatus}
                onClose={closeTab}
                onReconnect={reconnectTab}
                broadcastEnabled={false}
                broadcastTargetIds={[]}
                onInput={(data) => handleTerminalInput(tab.id, data)}
                onCwdReported={handleTerminalCwdReported}
                onAddQuickCommand={openQuickCommandFromSelection}
              />
            ))}
          </div>

          <div
            className={`session-group-stack ${activeTab?.kind === "group" ? "is-visible" : ""}`}
            aria-hidden={activeTab?.kind !== "group"}
          >
            {groupTabs.map((group) => (
              <SessionGroupView
                key={group.id}
                group={group}
                sessions={terminalTabs.filter((tab) => tab.groupId === group.id)}
                active={activeTab?.kind === "group" && activeTab.id === group.id}
                palette={terminalPalette}
                terminalBackgroundAlpha={terminalBackgroundAlpha}
                highlightRules={highlightRules}
                onStatus={updateTabStatus}
                onCloseSession={requestCloseSession}
                onCloseAllSessions={requestCloseAllSessions}
                onToggleWindowMaximize={() => void toggleWindowMaximize()}
                windowMaximized={windowMaximized}
                onReconnect={reconnectTab}
                onAddSession={addSessionToWorkspace}
                onTerminalInput={handleTerminalInput}
                onFocusSession={handleGroupFocus}
                onCwdReported={handleTerminalCwdReported}
                broadcastEnabled={broadcastActive && activeTab?.kind === "group" && activeTab.id === group.id}
                broadcastTargetIds={
                  activeTab?.kind === "group" && activeTab.id === group.id ? broadcastTargetIds : []
                }
                onAddQuickCommand={openQuickCommandFromSelection}
              />
            ))}
          </div>
            </div>
            {aiPanelOpen && terminalWorkspaceActive && (
              <>
                <ResizeHandle
                  className="ai-panel-resize-handle"
                  label="调整 AI 助手宽度"
                  value={effectiveAiPanelWidth}
                  min={AI_PANEL_MIN_WIDTH}
                  max={aiPanelMaxWidth}
                  invert
                  onChange={(next) =>
                    setAiPanelWidth(clampAiPanelWidth(next, availableForAiPanel))
                  }
                  onCommit={(next) => {
                    const clamped = clampAiPanelWidth(next, availableForAiPanel);
                    setAiPanelWidth(clamped);
                    saveAiPanelWidth(clamped);
                  }}
                  onReset={() => {
                    setAiPanelWidth(null);
                    clearAiPanelWidth();
                  }}
                />
                <AiAssistantPanel
                  activeSessionId={activeAiSession?.id ?? null}
                  activeSessionLabel={activeSftpConnection?.name ?? null}
                  aiSettings={aiSettings}
                  onOpenSettings={() => {
                    setSettingsInitialTab("ai");
                    setSettingsOpen(true);
                  }}
                  onRunCommand={runAiCommand}
                  onClose={() => setAiPanelOpen(false)}
                  onNotify={pushToast}
                />
              </>
            )}
            {serverStatusOpen && terminalWorkspaceActive && (
              <>
                <ResizeHandle
                  className="status-panel-resize-handle"
                  label="调整服务器状态宽度"
                  value={effectiveStatusPanelWidth}
                  min={STATUS_PANEL_MIN_WIDTH}
                  max={statusPanelMaxWidth}
                  invert
                  onChange={(next) =>
                    setStatusPanelWidth(clampStatusPanelWidth(next, statusPanelMaxWidth))
                  }
                  onCommit={(next) => {
                    const clamped = clampStatusPanelWidth(next, statusPanelMaxWidth);
                    setStatusPanelWidth(clamped);
                    saveStatusPanelWidth(clamped);
                  }}
                  onReset={() => {
                    setStatusPanelWidth(null);
                    clearStatusPanelWidth();
                  }}
                />
              <ServerStatusPanel
                connectionId={activeMonitorConnectionId}
                connectionName={
                  activeMonitorConnection?.name ??
                  activeSftpConnection?.name ??
                  activeFocusedSession?.name ??
                  null
                }
                connectionHost={
                  activeMonitorConnection?.host ?? activeSftpConnection?.host ?? null
                }
                connected={monitorSessionConnected}
                onClose={() => setServerStatusOpen(false)}
              />
              </>
            )}
          </div>
          {quickCommandsOpen && (
            <>
                <ResizeHandle
                  className="quick-commands-resize-handle"
                  label="调整快捷指令宽度"
                  value={effectiveQuickCommandsWidth}
                  min={QUICK_COMMANDS_MIN_WIDTH}
                  max={quickCommandsMaxWidth}
                  invert
                  onChange={(next) =>
                    setQuickCommandsWidth(clampQuickCommandsWidth(next, quickCommandsMaxWidth))
                  }
                  onCommit={(next) => {
                    const clamped = clampQuickCommandsWidth(next, quickCommandsMaxWidth);
                    setQuickCommandsWidth(clamped);
                    saveQuickCommandsWidth(clamped);
                  }}
                  onReset={() => {
                    setQuickCommandsWidth(null);
                    clearQuickCommandsWidth();
                  }}
                />
            <QuickCommandsPanel
              commands={quickCommands}
              canSend={Boolean(activeFocusedSession?.status === "connected")}
              targetLabel={activeFocusedSession?.name ?? null}
              onSend={(item) => void sendQuickCommand(item)}
              onCreate={() => setQuickCommandModal({ mode: "create" })}
              onEdit={(item) => setQuickCommandModal({ mode: "edit", item })}
              onDelete={setQuickCommandDeleteTarget}
              onClose={() => setQuickCommandsOpen(false)}
            />
            </>
          )}
        </div>
      </main>

      {modal && (
        <ConnectionModal
          key={modal.mode === "edit" ? `edit-${modal.connection.id}` : "create-connection"}
          mode={modal.mode}
          connection={modal.mode === "edit" ? modal.connection : undefined}
          draft={modal.mode === "create" ? modal.draft : undefined}
          folders={folders}
          onClose={() => setModal(null)}
          onSubmit={saveConnection}
        />
      )}

      {folderModal && (
        <FolderModal
          key={folderModal.mode === "edit" ? `edit-folder-${folderModal.folder.id}` : "create-folder"}
          mode={folderModal.mode}
          folder={folderModal.mode === "edit" ? folderModal.folder : undefined}
          onClose={() => setFolderModal(null)}
          onSubmit={saveFolder}
        />
      )}

      {connectionClosePrompt && (
        <ConfirmDialog
          title={
            connectionClosePrompt.mode === "all"
              ? "关闭全部 SSH 连接？"
              : connectionClosePrompt.mode === "group-sessions"
                ? "关闭全部子会话？"
                : connectionClosePrompt.mode === "session"
                  ? "关闭这个会话？"
                  : "关闭这个连接？"
          }
          description={
            connectionClosePrompt.mode === "all" ? (
              <>
                确定关闭全部已打开的 SSH 连接吗？
                <br />
                <span className="confirm-subtext">
                  将断开 {connectionClosePrompt.count} 个连接标签及其会话，首页和文件夹页面会保留。
                </span>
                <br />
                <span className="confirm-subtext">确认后，之后关闭 SSH 将不再提示。</span>
              </>
            ) : connectionClosePrompt.mode === "group-sessions" ? (
              <>
                确定关闭 <strong>「{connectionClosePrompt.title}」</strong> 下的全部子会话吗？
                <br />
                <span className="confirm-subtext">
                  将断开 {connectionClosePrompt.count} 个 SSH 会话，并关闭这个工作区标签。
                </span>
                <br />
                <span className="confirm-subtext">确认后，之后关闭 SSH 将不再提示。</span>
              </>
            ) : connectionClosePrompt.mode === "session" ? (
              <>
                确定断开并关闭 <strong>「{connectionClosePrompt.title}」</strong> 吗？
                <br />
                <span className="confirm-subtext">该 SSH 会话会立即断开，此操作无法撤销。</span>
                <br />
                <span className="confirm-subtext">确认后，之后关闭 SSH 将不再提示。</span>
              </>
            ) : (
              <>
                确定断开并关闭 <strong>「{connectionClosePrompt.title}」</strong> 吗？
                <br />
                <span className="confirm-subtext">其中的 SSH 会话会立即断开，此操作无法撤销。</span>
                <br />
                <span className="confirm-subtext">确认后，之后关闭 SSH 将不再提示。</span>
              </>
            )
          }
          confirmLabel={
            connectionClosePrompt.mode === "all" || connectionClosePrompt.mode === "group-sessions"
              ? "关闭所有"
              : connectionClosePrompt.mode === "session"
                ? "关闭会话"
                : "关闭连接"
          }
          busyLabel="正在关闭…"
          tone="danger"
          onCancel={() => setConnectionClosePrompt(null)}
          onConfirm={confirmConnectionClose}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="删除这个 SSH 连接？"
          description={
            <>
              确定要删除连接 <strong>「{deleteTarget.name}」</strong> 吗？
              <br />
              <span className="confirm-subtext">
                本机保存的密码和私钥口令会一并移除，此操作无法撤销。已经打开的终端会话不受影响。
              </span>
            </>
          }
          confirmLabel="删除连接"
          busyLabel="正在删除…"
          tone="danger"
          onCancel={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
        />
      )}

      {folderDeleteTarget && (
        <ConfirmDialog
          title="删除这个文件夹？"
          description={
            <>
              确定要删除文件夹 <strong>「{folderDeleteTarget.name}」</strong> 吗？
              <br />
              <span className="confirm-subtext">
                文件夹中的 SSH 连接不会被删除，它们会移动到「未分组」。已保存的密码和私钥配置保持不变。
              </span>
            </>
          }
          confirmLabel="删除文件夹"
          busyLabel="正在删除…"
          tone="danger"
          onCancel={() => setFolderDeleteTarget(null)}
          onConfirm={confirmDeleteFolder}
        />
      )}

      {hostKeyRequest && (
        <HostKeyModal
          key={`${hostKeyRequest.sessionId}:${hostKeyRequest.fingerprint}:${hostKeyRequest.changed}`}
          request={hostKeyRequest}
          onRespond={respondHostKey}
        />
      )}

      {quickCommandModal && (
        <QuickCommandModal
          mode={quickCommandModal.mode}
          command={quickCommandModal.mode === "edit" ? quickCommandModal.item : null}
          initialCommand={quickCommandModal.mode === "create" ? quickCommandModal.command ?? "" : ""}
          onClose={() => setQuickCommandModal(null)}
          onSubmit={persistQuickCommand}
        />
      )}

      {quickCommandDeleteTarget && (
        <ConfirmDialog
          title={`删除快捷指令「${quickCommandDeleteTarget.name}」？`}
          description="删除后不会影响已经发送到服务器的命令，之后仍可重新添加。"
          confirmLabel="删除指令"
          busyLabel="正在删除…"
          tone="danger"
          onCancel={() => setQuickCommandDeleteTarget(null)}
          onConfirm={async () => {
            setQuickCommands((previous) => removeQuickCommand(previous, quickCommandDeleteTarget.id));
            setQuickCommandDeleteTarget(null);
            pushToast("快捷指令已删除", "success");
          }}
        />
      )}

      {paletteModalOpen && (
        <TerminalPaletteModal
          preference={palettePreference}
          appTheme={theme}
          highlightRules={highlightRules}
          onChange={setPalettePreference}
          onHighlightRulesChange={setHighlightRules}
          onClose={() => setPaletteModalOpen(false)}
        />
      )}

      {backupModalOpen && (
        <BackupModal
          connections={connections}
          folders={folders}
          onClose={() => setBackupModalOpen(false)}
          onNotify={pushToast}
          onImported={async () => {
            await refreshData();
            void runAutoBackup("manual-backup-imported");
          }}
        />
      )}

      {updateInstallPrompt && availableUpdate && (
        <ConfirmDialog
          title={`升级到 v${availableUpdate.version}？`}
          description={
            <>
              将下载并安装新版本，完成后 Ferro SSH 会重新启动。安装过程会请求管理员权限。
              <br />
              <span className="confirm-subtext">当前已打开的 SSH 会话会断开，请先确认没有未保存的远程编辑。</span>
            </>
          }
          extra={updateInstalling ? <UpdateProgressBar progress={updateProgress} /> : null}
          confirmLabel="开始升级"
          busyLabel="正在升级…"
          tone="primary"
          onCancel={() => {
            if (!updateInstalling) setUpdateInstallPrompt(false);
          }}
          onConfirm={confirmInstallUpdate}
        />
      )}

      {settingsOpen && (
      <SettingsModal
        initialTab={settingsInitialTab}
        theme={theme}
        themePreference={themePreference}
        appIcon={defaultAppIcon}
        onSelectAppIcon={setDefaultAppIcon}
          palettePreference={palettePreference}
          currentPalette={terminalPalette}
          highlightEnabled={highlightRules.filter((rule) => rule.enabled).length}
          highlightTotal={highlightRules.length}
          onSelectTheme={setThemePreference}
          onSelectPalette={setPalettePreference}
          onOpenPalette={() => {
            setSettingsOpen(false);
            setPaletteModalOpen(true);
          }}
          onOpenBackup={() => {
            setSettingsOpen(false);
            setBackupModalOpen(true);
          }}
          background={appBackground}
          backgroundBusy={backgroundBusy}
          onChooseBackground={chooseBackgroundImage}
          onClearBackground={clearBackgroundImage}
          onUpdateBackgroundOptions={updateBackgroundOptions}
          onResetBackgroundOptions={resetBackgroundOptions}
          autoBackupSettings={autoBackupSettings}
          autoBackups={autoBackups}
          autoBackupBusy={autoBackupBusy}
          onUpdateAutoBackupSettings={updateAutoBackupSettings}
          onRunAutoBackup={() => runAutoBackup("manual")}
          onRestoreAutoBackup={restoreAutoBackup}
          aiSettings={aiSettings}
          aiBusy={aiBusy}
          onSaveAiSettings={saveAiSettings}
          currentVersion={currentVersion}
          availableUpdate={availableUpdate}
          updateChecking={updateChecking}
          updateInstalling={updateInstalling}
          updateProgress={updateProgress}
          updateStatus={updateStatus}
          onCheckUpdate={() => void runUpdateCheck(true)}
          onInstallUpdate={() => setUpdateInstallPrompt(true)}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {appClosePrompt && (
        <ConfirmDialog
          title="关闭 Ferro SSH？"
          description={
            <>
              确定要关闭软件吗？
              <br />
              <span className="confirm-subtext">
                {terminalTabs.length > 0
                  ? `当前有 ${terminalTabs.length} 个 SSH 会话，关闭后会全部断开。未保存的远程编辑也会丢失。`
                  : "关闭后当前窗口会退出。"}
              </span>
            </>
          }
          confirmLabel="关闭软件"
          busyLabel="正在关闭…"
          tone="danger"
          onCancel={() => setAppClosePrompt(false)}
          onConfirm={confirmAppClose}
        />
      )}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((previous) => previous.filter((toast) => toast.id !== id))}
      />
    </div>
  );
}
