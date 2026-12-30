function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function parseOffsetMinutes(raw: string | undefined): number | null {
  if (!raw || raw === "Z" || raw === "z") return 0;
  const match = raw.match(/^([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}

export function parseUpdateDate(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const iso = Date.parse(trimmed);
  if (!Number.isNaN(iso) && /T/.test(trimmed)) {
    return new Date(iso);
  }

  const match = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:\s*([+-]\d{2}:\d{2}(?::\d{2})?|Z))?$/,
  );
  if (!match) {
    return Number.isNaN(iso) ? null : new Date(iso);
  }

  const offsetMinutes = parseOffsetMinutes(match[7]);
  if (offsetMinutes == null) return null;
  const utc = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6] ?? "0"),
  );
  return new Date(utc - offsetMinutes * 60_000);
}

export function formatUpdateDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = parseUpdateDate(value);
  if (!date || Number.isNaN(date.getTime())) return value;
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}
