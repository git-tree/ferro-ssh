export type LineEnding = "lf" | "crlf" | "cr" | "mixed" | "none";
export type SaveLineEnding = "lf" | "crlf" | "cr";

export interface DecodedTextFile {
  text: string;
  hadBom: boolean;
  lineEnding: LineEnding;
}

const UTF8_BOM = [0xef, 0xbb, 0xbf];

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function hasUtf8Bom(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 3 &&
    bytes[0] === UTF8_BOM[0] &&
    bytes[1] === UTF8_BOM[1] &&
    bytes[2] === UTF8_BOM[2]
  );
}

export function looksBinary(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, Math.min(bytes.length, 8192));
  if (sample.length === 0) return false;
  let suspicious = 0;
  for (const value of sample) {
    if (value === 0) return true;
    if (value < 7 || (value > 13 && value < 32 && value !== 27)) {
      suspicious += 1;
    }
  }
  return suspicious / sample.length > 0.3;
}

export function detectLineEnding(text: string): LineEnding {
  let lf = 0;
  let crlf = 0;
  let cr = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 13) {
      if (text.charCodeAt(index + 1) === 10) {
        crlf += 1;
        index += 1;
      } else {
        cr += 1;
      }
    } else if (code === 10) {
      lf += 1;
    }
  }
  const kinds = Number(lf > 0) + Number(crlf > 0) + Number(cr > 0);
  if (kinds === 0) return "none";
  if (kinds > 1) return "mixed";
  if (crlf > 0) return "crlf";
  if (cr > 0) return "cr";
  return "lf";
}

export function normalizeToLf(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

export function convertLineEndings(text: string, target: SaveLineEnding): string {
  const lf = normalizeToLf(text);
  if (target === "lf") return lf;
  if (target === "cr") return lf.replace(/\n/g, "\r");
  return lf.replace(/\n/g, "\r\n");
}

export function defaultSaveLineEnding(detected: LineEnding): SaveLineEnding {
  if (detected === "crlf") return "crlf";
  if (detected === "cr") return "cr";
  return "lf";
}

export function lineEndingLabel(value: LineEnding | SaveLineEnding): string {
  if (value === "lf") return "Linux (LF)";
  if (value === "crlf") return "Windows (CRLF)";
  if (value === "cr") return "Classic Mac (CR)";
  if (value === "mixed") return "混合换行";
  return "无换行";
}

export function takeCompleteUtf8(
  bytes: Uint8Array,
  flush: boolean,
): { complete: Uint8Array; rest: Uint8Array } {
  if (flush || bytes.length === 0) {
    return { complete: bytes, rest: new Uint8Array() };
  }
  let end = bytes.length;
  let trail = 0;
  while (trail < 3 && end > 0 && (bytes[end - 1] & 0b1100_0000) === 0b1000_0000) {
    end -= 1;
    trail += 1;
  }
  if (end === 0) {
    return { complete: new Uint8Array(), rest: bytes };
  }
  const lead = bytes[end - 1];
  const needed =
    lead < 0x80 ? 1 : lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1;
  if (needed > 1 && bytes.length - (end - 1) < needed) {
    return { complete: bytes.subarray(0, end - 1), rest: bytes.subarray(end - 1) };
  }
  return { complete: bytes, rest: new Uint8Array() };
}

export function concatBytes(left: Uint8Array, right: Uint8Array): Uint8Array {
  if (left.length === 0) return right;
  if (right.length === 0) return left;
  const next = new Uint8Array(left.length + right.length);
  next.set(left, 0);
  next.set(right, left.length);
  return next;
}

export function decodeTextFile(bytes: Uint8Array): DecodedTextFile {
  if (looksBinary(bytes)) {
    throw new Error("这看起来是二进制文件，无法在编辑器中打开。请下载后用本地程序查看。");
  }
  const hadBom = hasUtf8Bom(bytes);
  const payload = hadBom ? bytes.subarray(3) : bytes;
  let decoded: string;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(payload);
  } catch {
    throw new Error("文件不是 UTF-8 文本，无法直接编辑。请下载后用本地编辑器打开。");
  }
  return {
    text: decoded,
    hadBom,
    lineEnding: detectLineEnding(decoded),
  };
}

export function encodeTextFile(text: string, lineEnding: SaveLineEnding): Uint8Array {
  return new TextEncoder().encode(convertLineEndings(text, lineEnding));
}

export function countLines(text: string): number {
  if (!text) return 1;
  let lines = 1;
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) lines += 1;
  }
  return lines;
}
