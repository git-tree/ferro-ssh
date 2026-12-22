import { useEffect, useState, type FormEvent } from "react";
import { Check, CircleAlert, Folder, FolderPlus, LoaderCircle, Palette, Pencil, X } from "lucide-react";
import { errorMessage } from "../lib/api";
import { FOLDER_COLORS, folderColorMeta, folderColorStyle } from "../lib/folderColors";
import type { Folder as FolderModel, FolderColor, FolderInput } from "../types";
import TtyFace from "./TtyFace";

interface FolderModalProps {
  mode: "create" | "edit";
  folder?: FolderModel;
  onClose: () => void;
  onSubmit: (input: FolderInput) => Promise<void>;
}

export default function FolderModal({ mode, folder, onClose, onSubmit }: FolderModalProps) {
  const [name, setName] = useState(folder?.name ?? "");
  const [color, setColor] = useState<FolderColor>(folder?.color ?? "mint");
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
    const trimmed = name.trim();
    if (!trimmed) {
      setError("请填写文件夹名称");
      return;
    }
    if (trimmed.length > 40) {
      setError("文件夹名称不能超过 40 个字符");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSubmit({ id: mode === "edit" ? folder?.id ?? null : null, name: trimmed, color });
    } catch (submitError) {
      setError(errorMessage(submitError));
      setSaving(false);
    }
  };

  const title = mode === "edit" ? "编辑文件夹" : "新建文件夹";
  const subtitle =
    mode === "edit" ? "修改文件夹名称和颜色" : "用文件夹整理不同项目或环境的 SSH 连接";

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="modal-card connection-modal folder-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="folder-modal-title"
      >
        <div className="modal-header">
          <div className="modal-header-icon">{mode === "edit" ? <Pencil size={19} /> : <FolderPlus size={20} />}</div>
          <div className="modal-header-copy">
            <h2 id="folder-modal-title">{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} disabled={saving} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <form className="modal-form" onSubmit={submit} noValidate>
          <div className="modal-body">
            <div className="field">
              <label htmlFor="folder-name">文件夹名称</label>
              <input
                id="folder-name"
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="例如：生产环境、个人项目、测试集群"
                maxLength={40}
                autoComplete="off"
                spellCheck={false}
                autoFocus
                disabled={saving}
              />
              <span className="field-hint">点击左侧文件夹会在主界面展示这个文件夹中的 SSH 连接</span>
            </div>

            <div className="field">
              <label>文件夹颜色</label>
              <div className="folder-color-grid" role="radiogroup" aria-label="文件夹颜色">
                {FOLDER_COLORS.map((item) => {
                  const active = color === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      aria-label={`${item.label}色`}
                      className={`folder-color-option ${active ? "active" : ""}`}
                      style={folderColorStyle(item.key)}
                      onClick={() => setColor(item.key)}
                      disabled={saving}
                    >
                      <span className="color-dot">{active && <Check size={13} strokeWidth={3} />}</span>
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
              <label className="folder-custom-color">
                <input
                  type="color"
                  value={folderColorMeta(color).hex}
                  onChange={(event) => setColor(event.target.value)}
                  disabled={saving}
                  aria-label="自定义文件夹颜色"
                />
                <span className="folder-custom-color-icon">
                  <Palette size={15} />
                </span>
                <span className="folder-custom-color-copy">
                  <strong>自定义颜色</strong>
                  <small>用取色器选择任意颜色</small>
                </span>
                <code>{folderColorMeta(color).hex}</code>
              </label>
            </div>

            <div className="folder-preview" style={folderColorStyle(color)}>
              <span className="folder-preview-icon">
                <Folder size={22} fill="currentColor" strokeWidth={1.5} />
              </span>
              <span className="folder-preview-copy">
                <strong>{name.trim() || "文件夹预览"}</strong>
                <small>SSH 文件夹 · 可以容纳多个连接</small>
              </span>
            </div>
          </div>

          <div className="modal-footer">
            {error && (
              <div className="form-error" role="alert">
          <TtyFace mood="error" size={19} alt="" />
                <span>{error}</span>
              </div>
            )}
            <div className="modal-footer-actions">
              <button type="button" className="btn btn-text" onClick={onClose} disabled={saving}>
                取消
              </button>
              <div className="modal-footer-spacer" />
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? <LoaderCircle size={15} className="spin" /> : <FolderPlus size={15} />}
                {saving ? "保存中…" : mode === "edit" ? "保存修改" : "创建文件夹"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
