import type { Theme, ThemePreference } from "../types";

export const THEME_STORAGE_KEY = "ferro.theme";

export function isThemePreference(value: string | null | undefined): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

export function readThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemePreference(stored)) return stored;
  } catch {
    // Theme persistence is a convenience only.
  }
  return "system";
}

export function writeThemePreference(preference: ThemePreference): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Theme persistence is a convenience only.
  }
}

export function readSystemTheme(): Theme {
  try {
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function resolveTheme(
  preference: ThemePreference,
  systemTheme: Theme = readSystemTheme(),
): Theme {
  return preference === "system" ? systemTheme : preference;
}
