import TtyFace, { type TtyFaceMood } from "./TtyFace";
import type { SessionStatus } from "../types";

interface StatusIconProps {
  status: SessionStatus;
  size?: number;
  className?: string;
}

const STATUS_FACE: Record<SessionStatus, TtyFaceMood> = {
  connecting: "sleepy",
  connected: "happy",
  error: "error",
  disconnected: "idle",
};

/**
 * TTY Faces status marker: sleepy while connecting, happy when connected,
 * red error face on failure and the quiet idle face when disconnected.
 */
export default function StatusIcon({ status, size = 18, className = "" }: StatusIconProps) {
  return (
    <TtyFace
      mood={STATUS_FACE[status]}
      size={size}
      className={`status-icon status-icon-${status} tty-status-icon ${className}`}
      alt=""
    />
  );
}
