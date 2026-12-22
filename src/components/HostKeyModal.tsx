import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Fingerprint,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import type { HostKeyRequest } from "../types";
import TtyFace from "./TtyFace";

interface HostKeyModalProps {
  request: HostKeyRequest;
  onRespond: (accept: boolean) => Promise<void>;
}

export default function HostKeyModal({ request, onRespond }: HostKeyModalProps) {
  const [responding, setResponding] = useState<"accept" | "reject" | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !responding) {
        event.preventDefault();
        setResponding("reject");
        void onRespond(false).finally(() => setResponding(null));
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onRespond, responding]);

  const respond = async (accept: boolean) => {
    if (responding) return;
    setResponding(accept ? "accept" : "reject");
    try {
      await onRespond(accept);
    } finally {
      setResponding(null);
    }
  };

  const copyFingerprint = async () => {
    try {
      await navigator.clipboard.writeText(request.fingerprint);
      setCopied(true);
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable; the fingerprint is still selectable text.
    }
  };

  const changed = request.changed;

  return (
    <div className="modal-backdrop hostkey-backdrop">
      <div
        className={`modal-card hostkey-modal ${changed ? "is-changed" : ""}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="hostkey-title"
        aria-describedby="hostkey-description"
      >
        <div className="hostkey-hero">
          <div className={`hostkey-icon with-face ${changed ? "is-changed" : ""}`}>
            <TtyFace mood={changed ? "error" : "wow"} size={46} alt="" />
          </div>
          <div>
            <div className="hostkey-eyebrow">{changed ? "SECURITY WARNING" : "HOST KEY VERIFICATION"}</div>
            <h2 id="hostkey-title">{changed ? "服务器主机密钥已变化" : "确认服务器身份"}</h2>
            <p id="hostkey-description">
              {changed
                ? "这台服务器返回的主机密钥与上次记录不一致。服务器重装、更换密钥或使用负载均衡时可能出现此情况；但也可能是中间人攻击。"
                : "这是你第一次通过 Ferro SSH 连接这台服务器。请核对下面的主机指纹是否与服务器管理员提供的一致。"}
            </p>
          </div>
        </div>

        <div className="hostkey-target">
          <div>
            <span className="hostkey-label">目标服务器</span>
            <strong>
              {request.host}
              <span className="hostkey-port">:{request.port}</span>
            </strong>
          </div>
          <div className="hostkey-algo">
            <span className="hostkey-label">密钥算法</span>
            <code>{request.algorithm}</code>
          </div>
        </div>

        {changed && request.previousFingerprint && (
          <div className="fingerprint-block previous">
            <div className="fingerprint-heading">
              <span className="fp-dot old" />
              之前记录的指纹
            </div>
            <code>{request.previousFingerprint}</code>
          </div>
        )}

        <div className={`fingerprint-block ${changed ? "current changed" : "current"}`}>
          <div className="fingerprint-heading">
            <Fingerprint size={14} />
            {changed ? "服务器现在返回的指纹" : "SHA256 主机指纹"}
            <button type="button" className="copy-fingerprint" onClick={() => void copyFingerprint()}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? "已复制" : "复制"}
            </button>
          </div>
          <code>{request.fingerprint}</code>
        </div>

        {changed ? (
          <div className="hostkey-warning">
            <TtyFace mood="error" size={19} alt="" />
            <span>
              如果你没有预期服务器密钥发生变化，请不要继续。继续连接会信任新密钥并替换本机保存的旧记录。
            </span>
          </div>
        ) : (
          <div className="hostkey-footnote">
            <ShieldCheck size={14} />
            <span>确认后，指纹将保存在本机；下次连接会自动校验，不匹配时会中止并提醒。</span>
          </div>
        )}

        <div className="hostkey-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void respond(false)}
            disabled={responding !== null}
          >
            {responding === "reject" ? <LoaderCircle size={15} className="spin" /> : null}
            {changed ? "取消并断开" : "取消连接"}
          </button>
          <button
            type="button"
            className={`btn ${changed ? "btn-danger" : "btn-primary"}`}
            onClick={() => void respond(true)}
            disabled={responding !== null}
          >
            {responding === "accept" ? <LoaderCircle size={15} className="spin" /> : <ShieldCheck size={15} />}
            {changed ? "仍然信任新密钥并继续" : "信任并继续连接"}
          </button>
        </div>
      </div>
    </div>
  );
}
