export interface ParsedSshCommand {
  host: string;
  port: number;
  username?: string;
  keyPath?: string;
}

export type QuickParseResult =
  | { ok: true; value: ParsedSshCommand }
  | { ok: false; error: string };

function tokenize(input: string): string[] | null {
  const tokens: string[] = [];
  let current = "";
  let quote: string | null = null;
  let started = false;

  for (const char of input) {
    if (quote) {
      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started) {
        tokens.push(current);
        current = "";
        started = false;
      }
    } else {
      current += char;
      started = true;
    }
  }
  if (quote) return null;
  if (started) tokens.push(current);
  return tokens;
}

function parsePort(value: string, label: string): number | string {
  if (!/^\d+$/.test(value)) return `${label}必须是数字`;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return `${label}必须在 1 到 65535 之间`;
  }
  return port;
}

/**
 * Parse a small, safe subset of the OpenSSH client command line:
 *   ssh [-p port] [-i identity_file] [-l login_name] [user@]host
 * No remote command or arbitrary options are executed locally.
 */
export function parseSshCommand(input: string): QuickParseResult {
  const tokens = tokenize(input.trim());
  if (tokens === null) {
    return { ok: false, error: "命令中的引号没有闭合" };
  }
  if (tokens.length === 0) {
    return { ok: false, error: "请输入 ssh 命令，例如 ssh root@192.168.1.10" };
  }

  const program = tokens[0].toLowerCase();
  const programName = program.split(/[\\/]/).pop() ?? program;
  if (programName !== "ssh" && programName !== "ssh.exe") {
    return { ok: false, error: "请输入以 ssh 开头的命令，例如 ssh root@192.168.1.10" };
  }

  let port = 22;
  let username: string | undefined;
  let keyPath: string | undefined;
  let destination: string | undefined;

  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === "-p") {
      const value = tokens[index + 1];
      if (value === undefined) return { ok: false, error: "-p 后面需要填写端口号" };
      const parsed = parsePort(value, "端口");
      if (typeof parsed === "string") return { ok: false, error: parsed };
      port = parsed;
      index += 1;
    } else if (token === "-i") {
      const value = tokens[index + 1];
      if (!value) return { ok: false, error: "-i 后面需要填写私钥文件路径" };
      keyPath = value;
      index += 1;
    } else if (token === "-l") {
      const value = tokens[index + 1];
      if (!value) return { ok: false, error: "-l 后面需要填写用户名" };
      username = value;
      index += 1;
    } else if (token === "--") {
      if (tokens[index + 2] !== undefined) {
        return { ok: false, error: "快速连接只支持一个服务器地址，不支持远程命令" };
      }
      destination = tokens[index + 1];
      break;
    } else if (token.startsWith("-")) {
      return {
        ok: false,
        error: `暂不支持参数 ${token}，目前支持 -p、-i、-l 和 user@host`,
      };
    } else if (destination !== undefined) {
      return { ok: false, error: "快速连接只支持一个服务器地址，不支持远程命令" };
    } else {
      destination = token;
    }
  }

  if (!destination) {
    return { ok: false, error: "请填写服务器地址，例如 ssh root@192.168.1.10" };
  }

  let host = destination;
  const atIndex = destination.lastIndexOf("@");
  if (atIndex >= 0) {
    const destinationUser = destination.slice(0, atIndex);
    host = destination.slice(atIndex + 1);
    if (!destinationUser) return { ok: false, error: "@ 前面需要填写用户名" };
    if (username === undefined) username = destinationUser;
  }

  if (host.startsWith("[")) {
    const closing = host.indexOf("]");
    if (closing < 0) return { ok: false, error: "IPv6 地址的方括号没有闭合" };
    const inside = host.slice(1, closing);
    const rest = host.slice(closing + 1);
    if (rest.startsWith(":")) {
      const parsed = parsePort(rest.slice(1), "端口");
      if (typeof parsed === "string") return { ok: false, error: parsed };
      port = parsed;
    } else if (rest) {
      return { ok: false, error: "服务器地址格式不正确" };
    }
    host = inside;
  } else if (/^[^:]+:\d+$/.test(host)) {
    const colon = host.lastIndexOf(":");
    const parsed = parsePort(host.slice(colon + 1), "端口");
    if (typeof parsed === "string") return { ok: false, error: parsed };
    port = parsed;
    host = host.slice(0, colon);
  }

  if (!host) return { ok: false, error: "请填写服务器地址" };
  if (/\s/.test(host)) return { ok: false, error: "服务器地址不能包含空格" };
  if (username !== undefined && (!username || /\s/.test(username))) {
    return { ok: false, error: "用户名格式不正确" };
  }

  return { ok: true, value: { host, port, username, keyPath } };
}
