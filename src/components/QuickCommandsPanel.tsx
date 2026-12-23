import { useMemo, useState } from "react";
import { BookmarkPlus, Pencil, Play, Search, Terminal, Trash2, X } from "lucide-react";
import type { QuickCommand } from "../lib/quickCommands";

interface QuickCommandsPanelProps {
  commands: QuickCommand[];
  canSend: boolean;
  targetLabel: string | null;
  onSend: (command: QuickCommand) => void;
  onCreate: () => void;
  onEdit: (command: QuickCommand) => void;
  onDelete: (command: QuickCommand) => void;
  onClose: () => void;
}

export default function QuickCommandsPanel({
  commands,
  canSend,
  targetLabel,
  onSend,
  onCreate,
  onEdit,
  onDelete,
  onClose,
}: QuickCommandsPanelProps) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return commands;
    return commands.filter((item) =>
      `${item.name} ${item.command} ${item.description}`.toLowerCase().includes(needle),
    );
  }, [commands, query]);

  return (
    <aside className="quick-commands-panel" aria-label="快捷指令">
      <header className="quick-commands-head">
        <div className="quick-commands-title">
          <span className="quick-commands-title-icon">
            <Terminal size={17} />
          </span>
          <div>
            <strong>快捷指令</strong>
            <small>
              {canSend && targetLabel
                ? `发送到 ${targetLabel}`
                : "连接 SSH 后可一键发送到当前终端"}
            </small>
          </div>
        </div>
        <div className="quick-commands-actions">
          <button
            type="button"
            className="quick-commands-icon-button"
            title="新建快捷指令"
            aria-label="新建快捷指令"
            onClick={onCreate}
          >
            <BookmarkPlus size={15} />
          </button>
          <button
            type="button"
            className="quick-commands-icon-button close"
            title="关闭快捷指令"
            aria-label="关闭快捷指令"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      <div className="quick-commands-search">
        <Search size={13} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索名称、命令或说明"
          spellCheck={false}
          autoComplete="off"
        />
      </div>

      <div className="quick-commands-body">
        {filtered.length === 0 ? (
          <div className="quick-commands-empty">
            <strong>{commands.length === 0 ? "还没有快捷指令" : "没有匹配的指令"}</strong>
            <p>可以新建常用命令，或在终端里选中文本后添加到这里。</p>
            <button type="button" className="btn btn-primary" onClick={onCreate}>
              <BookmarkPlus size={14} />
              新建指令
            </button>
          </div>
        ) : (
          filtered.map((item) => (
            <article key={item.id} className="quick-command-card">
              <div className="quick-command-copy">
                <strong>{item.name}</strong>
                <code>{item.command}</code>
                {item.description ? <p>{item.description}</p> : null}
              </div>
              <div className="quick-command-card-actions">
                <button
                  type="button"
                  className="quick-command-send"
                  disabled={!canSend}
                  title={canSend ? `发送「${item.name}」到当前终端` : "请先连接 SSH 会话"}
                  onClick={() => onSend(item)}
                >
                  <Play size={13} />
                  发送
                </button>
                <button
                  type="button"
                  className="quick-commands-icon-button"
                  title={`编辑「${item.name}」`}
                  aria-label={`编辑 ${item.name}`}
                  onClick={() => onEdit(item)}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  className="quick-commands-icon-button danger"
                  title={`删除「${item.name}」`}
                  aria-label={`删除 ${item.name}`}
                  onClick={() => onDelete(item)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </aside>
  );
}
