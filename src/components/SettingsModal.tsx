import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArchiveRestore,
  Bot,
  CalendarDays,
  Check,
  CheckCircle2,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Info,
  LoaderCircle,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  ShieldCheck,
  Trash2,
  Download,
  X,
} from "lucide-react";
import ThemeQuickMenu from "./ThemeQuickMenu";
import AiSettingsPanel from "./AiSettingsPanel";
import UpdateSettingsPanel from "./UpdateSettingsPanel";
import type { AppUpdateInfo, AppUpdateProgress } from "../lib/appUpdate";
import TtyFace, { TTY_FACE_LABELS, TTY_FACE_MOODS, type TtyFaceMood } from "./TtyFace";
import type {
  TerminalPalette,
  TerminalPalettePreference,
} from "../lib/terminalThemes";
import {
  APP_BACKGROUND_DEFAULTS,
  type AppBackgroundOptions,
  type AppBackgroundSettings,
} from "../lib/appBackground";
import type {
  AutoBackupItem,
  AutoBackupSettingsInput,
  AutoBackupSettingsView,
  AiSettingsInput,
  AiSettingsView,
  Theme,
  ThemePreference,
} from "../types";

export type SettingsTab = "appearance" | "backup" | "ai" | "update";

interface SettingsModalProps {
  initialTab?: SettingsTab;
  theme: Theme;
  themePreference: ThemePreference;
  appIcon: TtyFaceMood;
  onSelectAppIcon: (mood: TtyFaceMood) => void;
  palettePreference: TerminalPalettePreference;
  currentPalette: TerminalPalette;
  highlightEnabled: number;
  highlightTotal: number;
  onSelectTheme: (theme: ThemePreference) => void;
  onSelectPalette: (preference: TerminalPalettePreference) => void;
  onOpenPalette: () => void;
  onOpenBackup: () => void;
  background: AppBackgroundSettings;
  backgroundBusy: boolean;
  onChooseBackground: () => void | Promise<void>;
  onClearBackground: () => void;
  onUpdateBackgroundOptions: (patch: Partial<AppBackgroundOptions>) => void;
  onResetBackgroundOptions: () => void;
  autoBackupSettings: AutoBackupSettingsView | null;
  autoBackups: AutoBackupItem[];
  autoBackupBusy: string | null;
  onUpdateAutoBackupSettings: (input: AutoBackupSettingsInput) => Promise<boolean>;
  onRunAutoBackup: () => Promise<unknown>;
  onRestoreAutoBackup: (path: string) => Promise<boolean>;
  aiSettings: AiSettingsView | null;
  aiBusy: boolean;
  onSaveAiSettings: (input: AiSettingsInput) => Promise<boolean>;
  currentVersion: string;
  availableUpdate: AppUpdateInfo | null;
  updateChecking: boolean;
  updateInstalling: boolean;
  updateProgress: AppUpdateProgress | null;
  updateStatus: string;
  onCheckUpdate: () => void;
  onInstallUpdate: () => void;
  onClose: () => void;
}

const TAB_COPY: Record<SettingsTab, { title: string; subtitle: string }> = {
  appearance: {
    title: "外观与终端",
    subtitle: "切换应用明暗主题、终端配色与输出高亮",
  },
  backup: {
    title: "备份与恢复",
    subtitle: "按天加密滚动备份到本机；增删 SSH 连接时也会自动刷新今天的备份",
  },
  ai: {
    title: "AI 助手",
    subtitle: "接入兼容 OpenAI 接口的大模型，在终端侧边栏对话与执行命令",
  },
  update: {
    title: "软件更新",
    subtitle: "检查 GitHub 新版本，下载并安装后自动重启",
  },
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function formatTime(value: number | null): string {
  if (!value) return "尚未备份";
  return new Date(value).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function SettingsModal({
  initialTab = "appearance",
  theme,
  themePreference,
  appIcon,
  onSelectAppIcon,
  palettePreference,
  currentPalette,
  highlightEnabled,
  highlightTotal,
  onSelectTheme,
  onSelectPalette,
  onOpenPalette,
  onOpenBackup,
  background,
  backgroundBusy,
  onChooseBackground,
  onClearBackground,
  onUpdateBackgroundOptions,
  onResetBackgroundOptions,
  autoBackupSettings,
  autoBackups,
  autoBackupBusy,
  onUpdateAutoBackupSettings,
  onRunAutoBackup,
  onRestoreAutoBackup,
  aiSettings,
  aiBusy,
  onSaveAiSettings,
  currentVersion,
  availableUpdate,
  updateChecking,
  updateInstalling,
  updateProgress,
  updateStatus,
  onCheckUpdate,
  onInstallUpdate,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [retentionDraft, setRetentionDraft] = useState(
    String(autoBackupSettings?.retentionDays ?? 7),
  );
  const [retentionError, setRetentionError] = useState<string | null>(null);

  useEffect(() => {
    if (autoBackupSettings) {
      setRetentionDraft(String(autoBackupSettings.retentionDays));
      setRetentionError(null);
    }
  }, [autoBackupSettings?.retentionDays]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose]);

  const copy = TAB_COPY[tab];
  const busy = autoBackupBusy !== null;
  const settings = autoBackupSettings;

  const updateBackup = async (
    patch: Partial<AutoBackupSettingsInput>,
  ): Promise<boolean> => {
    if (!settings) return false;
    return onUpdateAutoBackupSettings({
      enabled: settings.enabled,
      directory: settings.usesDefaultDirectory ? null : settings.directory,
      retentionDays: settings.retentionDays,
      ...patch,
    });
  };

  const saveRetention = async () => {
    if (!settings) return;
    const value = Number.parseInt(retentionDraft, 10);
    if (!Number.isFinite(value) || value < 1 || value > 365) {
      setRetentionError("请输入 1 - 365 天");
      return;
    }
    if (value === settings.retentionDays) {
      setRetentionError(null);
      return;
    }
    const saved = await updateBackup({ retentionDays: value });
    if (!saved) setRetentionDraft(String(settings.retentionDays));
  };

  const chooseDirectory = async () => {
    if (!settings) return;
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        defaultPath: settings.directory,
        title: "选择自动备份存放目录",
      });
      if (typeof selected === "string") {
        await updateBackup({ directory: selected });
      }
    } catch (error) {
      setRetentionError(`选择目录失败：${String(error)}`);
    }
  };

  return (
    <div
      className="modal-backdrop settings-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal-card settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
      >
        <div className="settings-layout">
          <aside className="settings-nav">
            <div className="settings-nav-brand">
              <span className="settings-nav-brand-icon">
                <Settings2 size={19} />
              </span>
              <span>
                <strong>设置</strong>
                <small>Ferro SSH 工作台</small>
              </span>
            </div>

            <div className="settings-nav-label">偏好设置</div>
            <button
              type="button"
              className={`settings-nav-item ${tab === "appearance" ? "is-active" : ""}`}
              onClick={() => setTab("appearance")}
              aria-current={tab === "appearance" ? "page" : undefined}
            >
              <span className="settings-nav-icon palette">
                <Palette size={16} />
              </span>
              <span className="settings-nav-copy">
                <strong>外观与终端</strong>
                <small>明暗主题 · 终端配色 · 高亮</small>
              </span>
            </button>
            <button
              type="button"
              className={`settings-nav-item ${tab === "backup" ? "is-active" : ""}`}
              onClick={() => setTab("backup")}
              aria-current={tab === "backup" ? "page" : undefined}
            >
              <span className="settings-nav-icon backup">
                <ArchiveRestore size={16} />
              </span>
              <span className="settings-nav-copy">
                <strong>备份与恢复</strong>
                <small>自动备份 · 导入导出</small>
              </span>
            </button>
            <button
              type="button"
              className={`settings-nav-item ${tab === "ai" ? "is-active" : ""}`}
              onClick={() => setTab("ai")}
              aria-current={tab === "ai" ? "page" : undefined}
            >
              <span className="settings-nav-icon ai">
                <Bot size={16} />
              </span>
              <span className="settings-nav-copy">
                <strong>AI 助手</strong>
                <small>模型接入 · 终端操作</small>
              </span>
            </button>
            <button
              type="button"
              className={`settings-nav-item ${tab === "update" ? "is-active" : ""}`}
              onClick={() => setTab("update")}
              aria-current={tab === "update" ? "page" : undefined}
            >
              <span className="settings-nav-icon update">
                <Download size={16} />
              </span>
              <span className="settings-nav-copy">
                <strong>软件更新</strong>
                <small>检查版本 · 下载安装</small>
              </span>
            </button>

            <div className="settings-nav-foot">
              <span className="settings-nav-foot-dot" />
              <span>本地配置 · 安全存储</span>
            </div>
          </aside>

          <section className="settings-content">
            <header className="settings-content-head">
              <div>
                <h2 id="settings-modal-title">{copy.title}</h2>
                <p>{copy.subtitle}</p>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={onClose}
                aria-label="关闭设置"
              >
                <X size={18} />
              </button>
            </header>

            {tab === "appearance" && (
              <div className="settings-body appearance-settings">
                <ThemeQuickMenu
                  theme={theme}
                  themePreference={themePreference}
                  palettePreference={palettePreference}
                  currentPalette={currentPalette}
                  onSelectTheme={onSelectTheme}
                  onSelectPalette={onSelectPalette}
                  onOpenFull={onOpenPalette}
                />
                <div className="settings-section app-icon-card">
                  <div className="settings-section-head app-icon-head">
                    <span className="settings-section-icon app-icon-preview">
                      <TtyFace mood={appIcon} size={29} alt="" />
                    </span>
                    <div>
                      <strong>默认软件图标</strong>
                      <span>
                        当前：{TTY_FACE_LABELS[appIcon]} · 同步到侧栏品牌、窗口和任务栏图标
                      </span>
                    </div>
                  </div>
                  <p className="settings-section-copy">
                    TTY Faces 的 9 个动画表情都可以作为 Ferro SSH 的默认图标；连接中、出错、成功等状态仍按场景自动切换对应的脸。
                  </p>
                  <div className="app-icon-grid" role="radiogroup" aria-label="默认软件图标">
                    {TTY_FACE_MOODS.map((mood) => {
                      const selected = appIcon === mood;
                      return (
                        <button
                          key={mood}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          aria-label={`默认图标：${TTY_FACE_LABELS[mood]}`}
                          className={`app-icon-option ${selected ? "is-selected" : ""}`}
                          onClick={() => onSelectAppIcon(mood)}
                          title={`使用「${TTY_FACE_LABELS[mood]}」作为默认图标`}
                        >
                          <TtyFace mood={mood} size={34} alt="" />
                          <span>{TTY_FACE_LABELS[mood]}</span>
                          {selected && (
                            <span className="app-icon-option-check" aria-hidden="true">
                              <Check size={10} strokeWidth={3} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="settings-section app-background-card">
                  <div className="settings-section-head">
                    <span className="settings-section-icon background">
                      <ImageIcon size={18} />
                    </span>
                    <div>
                      <strong>全局背景图片</strong>
                      <span>
                        {background.dataUrl
                          ? background.enabled
                            ? `已启用 · ${background.fileName ?? "本地图片"}`
                            : `已关闭 · ${background.fileName ?? "本地图片"}`
                          : "未设置 · 可选用本地图片作为整个软件的背景"}
                      </span>
                    </div>
                  </div>
                  <p className="settings-section-copy">
                    全局背景可以随时开关。启用后连接中心、欢迎页、文件夹页、SSH 终端、远程文件管理和进程状态面板都会透出这层背景；可以调整不透明度、模糊和主题自适应遮罩，在氛围与文字可读性之间找到平衡。
                  </p>
                  <div className="background-preview-row">
                    <div className={`background-thumb ${background.dataUrl ? "has-image" : ""}`}>
                      {background.dataUrl ? (
                        <img src={background.dataUrl} alt="全局背景图片预览" />
                      ) : (
                        <ImageIcon size={25} />
                      )}
                    </div>
                    <div className="background-preview-actions">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => void onChooseBackground()}
                        disabled={backgroundBusy}
                      >
                        <FolderOpen size={14} />
                        {backgroundBusy
                          ? "正在读取图片…"
                          : background.dataUrl
                            ? "更换背景图片"
                            : "选择背景图片"}
                      </button>
                      {background.dataUrl && (
                        <button
                          type="button"
                          className="btn btn-text background-clear-btn"
                          onClick={onClearBackground}
                          disabled={backgroundBusy}
                        >
                          <Trash2 size={13} />
                          移除背景
                        </button>
                      )}
                      <span className="background-file-hint">
                        PNG / JPG / WebP / GIF / BMP · 仅保存在本机，不修改原图
                      </span>
                    </div>
                  </div>
                  {background.dataUrl && (
                    <label className="settings-switch background-enable-switch">
                      <input
                        type="checkbox"
                        checked={background.enabled}
                        disabled={backgroundBusy}
                        onChange={(event) =>
                          onUpdateBackgroundOptions({ enabled: event.target.checked })
                        }
                      />
                      <span className="settings-switch-track" />
                      <span>{background.enabled ? "全局背景已开启" : "全局背景已关闭"}</span>
                    </label>
                  )}
                  <div className="background-controls">
                    <label className="background-control">
                      <span>图片不透明度</span>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        step={1}
                        value={background.opacity}
                        onChange={(event) =>
                          onUpdateBackgroundOptions({ opacity: Number(event.target.value) })
                        }
                        aria-label="背景图片不透明度"
                      />
                      <b>{background.opacity}%</b>
                    </label>
                    <label className="background-control">
                      <span>背景模糊</span>
                      <input
                        type="range"
                        min={0}
                        max={24}
                        step={1}
                        value={background.blur}
                        onChange={(event) =>
                          onUpdateBackgroundOptions({ blur: Number(event.target.value) })
                        }
                        aria-label="背景模糊程度"
                      />
                      <b>{background.blur}px</b>
                    </label>
                    <label className="background-control">
                      <span>遮罩强度</span>
                      <input
                        type="range"
                        min={0}
                        max={85}
                        step={1}
                        value={background.dim}
                        onChange={(event) =>
                          onUpdateBackgroundOptions({ dim: Number(event.target.value) })
                        }
                        aria-label="背景遮罩强度"
                      />
                      <b>{background.dim}%</b>
                    </label>
                    <label className="background-control background-fit-control">
                      <span>铺放方式</span>
                      <select
                        value={background.fit}
                        onChange={(event) =>
                          onUpdateBackgroundOptions({
                            fit: event.target.value === "contain" ? "contain" : "cover",
                          })
                        }
                        aria-label="背景图片铺放方式"
                      >
                        <option value="cover">填充窗口 · 铺满裁切</option>
                        <option value="contain">完整显示 · 居中留边</option>
                      </select>
                    </label>
                  </div>
                  <div className="background-reset-row">
                    <button
                      type="button"
                      className="btn btn-secondary background-reset-btn"
                      onClick={onResetBackgroundOptions}
                      disabled={
                        backgroundBusy ||
                        (background.enabled === APP_BACKGROUND_DEFAULTS.enabled &&
                          background.opacity === APP_BACKGROUND_DEFAULTS.opacity &&
                          background.blur === APP_BACKGROUND_DEFAULTS.blur &&
                          background.dim === APP_BACKGROUND_DEFAULTS.dim &&
                          background.fit === APP_BACKGROUND_DEFAULTS.fit)
                      }
                    >
                      <RotateCcw size={13} />
                      恢复默认
                    </button>
                    <span>恢复不透明度、模糊、遮罩和铺放方式的默认值，已选图片会保留。</span>
                  </div>
                  <p className="background-settings-hint">
                    背景图片会按长边 2400px 自动压缩并保存到本机；GIF 使用首帧。关闭全局背景会保留已选图片，移除背景后立即恢复默认界面，原有终端配色与设置不受影响。
                  </p>
                </div>
                <div className="settings-info-strip">
                  <Info size={15} />
                  <span>
                    默认跟随系统外观。右上角的主题按钮单击即可切换暗色 / 亮色；长按约 0.5 秒打开快速主题面板，可改回跟随系统。
                    终端配色与输出高亮（{highlightEnabled} / {highlightTotal} 条规则已启用）在同一个外观入口中管理。
                  </span>
                </div>
              </div>
            )}

            {tab === "backup" && (
              <div className="settings-body backup-settings-panel">
                {!settings ? (
                  <div className="settings-loading">
                    <LoaderCircle size={18} className="spin" />
                    正在读取自动备份设置…
                  </div>
                ) : (
                  <>
                    <div className="settings-section auto-backup-card">
                      <div className="auto-backup-head">
                        <div className="settings-section-head">
                          <span className="settings-section-icon shield">
                            <HardDrive size={18} />
                          </span>
                          <div>
                            <strong>每日自动滚动备份</strong>
                            <span>一天一个文件 · 默认保留 {settings.retentionDays} 天</span>
                          </div>
                        </div>
                        <label className="settings-switch">
                          <input
                            type="checkbox"
                            checked={settings.enabled}
                            disabled={busy}
                            onChange={(event) =>
                              void updateBackup({ enabled: event.target.checked })
                            }
                          />
                          <span className="settings-switch-track" />
                          <span>{settings.enabled ? "已开启" : "已关闭"}</span>
                        </label>
                      </div>

                      <p className="settings-section-copy">
                        备份每天写入 <code>YYYY-MM-DD/ferro-ssh-YYYY-MM-DD.ferrobackup</code>。
                        新增或删除 SSH 连接时会立即刷新今天的备份；过期日期文件夹中的 Ferro 备份会自动清理。
                        文件使用本机系统凭据存储中随机密钥进行 AES-256-GCM 加密，仍建议定期用下方“手动导出”做一份可迁移的备份。
                      </p>

                      <div className="auto-backup-field">
                        <span className="auto-backup-field-label">存放位置</span>
                        <div className="auto-backup-path-row">
                          <span className="auto-backup-path" title={settings.directory}>
                            {settings.directory}
                          </span>
                          <button
                            type="button"
                            className="btn btn-secondary auto-backup-small-btn"
                            onClick={() => void chooseDirectory()}
                            disabled={busy}
                          >
                            <FolderOpen size={13} />
                            选择位置
                          </button>
                          {!settings.usesDefaultDirectory && (
                            <button
                              type="button"
                              className="btn btn-text auto-backup-small-btn"
                              onClick={() => void updateBackup({ directory: null })}
                              disabled={busy}
                              title={`恢复为默认目录：${settings.defaultDirectory}`}
                            >
                              恢复默认
                            </button>
                          )}
                        </div>
                        <span className="auto-backup-hint">
                          {settings.usesDefaultDirectory
                            ? `默认位置按系统区分（Windows 为 %LOCALAPPDATA%，macOS 为 Application Support，Linux 为 ~/.local/share）：${settings.defaultDirectory}`
                            : "正在使用自定义目录；只会清理形如 YYYY-MM-DD 且包含 Ferro 自动备份文件的子目录。"}
                        </span>
                      </div>

                      <div className="auto-backup-row">
                        <div className="auto-backup-retention">
                          <label htmlFor="auto-backup-retention-days">保留天数</label>
                          <div className="auto-backup-retention-control">
                            <input
                              id="auto-backup-retention-days"
                              type="number"
                              min={1}
                              max={365}
                              value={retentionDraft}
                              onChange={(event) => {
                                setRetentionDraft(event.target.value);
                                setRetentionError(null);
                              }}
                              onBlur={() => void saveRetention()}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") void saveRetention();
                              }}
                              disabled={busy}
                            />
                            <span>天</span>
                            {retentionDraft !== String(settings.retentionDays) && (
                              <button
                                type="button"
                                className="auto-backup-save-days"
                                onClick={() => void saveRetention()}
                                disabled={busy}
                              >
                                <Save size={12} />
                                保存
                              </button>
                            )}
                          </div>
                          {retentionError && (
                            <span className="auto-backup-retention-error">{retentionError}</span>
                          )}
                        </div>
                        <div className="auto-backup-last">
                          <span>最近备份</span>
                          <strong>{formatTime(settings.lastBackupAt)}</strong>
                          {settings.lastBackupDay && (
                            <small>{settings.lastBackupDay} 的备份</small>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary auto-backup-now"
                          onClick={() => void onRunAutoBackup()}
                          disabled={busy}
                          title="立即刷新今天的自动备份"
                        >
                          {autoBackupBusy === "running" ? (
                            <LoaderCircle size={14} className="spin" />
                          ) : (
                            <RefreshCw size={14} />
                          )}
                          立即备份
                        </button>
                      </div>
                    </div>

                    <div className="settings-section auto-backup-list-card">
                      <div className="auto-backup-list-head">
                        <div className="settings-section-head">
                          <span className="settings-section-icon calendar">
                            <CalendarDays size={18} />
                          </span>
                          <div>
                            <strong>自动备份历史</strong>
                            <span>共 {autoBackups.length} 份 · 点击恢复会合并到当前配置，不覆盖现有连接</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-text auto-backup-small-btn"
                          onClick={onOpenBackup}
                          disabled={busy}
                        >
                          <ArchiveRestore size={13} />
                          手动导出 / 导入
                        </button>
                      </div>
                      {autoBackups.length === 0 ? (
                        <div className="auto-backup-empty">
                          <ShieldCheck size={17} />
                          还没有自动备份。开启自动备份后，这里会出现按天保存的加密备份。
                        </div>
                      ) : (
                        <div className="auto-backup-list">
                          {autoBackups.map((item) => (
                            <div className="auto-backup-item" key={item.path}>
                              <span className="auto-backup-item-icon">
                                <CheckCircle2 size={15} />
                              </span>
                              <span className="auto-backup-item-copy">
                                <strong>{item.day}</strong>
                                <small>
                                  {formatBytes(item.sizeBytes)} ·{" "}
                                  {new Date(item.modifiedAt).toLocaleTimeString("zh-CN", {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </small>
                              </span>
                              <button
                                type="button"
                                className="auto-backup-restore"
                                onClick={() => void onRestoreAutoBackup(item.path)}
                                disabled={busy}
                                title={`从 ${item.day} 的自动备份恢复`}
                              >
                                {autoBackupBusy === "restore" ? (
                                  <LoaderCircle size={13} className="spin" />
                                ) : (
                                  <RotateCcw size={13} />
                                )}
                                恢复
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="settings-info-strip">
                      <Info size={15} />
                      <span>
                        自动备份密钥保存在本机系统凭据管理器里，因此只适合在这台电脑上恢复。
                        更换电脑前，请用“手动导出 / 导入”设置一个可迁移的备份密码。
                      </span>
                    </div>
                  </>
                )}
              </div>
            )}

            {tab === "ai" && (
              <AiSettingsPanel
                settings={aiSettings}
                busy={aiBusy}
                onSave={onSaveAiSettings}
              />
            )}

            {tab === "update" && (
              <UpdateSettingsPanel
                currentVersion={currentVersion}
                update={availableUpdate}
                checking={updateChecking}
                installing={updateInstalling}
                progress={updateProgress}
                status={updateStatus}
                onCheck={onCheckUpdate}
                onInstall={onInstallUpdate}
              />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
