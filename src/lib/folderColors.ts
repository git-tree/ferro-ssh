import type { CSSProperties } from "react";
import type { FolderColor } from "../types";

export interface FolderColorMeta {
  key: FolderColor;
  label: string;
  hex: string;
}

export const FOLDER_COLORS: FolderColorMeta[] = [
  { key: "mint", label: "薄荷", hex: "#2dd4bf" },
  { key: "sky", label: "天蓝", hex: "#38bdf8" },
  { key: "violet", label: "紫罗兰", hex: "#a78bfa" },
  { key: "amber", label: "琥珀", hex: "#fbbf24" },
  { key: "rose", label: "玫瑰", hex: "#fb7185" },
  { key: "slate", label: "石墨", hex: "#94a3b8" },
  { key: "#e4c6d0", label: "藕荷", hex: "#e4c6d0" },
  { key: "#cca4e3", label: "丁香", hex: "#cca4e3" },
  { key: "#b0a4e3", label: "雪青", hex: "#b0a4e3" },
  { key: "#789262", label: "竹青", hex: "#789262" },
  { key: "#b9d5df", label: "月白", hex: "#b9d5df" },
  { key: "#4b64a6", label: "黛蓝", hex: "#4b64a6" },
  { key: "#2f7f8f", label: "石青", hex: "#2f7f8f" },
  { key: "#d8a7a0", label: "檀粉", hex: "#d8a7a0" },
];

export function folderColorMeta(color: string | undefined | null): FolderColorMeta {
  const preset = FOLDER_COLORS.find((item) => item.key === color);
  if (preset) return preset;
  if (color && /^#[0-9a-fA-F]{6}$/.test(color)) {
    return { key: color.toLowerCase(), label: "自定义", hex: color.toLowerCase() };
  }
  return FOLDER_COLORS[0];
}

export function folderColorStyle(color: string | undefined | null): CSSProperties {
  return { "--folder-color": folderColorMeta(color).hex } as CSSProperties;
}
