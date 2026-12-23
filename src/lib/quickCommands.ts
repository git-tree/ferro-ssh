export interface QuickCommand {
  id: string;
  name: string;
  command: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface QuickCommandInput {
  id?: string | null;
  name: string;
  command: string;
  description?: string;
}

export const QUICK_COMMANDS_STORAGE_KEY = "ferro.quickCommands.v1";
export const QUICK_COMMAND_NAME_MAX = 40;
export const QUICK_COMMAND_COMMAND_MAX = 2000;
export const QUICK_COMMAND_DESCRIPTION_MAX = 120;

export const DEFAULT_QUICK_COMMANDS: Array<Pick<QuickCommand, "name" | "command" | "description">> = [
  { name: "查看时间", command: "date", description: "显示服务器当前日期和时间" },
  { name: "当前目录", command: "pwd", description: "显示当前工作目录" },
  { name: "磁盘空间", command: "df -h", description: "查看磁盘占用" },
  { name: "内存占用", command: "free -h", description: "查看内存使用情况" },
];

function now(): number {
  return Date.now();
}

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cmd-${now()}-${Math.random().toString(16).slice(2)}`;
}

export function normalizeQuickCommandText(value: string): string {
  return value.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
}

export function suggestQuickCommandName(command: string): string {
  const firstLine = normalizeQuickCommandText(command).split("\n")[0] ?? "";
  const compact = firstLine.replace(/\s+/g, " ").trim();
  if (!compact) return "";
  return compact.length > QUICK_COMMAND_NAME_MAX
    ? compact.slice(0, QUICK_COMMAND_NAME_MAX)
    : compact;
}

export function validateQuickCommandInput(input: QuickCommandInput): string | null {
  const name = input.name.trim();
  const command = normalizeQuickCommandText(input.command);
  const description = (input.description ?? "").trim();
  if (!name) return "请填写指令名称";
  if (name.length > QUICK_COMMAND_NAME_MAX) return `指令名称不能超过 ${QUICK_COMMAND_NAME_MAX} 个字符`;
  if (!command) return "请填写实际命令";
  if (command.length > QUICK_COMMAND_COMMAND_MAX) {
    return `实际命令不能超过 ${QUICK_COMMAND_COMMAND_MAX} 个字符`;
  }
  if (description.length > QUICK_COMMAND_DESCRIPTION_MAX) {
    return `作用说明不能超过 ${QUICK_COMMAND_DESCRIPTION_MAX} 个字符`;
  }
  return null;
}

export function createQuickCommand(input: QuickCommandInput, timestamp = now()): QuickCommand {
  const error = validateQuickCommandInput(input);
  if (error) throw new Error(error);
  return {
    id: input.id?.trim() || createId(),
    name: input.name.trim(),
    command: normalizeQuickCommandText(input.command),
    description: (input.description ?? "").trim(),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function normalizeQuickCommands(value: unknown): QuickCommand[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const commands: QuickCommand[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Partial<QuickCommand>;
    try {
      const command = createQuickCommand(
        {
          id: typeof raw.id === "string" ? raw.id : null,
          name: typeof raw.name === "string" ? raw.name : "",
          command: typeof raw.command === "string" ? raw.command : "",
          description: typeof raw.description === "string" ? raw.description : "",
        },
        typeof raw.createdAt === "number" ? raw.createdAt : now(),
      );
      if (seen.has(command.id)) continue;
      seen.add(command.id);
      commands.push({
        ...command,
        updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : command.createdAt,
      });
    } catch {
      // Skip broken entries so one bad item cannot wipe the whole list.
    }
  }
  return commands;
}

export function defaultQuickCommands(timestamp = now()): QuickCommand[] {
  return DEFAULT_QUICK_COMMANDS.map((item, index) =>
    createQuickCommand(item, timestamp + index),
  );
}

export function readQuickCommands(): QuickCommand[] {
  if (typeof localStorage === "undefined") return defaultQuickCommands();
  try {
    const raw = localStorage.getItem(QUICK_COMMANDS_STORAGE_KEY);
    if (raw === null) return defaultQuickCommands();
    return normalizeQuickCommands(JSON.parse(raw));
  } catch {
    return defaultQuickCommands();
  }
}

export function writeQuickCommands(commands: QuickCommand[]): void {
  try {
    localStorage.setItem(QUICK_COMMANDS_STORAGE_KEY, JSON.stringify(commands));
  } catch {
    // The in-memory list still works for the current session.
  }
}

export function upsertQuickCommand(
  commands: QuickCommand[],
  input: QuickCommandInput,
  timestamp = now(),
): QuickCommand[] {
  const error = validateQuickCommandInput(input);
  if (error) throw new Error(error);
  const existing = input.id ? commands.find((item) => item.id === input.id) : undefined;
  if (existing) {
    return commands.map((item) =>
      item.id === existing.id
        ? {
            ...item,
            name: input.name.trim(),
            command: normalizeQuickCommandText(input.command),
            description: (input.description ?? "").trim(),
            updatedAt: timestamp,
          }
        : item,
    );
  }
  return [...commands, createQuickCommand(input, timestamp)];
}

export function removeQuickCommand(commands: QuickCommand[], id: string): QuickCommand[] {
  return commands.filter((item) => item.id !== id);
}

export function commandPayload(command: string): string {
  const normalized = normalizeQuickCommandText(command);
  return `${normalized.replace(/\n/g, "\r")}\r`;
}
