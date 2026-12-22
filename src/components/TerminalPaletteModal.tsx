import { Fragment, useEffect, useState } from "react";
import { Check, Highlighter, Palette, SlidersHorizontal, X } from "lucide-react";
import HighlightRulesPanel from "./HighlightRulesPanel";
import type { TerminalHighlightRule } from "../lib/terminalHighlight";
import {
  ANSI_COLOR_FIELDS,
  BASE_COLOR_FIELDS,
  BRIGHT_COLOR_FIELDS,
  TERMINAL_PALETTE_PRESETS,
  cloneTerminalColors,
  resolveTerminalPalette,
  type TerminalColorKey,
  type TerminalPalettePreference,
} from "../lib/terminalThemes";
import type { Theme } from "../types";

interface TerminalPaletteModalProps {
  preference: TerminalPalettePreference;
  appTheme: Theme;
  highlightRules: TerminalHighlightRule[];
  onChange: (preference: TerminalPalettePreference) => void;
  onHighlightRulesChange: (rules: TerminalHighlightRule[]) => void;
  onClose: () => void;
}

export default function TerminalPaletteModal({
  preference,
  appTheme,
  highlightRules,
  onChange,
  onHighlightRulesChange,
  onClose,
}: TerminalPaletteModalProps) {
  const [tab, setTab] = useState<"palette" | "highlight">("palette");
  const current = resolveTerminalPalette(preference, appTheme);
  const colors = current.colors;
  const isCustom = preference.mode === "custom";
  const enabledHighlightCount = highlightRules.filter((rule) => rule.enabled).length;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const enableCustom = () => {
    if (!isCustom) {
      onChange({ mode: "custom", colors: cloneTerminalColors(colors) });
    }
  };

  const updateCustomColor = (key: TerminalColorKey, value: string) => {
    if (preference.mode !== "custom") return;
    onChange({
      mode: "custom",
      colors: { ...preference.colors, [key]: value },
    });
  };

  const currentLabel =
    preference.mode === "auto"
      ? `跟随应用主题 · ${current.name}`
      : current.name;

  return (
    <div
      className="modal-backdrop palette-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal-card terminal-palette-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="terminal-palette-title"
      >
        <div className="modal-header">
          <div className="modal-header-icon palette-header-icon">
            {tab === "palette" ? <Palette size={20} /> : <Highlighter size={20} />}
          </div>
          <div className="modal-header-copy">
            <h2 id="terminal-palette-title">{tab === "palette" ? "终端配色" : "输出高亮"}</h2>
            <p>
              {tab === "palette"
                ? "选择预设或自定义终端背景、文字与 ANSI 颜色，正在运行的终端会实时更新"
                : "用正则表达式为终端输出细节上色，例如 IP 地址、URL、错误状态和文件权限"}
            </p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭终端外观设置">
            <X size={18} />
          </button>
        </div>

        <div className="terminal-style-tabs" role="tablist" aria-label="终端外观设置">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "palette"}
            className={tab === "palette" ? "is-active" : ""}
            onClick={() => setTab("palette")}
          >
            <Palette size={14} />
            配色方案
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "highlight"}
            className={tab === "highlight" ? "is-active" : ""}
            onClick={() => setTab("highlight")}
          >
            <Highlighter size={14} />
            输出高亮
            <span className="terminal-style-tab-count">
              {enabledHighlightCount}/{highlightRules.length}
            </span>
          </button>
        </div>

        {tab === "palette" ? (
          <div className="terminal-palette-body">
          <aside className="palette-sidebar">
            <div className="palette-sidebar-label">应用主题</div>
            <button
              type="button"
              className={`palette-auto-card ${preference.mode === "auto" ? "is-active" : ""}`}
              onClick={() => onChange({ mode: "auto" })}
              aria-pressed={preference.mode === "auto"}
            >
              <span className="palette-auto-swatch" aria-hidden="true">
                <span className="palette-auto-dark" />
                <span className="palette-auto-light" />
              </span>
              <span className="palette-auto-copy">
                <strong>跟随应用主题</strong>
                <small>暗色 / 亮色模式自动切换</small>
              </span>
              {preference.mode === "auto" && <Check size={15} className="palette-selected-check" />}
            </button>

            <div className="palette-sidebar-label">默认配色预设</div>
            <div className="palette-preset-list">
              {TERMINAL_PALETTE_PRESETS.map((preset) => {
                const active = preference.mode === "preset" && preference.presetId === preset.id;
                return (
                  <Fragment key={preset.id}>
                    {preset.id === "guofeng-ouhe" && (
                      <div className="palette-guofeng-label">国风色主题 · 六种中国色</div>
                    )}
                    <button
                    type="button"
                    className={`palette-preset-card ${active ? "is-active" : ""}`}
                    onClick={() => onChange({ mode: "preset", presetId: preset.id })}
                    aria-pressed={active}
                    title={`使用 ${preset.name} 配色`}
                  >
                    <span
                      className="palette-preset-swatch"
                      style={{
                        background: preset.colors.background,
                        color: preset.colors.foreground,
                      }}
                      aria-hidden="true"
                    >
                      <span style={{ color: preset.colors.green }}>~</span>
                      <span style={{ color: preset.colors.blue }}>$</span>
                      <span
                        className="palette-preset-cursor"
                        style={{ background: preset.colors.cursor }}
                      />
                      <span className="palette-preset-dots">
                        <i style={{ background: preset.colors.red }} />
                        <i style={{ background: preset.colors.yellow }} />
                        <i style={{ background: preset.colors.green }} />
                        <i style={{ background: preset.colors.cyan }} />
                      </span>
                    </span>
                    <span className="palette-preset-name">{preset.name}</span>
                    {active && <Check size={14} className="palette-selected-check" />}
                    </button>
                  </Fragment>
                );
              })}
            </div>
          </aside>

          <section className="palette-main">
            <div className="palette-section-heading">
              <span>实时预览</span>
              <span className="palette-current-chip">{currentLabel}</span>
            </div>
            <div className="palette-preview-frame">
              <div
                className="palette-preview-screen"
                style={{ background: colors.background, color: colors.foreground }}
              >
                <div className="palette-preview-titlebar">
                  <span className="palette-preview-dots">
                    <i style={{ background: colors.red }} />
                    <i style={{ background: colors.yellow }} />
                    <i style={{ background: colors.green }} />
                  </span>
                  <span>Ferro SSH — 配色预览</span>
                </div>
                <div className="palette-preview-content">
                  <div>
                    <span style={{ color: colors.green }}>tester@ferro</span>
                    <span style={{ color: colors.brightBlack }}>:</span>
                    <span style={{ color: colors.blue }}>~</span>
                    <span style={{ color: colors.brightBlack }}>$</span>{" "}
                    <span>ls --color</span>
                  </div>
                  <div>
                    <span style={{ color: colors.blue }}>backups/</span>{" "}
                    <span style={{ color: colors.cyan }}>config/</span>{" "}
                    <span style={{ color: colors.green }}>scripts/</span>{" "}
                    <span style={{ color: colors.magenta }}>readme.md</span>
                  </div>
                  <div>
                    <span style={{ color: colors.yellow }}>warning</span>{" "}
                    <span>磁盘使用率达到 82%</span>
                  </div>
                  <div>
                    <span style={{ color: colors.red }}>error</span>{" "}
                    <span>权限不足 · </span>
                    <span style={{ color: colors.brightGreen }}>fixed</span>{" "}
                    <span style={{ color: colors.brightBlack }}># 16 色 ANSI</span>
                  </div>
                  <div>
                    <span style={{ color: colors.green }}>tester@ferro</span>
                    <span style={{ color: colors.brightBlack }}>:</span>
                    <span style={{ color: colors.blue }}>~</span>
                    <span style={{ color: colors.brightBlack }}>$</span>{" "}
                    <span className="palette-preview-cursor" style={{ background: colors.cursor }} />
                  </div>
                  <div className="palette-ansi-grid" title="标准 ANSI 8 色与高亮 8 色">
                    {[...ANSI_COLOR_FIELDS, ...BRIGHT_COLOR_FIELDS].map(({ key, label }) => (
                      <span
                        key={key}
                        className="palette-ansi-swatch"
                        style={{ background: colors[key] }}
                        title={`${label} · ${colors[key]}`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="palette-custom-header">
              <div>
                <div className="palette-custom-title">自定义配色</div>
                <div className="palette-custom-subtitle">
                  {isCustom
                    ? "调整下面的颜色会立即生效并保存到本机"
                    : "从当前配色开始，自定义背景、文字、光标、选区和 16 个 ANSI 颜色"}
                </div>
              </div>
              {!isCustom && (
                <button type="button" className="btn btn-secondary btn-sm palette-custom-enable" onClick={enableCustom}>
                  <SlidersHorizontal size={14} />
                  开始自定义
                </button>
              )}
              {isCustom && <span className="palette-custom-badge">已启用</span>}
            </div>

            {isCustom && (
              <div className="palette-color-editor">
                <div className="palette-color-group">
                  <div className="palette-color-group-title">基础颜色</div>
                  <div className="palette-base-grid">
                    {BASE_COLOR_FIELDS.map(({ key, label }) => (
                      <label key={key} className="palette-color-field palette-color-field-wide">
                        <span className="palette-color-label">{label}</span>
                        <span className="palette-color-control">
                          <input
                            type="color"
                            className="palette-color-input"
                            value={colors[key]}
                            onChange={(event) => updateCustomColor(key, event.target.value)}
                            aria-label={label}
                          />
                          <code>{colors[key]}</code>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="palette-color-group">
                  <div className="palette-color-group-title">标准 ANSI 色</div>
                  <div className="palette-ansi-editor">
                    {ANSI_COLOR_FIELDS.map(({ key, label }) => (
                      <label key={key} className="palette-color-field">
                        <span className="palette-color-label">{label}</span>
                        <span className="palette-color-control">
                          <input
                            type="color"
                            className="palette-color-input"
                            value={colors[key]}
                            onChange={(event) => updateCustomColor(key, event.target.value)}
                            aria-label={label}
                          />
                          <code>{colors[key]}</code>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="palette-color-group">
                  <div className="palette-color-group-title">高亮 ANSI 色</div>
                  <div className="palette-ansi-editor">
                    {BRIGHT_COLOR_FIELDS.map(({ key, label }) => (
                      <label key={key} className="palette-color-field">
                        <span className="palette-color-label">{label}</span>
                        <span className="palette-color-control">
                          <input
                            type="color"
                            className="palette-color-input"
                            value={colors[key]}
                            onChange={(event) => updateCustomColor(key, event.target.value)}
                            aria-label={label}
                          />
                          <code>{colors[key]}</code>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
        ) : (
          <HighlightRulesPanel
            rules={highlightRules}
            palette={current}
            onChange={onHighlightRulesChange}
          />
        )}

        <div className="terminal-palette-footer">
          <span className="palette-footer-note">
            {tab === "palette"
              ? "配色只影响终端显示，不改变应用界面主题；选择会自动保存。"
              : "高亮只叠加在终端显示层，不修改远端内容或复制出的文本；规则会自动保存，仅对新输出生效。"}
          </span>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
