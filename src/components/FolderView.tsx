import { useEffect, useState } from "react";
import type { DragEvent as ReactDragEvent } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  CopyPlus,
  Folder,
  FolderOpen,
  KeyRound,
  LayoutGrid,
  List,
  LockKeyhole,
  Minus,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { folderColorStyle } from "../lib/folderColors";
import type { Connection, Folder as FolderModel } from "../types";

interface FolderViewProps {
  folder: FolderModel;
  connections: Connection[];
  liveConnectionIds: Set<string>;
  draggingConnectionId: string | null;
  onConnect: (connection: Connection) => void;
  onConnectMany: (connections: Connection[]) => void;
  onNotify: (message: string, tone?: "info" | "success" | "error") => void;
  onNew: (folder: FolderModel) => void;
  onEditConnection: (connection: Connection) => void;
  onDeleteConnection: (connection: Connection) => void;
  onDuplicateConnection: (connection: Connection) => void;
  onEditFolder: (folder: FolderModel) => void;
  onConnectionDragStart: (connectionId: string) => void;
  onConnectionDragEnd: () => void;
}

type SshViewMode = "cards" | "list";

const VIEW_MODE_KEY = "ferro.sshViewMode";
const TONES = ["mint", "blue", "violet", "amber", "rose"] as const;

function readViewMode(): SshViewMode {
  try {
    return localStorage.getItem(VIEW_MODE_KEY) === "list" ? "list" : "cards";
  } catch {
    return "cards";
  }
}

function avatarTone(value: string): string {
  let hash = 0;
  for (const char of value) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return TONES[hash % TONES.length];
}

function avatarLetter(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "S";
  return Array.from(trimmed)[0].toUpperCase();
}

function sshTarget(connection: Connection): string {
  const host =
    connection.host.includes(":") && !connection.host.startsWith("[")
      ? `[${connection.host}]`
      : connection.host;
  return `${connection.username}@${host}`;
}

function sshCommand(connection: Connection): string {
  const target = sshTarget(connection);
  return connection.port === 22 ? `ssh ${target}` : `ssh -p ${connection.port} ${target}`;
}

function fallbackCopyText(text: string): boolean {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  textarea.setAttribute("readonly", "");
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    // Reported by the caller as a copy failure.
  }
  document.body.removeChild(textarea);
  return copied;
}

function SelectionCheck({
  checked,
  mixed = false,
  label,
  onChange,
}: {
  checked: boolean;
  mixed?: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={mixed ? "mixed" : checked}
      aria-label={label}
      title={label}
      className={`ssh-check ${checked ? "is-checked" : ""} ${mixed ? "is-mixed" : ""}`}
      onClick={onChange}
    >
      {checked ? (
        <Check size={12} strokeWidth={3} />
      ) : mixed ? (
        <Minus size={12} strokeWidth={3} />
      ) : null}
    </button>
  );
}

export default function FolderView({
  folder,
  connections,
  liveConnectionIds,
  draggingConnectionId,
  onConnect,
  onConnectMany,
  onNotify,
  onNew,
  onEditConnection,
  onDeleteConnection,
  onDuplicateConnection,
  onEditFolder,
  onConnectionDragStart,
  onConnectionDragEnd,
}: FolderViewProps) {
  const [viewMode, setViewMode] = useState<SshViewMode>(readViewMode);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const count = connections.length;
  const selectedCount = connections.reduce(
    (total, connection) => total + (selectedIds.has(connection.id) ? 1 : 0),
    0,
  );
  const allSelected = count > 0 && selectedCount === count;
  const someSelected = selectedCount > 0 && !allSelected;

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_MODE_KEY, viewMode);
    } catch {
      // View preference is a convenience only.
    }
  }, [viewMode]);

  useEffect(() => {
    const available = new Set(connections.map((connection) => connection.id));
    setSelectedIds((previous) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of previous) {
        if (available.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : previous;
    });
    setOpenMenuId((previous) => (previous && !available.has(previous) ? null : previous));
  }, [connections]);

  useEffect(() => {
    if (!openMenuId) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest(`[data-ssh-menu-root="${openMenuId}"]`)) setOpenMenuId(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenuId(null);
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuId]);

  const startDrag = (event: ReactDragEvent<HTMLElement>, connectionId: string) => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", connectionId);
    onConnectionDragStart(connectionId);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(connections.map((connection) => connection.id)));
    }
  };

  const connectSelected = () => {
    const selected = connections.filter((connection) => selectedIds.has(connection.id));
    if (selected.length === 0) return;
    setOpenMenuId(null);
    setSelectedIds(new Set());
    onConnectMany(selected);
  };

  const switchView = (mode: SshViewMode) => {
    setViewMode(mode);
    setOpenMenuId(null);
  };

  const copyToClipboard = async (text: string, message: string) => {
    setOpenMenuId(null);
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = fallbackCopyText(text);
    }
    if (copied) {
      onNotify(message, "success");
    } else {
      onNotify("复制失败：无法访问系统剪贴板", "error");
    }
  };

  return (
    <div className="folder-view" style={folderColorStyle(folder.color)}>
      <div className="folder-view-inner">
        <div className="folder-view-hero">
          <div className="folder-view-title">
            <div className="folder-view-icon">
              <Folder size={29} fill="currentColor" strokeWidth={1.45} />
            </div>
            <div className="folder-view-copy">
              <div className="folder-view-eyebrow">SSH FOLDER</div>
              <h1>{folder.name}</h1>
              <p>
                {count > 0
                  ? `这个文件夹中有 ${count} 个 SSH 连接，可切换卡片 / 列表展示。列表里单击只选中，双击才连接；勾选多个连接可并发打开。`
                  : "这个文件夹中还没有 SSH 连接。"}
              </p>
            </div>
          </div>
          <div className="folder-view-actions">
            <button type="button" className="btn btn-secondary" onClick={() => onEditFolder(folder)}>
              <Pencil size={14} />
              编辑文件夹
            </button>
            <button type="button" className="btn btn-primary" onClick={() => onNew(folder)}>
              <Plus size={16} strokeWidth={2.2} />
              新建 SSH 连接
            </button>
          </div>
        </div>

        {count === 0 ? (
          <div className="folder-view-empty">
            <div className="folder-view-empty-icon">
              <FolderOpen size={42} fill="currentColor" strokeWidth={1.35} />
            </div>
            <div className="folder-view-empty-eyebrow">EMPTY FOLDER</div>
            <h2>这个文件夹还是空的</h2>
            <p>
              在「{folder.name}」中创建 SSH 连接，保存后它会出现在这里，并始终归属于这个文件夹。
            </p>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => onNew(folder)}>
              <Plus size={18} />
              在此文件夹新建 SSH 连接
            </button>
          </div>
        ) : (
          <>
            <div className="ssh-toolbar">
              <div className="ssh-toolbar-selection">
                <SelectionCheck
                  checked={allSelected}
                  mixed={someSelected}
                  label={allSelected ? "取消全选当前文件夹的连接" : "全选当前文件夹的连接"}
                  onChange={toggleSelectAll}
                />
                <span className="ssh-selection-label">
                  {selectedCount > 0 ? `已选择 ${selectedCount} / ${count}` : `全选 · 共 ${count} 个连接`}
                </span>
                {selectedCount > 0 && (
                  <button
                    type="button"
                    className="ssh-clear-selection"
                    onClick={() => setSelectedIds(new Set())}
                  >
                    取消选择
                  </button>
                )}
              </div>
              <div className="ssh-toolbar-actions">
                {selectedCount > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm ssh-batch-connect"
                    onClick={connectSelected}
                    title={`为所选的 ${selectedCount} 个 SSH 连接同时建立独立会话`}
                  >
                    <Play size={13} fill="currentColor" />
                    并发连接 {selectedCount}
                  </button>
                )}
                <div className="ssh-view-toggle" role="group" aria-label="SSH 展示方式">
                  <button
                    type="button"
                    className={viewMode === "cards" ? "is-active" : ""}
                    aria-pressed={viewMode === "cards"}
                    onClick={() => switchView("cards")}
                    title="卡片展示"
                  >
                    <LayoutGrid size={14} />
                    <span>卡片</span>
                  </button>
                  <button
                    type="button"
                    className={viewMode === "list" ? "is-active" : ""}
                    aria-pressed={viewMode === "list"}
                    onClick={() => switchView("list")}
                    title="列表展示"
                  >
                    <List size={14} />
                    <span>列表</span>
                  </button>
                </div>
              </div>
            </div>

            {viewMode === "cards" ? (
              <div className="folder-ssh-grid">
                {connections.map((connection) => {
                  const live = liveConnectionIds.has(connection.id);
                  const selected = selectedIds.has(connection.id);
                  return (
                    <article
                      className={`folder-ssh-card ${selected ? "is-selected" : ""} ${
                        draggingConnectionId === connection.id ? "is-drag-source" : ""
                      }`}
                      key={connection.id}
                      data-connection-id={connection.id}
                    >
                      <div className="folder-ssh-top">
                        <SelectionCheck
                          checked={selected}
                          label={selected ? `取消选择 ${connection.name}` : `选择 ${connection.name}`}
                          onChange={() => toggleSelect(connection.id)}
                        />
                        <button
                          type="button"
                          className="folder-ssh-main"
                          onClick={() => onConnect(connection)}
                          title={`连接到 ${connection.username}@${connection.host}:${connection.port} · 可拖动到左侧文件夹`}
                          draggable
                          onDragStart={(event) => startDrag(event, connection.id)}
                          onDragEnd={onConnectionDragEnd}
                        >
                          <span
                            className={`connection-avatar tone-${avatarTone(connection.name || connection.host)}`}
                          >
                            {avatarLetter(connection.name || connection.host)}
                            {live && <span className="avatar-live-dot" />}
                          </span>
                          <span className="folder-ssh-copy">
                            <span className="folder-ssh-name">{connection.name}</span>
                            <span className="folder-ssh-address">
                              {connection.username}@{connection.host}
                              {connection.port !== 22 && (
                                <span className="connection-port">:{connection.port}</span>
                              )}
                            </span>
                          </span>
                          <span className="folder-ssh-arrow">
                            <ArrowUpRight size={17} />
                          </span>
                        </button>
                      </div>

                      <div className="folder-ssh-footer">
                        <div className="folder-ssh-badges">
                          <span className="auth-badge">
                            {connection.authType === "key" ? (
                              <KeyRound size={12} />
                            ) : (
                              <LockKeyhole size={12} />
                            )}
                            {connection.authType === "key" ? "私钥认证" : "密码认证"}
                          </span>
                          {live && (
                            <span className="live-badge">
                              <span className="live-badge-dot" />
                              会话在线
                            </span>
                          )}
                        </div>
                        <div className="folder-ssh-actions">
                          <button
                            type="button"
                            onClick={() => onEditConnection(connection)}
                            title="编辑连接"
                            aria-label={`编辑 ${connection.name}`}
                          >
                            <Pencil size={13} />
                            编辑
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => onDeleteConnection(connection)}
                            title="删除连接"
                            aria-label={`删除 ${connection.name}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="ssh-table-shell">
                <table className="ssh-table">
                  <colgroup>
                    <col className="ssh-col-check" />
                    <col className="ssh-col-name" />
                    <col className="ssh-col-host" />
                    <col className="ssh-col-port" />
                    <col className="ssh-col-actions" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th className="ssh-th-check">
                        <SelectionCheck
                          checked={allSelected}
                          mixed={someSelected}
                          label={allSelected ? "取消全选当前文件夹的连接" : "全选当前文件夹的连接"}
                          onChange={toggleSelectAll}
                        />
                      </th>
                      <th>SSH 名称</th>
                      <th>SSH 地址</th>
                      <th>端口</th>
                      <th className="ssh-th-actions">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {connections.map((connection, index) => {
                      const live = liveConnectionIds.has(connection.id);
                      const selected = selectedIds.has(connection.id);
                      const menuOpen = openMenuId === connection.id;
                      const opensUp = index === connections.length - 1;
                      return (
                        <tr
                          key={connection.id}
                          className={`ssh-row ${selected ? "is-selected" : ""} ${
                            draggingConnectionId === connection.id ? "is-drag-source" : ""
                          }`}
                          data-connection-id={connection.id}
                          tabIndex={0}
                          title="单击选中，双击连接"
                          onClick={(event) => {
                            const target = event.target as HTMLElement;
                            if (target.closest("button, a, input, label, [data-ssh-menu-root]")) return;
                            toggleSelect(connection.id);
                          }}
                          onDoubleClick={(event) => {
                            const target = event.target as HTMLElement;
                            if (target.closest("button, a, input, label, [data-ssh-menu-root]")) return;
                            onConnect(connection);
                          }}
                          onKeyDown={(event) => {
                            if (event.target !== event.currentTarget) return;
                            if (event.key === "Enter") {
                              event.preventDefault();
                              onConnect(connection);
                              return;
                            }
                            if (event.key === " ") {
                              event.preventDefault();
                              toggleSelect(connection.id);
                            }
                          }}
                        >
                          <td className="ssh-cell-check">
                            <SelectionCheck
                              checked={selected}
                              label={
                                selected ? `取消选择 ${connection.name}` : `选择 ${connection.name}`
                              }
                              onChange={() => toggleSelect(connection.id)}
                            />
                          </td>
                          <td>
                            <div
                              className="ssh-list-name"
                              draggable
                              onDragStart={(event) => startDrag(event, connection.id)}
                              onDragEnd={onConnectionDragEnd}
                              title={`拖动 ${connection.name} 到左侧文件夹可移动连接`}
                            >
                              <span
                                className={`connection-avatar ssh-row-avatar tone-${avatarTone(connection.name || connection.host)}`}
                              >
                                {avatarLetter(connection.name || connection.host)}
                                {live && <span className="avatar-live-dot" />}
                              </span>
                              <span className="ssh-list-name-text">{connection.name}</span>
                            </div>
                          </td>
                          <td>
                            <span className="ssh-list-host" title={connection.host}>
                              {connection.host}
                            </span>
                          </td>
                          <td>
                            <span className="ssh-port-pill">{connection.port}</span>
                          </td>
                          <td className="ssh-cell-actions">
                            <div className="ssh-row-actions">
                              <button
                                type="button"
                                className="ssh-action-btn primary"
                                onClick={() => onConnect(connection)}
                                title={
                                  live
                                    ? "切换到该连接已打开的会话"
                                    : `连接到 ${connection.username}@${connection.host}:${connection.port}`
                                }
                              >
                                <Play size={13} />
                                连接
                              </button>
                              <button
                                type="button"
                                className="ssh-action-btn"
                                onClick={() => onEditConnection(connection)}
                                title="编辑连接"
                                aria-label={`编辑 ${connection.name}`}
                              >
                                <Pencil size={13} />
                                编辑
                              </button>
                              <div className="ssh-more-wrap" data-ssh-menu-root={connection.id}>
                                <button
                                  type="button"
                                  className={`ssh-action-btn ${menuOpen ? "is-open" : ""}`}
                                  onClick={() =>
                                    setOpenMenuId((previous) =>
                                      previous === connection.id ? null : connection.id,
                                    )
                                  }
                                  aria-haspopup="menu"
                                  aria-expanded={menuOpen}
                                  aria-label={`${connection.name} 的更多操作`}
                                >
                                  <MoreHorizontal size={15} />
                                  更多
                                </button>
                                {menuOpen && (
                                  <div
                                    className={`ssh-more-menu ${opensUp ? "is-up" : ""}`}
                                    role="menu"
                                    aria-label={`${connection.name} 的更多操作`}
                                  >
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() =>
                                        void copyToClipboard(
                                          sshCommand(connection),
                                          "已复制 SSH 命令",
                                        )
                                      }
                                    >
                                      <Copy size={13} />
                                      复制 SSH 命令
                                    </button>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() =>
                                        void copyToClipboard(connection.host, "已复制主机地址")
                                      }
                                    >
                                      <Copy size={13} />
                                      复制主机地址
                                    </button>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        onDuplicateConnection(connection);
                                      }}
                                    >
                                      <CopyPlus size={13} />
                                      复制连接（含密码）
                                    </button>
                                    <div className="ssh-menu-divider" role="separator" />
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="danger"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        onDeleteConnection(connection);
                                      }}
                                    >
                                      <Trash2 size={13} />
                                      删除连接
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
