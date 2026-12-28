import { useEffect, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  ArrowUp,
  Copy,
  Download,
  File as FileIcon,
  FilePenLine,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDriveDownload,
  Link2,
  LoaderCircle,
  LocateFixed,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import * as api from "../lib/api";
import {
  downloadTargetsForEntry,
  joinLocalPath,
  selectRangePaths,
  selectedEntriesInOrder,
  toggleSelectedPath,
} from "../lib/fileSelection";
import {
  formatUploadBytes,
  SFTP_UPLOAD_CHUNK_BYTES,
  uploadLimitError,
  uploadProgressLabel,
  uploadProgressPercent,
} from "../lib/sftpUpload";
import type { SftpEntry, SftpListResult, SftpUploadProgress } from "../types";
import ConfirmDialog from "./ConfirmDialog";
import RemoteFileEditor from "./RemoteFileEditor";
import TtyFace from "./TtyFace";

interface FileBrowserPanelProps {
  connectionId: string;
  connectionName: string;
  requestedPath: string | null;
  followTerminal: boolean;
  realtimeFollow?: boolean;
  onToggleFollow: () => void;
  onPathResolved: (path: string) => void;
  onClose: () => void;
  onNotify: (message: string, tone?: "info" | "success" | "error") => void;
  onCdInTerminal?: (path: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatModified(value: number): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const pad = (input: number) => String(input).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatMode(entry: SftpEntry): string {
  if (entry.permissions === null) return entry.isDir ? "drwxr-xr-x" : "-rw-r--r--";
  const type = entry.isDir ? "d" : entry.isSymlink ? "l" : "-";
  const bits = entry.permissions;
  const triplet = (shift: number) => {
    const value = (bits >> shift) & 7;
    return `${value & 4 ? "r" : "-"}${value & 2 ? "w" : "-"}${value & 1 ? "x" : "-"}`;
  };
  return `${type}${triplet(6)}${triplet(3)}${triplet(0)}`;
}

type FileDialogKind = "rename" | "delete" | "chmod" | "new-file" | "new-folder";

interface FileDialogState {
  kind: FileDialogKind;
  entry: SftpEntry | null;
  parentPath: string;
  value: string;
}

interface FileContextMenuState {
  x: number;
  y: number;
  entry: SftpEntry | null;
}

function octalPermissions(permissions: number | null): string {
  return ((permissions ?? 0) & 0o777).toString(8).padStart(3, "0");
}

function octalModePreview(value: string, isDirectory: boolean): string {
  if (!/^[0-7]{3}$/.test(value)) return "请输入三位八进制权限";
  const bits = Number.parseInt(value, 8);
  const triplet = (shift: number) => {
    const part = (bits >> shift) & 7;
    return `${part & 4 ? "r" : "-"}${part & 2 ? "w" : "-"}${part & 1 ? "x" : "-"}`;
  };
  return `${isDirectory ? "d" : "-"}${triplet(6)}${triplet(3)}${triplet(0)}`;
}

function validRemoteName(value: string): boolean {
  return (
    value.length > 0 &&
    value !== "." &&
    value !== ".." &&
    !/[\\/\0]/.test(value)
  );
}

async function copyTextToClipboard(value: string): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return;
    }
  } catch {
    // Fall through to the selection-based copy used by older WebView contexts.
  }
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (!copied) throw new Error("clipboard unavailable");
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function uploadDroppedFile(
  connectionId: string,
  remoteDir: string,
  file: File,
  fileIndex: number,
  fileCount: number,
  overallOffset: number,
  overallTotal: number,
): Promise<void> {
  const limitError = uploadLimitError(file.name, file.size);
  if (limitError) throw new Error(limitError);
  const uploadId = await api.sftpUploadBegin(
    connectionId,
    remoteDir,
    file.name,
    file.size,
    fileIndex,
    fileCount,
    overallOffset,
    overallTotal,
  );
  try {
    for (let offset = 0; offset < file.size; offset += SFTP_UPLOAD_CHUNK_BYTES) {
      const chunk = file.slice(offset, offset + SFTP_UPLOAD_CHUNK_BYTES);
      const bytes = new Uint8Array(await chunk.arrayBuffer());
      await api.sftpUploadChunk(uploadId, bytesToBase64(bytes));
    }
    await api.sftpUploadFinish(uploadId);
  } catch (error) {
    await api.sftpUploadAbort(uploadId).catch(() => undefined);
    throw error;
  }
}

type PendingUpload =
  | {
      kind: "local";
      remoteDir: string;
      files: { name: string; sizeBytes: number; path: string }[];
    }
  | {
      kind: "drop";
      remoteDir: string;
      files: File[];
    };

function pendingUploadFiles(pending: PendingUpload) {
  if (pending.kind === "local") {
    return pending.files.map((file) => ({ name: file.name, sizeBytes: file.sizeBytes }));
  }
  return pending.files.map((file) => ({ name: file.name, sizeBytes: file.size }));
}

function entryIcon(entry: SftpEntry) {
  if (entry.isDir) return <Folder size={16} fill="currentColor" strokeWidth={1.5} />;
  if (entry.isSymlink) return <Link2 size={15} />;
  if (/\.(sh|bash|zsh|ps1|bat|cmd|py|js|ts|rs|json|ya?ml|toml|conf|ini|log|txt|md)$/i.test(entry.name)) {
    return <FileText size={15} />;
  }
  return <FileIcon size={15} />;
}

export default function FileBrowserPanel({
  connectionId,
  connectionName,
  requestedPath,
  followTerminal,
  realtimeFollow = false,
  onToggleFollow,
  onPathResolved,
  onClose,
  onNotify,
  onCdInTerminal,
}: FileBrowserPanelProps) {
  const [data, setData] = useState<SftpListResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const selectionAnchorRef = useRef<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [dropTargetFolderPath, setDropTargetFolderPath] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<FileContextMenuState | null>(null);
  const [fileDialog, setFileDialog] = useState<FileDialogState | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [editingEntry, setEditingEntry] = useState<SftpEntry | null>(null);
  const [pendingUpload, setPendingUpload] = useState<PendingUpload | null>(null);
  const [uploadProgress, setUploadProgress] = useState<SftpUploadProgress | null>(null);
  const [uploading, setUploading] = useState(false);

  const currentPathRef = useRef<string | null>(requestedPath);
  const lastRequestRef = useRef<string | null | undefined>(undefined);
  const connectionRef = useRef<string>(connectionId);
  const requestSeqRef = useRef(0);
  const onPathResolvedRef = useRef(onPathResolved);
  onPathResolvedRef.current = onPathResolved;

  const load = async (path: string | null) => {
    const sequence = requestSeqRef.current + 1;
    requestSeqRef.current = sequence;
    setLoading(true);
    setError(null);
    try {
      const result = await api.sftpList(connectionId, path);
      if (sequence !== requestSeqRef.current) return;
      currentPathRef.current = result.path;
      lastRequestRef.current = result.path;
      setData(result);
      setSelectedPaths([]);
      selectionAnchorRef.current = null;
      onPathResolvedRef.current(result.path);
    } catch (loadError) {
      if (sequence !== requestSeqRef.current) return;
      setError(api.errorMessage(loadError));
    } finally {
      if (sequence === requestSeqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (connectionRef.current !== connectionId) {
      connectionRef.current = connectionId;
      requestSeqRef.current += 1;
      lastRequestRef.current = undefined;
      currentPathRef.current = requestedPath;
      setData(null);
      setError(null);
      setSelectedPaths([]);
      selectionAnchorRef.current = null;
      void load(requestedPath);
      return;
    }
    if (requestedPath !== lastRequestRef.current) {
      void load(requestedPath);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionId, requestedPath]);

  useEffect(
    () => () => {
      requestSeqRef.current += 1;
    },
    [],
  );

  useEffect(() => {
    if (!contextMenu) return;
    const closeOnOutside = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.(".file-context-menu")) return;
      setContextMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setContextMenu(null);
    };
    const close = () => setContextMenu(null);
    window.addEventListener("mousedown", closeOnOutside, true);
    window.addEventListener("keydown", closeOnEscape, true);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("mousedown", closeOnOutside, true);
      window.removeEventListener("keydown", closeOnEscape, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [contextMenu]);

  useEffect(() => {
    const clearSelection = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || contextMenu || fileDialog || editingEntry) return;
      setSelectedPaths([]);
      selectionAnchorRef.current = null;
    };
    window.addEventListener("keydown", clearSelection);
    return () => window.removeEventListener("keydown", clearSelection);
  }, [contextMenu, fileDialog, editingEntry]);

  useEffect(() => {
    if (!fileDialog) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !dialogBusy) {
        event.preventDefault();
        setFileDialog(null);
      }
    };
    window.addEventListener("keydown", closeOnEscape, true);
    return () => window.removeEventListener("keydown", closeOnEscape, true);
  }, [fileDialog, dialogBusy]);

  const navigate = async (path: string) => {
    lastRequestRef.current = path;
    await load(path);
  };

  const refresh = async () => {
    await load(currentPathRef.current);
  };

  useEffect(() => {
    let unlisten: UnlistenFn | null = null;
    let cancelled = false;
    void listen<SftpUploadProgress>("sftp-upload://progress", (event) => {
      if (event.payload.connectionId !== connectionId) return;
      setUploadProgress(event.payload);
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [connectionId]);

  const pickAndUpload = async () => {
    if (!data || busy || pendingUpload || uploading) {
      if (uploading) onNotify("已有文件正在上传，请稍后再传", "info");
      return;
    }
    try {
      const selection = await openDialog({
        multiple: true,
        title: "选择要上传到远端的文件",
        defaultPath: data.path,
      });
      const paths = Array.isArray(selection) ? selection : selection ? [selection] : [];
      if (paths.length === 0) return;
      const files = await api.sftpLocalFileInfo(paths);
      setPendingUpload({
        kind: "local",
        remoteDir: data.path,
        files: files.map((file) => ({
          name: file.fileName,
          sizeBytes: file.sizeBytes,
          path: file.path,
        })),
      });
    } catch (uploadError) {
      onNotify(`无法准备上传：${api.errorMessage(uploadError)}`, "error");
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>, targetPathOverride?: string) => {
    event.preventDefault();
    event.stopPropagation();
    setDragOver(false);
    setDropTargetFolderPath(null);
    const targetPath = targetPathOverride ?? data?.path;
    if (!data || !targetPath || pendingUpload) return;
    if (uploading) {
      onNotify("已有文件正在上传，请稍后再传", "info");
      return;
    }
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length === 0) return;
    const oversized = files.find((file) => uploadLimitError(file.name, file.size));
    if (oversized) {
      onNotify(uploadLimitError(oversized.name, oversized.size) ?? "文件超过上限", "error");
      return;
    }
    setPendingUpload({ kind: "drop", remoteDir: targetPath, files });
  };

  const runUpload = async (pending: PendingUpload) => {
    setUploading(true);
    setUploadProgress(null);
    try {
      if (pending.kind === "local") {
        const uploaded = await api.sftpUploadLocal(
          connectionId,
          pending.files.map((file) => file.path),
          pending.remoteDir,
        );
        onNotify(`已上传 ${uploaded.length} 个文件到 ${pending.remoteDir}`, "success");
      } else {
        const overallTotal = pending.files.reduce((sum, file) => sum + file.size, 0);
        let overallOffset = 0;
        for (const [index, file] of pending.files.entries()) {
          await uploadDroppedFile(
            connectionId,
            pending.remoteDir,
            file,
            index + 1,
            pending.files.length,
            overallOffset,
            overallTotal,
          );
          overallOffset += file.size;
        }
        onNotify(`已上传 ${pending.files.length} 个文件到 ${pending.remoteDir}`, "success");
      }
      await refresh();
    } catch (uploadError) {
      onNotify(
        `${pending.kind === "drop" ? "拖拽上传" : "上传"}失败：${api.errorMessage(uploadError)}`,
        "error",
      );
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const confirmUpload = async () => {
    const pending = pendingUpload;
    if (!pending || uploading) return;
    setPendingUpload(null);
    void runUpload(pending);
  };

  const dialogTitle = !fileDialog
    ? ""
    : fileDialog.kind === "rename"
      ? "重命名"
      : fileDialog.kind === "delete"
        ? fileDialog.entry?.isDir
          ? "删除文件夹"
          : "删除文件"
        : fileDialog.kind === "chmod"
          ? "修改权限"
          : fileDialog.kind === "new-file"
            ? "新建文件"
            : "新建文件夹";
  const dialogDescription = !fileDialog
    ? ""
    : fileDialog.kind === "rename"
      ? `把「${fileDialog.entry?.name}」重命名为：`
      : fileDialog.kind === "delete"
        ? fileDialog.entry?.isDir
          ? `将递归删除文件夹「${fileDialog.entry?.name}」以及其中的所有文件。此操作无法撤销。`
          : `将永久删除文件「${fileDialog.entry?.name}」。此操作无法撤销。`
        : fileDialog.kind === "chmod"
          ? `设置「${fileDialog.entry?.name}」的访问权限（八进制 000–777）。`
          : fileDialog.kind === "new-file"
            ? `将在 ${fileDialog.parentPath} 中创建一个空文件：`
            : `将在 ${fileDialog.parentPath} 中创建文件夹：`;
  const dialogConfirmLabel =
    fileDialog?.kind === "rename"
      ? "重命名"
      : fileDialog?.kind === "delete"
        ? "确认删除"
        : fileDialog?.kind === "chmod"
          ? "应用权限"
          : fileDialog?.kind === "new-file"
            ? "创建文件"
            : "创建文件夹";

  const openFileContextMenu = (
    event: ReactMouseEvent,
    entry: SftpEntry | null,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    if (!data) return;
    const menuWidth = 226;
    const menuHeight = entry ? (entry.isDir ? 372 : 322) : 190;
    const x = Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8));
    if (!entry) {
      setSelectedPaths([]);
      selectionAnchorRef.current = null;
    } else if (!selectedPaths.includes(entry.path)) {
      setSelectedPaths([entry.path]);
      selectionAnchorRef.current = entry.path;
    }
    setContextMenu({ x, y, entry });
  };

  const beginFileDialog = (
    kind: FileDialogKind,
    entry?: SftpEntry,
    parentOverride?: string,
  ) => {
    setContextMenu(null);
    setDialogError(null);
    const parentPath =
      parentOverride ?? (entry?.isDir ? entry.path : data?.path ?? currentPathRef.current ?? "/");
    let value = "";
    if (kind === "rename") value = entry?.name ?? "";
    else if (kind === "chmod") value = octalPermissions(entry?.permissions ?? null);
    else if (kind === "new-file") value = "untitled.txt";
    else if (kind === "new-folder") value = "新建文件夹";
    setFileDialog({ kind, entry: entry ?? null, parentPath, value });
  };

  const copyRemotePath = async (path: string) => {
    setContextMenu(null);
    try {
      await copyTextToClipboard(path);
      onNotify(`已复制远程路径：${path}`, "success");
    } catch {
      onNotify("复制失败：剪贴板不可用", "error");
    }
  };

  const submitFileDialog = async () => {
    if (!fileDialog || dialogBusy || !data) return;
    const { kind, entry, parentPath } = fileDialog;
    const value = fileDialog.value.trim();
    if (kind === "delete") {
      if (!entry) return;
    } else if (kind === "chmod") {
      if (!/^[0-7]{3}$/.test(value)) {
        setDialogError("请输入三位八进制权限，例如 755");
        return;
      }
    } else if (!validRemoteName(value)) {
      setDialogError("请输入有效的名称（不能包含 / 或 \\）");
      return;
    }
    setDialogBusy(true);
    setDialogError(null);
    try {
      let message = "";
      if (kind === "rename") {
        if (!entry) return;
        await api.sftpRename(connectionId, entry.path, value);
        message = `已将「${entry.name}」重命名为「${value}」`;
      } else if (kind === "delete") {
        if (!entry) return;
        await api.sftpDelete(connectionId, entry.path);
        message = entry.isDir
          ? `已删除文件夹「${entry.name}」及其全部内容`
          : `已删除文件「${entry.name}」`;
      } else if (kind === "chmod") {
        if (!entry) return;
        const applied = await api.sftpChmod(
          connectionId,
          entry.path,
          Number.parseInt(value, 8),
        );
        message = `已将「${entry.name}」的权限修改为 ${applied.toString(8).padStart(3, "0")}`;
      } else if (kind === "new-file") {
        await api.sftpCreateFile(connectionId, parentPath, value);
        message = `已在 ${parentPath} 创建文件「${value}」`;
      } else {
        await api.sftpCreateDir(connectionId, parentPath, value);
        message = `已在 ${parentPath} 创建文件夹「${value}」`;
      }
      setFileDialog(null);
      onNotify(message, "success");
      await refresh();
    } catch (actionError) {
      const message = api.errorMessage(actionError);
      setDialogError(message);
      const actionLabel =
        kind === "rename"
          ? "重命名"
          : kind === "delete"
            ? "删除"
            : kind === "chmod"
              ? "修改权限"
              : kind === "new-file"
                ? "新建文件"
                : "新建文件夹";
      onNotify(`${actionLabel}失败：${message}`, "error");
    } finally {
      setDialogBusy(false);
    }
  };

  const openEditor = (entry: SftpEntry) => {
    if (entry.isDir) return;
    setContextMenu(null);
    setSelectedPaths([entry.path]);
    selectionAnchorRef.current = entry.path;
    setEditingEntry(entry);
  };

  const selectedEntries = data ? selectedEntriesInOrder(data.entries, selectedPaths) : [];

  const downloadEntries = async (entries: SftpEntry[]) => {
    if (busy || entries.length === 0) return;
    try {
      if (entries.length === 1) {
        const entry = entries[0];
        if (entry.isDir) {
          const localParent = await openDialog({
            title: `选择保存文件夹「${entry.name}」的位置`,
            directory: true,
          });
          if (typeof localParent !== "string" || !localParent) return;
          setBusy(`download:${entry.path}`);
          await api.sftpDownloadDir(connectionId, entry.path, localParent);
          onNotify(`已下载文件夹 ${entry.name} 到 ${localParent}`, "success");
          return;
        }
        const localPath = await saveDialog({
          title: `保存 ${entry.name}`,
          defaultPath: entry.name,
        });
        if (typeof localPath !== "string" || !localPath) return;
        setBusy(`download:${entry.path}`);
        await api.sftpDownloadFile(connectionId, entry.path, localPath);
        onNotify(`已下载 ${entry.name} 到 ${localPath}`, "success");
        return;
      }

      const localParent = await openDialog({
        title: `选择保存 ${entries.length} 个项目的位置`,
        directory: true,
      });
      if (typeof localParent !== "string" || !localParent) return;
      setBusy("download:multi");
      let downloaded = 0;
      const failed: string[] = [];
      for (const entry of entries) {
        try {
          if (entry.isDir) {
            await api.sftpDownloadDir(connectionId, entry.path, localParent);
          } else {
            await api.sftpDownloadFile(
              connectionId,
              entry.path,
              joinLocalPath(localParent, entry.name),
            );
          }
          downloaded += 1;
        } catch {
          failed.push(entry.name);
        }
      }
      if (failed.length === 0) {
        onNotify(`已下载 ${downloaded} 个项目到 ${localParent}`, "success");
      } else {
        onNotify(
          `已下载 ${downloaded} 个项目，失败 ${failed.length} 个：${failed.join("、")}`,
          "error",
        );
      }
    } catch (downloadError) {
      onNotify(`下载失败：${api.errorMessage(downloadError)}`, "error");
    } finally {
      setBusy(null);
    }
  };

  const download = async (entry: SftpEntry) => {
    const targets = data ? downloadTargetsForEntry(data.entries, selectedPaths, entry) : [entry];
    await downloadEntries(targets);
  };

  const createFolder = async () => {
    if (!data || !newFolderName.trim() || busy) return;
    setBusy("mkdir");
    try {
      await api.sftpCreateDir(connectionId, data.path, newFolderName.trim());
      onNotify(`已创建远程文件夹「${newFolderName.trim()}」`, "success");
      setNewFolderOpen(false);
      setNewFolderName("");
      await refresh();
    } catch (createError) {
      onNotify(`新建文件夹失败：${api.errorMessage(createError)}`, "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className={`file-browser-panel ${dragOver ? "is-drag-over" : ""} ${
        dropTargetFolderPath ? "is-folder-drop-active" : ""
      }`}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDragOver(true);
        setDropTargetFolderPath(null);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDragOver(false);
          setDropTargetFolderPath(null);
        }
      }}
      onDrop={(event) => void handleDrop(event)}
      aria-label="远程文件"
    >
      <div className="file-panel-head">
        <div className="file-panel-title">
          <span className="file-panel-title-icon">
            <FolderOpen size={15} />
          </span>
          <span>
            <strong>远程文件</strong>
            <small>{connectionName}</small>
          </span>
        </div>
        <div className="file-panel-head-actions">
          <button
            type="button"
            className="file-panel-icon-btn"
            onClick={() => void refresh()}
            title="刷新远程目录"
            aria-label="刷新远程目录"
            disabled={loading || busy !== null}
          >
            <RefreshCw size={13} className={loading ? "spin" : ""} />
          </button>
          <button
            type="button"
            className="file-panel-icon-btn close"
            onClick={onClose}
            title="收起文件面板（可从顶栏的文件夹按钮重新打开）"
            aria-label="收起远程文件面板"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {uploading && (
        <div className="file-upload-progress is-top" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadProgressPercent(uploadProgress) ?? undefined}>
          <div className="file-upload-progress-bar">
            <span style={{ width: `${uploadProgressPercent(uploadProgress) ?? 8}%` }} />
          </div>
          <small>{uploadProgressLabel(uploadProgress)}</small>
        </div>
      )}

      <div
        className={`file-follow-banner ${
          followTerminal ? (realtimeFollow ? "mode-realtime" : "mode-compat") : "mode-off"
        }`}
        role="status"
        aria-live="polite"
      >
        <span className="file-follow-banner-icon">
          <LocateFixed size={15} />
        </span>
        <span className="file-follow-banner-copy">
          <strong>
            {followTerminal ? (realtimeFollow ? "实时跟随中" : "兼容跟随中") : "跟随已暂停"}
          </strong>
          <small>
            {followTerminal
              ? realtimeFollow
                ? "提示符自动同步真实目录"
                : "检测 cd 命令（兼容）"
              : "面板目录保持不动"}
          </small>
        </span>
        <span className="file-follow-badge">
          {followTerminal ? (realtimeFollow ? "OSC 7 · 实时" : "CD · 兼容") : "已关闭"}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={followTerminal}
          className={`file-follow-switch ${followTerminal ? "is-on" : "is-off"}`}
          onClick={onToggleFollow}
          title={
            followTerminal
              ? realtimeFollow
                ? "实时跟随已开启：点击暂停"
                : "兼容跟随已开启：点击暂停（Bash / Zsh / Fish 会升级为实时跟随）"
              : "跟随已暂停：点击恢复（默认开启）"
          }
          aria-label={followTerminal ? "暂停目录跟随" : "开启目录跟随"}
        >
          <span className="file-follow-switch-track">
            <span className="file-follow-switch-knob" />
          </span>
          <span className="file-follow-switch-state">{followTerminal ? "开" : "关"}</span>
        </button>
      </div>

      <div className="file-panel-toolbar">
        <button
          type="button"
          className="file-panel-icon-btn"
          onClick={() => {
            if (data?.parentPath) void navigate(data.parentPath);
          }}
          disabled={!data?.parentPath || loading || busy !== null}
          title="上一级目录"
          aria-label="上一级目录"
        >
          <ArrowUp size={14} />
        </button>
        <div className="file-panel-path" title={data?.path ?? ""}>
          {data?.path ?? "正在读取目录…"}
        </div>
        {onCdInTerminal && data && (
          <button
            type="button"
            className="file-panel-tool"
            onClick={() => onCdInTerminal(data.path)}
            title="在当前终端中 cd 到这个目录"
            aria-label="在终端中进入当前目录"
          >
            <HardDriveDownload size={13} />
          </button>
        )}
      </div>

      <div className="file-panel-actions">
        <button
          type="button"
          className="file-panel-action primary"
          onClick={() => void pickAndUpload()}
          disabled={!data || busy !== null || uploading}
          title="选择本地文件上传到当前目录"
        >
          {uploading ? <LoaderCircle size={13} className="spin" /> : <Upload size={13} />}
          上传文件
        </button>
        <button
          type="button"
          className="file-panel-action"
          onClick={() => setNewFolderOpen((previous) => !previous)}
          disabled={!data || busy !== null}
          title="在当前目录新建文件夹"
        >
          <FolderPlus size={13} />
          新建文件夹
        </button>
        <span className="file-panel-drop-hint">或拖文件到这里</span>
      </div>

      {newFolderOpen && (
        <div className="file-panel-new-folder">
          <input
            type="text"
            value={newFolderName}
            onChange={(event) => setNewFolderName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void createFolder();
              if (event.key === "Escape") {
                setNewFolderOpen(false);
                setNewFolderName("");
              }
            }}
            placeholder="新文件夹名称"
            autoFocus
            spellCheck={false}
            autoComplete="off"
          />
          <button
            type="button"
            onClick={() => void createFolder()}
            disabled={!newFolderName.trim() || busy !== null}
          >
            创建
          </button>
        </div>
      )}

      {error && (
        <div className="file-panel-error" role="alert">
          <TtyFace mood="error" size={24} alt="" />
          <span>{error}</span>
          <button type="button" onClick={() => void refresh()}>
            重试
          </button>
        </div>
      )}

      <div
        className="file-panel-list"
        role="list"
        onContextMenu={(event) => {
          const target = event.target as HTMLElement;
          const row = target.closest<HTMLElement>(".file-entry");
          const path = row?.dataset.filePath;
          const entry = path ? data?.entries.find((item) => item.path === path) ?? null : null;
          openFileContextMenu(event, entry);
        }}
      >
        {!data && loading && (
          <div className="file-panel-loading">
            <TtyFace mood="sleepy" size={32} alt="" />
            正在连接 SFTP 并读取目录…
          </div>
        )}
        {data && data.entries.length === 0 && !loading && (
          <div className="file-panel-empty">
            <TtyFace mood="idle" size={42} alt="" />
            <span>这个目录是空的</span>
            <small>拖拽本地文件到这里即可上传</small>
          </div>
        )}
        {data?.entries.map((entry) => {
          const selected = selectedPaths.includes(entry.path);
          const downloading =
            busy === `download:${entry.path}` || (busy === "download:multi" && selected);
          const isFolderDropTarget = entry.isDir && dropTargetFolderPath === entry.path;
          return (
            <div
              key={entry.path}
              className={`file-entry ${entry.isDir ? "is-dir" : "is-file"} ${
                selected ? "is-selected" : ""
              } ${isFolderDropTarget ? "is-drop-target" : ""}`}
              role="listitem"
              data-file-path={entry.path}
              onDragOver={
                entry.isDir
                  ? (event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      event.dataTransfer.dropEffect = "copy";
                      setDragOver(true);
                      setDropTargetFolderPath(entry.path);
                    }
                  : undefined
              }
              onDragLeave={
                entry.isDir
                  ? (event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                        setDropTargetFolderPath((current) => (current === entry.path ? null : current));
                      }
                    }
                  : undefined
              }
              onDrop={
                entry.isDir ? (event) => void handleDrop(event, entry.path) : undefined
              }
            >
              <button
                type="button"
                className="file-entry-main"
                onClick={(event) => {
                  if (event.shiftKey) {
                    const paths = data?.entries.map((item) => item.path) ?? [];
                    setSelectedPaths(selectRangePaths(paths, selectionAnchorRef.current, entry.path));
                    return;
                  }
                  if (event.ctrlKey || event.metaKey) {
                    selectionAnchorRef.current = entry.path;
                    setSelectedPaths((current) => toggleSelectedPath(current, entry.path, true));
                    return;
                  }
                  if (entry.isDir) void navigate(entry.path);
                  else {
                    selectionAnchorRef.current = entry.path;
                    setSelectedPaths([entry.path]);
                  }
                }}
                onDoubleClick={() => {
                  if (!entry.isDir) openEditor(entry);
                }}
                title={
                  entry.isDir
                    ? `打开文件夹 ${entry.name} · 按住 Ctrl 可多选 · 按住 Shift 可选中一段 · 也可以把本地文件拖到这里直接上传到此文件夹`
                    : `${entry.name} · 双击打开编辑 · 按住 Ctrl 可多选 · 按住 Shift 可选中一段 · ${formatMode(entry)} · ${formatBytes(entry.size)}`
                }
              >
                <span className="file-entry-icon">
                  {isFolderDropTarget ? <Upload size={16} /> : entryIcon(entry)}
                </span>
                <span className="file-entry-copy">
                  <strong>{entry.name}</strong>
                  <small>
                    {entry.isDir
                      ? isFolderDropTarget
                        ? "松开即可上传到此文件夹"
                        : "文件夹 · 可拖入文件直接上传"
                      : `${formatBytes(entry.size)} · ${formatModified(entry.modifiedAt)}`}
                  </small>
                </span>
              </button>
              <button
                type="button"
                className="file-entry-download"
                onClick={() => void download(entry)}
                disabled={busy !== null}
                title={
                  selectedPaths.length > 1 && selected
                    ? `下载选中的 ${selectedPaths.length} 项`
                    : `下载 ${entry.name}`
                }
                aria-label={
                  selectedPaths.length > 1 && selected
                    ? `下载选中的 ${selectedPaths.length} 项`
                    : `下载 ${entry.name}`
                }
              >
                {downloading ? (
                  <LoaderCircle size={13} className="spin" />
                ) : (
                  <Download size={13} />
                )}
              </button>
            </div>
          );
        })}
      </div>

      <div className="file-panel-foot">
        <span>
          {data
            ? selectedEntries.length > 0
              ? `已选 ${selectedEntries.length} 项 · 共 ${data.entries.length} 项`
              : `${data.entries.length} 项`
            : "SFTP"}
        </span>
        {selectedEntries.length > 1 ? (
          <button
            type="button"
            className="file-panel-download-selected"
            disabled={busy !== null}
            onClick={() => void downloadEntries(selectedEntries)}
          >
            {busy === "download:multi" ? "正在下载…" : `下载选中的 ${selectedEntries.length} 项`}
          </button>
        ) : (
          <span>Ctrl 多选 · Shift 连选 · 双击编辑 · 右键操作</span>
        )}
      </div>

      {dragOver && !dropTargetFolderPath && (
        <div className="file-drop-overlay" aria-hidden="true">
          <Upload size={26} />
          <strong>松开上传</strong>
          <span>{data?.path ?? "远程目录"}</span>
        </div>
      )}

      {contextMenu && data && (
        <div
          className="file-context-menu"
          role="menu"
          aria-label="远程文件操作"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onContextMenu={(event) => event.preventDefault()}
        >
          {contextMenu.entry ? (
            <>
              {contextMenu.entry.isDir ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy !== null}
                    onClick={() => {
                      const entry = contextMenu.entry!;
                      setContextMenu(null);
                      void navigate(entry.path);
                    }}
                  >
                    <FolderOpen size={14} />
                    打开文件夹
                  </button>
                  {onCdInTerminal && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={busy !== null}
                      onClick={() => {
                        const entry = contextMenu.entry!;
                        setContextMenu(null);
                        onCdInTerminal(entry.path);
                      }}
                    >
                      <HardDriveDownload size={14} />
                      在终端中 cd 到此目录
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy !== null}
                    onClick={() => {
                      const entry = contextMenu.entry!;
                      setContextMenu(null);
                      void download(entry);
                    }}
                  >
                    <Download size={14} />
                    {selectedEntries.length > 1 && selectedPaths.includes(contextMenu.entry.path)
                      ? `下载选中的 ${selectedEntries.length} 项`
                      : "下载"}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy !== null}
                    onClick={() => openEditor(contextMenu.entry!)}
                  >
                    <FilePenLine size={14} />
                    打开编辑
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy !== null}
                    onClick={() => {
                      const entry = contextMenu.entry!;
                      setContextMenu(null);
                      void download(entry);
                    }}
                  >
                    <Download size={14} />
                    {selectedEntries.length > 1 && selectedPaths.includes(contextMenu.entry.path)
                      ? `下载选中的 ${selectedEntries.length} 项`
                      : "下载"}
                  </button>
                </>
              )}
              <div className="file-context-divider" role="separator" />
              {contextMenu.entry.isDir && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy !== null}
                    onClick={() => beginFileDialog("new-file", contextMenu.entry ?? undefined)}
                  >
                    <FilePlus2 size={14} />
                    在此新建文件
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy !== null}
                    onClick={() => beginFileDialog("new-folder", contextMenu.entry ?? undefined)}
                  >
                    <FolderPlus size={14} />
                    在此新建文件夹
                  </button>
                </>
              )}
              <button
                type="button"
                role="menuitem"
                disabled={busy !== null}
                onClick={() => beginFileDialog("rename", contextMenu.entry ?? undefined)}
              >
                <Pencil size={14} />
                重命名
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={busy !== null}
                onClick={() => beginFileDialog("chmod", contextMenu.entry ?? undefined)}
              >
                <ShieldCheck size={14} />
                修改权限
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={busy !== null}
                onClick={() => void copyRemotePath(contextMenu.entry!.path)}
              >
                <Copy size={14} />
                复制路径
              </button>
              <div className="file-context-divider" role="separator" />
              <button
                type="button"
                role="menuitem"
                className="danger"
                disabled={busy !== null}
                onClick={() => beginFileDialog("delete", contextMenu.entry ?? undefined)}
              >
                <Trash2 size={14} />
                删除
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                disabled={busy !== null}
                onClick={() => beginFileDialog("new-file", undefined, data.path)}
              >
                <FilePlus2 size={14} />
                新建文件
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={busy !== null}
                onClick={() => beginFileDialog("new-folder", undefined, data.path)}
              >
                <FolderPlus size={14} />
                新建文件夹
              </button>
              <div className="file-context-divider" role="separator" />
              <button
                type="button"
                role="menuitem"
                onClick={() => void copyRemotePath(data.path)}
              >
                <Copy size={14} />
                复制当前路径
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={loading}
                onClick={() => {
                  setContextMenu(null);
                  void refresh();
                }}
              >
                <RefreshCw size={14} />
                刷新目录
              </button>
            </>
          )}
        </div>
      )}

      {fileDialog && (
        <div
          className="file-action-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !dialogBusy) setFileDialog(null);
          }}
        >
          <div
            className={`file-action-modal ${fileDialog.kind === "delete" ? "is-danger" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="file-action-title"
          >
            <div className="file-action-head">
              <span className="file-action-face">
                <TtyFace
                  mood={
                    fileDialog.kind === "delete"
                      ? "error"
                      : fileDialog.kind === "chmod"
                        ? "confused"
                        : "wink"
                  }
                  size={42}
                  alt=""
                />
              </span>
              <div className="file-action-copy">
                <h3 id="file-action-title">{dialogTitle}</h3>
                <p>{dialogDescription}</p>
              </div>
              <button
                type="button"
                className="modal-close file-action-close"
                onClick={() => setFileDialog(null)}
                disabled={dialogBusy}
                aria-label="关闭"
              >
                <X size={16} />
              </button>
            </div>

            {fileDialog.kind !== "delete" && (
              <label className="file-action-field">
                <span>
                  {fileDialog.kind === "rename"
                    ? "新名称"
                    : fileDialog.kind === "chmod"
                      ? "八进制权限"
                      : "名称"}
                </span>
                <input
                  autoFocus
                  className="file-action-input"
                  value={fileDialog.value}
                  onChange={(event) => {
                    setFileDialog((current) =>
                      current ? { ...current, value: event.target.value } : current,
                    );
                    setDialogError(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void submitFileDialog();
                    }
                  }}
                  placeholder={
                    fileDialog.kind === "chmod"
                      ? "755"
                      : fileDialog.kind === "new-file"
                        ? "例如 notes.txt"
                        : "输入名称"
                  }
                  inputMode={fileDialog.kind === "chmod" ? "numeric" : "text"}
                  maxLength={fileDialog.kind === "chmod" ? 3 : 255}
                  spellCheck={false}
                  disabled={dialogBusy}
                />
              </label>
            )}

            {fileDialog.kind === "chmod" && (
              <>
                <div className="file-mode-preview">
                  <code>{fileDialog.value || "---"}</code>
                  <span>{octalModePreview(fileDialog.value, fileDialog.entry?.isDir ?? false)}</span>
                </div>
                <div className="file-mode-presets">
                  {["644", "755", "600", "700"].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={fileDialog.value === mode ? "is-active" : ""}
                      onClick={() =>
                        setFileDialog((current) => (current ? { ...current, value: mode } : current))
                      }
                      disabled={dialogBusy}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </>
            )}

            {fileDialog.kind === "delete" && (
              <div className="file-action-warning">
                <TtyFace mood="error" size={22} alt="" />
                <span>
                  {fileDialog.entry?.isDir
                    ? "目录内的文件和子文件夹也会一并删除，请确认后继续。"
                    : "删除后无法恢复，请确认文件名后再继续。"}
                </span>
              </div>
            )}

            {dialogError && (
              <div className="file-action-error" role="alert">
                <TtyFace mood="error" size={20} alt="" />
                <span>{dialogError}</span>
              </div>
            )}

            <div className="file-action-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setFileDialog(null)}
                disabled={dialogBusy}
              >
                取消
              </button>
              <button
                type="button"
                className={`btn ${fileDialog.kind === "delete" ? "btn-danger" : "btn-primary"}`}
                onClick={() => void submitFileDialog()}
                disabled={
                  dialogBusy ||
                  (fileDialog.kind === "chmod" &&
                    !/^[0-7]{3}$/.test(fileDialog.value.trim())) ||
                  ((fileDialog.kind === "rename" ||
                    fileDialog.kind === "new-file" ||
                    fileDialog.kind === "new-folder") &&
                    !fileDialog.value.trim())
                }
              >
                {dialogBusy ? <LoaderCircle size={14} className="spin" /> : null}
                {dialogBusy ? "处理中…" : dialogConfirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingUpload && (
        <ConfirmDialog
          title="确认上传文件？"
          description={
            <>
              <span>
                将上传 {pendingUploadFiles(pendingUpload).length} 个文件到{" "}
                <strong>{pendingUpload.remoteDir}</strong>。确认后才会开始上传。
              </span>
              <ul className="file-upload-confirm-list">
                {pendingUploadFiles(pendingUpload).map((file) => (
                  <li key={`${file.name}-${file.sizeBytes}`}>
                    <span>{file.name}</span>
                    <small>{formatUploadBytes(file.sizeBytes)}</small>
                  </li>
                ))}
              </ul>
            </>
          }
          confirmLabel="开始上传"
          onCancel={() => setPendingUpload(null)}
          onConfirm={confirmUpload}
        />
      )}

      {editingEntry && (
        <RemoteFileEditor
          connectionId={connectionId}
          entry={editingEntry}
          onClose={() => setEditingEntry(null)}
          onSaved={() => void refresh()}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
