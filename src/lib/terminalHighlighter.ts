import type { IDecoration, IMarker, Terminal } from "@xterm/xterm";
import {
  compileHighlightRules,
  findHighlightRanges,
  highlightColorCss,
  type CompiledHighlightRule,
  type TerminalHighlightRule,
} from "./terminalHighlight";
import type { TerminalPalette } from "./terminalThemes";

interface LineHighlightEntry {
  marker: IMarker;
  decorations: IDecoration[];
  signature: string;
}

type BufferLine = NonNullable<ReturnType<Terminal["buffer"]["active"]["getLine"]>>;

const MAX_HIGHLIGHT_LINES = 800;
const SCAN_DELAY_MS = 70;

function mapTextIndexesToCells(line: BufferLine, textLength: number) {
  const columns: number[] = [];
  const widths: number[] = [];
  let textIndex = 0;

  for (let x = 0; x < line.length && textIndex < textLength; x += 1) {
    const cell = line.getCell(x);
    if (!cell) break;
    const cellWidth = cell.getWidth();
    if (cellWidth === 0) continue;
    const chars = cell.getChars() || " ";
    for (let offset = 0; offset < chars.length && textIndex < textLength; offset += 1) {
      columns.push(x);
      widths.push(cellWidth);
      textIndex += 1;
    }
    if (chars.length === 0) {
      columns.push(x);
      widths.push(cellWidth);
      textIndex += 1;
    }
  }

  // Some edge-case cells (combining marks, truncated lines) may produce fewer
  // characters than translateToString(). Keep the mapping usable for the rest.
  const fallbackColumn = Math.max(0, Math.min(line.length - 1, columns[columns.length - 1] ?? 0));
  while (columns.length < textLength) {
    columns.push(fallbackColumn);
    widths.push(1);
  }
  return { columns, widths };
}

/**
 * Regex-based output highlighting implemented with xterm's decorations API.
 * It never rewrites the terminal byte stream, so selections and copied text
 * remain exactly what the remote program printed.
 */
export class TerminalOutputHighlighter {
  private readonly terminal: Terminal;
  private rules: TerminalHighlightRule[];
  private palette: TerminalPalette;
  private compiled: CompiledHighlightRule[] = [];
  private entries = new Map<number, LineHighlightEntry>();
  private writeSubscription: { dispose: () => void } | null = null;
  private resizeSubscription: { dispose: () => void } | null = null;
  private scanTimer: number | null = null;
  private disposed = false;
  private lastBottom: number | null = null;
  private pendingTailScan = true;

  constructor(terminal: Terminal, rules: TerminalHighlightRule[], palette: TerminalPalette) {
    this.terminal = terminal;
    this.rules = rules;
    this.palette = palette;
    this.compiled = compileHighlightRules(rules);
    this.writeSubscription = terminal.onWriteParsed(() => this.scheduleScan());
    this.resizeSubscription = terminal.onResize(() => this.resetAndScan());
    this.scheduleScan(30);
  }

  update(rules: TerminalHighlightRule[], palette: TerminalPalette) {
    if (this.disposed) return;
    this.rules = rules;
    this.palette = palette;
    this.compiled = compileHighlightRules(rules);
    this.clearAll();
    this.resetAndScan();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.scanTimer !== null) {
      window.clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
    this.writeSubscription?.dispose();
    this.resizeSubscription?.dispose();
    this.writeSubscription = null;
    this.resizeSubscription = null;
    this.clearAll();
  }

  private scheduleScan(delay = SCAN_DELAY_MS) {
    if (this.disposed || this.scanTimer !== null) return;
    this.scanTimer = window.setTimeout(() => {
      this.scanTimer = null;
      try {
        this.scanNow();
      } catch {
        // Output highlighting must never interfere with the SSH session.
      }
    }, delay);
  }

  private resetAndScan() {
    if (this.disposed) return;
    this.clearAll();
    this.lastBottom = null;
    this.pendingTailScan = true;
    this.scheduleScan(35);
  }

  private clearAll() {
    for (const entry of this.entries.values()) this.disposeEntry(entry);
    this.entries.clear();
  }

  private disposeEntry(entry: LineHighlightEntry) {
    for (const decoration of entry.decorations) {
      try {
        decoration.dispose();
      } catch {
        // Ignore disposal races with xterm's renderer.
      }
    }
    entry.decorations = [];
    if (!entry.marker.isDisposed) {
      try {
        entry.marker.dispose();
      } catch {
        // Ignore disposal races with xterm's buffer.
      }
    }
  }

  private scanNow() {
    if (this.disposed) return;
    const terminal = this.terminal;
    const buffer = terminal.buffer.active;
    if (buffer.type !== "normal") {
      // Do not overlay decorations on full-screen TUI applications (vim, htop…).
      this.clearAll();
      this.lastBottom = null;
      this.pendingTailScan = true;
      return;
    }

    const bottom = Math.min(buffer.length, buffer.baseY + terminal.rows);
    const keepStart = Math.max(0, bottom - MAX_HIGHLIGHT_LINES);

    for (const [id, entry] of [...this.entries]) {
      const line = entry.marker.line;
      if (entry.marker.isDisposed || line < keepStart || line >= bottom) {
        this.disposeEntry(entry);
        this.entries.delete(id);
      }
    }

    if (this.compiled.length === 0) {
      this.clearAll();
      this.lastBottom = bottom;
      this.pendingTailScan = false;
      return;
    }

    let scanStart = buffer.baseY;
    if (this.pendingTailScan || this.lastBottom === null || this.lastBottom > bottom) {
      scanStart = keepStart;
    } else if (this.lastBottom < bottom) {
      scanStart = Math.min(scanStart, this.lastBottom);
    }
    scanStart = Math.max(keepStart, Math.min(scanStart, bottom - 1));
    this.pendingTailScan = false;

    const byLine = new Map<number, LineHighlightEntry>();
    for (const entry of this.entries.values()) {
      byLine.set(entry.marker.line, entry);
    }

    for (let y = scanStart; y < bottom; y += 1) {
      const line = buffer.getLine(y);
      if (!line) continue;
      const text = line.translateToString(true);
      const ranges = text ? findHighlightRanges(text, this.compiled) : [];
      const existing = byLine.get(y);

      if (ranges.length === 0) {
        if (existing) {
          this.disposeEntry(existing);
          this.entries.delete(existing.marker.id);
          byLine.delete(y);
        }
        continue;
      }

      const signature = ranges.map((range) => `${range.start}:${range.end}:${range.color}`).join("|");
      if (existing && existing.signature === signature) continue;

      let marker = existing?.marker;
      if (existing) {
        for (const decoration of existing.decorations) decoration.dispose();
        existing.decorations = [];
      }
      if (!marker || marker.isDisposed) {
        marker = terminal.registerMarker(y - (buffer.baseY + buffer.cursorY));
        if (!marker) continue;
      }

      const { columns, widths } = mapTextIndexesToCells(line, text.length);
      const decorations: IDecoration[] = [];
      for (const range of ranges) {
        const startColumn = columns[range.start];
        const lastColumn = columns[range.end - 1];
        const lastWidth = widths[range.end - 1];
        if (startColumn === undefined || lastColumn === undefined || lastWidth === undefined) continue;
        const width = lastColumn + lastWidth - startColumn;
        if (width <= 0) continue;
        const decoration = terminal.registerDecoration({
          marker,
          x: startColumn,
          width,
          foregroundColor: highlightColorCss(range.color, this.palette),
          layer: "bottom",
        });
        if (decoration) decorations.push(decoration);
      }

      if (decorations.length === 0) {
        if (existing) {
          this.disposeEntry(existing);
          this.entries.delete(existing.marker.id);
          byLine.delete(y);
        } else if (!marker.isDisposed) {
          marker.dispose();
        }
        continue;
      }

      const entry: LineHighlightEntry = { marker, decorations, signature };
      this.entries.set(marker.id, entry);
      byLine.set(y, entry);
    }

    this.lastBottom = bottom;
  }
}
