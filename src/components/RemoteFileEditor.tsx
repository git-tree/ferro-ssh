import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { LanguageDescription, type LanguageSupport } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { openSearchPanel } from "@codemirror/search";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap, type ViewUpdate } from "@codemirror/view";
import { LoaderCircle, Map as MapIcon, Replace, Save, Search, X } from "lucide-react";
import EditorMinimap from "./EditorMinimap";
import * as api from "../lib/api";
import {
  base64ToBytes,
  bytesToBase64,
  concatBytes,
  countLines,
  defaultSaveLineEnding,
  detectLineEnding,
  encodeTextFile,
  hasUtf8Bom,
  lineEndingLabel,
  looksBinary,
  normalizeToLf,
  takeCompleteUtf8,
  type LineEnding,
  type SaveLineEnding,
} from "../lib/textFileFormat";
import type { SftpEntry, Theme } from "../types";
import ConfirmDialog from "./ConfirmDialog";
import ResizeHandle from "./ResizeHandle";
import TtyFace from "./TtyFace";
import {
  EDITOR_PREVIEW_DEFAULT_WIDTH,
  EDITOR_PREVIEW_MAX_WIDTH,
  EDITOR_PREVIEW_MIN_WIDTH,
  clampEditorPreviewWidth,
  readEditorPreviewWidth,
  saveEditorPreviewWidth,
} from "../lib/layoutPreferences";

interface RemoteFileEditorProps {
  connectionId: string;
  entry: SftpEntry;
  appTheme: Theme;
  onClose: () => void;
  onSaved: () => void;
  onNotify: (message: string, tone?: "info" | "success" | "error") => void;
}

const SEARCH_PHRASES = EditorState.phrases.of({
  Find: "查找",
  Replace: "替换",
  next: "下一个",
  previous: "上一个",
  all: "全部",
  "match case": "区分大小写",
  regexp: "正则",
  "by word": "全词",
  replace: "替换",
  "replace all": "全部替换",
  close: "关闭",
  "current match": "当前匹配",
  "on line": "位于行",
  "Go to line": "跳转到行",
  go: "跳转",
});

const EDITOR_THEME = EditorView.theme({
  "&": {
    height: "100%",
    fontSize: "12.5px",
    backgroundColor: "transparent",
  },
  ".cm-scroller": {
    fontFamily: "var(--font-mono)",
    lineHeight: "20px",
    backgroundColor: "transparent",
  },
  ".cm-content": {
    padding: "8px 0",
    minWidth: "100%",
  },
  ".cm-line": {
    minWidth: "100%",
  },
  ".cm-gutters": {
    border: "none",
    backgroundColor: "transparent",
  },
});

const MINIMAP_STORAGE_KEY = "ferro.editorMinimap.v1";

const EDITOR_BASIC_SETUP = {
  lineNumbers: true,
  foldGutter: true,
  highlightActiveLine: true,
  searchKeymap: true,
} as const;

const EDIT_CHUNK_BYTES = 256 * 1024;

interface ChunkLoadState {
  offset: number;
  size: number;
  eof: boolean;
  leftover: Uint8Array;
  pendingCr: boolean;
  started: boolean;
  loadingMore: boolean;
}

function readMinimapOpen(): boolean {
  try {
    return localStorage.getItem(MINIMAP_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

function saveMinimapOpen(open: boolean): void {
  try {
    localStorage.setItem(MINIMAP_STORAGE_KEY, open ? "true" : "false");
  } catch {
    // The preview still toggles for the current session.
  }
}

export default function RemoteFileEditor({
  connectionId,
  entry,
  appTheme,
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
  const [languageSupport, setLanguageSupport] = useState<LanguageSupport | null>(null);
  const [minimapOpen, setMinimapOpen] = useState(readMinimapOpen);
  const [editorBodyWidth, setEditorBodyWidth] = useState(900);
  const [previewWidth, setPreviewWidth] = useState(() =>
    clampEditorPreviewWidth(readEditorPreviewWidth() ?? EDITOR_PREVIEW_DEFAULT_WIDTH, 900),
  );
  const [scrollMetrics, setScrollMetrics] = useState({
    scrollTop: 0,
    scrollHeight: 1,
    clientHeight: 1,
  });
  const [loadedBytes, setLoadedBytes] = useState(0);
  const [fileBytes, setFileBytes] = useState(0);
  const [fullyLoaded, setFullyLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const editorRef = useRef<ReactCodeMirrorRef | null>(null);
  const editorViewRef = useRef<EditorView | null>(null);
  const editorBodyRef = useRef<HTMLDivElement | null>(null);
  const saveRef = useRef<() => Promise<void>>(async () => undefined);
  const loadMoreRef = useRef<() => Promise<void>>(async () => undefined);
  const contentRef = useRef("");
  const chunkRef = useRef<ChunkLoadState>({
    offset: 0,
    size: 0,
    eof: false,
    leftover: new Uint8Array(),
    pendingCr: false,
    started: false,
    loadingMore: false,
  });

  const dirty =
    content !== originalContent ||
    saveEnding !== defaultSaveLineEnding(originalEnding) ||
    hadBom;
  const lineCount = countLines(content);
  const windowsLike = originalEnding === "crlf" || originalEnding === "mixed" || originalEnding === "cr";

  const statusText = useMemo(() => {
    const parts = [
      `${lineCount} 行`,
      "UTF-8",
      `当前保存为 ${lineEndingLabel(saveEnding)}`,
    ];
    if (!fullyLoaded && fileBytes > 0) {
      parts.push(`已加载 ${Math.min(loadedBytes, fileBytes)} / ${fileBytes} 字节`);
    }
    if (dirty) parts.push("未保存");
    return parts.join(" · ");
  }, [dirty, fileBytes, fullyLoaded, lineCount, loadedBytes, saveEnding]);

  const extensions = useMemo<Extension[]>(() => {
    const next: Extension[] = [
      SEARCH_PHRASES,
      EDITOR_THEME,
      keymap.of([
        {
          key: "Mod-s",
          preventDefault: true,
          run: () => {
            void saveRef.current();
            return true;
          },
        },
      ]),
    ];
    if (languageSupport) next.push(languageSupport);
    return next;
  }, [languageSupport]);

  const decodeChunk = (bytes: Uint8Array, eof: boolean) => {
    const state = chunkRef.current;
    let input = concatBytes(state.leftover, bytes);
    if (!state.started) {
      if (looksBinary(input)) {
        throw new Error("这看起来是二进制文件，无法在编辑器中打开。请下载后用本地程序查看。");
      }
      if (hasUtf8Bom(input)) {
        setHadBom(true);
        input = input.subarray(3);
      }
      state.started = true;
    }
    const split = takeCompleteUtf8(input, eof);
    state.leftover = split.rest;
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(split.complete);
    } catch {
      throw new Error("文件不是 UTF-8 文本，无法直接编辑。请下载后用本地编辑器打开。");
    }
    if (state.pendingCr) {
      text = `\r${text}`;
      state.pendingCr = false;
    }
    if (!eof && text.endsWith("\r")) {
      state.pendingCr = true;
      text = text.slice(0, -1);
    }
    return { raw: text, normalized: normalizeToLf(text) };
  };

  const appendLoadedText = (piece: string, replace: boolean) => {
    if (replace) {
      contentRef.current = piece;
      setOriginalContent(piece);
      setContent(piece);
      return;
    }
    if (!piece) return;
    const view = editorViewRef.current;
    const scrollTop = view?.scrollDOM.scrollTop ?? 0;
    contentRef.current += piece;
    setOriginalContent((current) => current + piece);
    setContent((current) => current + piece);
    requestAnimationFrame(() => {
      if (editorViewRef.current) editorViewRef.current.scrollDOM.scrollTop = scrollTop;
    });
  };

  const loadMore = async (replace = false) => {
    const state = chunkRef.current;
    if (state.eof && !replace) return;
    if (state.loadingMore) {
      while (chunkRef.current.loadingMore) {
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      return;
    }
    state.loadingMore = true;
    setLoadingMore(true);
    try {
      const result = await api.sftpReadFileRange(
        connectionId,
        entry.path,
        replace ? 0 : state.offset,
        EDIT_CHUNK_BYTES,
      );
      const bytes = base64ToBytes(result.dataBase64);
      if (replace) {
        state.offset = 0;
        state.leftover = new Uint8Array();
        state.pendingCr = false;
        state.started = false;
        state.eof = false;
      }
      const decoded = decodeChunk(bytes, result.eof);
      const piece = decoded.normalized;
      state.offset = result.offset + bytes.length;
      state.size = result.sizeBytes;
      state.eof = result.eof;
      setFileBytes(result.sizeBytes);
      setLoadedBytes(state.offset);
      setFullyLoaded(result.eof);
      if (replace) {
        const ending = detectLineEnding(decoded.raw);
        setOriginalEnding(ending);
        setSaveEnding(defaultSaveLineEnding(ending));
      } else if (decoded.raw) {
        setOriginalEnding((current) => {
          const next = detectLineEnding(decoded.raw);
          if (current === "none") return next;
          if (next === "none" || next === current) return current;
          return "mixed";
        });
      }
      appendLoadedText(piece, replace);
    } finally {
      state.loadingMore = false;
      setLoadingMore(false);
    }
  };
  loadMoreRef.current = () =>
    loadMore(false).catch((loadError) => {
      onNotify(`继续读取失败：${api.errorMessage(loadError)}`, "error");
    });

  const loadRemaining = async () => {
    while (!chunkRef.current.eof) {
      await loadMore(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      setFullyLoaded(false);
      setLoadedBytes(0);
      setFileBytes(0);
      try {
        await loadMore(true);
        if (cancelled) return;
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
    // The first paint only needs the opening chunk.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionId, entry.path]);

  useEffect(() => {
    if (loading || error || fullyLoaded) return;
    const view = editorViewRef.current;
    if (!view) return;
    if (view.scrollDOM.scrollHeight <= view.scrollDOM.clientHeight + 8) {
      void loadMoreRef.current();
    }
  }, [loading, error, fullyLoaded, content, loadedBytes]);

  useEffect(() => {
    let cancelled = false;
    const match = LanguageDescription.matchFilename(languages, entry.name);
    if (!match) {
      setLanguageSupport(null);
      return;
    }
    void match.load().then((support) => {
      if (!cancelled) setLanguageSupport(support);
    });
    return () => {
      cancelled = true;
    };
  }, [entry.name]);

  useEffect(() => {
    if (!loading && !error) editorRef.current?.view?.focus();
  }, [loading, error]);

  const syncScrollMetrics = useCallback((view: EditorView | null = editorViewRef.current) => {
    if (!view) return;
    const scroller = view.scrollDOM;
    const next = {
      scrollTop: scroller.scrollTop,
      scrollHeight: scroller.scrollHeight,
      clientHeight: scroller.clientHeight,
    };
    setScrollMetrics((current) =>
      current.scrollTop === next.scrollTop &&
      current.scrollHeight === next.scrollHeight &&
      current.clientHeight === next.clientHeight
        ? current
        : next,
    );
    if (
      !chunkRef.current.eof &&
      next.scrollTop + next.clientHeight >= next.scrollHeight - next.clientHeight * 1.5
    ) {
      void loadMoreRef.current();
    }
  }, []);

  const handleEditorChange = useCallback((value: string) => {
    const next = value.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    contentRef.current = next;
    setContent(next);
  }, []);

  const handleEditorUpdate = useCallback(
    (update: ViewUpdate) => {
      if (update.geometryChanged || update.viewportChanged || update.docChanged) {
        syncScrollMetrics(update.view);
      }
    },
    [syncScrollMetrics],
  );

  useEffect(() => {
    const view = editorViewRef.current;
    if (!view || loading || error) return;
    const scroller = view.scrollDOM;
    const onScroll = () => syncScrollMetrics(view);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    syncScrollMetrics(view);
    const observer = new ResizeObserver(() => syncScrollMetrics(view));
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, [loading, error, content, minimapOpen, previewWidth, syncScrollMetrics]);

  useEffect(() => {
    const node = editorBodyRef.current;
    if (!node || loading || error) return;
    const update = () => {
      const width = Math.max(1, node.clientWidth);
      setEditorBodyWidth(width);
      setPreviewWidth((current) => clampEditorPreviewWidth(current, width));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [loading, error, minimapOpen]);

  const seekMinimap = (ratio: number) => {
    const view = editorViewRef.current;
    if (!view) return;
    const scroller = view.scrollDOM;
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const target = ratio * scroller.scrollHeight - scroller.clientHeight / 2;
    scroller.scrollTop = Math.min(maxScroll, Math.max(0, target));
    syncScrollMetrics(view);
  };

  const toggleMinimap = () => {
    setMinimapOpen((current) => {
      const next = !current;
      saveMinimapOpen(next);
      return next;
    });
  };

  const requestClose = () => {
    if (saving) return;
    if (dirty && !error) {
      setConfirmClose(true);
      return;
    }
    onClose();
  };

  const save = async () => {
    if (loading || saving || error) return;
    setSaving(true);
    try {
      if (!chunkRef.current.eof) {
        await loadRemaining();
        await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
      }
      const latest = editorViewRef.current?.state.doc.toString() ?? contentRef.current;
      const encoded = encodeTextFile(latest, saveEnding);
      await api.sftpWriteFile(connectionId, entry.path, bytesToBase64(encoded));
      setOriginalContent(latest);
      setContent(latest);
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
  saveRef.current = save;

  const openFind = (replace: boolean) => {
    const view = editorRef.current?.view;
    if (!view) return;
    openSearchPanel(view);
    if (!chunkRef.current.eof) void loadRemaining();
    requestAnimationFrame(() => {
      const selector = replace
        ? '.cm-search input[name="replace"]'
        : '.cm-search input[name="search"], .cm-search input.cm-textfield';
      view.dom.querySelector<HTMLInputElement>(selector)?.focus();
    });
  };

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        openFind(false);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "h") {
        event.preventDefault();
        openFind(true);
        return;
      }
      if (event.key === "Escape" && !confirmClose) {
        const searchOpen = Boolean(editorRef.current?.view?.dom.querySelector(".cm-search"));
        if (searchOpen) return;
        event.preventDefault();
        requestClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
    // save/requestClose close over the latest editor state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmClose, content, dirty, error, saveEnding, saving]);

  return (
    <>
      <section className="remote-editor-dock" aria-label={`编辑 ${entry.name}`}>
        <div className="remote-editor-head">
          <div className="remote-editor-title">
            <strong id="remote-editor-title">{entry.name}</strong>
            <small title={entry.path}>{entry.path}</small>
          </div>
          <div className="remote-editor-head-actions">
            <button
              type="button"
              className={`btn btn-secondary btn-sm ${minimapOpen ? "is-active" : ""}`}
              onClick={toggleMinimap}
              disabled={loading || Boolean(error)}
              title={minimapOpen ? "隐藏右侧预览" : "显示右侧预览"}
              aria-pressed={minimapOpen}
            >
              <MapIcon size={13} />
              预览
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => openFind(false)}
              disabled={loading || Boolean(error)}
              title="查找（Ctrl+F）"
            >
              <Search size={13} />
              查找
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => openFind(true)}
              disabled={loading || Boolean(error)}
              title="替换（Ctrl+H）"
            >
              <Replace size={13} />
              替换
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSaveEnding("lf")}
              disabled={loading || saving || Boolean(error)}
              title="把换行改成 Linux LF，避免 Windows CRLF 导致 Shell 脚本无法执行"
            >
              转为 Linux 格式
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSaveEnding("crlf")}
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
          <div className="remote-editor-body" ref={editorBodyRef}>
            <div className="remote-editor-main">
              <CodeMirror
                ref={editorRef}
                value={content}
                height="100%"
                theme={appTheme === "light" ? "light" : "dark"}
                extensions={extensions}
                basicSetup={EDITOR_BASIC_SETUP}
                onCreateEditor={(view) => {
                  editorViewRef.current = view;
                  syncScrollMetrics(view);
                }}
                onUpdate={handleEditorUpdate}
                onChange={handleEditorChange}
              />
            </div>
            {minimapOpen && (
              <>
                <ResizeHandle
                  className="remote-editor-preview-resize"
                  invert
                  label="调整右侧预览宽度"
                  value={previewWidth}
                  min={EDITOR_PREVIEW_MIN_WIDTH}
                  max={clampEditorPreviewWidth(EDITOR_PREVIEW_MAX_WIDTH, editorBodyWidth)}
                  onChange={(next) => setPreviewWidth(clampEditorPreviewWidth(next, editorBodyWidth))}
                  onCommit={(next) => {
                    const clamped = clampEditorPreviewWidth(next, editorBodyWidth);
                    setPreviewWidth(clamped);
                    saveEditorPreviewWidth(clamped);
                  }}
                  onReset={() => {
                    const next = clampEditorPreviewWidth(EDITOR_PREVIEW_DEFAULT_WIDTH, editorBodyWidth);
                    setPreviewWidth(next);
                    saveEditorPreviewWidth(next);
                  }}
                />
                <EditorMinimap
                  content={content}
                  scrollTop={scrollMetrics.scrollTop}
                  scrollHeight={scrollMetrics.scrollHeight}
                  clientHeight={scrollMetrics.clientHeight}
                  width={previewWidth}
                  appTheme={appTheme}
                  complete={fullyLoaded}
                  onSeek={seekMinimap}
                />
              </>
            )}
          </div>
        )}

        <div className="remote-editor-foot">
          <span>{loadingMore && !loading ? `${statusText} · 继续读取中…` : statusText}</span>
          <span>拖动下沿调整高度 · 拖动预览左沿调整宽度 · 右侧缩略图可跳转 · Ctrl+S 保存 · Ctrl+F 查找 · Ctrl+H 替换 · Esc 关闭</span>
        </div>
      </section>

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
    </>
  );
}
