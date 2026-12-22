const versionNode = document.getElementById("version");
const notesNode = document.getElementById("notes");

fetch("https://api.github.com/repos/git-tree/ferro-ssh/releases/latest", {
  cache: "no-store",
  headers: { Accept: "application/vnd.github+json" },
})
  .then((response) => {
    if (!response.ok) throw new Error("release unavailable");
    return response.json();
  })
  .then((release) => {
    const version = String(release.tag_name || "").replace(/^v/, "");
    versionNode.textContent = version ? `v${version}` : "已发布";
    notesNode.textContent = (release.body || "").trim();
  })
  .catch(() => {
    versionNode.textContent = "请打开发布页查看";
  });
