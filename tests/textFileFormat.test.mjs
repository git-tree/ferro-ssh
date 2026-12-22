import assert from "node:assert/strict";
import {
  convertLineEndings,
  decodeTextFile,
  defaultSaveLineEnding,
  detectLineEnding,
  encodeTextFile,
  hasUtf8Bom,
  looksBinary,
  normalizeToLf,
} from "../src/lib/textFileFormat.ts";

assert.equal(detectLineEnding("a\nb\n"), "lf");
assert.equal(detectLineEnding("a\r\nb\r\n"), "crlf");
assert.equal(detectLineEnding("a\rb\r"), "cr");
assert.equal(detectLineEnding("a\r\nb\nc"), "mixed");
assert.equal(detectLineEnding("no-break"), "none");
assert.equal(normalizeToLf("a\r\nb\rc\n"), "a\nb\nc\n");
assert.equal(convertLineEndings("a\nb\n", "crlf"), "a\r\nb\r\n");
assert.equal(convertLineEndings("a\r\nb\r\n", "lf"), "a\nb\n");
assert.equal(defaultSaveLineEnding("crlf"), "crlf");
assert.equal(defaultSaveLineEnding("mixed"), "lf");
assert.equal(defaultSaveLineEnding("none"), "lf");

const bomBytes = Uint8Array.from([0xef, 0xbb, 0xbf, 0x23, 0x21, 0x2f, 0x62, 0x69, 0x6e, 0x2f, 0x73, 0x68, 0x0a]);
assert.equal(hasUtf8Bom(bomBytes), true);
const decoded = decodeTextFile(bomBytes);
assert.equal(decoded.hadBom, true);
assert.equal(decoded.text, "#!/bin/sh\n");
assert.equal(decoded.lineEnding, "lf");

const windowsScript = new TextEncoder().encode("#!/bin/bash\r\necho hi\r\n");
const windowsDecoded = decodeTextFile(windowsScript);
assert.equal(windowsDecoded.lineEnding, "crlf");
assert.equal(normalizeToLf(windowsDecoded.text), "#!/bin/bash\necho hi\n");
assert.deepEqual(
  Array.from(encodeTextFile("#!/bin/bash\necho hi\n", "lf")),
  Array.from(new TextEncoder().encode("#!/bin/bash\necho hi\n")),
);

assert.equal(looksBinary(Uint8Array.from([0x00, 0x01, 0x02])), true);
assert.equal(looksBinary(new TextEncoder().encode("plain text\n")), false);

console.log("textFileFormat tests passed");
