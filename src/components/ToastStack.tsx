import { X } from "lucide-react";
import TtyFace, { type TtyFaceMood } from "./TtyFace";

export interface ToastItem {
  id: number;
  message: string;
  tone: "info" | "success" | "error";
}

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

const TOAST_FACE: Record<ToastItem["tone"], TtyFaceMood> = {
  success: "cat",
  error: "error",
  info: "wink",
};

export default function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.tone}`} role="status">
          <span className="toast-icon">
            <TtyFace mood={TOAST_FACE[toast.tone]} size={30} alt="" />
          </span>
          <span className="toast-message">{toast.message}</span>
          <button
            type="button"
            className="toast-close"
            onClick={() => onDismiss(toast.id)}
            aria-label="关闭提示"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
