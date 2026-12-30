import { useEffect, useRef, type PointerEvent } from "react";
import type { Theme } from "../types";

interface EditorMinimapProps {
  content: string;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  appTheme: Theme;
  onSeek: (ratio: number) => void;
}

const MAX_DRAW_LINES = 4000;

function lineColor(theme: Theme): string {
  return theme === "light" ? "rgba(24, 54, 77, 0.38)" : "rgba(171, 196, 214, 0.42)";
}

function viewportFill(theme: Theme): string {
  return theme === "light" ? "rgba(14, 116, 144, 0.12)" : "rgba(94, 234, 212, 0.12)";
}

function viewportStroke(theme: Theme): string {
  return theme === "light" ? "rgba(14, 116, 144, 0.55)" : "rgba(94, 234, 212, 0.55)";
}

export default function EditorMinimap({
  content,
  scrollTop,
  scrollHeight,
  clientHeight,
  appTheme,
  onSeek,
}: EditorMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const draw = () => {
      const width = Math.max(1, wrap.clientWidth);
      const height = Math.max(1, wrap.clientHeight);
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const lines = content.length === 0 ? [""] : content.split("\n");
      const step = Math.max(1, Math.ceil(lines.length / MAX_DRAW_LINES));
      const visibleCount = Math.ceil(lines.length / step);
      const lineHeight = Math.max(1, height / Math.max(visibleCount, 1));
      ctx.fillStyle = lineColor(appTheme);
      for (let index = 0, row = 0; index < lines.length; index += step, row += 1) {
        const text = lines[index] ?? "";
        const barWidth = Math.min(width - 8, Math.max(text.trim() ? 4 : 0, text.length * 1.15));
        if (barWidth <= 0) continue;
        ctx.fillRect(4, row * lineHeight, barWidth, Math.max(1, lineHeight - 0.4));
      }

      const safeScrollHeight = Math.max(scrollHeight, clientHeight, 1);
      const viewTop = (scrollTop / safeScrollHeight) * height;
      const viewHeight = Math.max(12, (clientHeight / safeScrollHeight) * height);
      ctx.fillStyle = viewportFill(appTheme);
      ctx.strokeStyle = viewportStroke(appTheme);
      ctx.lineWidth = 1;
      ctx.fillRect(1, viewTop, width - 2, viewHeight);
      ctx.strokeRect(1.5, viewTop + 0.5, width - 3, Math.max(11, viewHeight - 1));
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [appTheme, clientHeight, content, scrollHeight, scrollTop]);

  const seekFromEvent = (event: PointerEvent<HTMLDivElement>) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const ratio = rect.height <= 0 ? 0 : (event.clientY - rect.top) / rect.height;
    onSeek(Math.min(1, Math.max(0, ratio)));
  };

  return (
    <div
      ref={wrapRef}
      className="remote-editor-minimap"
      role="slider"
      aria-label="文件预览，点击或拖动可跳转到对应位置"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(
        (scrollHeight <= clientHeight ? 0 : scrollTop / Math.max(1, scrollHeight - clientHeight)) * 100,
      )}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        draggingRef.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        seekFromEvent(event);
      }}
      onPointerMove={(event) => {
        if (!draggingRef.current) return;
        seekFromEvent(event);
      }}
      onPointerUp={(event) => {
        draggingRef.current = false;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
    >
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  );
}
