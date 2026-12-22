import { Download, X } from "lucide-react";

interface UpdateBannerProps {
  version: string;
  onOpen: () => void;
  onDismiss: () => void;
}

export default function UpdateBanner({ version, onOpen, onDismiss }: UpdateBannerProps) {
  return (
    <div className="update-banner" role="status">
      <Download size={14} />
      <span>
        发现新版本 <strong>v{version}</strong>，可以立即升级。
      </span>
      <button type="button" className="update-banner-action" onClick={onOpen}>
        查看更新
      </button>
      <button
        type="button"
        className="update-banner-close"
        onClick={onDismiss}
        aria-label="稍后提醒"
        title="稍后提醒"
      >
        <X size={13} />
      </button>
    </div>
  );
}
