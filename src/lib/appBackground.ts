export type AppBackgroundFit = "cover" | "contain";

export interface AppBackgroundOptions {
  /** When false, a stored image stays on disk but is not shown. */
  enabled: boolean;
  /** Image opacity in percent, 10 - 100. */
  opacity: number;
  /** Gaussian blur in pixels, 0 - 24. */
  blur: number;
  /** Theme-aware dimming overlay in percent, 0 - 85. */
  dim: number;
  fit: AppBackgroundFit;
}

export interface AppBackgroundSettings extends AppBackgroundOptions {
  dataUrl: string | null;
  fileName: string | null;
}

export const APP_BACKGROUND_DEFAULTS: AppBackgroundOptions = {
  enabled: true,
  opacity: 62,
  blur: 0,
  dim: 45,
  fit: "cover",
};

/** Terminal canvas opacity while a global background image is visible. */
export const TERMINAL_BACKGROUND_ALPHA = 0.58;
/** Light terminal palettes need a thinner veil so the photo stays visible. */
export const TERMINAL_BACKGROUND_ALPHA_LIGHT = 0.16;

export function isLightHexColor(hex: string): boolean {
  const value = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return false;
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return (red * 299 + green * 587 + blue * 114) / 1000 >= 160;
}

export function terminalBackgroundAlphaForPalette(
  backgroundActive: boolean,
  paletteBackground: string,
): number {
  if (!backgroundActive) return 1;
  return isLightHexColor(paletteBackground)
    ? TERMINAL_BACKGROUND_ALPHA_LIGHT
    : TERMINAL_BACKGROUND_ALPHA;
}

export function isAppBackgroundActive(
  background: Pick<AppBackgroundSettings, "dataUrl" | "enabled">,
): boolean {
  return Boolean(background.dataUrl) && background.enabled;
}

export const APP_BACKGROUND_IMAGE_STORAGE_KEY = "ferro.appBackground.image.v1";
export const APP_BACKGROUND_OPTIONS_STORAGE_KEY = "ferro.appBackground.options.v1";
const IMAGE_DATA_URL_PATTERN = /^data:image\/(?:png|jpeg|webp|gif|bmp|avif);base64,/;

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

export function normalizeBackgroundOptions(value: unknown): AppBackgroundOptions {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    enabled: raw.enabled !== false,
    opacity: clampNumber(raw.opacity, APP_BACKGROUND_DEFAULTS.opacity, 10, 100),
    blur: clampNumber(raw.blur, APP_BACKGROUND_DEFAULTS.blur, 0, 24),
    dim: clampNumber(raw.dim, APP_BACKGROUND_DEFAULTS.dim, 0, 85),
    fit: raw.fit === "contain" ? "contain" : "cover",
  };
}

export function isBackgroundImageDataUrl(value: unknown): value is string {
  return typeof value === "string" && value.length > 30 && IMAGE_DATA_URL_PATTERN.test(value);
}

export function loadAppBackground(): AppBackgroundSettings {
  let options: AppBackgroundOptions = { ...APP_BACKGROUND_DEFAULTS };
  let dataUrl: string | null = null;
  let fileName: string | null = null;
  try {
    const rawOptions = localStorage.getItem(APP_BACKGROUND_OPTIONS_STORAGE_KEY);
    if (rawOptions) options = normalizeBackgroundOptions(JSON.parse(rawOptions));
    const rawImage = localStorage.getItem(APP_BACKGROUND_IMAGE_STORAGE_KEY);
    if (rawImage) {
      const parsed: unknown = JSON.parse(rawImage);
      if (parsed && typeof parsed === "object") {
        const record = parsed as Record<string, unknown>;
        if (isBackgroundImageDataUrl(record.dataUrl)) {
          dataUrl = record.dataUrl;
          fileName = typeof record.fileName === "string" && record.fileName.trim()
            ? record.fileName.trim().slice(0, 160)
            : "本地图片";
        }
      }
    }
  } catch {
    // Corrupt or unavailable storage falls back to the clean default background.
  }
  return { ...options, dataUrl, fileName };
}

export function saveAppBackgroundImage(dataUrl: string, fileName: string): boolean {
  if (!isBackgroundImageDataUrl(dataUrl)) return false;
  try {
    localStorage.setItem(
      APP_BACKGROUND_IMAGE_STORAGE_KEY,
      JSON.stringify({ dataUrl, fileName: fileName.slice(0, 160) }),
    );
    return true;
  } catch {
    return false;
  }
}

export function clearAppBackgroundImage(): void {
  try {
    localStorage.removeItem(APP_BACKGROUND_IMAGE_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}

export function saveAppBackgroundOptions(options: AppBackgroundOptions): void {
  try {
    localStorage.setItem(
      APP_BACKGROUND_OPTIONS_STORAGE_KEY,
      JSON.stringify(normalizeBackgroundOptions(options)),
    );
  } catch {
    // Options are best-effort; the current session still uses the in-memory value.
  }
}

/**
 * Turn a decoded `<img>` source into a local, reasonably sized background:
 * cap the long edge at 2400px so a 4K photo does not blow the localStorage
 * quota, then encode as WebP (with JPEG fallback for older WebViews).
 */
export async function prepareBackgroundDataUrl(rawDataUrl: string): Promise<string> {
  if (!isBackgroundImageDataUrl(rawDataUrl)) {
    throw new Error("无法识别所选图片格式，请选择 PNG / JPG / WebP / GIF / BMP 图片");
  }
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("图片解码失败，文件可能已损坏或不是有效图片"));
    element.src = rawDataUrl;
  });
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (width < 1 || height < 1) throw new Error("图片尺寸无效");
  const maxEdge = 2400;
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前环境无法处理背景图片");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, targetWidth, targetHeight);
  const webp = canvas.toDataURL("image/webp", 0.86);
  if (webp.startsWith("data:image/webp")) return webp;
  return canvas.toDataURL("image/jpeg", 0.86);
}
