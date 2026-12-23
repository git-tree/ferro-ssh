import { useEffect, useState, type ReactNode } from "react";
import { LoaderCircle, X } from "lucide-react";
import TtyFace from "./TtyFace";

interface ConfirmDialogProps {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  busyLabel?: string;
  tone?: "danger" | "primary";
  extra?: ReactNode;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export default function ConfirmDialog({
  title,
  description,
  confirmLabel,
  busyLabel = "处理中…",
  tone = "primary",
  extra,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [busy, onCancel]);

  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop confirm-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div className="modal-card confirm-modal" role="alertdialog" aria-modal="true">
        <div className="confirm-top">
          <div className={`confirm-icon with-face ${tone}`}>
            <TtyFace mood={tone === "danger" ? "error" : "confused"} size={38} alt="" />
          </div>
          <div className="confirm-copy">
            <h2>{title}</h2>
            <div className="confirm-description">{description}</div>
            {extra}
          </div>
          <button type="button" className="modal-close" onClick={onCancel} disabled={busy} aria-label="关闭">
            <X size={18} />
          </button>
        </div>
        <div className="confirm-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            取消
          </button>
          <button
            type="button"
            className={`btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`}
            onClick={() => void confirm()}
            disabled={busy}
          >
            {busy ? <LoaderCircle size={15} className="spin" /> : null}
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
