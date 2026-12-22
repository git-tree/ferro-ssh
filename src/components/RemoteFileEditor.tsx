import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { LoaderCircle, Save, X } from "lucide-react";
import * as api from "../lib/api";
import {
  base64ToBytes,
  bytesToBase64,
  countLines,
  decodeTextFile,
  defaultSaveLineEnding,
  encodeTextFile,
  lineEndingLabel,
  normalizeToLf,
  type LineEnding,
  type SaveLineEnding,
} from "../lib/textFileFormat";
import type { SftpEntry } from "../types";
import ConfirmDialog from "./ConfirmDialog";
import TtyFace from "./TtyFace";

interface RemoteFileEditorProps {
  connectionId: string;
  entry: SftpEntry;
  onClose: () => void;
  onSaved: () => void;
  onNotify: (message: string, tone?: "info" | "success" | "error") => void;
}

export default function RemoteFileEditor({
  connectionId,
  entry,
  onClose,
  onSaved,
  onNotify,
}: RemoteFileEditorProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [originalContent, setOriginalContent] = useState("");
  const [originalEnding, setOriginalEnding] = useState<LineEnding>("none");
  const [saveEnding, setSaveEnding] = useState<SaveLineEnding>("lf");
  const [hadBom, setHadBom] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const dirty =
    content !== originalContent ||
    saveEnding !== defaultSaveLineEnding(originalEnding) ||
    hadBom;
  const lineCount = countLines(content);
  const showGutter = lineCount <= 20000;
  const windowsLike = originalEnding === "crlf" || originalEnding === "mixed" || originalEnding === "cr";

  const statusText = useMemo(() => {
    const parts = [
      `${lineCount} 行`,
      "UTF-8",
      `当前保存为 ${lineEndingLabel(saveEnding)}`,
    ];
    if (dirty) parts.push("未保存");
    return parts.join(" · ");
  }, [dirty, lineCount, saveEnding]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await api.sftpReadFile(connectionId, entry.path);
        if (cancelled) return;
        const decoded = decodeTextFile(base64ToBytes(result.dataBase64));
        const normalized = normalizeToLf(decoded.text);
        setOriginalEnding(decoded.lineEnding);
        setHadBom(decoded.hadBom);
        setSaveEnding(defaultSaveLineEnding(decoded.lineEnding));
        setOriginalContent(normalized);
        setContent(normalized);
      } catch (loadError) {
        if (!cancelled) setError(api.errorMessage(loadError));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [connectionId, entry.path]);

  useEffect(() => {
    if (!loading && !error) textareaRef.current?.focus();
  }, [loading, error]);

  const requestClose = () => {
    if (saving) return;
    if (dirty && !error) {
      setConfirmClose(true);
      return;
    }
    onClose();
  };

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
        return;
      }
      if (event.key === "Escape" && !confirmClose) {
        event.preventDefault();
        requestClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
    // save/requestClose close over the latest editor state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmClose, content, dirty, error, saveEnding, saving]);

  const convertTo = (next: SaveLineEnding) => {
    setSaveEnding(next);
  };

  const save = async () => {
    if (loading || saving || error) return;
    setSaving(true);
    try {
      const encoded = encodeTextFile(content, saveEnding);
      await api.sftpWriteFile(connectionId, entry.path, bytesToBase64(encoded));
      setOriginalContent(content);
      setOriginalEnding(saveEnding);
      setHadBom(false);
      onSaved();
      onNotify(`已保存 ${entry.path}（${lineEndingLabel(saveEnding)}）`, "success");
    } catch (saveError) {
      onNotify(`保存失败：${api.errorMessage(saveError)}`, "error");
    } finally {
      setSaving(false);
    }
  };

  const onEditorKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Tab") return;
    event.preventDefault();
    const field = event.currentTarget;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const next = `${content.slice(0, start)}\t${content.slice(end)}`;
    setContent(next);
    requestAnimationFrame(() => {
      field.selectionStart = start + 1;
      field.selectionEnd = start + 1;
    });
  };

  return createPortal(
    <>
      <div
        className="remote-editor-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) requestClose();
        }}
      >
        <div
          className="remote-editor-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="remote-editor-title"
        >
          <div className="remote-editor-head">
            <div className="remote-editor-title">
              <strong id="remote-editor-title">{entry.name}</strong>
              <small title={entry.path}>{entry.path}</small>
            </div>
            <div className="remote-editor-head-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => convertTo("lf")}
                disabled={loading || saving || Boolean(error)}
                title="把换行改成 Linux LF，避免 Windows CRLF 导致 Shell 脚本无法执行"
              >
                转为 Linux 格式
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => convertTo("crlf")}
                disabled={loading || saving || Boolean(error)}
                title="把换行改成 Windows CRLF"
              >
                转为 Windows 格式
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void save()}
                disabled={loading || saving || Boolean(error) || !dirty}
              >
                {saving ? <LoaderCircle size={13} className="spin" /> : <Save size={13} />}
                {saving ? "保存中…" : "保存"}
              </button>
              <button
                type="button"
                className="modal-close"
                onClick={requestClose}
                disabled={saving}
                aria-label="关闭编辑器"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {!loading && !error && (windowsLike || hadBom) && (
            <div className="remote-editor-banner" role="status">
              {hadBom ? "检测到 UTF-8 BOM。" : null}
              {windowsLike
                ? `检测到 ${lineEndingLabel(originalEnding)}。Windows 换行或 BOM 可能导致 Shell 脚本无法执行，建议转为 Linux 格式后再保存。`
                : "保存时会去掉 BOM，避免影响脚本开头的解释器声明。"}
            </div>
          )}

          {loading && (
            <div className="remote-editor-state">
              <TtyFace mood="sleepy" size={36} alt="" />
              <span>正在通过 SSH 读取远程文件…</span>
            </div>
          )}

          {error && (
            <div className="remote-editor-state is-error" role="alert">
              <TtyFace mood="error" size={36} alt="" />
              <span>{error}</span>
            </div>
          )}

          {!loading && !error && (
            <div className="remote-editor-body">
              {showGutter && (
                <div className="remote-editor-gutter" ref={gutterRef} aria-hidden="true">
                  {Array.from({ length: lineCount }, (_, index) => (
                    <div key={index}>{index + 1}</div>
                  ))}
                </div>
              )}
              <textarea
                ref={textareaRef}
                className="remote-editor-textarea"
                value={content}
                spellCheck={false}
                wrap="off"
                onChange={(event) => setContent(event.target.value.replace(/\r\n/g, "\n").replace(/\r/g, "\n"))}
                onKeyDown={onEditorKeyDown}
                onScroll={(event) => {
                  if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop;
                }}
              />
            </div>
          )}

          <div className="remote-editor-foot">
            <span>{statusText}</span>
            <span>Ctrl+S 保存 · Esc 关闭</span>
          </div>
        </div>
      </div>

      {confirmClose && (
        <ConfirmDialog
          title="放弃未保存的修改？"
          description={`「${entry.name}」还有未保存的内容。关闭后这些修改会丢失。`}
          confirmLabel="放弃修改"
          tone="danger"
          onCancel={() => setConfirmClose(false)}
          onConfirm={async () => {
            setConfirmClose(false);
            onClose();
          }}
        />
      )}
    </>,
    document.body,
  );
}
