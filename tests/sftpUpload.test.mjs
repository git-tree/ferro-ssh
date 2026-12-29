import assert from "node:assert/strict";
import {
  formatUploadBytes,
  uploadProgressLabel,
  uploadProgressPercent,
} from "../src/lib/sftpUpload.ts";

assert.equal(formatUploadBytes(512), "512 B");
assert.equal(formatUploadBytes(2048), "2.0 KB");
assert.equal(formatUploadBytes(2 * 1024 * 1024), "2.00 MB");
assert.equal(formatUploadBytes(2 * 1024 * 1024 * 1024), "2.00 GB");
assert.equal(formatUploadBytes(3 * 1024 * 1024 * 1024), "3.00 GB");

assert.equal(uploadProgressPercent(null), null);
assert.equal(
  uploadProgressPercent({
    connectionId: "c1",
    fileName: "big.bin",
    fileIndex: 1,
    fileCount: 1,
    transferred: 50,
    total: 200,
    overallTransferred: 50,
    overallTotal: 200,
  }),
  25,
);

assert.match(
  uploadProgressLabel({
    connectionId: "c1",
    fileName: "big.bin",
    fileIndex: 2,
    fileCount: 3,
    transferred: 1024,
    total: 4096,
    overallTransferred: 2048,
    overallTotal: 8192,
  }),
  /big\.bin（2\/3）/,
);
