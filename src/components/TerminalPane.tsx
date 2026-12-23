import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { FitAddon } from "@xterm/addon-fit";
import { WebglAddon } from "@xterm/addon-webgl";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { ChevronDown, ChevronUp, RefreshCw, Search, X } from "lucide-react";
import * as api from "../lib/api";
import type { TerminalHighlightRule } from "../lib/terminalHighlight";
import { TerminalOutputHighlighter } from "../lib/terminalHighlighter";
import { registerTerminalSnapshot } from "../lib/terminalRegistry";
import { parseOsc7Path } from "../lib/terminalCwd";
import { findInTerminal } from "../lib/terminalSearch";
import { terminalXtermTheme, type TerminalPalette } from "../lib/terminalThemes";
import TerminalContextMenu, { type TerminalSplitDirection } from "./TerminalContextMenu";
import TerminalSelectionMenu from "./TerminalSelectionMenu";
import TtyFace from "./TtyFace";
import type {
  DataEvent,
  ExitEvent,
  SessionStatus,
  StatusEvent,
  TabInfo,
} from "../types";

interface TerminalPaneProps {
  tab: TabInfo;
  /** Whether this terminal is currently visible (a normal tab or a visible grid tile). */
  active: boolean;
  /** Whether this terminal owns keyboard focus. Defaults to active for single-tab usage. */
  focused?: boolean;
  palette: TerminalPalette;
  /** Set < 1 when the global background image should show through the terminal. */
  terminalBackgroundAlpha?: number;
  highlightRules: TerminalHighlightRule[];
  onStatus: (sessionId: string, status: SessionStatus, message: string) => void;
  onClose: (sessionId: string) => void;
  onReconnect: (tab: TabInfo) => void;
  broadcastEnabled: boolean;
  broadcastTargetIds: string[];
  onInput?: (data: string) => void;
  onCwdReported?: (sessionId: string, path: string) => void;
  splitActive?: boolean;
  onSplit?: (direction: TerminalSplitDirection) => void;
  onUnsplit?: () => void;
  onAddQuickCommand?: (command: string) => void;
}

const TERMINAL_FONT =
  '"JetBrains Mono", "Cascadia Mono", "Cascadia Code", "SFMono-Regular", Consolas, "Liberation Mono", "Microsoft YaHei Mono", monospace';

function fallbackCopy(text: string) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  textarea.setAttribute("readonly", "");
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand("copy");
  } catch {
    // The selection can still be copied manually by the user.
  }
  document.body.removeChild(textarea);
}

function sanitizeInline(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
}

export default function TerminalPane({
  tab,
  active,
  focused,
  palette,
  terminalBackgroundAlpha = 1,
  highlightRules,
  onStatus,
  onClose,
  onReconnect,
  broadcastEnabled,
  broadcastTargetIds,
  onInput,
  onCwdReported,
  splitActive = false,
  onSplit,
  onUnsplit,
  onAddQuickCommand,
}: TerminalPaneProps) {
  const isFocused = focused ?? active;
  const hostRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const readyRef = useRef(false);
  const activeRef = useRef(active);
  const disposedRef = useRef(false);
  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;
  const broadcastEnabledRef = useRef(broadcastEnabled);
  broadcastEnabledRef.current = broadcastEnabled;
  const broadcastTargetIdsRef = useRef(broadcastTargetIds);
  broadcastTargetIdsRef.current = broadcastTargetIds;
  const onInputRef = useRef(onInput);
  onInputRef.current = onInput;
  const onCwdReportedRef = useRef(onCwdReported);
  onCwdReportedRef.current = onCwdReported;
  const focusedRef = useRef(isFocused);
  focusedRef.current = isFocused;
  const paletteRef = useRef(palette);
  paletteRef.current = palette;
  const highlightRulesRef = useRef(highlightRules);
  highlightRulesRef.current = highlightRules;
  const highlighterRef = useRef<TerminalOutputHighlighter | null>(null);

  const [phase, setPhase] = useState<SessionStatus>(tab.status);
  const [localError, setLocalError] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [selectionMenu, setSelectionMenu] = useState<{ x: number; y: number } | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findMiss, setFindMiss] = useState(false);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const copySelection = useCallback(async () => {
    const terminal = terminalRef.current;
    if (!terminal || !terminal.hasSelection()) return false;
    const selection = terminal.getSelection();
    if (!selection) return false;
    try {
      await navigator.clipboard.writeText(selection);
    } catch {
      fallbackCopy(selection);
    }
    terminal.clearSelection();
    return true;
  }, []);

  const pasteClipboard = useCallback(async () => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    try {
      const text = await navigator.clipboard.readText();
      if (text) terminal.paste(text);
    } catch {
      // Ctrl+V is still handled natively by xterm through its hidden textarea.
    }
  }, []);

  const handleContextMenu = (event: MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectionMenu(null);
    setContextMenu({ x: event.clientX, y: event.clientY });
  };

  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  const closeSelectionMenu = useCallback(() => setSelectionMenu(null), []);

  const selectedCommandText = useCallback(() => {
    const terminal = terminalRef.current;
    if (!terminal?.hasSelection()) return "";
    return terminal.getSelection().replace(/\r\n/g, "\n").trim();
  }, []);

  const requestAddQuickCommand = useCallback(() => {
    const command = selectedCommandText();
    setContextMenu(null);
    setSelectionMenu(null);
    if (!command) return;
    onAddQuickCommand?.(command);
  }, [onAddQuickCommand, selectedCommandText]);

  const handleMouseUp = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const { clientX, clientY } = event;
    window.setTimeout(() => {
      const command = selectedCommandText();
      if (!command) {
        setSelectionMenu(null);
        return;
      }
      setContextMenu(null);
      setSelectionMenu({ x: clientX, y: clientY });
    }, 0);
  };

  const openFind = useCallback(() => {
    setContextMenu(null);
    setFindOpen(true);
    setFindMiss(false);
    window.setTimeout(() => findInputRef.current?.focus(), 20);
  }, []);

  const runFind = useCallback((reverse = false) => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    const found = findInTerminal(terminal, findQuery, reverse);
    setFindMiss(!found && findQuery.trim().length > 0);
  }, [findQuery]);

  const clearScreen = useCallback(() => {
    setContextMenu(null);
    if (phaseRef.current !== "connected") return;
    void api.writeSession(tab.id, "\x0c").catch(() => undefined);
    terminalRef.current?.focus();
  }, [tab.id]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let unlisteners: UnlistenFn[] = [];
    let dataSubscription: { dispose: () => void } | null = null;
    let resizeSubscription: { dispose: () => void } | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let fitFrame = 0;
    let disposed = false;

    disposedRef.current = false;
    readyRef.current = false;
    setPhase("connecting");
    setLocalError(null);

    const terminal = new Terminal({
      allowTransparency: true,
      allowProposedApi: true,
      altClickMovesCursor: false,
      cursorBlink: true,
      cursorStyle: "bar",
      cursorWidth: 2,
      drawBoldTextInBrightColors: true,
      fontFamily: TERMINAL_FONT,
      fontSize: 14,
      fontWeight: "400",
      fontWeightBold: "600",
      letterSpacing: 0,
      lineHeight: 1.32,
      macOptionIsMeta: true,
      minimumContrastRatio: 1,
      scrollback: 10000,
      smoothScrollDuration: 60,
      theme: terminalXtermTheme(palette, terminalBackgroundAlpha),
    });
    terminalRef.current = terminal;

    const osc7Subscription = terminal.parser.registerOscHandler(7, (data) => {
      const reportedPath = parseOsc7Path(data);
      if (reportedPath) onCwdReportedRef.current?.(tab.id, reportedPath);
      return true;
    });

    const fitAddon = new FitAddon();
    fitRef.current = fitAddon;
    terminal.loadAddon(fitAddon);
    terminal.open(host);

    const highlighter = new TerminalOutputHighlighter(
      terminal,
      highlightRulesRef.current,
      paletteRef.current,
    );
    highlighterRef.current = highlighter;
    const unregisterSnapshot = registerTerminalSnapshot(tab.id, (maxLines) => {
      const buffer = terminal.buffer.active;
      const limit = Math.max(10, Math.min(500, Math.floor(maxLines)));
      const lines: string[] = [];
      for (let y = Math.max(0, buffer.length - limit); y < buffer.length; y += 1) {
        const line = buffer.getLine(y);
        if (line) lines.push(line.translateToString(true));
      }
      while (lines.length > 0 && !lines[lines.length - 1].trim()) lines.pop();
      return lines.join("\n");
    });

    try {
      const webgl = new WebglAddon();
      webgl.onContextLoss(() => {
        try {
          webgl.dispose();
        } catch {
          // Ignore disposal races.
        }
      });
      terminal.loadAddon(webgl);
    } catch {
      // Canvas / DOM renderers remain available when WebGL is not.
    }

    try {
      // Hidden panes have no reliable layout. Keep xterm's default 80×24
      // until the pane becomes active and the activation effect can fit it.
      if (activeRef.current) fitAddon.fit();
    } catch {
      // The first real fit happens once the pane is visible.
    }

    terminal.attachCustomKeyEventHandler((event) => {
      if (event.type !== "keydown") return true;
      const key = event.key.toLowerCase();
      const ctrlOnly = event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey;
      if (event.ctrlKey && event.shiftKey && !event.altKey && key === "c") {
        event.preventDefault();
        void copySelection();
        return false;
      }
      if (event.ctrlKey && event.shiftKey && !event.altKey && key === "v") {
        event.preventDefault();
        void pasteClipboard();
        return false;
      }
      if (ctrlOnly && key === "c" && terminal.hasSelection()) {
        event.preventDefault();
        void copySelection();
        return false;
      }
      if (ctrlOnly && key === "v") {
        event.preventDefault();
        void pasteClipboard();
        return false;
      }
      if (ctrlOnly && key === "f") {
        event.preventDefault();
        openFind();
        return false;
      }
      if (ctrlOnly && event.key === "Insert") {
        event.preventDefault();
        void copySelection();
        return false;
      }
      if (event.shiftKey && !event.ctrlKey && !event.altKey && event.key === "Insert") {
        event.preventDefault();
        void pasteClipboard();
        return false;
      }
      return true;
    });

    dataSubscription = terminal.onData((data) => {
      if (!readyRef.current || disposed) return;
      onInputRef.current?.(data);
      void api.writeSession(tab.id, data).catch(() => {
        // The exit event will update the tab state.
      });
      if (broadcastEnabledRef.current) {
        for (const targetId of broadcastTargetIdsRef.current) {
          if (targetId === tab.id) continue;
          void api.writeSession(targetId, data).catch(() => {
            // A target that just disconnected is skipped until its status updates.
          });
        }
      }
    });

    resizeSubscription = terminal.onResize(({ cols, rows }) => {
      if (!readyRef.current || disposed || cols < 1 || rows < 1) return;
      void api.resizeSession(tab.id, cols, rows).catch(() => undefined);
    });

    const register = async <T,>(name: string, handler: (payload: T) => void) => {
      const unlisten = await listen<T>(name, (event) => {
        if (disposed) return;
        handler(event.payload);
      });
      if (disposed) {
        unlisten();
      } else {
        unlisteners.push(unlisten);
      }
    };

    const setup = async () => {
      await register<StatusEvent>("ssh-status", (payload) => {
        if (payload.sessionId !== tab.id) return;
        if (payload.status === "connected") {
          readyRef.current = true;
          // A hidden pane has no usable layout. Fitting it would resize the
          // remote PTY to a tiny width and wrap the first prompt permanently.
          // The activation effect below fits and resizes once the pane is shown.
          if (activeRef.current) {
            try {
              fitAddon.fit();
              void api
                .resizeSession(tab.id, terminal.cols, terminal.rows)
                .catch(() => undefined);
            } catch {
              // Ignore a transient layout failure.
            }
            if (focusedRef.current) terminal.focus();
          }
        } else if (payload.status !== "connecting") {
          readyRef.current = false;
        }
        setPhase(payload.status);
        if (payload.status === "connected") setLocalError(null);
        onStatusRef.current(tab.id, payload.status, payload.message);
      });

      await register<DataEvent>("ssh-data", (payload) => {
        if (payload.sessionId !== tab.id) return;
        try {
          const binary = atob(payload.data);
          const bytes = new Uint8Array(binary.length);
          for (let index = 0; index < binary.length; index += 1) {
            bytes[index] = binary.charCodeAt(index);
          }
          terminal.write(bytes);
        } catch {
          terminal.write(payload.data);
        }
      });

      await register<ExitEvent>("ssh-exit", (payload) => {
        if (payload.sessionId !== tab.id) return;
        readyRef.current = false;
        setPhase("disconnected");
        onStatusRef.current(tab.id, "disconnected", payload.message);
        const detail = payload.signal
          ? ` · 信号 ${sanitizeInline(payload.signal)}`
          : payload.code !== null && payload.code !== undefined
            ? ` · 退出码 ${payload.code}`
            : "";
        terminal.write(
          `\r\n\x1b[38;5;244m[Ferro SSH] ${sanitizeInline(payload.message)}${detail}\x1b[0m\r\n`,
        );
      });

      if (disposed) return;

      try {
        await api.connectSession(tab.id, tab.connectionId, terminal.cols || 80, terminal.rows || 24);
        if (!disposed) {
          readyRef.current = true;
        }
      } catch (error) {
        if (disposed) return;
        readyRef.current = false;
        const message = api.errorMessage(error);
        setLocalError(message);
        setPhase("error");
        onStatusRef.current(tab.id, "error", message);
        terminal.write(`\r\n\x1b[38;5;203m[Ferro SSH] 连接失败：${sanitizeInline(message)}\x1b[0m\r\n`);
      }
    };

    void setup();

    resizeObserver = new ResizeObserver(() => {
      if (!activeRef.current || disposed) return;
      cancelAnimationFrame(fitFrame);
      fitFrame = requestAnimationFrame(() => {
        if (disposed || !activeRef.current) return;
        try {
          fitAddon.fit();
        } catch {
          // Ignore transient zero-sized layouts.
        }
      });
    });
    resizeObserver.observe(host);

    return () => {
      disposed = true;
      disposedRef.current = true;
      readyRef.current = false;
      cancelAnimationFrame(fitFrame);
      resizeObserver?.disconnect();
      dataSubscription?.dispose();
      resizeSubscription?.dispose();
      osc7Subscription.dispose();
      unlisteners.forEach((unlisten) => unlisten());
      unlisteners = [];
      void api.disconnectSession(tab.id);
      highlighter.dispose();
      unregisterSnapshot();
      if (highlighterRef.current === highlighter) highlighterRef.current = null;
      terminal.dispose();
      if (terminalRef.current === terminal) terminalRef.current = null;
      fitRef.current = null;
    };
    // The terminal lifecycle is tied to one session id. Callback refs are kept fresh above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id, tab.connectionId, copySelection, pasteClipboard, openFind]);

  useEffect(() => {
    const terminal = terminalRef.current;
    if (terminal) {
      terminal.options.theme = terminalXtermTheme(palette, terminalBackgroundAlpha);
    }
  }, [palette, terminalBackgroundAlpha]);

  useEffect(() => {
    highlighterRef.current?.update(highlightRules, palette);
  }, [highlightRules, palette]);

  useEffect(() => {
    activeRef.current = active;
    if (!active) return;
    const timer = window.setTimeout(() => {
      const terminal = terminalRef.current;
      const fitAddon = fitRef.current;
      if (!terminal || !fitAddon) return;
      try {
        fitAddon.fit();
        if (readyRef.current) {
          void api.resizeSession(tab.id, terminal.cols, terminal.rows).catch(() => undefined);
        }
      } catch {
        // Ignore a fit race during tab switching.
      }
    }, 30);
    return () => window.clearTimeout(timer);
  }, [active, tab.id]);

  useEffect(() => {
    if (!active || !isFocused) return;
    const timer = window.setTimeout(() => {
      if (findOpen) findInputRef.current?.focus();
      else terminalRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [active, isFocused, tab.id, findOpen]);

  useEffect(() => {
    if (!findOpen) return;
    findInputRef.current?.focus();
  }, [findOpen]);

  return (
    <div
      className={`terminal-pane ${active ? "is-active" : ""} ${isFocused ? "is-focused" : ""}`}
      onContextMenu={handleContextMenu}
      onMouseUp={handleMouseUp}
      aria-hidden={!active}
    >
      <div className="terminal-stage">
        <div className="terminal-host" ref={hostRef} />

        {phase === "connecting" && (
          <div className="terminal-overlay">
            <div className="connect-panel">
              <div className="connect-spinner">
                <TtyFace mood="sleepy" size={50} className="connect-face" alt="" />
              </div>
              <div className="connect-eyebrow">SSH CONNECTION</div>
              <div className="connect-title">正在建立安全会话</div>
              <div className="connect-target">
                <span>{tab.username}</span>
                <span className="at">@</span>
                <span>{tab.host}</span>
                <span className="port">:{tab.port}</span>
              </div>
              <div className="connect-progress">
                <span className="progress-pulse" />
                {tab.statusMessage || "准备终端…"}
              </div>
              <div className="connect-tip">
                首次连接时会请求你确认服务器的主机指纹
              </div>
            </div>
          </div>
        )}

        {phase === "error" && (
          <div className="terminal-overlay">
            <div className="connect-panel error-panel">
              <div className="panel-icon error">
                <TtyFace mood="error" size={62} className="connect-error-face" alt="" />
              </div>
              <div className="connect-eyebrow error">CONNECTION FAILED</div>
              <div className="connect-title">连接失败</div>
              <div className="error-message">{localError || tab.statusMessage || "无法连接到服务器"}</div>
              <div className="panel-actions">
                <button type="button" className="btn btn-secondary" onClick={() => onClose(tab.id)}>
                  关闭标签
                </button>
                <button type="button" className="btn btn-primary" onClick={() => onReconnect(tab)}>
                  <RefreshCw size={15} />
                  重新连接
                </button>
              </div>
              <div className="connect-tip">请检查连接配置和网络后重试；已保存的配置不会丢失</div>
            </div>
          </div>
        )}

        {phase === "disconnected" && (
          <div className="session-ended-bar">
            <TtyFace mood="idle" size={16} className="ended-face" alt="" />
            <span>会话已结束</span>
            <button type="button" onClick={() => onReconnect(tab)}>
              <RefreshCw size={13} />
              重新连接
            </button>
          </div>
        )}

        {findOpen && (
          <form
            className={`terminal-find-bar ${findMiss ? "is-miss" : ""}`}
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              runFind(false);
            }}
          >
            <Search size={13} />
            <input
              ref={findInputRef}
              value={findQuery}
              onChange={(event) => {
                setFindQuery(event.target.value);
                setFindMiss(false);
              }}
              onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  runFind(event.shiftKey);
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  setFindOpen(false);
                  terminalRef.current?.focus();
                }
              }}
              placeholder="查找终端输出"
              spellCheck={false}
              autoComplete="off"
            />
            <button type="button" onClick={() => runFind(true)} title="上一个 (Shift+Enter)" aria-label="上一个匹配">
              <ChevronUp size={13} />
            </button>
            <button type="button" onClick={() => runFind(false)} title="下一个 (Enter)" aria-label="下一个匹配">
              <ChevronDown size={13} />
            </button>
            <button
              type="button"
              onClick={() => {
                setFindOpen(false);
                terminalRef.current?.focus();
              }}
              title="关闭查找"
              aria-label="关闭查找"
            >
              <X size={13} />
            </button>
          </form>
        )}
      </div>

      {contextMenu && (
        <TerminalContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          canCopy={Boolean(terminalRef.current?.hasSelection())}
          canSplit={Boolean(onSplit)}
          splitActive={splitActive}
          onCopy={() => {
            void copySelection();
            setContextMenu(null);
          }}
          onPaste={() => {
            void pasteClipboard();
            setContextMenu(null);
            terminalRef.current?.focus();
          }}
          onFind={openFind}
          onClear={clearScreen}
          onAddQuickCommand={onAddQuickCommand ? requestAddQuickCommand : undefined}
          onSplit={(direction) => {
            setContextMenu(null);
            onSplit?.(direction);
          }}
          onUnsplit={() => {
            setContextMenu(null);
            onUnsplit?.();
          }}
          onClose={closeContextMenu}
        />
      )}

      {selectionMenu && (
        <TerminalSelectionMenu
          x={selectionMenu.x}
          y={selectionMenu.y}
          onCopy={() => {
            void copySelection();
            setSelectionMenu(null);
          }}
          onAdd={requestAddQuickCommand}
          onClose={closeSelectionMenu}
        />
      )}
    </div>
  );
}
