import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Copy, CopyPlus, Pencil, Play, Trash2 } from "lucide-react";

interface ConnectionContextMenuProps {
  x: number;
  y: number;
  title: string;
  onConnect: () => void;
  onCopyCommand: () => void;
  onCopyHost: () => void;
  onDuplicate: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDismiss: () => void;
}

export function connectionMenuPosition(clientX: number, clientY: number) {
  const menuWidth = 208;
  const menuHeight = 248;
  return {
    x: Math.max(8, Math.min(clientX, window.innerWidth - menuWidth - 8)),
    y: Math.max(8, Math.min(clientY, window.innerHeight - menuHeight - 8)),
  };
}

export default function ConnectionContextMenu({
  x,
  y,
  title,
  onConnect,
  onCopyCommand,
  onCopyHost,
  onDuplicate,
  onEdit,
  onDelete,
  onDismiss,
}: ConnectionContextMenuProps) {
  useEffect(() => {
    const closeOnOutside = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.(".connection-context-menu")) return;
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

  const run = (action: () => void) => {
    onDismiss();
    action();
  };

  return createPortal(
    <div
      className="terminal-context-menu connection-context-menu"
      role="menu"
      aria-label={`${title} 的连接操作`}
      style={{ left: x, top: y }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <button type="button" role="menuitem" onClick={() => run(onConnect)}>
        <Play size={14} />
        <span>连接</span>
      </button>
      <button type="button" role="menuitem" onClick={() => run(onCopyCommand)}>
        <Copy size={14} />
        <span>复制 SSH 命令</span>
      </button>
      <button type="button" role="menuitem" onClick={() => run(onCopyHost)}>
        <Copy size={14} />
        <span>复制主机地址</span>
      </button>
      <button type="button" role="menuitem" onClick={() => run(onDuplicate)}>
        <CopyPlus size={14} />
        <span>复制连接（含密码）</span>
      </button>
      <button type="button" role="menuitem" onClick={() => run(onEdit)}>
        <Pencil size={14} />
        <span>编辑</span>
      </button>
      <button type="button" role="menuitem" className="danger" onClick={() => run(onDelete)}>
        <Trash2 size={14} />
        <span>删除连接</span>
      </button>
    </div>,
    document.body,
  );
}
