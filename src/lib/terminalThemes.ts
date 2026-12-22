export interface TerminalColorSet {
  background: string;
  foreground: string;
  cursor: string;
  selection: string;
  black: string;
  red: string;
  green: string;
  yellow: string;
  blue: string;
  magenta: string;
  cyan: string;
  white: string;
  brightBlack: string;
  brightRed: string;
  brightGreen: string;
  brightYellow: string;
  brightBlue: string;
  brightMagenta: string;
  brightCyan: string;
  brightWhite: string;
}

export type TerminalColorKey = keyof TerminalColorSet;

export interface TerminalPalette {
  id: string;
  name: string;
  colors: TerminalColorSet;
}

export type TerminalPalettePreference =
  | { mode: "auto" }
  | { mode: "preset"; presetId: string }
  | { mode: "custom"; colors: TerminalColorSet };

export const TERMINAL_PALETTE_STORAGE_KEY = "ferro.terminalPalettePreference";

export const BASE_COLOR_FIELDS: { key: TerminalColorKey; label: string }[] = [
  { key: "background", label: "背景色" },
  { key: "foreground", label: "前景色" },
  { key: "cursor", label: "光标" },
  { key: "selection", label: "选区" },
];

export const ANSI_COLOR_FIELDS: { key: TerminalColorKey; label: string }[] = [
  { key: "black", label: "黑" },
  { key: "red", label: "红" },
  { key: "green", label: "绿" },
  { key: "yellow", label: "黄" },
  { key: "blue", label: "蓝" },
  { key: "magenta", label: "品红" },
  { key: "cyan", label: "青" },
  { key: "white", label: "白" },
];

export const BRIGHT_COLOR_FIELDS: { key: TerminalColorKey; label: string }[] = [
  { key: "brightBlack", label: "亮黑" },
  { key: "brightRed", label: "亮红" },
  { key: "brightGreen", label: "亮绿" },
  { key: "brightYellow", label: "亮黄" },
  { key: "brightBlue", label: "亮蓝" },
  { key: "brightMagenta", label: "亮品红" },
  { key: "brightCyan", label: "亮青" },
  { key: "brightWhite", label: "亮白" },
];

const ALL_COLOR_FIELDS = [...BASE_COLOR_FIELDS, ...ANSI_COLOR_FIELDS, ...BRIGHT_COLOR_FIELDS];

const FERRO_DARK_COLORS: TerminalColorSet = {
  background: "#0a0e15",
  foreground: "#d5e0eb",
  cursor: "#5eead4",
  selection: "#5eead4",
  black: "#1b2430",
  red: "#ff6b81",
  green: "#5eead4",
  yellow: "#f6c177",
  blue: "#82aaff",
  magenta: "#c792ea",
  cyan: "#7fdbca",
  white: "#c8d3e0",
  brightBlack: "#56667a",
  brightRed: "#ff8a9b",
  brightGreen: "#7ff5df",
  brightYellow: "#ffd591",
  brightBlue: "#9ab8ff",
  brightMagenta: "#dbb0ff",
  brightCyan: "#9ceee4",
  brightWhite: "#f5fbff",
};

const FERRO_LIGHT_COLORS: TerminalColorSet = {
  background: "#f8fafc",
  foreground: "#1f2a37",
  cursor: "#0f766e",
  selection: "#0d9488",
  black: "#1f2937",
  red: "#c0262d",
  green: "#15803d",
  yellow: "#a16207",
  blue: "#1d4ed8",
  magenta: "#7e22ce",
  cyan: "#0e7490",
  white: "#64748b",
  brightBlack: "#6b7280",
  brightRed: "#dc2626",
  brightGreen: "#16a34a",
  brightYellow: "#ca8a04",
  brightBlue: "#2563eb",
  brightMagenta: "#9333ea",
  brightCyan: "#0891b2",
  brightWhite: "#334155",
};

export const TERMINAL_PALETTE_PRESETS: TerminalPalette[] = [
  { id: "ferro-dark", name: "Ferro 极光", colors: FERRO_DARK_COLORS },
  { id: "ferro-light", name: "Ferro 晨光", colors: FERRO_LIGHT_COLORS },
  {
    id: "tokyo-night",
    name: "Tokyo Night",
    colors: {
      background: "#1a1b26",
      foreground: "#c0caf5",
      cursor: "#7aa2f7",
      selection: "#7aa2f7",
      black: "#15161e",
      red: "#f7768e",
      green: "#9ece6a",
      yellow: "#e0af68",
      blue: "#7aa2f7",
      magenta: "#bb9af7",
      cyan: "#7dcfff",
      white: "#a9b1d6",
      brightBlack: "#414868",
      brightRed: "#ff899d",
      brightGreen: "#b9f27c",
      brightYellow: "#ffc777",
      brightBlue: "#8da8ff",
      brightMagenta: "#c7a9ff",
      brightCyan: "#0db9d7",
      brightWhite: "#ffffff",
    },
  },
  {
    id: "dracula",
    name: "Dracula",
    colors: {
      background: "#282a36",
      foreground: "#f8f8f2",
      cursor: "#ff79c6",
      selection: "#bd93f9",
      black: "#21222c",
      red: "#ff5555",
      green: "#50fa7b",
      yellow: "#f1fa8c",
      blue: "#bd93f9",
      magenta: "#ff79c6",
      cyan: "#8be9fd",
      white: "#f8f8f2",
      brightBlack: "#6272a4",
      brightRed: "#ff6e6e",
      brightGreen: "#69ff94",
      brightYellow: "#ffffa5",
      brightBlue: "#d6acff",
      brightMagenta: "#ff92df",
      brightCyan: "#a4ffff",
      brightWhite: "#ffffff",
    },
  },
  {
    id: "nord",
    name: "Nord",
    colors: {
      background: "#2e3440",
      foreground: "#d8dee9",
      cursor: "#88c0d0",
      selection: "#88c0d0",
      black: "#3b4252",
      red: "#bf616a",
      green: "#a3be8c",
      yellow: "#ebcb8b",
      blue: "#81a1c1",
      magenta: "#b48ead",
      cyan: "#88c0d0",
      white: "#e5e9f0",
      brightBlack: "#4c566a",
      brightRed: "#cf878f",
      brightGreen: "#b1cc9a",
      brightYellow: "#f0d59d",
      brightBlue: "#8fadd0",
      brightMagenta: "#c59cbe",
      brightCyan: "#8fbcbb",
      brightWhite: "#eceff4",
    },
  },
  {
    id: "gruvbox",
    name: "Gruvbox",
    colors: {
      background: "#282828",
      foreground: "#ebdbb2",
      cursor: "#fe8019",
      selection: "#d79921",
      black: "#282828",
      red: "#fb4934",
      green: "#b8bb26",
      yellow: "#fabd2f",
      blue: "#83a598",
      magenta: "#d3869b",
      cyan: "#8ec07c",
      white: "#ebdbb2",
      brightBlack: "#928374",
      brightRed: "#ff6a55",
      brightGreen: "#d4d743",
      brightYellow: "#ffd148",
      brightBlue: "#a4c9b9",
      brightMagenta: "#e8a1b8",
      brightCyan: "#a8dca0",
      brightWhite: "#fbf1c7",
    },
  },
  {
    id: "one-dark",
    name: "One Dark",
    colors: {
      background: "#282c34",
      foreground: "#abb2bf",
      cursor: "#61afef",
      selection: "#3e4451",
      black: "#282c34",
      red: "#e06c75",
      green: "#98c379",
      yellow: "#e5c07b",
      blue: "#61afef",
      magenta: "#c678dd",
      cyan: "#56b6c2",
      white: "#abb2bf",
      brightBlack: "#5c6370",
      brightRed: "#ff7b86",
      brightGreen: "#a8d68a",
      brightYellow: "#f0cf8d",
      brightBlue: "#73bcff",
      brightMagenta: "#d39bef",
      brightCyan: "#66c7d2",
      brightWhite: "#ffffff",
    },
  },
  {
    id: "solarized-dark",
    name: "Solarized Dark",
    colors: {
      background: "#002b36",
      foreground: "#93a1a1",
      cursor: "#93a1a1",
      selection: "#586e75",
      black: "#073642",
      red: "#dc322f",
      green: "#859900",
      yellow: "#b58900",
      blue: "#268bd2",
      magenta: "#d33682",
      cyan: "#2aa198",
      white: "#eee8d5",
      brightBlack: "#586e75",
      brightRed: "#cb4b16",
      brightGreen: "#859900",
      brightYellow: "#b58900",
      brightBlue: "#268bd2",
      brightMagenta: "#6c71c4",
      brightCyan: "#2aa198",
      brightWhite: "#fdf6e3",
    },
  },
  {
    id: "solarized-light",
    name: "Solarized Light",
    colors: {
      background: "#fdf6e3",
      foreground: "#657b83",
      cursor: "#586e75",
      selection: "#93a1a1",
      black: "#073642",
      red: "#dc322f",
      green: "#859900",
      yellow: "#b58900",
      blue: "#268bd2",
      magenta: "#d33682",
      cyan: "#2aa198",
      white: "#eee8d5",
      brightBlack: "#586e75",
      brightRed: "#cb4b16",
      brightGreen: "#859900",
      brightYellow: "#b58900",
      brightBlue: "#268bd2",
      brightMagenta: "#6c71c4",
      brightCyan: "#2aa198",
      brightWhite: "#fdf6e3",
    },
  },
  {
    id: "github-light",
    name: "GitHub Light",
    colors: {
      background: "#ffffff",
      foreground: "#24292f",
      cursor: "#0969da",
      selection: "#b6e3ff",
      black: "#24292f",
      red: "#cf222e",
      green: "#116329",
      yellow: "#9a6700",
      blue: "#0969da",
      magenta: "#8250df",
      cyan: "#1b7c83",
      white: "#6e7781",
      brightBlack: "#57606a",
      brightRed: "#a40e26",
      brightGreen: "#1a7f37",
      brightYellow: "#633c01",
      brightBlue: "#218bff",
      brightMagenta: "#a475f9",
      brightCyan: "#3192aa",
      brightWhite: "#8c959f",
    },
  },
  {
    id: "synthwave",
    name: "Synthwave '84",
    colors: {
      background: "#1a103c",
      foreground: "#f0e6ff",
      cursor: "#ff7edb",
      selection: "#ff7edb",
      black: "#241b4a",
      red: "#ff5f7e",
      green: "#72f1b8",
      yellow: "#fede5d",
      blue: "#6d77ff",
      magenta: "#ff7edb",
      cyan: "#36f9f6",
      white: "#d6d2e8",
      brightBlack: "#6e5d9b",
      brightRed: "#ff8a9a",
      brightGreen: "#9dffcd",
      brightYellow: "#fff59d",
      brightBlue: "#9aa0ff",
      brightMagenta: "#ff9be5",
      brightCyan: "#7dfffa",
      brightWhite: "#ffffff",
    },
  },
  // 国风色 · Chinese traditional colors. Dark ink backgrounds keep the terminal
  // readable while each palette carries the warmth of a Chinese pigment.
  {
    id: "guofeng-ouhe",
    name: "国风 · 藕荷",
    colors: {
      background: "#17131f",
      foreground: "#eadfe8",
      cursor: "#d6a9db",
      selection: "#8f6aa3",
      black: "#2a2234",
      red: "#e67889",
      green: "#8ecbb8",
      yellow: "#e5bc7a",
      blue: "#8fa8d8",
      magenta: "#d2a5db",
      cyan: "#8fcac8",
      white: "#d8cbd9",
      brightBlack: "#7a6a85",
      brightRed: "#ff98a8",
      brightGreen: "#aee9d3",
      brightYellow: "#f7d69a",
      brightBlue: "#aec4f1",
      brightMagenta: "#ebc7f3",
      brightCyan: "#b0e8e4",
      brightWhite: "#fff8ff",
    },
  },
  {
    id: "guofeng-qingdai",
    name: "国风 · 青黛",
    colors: {
      background: "#101722",
      foreground: "#d8e2eb",
      cursor: "#8ba7ca",
      selection: "#35516f",
      black: "#1b2531",
      red: "#e37683",
      green: "#8dc9b2",
      yellow: "#d8b77c",
      blue: "#7fa4d6",
      magenta: "#b6a5d7",
      cyan: "#88bfd2",
      white: "#c6d4e0",
      brightBlack: "#617891",
      brightRed: "#ff98a2",
      brightGreen: "#aee5d1",
      brightYellow: "#f2d49d",
      brightBlue: "#a7c5f2",
      brightMagenta: "#d5c5ef",
      brightCyan: "#abdfec",
      brightWhite: "#f6fbff",
    },
  },
  {
    id: "guofeng-zhuqing",
    name: "国风 · 竹青",
    colors: {
      background: "#0f1916",
      foreground: "#d9e8dd",
      cursor: "#8ac9aa",
      selection: "#2f5a49",
      black: "#182622",
      red: "#e27e76",
      green: "#7bc5a0",
      yellow: "#d5bf7c",
      blue: "#8cb4c8",
      magenta: "#bfa8cd",
      cyan: "#80cdc0",
      white: "#c7dace",
      brightBlack: "#5e8173",
      brightRed: "#ff9f97",
      brightGreen: "#9de7bf",
      brightYellow: "#f1dba2",
      brightBlue: "#a9d3e5",
      brightMagenta: "#ddc6e8",
      brightCyan: "#a6ede1",
      brightWhite: "#f4fff8",
    },
  },
  {
    id: "guofeng-tenghuang",
    name: "国风 · 藤黄",
    colors: {
      background: "#1b1710",
      foreground: "#f0e4c8",
      cursor: "#e6b85c",
      selection: "#6b5526",
      black: "#2b2417",
      red: "#e47a63",
      green: "#a9c48a",
      yellow: "#e6b85c",
      blue: "#9eb2cc",
      magenta: "#cba0a4",
      cyan: "#9bd1c5",
      white: "#ddd0b7",
      brightBlack: "#847150",
      brightRed: "#ff9d83",
      brightGreen: "#c7e1a7",
      brightYellow: "#ffdf92",
      brightBlue: "#bdd1ed",
      brightMagenta: "#e8c2c7",
      brightCyan: "#bceddf",
      brightWhite: "#fff8e4",
    },
  },
  {
    id: "guofeng-tanse",
    name: "国风 · 檀色",
    colors: {
      background: "#1a1310",
      foreground: "#eadad0",
      cursor: "#d3a182",
      selection: "#6a4739",
      black: "#2b201b",
      red: "#e27e6f",
      green: "#a9c395",
      yellow: "#d7b37d",
      blue: "#9aafc1",
      magenta: "#cba4b3",
      cyan: "#96c7bf",
      white: "#d7c4b9",
      brightBlack: "#82695b",
      brightRed: "#ff9e90",
      brightGreen: "#c7dfb0",
      brightYellow: "#f1ce9a",
      brightBlue: "#bbcfe3",
      brightMagenta: "#e5bfcc",
      brightCyan: "#b4e3db",
      brightWhite: "#fff6ef",
    },
  },
  {
    id: "guofeng-zhusha",
    name: "国风 · 朱砂",
    colors: {
      background: "#1b1114",
      foreground: "#f0dedc",
      cursor: "#e25a43",
      selection: "#713530",
      black: "#2b1c20",
      red: "#e25a43",
      green: "#9fc590",
      yellow: "#ddb06d",
      blue: "#9aaec6",
      magenta: "#c99aa6",
      cyan: "#8fc7bd",
      white: "#d9c7c4",
      brightBlack: "#845f60",
      brightRed: "#ff836d",
      brightGreen: "#bde2b1",
      brightYellow: "#f6cf94",
      brightBlue: "#bccbe2",
      brightMagenta: "#e7bac4",
      brightCyan: "#ade4d9",
      brightWhite: "#fff4ef",
    },
  },
];

export function cloneTerminalColors(colors: TerminalColorSet): TerminalColorSet {
  return { ...colors };
}

export function findTerminalPreset(id: string): TerminalPalette | undefined {
  return TERMINAL_PALETTE_PRESETS.find((preset) => preset.id === id);
}

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

function isTerminalColorSet(value: unknown): value is TerminalColorSet {
  if (!value || typeof value !== "object") return false;
  const colors = value as Record<string, unknown>;
  return ALL_COLOR_FIELDS.every(({ key }) => isHexColor(colors[key]));
}

export function readTerminalPalettePreference(): TerminalPalettePreference {
  try {
    const raw = localStorage.getItem(TERMINAL_PALETTE_STORAGE_KEY);
    if (!raw) return { mode: "auto" };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { mode: "auto" };
    const value = parsed as { mode?: unknown; presetId?: unknown; colors?: unknown };
    if (value.mode === "preset" && typeof value.presetId === "string") {
      const preset = findTerminalPreset(value.presetId);
      if (preset) return { mode: "preset", presetId: preset.id };
    }
    if (value.mode === "custom" && isTerminalColorSet(value.colors)) {
      return { mode: "custom", colors: cloneTerminalColors(value.colors) };
    }
  } catch {
    // Invalid or unavailable storage falls back to following the app theme.
  }
  return { mode: "auto" };
}

export function writeTerminalPalettePreference(preference: TerminalPalettePreference): void {
  try {
    localStorage.setItem(TERMINAL_PALETTE_STORAGE_KEY, JSON.stringify(preference));
  } catch {
    // Palette persistence is a convenience only.
  }
}

export function resolveTerminalPalette(
  preference: TerminalPalettePreference,
  appTheme: "dark" | "light",
): TerminalPalette {
  if (preference.mode === "preset") {
    const preset = findTerminalPreset(preference.presetId);
    if (preset) return preset;
  }
  if (preference.mode === "custom") {
    return { id: "custom", name: "自定义配色", colors: preference.colors };
  }
  return (
    findTerminalPreset(appTheme === "light" ? "ferro-light" : "ferro-dark") ?? TERMINAL_PALETTE_PRESETS[0]
  );
}

function colorWithAlpha(hex: string, alpha: number): string {
  const value = hex.replace("#", "");
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export function terminalXtermTheme(palette: TerminalPalette, backgroundAlpha = 1) {
  const colors = palette.colors;
  const background =
    backgroundAlpha < 1 ? colorWithAlpha(colors.background, backgroundAlpha) : colors.background;
  return {
    background,
    foreground: colors.foreground,
    cursor: colors.cursor,
    cursorAccent: colors.background,
    selectionBackground: colorWithAlpha(colors.selection, 0.32),
    selectionInactiveBackground: colorWithAlpha(colors.selection, 0.15),
    black: colors.black,
    red: colors.red,
    green: colors.green,
    yellow: colors.yellow,
    blue: colors.blue,
    magenta: colors.magenta,
    cyan: colors.cyan,
    white: colors.white,
    brightBlack: colors.brightBlack,
    brightRed: colors.brightRed,
    brightGreen: colors.brightGreen,
    brightYellow: colors.brightYellow,
    brightBlue: colors.brightBlue,
    brightMagenta: colors.brightMagenta,
    brightCyan: colors.brightCyan,
    brightWhite: colors.brightWhite,
  };
}
