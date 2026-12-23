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
assert.equal(
  config.bundle?.windows?.nsis?.installMode,
  "currentUser",
  "Windows installer should keep current-user install locations so existing copies upgrade in place",
);
assert.equal(
  config.bundle?.windows?.webviewInstallMode?.type,
  "downloadBootstrapper",
  "The lightweight Windows installer should stay small and download WebView2 only when needed",
);
const offlineConfig = JSON.parse(
  readFileSync(new URL("../src-tauri/tauri.offline.conf.json", import.meta.url), "utf8"),
);
assert.equal(
  offlineConfig.bundle?.windows?.webviewInstallMode?.type,
  "offlineInstaller",
  "The full Windows installer overlay should embed the offline WebView2 runtime",
);
assert.equal(
  config.bundle?.windows?.nsis?.template,
  "windows/installer.nsi",
  "Windows installer should use the admin-required NSIS template",
);

const installerTemplate = readFileSync(new URL("../src-tauri/windows/installer.nsi", import.meta.url), "utf8");
assert.match(
  installerTemplate,
  /!if "\$\{INSTALLMODE\}" == "currentUser"[\s\S]*RequestExecutionLevel admin/,
  "current-user installer must still request administrator rights",
);
assert.doesNotMatch(
  installerTemplate,
  /!if "\$\{INSTALLMODE\}" == "currentUser"\s+RequestExecutionLevel user/,
  "current-user installer must not stay at user execution level",
);
assert.match(
  installerTemplate,
  /\$\{If\} \$UpdateMode <> 1\s+RMDir \/r "\$INSTDIR"/,
  "full uninstall must recursively delete the install directory",
);

console.log(`tauri config: dragDropEnabled=false, version ${config.version}`);
