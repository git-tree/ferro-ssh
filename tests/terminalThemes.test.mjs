import assert from "node:assert/strict";
import {
  ANSI_COLOR_FIELDS,
  BASE_COLOR_FIELDS,
  BRIGHT_COLOR_FIELDS,
  TERMINAL_PALETTE_PRESETS,
} from "../src/lib/terminalThemes.ts";

const REQUIRED_KEYS = [...BASE_COLOR_FIELDS, ...ANSI_COLOR_FIELDS, ...BRIGHT_COLOR_FIELDS].map(
  (field) => field.key,
);
const HEX = /^#[0-9a-f]{6}$/i;

assert.equal(REQUIRED_KEYS.length, 20);
assert.equal(TERMINAL_PALETTE_PRESETS.length, 17, "11 classic + 6 国风 presets");
assert.equal(
  new Set(TERMINAL_PALETTE_PRESETS.map((preset) => preset.id)).size,
  TERMINAL_PALETTE_PRESETS.length,
  "preset ids are unique",
);

for (const preset of TERMINAL_PALETTE_PRESETS) {
  assert.equal(Object.keys(preset.colors).length, 20, `${preset.id}: 20 colors`);
  for (const key of REQUIRED_KEYS) {
    assert.match(preset.colors[key], HEX, `${preset.id}.${key} must be a 6-digit hex color`);
  }
}

const guofeng = TERMINAL_PALETTE_PRESETS.filter((preset) => preset.id.startsWith("guofeng-"));
assert.deepEqual(
  guofeng.map((preset) => preset.name),
  ["国风 · 藕荷", "国风 · 青黛", "国风 · 竹青", "国风 · 藤黄", "国风 · 檀色", "国风 · 朱砂"],
);
assert.deepEqual(
  guofeng.map((preset) => preset.colors.background),
  ["#17131f", "#101722", "#0f1916", "#1b1710", "#1a1310", "#1b1114"],
);

function luminance(hex) {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255);
  const linear = channels.map((value) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground, background) {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

for (const preset of guofeng) {
  assert.ok(luminance(preset.colors.background) < 0.025, `${preset.id}: dark ink background`);
  assert.ok(
    contrast(preset.colors.foreground, preset.colors.background) >= 7,
    `${preset.id}: foreground contrast should be high`,
  );
  assert.notEqual(preset.colors.background, preset.colors.foreground);
}

console.log("terminal themes: 17 presets, 6 国风 palettes, all 20 color slots valid and readable");
