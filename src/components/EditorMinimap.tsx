import { useEffect, useMemo, useRef, useState, type MouseEvent, type UIEvent } from "react";
import type { Theme } from "../types";

interface EditorMinimapProps {
  content: string;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  width: number;
  appTheme: Theme;
  onSeek: (ratio: number) => void;
}

const LINE_HEIGHT = 14;
const OVERSCAN = 24;

export default function EditorMinimap({
  content,
  scrollTop,
  scrollHeight,
  clientHeight,
  width,
  appTheme,
  onSeek,
}: EditorMinimapProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const syncingRef = useRef(false);
  const [viewportHeight, setViewportHeight] = useState(1);
  const [previewScrollTop, setPreviewScrollTop] = useState(0);
  const lines = useMemo(() => (content.length === 0 ? [""] : content.split("\n")), [content]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const update = () => setViewportHeight(Math.max(1, node.clientHeight));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const maxEditor = Math.max(0, scrollHeight - clientHeight);
    const maxPreview = Math.max(0, node.scrollHeight - node.clientHeight);
    const ratio = maxEditor <= 0 ? 0 : scrollTop / maxEditor;
    const nextTop = ratio * maxPreview;
    if (Math.abs(node.scrollTop - nextTop) < 1) return;
    syncingRef.current = true;
    node.scrollTop = nextTop;
    setPreviewScrollTop(nextTop);
    requestAnimationFrame(() => {
      syncingRef.current = false;
    });
  }, [clientHeight, content, scrollHeight, scrollTop, viewportHeight, width]);

  const startLine = Math.max(0, Math.floor(previewScrollTop / LINE_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight / LINE_HEIGHT) + OVERSCAN * 2;
  const endLine = Math.min(lines.length, startLine + visibleCount);
  const editorRatio =
    scrollHeight <= clientHeight ? 0 : scrollTop / Math.max(1, scrollHeight - clientHeight);
  const viewTop =
    scrollHeight <= 0 ? 0 : (scrollTop / Math.max(scrollHeight, clientHeight, 1)) * lines.length * LINE_HEIGHT;
  const viewHeight = Math.max(
    LINE_HEIGHT,
    (clientHeight / Math.max(scrollHeight, clientHeight, 1)) * lines.length * LINE_HEIGHT,
  );

  const seekFromPreview = (event: UIEvent<HTMLDivElement>) => {
    if (syncingRef.current) return;
    const node = event.currentTarget;
    setPreviewScrollTop(node.scrollTop);
    const maxPreview = Math.max(0, node.scrollHeight - node.clientHeight);
    onSeek(maxPreview <= 0 ? 0 : node.scrollTop / maxPreview);
  };

  const seekFromPointer = (event: MouseEvent<HTMLDivElement>) => {
    const node = scrollRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const y = event.clientY - rect.top + node.scrollTop;
    const line = Math.min(lines.length - 1, Math.max(0, Math.floor(y / LINE_HEIGHT)));
    const ratio = lines.length <= 1 ? 0 : line / (lines.length - 1);
    onSeek(ratio);
  };

  return (
    <div
      className={`remote-editor-minimap ${appTheme === "light" ? "is-light" : ""}`}
      style={{ width, flexBasis: width }}
    >
      <div className="remote-editor-minimap-label">预览 · {lines.length} 行</div>
      <div
        ref={scrollRef}
        className="remote-editor-minimap-scroll"
        role="slider"
        aria-label="文件预览，滚动或点击可跳转到对应位置"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(editorRatio * 100)}
        tabIndex={0}
        onScroll={seekFromPreview}
        onClick={seekFromPointer}
      >
        <div className="remote-editor-minimap-canvas" style={{ height: Math.max(viewportHeight, lines.length * LINE_HEIGHT) }}>
          <div
            className="remote-editor-minimap-viewport"
            style={{ top: viewTop, height: viewHeight }}
          />
          {lines.slice(startLine, endLine).map((line, offset) => {
            const index = startLine + offset;
            return (
              <div
                key={index}
                className="remote-editor-minimap-line"
                style={{ top: index * LINE_HEIGHT }}
                title={line}
              >
                <span className="remote-editor-minimap-no">{index + 1}</span>
                <span className="remote-editor-minimap-text">{line || " "}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
