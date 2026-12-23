import { useEffect } from "react";
import { createPortal } from "react-dom";
import { BookmarkPlus, Copy } from "lucide-react";

interface TerminalSelectionMenuProps {
  x: number;
  y: number;
  onCopy: () => void;
  onAdd: () => void;
  onClose: () => void;
}

export default function TerminalSelectionMenu({
  x,
  y,
  onCopy,
  onAdd,
  onClose,
}: TerminalSelectionMenuProps) {
  const menuWidth = 188;
  const menuHeight = 78;
  const left = Math.max(8, Math.min(x, window.innerWidth - menuWidth - 8));
  const top = Math.max(8, Math.min(y + 8, window.innerHeight - menuHeight - 8));

  useEffect(() => {
    const closeOnOutside = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.(".terminal-selection-menu")) return;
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

  return createPortal(
    <div
      className="terminal-context-menu terminal-selection-menu"
      role="menu"
      aria-label="选中文本操作"
      style={{ left, top, width: menuWidth }}
      onMouseDown={(event) => event.preventDefault()}
    >
      <button type="button" role="menuitem" onClick={onCopy}>
        <Copy size={14} />
        <span>复制</span>
      </button>
      <button type="button" role="menuitem" onClick={onAdd}>
        <BookmarkPlus size={14} />
        <span>添加到快捷指令</span>
      </button>
    </div>,
    document.body,
  );
}
