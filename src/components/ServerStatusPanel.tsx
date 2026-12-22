import { useEffect, useState } from "react";
import {
  Activity,
  Clock3,
  Cpu,
  HardDrive,
  LoaderCircle,
  MemoryStick,
  RefreshCw,
  Server,
  TriangleAlert,
  X,
} from "lucide-react";
import * as api from "../lib/api";
import type { ServerStatus } from "../types";

interface ServerStatusPanelProps {
  connectionId: string | null;
  connectionName: string | null;
  connectionHost: string | null;
  connected: boolean;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** index;
  return `${value >= 100 || index === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "刚刚启动";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days} 天 ${hours} 小时`;
  if (hours > 0) return `${hours} 小时 ${minutes} 分`;
  return `${Math.max(1, minutes)} 分钟`;
}

function usageTone(percent: number): string {
  if (percent >= 85) return "is-critical";
  if (percent >= 70) return "is-warn";
  return "";
}

function fmtPercent(value: number): string {
  return `${Math.max(0, Math.min(100, value)).toFixed(1)}%`;
}

export default function ServerStatusPanel({
  connectionId,
  connectionName,
  connectionHost,
  connected,
  onClose,
}: ServerStatusPanelProps) {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  useEffect(() => {
    setStatus(null);
    setError(null);
    if (!connected || !connectionId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    let timer = 0;
    let inFlight = false;
    setLoading(true);

    const load = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const next = await api.getServerStatus(connectionId);
        if (!cancelled) {
          setStatus(next);
          setError(null);
        }
      } catch (cause) {
        if (!cancelled) setError(api.errorMessage(cause));
      } finally {
        inFlight = false;
        if (!cancelled) {
          setLoading(false);
          timer = window.setTimeout(() => void load(), 5000);
        }
      }
    };
    void load();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        window.clearTimeout(timer);
        void load();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [connectionId, connected, refreshNonce]);

  const refresh = () => setRefreshNonce((value) => value + 1);
  const busy = loading && !status;

  return (
    <aside className="server-status-panel" aria-label="服务器状态">
      <header className="server-status-head">
        <div className="server-status-title">
          <span className="server-status-title-icon">
            <Activity size={17} />
          </span>
          <div>
            <strong>服务器状态</strong>
            <small>
              {connected && connectionName
                ? `${connectionName}${connectionHost ? ` · ${connectionHost}` : ""}`
                : "等待 SSH 会话连接"}
            </small>
          </div>
        </div>
        <div className="server-status-actions">
          <button
            type="button"
            className="server-status-icon-button"
            title="立即刷新服务器状态"
            aria-label="立即刷新服务器状态"
            onClick={refresh}
            disabled={!connected || loading}
          >
            <RefreshCw size={14} className={loading ? "spin" : undefined} />
          </button>
          <button
            type="button"
            className="server-status-icon-button close"
            title="关闭服务器状态"
            aria-label="关闭服务器状态"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      <div className="server-status-body">
        {!connected || !connectionId ? (
          <div className="server-status-empty">
            <span className="server-status-empty-icon">
              <Server size={28} />
            </span>
            <strong>连接服务器后查看实时状态</strong>
            <p>保持 SSH 会话连接，这里会显示 CPU、内存、磁盘分区与占用最高的进程。</p>
          </div>
        ) : busy ? (
          <div className="server-status-empty">
            <LoaderCircle size={24} className="spin" />
            <strong>正在读取服务器状态…</strong>
            <p>通过已保存的连接凭据执行只读采集命令。</p>
          </div>
        ) : error && !status ? (
          <div className="server-status-empty server-status-error">
            <span className="server-status-empty-icon">
              <TriangleAlert size={25} />
            </span>
            <strong>暂时无法读取服务器状态</strong>
            <p>{error}</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={refresh}>
              <RefreshCw size={13} />
              重试
            </button>
          </div>
        ) : status ? (
          <>
            {error && (
              <div className="server-status-warning">
                <TriangleAlert size={13} />
                <span>刷新失败，显示的是上次数据：{error}</span>
              </div>
            )}
            <div className="status-host-line">
              <span className="status-host-icon">
                <Server size={15} />
              </span>
              <div className="status-host-copy">
                <strong>{status.hostname}</strong>
                <span>{status.kernel || "系统信息不可用"}</span>
              </div>
              <span className="status-live-pill">
                <i />
                在线
              </span>
            </div>

            <div className="status-host-meta">
              <span>
                <Clock3 size={11} />
                已运行 {formatUptime(status.uptimeSeconds)}
              </span>
              <span>Load {status.loadAverage.map((value) => value.toFixed(2)).join(" / ")}</span>
            </div>

            <section className={`status-card status-cpu ${usageTone(status.cpuUsagePercent)}`}>
              <div className="status-card-head">
                <span className="status-card-label">
                  <Cpu size={14} />
                  CPU
                </span>
                <strong className="status-card-value">{fmtPercent(status.cpuUsagePercent)}</strong>
              </div>
              <div className="status-meter" role="meter" aria-label="CPU 使用率" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(status.cpuUsagePercent)}>
                <span style={{ width: `${Math.max(1, Math.min(100, status.cpuUsagePercent))}%` }} />
              </div>
              <div className="status-card-facts">
                <span>{status.cpuCores || "—"} 核</span>
                <span>{status.cpuModel ? status.cpuModel.slice(0, 34) : "处理器型号不可用"}</span>
              </div>
            </section>

            <section className={`status-card status-memory ${usageTone(status.memory.usagePercent)}`}>
              <div className="status-card-head">
                <span className="status-card-label">
                  <MemoryStick size={14} />
                  内存
                </span>
                <strong className="status-card-value">{fmtPercent(status.memory.usagePercent)}</strong>
              </div>
              <div className="status-meter" role="meter" aria-label="内存使用率" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(status.memory.usagePercent)}>
                <span style={{ width: `${Math.max(1, Math.min(100, status.memory.usagePercent))}%` }} />
              </div>
              <div className="status-card-facts">
                <span>已用 {formatBytes(status.memory.usedBytes)}</span>
                <span>共 {formatBytes(status.memory.totalBytes)}</span>
                <span>可用 {formatBytes(status.memory.availableBytes)}</span>
              </div>
              <div className="status-swap">
                <span>Swap</span>
                {status.memory.swapTotalBytes > 0 ? (
                  <>
                    <div className="status-meter status-meter-thin">
                      <span style={{ width: `${Math.max(1, Math.min(100, status.memory.swapUsagePercent))}%` }} />
                    </div>
                    <small>{formatBytes(status.memory.swapUsedBytes)} / {formatBytes(status.memory.swapTotalBytes)}</small>
                  </>
                ) : (
                  <small>未启用</small>
                )}
              </div>
            </section>

            <section className="status-card status-disks">
              <div className="status-card-head">
                <span className="status-card-label">
                  <HardDrive size={14} />
                  磁盘分区
                </span>
                <span className="status-card-count">{status.disks.length} 个挂载点</span>
              </div>
              {status.disks.length === 0 ? (
                <p className="status-inline-empty">没有读取到真实磁盘分区。</p>
              ) : (
                <div className="status-disk-list">
                  {status.disks.map((disk) => (
                    <div className={`status-disk-row ${usageTone(disk.usagePercent)}`} key={`${disk.filesystem}:${disk.mountPoint}`} title={`${disk.filesystem} → ${disk.mountPoint}`}>
                      <div className="status-disk-head">
                        <strong>{disk.mountPoint}</strong>
                        <span>{fmtPercent(disk.usagePercent)}</span>
                      </div>
                      <div className="status-meter status-meter-thin">
                        <span style={{ width: `${Math.max(1, Math.min(100, disk.usagePercent))}%` }} />
                      </div>
                      <div className="status-disk-meta">
                        <span className="status-disk-device">{disk.filesystem}</span>
                        <span>已用 {formatBytes(disk.usedBytes)} / {formatBytes(disk.totalBytes)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="status-card status-processes">
              <div className="status-card-head">
                <span className="status-card-label">
                  <Activity size={14} />
                  进程
                </span>
                <span className="status-card-count">按 CPU 占用排序</span>
              </div>
              {status.processes.length === 0 ? (
                <p className="status-inline-empty">没有读取到进程列表。</p>
              ) : (
                <div className="status-process-table" role="table" aria-label="占用 CPU 最高的进程">
                  <div className="status-process-row status-process-header" role="row">
                    <span>PID</span>
                    <span>进程 / 用户</span>
                    <span>CPU</span>
                    <span>内存</span>
                  </div>
                  {status.processes.map((process) => (
                    <div
                      className="status-process-row"
                      role="row"
                      key={process.pid}
                      title={`${process.command}\nPID ${process.pid} · 用户 ${process.user} · RSS ${formatBytes(process.rssKb * 1024)}`}
                    >
                      <span className="status-process-pid">{process.pid}</span>
                      <span className="status-process-name">
                        <strong>{process.name}</strong>
                        <small>{process.user}</small>
                      </span>
                      <span className="status-process-cpu">{process.cpuPercent.toFixed(1)}%</span>
                      <span>{process.memoryPercent.toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {status.warnings.length > 0 && (
              <div className="server-status-warning">
                <TriangleAlert size={13} />
                <div>
                  {status.warnings.map((warning, index) => (
                    <p key={`${index}-${warning}`}>{warning}</p>
                  ))}
                </div>
              </div>
            )}

            <div className="status-updated">
              <span>更新于 {new Date(status.collectedAt).toLocaleTimeString("zh-CN", { hour12: false })}</span>
              <span>· 每 5 秒自动刷新</span>
            </div>
          </>
        ) : null}
      </div>
    </aside>
  );
}
