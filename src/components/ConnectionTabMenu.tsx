import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Maximize2, Minimize2, X } from "lucide-react";

interface ConnectionTabMenuProps {
  x: number;
  y: number;
  title: string;
  windowMaximized: boolean;
  onClose: () => void;
  onToggleWindowMaximize: () => void;
  onCloseAll: () => void;
  onDismiss: () => void;
}

export function tabMenuPosition(clientX: number, clientY: number) {
  const menuWidth = 196;
  const menuHeight = 132;
  return {
    x: Math.max(8, Math.min(clientX, window.innerWidth - menuWidth - 8)),
    y: Math.max(8, Math.min(clientY, window.innerHeight - menuHeight - 8)),
  };
}

export default function ConnectionTabMenu({
  x,
  y,
  title,
  windowMaximized,
  onClose,
  onToggleWindowMaximize,
  onCloseAll,
  onDismiss,
}: ConnectionTabMenuProps) {
  useEffect(() => {
    const closeOnOutside = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.(".connection-tab-menu")) return;
      onDismiss();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDismiss();
    };
    window.addEventListener("mousedown", closeOnOutside, true);
    window.addEventListener("keydown", closeOnEscape, true);
    window.addEventListener("resize", onDismiss);
    window.addEventListener("scroll", onDismiss, true);
    return () => {
      window.removeEventListener("mousedown", closeOnOutside, true);
      window.removeEventListener("keydown", closeOnEscape, true);
      window.removeEventListener("resize", onDismiss);
      window.removeEventListener("scroll", onDismiss, true);
    };
  }, [onDismiss]);

  return createPortal(
    <div
      className="terminal-context-menu connection-tab-menu"
      role="menu"
      aria-label={`${title} 的标签操作`}
      style={{ left: x, top: y }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onDismiss();
          onClose();
        }}
      >
        <X size={14} />
        <span>关闭</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onDismiss();
          onToggleWindowMaximize();
        }}
      >
        {windowMaximized ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        <span>{windowMaximized ? "还原" : "最大化"}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onDismiss();
          onCloseAll();
        }}
      >
        <X size={14} />
        <span>关闭所有</span>
      </button>
    </div>,
    document.body,
  );
}
