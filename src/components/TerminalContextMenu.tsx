import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronRight,
  ClipboardPaste,
  Columns2,
  Copy,
  Eraser,
  LayoutGrid,
  Rows2,
  Search,
  SquareSplitHorizontal,
  BookmarkPlus,
} from "lucide-react";

export type TerminalSplitDirection = "horizontal" | "vertical" | "quad";

interface TerminalContextMenuProps {
  x: number;
  y: number;
  canCopy: boolean;
  canSplit: boolean;
  splitActive: boolean;
  onCopy: () => void;
  onPaste: () => void;
  onFind: () => void;
  onClear: () => void;
  onAddQuickCommand?: () => void;
  onSplit?: (direction: TerminalSplitDirection) => void;
  onUnsplit?: () => void;
  onClose: () => void;
}

export default function TerminalContextMenu({
  x,
  y,
  canCopy,
  canSplit,
  splitActive,
  onCopy,
  onPaste,
  onFind,
  onClear,
  onAddQuickCommand,
  onSplit,
  onUnsplit,
  onClose,
}: TerminalContextMenuProps) {
  const [layoutOpen, setLayoutOpen] = useState(false);
  const layoutWrapRef = useRef<HTMLDivElement | null>(null);
  const submenuRef = useRef<HTMLDivElement | null>(null);
  const menuWidth = 220;
  const menuHeight = onAddQuickCommand ? 248 : 214;
  const left = Math.max(8, Math.min(x, window.innerWidth - menuWidth - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - menuHeight - 8));

  useEffect(() => {
    const closeOnOutside = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.(".terminal-context-menu")) return;
      onClose();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", closeOnOutside, true);
    window.addEventListener("keydown", closeOnEscape, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onClose, true);
    return () => {
      window.removeEventListener("mousedown", closeOnOutside, true);
      window.removeEventListener("keydown", closeOnEscape, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);

  useLayoutEffect(() => {
    if (!layoutOpen) return;
    const wrap = layoutWrapRef.current;
    const submenu = submenuRef.current;
    if (!wrap || !submenu) return;
    const wrapRect = wrap.getBoundingClientRect();
    const submenuRect = submenu.getBoundingClientRect();
    submenu.classList.toggle("is-left", wrapRect.right + submenuRect.width + 8 > window.innerWidth);
    submenu.classList.toggle("is-up", wrapRect.top + submenuRect.height + 8 > window.innerHeight);
  }, [layoutOpen, splitActive]);

  return createPortal(
    <div
      className="terminal-context-menu"
      role="menu"
      aria-label="终端操作"
      style={{ left, top }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <button type="button" role="menuitem" disabled={!canCopy} onClick={onCopy}>
        <Copy size={14} />
        <span>复制</span>
        <kbd>Ctrl+C</kbd>
      </button>
      {onAddQuickCommand && (
        <button type="button" role="menuitem" disabled={!canCopy} onClick={onAddQuickCommand}>
          <BookmarkPlus size={14} />
          <span>添加到快捷指令</span>
        </button>
      )}
      <button type="button" role="menuitem" onClick={onPaste}>
        <ClipboardPaste size={14} />
        <span>粘贴</span>
        <kbd>Ctrl+V</kbd>
      </button>
      <button type="button" role="menuitem" onClick={onFind}>
        <Search size={14} />
        <span>查找</span>
        <kbd>Ctrl+F</kbd>
      </button>
      <button type="button" role="menuitem" onClick={onClear}>
        <Eraser size={14} />
        <span>清屏</span>
        <kbd>Ctrl+L</kbd>
      </button>
      {canSplit && (
        <>
          <div className="terminal-context-divider" role="separator" />
          <div
            ref={layoutWrapRef}
            className={`terminal-context-submenu-wrap ${layoutOpen ? "is-open" : ""}`}
            onMouseEnter={() => setLayoutOpen(true)}
            onMouseLeave={() => setLayoutOpen(false)}
          >
            <button
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={layoutOpen}
              onClick={() => setLayoutOpen((open) => !open)}
            >
              <SquareSplitHorizontal size={14} />
              <span>布局</span>
              <ChevronRight size={13} />
            </button>
            {layoutOpen && (
              <div
                ref={submenuRef}
                className="terminal-context-submenu"
                role="menu"
                aria-label="布局"
              >
                <button type="button" role="menuitem" onClick={() => onSplit?.("horizontal")}>
                  <Rows2 size={14} />
                  <span>水平切分</span>
                </button>
                <button type="button" role="menuitem" onClick={() => onSplit?.("vertical")}>
                  <Columns2 size={14} />
                  <span>垂直切分</span>
                </button>
                <button type="button" role="menuitem" onClick={() => onSplit?.("quad")}>
                  <LayoutGrid size={14} />
                  <span>四分格</span>
                </button>
                {splitActive && (
                  <button type="button" role="menuitem" onClick={() => onUnsplit?.()}>
                    <SquareSplitHorizontal size={14} />
                    <span>取消分屏</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
