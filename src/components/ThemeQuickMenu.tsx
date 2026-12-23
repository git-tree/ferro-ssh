import { Fragment } from "react";
import { Check, Monitor, Moon, Palette, Sun } from "lucide-react";
import {
  TERMINAL_PALETTE_PRESETS,
  type TerminalPalette,
  type TerminalPalettePreference,
} from "../lib/terminalThemes";
import type { Theme, ThemePreference } from "../types";

interface ThemeQuickMenuProps {
  theme: Theme;
  themePreference: ThemePreference;
  palettePreference: TerminalPalettePreference;
  currentPalette: TerminalPalette;
  onSelectTheme: (theme: ThemePreference) => void;
  onSelectPalette: (preference: TerminalPalettePreference) => void;
  onOpenFull: () => void;
}

export default function ThemeQuickMenu({
  theme,
  themePreference,
  palettePreference,
  currentPalette,
  onSelectTheme,
  onSelectPalette,
  onOpenFull,
}: ThemeQuickMenuProps) {
  const autoSelected = palettePreference.mode === "auto";
  return (
    <div className="theme-quick-menu" role="dialog" aria-label="快速切换主题">
      <div className="theme-quick-heading">
        <span className="theme-quick-heading-icon">
          <Palette size={15} />
        </span>
        <span>
          <strong>快速主题</strong>
          <small>点击切换 · 当前终端配色：{currentPalette.name}</small>
        </span>
      </div>

      <div className="theme-quick-label">应用界面</div>
      <div className="theme-quick-app-row">
        <button
          type="button"
          className={`theme-choice ${themePreference === "system" ? "is-active" : ""}`}
          onClick={() => onSelectTheme("system")}
          aria-pressed={themePreference === "system"}
        >
          <span className={`theme-choice-swatch ${theme === "light" ? "theme-choice-light" : "theme-choice-dark"}`}>
            <Monitor size={14} />
          </span>
          <span>跟随系统</span>
          {themePreference === "system" && <Check size={12} className="theme-choice-check" />}
        </button>
        <button
          type="button"
          className={`theme-choice ${themePreference === "dark" ? "is-active" : ""}`}
          onClick={() => onSelectTheme("dark")}
          aria-pressed={themePreference === "dark"}
        >
          <span className="theme-choice-swatch theme-choice-dark">
            <Moon size={14} />
          </span>
          <span>暗色</span>
          {themePreference === "dark" && <Check size={12} className="theme-choice-check" />}
        </button>
        <button
          type="button"
          className={`theme-choice ${themePreference === "light" ? "is-active" : ""}`}
          onClick={() => onSelectTheme("light")}
          aria-pressed={themePreference === "light"}
        >
          <span className="theme-choice-swatch theme-choice-light">
            <Sun size={14} />
          </span>
          <span>亮色</span>
          {themePreference === "light" && <Check size={12} className="theme-choice-check" />}
        </button>
      </div>

      <div className="theme-quick-label">
        <span>终端配色</span>
        {palettePreference.mode === "custom" && (
          <span className="theme-quick-custom-tag">自定义中</span>
        )}
      </div>
      <div className="theme-quick-presets">
        <button
          type="button"
          className={`theme-preset-tile theme-preset-auto ${autoSelected ? "is-active" : ""}`}
          onClick={() => onSelectPalette({ mode: "auto" })}
          aria-pressed={autoSelected}
        >
          <span className="theme-preset-swatch theme-preset-swatch-auto" aria-hidden="true">
            <span className="theme-preset-auto-dark">Aa</span>
            <span className="theme-preset-auto-light">Aa</span>
          </span>
          <span className="theme-preset-name">跟随应用</span>
          {autoSelected && <Check size={11} className="theme-preset-check" />}
        </button>
        {TERMINAL_PALETTE_PRESETS.map((preset) => {
          const selected =
            palettePreference.mode === "preset" && palettePreference.presetId === preset.id;
          return (
            <Fragment key={preset.id}>
              {preset.id === "guofeng-ouhe" && (
                <span className="theme-quick-guofeng-label">国风色主题 · 六种中国色</span>
              )}
              <button
              type="button"
              className={`theme-preset-tile ${selected ? "is-active" : ""}`}
              onClick={() => onSelectPalette({ mode: "preset", presetId: preset.id })}
              title={preset.name}
              aria-pressed={selected}
            >
              <span
                className="theme-preset-swatch"
                style={{
                  background: preset.colors.background,
                  color: preset.colors.foreground,
                  borderColor: `${preset.colors.cyan}55`,
                }}
                aria-hidden="true"
              >
                <span style={{ color: preset.colors.green }}>❯</span>
                <span style={{ color: preset.colors.brightCyan }}>Aa</span>
                <span
                  className="theme-preset-cursor"
                  style={{ background: preset.colors.cursor }}
                />
              </span>
              <span className="theme-preset-name">{preset.name}</span>
              {selected && <Check size={11} className="theme-preset-check" />}
              </button>
            </Fragment>
          );
        })}
      </div>

      <div className="theme-quick-footer">
        <span>长按主题按钮可再次打开此面板</span>
        <button type="button" className="theme-quick-full" onClick={onOpenFull}>
          完整终端外观设置
        </button>
      </div>
    </div>
  );
}
