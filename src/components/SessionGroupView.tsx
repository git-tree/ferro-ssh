import { useCallback, useEffect, useState } from "react";
import { LayoutGrid, LoaderCircle, Maximize2, Minimize2, Plus, Terminal, X } from "lucide-react";
import ConnectionTabMenu, { tabMenuPosition } from "./ConnectionTabMenu";
import TerminalPane from "./TerminalPane";
import StatusIcon from "./StatusIcon";
import type { TerminalHighlightRule } from "../lib/terminalHighlight";
import type { TerminalPalette } from "../lib/terminalThemes";
import type { TerminalSplitDirection } from "./TerminalContextMenu";
import type {
  SessionGroupTab,
  SessionStatus,
  TabInfo as TerminalTab,
} from "../types";

interface SessionGroupViewProps {
  group: SessionGroupTab;
  sessions: TerminalTab[];
  active: boolean;
  palette: TerminalPalette;
  terminalBackgroundAlpha?: number;
  highlightRules: TerminalHighlightRule[];
  onStatus: (sessionId: string, status: SessionStatus, message: string) => void;
  onCloseSession: (sessionId: string) => void;
  onCloseAllSessions: (groupId: string) => void;
  onToggleWindowMaximize: () => void;
  windowMaximized: boolean;
  onReconnect: (tab: TerminalTab) => void;
  onAddSession: (group: SessionGroupTab, connectionId?: string | null) => string | null;
  onTerminalInput?: (sessionId: string, data: string) => void;
  onFocusSession?: (groupId: string, sessionId: string) => void;
  onCwdReported?: (sessionId: string, path: string) => void;
  broadcastEnabled: boolean;
  broadcastTargetIds: string[];
  onAddQuickCommand?: (command: string) => void;
}

const STATUS_TEXT: Record<SessionStatus, string> = {
  connecting: "连接中",
  connected: "已连接",
  disconnected: "已断开",
  error: "失败",
};

export default function SessionGroupView({
  group,
  sessions,
  active,
  palette,
  terminalBackgroundAlpha = 1,
  highlightRules,
  onStatus,
  onCloseSession,
  onCloseAllSessions,
  onToggleWindowMaximize,
  windowMaximized,
  onReconnect,
  onAddSession,
  onTerminalInput,
  onFocusSession,
  onCwdReported,
  broadcastEnabled,
  broadcastTargetIds,
  onAddQuickCommand,
}: SessionGroupViewProps) {
  const [focusedId, setFocusedId] = useState<string | null>(() => sessions[0]?.id ?? null);
  const [maximizedId, setMaximizedId] = useState<string | null>(null);
  const [splitDirection, setSplitDirection] = useState<TerminalSplitDirection | null>(null);
  const [splitIds, setSplitIds] = useState<string[] | null>(null);
  const [sessionMenu, setSessionMenu] = useState<{
    x: number;
    y: number;
    id: string;
    title: string;
  } | null>(null);
  const dismissSessionMenu = useCallback(() => setSessionMenu(null), []);

  const openSessionMenu = (
    event: {
      preventDefault: () => void;
      stopPropagation: () => void;
      clientX: number;
      clientY: number;
    },
    id: string,
    title: string,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setSessionMenu({
      id,
      title,
      ...tabMenuPosition(event.clientX, event.clientY),
    });
  };

  useEffect(() => {
    setFocusedId((previous) =>
      previous && sessions.some((session) => session.id === previous)
        ? previous
        : sessions[0]?.id ?? null,
    );
    setMaximizedId((previous) =>
      previous && sessions.some((session) => session.id === previous) ? previous : null,
    );
    setSplitIds((previous) => {
      if (!previous) return previous;
      const alive = previous.filter((id) => sessions.some((session) => session.id === id));
      const required = previous.length >= 4 ? 4 : 2;
      if (alive.length < required) {
        setSplitDirection(null);
        return null;
      }
      return alive;
    });
  }, [sessions]);

  useEffect(() => {
    if (active && focusedId) onFocusSession?.(group.id, focusedId);
  }, [active, focusedId, group.id, onFocusSession]);

  const toggleMaximize = (sessionId: string) => {
    setFocusedId(sessionId);
    setMaximizedId((previous) => (previous === sessionId ? null : sessionId));
  };

  const splitActive = Boolean(splitDirection && splitIds);

  const splitLayout = (sessionId: string, direction: TerminalSplitDirection) => {
    const current = sessions.find((session) => session.id === sessionId) ?? sessions[0];
    if (!current) return;
    const needed = direction === "quad" ? 4 : 2;
    const ids = [current.id];
    const candidates = [
      ...(splitIds ?? []),
      ...sessions.map((session) => session.id),
    ].filter((id, index, all) => id !== current.id && all.indexOf(id) === index);
    for (const id of candidates) {
      if (ids.length >= needed) break;
      if (sessions.some((session) => session.id === id)) ids.push(id);
    }
    while (ids.length < needed) {
      const added = onAddSession(group, current.connectionId);
      if (!added) break;
      ids.push(added);
    }
    if (ids.length < needed) return;
    setFocusedId(current.id);
    setMaximizedId(null);
    setSplitDirection(direction);
    setSplitIds(ids);
  };

  const unsplitLayout = () => {
    setSplitDirection(null);
    setSplitIds(null);
  };

  const splitPaneProps = (sessionId: string) => ({
    splitActive,
    onSplit: (direction: TerminalSplitDirection) => splitLayout(sessionId, direction),
    onUnsplit: unsplitLayout,
  });

  const sessionTabMenu = sessionMenu ? (
    <ConnectionTabMenu
      x={sessionMenu.x}
      y={sessionMenu.y}
      title={sessionMenu.title}
      windowMaximized={windowMaximized}
      onClose={() => onCloseSession(sessionMenu.id)}
      onToggleWindowMaximize={onToggleWindowMaximize}
      onCloseAll={() => onCloseAllSessions(group.id)}
      onDismiss={dismissSessionMenu}
    />
  ) : null;

  if (group.mode === "connection") {
    const first = sessions[0];
    return (
      <div
        className={`session-group connection-workspace ${active ? "is-visible" : ""}`}
        data-group-id={group.id}
        aria-hidden={!active}
      >
        <div className="connection-workspace-bar">
          <div className="connection-workspace-identity">
            <span className="connection-workspace-icon">
              <Terminal size={14} />
            </span>
            <span className="connection-workspace-title">{group.title}</span>
            {first && (
              <span className="connection-workspace-host">
                {first.username}@{first.host}:{first.port}
              </span>
            )}
          </div>

          <div
            className="connection-session-tabs"
            role="tablist"
            aria-label={`${group.title} 的会话`}
          >
            {sessions.map((session, index) => {
              const selected = focusedId === session.id;
              return (
                <div
                  key={session.id}
                  className={`connection-session-tab status-${session.status} ${
                    selected ? "is-active" : ""
                  }`}
                  data-session-id={session.id}
                  onContextMenu={(event) =>
                    openSessionMenu(event, session.id, `${group.title} · 会话 ${index + 1}`)
                  }
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className="connection-session-select"
                    onClick={() => {
                      setFocusedId(session.id);
                      if (splitIds && !splitIds.includes(session.id)) {
                        setSplitIds((previous) => {
                          if (!previous) return previous;
                          const next = [...previous];
                          const focusIndex = Math.max(0, next.indexOf(focusedId ?? ""));
                          next[focusIndex] = session.id;
                          return next;
                        });
                      }
                    }}
                    title={`会话 ${index + 1} · ${session.statusMessage || STATUS_TEXT[session.status]} · 点击切换，后台会话保持连接`}
                  >
                    <StatusIcon status={session.status} size={17} />
                    <span>会话 {index + 1}</span>
                    {session.status === "connecting" && (
                      <LoaderCircle size={11} className="spin" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="connection-session-close"
                    onClick={(event) => event.stopPropagation()}
                    onDoubleClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      onCloseSession(session.id);
                    }}
                    title="双击关闭此会话（其他会话保持连接）"
                    aria-label={`双击关闭会话 ${index + 1}`}
                  >
                    <X size={11} />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              className="connection-session-add"
              onClick={() => {
                const added = onAddSession(group);
                if (added) setFocusedId(added);
              }}
              title="在这台服务器上新开一个 SSH 会话（不新增顶层标签）"
              aria-label={`在 ${group.title} 下新建会话`}
            >
              <Plus size={13} />
              <span>新增会话</span>
            </button>
          </div>

          <span className="connection-workspace-hint">
            {splitActive
              ? splitDirection === "quad"
                ? "四分格 · 同一台服务器"
                : splitDirection === "horizontal"
                  ? "水平分屏 · 同一台服务器"
                  : "垂直分屏 · 同一台服务器"
              : "同一台服务器 · 独立 SSH 会话"}
          </span>
        </div>

        <div
          className={`connection-workspace-stage ${
            splitActive ? `is-split is-split-${splitDirection}` : ""
          }`}
        >
          {sessions.map((session) => {
            const inSplit = Boolean(splitIds?.includes(session.id));
            const visible = active && (splitActive ? inSplit : focusedId === session.id);
            const paneFocused = visible && focusedId === session.id;
            return (
              <div
                key={session.id}
                className={`connection-workspace-pane ${visible ? "is-active" : ""} ${
                  paneFocused ? "is-focused" : ""
                }`}
                aria-hidden={!visible}
                data-session-id={session.id}
                onMouseDown={() => setFocusedId(session.id)}
              >
                <TerminalPane
                  tab={session}
                  active={visible}
                  focused={paneFocused}
                  palette={palette}
                  terminalBackgroundAlpha={terminalBackgroundAlpha}
                  highlightRules={highlightRules}
                  onStatus={onStatus}
                  onClose={onCloseSession}
                  onReconnect={onReconnect}
                  broadcastEnabled={broadcastEnabled}
                  broadcastTargetIds={broadcastTargetIds}
                  onInput={
                    onTerminalInput ? (data) => onTerminalInput(session.id, data) : undefined
                  }
                  onCwdReported={onCwdReported}
                  onAddQuickCommand={onAddQuickCommand}
                  {...splitPaneProps(session.id)}
                />
              </div>
            );
          })}
        </div>
        {sessionTabMenu}
      </div>
    );
  }

  return (
    <div
      className={`session-group ${active ? "is-visible" : ""}`}
      data-group-id={group.id}
      aria-hidden={!active}
    >
      <div className="session-group-bar">
        <span className="session-group-bar-title">
          <LayoutGrid size={13} />
          {group.title}
          <span className="session-group-count">{sessions.length}</span>
        </span>
        <span className="session-group-bar-hint">
          点击终端聚焦 · 点击标题栏按钮放大单个终端，其他会话保持连接
        </span>
        {maximizedId && (
          <button
            type="button"
            className="session-group-restore"
            onClick={() => setMaximizedId(null)}
            title="还原为多窗口网格"
          >
            <Minimize2 size={12} />
            还原多窗口
          </button>
        )}
      </div>

      <div
        className={`session-grid ${maximizedId ? "has-maximized" : ""} ${
          splitActive ? `is-split is-split-${splitDirection}` : ""
        }`}
        data-count={sessions.length}
      >
        {sessions.map((session) => {
          const maximized = maximizedId === session.id;
          const focused = active && focusedId === session.id;
          const inSplit = Boolean(splitIds?.includes(session.id));
          const visible = active && (maximizedId === null || maximized) && (!splitActive || inSplit);
          return (
            <section
              key={session.id}
              className={`session-tile ${focused ? "is-focused" : ""} ${
                maximized ? "is-maximized" : ""
              } ${splitActive && !inSplit ? "is-split-hidden" : ""}`}
              data-session-id={session.id}
              onMouseDown={() => setFocusedId(session.id)}
            >
              <div
                className="session-tile-head"
                title="双击标题栏放大 / 还原此终端"
                onContextMenu={(event) => openSessionMenu(event, session.id, session.name)}
                onDoubleClick={(event) => {
                  if (!(event.target as Element).closest("button")) toggleMaximize(session.id);
                }}
              >
                <StatusIcon status={session.status} size={20} className="session-tile-status-icon" />
                <span className="session-tile-name">{session.name}</span>
                <span className="session-tile-host">
                  {session.username}@{session.host}:{session.port}
                </span>
                <span className="session-tile-state">{STATUS_TEXT[session.status]}</span>
                <div className="session-tile-actions">
                  <button
                    type="button"
                    className="session-tile-action"
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleMaximize(session.id);
                    }}
                    title={maximized ? "还原到多窗口网格" : "放大此终端到整个工作区"}
                    aria-label={maximized ? `还原 ${session.name} 终端` : `放大 ${session.name} 终端`}
                    aria-pressed={maximized}
                  >
                    {maximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                  </button>
                  <button
                    type="button"
                    className="session-tile-action danger"
                    onClick={(event) => event.stopPropagation()}
                    onDoubleClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      onCloseSession(session.id);
                    }}
                    title="双击关闭此会话"
                    aria-label={`双击关闭 ${session.name}`}
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
              <div className="session-tile-body">
                <TerminalPane
                  tab={session}
                  active={visible}
                  focused={focused}
                  palette={palette}
                  terminalBackgroundAlpha={terminalBackgroundAlpha}
                  highlightRules={highlightRules}
                  onStatus={onStatus}
                  onClose={onCloseSession}
                  onReconnect={onReconnect}
                  broadcastEnabled={broadcastEnabled}
                  broadcastTargetIds={broadcastTargetIds}
                  onInput={
                    onTerminalInput ? (data) => onTerminalInput(session.id, data) : undefined
                  }
                  onCwdReported={onCwdReported}
                  onAddQuickCommand={onAddQuickCommand}
                  {...splitPaneProps(session.id)}
                />
              </div>
            </section>
          );
        })}
      </div>
      {sessionTabMenu}
    </div>
  );
}
