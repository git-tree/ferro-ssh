import {
  ANSI_COLOR_FIELDS,
  BRIGHT_COLOR_FIELDS,
  type TerminalColorKey,
  type TerminalPalette,
} from "./terminalThemes";

export interface TerminalHighlightRule {
  id: string;
  name: string;
  pattern: string;
  /** A palette token such as "brightCyan", or a custom #RRGGBB color. */
  color: string;
  enabled: boolean;
  /** Smaller number means higher priority when rules overlap. */
  priority: number;
  caseInsensitive: boolean;
}

export interface CompiledHighlightRule {
  rule: TerminalHighlightRule;
  regex: RegExp;
}

export interface HighlightRange {
  start: number;
  end: number;
  /** Raw rule color: a palette token or #RRGGBB. Resolve with highlightColorCss(). */
  color: string;
}

export const TERMINAL_HIGHLIGHT_STORAGE_KEY = "ferro.terminalHighlightRules";
export const TERMINAL_HIGHLIGHT_RULES_VERSION_KEY = "ferro.terminalHighlightRulesVersion";
const HIGHLIGHT_RULES_VERSION = 2;

export const HIGHLIGHT_COLOR_TOKENS: { key: TerminalColorKey; label: string }[] = [
  ...ANSI_COLOR_FIELDS,
  ...BRIGHT_COLOR_FIELDS,
];

const IPV4 = String.raw`(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\/\d{1,2})?(?![\d.])`;
const IPV6 = String.raw`(?<![0-9A-Fa-f:])(?:(?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}|(?:[0-9A-Fa-f]{1,4}:){1,7}:|(?:[0-9A-Fa-f]{1,4}:){1,6}:[0-9A-Fa-f]{1,4}|(?:[0-9A-Fa-f]{1,4}:){1,5}(?::[0-9A-Fa-f]{1,4}){1,2}|(?:[0-9A-Fa-f]{1,4}:){1,4}(?::[0-9A-Fa-f]{1,4}){1,3}|(?:[0-9A-Fa-f]{1,4}:){1,3}(?::[0-9A-Fa-f]{1,4}){1,4}|(?:[0-9A-Fa-f]{1,4}:){1,2}(?::[0-9A-Fa-f]{1,4}){1,5}|[0-9A-Fa-f]{1,4}:(?::[0-9A-Fa-f]{1,4}){1,6}|:(?::[0-9A-Fa-f]{1,4}){1,7}|::)(?:\/\d{1,3})?(?![0-9A-Fa-f:])`;

const DEFAULT_RULES: TerminalHighlightRule[] = [
  {
    id: "builtin-permissions",
    name: "Linux 文件权限",
    pattern: String.raw`(?<![\w-])[dlcbps-][rwxstST-]{9}[.+@]?(?![\w-])`,
    color: "brightYellow",
    enabled: true,
    priority: 1,
    caseInsensitive: false,
  },
  {
    id: "builtin-urls",
    name: "网址链接",
    pattern: String.raw`\b(?:https?|ftp):\/\/[^\s<>"']+`,
    color: "brightBlue",
    enabled: true,
    priority: 2,
    caseInsensitive: true,
  },
  {
    id: "builtin-paths",
    name: "Linux 文件路径",
    pattern: String.raw`(?<![\w:/])(?:~\/|\.{1,2}\/|\/)?(?:[\w.@%+\-]+\/)+[\w.@%+\-]*[A-Za-z][\w.@%+\-]*\/?`,
    color: "brightMagenta",
    enabled: true,
    priority: 3,
    caseInsensitive: false,
  },
  {
    id: "builtin-shell-keywords",
    name: "Shell 关键字",
    pattern: String.raw`\b(?:if|then|else|elif|fi|for|while|until|do|done|case|esac|function|return|select|time|break|continue)\b`,
    color: "magenta",
    enabled: true,
    priority: 4,
    caseInsensitive: false,
  },
  {
    id: "builtin-errors",
    name: "错误 / 失败状态",
    pattern: String.raw`\b(?:error|errors|fail(?:ed|ure)?|fatal|panic|exception|denied|refused|timeout|timed out|unreachable|invalid|cannot|can't|not found|no such file)\b`,
    color: "brightRed",
    enabled: true,
    priority: 5,
    caseInsensitive: true,
  },
  {
    id: "builtin-warnings",
    name: "警告 / 降级状态",
    pattern: String.raw`\b(?:warn(?:ing)?|deprecated|caution|retry(?:ing)?|down|no-carrier|degraded)\b`,
    color: "brightYellow",
    enabled: true,
    priority: 6,
    caseInsensitive: true,
  },
  {
    id: "builtin-success",
    name: "成功 / 活跃状态",
    pattern: String.raw`\b(?:ok|okay|success(?:ful)?|succeed(?:ed)?|passed|pass|done|complete(?:d)?|active|running|enabled|up|online|healthy)\b`,
    color: "brightGreen",
    enabled: true,
    priority: 7,
    caseInsensitive: true,
  },
  {
    id: "builtin-ip",
    name: "IPv4 / IPv6 地址",
    pattern: `${IPV4}|${IPV6}`,
    color: "cyan",
    enabled: true,
    priority: 15,
    caseInsensitive: false,
  },
  {
    id: "builtin-mac",
    name: "MAC 地址",
    pattern: String.raw`\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b`,
    color: "brightMagenta",
    enabled: true,
    priority: 16,
    caseInsensitive: false,
  },
  {
    id: "builtin-strings",
    name: "字符串与引号",
    pattern: String.raw`"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'`,
    color: "brightYellow",
    enabled: true,
    priority: 20,
    caseInsensitive: false,
  },
  {
    id: "builtin-env",
    name: "环境变量与参数",
    pattern: String.raw`\$\{?[A-Za-z_][A-Za-z0-9_]*\}?`,
    color: "cyan",
    enabled: true,
    priority: 25,
    caseInsensitive: false,
  },
  {
    id: "builtin-datetime",
    name: "时间与日期",
    pattern: String.raw`\b\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?)?\b|\b\d{2}:\d{2}:\d{2}\b`,
    color: "brightCyan",
    enabled: true,
    priority: 30,
    caseInsensitive: false,
  },
  {
    id: "builtin-numbers",
    name: "数字与计数",
    pattern: String.raw`(?<![\w.])[-+]?\d+(?:\.\d+)?(?![\w.])`,
    color: "brightBlue",
    enabled: true,
    priority: 40,
    caseInsensitive: false,
  },
];

export function createDefaultHighlightRules(): TerminalHighlightRule[] {
  return DEFAULT_RULES.map((rule) => ({ ...rule }));
}

function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

function isColorToken(value: string): value is TerminalColorKey {
  return HIGHLIGHT_COLOR_TOKENS.some((token) => token.key === value);
}

export function normalizeHighlightColor(value: string): string {
  return isColorToken(value) || isHexColor(value) ? value : "brightCyan";
}

export function highlightColorCss(color: string, palette: TerminalPalette): string {
  if (isHexColor(color)) return color.toLowerCase();
  if (isColorToken(color)) return palette.colors[color];
  return palette.colors.brightCyan;
}

function normalizeStoredRule(value: unknown, index: number): TerminalHighlightRule | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<TerminalHighlightRule>;
  if (typeof raw.pattern !== "string" || raw.pattern.length === 0) return null;
  const priorityNumber = Number(raw.priority);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : `custom-${index}-${Date.now()}`,
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 40) : `规则 ${index + 1}`,
    // The built-in IPv6 expression is long; keep enough room for it and
    // reasonable custom expressions so persisted rules never get truncated.
    pattern: raw.pattern.slice(0, 4000),
    color: normalizeHighlightColor(typeof raw.color === "string" ? raw.color : "brightCyan"),
    enabled: raw.enabled !== false,
    priority: Number.isFinite(priorityNumber) ? Math.max(1, Math.min(999, Math.round(priorityNumber))) : 50,
    caseInsensitive: Boolean(raw.caseInsensitive),
  };
}

export function readHighlightRules(): TerminalHighlightRule[] {
  try {
    const raw = localStorage.getItem(TERMINAL_HIGHLIGHT_STORAGE_KEY);
    if (raw === null) return createDefaultHighlightRules();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return createDefaultHighlightRules();
    let rules = parsed
      .map((value, index) => normalizeStoredRule(value, index))
      .filter((rule): rule is TerminalHighlightRule => rule !== null);
    // Version 2 enables every built-in default rule once. Saved user toggles
    // after this migration are respected on subsequent launches.
    try {
      if (localStorage.getItem(TERMINAL_HIGHLIGHT_RULES_VERSION_KEY) !== String(HIGHLIGHT_RULES_VERSION)) {
        const builtinIds = new Set(DEFAULT_RULES.map((rule) => rule.id));
        rules = rules.map((rule) =>
          builtinIds.has(rule.id) ? { ...rule, enabled: true } : rule,
        );
        localStorage.setItem(TERMINAL_HIGHLIGHT_RULES_VERSION_KEY, String(HIGHLIGHT_RULES_VERSION));
      }
    } catch {
      // localStorage failures should not prevent the rules from loading.
    }
    return rules;
  } catch {
    return createDefaultHighlightRules();
  }
}

export function writeHighlightRules(rules: TerminalHighlightRule[]): void {
  try {
    localStorage.setItem(TERMINAL_HIGHLIGHT_STORAGE_KEY, JSON.stringify(rules));
    localStorage.setItem(TERMINAL_HIGHLIGHT_RULES_VERSION_KEY, String(HIGHLIGHT_RULES_VERSION));
  } catch {
    // Highlight preferences are a convenience only.
  }
}

export function highlightRuleError(rule: Pick<TerminalHighlightRule, "pattern" | "caseInsensitive">): string | null {
  if (!rule.pattern.trim()) return "请输入正则表达式";
  try {
    new RegExp(rule.pattern, rule.caseInsensitive ? "i" : "");
    return null;
  } catch (error) {
    return error instanceof Error ? `正则表达式无效：${error.message}` : "正则表达式无效";
  }
}

export function compileHighlightRules(rules: TerminalHighlightRule[]): CompiledHighlightRule[] {
  const compiled: CompiledHighlightRule[] = [];
  const ordered = [...rules]
    .filter((rule) => rule.enabled)
    .sort((left, right) => left.priority - right.priority || left.id.localeCompare(right.id));
  for (const rule of ordered) {
    if (highlightRuleError(rule)) continue;
    try {
      compiled.push({ rule, regex: new RegExp(rule.pattern, rule.caseInsensitive ? "gi" : "g") });
    } catch {
      // An invalid custom expression should never stop the other rules.
    }
  }
  return compiled;
}

export function findHighlightRanges(
  text: string,
  compiledRules: CompiledHighlightRule[],
): HighlightRange[] {
  if (!text || compiledRules.length === 0) return [];
  const claimed = new Uint8Array(text.length);
  const ranges: HighlightRange[] = [];
  for (const { rule, regex } of compiledRules) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const matchedText = match[0];
      if (matchedText.length === 0) {
        regex.lastIndex += 1;
        if (regex.lastIndex > text.length) break;
        continue;
      }
      const start = match.index;
      const end = start + matchedText.length;
      let overlaps = false;
      for (let index = start; index < end; index += 1) {
        if (claimed[index]) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        claimed.fill(1, start, end);
        ranges.push({ start, end, color: rule.color });
      }
    }
  }
  return ranges.sort((left, right) => left.start - right.start);
}
