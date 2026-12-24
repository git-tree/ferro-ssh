import assert from "node:assert/strict";
import {
  canDragWorkspaceTab,
  reorderWorkspaceTabs,
} from "../src/lib/tabOrder.ts";

const home = { kind: "home", id: "home" };
const folder = { kind: "folder", id: "folder:ops", folderId: "ops" };
const groupA = {
  kind: "group",
  id: "workspace:a",
  title: "A",
  mode: "connection",
  connectionId: "a",
};
const childA1 = {
  kind: "terminal",
  id: "session:a1",
  groupId: "workspace:a",
  connectionId: "a",
  name: "A",
  username: "ops",
  host: "a.example",
  port: 22,
  status: "connected",
  statusMessage: "",
};
const childA2 = {
  ...childA1,
  id: "session:a2",
};
const groupB = {
  kind: "group",
  id: "workspace:b",
  title: "B",
  mode: "connection",
  connectionId: "b",
};
const childB = {
  ...childA1,
  id: "session:b1",
  groupId: "workspace:b",
  connectionId: "b",
  name: "B",
  host: "b.example",
};

assert.equal(canDragWorkspaceTab(home), false);
assert.equal(canDragWorkspaceTab(groupA), true);
assert.equal(canDragWorkspaceTab(childA1), false);

const tabs = [home, groupA, childA1, childA2, folder, groupB, childB];

assert.deepEqual(
  reorderWorkspaceTabs(tabs, "workspace:b", "workspace:a", "before").map((tab) => tab.id),
  ["home", "workspace:b", "session:b1", "workspace:a", "session:a1", "session:a2", "folder:ops"],
);

assert.deepEqual(
  reorderWorkspaceTabs(tabs, "workspace:a", "workspace:b", "after").map((tab) => tab.id),
  ["home", "folder:ops", "workspace:b", "session:b1", "workspace:a", "session:a1", "session:a2"],
);

assert.deepEqual(
  reorderWorkspaceTabs(tabs, "folder:ops", "home", "before").map((tab) => tab.id),
  ["home", "folder:ops", "workspace:a", "session:a1", "session:a2", "workspace:b", "session:b1"],
);

assert.equal(reorderWorkspaceTabs(tabs, "home", "workspace:b", "before"), tabs);
assert.equal(reorderWorkspaceTabs(tabs, "workspace:a", "workspace:a", "after"), tabs);
assert.equal(reorderWorkspaceTabs(tabs, "session:a1", "workspace:b", "before"), tabs);

console.log("tab order: drag reorder keeps home first and moves grouped SSH sessions together");
