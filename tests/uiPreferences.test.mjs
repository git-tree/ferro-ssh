import assert from "node:assert/strict";
import {
  APP_BACKGROUND_DEFAULTS,
  isAppBackgroundActive,
  isBackgroundImageDataUrl,
  normalizeBackgroundOptions,
  TERMINAL_BACKGROUND_ALPHA,
  TERMINAL_BACKGROUND_ALPHA_LIGHT,
  terminalBackgroundAlphaForPalette,
} from "../src/lib/appBackground.ts";
import {
  clampAiPanelWidth,
  clampFilePanelWidth,
  clampEditorPreviewWidth,
  clampQuickCommandsWidth,
  clampRemoteEditorHeight,
  clampSidebarWidth,
  clampStatusPanelWidth,
  defaultAiPanelWidth,
  defaultRemoteEditorHeight,
  defaultStatusPanelWidth,
  AI_PANEL_DEFAULT_MAX_WIDTH,
  AI_PANEL_MIN_WIDTH,
  FILE_PANEL_DEFAULT_MAX_WIDTH,
  FILE_PANEL_MIN_WIDTH,
  EDITOR_MIN_HEIGHT,
  EDITOR_PREVIEW_DEFAULT_WIDTH,
  EDITOR_PREVIEW_MAX_WIDTH,
  EDITOR_PREVIEW_MIN_WIDTH,
  MIN_TERMINAL_HEIGHT,
  QUICK_COMMANDS_DEFAULT_MAX_WIDTH,
  QUICK_COMMANDS_DEFAULT_WIDTH,
  QUICK_COMMANDS_MIN_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_DEFAULT_MAX_WIDTH,
  STATUS_PANEL_DEFAULT_MAX_WIDTH,
  STATUS_PANEL_MIN_WIDTH,
} from "../src/lib/layoutPreferences.ts";
import { TERMINAL_PALETTE_PRESETS, terminalXtermTheme } from "../src/lib/terminalThemes.ts";
import { isThemePreference, resolveTheme } from "../src/lib/appTheme.ts";

assert.equal(clampSidebarWidth(100, 1440), SIDEBAR_MIN_WIDTH);
assert.equal(clampSidebarWidth(9999, 1440), SIDEBAR_DEFAULT_MAX_WIDTH);
assert.equal(clampSidebarWidth(410, 1440), 410);
assert.equal(clampSidebarWidth(9999, 1024), 540);

assert.equal(clampFilePanelWidth(50, 900), FILE_PANEL_MIN_WIDTH);
assert.equal(clampFilePanelWidth(250, 600), 250);
assert.equal(clampFilePanelWidth(9999, 1200), FILE_PANEL_DEFAULT_MAX_WIDTH);
assert.equal(clampFilePanelWidth(9999, 600), 280); // leave at least 320px for the terminal

assert.equal(defaultAiPanelWidth(1320), 317);
assert.equal(clampAiPanelWidth(50, 900), AI_PANEL_MIN_WIDTH);
assert.equal(clampAiPanelWidth(340, 900), 340);
assert.equal(clampAiPanelWidth(9999, 1200), AI_PANEL_DEFAULT_MAX_WIDTH);
assert.equal(clampAiPanelWidth(9999, 600), 280); // leave at least 320px for the terminal

assert.equal(defaultStatusPanelWidth(1320), 330);
assert.equal(clampStatusPanelWidth(50, 900), STATUS_PANEL_MIN_WIDTH);
assert.equal(clampStatusPanelWidth(340, 900), 340);
assert.equal(clampStatusPanelWidth(9999, 1200), STATUS_PANEL_DEFAULT_MAX_WIDTH);
assert.equal(clampStatusPanelWidth(9999, 300), 300);

assert.equal(clampQuickCommandsWidth(50, 900), QUICK_COMMANDS_MIN_WIDTH);
assert.equal(clampQuickCommandsWidth(QUICK_COMMANDS_DEFAULT_WIDTH, 900), QUICK_COMMANDS_DEFAULT_WIDTH);
assert.equal(clampQuickCommandsWidth(9999, 1200), QUICK_COMMANDS_DEFAULT_MAX_WIDTH);
assert.equal(clampQuickCommandsWidth(9999, 280), 280);

assert.equal(defaultRemoteEditorHeight(800), 368);
assert.equal(clampRemoteEditorHeight(50, 800), EDITOR_MIN_HEIGHT);
assert.equal(clampRemoteEditorHeight(360, 800), 360);
assert.equal(clampRemoteEditorHeight(9999, 800), 800 - MIN_TERMINAL_HEIGHT);
assert.equal(clampRemoteEditorHeight(9999, 300), EDITOR_MIN_HEIGHT);

assert.equal(clampEditorPreviewWidth(50, 900), EDITOR_PREVIEW_MIN_WIDTH);
assert.equal(clampEditorPreviewWidth(EDITOR_PREVIEW_DEFAULT_WIDTH, 900), EDITOR_PREVIEW_DEFAULT_WIDTH);
assert.equal(clampEditorPreviewWidth(9999, 1200), EDITOR_PREVIEW_MAX_WIDTH);
assert.equal(clampEditorPreviewWidth(9999, 400), 120);

assert.deepEqual(normalizeBackgroundOptions(null), APP_BACKGROUND_DEFAULTS);
assert.deepEqual(normalizeBackgroundOptions({ opacity: 999, blur: -4, dim: 200, fit: "contain" }), {
  enabled: true,
  opacity: 100,
  blur: 0,
  dim: 85,
  fit: "contain",
});
assert.deepEqual(normalizeBackgroundOptions({ opacity: 0, blur: 16, dim: 0, fit: "weird" }), {
  enabled: true,
  opacity: 10,
  blur: 16,
  dim: 0,
  fit: "cover",
});
assert.equal(normalizeBackgroundOptions({ enabled: false }).enabled, false);
assert.equal(isAppBackgroundActive({ dataUrl: "data:image/webp;base64,AAAA", enabled: true }), true);
assert.equal(isAppBackgroundActive({ dataUrl: "data:image/webp;base64,AAAA", enabled: false }), false);
assert.equal(isAppBackgroundActive({ dataUrl: null, enabled: true }), false);
assert.equal(TERMINAL_BACKGROUND_ALPHA < 1, true);
assert.equal(TERMINAL_BACKGROUND_ALPHA_LIGHT < TERMINAL_BACKGROUND_ALPHA, true);
assert.equal(terminalBackgroundAlphaForPalette(false, "#f8fafc"), 1);
assert.equal(terminalBackgroundAlphaForPalette(true, "#0a0e15"), TERMINAL_BACKGROUND_ALPHA);
assert.equal(terminalBackgroundAlphaForPalette(true, "#f8fafc"), TERMINAL_BACKGROUND_ALPHA_LIGHT);
assert.equal(isBackgroundImageDataUrl("data:image/webp;base64," + "A".repeat(40)), true);
assert.equal(isBackgroundImageDataUrl("javascript:alert(1)"), false);
assert.equal(isBackgroundImageDataUrl("data:text/html;base64,AAAA"), false);

assert.equal(isThemePreference("system"), true);
assert.equal(isThemePreference("light"), true);
assert.equal(isThemePreference("dark"), true);
assert.equal(isThemePreference("auto"), false);
assert.equal(resolveTheme("system", "light"), "light");
assert.equal(resolveTheme("system", "dark"), "dark");
assert.equal(resolveTheme("light", "dark"), "light");
assert.equal(resolveTheme("dark", "light"), "dark");

const palette = TERMINAL_PALETTE_PRESETS[0];
assert.equal(terminalXtermTheme(palette).background, palette.colors.background);
const translucent = terminalXtermTheme(palette, 0.78);
assert.match(translucent.background, /^rgba\(\d+, \d+, \d+, 0\.78\)$/);

console.log("ui preferences: pane clamping, editor height, background normalization, theme preference, translucent terminal theme passed");
