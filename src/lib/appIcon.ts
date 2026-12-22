import { TTY_FACE_MOODS, type TtyFaceMood } from "../components/TtyFace";

export const DEFAULT_APP_ICON: TtyFaceMood = "love";
const STORAGE_KEY = "ferro.defaultAppIcon";

export function readDefaultAppIcon(): TtyFaceMood {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw && (TTY_FACE_MOODS as string[]).includes(raw)) {
      return raw as TtyFaceMood;
    }
  } catch {
    // localStorage can be unavailable in restricted webviews.
  }
  return DEFAULT_APP_ICON;
}

export function writeDefaultAppIcon(mood: TtyFaceMood) {
  try {
    localStorage.setItem(STORAGE_KEY, mood);
  } catch {
    // The in-memory selection still applies for this session.
  }
}
