const versionNode = document.getElementById("version");
const notesNode = document.getElementById("notes");

fetch("https://github.com/git-tree/ferro-ssh/releases/latest/download/latest.json", {
  cache: "no-store",
})
  .then((response) => {
    if (!response.ok) throw new Error("manifest unavailable");
    return response.json();
  })
  .then((manifest) => {
    versionNode.textContent = manifest.version ? `v${manifest.version}` : "已发布";
    notesNode.textContent = manifest.notes || "";
  })
  .catch(() => {
    versionNode.textContent = "请打开发布页查看";
  });
