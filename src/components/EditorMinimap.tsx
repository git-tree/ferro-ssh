import { useEffect, useMemo, useRef, type PointerEvent } from "react";
import type { Theme } from "../types";

interface EditorMinimapProps {
  content: string;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  width: number;
  appTheme: Theme;
  complete: boolean;
  onSeek: (ratio: number) => void;
}

const LINE_HEIGHT = 3;
const CHAR_WIDTH = 1;
const SLIDER_MIN = 18;

function charColor(code: number, light: boolean): string | null {
  if (code === 9 || code === 32) return null;
  if (code >= 48 && code <= 57) return light ? "#0f766e" : "#5eead4";
  if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code > 127) {
    return light ? "#1d4e89" : "#93c5fd";
  }
  return light ? "#b45309" : "#fbbf24";
}

export default function EditorMinimap({
  content,
  scrollTop,
  scrollHeight,
  clientHeight,
  width,
  appTheme,
  complete,
  onSeek,
}: EditorMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef(false);
  const lines = useMemo(() => (content.length === 0 ? [""] : content.split("\n")), [content]);
  const light = appTheme === "light";

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const draw = () => {
      const height = Math.max(1, wrap.clientHeight);
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = light ? "#eef5fa" : "#0a141d";
      ctx.fillRect(0, 0, width, height);

      const totalHeight = Math.max(height, lines.length * LINE_HEIGHT);
      const maxMinimapScroll = Math.max(0, totalHeight - height);
      const editorRatio =
        scrollHeight <= clientHeight ? 0 : scrollTop / Math.max(1, scrollHeight - clientHeight);
      const minimapScroll = editorRatio * maxMinimapScroll;
      const startLine = Math.max(0, Math.floor(minimapScroll / LINE_HEIGHT));
      const visibleLines = Math.ceil(height / LINE_HEIGHT) + 1;
      const maxChars = Math.max(1, Math.floor((width - 6) / CHAR_WIDTH));

      for (let offset = 0; offset < visibleLines; offset += 1) {
        const line = lines[startLine + offset];
        if (line == null) break;
        const y = offset * LINE_HEIGHT - (minimapScroll % LINE_HEIGHT);
        let x = 3;
        const limit = Math.min(line.length, maxChars);
        for (let index = 0; index < limit; index += 1) {
          const color = charColor(line.charCodeAt(index), light);
          if (color) {
            ctx.fillStyle = color;
            ctx.fillRect(x, y, CHAR_WIDTH, Math.max(1, LINE_HEIGHT - 1));
          }
          x += CHAR_WIDTH;
        }
      }

      const viewTop =
        scrollHeight <= 0 ? 0 : (scrollTop / Math.max(scrollHeight, clientHeight, 1)) * totalHeight - minimapScroll;
      const viewHeight = Math.max(
        SLIDER_MIN,
        (clientHeight / Math.max(scrollHeight, clientHeight, 1)) * totalHeight,
      );
      ctx.fillStyle = light ? "rgba(14, 116, 144, 0.16)" : "rgba(148, 197, 214, 0.18)";
      ctx.fillRect(0, viewTop, width, viewHeight);
      ctx.strokeStyle = light ? "rgba(14, 116, 144, 0.45)" : "rgba(186, 230, 253, 0.4)";
      ctx.strokeRect(0.5, viewTop + 0.5, width - 1, Math.max(1, viewHeight - 1));

      if (!complete) {
        const fade = ctx.createLinearGradient(0, height - 28, 0, height);
        fade.addColorStop(0, light ? "rgba(238, 245, 250, 0)" : "rgba(10, 20, 29, 0)");
        fade.addColorStop(1, light ? "rgba(238, 245, 250, 0.95)" : "rgba(10, 20, 29, 0.95)");
        ctx.fillStyle = fade;
        ctx.fillRect(0, height - 28, width, 28);
      }
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [clientHeight, complete, light, lines, scrollHeight, scrollTop, width]);

  const seekFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const height = Math.max(1, rect.height);
    const y = Math.min(height, Math.max(0, event.clientY - rect.top));
    const totalHeight = Math.max(height, lines.length * LINE_HEIGHT);
    const maxMinimapScroll = Math.max(0, totalHeight - height);
    const editorRatio =
      scrollHeight <= clientHeight ? 0 : scrollTop / Math.max(1, scrollHeight - clientHeight);
    const minimapScroll = editorRatio * maxMinimapScroll;
    const absoluteY = totalHeight <= height ? y : minimapScroll + y;
    onSeek(totalHeight <= 0 ? 0 : Math.min(1, Math.max(0, absoluteY / totalHeight)));
  };

  return (
    <div
      ref={wrapRef}
      className={`remote-editor-minimap ${light ? "is-light" : ""}`}
      style={{ width, flexBasis: width }}
      role="slider"
      aria-label="文件缩略预览，点击或拖动可跳转"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(
        (scrollHeight <= clientHeight ? 0 : scrollTop / Math.max(1, scrollHeight - clientHeight)) * 100,
      )}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        dragRef.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        seekFromPointer(event);
      }}
      onPointerMove={(event) => {
        if (!dragRef.current) return;
        seekFromPointer(event);
      }}
      onPointerUp={(event) => {
        dragRef.current = false;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
    >
      <canvas ref={canvasRef} className="remote-editor-minimap-canvas" />
    </div>
  );
}
