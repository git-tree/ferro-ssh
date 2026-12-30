import { invoke } from "@tauri-apps/api/core";
import type {
  AiChatMessage,
  AiChatResult,
  AiSettingsInput,
  AiSettingsView,
  AutoBackupItem,
  AutoBackupRunResult,
  AutoBackupSettingsInput,
  AutoBackupSettingsView,
  BackupExportResult,
  BackupImportResult,
  Connection,
  ConnectionInput,
  Folder,
  FolderInput,
  SftpListResult,
  SftpLocalFileInfo,
  SftpReadFileRangeResult,
  SftpReadFileResult,
  SftpTransferResult,
  ServerStatus,
} from "../types";

export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export const listConnections = () => invoke<Connection[]>("list_connections");

export const saveConnection = (input: ConnectionInput) =>
  invoke<Connection>("save_connection", { input });

export const deleteConnection = (id: string) =>
  invoke<void>("delete_connection", { id });

export const duplicateConnection = (id: string) =>
  invoke<Connection>("duplicate_connection", { id });

export const moveConnection = (connectionId: string, folderId: string | null) =>
  invoke<Connection>("move_connection", { connectionId, folderId });

export const listFolders = () => invoke<Folder[]>("list_folders");

export const saveFolder = (input: FolderInput) =>
  invoke<Folder>("save_folder", { input });

export const deleteFolder = (id: string) =>
  invoke<void>("delete_folder", { id });

export const exportBackup = (path: string, password: string, includeSecrets: boolean) =>
  invoke<BackupExportResult>("export_backup", { path, password, includeSecrets });

export const importBackup = (path: string, password: string) =>
invoke<BackupImportResult>("import_backup", { path, password });

export const getAutoBackupSettings = () =>
  invoke<AutoBackupSettingsView>("get_auto_backup_settings");

export const updateAutoBackupSettings = (input: AutoBackupSettingsInput) =>
  invoke<AutoBackupSettingsView>("update_auto_backup_settings", { input });

export const runAutoBackup = (day: string, cutoffDay: string, reason?: string) =>
  invoke<AutoBackupRunResult>("run_auto_backup", { day, cutoffDay, reason: reason ?? null });

export const listAutoBackups = () => invoke<AutoBackupItem[]>("list_auto_backups");

export const importAutoBackup = (path: string) =>
  invoke<BackupImportResult>("import_auto_backup", { path });

export const sftpList = (connectionId: string, path: string | null) =>
  invoke<SftpListResult>("sftp_list", { connectionId, path });

export const sftpLocalFileInfo = (localPaths: string[]) =>
  invoke<SftpLocalFileInfo[]>("sftp_local_file_info", { localPaths });

export const sftpUploadLocal = (
  connectionId: string,
  localPaths: string[],
  remoteDir: string,
) => invoke<SftpTransferResult[]>("sftp_upload_local", { connectionId, localPaths, remoteDir });

export const sftpUploadBytes = (
  connectionId: string,
  remoteDir: string,
  fileName: string,
  dataBase64: string,
) =>
  invoke<SftpTransferResult>("sftp_upload_bytes", {
    connectionId,
    remoteDir,
    fileName,
    dataBase64,
  });

export const sftpUploadBegin = (
  connectionId: string,
  remoteDir: string,
  fileName: string,
  sizeBytes: number,
  fileIndex: number,
  fileCount: number,
  overallOffset: number,
  overallTotal: number,
) =>
  invoke<string>("sftp_upload_begin", {
    connectionId,
    remoteDir,
    fileName,
    sizeBytes,
    fileIndex,
    fileCount,
    overallOffset,
    overallTotal,
  });

export const sftpUploadChunk = (uploadId: string, dataBase64: string) =>
  invoke<number>("sftp_upload_chunk", { uploadId, dataBase64 });

export const sftpUploadFinish = (uploadId: string) =>
  invoke<SftpTransferResult>("sftp_upload_finish", { uploadId });

export const sftpUploadAbort = (uploadId: string) =>
  invoke<void>("sftp_upload_abort", { uploadId });

export const sftpDownloadFile = (
  connectionId: string,
  remotePath: string,
  localPath: string,
) =>
  invoke<SftpTransferResult>("sftp_download_file", {
    connectionId,
    remotePath,
    localPath,
  });

export const sftpDownloadDir = (
  connectionId: string,
  remotePath: string,
  localParent: string,
) =>
  invoke<SftpTransferResult>("sftp_download_dir", {
    connectionId,
    remotePath,
    localParent,
  });

export const sftpReadFile = (connectionId: string, remotePath: string) =>
  invoke<SftpReadFileResult>("sftp_read_file", { connectionId, remotePath });

export const sftpReadFileRange = (
  connectionId: string,
  remotePath: string,
  offset: number,
  length: number,
) =>
  invoke<SftpReadFileRangeResult>("sftp_read_file_range", {
    connectionId,
    remotePath,
    offset,
    length,
  });

export const sftpWriteFile = (
  connectionId: string,
  remotePath: string,
  dataBase64: string,
) =>
  invoke<SftpTransferResult>("sftp_write_file", {
    connectionId,
    remotePath,
    dataBase64,
  });

export const sftpCreateDir = (connectionId: string, remoteParent: string, name: string) =>
  invoke<string>("sftp_create_dir", { connectionId, remoteParent, name });

export const sftpCreateFile = (connectionId: string, remoteParent: string, name: string) =>
  invoke<string>("sftp_create_file", { connectionId, remoteParent, name });

export const sftpRename = (connectionId: string, remotePath: string, newName: string) =>
  invoke<string>("sftp_rename", { connectionId, remotePath, newName });

export const sftpDelete = (connectionId: string, remotePath: string) =>
  invoke<void>("sftp_delete", { connectionId, remotePath });

export const sftpChmod = (connectionId: string, remotePath: string, mode: number) =>
  invoke<number>("sftp_chmod", { connectionId, remotePath, mode });

export const getAiSettings = () => invoke<AiSettingsView>("get_ai_settings");

export const saveAiSettings = (input: AiSettingsInput) =>
  invoke<AiSettingsView>("save_ai_settings", { input });

export const aiChat = (messages: AiChatMessage[], temperature?: number) =>
  invoke<AiChatResult>("ai_chat", { request: { messages, temperature: temperature ?? null } });

export const connectSession = (
  sessionId: string,
  connectionId: string,
  cols: number,
  rows: number,
) => invoke<void>("ssh_connect", { sessionId, connectionId, cols, rows });

export const writeSession = (sessionId: string, data: string) =>
  invoke<void>("ssh_write", { sessionId, data });

export const resizeSession = (sessionId: string, cols: number, rows: number) =>
  invoke<void>("ssh_resize", { sessionId, cols, rows });

export const disconnectSession = (sessionId: string) =>
  invoke<void>("ssh_disconnect", { sessionId }).catch(() => undefined);

export const respondHostKey = (sessionId: string, accept: boolean) =>
  invoke<void>("ssh_host_key_response", { sessionId, accept });

export const setAppIcon = (mood: string) => invoke<void>("set_app_icon", { mood });

export const readBackgroundImage = (path: string) =>
  invoke<string>("read_background_image", { path });

export const getServerStatus = (connectionId: string) =>
  invoke<ServerStatus>("server_status", { connectionId });
