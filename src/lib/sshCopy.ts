import type { Connection } from "../types";

export function sshTarget(connection: Pick<Connection, "username" | "host">): string {
  const host =
    connection.host.includes(":") && !connection.host.startsWith("[")
      ? `[${connection.host}]`
      : connection.host;
  return `${connection.username}@${host}`;
}

export function sshCommand(connection: Pick<Connection, "username" | "host" | "port">): string {
  const target = sshTarget(connection);
  return connection.port === 22 ? `ssh ${target}` : `ssh -p ${connection.port} ${target}`;
}

function fallbackCopyText(text: string): boolean {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  textarea.setAttribute("readonly", "");
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    // Reported by the caller as a copy failure.
  }
  document.body.removeChild(textarea);
  return copied;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return fallbackCopyText(text);
  }
}
