import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  Activity,
  Folder,
  FolderOpen,
  Bot,
  House,
  LayoutGrid,
  LoaderCircle,
  Moon,
  Plus,
  Radio,
  Settings,
  SquareTerminal,
  Sun,
  Terminal,
  X,
} from "lucide-react";
import ConnectionTabMenu, { tabMenuPosition } from "./ConnectionTabMenu";
import ThemeQuickMenu from "./ThemeQuickMenu";
import StatusIcon from "./StatusIcon";
import { folderColorStyle } from "../lib/folderColors";
import {
  canDragWorkspaceTab,
  type TabDropPlace,
} from "../lib/tabOrder";
import type {
  TerminalPalette,
  TerminalPalettePreference,
} from "../lib/terminalThemes";
import type { Folder as FolderModel, TerminalTab, Theme, ThemePreference, WorkspaceTab } from "../types";

interface TabBarProps {
  tabs: WorkspaceTab[];
  folders: FolderModel[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onCloseConnection: (id: string) => void;
  onReorder: (draggedId: string, targetId: string, place: TabDropPlace) => void;
  onCloseAllConnections: () => void;
  onToggleWindowMaximize: () => void;
  windowMaximized: boolean;
  onNew: () => void;
  onOpenHome: () => void;
  connectedCount: number;
  broadcastEnabled: boolean;
  onToggleBroadcast: () => void;
  theme: Theme;
  themePreference: ThemePreference;
  terminalPalette: TerminalPalette;
  palettePreference: TerminalPalettePreference;
  onSelectTheme: (theme: ThemePreference) => void;
  onSelectPalettePreference: (preference: TerminalPalettePreference) => void;
  onOpenPalette: () => void;
  onOpenSettings: () => void;
  filePanelOpen: boolean;
  terminalWorkspaceActive: boolean;
  onToggleFilePanel: () => void;
  aiPanelOpen: boolean;
  onToggleAiPanel: () => void;
  serverStatusOpen: boolean;
  onToggleServerStatus: () => void;
  quickCommandsOpen: boolean;
  onToggleQuickCommands: () => void;
}

const STATUS_LABEL: Record<TerminalTab["status"], string> = {
  connecting: "正在连接",
  connected: "已连接",
  disconnected: "已断开",
  error: "连接失败",
};

export default function TabBar({
  tabs,
  folders,
  activeId,
  onSelect,
  onClose,
  onCloseConnection,
  onReorder,
  onCloseAllConnections,
  onToggleWindowMaximize,
  windowMaximized,
  onNew,
  onOpenHome,
  connectedCount,
  broadcastEnabled,
  onToggleBroadcast,
  theme,
  themePreference,
  terminalPalette,
  palettePreference,
  onSelectTheme,
  onSelectPalettePreference,
  onOpenPalette,
  onOpenSettings,
  filePanelOpen,
  terminalWorkspaceActive,
  onToggleFilePanel,
  aiPanelOpen,
  onToggleAiPanel,
  serverStatusOpen,
  onToggleServerStatus,
  quickCommandsOpen,
  onToggleQuickCommands,
}: TabBarProps) {
  const homeOpen = tabs.some((tab) => tab.kind === "home");
  const [quickThemeOpen, setQuickThemeOpen] = useState(false);
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; id: string; title: string } | null>(
    null,
  );
  const themeQuickAnchorRef = useRef<HTMLDivElement | null>(null);
  const themePressTimerRef = useRef<number | null>(null);
  const themeLongPressedRef = useRef(false);
  const tabsScrollRef = useRef<HTMLDivElement | null>(null);
  const suppressClickRef = useRef(false);
  const dragSessionRef = useRef<{
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    dragging: boolean;
  } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropHint, setDropHint] = useState<{ id: string; place: TabDropPlace } | null>(null);

  useEffect(() => {
    if (!quickThemeOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest(".theme-quick-anchor")) setQuickThemeOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setQuickThemeOpen(false);
    };
    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [quickThemeOpen]);

  useEffect(
    () => () => {
      if (themePressTimerRef.current !== null) {
        window.clearTimeout(themePressTimerRef.current);
      }
    },
    [],
  );

  const clearThemePressTimer = () => {
    if (themePressTimerRef.current !== null) {
      window.clearTimeout(themePressTimerRef.current);
      themePressTimerRef.current = null;
    }
  };

  const tabDropFromPoint = (clientX: number, clientY: number, draggedId: string) => {
    const hit = document.elementFromPoint(clientX, clientY);
    const tabElement = hit?.closest("[data-tab-id]") as HTMLElement | null;
    const targetId = tabElement?.dataset.tabId;
    if (!tabElement || !targetId) return null;
    const rect = tabElement.getBoundingClientRect();
    let place: TabDropPlace = clientX < rect.left + rect.width / 2 ? "before" : "after";
    if (targetId === "home" && place === "before") place = "after";
    if (targetId === draggedId) return { id: targetId, place };
    return { id: targetId, place };
  };

  const autoScrollTabs = (clientX: number) => {
    const scroller = tabsScrollRef.current;
    if (!scroller) return;
    const rect = scroller.getBoundingClientRect();
    if (clientX < rect.left + 28) scroller.scrollLeft -= 18;
    else if (clientX > rect.right - 28) scroller.scrollLeft += 18;
  };

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || event.pointerId !== session.pointerId) return;
      const distance = Math.hypot(event.clientX - session.startX, event.clientY - session.startY);
      if (!session.dragging) {
        if (distance < 6) return;
        session.dragging = true;
        suppressClickRef.current = true;
        setDraggingId(session.id);
      }
      event.preventDefault();
      autoScrollTabs(event.clientX);
      setDropHint(tabDropFromPoint(event.clientX, event.clientY, session.id));
    };

    const finishDrag = (event: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || event.pointerId !== session.pointerId) return;
      const dragged = session.dragging;
      const hint = dragged ? tabDropFromPoint(event.clientX, event.clientY, session.id) : null;
      dragSessionRef.current = null;
      setDraggingId(null);
      setDropHint(null);
      if (dragged && hint && hint.id !== session.id) {
        onReorder(session.id, hint.id, hint.place);
      }
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
    };
  }, [onReorder]);

  const startTabDrag = (event: ReactPointerEvent<HTMLDivElement>, tab: WorkspaceTab) => {
    if (event.button !== 0) return;
    if ((event.target as Element | null)?.closest(".tab-close")) return;
    if (!canDragWorkspaceTab(tab)) return;
    dragSessionRef.current = {
      id: tab.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
    };
  };

  const selectTab = (id: string) => {
    if (suppressClickRef.current) return;
    onSelect(id);
  };

  const tabDragClass = (id: string) => {
    const classes: string[] = [];
    if (draggingId === id) classes.push("is-dragging");
    if (dropHint?.id === id && draggingId && draggingId !== id) {
      classes.push(dropHint.place === "before" ? "drop-before" : "drop-after");
    }
    return classes.length > 0 ? ` ${classes.join(" ")}` : "";
  };

  const openConnectionTabMenu = (
    event: { preventDefault: () => void; clientX: number; clientY: number },
    id: string,
    title: string,
  ) => {
    event.preventDefault();
    setTabMenu({
      id,
      title,
      ...tabMenuPosition(event.clientX, event.clientY),
    });
  };

  return (
    <div className="tabbar">
      <div className="tabs-scroll" ref={tabsScrollRef}>
        {tabs.map((tab) => {
          if (tab.kind === "group") {
            const children = tabs.filter(
              (item): item is TerminalTab => item.kind === "terminal" && item.groupId === tab.id,
            );
            const connecting = children.some((item) => item.status === "connecting");
            const connectedCount = children.filter((item) => item.status === "connected").length;
            const status: TerminalTab["status"] = connecting
              ? "connecting"
              : children.some((item) => item.status === "connected")
                ? "connected"
                : children.some((item) => item.status === "error")
                  ? "error"
                  : "disconnected";
            const connectionWorkspace = tab.mode === "connection";
            return (
              <div
                key={tab.id}
                className={`session-tab tab-kind-group ${tab.id === activeId ? "active" : ""}${tabDragClass(tab.id)}`}
                role="tab"
                aria-selected={tab.id === activeId}
                data-tab-id={tab.id}
                data-group-tab-id={tab.id}
                onPointerDown={(event) => startTabDrag(event, tab)}
                onContextMenu={(event) => openConnectionTabMenu(event, tab.id, tab.title)}
              >
                <button
                  type="button"
                  className="tab-select"
                  onClick={() => selectTab(tab.id)}
                  title={
                    connectionWorkspace
                      ? `${tab.title} · ${children.length} 个同机会话 · ${connectedCount} 个已连接 · 拖动可调整顺序`
                      : `${tab.title} · ${children.length} 个终端 · ${connectedCount} 个已连接 · 拖动可调整顺序`
                  }
                >
                  {connectionWorkspace ? (
                    <StatusIcon status={status} size={20} className={`tab-kind-icon group-status-${status}`} />
                  ) : (
                    <LayoutGrid size={14} className={`tab-kind-icon group-status-${status}`} />
                  )}
                  <span className="tab-label">
                    {tab.title}
                    {connectionWorkspace ? (
                      children.length > 1 && (
                        <span className="tab-workspace-count">{children.length}</span>
                      )
                    ) : (
                      <> · {children.length}</>
                    )}
                  </span>
                  {!connectionWorkspace && connecting && (
                    <LoaderCircle size={13} className="spin tab-loading" />
                  )}
                </button>
                <button
                  type="button"
                  className="tab-close"
                  onClick={(event) => event.stopPropagation()}
                  onDoubleClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onCloseConnection(tab.id);
                  }}
                  aria-label={`双击关闭${tab.title}`}
                  title="双击关闭该窗口的全部终端"
                >
                  <X size={14} />
                </button>
              </div>
            );
          }

          if (tab.kind === "home") {
            return (
              <div
                key={tab.id}
                className={`session-tab tab-kind-home ${tab.id === activeId ? "active" : ""}${tabDragClass(tab.id)}`}
                role="tab"
                aria-selected={tab.id === activeId}
                data-tab-id={tab.id}
              >
                <button
                  type="button"
                  className="tab-select"
                  onClick={() => selectTab(tab.id)}
                  title="首页 · 连接到你的每一台服务器"
                >
                  <House size={14} className="tab-kind-icon" />
                  <span className="tab-label">首页</span>
                </button>
                <button
                  type="button"
                  className="tab-close"
                  onClick={() => onClose(tab.id)}
                  aria-label="关闭首页"
                  title="关闭首页"
                >
                  <X size={14} />
                </button>
              </div>
            );
          }

          if (tab.kind === "folder") {
            const folder = folders.find((item) => item.id === tab.folderId);
            return (
              <div
                key={tab.id}
                className={`session-tab tab-kind-folder ${tab.id === activeId ? "active" : ""}${tabDragClass(tab.id)}`}
                role="tab"
                aria-selected={tab.id === activeId}
                data-tab-id={tab.id}
                style={folderColorStyle(folder?.color)}
                onPointerDown={(event) => startTabDrag(event, tab)}
              >
                <button
                  type="button"
                  className="tab-select"
                  onClick={() => selectTab(tab.id)}
                  title={`文件夹「${folder?.name ?? "已删除"}」 · 拖动可调整顺序`}
                >
                  <Folder
                    size={14}
                    className="tab-kind-icon folder-tab-icon"
                    fill="currentColor"
                    strokeWidth={1.6}
                  />
                  <span className="tab-label">{folder?.name ?? "文件夹"}</span>
                </button>
                <button
                  type="button"
                  className="tab-close"
                  onClick={() => onClose(tab.id)}
                  aria-label={`关闭文件夹 ${folder?.name ?? ""}`}
                  title="关闭文件夹页面"
                >
                  <X size={14} />
                </button>
              </div>
            );
          }

          if (tab.groupId) return null;

          return (
            <div
              key={tab.id}
              className={`session-tab ${tab.id === activeId ? "active" : ""} status-${tab.status}${tabDragClass(tab.id)}`}
              role="tab"
              aria-selected={tab.id === activeId}
              data-tab-id={tab.id}
              onPointerDown={(event) => startTabDrag(event, tab)}
              onContextMenu={(event) => openConnectionTabMenu(event, tab.id, tab.name)}
            >
              <button
                type="button"
                className="tab-select"
                onClick={() => selectTab(tab.id)}
                title={`${tab.username}@${tab.host}:${tab.port} · ${STATUS_LABEL[tab.status]} · 拖动可调整顺序`}
              >
                <StatusIcon status={tab.status} size={19} className="tab-terminal-status-icon" />
                <span className="tab-label">{tab.name}</span>
              </button>
              <button
                type="button"
                className="tab-close"
                onClick={(event) => event.stopPropagation()}
                onDoubleClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onCloseConnection(tab.id);
                }}
                aria-label={`双击关闭 ${tab.name}`}
                title="双击关闭会话"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
      <button type="button" className="tab-new" onClick={onNew} title="新建连接" aria-label="新建连接">
        <Plus size={17} />
      </button>
      {!homeOpen && (
        <button
          type="button"
          className="tab-new tab-home-restore"
          onClick={onOpenHome}
          title="打开首页"
          aria-label="打开首页"
        >
          <House size={15} />
        </button>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={broadcastEnabled}
        className={`broadcast-toggle ${broadcastEnabled ? "is-active" : ""}`}
        onClick={onToggleBroadcast}
        disabled={connectedCount < 2}
        title={
          connectedCount < 2
            ? "当前窗口至少连接 2 个 SSH 会话后可同步输入"
            : broadcastEnabled
              ? `关闭同步输入（当前窗口 ${connectedCount} 个已连接会话）`
              : `开启同步输入：把当前终端的输入发送到本窗口的 ${connectedCount} 个已连接会话`
        }
      >
        <Radio size={14} />
        <span className="broadcast-toggle-label">同步输入</span>
        {broadcastEnabled && <span className="broadcast-toggle-count">{connectedCount}</span>}
      </button>
      <div className="tabbar-actions">
        <button
          type="button"
          className={`topbar-button server-status-toggle ${serverStatusOpen ? "is-open" : ""}`}
          onClick={onToggleServerStatus}
          disabled={!terminalWorkspaceActive}
          title={
            terminalWorkspaceActive
              ? serverStatusOpen
                ? "关闭服务器状态面板"
                : "打开服务器状态（CPU、内存、磁盘分区与进程）"
              : "打开 SSH 终端后可查看服务器状态"
          }
          aria-label={serverStatusOpen ? "关闭服务器状态" : "打开服务器状态"}
          aria-pressed={serverStatusOpen && terminalWorkspaceActive}
        >
          <Activity size={15} />
          <span>状态</span>
        </button>
        <button
          type="button"
          className={`topbar-button quick-commands-toggle ${quickCommandsOpen ? "is-open" : ""}`}
          onClick={onToggleQuickCommands}
          title={quickCommandsOpen ? "关闭快捷指令" : "打开快捷指令，快速发送常用命令"}
          aria-label={quickCommandsOpen ? "关闭快捷指令" : "打开快捷指令"}
          aria-pressed={quickCommandsOpen}
        >
          <SquareTerminal size={15} />
          <span>指令</span>
        </button>
        <button
          type="button"
          className={`topbar-button ai-panel-toggle ${aiPanelOpen ? "is-open" : ""}`}
          onClick={onToggleAiPanel}
          disabled={!terminalWorkspaceActive}
          title={
            terminalWorkspaceActive
              ? aiPanelOpen
                ? "关闭 AI 助手"
                : "打开 AI 助手（读取当前终端输出、对话并确认执行命令）"
              : "打开 SSH 终端后可使用 AI 助手"
          }
          aria-label={aiPanelOpen ? "关闭 AI 助手" : "打开 AI 助手"}
          aria-pressed={aiPanelOpen && terminalWorkspaceActive}
        >
          <Bot size={15} />
          <span>AI</span>
        </button>
        <button
          type="button"
          className={`topbar-button file-panel-toggle ${
            filePanelOpen && terminalWorkspaceActive ? "is-open" : ""
          }`}
          onClick={onToggleFilePanel}
          disabled={!terminalWorkspaceActive}
          title={
            terminalWorkspaceActive
              ? filePanelOpen
                ? "收起远程文件面板"
                : "显示远程文件面板（可在其中上传、下载和拖拽文件）"
              : "连接 SSH 后可显示远程文件面板"
          }
          aria-label={filePanelOpen ? "收起远程文件面板" : "显示远程文件面板"}
          aria-pressed={filePanelOpen && terminalWorkspaceActive}
        >
          <FolderOpen size={15} />
          <span>文件</span>
        </button>
        <div className="theme-quick-anchor" ref={themeQuickAnchorRef}>
          <button
            type="button"
            className={`topbar-button theme-quick-trigger ${quickThemeOpen ? "is-open" : ""}`}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              themeLongPressedRef.current = false;
              clearThemePressTimer();
              themePressTimerRef.current = window.setTimeout(() => {
                themePressTimerRef.current = null;
                themeLongPressedRef.current = true;
                setQuickThemeOpen(true);
              }, 480);
            }}
            onPointerUp={clearThemePressTimer}
            onPointerLeave={clearThemePressTimer}
            onPointerCancel={clearThemePressTimer}
            onContextMenu={(event) => {
              event.preventDefault();
              clearThemePressTimer();
              setQuickThemeOpen(true);
            }}
            onClick={() => {
              if (themeLongPressedRef.current) {
                themeLongPressedRef.current = false;
                return;
              }
              if (quickThemeOpen) {
                setQuickThemeOpen(false);
                return;
              }
              onSelectTheme(theme === "dark" ? "light" : "dark");
            }}
            title={
              theme === "dark"
                ? "点击切换到亮色主题 · 长按或右键快速选择主题"
                : "点击切换到暗色主题 · 长按或右键快速选择主题"
            }
            aria-label={
              theme === "dark"
                ? "切换到亮色主题；长按打开快速主题面板"
                : "切换到暗色主题；长按打开快速主题面板"
            }
            aria-haspopup="dialog"
            aria-expanded={quickThemeOpen}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          {quickThemeOpen && (
            <ThemeQuickMenu
              theme={theme}
              themePreference={themePreference}
              palettePreference={palettePreference}
              currentPalette={terminalPalette}
              onSelectTheme={onSelectTheme}
              onSelectPalette={onSelectPalettePreference}
              onOpenFull={() => {
                setQuickThemeOpen(false);
                onOpenPalette();
              }}
            />
          )}
        </div>
        <button
          type="button"
          className="topbar-button settings-button"
          onClick={onOpenSettings}
          title="设置：终端外观、自动备份、AI 助手与软件更新"
          aria-label="打开设置"
        >
          <Settings size={16} />
          <span>设置</span>
        </button>
      </div>
      {tabMenu && (
        <ConnectionTabMenu
          x={tabMenu.x}
          y={tabMenu.y}
          title={tabMenu.title}
          windowMaximized={windowMaximized}
          onClose={() => onCloseConnection(tabMenu.id)}
          onToggleWindowMaximize={onToggleWindowMaximize}
          onCloseAll={onCloseAllConnections}
          onDismiss={() => setTabMenu(null)}
        />
      )}
    </div>
  );
}
