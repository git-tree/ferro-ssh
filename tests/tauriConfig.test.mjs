import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const windows = config.app?.windows ?? [];

assert.ok(windows.length > 0, "tauri.conf.json should define at least one window");
for (const window of windows) {
  // Tauri's built-in file drop handler replaces WebView2's drop handler on
  // Windows. Leaving it enabled makes HTML5 drag and drop unusable with a
  // real mouse, so the drag-to-folder feature depends on this flag.
  assert.equal(
    window.dragDropEnabled,
    false,
    `window ${window.label ?? "(unnamed)"} must set dragDropEnabled: false for HTML5 drag and drop on Windows`,
  );
}
assert.equal(config.version, packageJson.version, "tauri.conf.json version should match package.json");
assert.equal(config.bundle?.createUpdaterArtifacts, true, "release builds must emit signed updater artifacts");
assert.ok(config.plugins?.updater?.pubkey, "updater public key must be configured");
assert.ok(
  Array.isArray(config.plugins?.updater?.endpoints) &&
    config.plugins.updater.endpoints.includes(
      "https://github.com/git-tree/ferro-ssh/releases/latest/download/latest.json",
    ),
  "updater should check the GitHub release manifest",
);
assert.ok(
  config.plugins.updater.endpoints.includes("https://cuishusen.top/update/latest.json"),
  "updater should keep the existing official HTTPS manifest as a fallback",
);

console.log(`tauri config: dragDropEnabled=false, version ${config.version}`);
