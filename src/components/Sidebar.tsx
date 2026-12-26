import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from "react";
import type { DragEvent as ReactDragEvent } from "react";
import {
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  Folder,
  FolderPlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Server,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { folderColorStyle } from "../lib/folderColors";
import { copyTextToClipboard, sshCommand } from "../lib/sshCopy";
import ConnectionContextMenu, { connectionMenuPosition } from "./ConnectionContextMenu";
import TtyFace, { type TtyFaceMood } from "./TtyFace";
import type { Connection, Folder as FolderModel } from "../types";

interface SidebarProps {
  connections: Connection[];
  folders: FolderModel[];
  loading: boolean;
  liveConnectionIds: Set<string>;
  activeFolderId: string | null;
  draggingConnectionId: string | null;
  centerCollapsed: boolean;
  onToggleCenter: () => void;
  appIcon: TtyFaceMood;
  onOpenHome: () => void;
  onNew: () => void;
  onNewFolder: () => void;
  onEditFolder: (folder: FolderModel) => void;
  onDeleteFolder: (folder: FolderModel) => void;
  onOpenFolder: (folder: FolderModel) => void;
  onNewInFolder: (folder: FolderModel) => void;
  onEdit: (connection: Connection) => void;
  onDelete: (connection: Connection) => void;
  onDuplicate: (connection: Connection) => void;
  onNotify: (message: string, tone?: "info" | "success" | "error") => void;
  onConnect: (connection: Connection) => void;
  onQuickConnect: (raw: string) => boolean;
  onConnectionDragStart: (connectionId: string) => void;
  onConnectionDragEnd: () => void;
  onMoveConnection: (connectionId: string, folderId: string | null) => void;
}

const AVATAR_TONES = ["mint", "blue", "violet", "amber", "rose"] as const;
type DropTarget = { kind: "folder"; id: string } | { kind: "ungrouped" } | null;

function avatarTone(value: string): string {
  let hash = 0;
  for (const char of value) {
    hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

function avatarLetter(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "S";
  return Array.from(trimmed)[0].toUpperCase();
}

function readCollapsedFolders(): Set<string> {
  try {
    const raw = localStorage.getItem("ferro.collapsedFolders");
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set();
  }
}

export default function Sidebar({
  connections,
  folders,
  loading,
  liveConnectionIds,
  activeFolderId,
  draggingConnectionId,
  centerCollapsed,
  onToggleCenter,
  appIcon,
  onOpenHome,
  onNew,
  onNewFolder,
  onEditFolder,
  onDeleteFolder,
  onOpenFolder,
  onNewInFolder,
  onEdit,
  onDelete,
  onDuplicate,
  onNotify,
  onConnect,
  onQuickConnect,
  onConnectionDragStart,
  onConnectionDragEnd,
  onMoveConnection,
}: SidebarProps) {
  const [quickValue, setQuickValue] = useState("");
  const [query, setQuery] = useState("");
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(readCollapsedFolders);
  const [dropTarget, setDropTarget] = useState<DropTarget>(null);
  const [connectionMenu, setConnectionMenu] = useState<{
    connection: Connection;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem("ferro.collapsedFolders", JSON.stringify([...collapsedFolders]));
    } catch {
      // Collapse state is a convenience only.
    }
  }, [collapsedFolders]);

  useEffect(() => {
    if (!draggingConnectionId) setDropTarget(null);
  }, [draggingConnectionId]);

  const folderMap = useMemo(() => new Map(folders.map((folder) => [folder.id, folder])), [folders]);

  const grouped = useMemo(() => {
    const byFolder = new Map<string, Connection[]>();
    for (const folder of folders) byFolder.set(folder.id, []);
    const ungrouped: Connection[] = [];
    for (const connection of connections) {
      const bucket = connection.folderId ? byFolder.get(connection.folderId) : undefined;
      if (bucket) bucket.push(connection);
      else ungrouped.push(connection);
    }
    return { byFolder, ungrouped };
  }, [connections, folders]);

  const needle = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!needle) return connections;
    return connections.filter((connection) => {
      const folderName = connection.folderId ? folderMap.get(connection.folderId)?.name ?? "" : "";
      return [
        connection.name,
        connection.host,
        connection.username,
        `${connection.username}@${connection.host}`,
        folderName,
      ]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [connections, folderMap, needle]);

  const hasAny = connections.length > 0 || folders.length > 0;
  const draggedConnection = useMemo(
    () => connections.find((connection) => connection.id === draggingConnectionId) ?? null,
    [connections, draggingConnectionId],
  );
  const draggedFolderId = draggedConnection ? draggedConnection.folderId ?? null : null;
  const canDropOnUngrouped = Boolean(draggedFolderId && grouped.byFolder.has(draggedFolderId));

  const startConnectionDrag = (event: ReactDragEvent<HTMLButtonElement>, connection: Connection) => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", connection.id);
    onConnectionDragStart(connection.id);
  };

  const endConnectionDrag = () => {
    setDropTarget(null);
    onConnectionDragEnd();
  };

  const handleFolderDragOver = (event: ReactDragEvent<HTMLDivElement>, folderId: string) => {
    if (!draggedConnection || draggedFolderId === folderId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropTarget((previous) =>
      previous?.kind === "folder" && previous.id === folderId ? previous : { kind: "folder", id: folderId },
    );
  };

  const handleFolderDragLeave = (event: ReactDragEvent<HTMLDivElement>, folderId: string) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDropTarget((previous) =>
      previous?.kind === "folder" && previous.id === folderId ? null : previous,
    );
  };

  const handleFolderDrop = (event: ReactDragEvent<HTMLDivElement>, folderId: string) => {
    event.preventDefault();
    setDropTarget(null);
    const connectionId = draggingConnectionId || event.dataTransfer.getData("text/plain");
    const connection = connections.find((item) => item.id === connectionId);
    if (!connection || (connection.folderId ?? null) === folderId) return;
    onMoveConnection(connection.id, folderId);
  };

  const handleUngroupedDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!canDropOnUngrouped) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropTarget((previous) => (previous?.kind === "ungrouped" ? previous : { kind: "ungrouped" }));
  };

  const handleUngroupedDragLeave = (event: ReactDragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDropTarget((previous) => (previous?.kind === "ungrouped" ? null : previous));
  };

  const handleUngroupedDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDropTarget(null);
    const connectionId = draggingConnectionId || event.dataTransfer.getData("text/plain");
    const connection = connections.find((item) => item.id === connectionId);
    if (!connection || !connection.folderId || !grouped.byFolder.has(connection.folderId)) return;
    onMoveConnection(connection.id, null);
  };

  const submitQuick = (event: FormEvent) => {
    event.preventDefault();
    if (!quickValue.trim()) return;
    if (onQuickConnect(quickValue)) {
      setQuickValue("");
    }
  };

  const handleQuickKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setQuickValue("");
      event.currentTarget.blur();
    }
  };

  const toggleFolder = (folderId: string) => {
    setCollapsedFolders((previous) => {
      const next = new Set(previous);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const handleOpenFolder = (folder: FolderModel) => {
    // Clicking the folder itself toggles its children (collapsed / expanded),
    // while keeping the folder page convenience.
    toggleFolder(folder.id);
    onOpenFolder(folder);
  };

  const copyConnectionValue = async (text: string, message: string) => {
    if (await copyTextToClipboard(text)) onNotify(message, "success");
    else onNotify("复制失败：无法访问系统剪贴板", "error");
  };

  const openConnectionMenu = (
    event: { preventDefault: () => void; stopPropagation: () => void; clientX: number; clientY: number },
    connection: Connection,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedConnectionId(connection.id);
    setConnectionMenu({
      connection,
      ...connectionMenuPosition(event.clientX, event.clientY),
    });
  };

  const renderConnection = (connection: Connection, draggable = true) => {
    const tone = avatarTone(connection.name || connection.host);
    const live = liveConnectionIds.has(connection.id);
    const isDragSource = draggingConnectionId === connection.id;
    const selected = selectedConnectionId === connection.id;
    return (
      <div
        className={`connection-card ${live ? "is-live" : ""} ${selected ? "is-selected" : ""} ${isDragSource ? "is-drag-source" : ""}`}
        key={connection.id}
        data-connection-id={connection.id}
        onContextMenu={(event) => openConnectionMenu(event, connection)}
      >
        <button
          type="button"
          className="connection-main"
          onClick={() => setSelectedConnectionId(connection.id)}
          onDoubleClick={() => onConnect(connection)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onConnect(connection);
            }
          }}
          title={`单击选中，双击连接到 ${connection.username}@${connection.host}:${connection.port} · 可拖动到文件夹`}
          draggable={draggable}
          onDragStart={draggable ? (event) => startConnectionDrag(event, connection) : undefined}
          onDragEnd={draggable ? endConnectionDrag : undefined}
        >
          <span className={`connection-avatar tone-${tone}`}>
            {avatarLetter(connection.name || connection.host)}
            {live && <span className="avatar-live-dot" />}
          </span>
          <span className="connection-copy">
            <span className="connection-name">{connection.name}</span>
            <span className="connection-address">
              {connection.username}@{connection.host}
              {connection.port !== 22 && <span className="connection-port">:{connection.port}</span>}
            </span>
          </span>
        </button>
        <div className="connection-actions">
          <button
            type="button"
            className="mini-action"
            title="编辑连接"
            aria-label={`编辑 ${connection.name}`}
            onClick={() => onEdit(connection)}
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            className="mini-action danger"
            title="删除连接"
            aria-label={`删除 ${connection.name}`}
            onClick={() => onDelete(connection)}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    );
  };

  if (centerCollapsed) {
    return (
      <aside className="sidebar sidebar-rail" aria-label="连接中心已折叠">
        <button
          type="button"
          className="rail-toggle-button"
          onClick={onToggleCenter}
          title="展开连接中心"
          aria-label="展开连接中心"
          aria-expanded={false}
        >
          <PanelLeftOpen size={18} />
        </button>
        <button
          type="button"
          className="rail-brand-button"
          onClick={onOpenHome}
          title="打开首页"
          aria-label="打开首页"
        >
          <TtyFace mood={appIcon} size={34} className="brand-icon tty-brand-icon" alt="Ferro SSH" />
        </button>
        <span className="rail-divider" />
        <span className="rail-count" title={`${connections.length} 个已保存的连接`}>
          <Server size={15} />
          <small>{connections.length}</small>
        </span>
        <span className="rail-label">连接中心</span>
      </aside>
    );
  }

  return (
    <aside className={`sidebar ${draggingConnectionId ? "is-dragging-active" : ""}`}>
      <div className="brand">
        <button
          type="button"
          className="sidebar-center-toggle"
          onClick={onToggleCenter}
          title="折叠连接中心"
          aria-label="折叠连接中心"
          aria-expanded={true}
        >
          <PanelLeftClose size={18} />
        </button>
        <button type="button" className="brand-button" onClick={onOpenHome} title="打开首页">
          <TtyFace mood={appIcon} size={39} className="brand-icon tty-brand-icon" alt="Ferro SSH" />
          <span className="brand-copy">
            <span className="brand-name">
              Ferro <span>SSH</span>
            </span>
            <span className="brand-tagline">Modern SSH workspace</span>
          </span>
        </button>
      </div>

      <div className="quick-section">
        <div className="section-eyebrow">
          <Zap size={12} strokeWidth={2.2} />
          <span>快速连接</span>
        </div>
        <form className="quick-form" onSubmit={submitQuick}>
          <Terminal size={15} className="quick-terminal-icon" aria-hidden="true" />
          <input
            id="quick-connect-input"
            aria-label="快速连接命令"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="ssh user@host -p 22"
            value={quickValue}
            onChange={(event) => setQuickValue(event.target.value)}
            onKeyDown={handleQuickKeyDown}
          />
          <button type="submit" className="quick-submit" aria-label="执行快速连接" title="回车连接">
            <CornerDownLeft size={14} />
          </button>
        </form>
        <p className="quick-hint">支持 user@host、-p 端口、-i 私钥路径</p>
      </div>

      <div className="connections-section">
        <div className="section-heading">
          <div>
            <div className="section-title">连接中心</div>
            <div className="section-count">
              {folders.length > 0
                ? `${folders.length} 个文件夹 · ${connections.length} 个连接`
                : `${connections.length} 个已保存的连接`}
            </div>
          </div>
          <div className="section-actions">
            <button
              className="icon-button"
              type="button"
              onClick={onNewFolder}
              title="新建文件夹"
              aria-label="新建文件夹"
            >
              <FolderPlus size={16} />
            </button>
            <button className="icon-button accent" type="button" onClick={onNew} title="新建连接" aria-label="新建连接">
              <Plus size={17} strokeWidth={2.2} />
            </button>
          </div>
        </div>

        <div className="search-box">
          <Search size={14} aria-hidden="true" />
          <input
            aria-label="搜索连接"
            placeholder="搜索名称、主机、用户或文件夹"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            spellCheck={false}
          />
          {query && (
            <button type="button" className="search-clear" onClick={() => setQuery("")} aria-label="清空搜索">
              <X size={13} />
            </button>
          )}
        </div>

        <div className="connection-list" aria-label="连接中心">
          {loading && (
            <>
              <div className="connection-skeleton" />
              <div className="connection-skeleton short" />
            </>
          )}

          {!loading && !hasAny && (
            <div className="sidebar-empty">
              <div className="sidebar-empty-icon">
                <TtyFace mood="idle" size={42} alt="" />
              </div>
              <div className="sidebar-empty-title">还没有保存的连接</div>
              <p>添加你的第一台服务器，连接信息会安全保存在本机。也可以先创建文件夹来整理多台服务器。</p>
              <div className="sidebar-empty-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={onNew}>
                  <Plus size={14} />
                  新建连接
                </button>
                <button type="button" className="btn btn-text btn-sm" onClick={onNewFolder}>
                  <FolderPlus size={14} />
                  新建文件夹
                </button>
              </div>
            </div>
          )}

          {!loading && needle && filtered.length === 0 && (
            <div className="no-search-result">
              <TtyFace mood="confused" size={34} alt="" />
              <span>没有匹配“{query.trim()}”的连接</span>
            </div>
          )}

          {!loading && needle && filtered.length > 0 && (
            <div className="search-results">
              <div className="search-results-hint">找到 {filtered.length} 个连接</div>
              {filtered.map((connection) => renderConnection(connection, false))}
            </div>
          )}

          {!loading && !needle && (
            <>
              {folders.map((folder) => {
                const folderConnections = grouped.byFolder.get(folder.id) ?? [];
                const collapsed = collapsedFolders.has(folder.id);
                const active = activeFolderId === folder.id;
                return (
                  <div
                    className={`folder-group ${active ? "is-active" : ""} ${
                      draggedConnection && draggedFolderId !== folder.id ? "can-receive-drop" : ""
                    } ${
                      dropTarget?.kind === "folder" && dropTarget.id === folder.id ? "is-drop-target" : ""
                    }`}
                    key={folder.id}
                    style={folderColorStyle(folder.color)}
                    data-folder-id={folder.id}
                    onDragOver={(event) => handleFolderDragOver(event, folder.id)}
                    onDragLeave={(event) => handleFolderDragLeave(event, folder.id)}
                    onDrop={(event) => handleFolderDrop(event, folder.id)}
                    onContextMenu={(event) => {
                      if ((event.target as Element | null)?.closest?.(".connection-card")) return;
                      event.preventDefault();
                    }}
                  >
                    <div className="folder-row">
                      <button
                        type="button"
                        className="folder-toggle"
                        onClick={() => toggleFolder(folder.id)}
                        aria-label={collapsed ? `展开文件夹 ${folder.name}` : `收起文件夹 ${folder.name}`}
                        aria-expanded={!collapsed}
                        title={collapsed ? "展开文件夹" : "收起文件夹"}
                      >
                        {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                      </button>
                      <button
                        type="button"
                        className="folder-main"
                        onClick={() => handleOpenFolder(folder)}
                        title={
                          collapsed
                            ? `展开文件夹「${folder.name}」并查看它的 SSH 连接`
                            : `收起文件夹「${folder.name}」（主界面仍会打开文件夹页面）`
                        }
                        aria-expanded={!collapsed}
                      >
                        <span className="folder-icon">
                          <Folder size={16} fill="currentColor" strokeWidth={1.5} />
                        </span>
                        <span className="folder-name">{folder.name}</span>
                        <span className="folder-count">{folderConnections.length}</span>
                      </button>
                      <div className="folder-actions">
                        <button
                          type="button"
                          className="mini-action"
                          title="在此文件夹中新建连接"
                          aria-label={`在 ${folder.name} 中新建连接`}
                          onClick={() => onNewInFolder(folder)}
                        >
                          <Plus size={13} />
                        </button>
                        <button
                          type="button"
                          className="mini-action"
                          title="编辑文件夹"
                          aria-label={`编辑文件夹 ${folder.name}`}
                          onClick={() => onEditFolder(folder)}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="mini-action danger"
                          title="删除文件夹"
                          aria-label={`删除文件夹 ${folder.name}`}
                          onClick={() => onDeleteFolder(folder)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {!collapsed && (
                      <div className="folder-children">
                        {folderConnections.length === 0 ? (
                          <button
                            type="button"
                            className="folder-empty-add"
                            onClick={() => onNewInFolder(folder)}
                            title={`在 ${folder.name} 中新建 SSH 连接`}
                          >
                            <Plus size={12} />
                            添加 SSH 连接
                          </button>
                        ) : (
                          folderConnections.map((connection) => renderConnection(connection))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {folders.length > 0 ? (
                <div
                  className={`ungrouped-group ${canDropOnUngrouped ? "can-receive-drop" : ""} ${
                    dropTarget?.kind === "ungrouped" ? "is-drop-target" : ""
                  }`}
                  onDragOver={handleUngroupedDragOver}
                  onDragLeave={handleUngroupedDragLeave}
                  onDrop={handleUngroupedDrop}
                >
                  <div className="ungrouped-heading">
                    <span>未分组</span>
                    <span className="ungrouped-count">{grouped.ungrouped.length}</span>
                  </div>
                  {grouped.ungrouped.length === 0 && draggingConnectionId && canDropOnUngrouped && (
                    <div className="ungrouped-drop-hint">拖到这里可移出文件夹</div>
                  )}
                  {grouped.ungrouped.map((connection) => renderConnection(connection))}
                </div>
              ) : (
                <div className="ungrouped-list">
                  {grouped.ungrouped.map((connection) => renderConnection(connection))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="sidebar-footer">
        <div className="security-note">
          <div className="security-icon">
            <ShieldCheck size={16} />
          </div>
          <div>
            <div className="security-title">凭据受系统保护</div>
            <div className="security-copy">密码与口令保存在系统凭据管理器，不明文落盘。</div>
          </div>
        </div>
        <div className="sidebar-version">
          <span className="version-dot" />
          Ferro SSH <span>v0.9.13</span>
        </div>
      </div>
      {connectionMenu && (
        <ConnectionContextMenu
          x={connectionMenu.x}
          y={connectionMenu.y}
          title={connectionMenu.connection.name}
          onConnect={() => onConnect(connectionMenu.connection)}
          onCopyCommand={() =>
            void copyConnectionValue(sshCommand(connectionMenu.connection), "已复制 SSH 命令")
          }
          onCopyHost={() =>
            void copyConnectionValue(connectionMenu.connection.host, "已复制主机地址")
          }
          onDuplicate={() => onDuplicate(connectionMenu.connection)}
          onEdit={() => onEdit(connectionMenu.connection)}
          onDelete={() => onDelete(connectionMenu.connection)}
          onDismiss={() => setConnectionMenu(null)}
        />
      )}
    </aside>
  );
}
