import assert from "node:assert/strict";
import { formatUpdateDate, parseUpdateDate } from "../src/lib/updateDate.ts";

function localStamp(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const raw = "2026-12-30 6:43:00.0 +00:00:00";
const parsed = parseUpdateDate(raw);
assert.ok(parsed, "raw updater date should parse");
assert.equal(parsed.toISOString(), "2026-12-30T06:43:00.000Z");
assert.equal(formatUpdateDate(raw), localStamp(parsed));
assert.equal(formatUpdateDate("2026-12-30T06:43:00Z"), localStamp(new Date("2026-12-30T06:43:00Z")));
assert.equal(formatUpdateDate(""), "");
assert.equal(formatUpdateDate("not-a-date"), "not-a-date");
assert.doesNotMatch(formatUpdateDate(raw), /\+00:00/);
assert.doesNotMatch(formatUpdateDate(raw), /\.\d/);

console.log("appUpdateDate tests passed");
