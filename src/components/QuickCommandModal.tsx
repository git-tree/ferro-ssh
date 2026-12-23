import { useEffect, useState, type FormEvent } from "react";
import { BookmarkPlus, LoaderCircle, Pencil, X } from "lucide-react";
import {
  QUICK_COMMAND_COMMAND_MAX,
  QUICK_COMMAND_DESCRIPTION_MAX,
  QUICK_COMMAND_NAME_MAX,
  suggestQuickCommandName,
  validateQuickCommandInput,
  type QuickCommand,
  type QuickCommandInput,
} from "../lib/quickCommands";

interface QuickCommandModalProps {
  mode: "create" | "edit";
  command?: QuickCommand | null;
  initialCommand?: string;
  onClose: () => void;
  onSubmit: (input: QuickCommandInput) => Promise<void> | void;
}

export default function QuickCommandModal({
  mode,
  command,
  initialCommand = "",
  onClose,
  onSubmit,
}: QuickCommandModalProps) {
  const seedCommand = command?.command ?? initialCommand;
  const [name, setName] = useState(command?.name ?? suggestQuickCommandName(seedCommand));
  const [value, setValue] = useState(seedCommand);
  const [description, setDescription] = useState(command?.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose, saving]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const input: QuickCommandInput = {
      id: mode === "edit" ? command?.id ?? null : null,
      name,
      command: value,
      description,
    };
    const validationError = validateQuickCommandInput(input);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSubmit(input);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "保存失败");
      setSaving(false);
    }
  };

  const title = mode === "edit" ? "编辑快捷指令" : "添加到快捷指令";
  const subtitle =
    mode === "edit"
      ? "修改名称、实际命令和作用说明"
      : "给这条命令起个好记的名字，并写一句作用说明";

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="modal-card connection-modal quick-command-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-command-modal-title"
      >
        <div className="modal-header">
          <div className="modal-header-icon">
            {mode === "edit" ? <Pencil size={19} /> : <BookmarkPlus size={20} />}
          </div>
          <div className="modal-header-copy">
            <h2 id="quick-command-modal-title">{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} disabled={saving} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <form className="modal-form" onSubmit={submit} noValidate>
          <div className="modal-body">
            <div className="field">
              <label htmlFor="quick-command-name">指令名称</label>
              <input
                id="quick-command-name"
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="例如：查看时间"
                maxLength={QUICK_COMMAND_NAME_MAX}
                autoComplete="off"
                spellCheck={false}
                autoFocus
                disabled={saving}
              />
            </div>
            <div className="field">
              <label htmlFor="quick-command-value">实际命令</label>
              <textarea
                id="quick-command-value"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                placeholder="例如：date"
                maxLength={QUICK_COMMAND_COMMAND_MAX}
                spellCheck={false}
                disabled={saving}
                rows={3}
              />
              <span className="field-hint">发送时会自动回车执行。多行命令会按行依次送出。</span>
            </div>
            <div className="field">
              <label htmlFor="quick-command-description">
                作用说明 <span className="label-optional">可选</span>
              </label>
              <input
                id="quick-command-description"
                type="text"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="例如：显示服务器当前日期和时间"
                maxLength={QUICK_COMMAND_DESCRIPTION_MAX}
                autoComplete="off"
                disabled={saving}
              />
            </div>
          </div>

          <div className="modal-footer">
            {error && (
              <div className="form-error" role="alert">
                <span>{error}</span>
              </div>
            )}
            <div className="modal-footer-actions">
              <button type="button" className="btn btn-text" onClick={onClose} disabled={saving}>
                取消
              </button>
              <div className="modal-footer-spacer" />
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? <LoaderCircle size={15} className="spin" /> : <BookmarkPlus size={15} />}
                {saving ? "保存中…" : mode === "edit" ? "保存修改" : "保存指令"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
