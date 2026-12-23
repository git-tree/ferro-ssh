import assert from "node:assert/strict";
import {
  commandPayload,
  createQuickCommand,
  defaultQuickCommands,
  normalizeQuickCommands,
  removeQuickCommand,
  suggestQuickCommandName,
  upsertQuickCommand,
  validateQuickCommandInput,
} from "../src/lib/quickCommands.ts";

assert.equal(validateQuickCommandInput({ name: "", command: "date" }), "请填写指令名称");
assert.equal(validateQuickCommandInput({ name: "查看时间", command: "   " }), "请填写实际命令");
assert.equal(validateQuickCommandInput({ name: "查看时间", command: "date", description: "显示时间" }), null);

assert.equal(suggestQuickCommandName("  date +%F\nextra"), "date +%F");
assert.equal(commandPayload("date"), "date\r");
assert.equal(commandPayload("echo a\necho b"), "echo a\recho b\r");

const created = createQuickCommand(
  { name: " 查看时间 ", command: " date ", description: " 显示时间 " },
  100,
);
assert.equal(created.name, "查看时间");
assert.equal(created.command, "date");
assert.equal(created.description, "显示时间");

const defaults = defaultQuickCommands(1);
assert.equal(defaults[0].name, "查看时间");
assert.equal(defaults[0].command, "date");

const normalized = normalizeQuickCommands([
  { id: "a", name: "查看时间", command: "date", description: "显示时间", createdAt: 1, updatedAt: 2 },
  { id: "a", name: "重复", command: "pwd" },
  { name: "", command: "bad" },
]);
assert.equal(normalized.length, 1);
assert.equal(normalized[0].id, "a");

const updated = upsertQuickCommand(normalized, {
  id: "a",
  name: "当前时间",
  command: "date '+%F %T'",
  description: "带秒",
}, 9);
assert.equal(updated[0].name, "当前时间");
assert.equal(updated[0].updatedAt, 9);

const added = upsertQuickCommand(updated, { name: "当前目录", command: "pwd" }, 10);
assert.equal(added.length, 2);
assert.equal(removeQuickCommand(added, "a").length, 1);

console.log("quick commands: validation, defaults, normalize, upsert, payload passed");
