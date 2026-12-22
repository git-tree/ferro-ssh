import type { Terminal } from "@xterm/xterm";

export interface TerminalSearchMatch {
  row: number;
  col: number;
  length: number;
}

export function collectTerminalMatches(lines: string[], query: string): TerminalSearchMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const matches: TerminalSearchMatch[] = [];
  for (let row = 0; row < lines.length; row += 1) {
    const haystack = lines[row].toLowerCase();
    let from = 0;
    while (from <= haystack.length) {
      const col = haystack.indexOf(needle, from);
      if (col < 0) break;
      matches.push({ row, col, length: query.trim().length });
      from = col + Math.max(1, needle.length);
    }
  }
  return matches;
}

export function nextMatchIndex(
  matches: TerminalSearchMatch[],
  current: { row: number; col: number } | null,
  reverse: boolean,
): number {
  if (matches.length === 0) return -1;
  if (!current) return reverse ? matches.length - 1 : 0;
  const exact = matches.findIndex((match) => match.row === current.row && match.col === current.col);
  if (exact >= 0) {
    return reverse
      ? (exact - 1 + matches.length) % matches.length
      : (exact + 1) % matches.length;
  }
  if (reverse) {
    for (let index = matches.length - 1; index >= 0; index -= 1) {
      const match = matches[index];
      if (match.row < current.row || (match.row === current.row && match.col < current.col)) {
        return index;
      }
    }
    return matches.length - 1;
  }
  const next = matches.findIndex(
    (match) => match.row > current.row || (match.row === current.row && match.col > current.col),
  );
  return next >= 0 ? next : 0;
}

function readBufferLines(terminal: Terminal): string[] {
  const buffer = terminal.buffer.active;
  const lines: string[] = [];
  for (let row = 0; row < buffer.length; row += 1) {
    lines.push(buffer.getLine(row)?.translateToString(true) ?? "");
  }
  return lines;
}

export function findInTerminal(terminal: Terminal, query: string, reverse = false): boolean {
  const matches = collectTerminalMatches(readBufferLines(terminal), query);
  if (matches.length === 0) {
    terminal.clearSelection();
    return false;
  }
  const position = terminal.getSelectionPosition();
  const current = position ? { row: position.start.y, col: position.start.x } : null;
  const index = nextMatchIndex(matches, current, reverse);
  const match = matches[index];
  terminal.scrollToLine(Math.max(0, match.row - 2));
  terminal.select(match.col, match.row, match.length);
  return true;
}
