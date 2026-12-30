export type AuthType = "password" | "key";
export type Theme = "dark" | "light";
export type ThemePreference = Theme | "system";
// Built-in palette tokens (e.g. "mint") or a custom #RRGGBB color.
export type FolderColor = string;

export interface Folder {
  id: string;
  name: string;
  color: FolderColor;
  createdAt: number;
  updatedAt: number;
}

export interface FolderInput {
  id?: string | null;
  name: string;
  color: FolderColor;
}

export interface Connection {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  authType: AuthType;
  keyPath?: string | null;
  folderId?: string | null;
  hasPassword: boolean;
  hasPassphrase: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ConnectionInput {
  id?: string | null;
  name: string;
  host: string;
  port: number;
  username: string;
  authType: AuthType;
  keyPath?: string | null;
  folderId?: string | null;
  password?: string | null;
  passphrase?: string | null;
}

export interface ConnectionDraft {
  name?: string;
  host?: string;
  port?: number;
  username?: string;
  authType?: AuthType;
  keyPath?: string;
  folderId?: string | null;
}

export type SessionStatus = "connecting" | "connected" | "disconnected" | "error";

export interface TerminalTab {
  kind: "terminal";
  id: string;
  groupId?: string | null;
  connectionId: string;
  name: string;
  username: string;
  host: string;
  port: number;
  status: SessionStatus;
  statusMessage: string;
}

export interface SessionGroupTab {
  kind: "group";
  id: string;
  title: string;
  /** "tiled": multi-host concurrent workspace. "connection": one SSH workspace with internal sessions. */
  mode: "tiled" | "connection";
  /** Set for a single-connection workspace; all children use the same connection. */
  connectionId?: string | null;
}

export interface HomeTab {
  kind: "home";
  id: "home";
}

export interface FolderTab {
  kind: "folder";
  id: string;
  folderId: string;
}

export type WorkspaceTab = TerminalTab | SessionGroupTab | FolderTab | HomeTab;
export type TabInfo = TerminalTab;

export interface StatusEvent {
  sessionId: string;
  status: SessionStatus;
  message: string;
}

export interface DataEvent {
  sessionId: string;
  data: string;
}

export interface ExitEvent {
  sessionId: string;
  code: number | null;
  signal: string | null;
  message: string;
}

export interface HostKeyRequest {
  sessionId: string;
  host: string;
  port: number;
  fingerprint: string;
  algorithm: string;
  changed: boolean;
  previousFingerprint: string | null;
}

export interface BackupExportResult {
  path: string;
  connectionCount: number;
  folderCount: number;
  secretCount: number;
}

export interface BackupImportResult {
  importedConnections: number;
  skippedConnections: number;
  importedFolders: number;
  skippedFolders: number;
  importedSecrets: number;
  importedKnownHosts: number;
  restoredFolderAssignments: number;
}

export interface AutoBackupSettingsView {
  enabled: boolean;
  directory: string;
  defaultDirectory: string;
  usesDefaultDirectory: boolean;
  retentionDays: number;
  lastBackupAt: number | null;
  lastBackupDay: string | null;
  lastBackupPath: string | null;
}

export interface AutoBackupSettingsInput {
  enabled: boolean;
  directory: string | null;
  retentionDays: number;
}

export interface AutoBackupRunResult {
  day: string;
  path: string;
  connectionCount: number;
  folderCount: number;
  secretCount: number;
  removedDirectoryCount: number;
  createdAt: number;
}

export interface AutoBackupItem {
  day: string;
  path: string;
  sizeBytes: number;
  modifiedAt: number;
}

export interface SftpEntry {
  name: string;
  path: string;
  isDir: boolean;
  isSymlink: boolean;
  size: number;
  modifiedAt: number;
  permissions: number | null;
}

export interface SftpListResult {
  path: string;
  parentPath: string | null;
  entries: SftpEntry[];
}

export interface SftpTransferResult {
  remotePath: string;
  fileName: string;
  sizeBytes: number;
}

export interface SftpLocalFileInfo {
  path: string;
  fileName: string;
  sizeBytes: number;
}

export interface SftpUploadProgress {
  connectionId: string;
  fileName: string;
  fileIndex: number;
  fileCount: number;
  transferred: number;
  total: number;
  overallTransferred: number;
  overallTotal: number;
}

export interface SftpReadFileResult {
  remotePath: string;
  fileName: string;
  sizeBytes: number;
  dataBase64: string;
}

export interface SftpReadFileRangeResult {
  remotePath: string;
  fileName: string;
  sizeBytes: number;
  offset: number;
  dataBase64: string;
  eof: boolean;
}

export interface AiSettingsView {
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
}

export interface AiSettingsInput {
  baseUrl: string;
  model: string;
  apiKey?: string | null;
  clearApiKey?: boolean;
}

export interface AiChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiChatResult {
  content: string;
  model: string;
}

export interface ServerMemoryStatus {
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  usagePercent: number;
  swapTotalBytes: number;
  swapUsedBytes: number;
  swapUsagePercent: number;
}

export interface ServerDiskStatus {
  filesystem: string;
  mountPoint: string;
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  usagePercent: number;
}

export interface ServerProcessStatus {
  pid: number;
  ppid: number;
  user: string;
  cpuPercent: number;
  memoryPercent: number;
  rssKb: number;
  name: string;
  command: string;
}

export interface ServerStatus {
  collectedAt: number;
  hostname: string;
  kernel: string;
  uptimeSeconds: number;
  loadAverage: [number, number, number];
  cpuCores: number;
  cpuModel: string;
  cpuUsagePercent: number;
  memory: ServerMemoryStatus;
  disks: ServerDiskStatus[];
  processes: ServerProcessStatus[];
  warnings: string[];
}
