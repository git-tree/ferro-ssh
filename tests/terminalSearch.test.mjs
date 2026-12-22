import assert from "node:assert/strict";
import { collectTerminalMatches, nextMatchIndex } from "../src/lib/terminalSearch.ts";

const lines = ["hello Ferro", "ssh ferro@host", "FERRO again ferro"];
const matches = collectTerminalMatches(lines, "ferro");
assert.deepEqual(matches, [
  { row: 0, col: 6, length: 5 },
  { row: 1, col: 4, length: 5 },
  { row: 2, col: 0, length: 5 },
  { row: 2, col: 12, length: 5 },
]);
assert.equal(collectTerminalMatches(lines, "  ").length, 0);
assert.equal(nextMatchIndex(matches, null, false), 0);
assert.equal(nextMatchIndex(matches, { row: 0, col: 6 }, false), 1);
assert.equal(nextMatchIndex(matches, { row: 2, col: 12 }, false), 0);
assert.equal(nextMatchIndex(matches, { row: 0, col: 6 }, true), 3);
assert.equal(nextMatchIndex(matches, { row: 1, col: 10 }, false), 2);

console.log("terminalSearch tests passed");
