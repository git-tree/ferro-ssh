const versionNode = document.getElementById("version");
const notesNode = document.getElementById("notes");

function showRelease(version, notes) {
  versionNode.textContent = version ? `v${version}` : "已发布";
  notesNode.textContent = (notes || "").trim();
}

function readLocalManifest() {
  return fetch("./latest.json", { cache: "no-store" }).then((response) => {
    if (!response.ok) throw new Error("local manifest unavailable");
    return response.json();
  }).then((manifest) => {
    showRelease(String(manifest.version || "").replace(/^v/, ""), manifest.notes);
  });
}

function readGitHubRelease() {
  return fetch("https://api.github.com/repos/git-tree/ferro-ssh/releases/latest", {
    cache: "no-store",
    headers: { Accept: "application/vnd.github+json" },
  }).then((response) => {
    if (!response.ok) throw new Error("release unavailable");
    return response.json();
  }).then((release) => {
    showRelease(String(release.tag_name || "").replace(/^v/, ""), release.body);
  });
}

readLocalManifest().catch(() =>
  readGitHubRelease().catch(() => {
    versionNode.textContent = "请打开发布页查看";
  }),
);
