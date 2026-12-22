/**
 * Parses an OSC 7 "current working directory" payload such as
 * `file://hostname/home/user/project` or `file:///C:/Users/me`.
 * Returns an absolute POSIX path, or null when the payload is not usable.
 */
export function parseOsc7Path(payload: string): string | null {
  let value = payload.trim();
  if (!value.toLowerCase().startsWith("file://")) return null;
  value = value.slice(7);

  let path: string;
  if (value.startsWith("/")) {
    // file:///absolute/path (empty authority)
    path = value;
  } else {
    const slash = value.indexOf("/");
    if (slash < 0) return null;
    path = value.slice(slash);
  }

  // Drop OSC 7 query/fragment if a program included them.
  const suffixIndex = path.search(/[?#]/);
  if (suffixIndex >= 0) path = path.slice(0, suffixIndex);
  try {
    path = decodeURIComponent(path);
  } catch {
    // Keep the raw path if it contains a literal percent sign.
  }
  if (!path.startsWith("/")) path = `/${path}`;
  path = path.replace(/\/{2,}/g, "/");
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path || "/";
}
