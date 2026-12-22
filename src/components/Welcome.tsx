import {
  ArrowRight,
  Fingerprint,
  LockKeyhole,
  Plus,
  Server,
  ShieldCheck,
  Terminal,
  X,
  Zap,
} from "lucide-react";
import type { Connection } from "../types";

interface WelcomeProps {
  connections: Connection[];
  loading: boolean;
  onNew: () => void;
  onConnect: (connection: Connection) => void;
  onClose: () => void;
}

const TONES = ["mint", "blue", "violet", "amber", "rose"];

function toneFor(value: string): string {
  let hash = 0;
  for (const char of value) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return TONES[hash % TONES.length];
}

function focusQuickConnect() {
  document.getElementById("quick-connect-input")?.focus();
}

export default function Welcome({ connections, loading, onNew, onConnect, onClose }: WelcomeProps) {
  const recent = [...connections].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3);

  return (
    <div className="welcome">
      <div className="welcome-backdrop" aria-hidden="true">
        <div className="welcome-glow welcome-glow-one" />
        <div className="welcome-glow welcome-glow-two" />
      </div>
      <button
        type="button"
        className="welcome-close"
        onClick={onClose}
        title="关闭首页"
        aria-label="关闭首页"
      >
        <X size={16} />
      </button>

      <div className="welcome-inner">
        <div className="welcome-hero">
          <div className="hero-copy">
            <div className="hero-eyebrow">
              <span className="hero-eyebrow-dot" />
              SSH WORKSPACE
            </div>
            <h1>
              连接到你的
              <br />
              <span className="hero-gradient">每一台服务器。</span>
            </h1>
            <p className="hero-lead">
              保存常用 SSH 连接，在流畅、安全的远程终端里完成工作。
              <br />
              Ferro SSH 把连接管理与终端体验放进同一个简洁的工作台。
            </p>
            <div className="hero-actions">
              <button type="button" className="btn btn-primary btn-lg" onClick={onNew}>
                <Plus size={18} strokeWidth={2.3} />
                新建连接
              </button>
              <button type="button" className="btn btn-ghost btn-lg" onClick={focusQuickConnect}>
                <Terminal size={17} />
                输入 ssh 快速连接
              </button>
            </div>
            <div className="hero-features">
              <div className="hero-feature">
                <div className="hero-feature-icon">
                  <Fingerprint size={16} />
                </div>
                <div>
                  <strong>主机指纹校验</strong>
                  <span>首次连接时确认服务器身份</span>
                </div>
              </div>
              <div className="hero-feature">
                <div className="hero-feature-icon">
                  <ShieldCheck size={16} />
                </div>
                <div>
                  <strong>安全凭据存储</strong>
                  <span>密码交由系统凭据管理器保管</span>
                </div>
              </div>
              <div className="hero-feature">
                <div className="hero-feature-icon">
                  <Zap size={16} />
                </div>
                <div>
                  <strong>原生 SSH 引擎</strong>
                  <span>Rust 驱动，支持密码与私钥认证</span>
                </div>
              </div>
            </div>
          </div>

          <div className="hero-visual" aria-hidden="true">
            <div className="visual-orbit orbit-one" />
            <div className="visual-orbit orbit-two" />
            <div className="mock-window">
              <div className="mock-window-bar">
                <div className="mock-window-dots">
                  <span className="dot-red" />
                  <span className="dot-amber" />
                  <span className="dot-green" />
                </div>
                <div className="mock-window-title">
                  <LockKeyhole size={11} />
                  <span>root@prod-server — Ferro SSH</span>
                </div>
                <div className="mock-window-badge">CONNECTED</div>
              </div>
              <div className="mock-terminal">
                <div className="mock-line">
                  <span className="m-prompt">ferro</span>
                  <span className="m-dim"> ~ </span>
                  <span className="m-symbol">$</span>
                  <span className="m-command"> ssh root@prod-server</span>
                </div>
                <div className="mock-line m-dim">Welcome to Ubuntu 24.04.1 LTS</div>
                <div className="mock-line m-gap">&nbsp;</div>
                <div className="mock-line">
                  <span className="m-user">root@prod-server</span>
                  <span className="m-dim">:</span>
                  <span className="m-path">~</span>
                  <span className="m-symbol">#</span>
                  <span className="m-command"> uname -sr</span>
                </div>
                <div className="mock-line">Linux 6.8.0-generic</div>
                <div className="mock-line">
                  <span className="m-user">root@prod-server</span>
                  <span className="m-dim">:</span>
                  <span className="m-path">~</span>
                  <span className="m-symbol">#</span>
                  <span className="m-command"> systemctl status nginx</span>
                </div>
                <div className="mock-line">
                  <span className="m-green">●</span>
                  <span className="m-light"> nginx.service</span>
                  <span className="m-dim"> - A high performance web server</span>
                </div>
                <div className="mock-line">
                  <span className="m-dim">   Active: </span>
                  <span className="m-green">active (running)</span>
                </div>
                <div className="mock-line">
                  <span className="m-user">root@prod-server</span>
                  <span className="m-dim">:</span>
                  <span className="m-path">~</span>
                  <span className="m-symbol">#</span>
                  <span className="mock-cursor" />
                </div>
              </div>
              <div className="mock-statusbar">
                <div>
                  <span className="mock-status-dot" />
                  加密会话
                </div>
                <div>UTF-8</div>
                <div>xterm-256color</div>
                <div className="mock-status-right">Rust SSH</div>
              </div>
            </div>
            <div className="floating-chip chip-encrypted">
              <span className="chip-icon">
                <LockKeyhole size={13} />
              </span>
              <div>
                <strong>传输全程加密</strong>
                <span>SSH2 protocol</span>
              </div>
            </div>
            <div className="floating-chip chip-keys">
              <span className="chip-icon alt">
                <ShieldCheck size={13} />
              </span>
              <div>
                <strong>凭据已保护</strong>
                <span>系统级安全存储</span>
              </div>
            </div>
          </div>
        </div>

        {!loading && recent.length > 0 && (
          <section className="recent-section">
            <div className="recent-heading">
              <div>
                <span className="recent-title">最近连接</span>
                <span className="recent-subtitle">点击即可恢复一个新的终端会话</span>
              </div>
              <div className="recent-count">{connections.length} 个连接</div>
            </div>
            <div className="recent-grid">
              {recent.map((connection) => (
                <button
                  type="button"
                  key={connection.id}
                  className="recent-card"
                  onClick={() => onConnect(connection)}
                  title={`连接到 ${connection.username}@${connection.host}`}
                >
                  <span className={`recent-icon tone-${toneFor(connection.name || connection.host)}`}>
                    <Server size={17} />
                  </span>
                  <span className="recent-copy">
                    <span className="recent-name">{connection.name}</span>
                    <span className="recent-address">
                      {connection.username}@{connection.host}
                      {connection.port !== 22 ? `:${connection.port}` : ""}
                    </span>
                  </span>
                  <span className="recent-arrow">
                    <ArrowRight size={15} />
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="welcome-shortcut">
          <kbd>Enter</kbd>
          <span>在左侧输入 ssh 命令后可直接发起连接</span>
        </div>
      </div>
    </div>
  );
}
