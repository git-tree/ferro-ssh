import assert from "node:assert/strict";
import {
  downloadTargetsForEntry,
  joinLocalPath,
  selectRangePaths,
  selectedEntriesInOrder,
  toggleSelectedPath,
} from "../src/lib/fileSelection.ts";

assert.deepEqual(toggleSelectedPath([], "a", false), ["a"]);
assert.deepEqual(toggleSelectedPath(["a"], "b", true), ["a", "b"]);
assert.deepEqual(toggleSelectedPath(["a", "b"], "a", true), ["b"]);
assert.deepEqual(toggleSelectedPath(["a", "b"], "c", false), ["c"]);
assert.deepEqual(selectRangePaths(["/docs", "/hello.txt", "/notes.md", "/projects"], "/hello.txt", "/projects"), [
  "/hello.txt",
  "/notes.md",
  "/projects",
]);
assert.deepEqual(selectRangePaths(["/docs", "/hello.txt", "/notes.md"], "/notes.md", "/docs"), [
  "/docs",
  "/hello.txt",
  "/notes.md",
]);
assert.deepEqual(selectRangePaths(["/docs", "/hello.txt"], null, "/hello.txt"), ["/hello.txt"]);

const entries = [
  { path: "/docs", name: "docs" },
  { path: "/hello.txt", name: "hello.txt" },
  { path: "/notes.md", name: "notes.md" },
];

assert.deepEqual(
  selectedEntriesInOrder(entries, ["/notes.md", "/docs"]).map((entry) => entry.path),
  ["/docs", "/notes.md"],
);
assert.deepEqual(
  downloadTargetsForEntry(entries, ["/docs", "/hello.txt"], entries[0]).map((entry) => entry.path),
  ["/docs", "/hello.txt"],
);
assert.deepEqual(
  downloadTargetsForEntry(entries, ["/docs", "/hello.txt"], entries[2]).map((entry) => entry.path),
  ["/notes.md"],
);
assert.equal(joinLocalPath("D:\\Downloads\\", "hello.txt"), "D:\\Downloads\\hello.txt");
assert.equal(joinLocalPath("/tmp/out", "docs"), "/tmp/out/docs");

console.log("file selection: ctrl toggle, shift range, ordered multi download targets, local path join passed");
