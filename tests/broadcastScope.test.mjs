import assert from "node:assert/strict";
import { broadcastTargetIdsForWorkspace } from "../src/lib/broadcastScope.ts";

const sessions = [
  { id: "solo", status: "connected" },
  { id: "tile-a", groupId: "group:concurrent", status: "connected" },
  { id: "tile-b", groupId: "group:concurrent", status: "connected" },
  { id: "tile-c", groupId: "group:concurrent", status: "connecting" },
  { id: "other-a", groupId: "group:other", status: "connected" },
  { id: "other-b", groupId: "group:other", status: "connected" },
];

assert.deepEqual(
  broadcastTargetIdsForWorkspace(
    { kind: "group", id: "group:concurrent", title: "并发会话", mode: "tiled" },
    sessions,
  ),
  ["tile-a", "tile-b"],
);

assert.deepEqual(
  broadcastTargetIdsForWorkspace(
    {
      kind: "terminal",
      id: "solo",
      connectionId: "host-1",
      name: "solo",
      username: "tester",
      host: "127.0.0.1",
      port: 22,
      status: "connected",
      statusMessage: "",
    },
    sessions,
  ),
  ["solo"],
);

assert.deepEqual(
  broadcastTargetIdsForWorkspace({ kind: "home", id: "home" }, sessions),
  [],
);

assert.deepEqual(
  broadcastTargetIdsForWorkspace(
    { kind: "folder", id: "folder:ops", folderId: "ops" },
    sessions,
  ),
  [],
);

console.log("broadcast scope: concurrent windows stay isolated from other workspaces");
