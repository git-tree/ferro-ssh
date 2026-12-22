import { useEffect, useMemo, useState } from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import {
  HIGHLIGHT_COLOR_TOKENS,
  compileHighlightRules,
  createDefaultHighlightRules,
  findHighlightRanges,
  highlightColorCss,
  highlightRuleError,
  type TerminalHighlightRule,
} from "../lib/terminalHighlight";
import type { TerminalPalette } from "../lib/terminalThemes";

interface HighlightRulesPanelProps {
  rules: TerminalHighlightRule[];
  palette: TerminalPalette;
  onChange: (rules: TerminalHighlightRule[]) => void;
}

const DEFAULT_SAMPLE = [
  "2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UP",
  "    inet 192.168.1.25/24 brd 192.168.1.255 scope global eth0",
  "    inet6 fe80::5054:ff:fe12:3456/64 scope link",
  "    link/ether 52:54:00:12:34:56 brd ff:ff:ff:ff:ff:ff",
  "-rwxr-xr-x 1 root root 4096 /usr/local/bin/backup.sh",
  "SUCCESS: uploaded https://example.com/releases/v2",
  "ERROR: permission denied, retrying...",
].join("\n");

function createRuleId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `custom-${crypto.randomUUID()}`;
  }
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function HighlightRulesPanel({
  rules,
  palette,
  onChange,
}: HighlightRulesPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(() => rules[0]?.id ?? null);
  const [sampleText, setSampleText] = useState(DEFAULT_SAMPLE);
  const selected = rules.find((rule) => rule.id === selectedId) ?? null;
  const enabledCount = rules.filter((rule) => rule.enabled).length;
  const selectedError = selected ? highlightRuleError(selected) : null;

  useEffect(() => {
    if (selectedId && rules.some((rule) => rule.id === selectedId)) return;
    setSelectedId(rules[0]?.id ?? null);
  }, [rules, selectedId]);

  const updateRule = (id: string, patch: Partial<TerminalHighlightRule>) => {
    onChange(rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));
  };

  const addRule = () => {
    const id = createRuleId();
    const next: TerminalHighlightRule = {
      id,
      name: "新规则",
      pattern: String.raw`\bCUSTOM\b`,
      color: "brightCyan",
      enabled: true,
      priority: 50,
      caseInsensitive: false,
    };
    onChange([...rules, next]);
    setSelectedId(id);
  };

  const deleteSelected = () => {
    if (!selected) return;
    const remaining = rules.filter((rule) => rule.id !== selected.id);
    onChange(remaining);
    setSelectedId(remaining[0]?.id ?? null);
  };

  const resetDefaults = () => {
    const defaults = createDefaultHighlightRules();
    onChange(defaults);
    setSelectedId(defaults[0]?.id ?? null);
  };

  const previewLines = useMemo(() => {
    const compiled = compileHighlightRules(rules);
    return sampleText.split("\n").map((line, lineIndex) => {
      const ranges = findHighlightRanges(line, compiled);
      const segments: { text: string; color?: string }[] = [];
      let cursor = 0;
      for (const range of ranges) {
        if (range.start > cursor) segments.push({ text: line.slice(cursor, range.start) });
        segments.push({
          text: line.slice(range.start, range.end),
          color: highlightColorCss(range.color, palette),
        });
        cursor = range.end;
      }
      if (cursor < line.length) segments.push({ text: line.slice(cursor) });
      return { lineIndex, segments };
    });
  }, [sampleText, rules, palette]);

  return (
    <div className="terminal-highlight-body">
      <aside className="highlight-rules-sidebar">
        <div className="highlight-sidebar-head">
          <div>
            <div className="palette-sidebar-label">输出高亮规则</div>
            <span className="highlight-enabled-count">
              已启用 {enabledCount} / {rules.length} 条
            </span>
          </div>
          <button type="button" className="highlight-add-btn" onClick={addRule}>
            <Plus size={13} />
            新增
          </button>
        </div>

        <div className="highlight-rule-list">
          {rules.map((rule) => {
            const invalid = highlightRuleError(rule);
            return (
              <div
                key={rule.id}
                className={`highlight-rule-item ${selected?.id === rule.id ? "is-active" : ""} ${
                  rule.enabled ? "" : "is-disabled"
                }`}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedId(rule.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedId(rule.id);
                  }
                }}
              >
                <input
                  type="checkbox"
                  checked={rule.enabled}
                  onClick={(event) => event.stopPropagation()}
                  onChange={(event) => updateRule(rule.id, { enabled: event.target.checked })}
                  aria-label={`启用或停用 ${rule.name}`}
                />
                <span
                  className="highlight-rule-color"
                  style={{ background: highlightColorCss(rule.color, palette) }}
                />
                <span className="highlight-rule-copy">
                  <strong>{rule.name || "未命名规则"}</strong>
                  <code title={rule.pattern}>{rule.pattern || "（空正则）"}</code>
                </span>
                {invalid ? (
                  <span className="highlight-rule-invalid" title={invalid}>!</span>
                ) : (
                  <span className="highlight-rule-priority" title="优先级，数字越小越优先">
                    P{rule.priority}
                  </span>
                )}
              </div>
            );
          })}
          {rules.length === 0 && (
            <div className="highlight-empty">
              还没有高亮规则。点击“新增”创建第一条正则高亮规则，或恢复默认规则。
            </div>
          )}
        </div>

        <button type="button" className="highlight-reset" onClick={resetDefaults}>
          <RotateCcw size={13} />
          恢复默认规则
        </button>
      </aside>

      <section className="highlight-editor">
        {selected ? (
          <>
            <div className="highlight-editor-head">
              <div>
                <div className="palette-custom-title">
                  <span
                    className="highlight-rule-color"
                    style={{ background: highlightColorCss(selected.color, palette) }}
                  />
                  {selected.name || "未命名规则"}
                </div>
                <div className="palette-custom-subtitle">
                  修改后立即生效；已显示的历史字符不会重绘，新输出会使用新规则。
                </div>
              </div>
              <button type="button" className="highlight-delete-btn" onClick={deleteSelected}>
                <Trash2 size={13} />
                删除规则
              </button>
            </div>

            <div className="highlight-form-grid">
              <div className="field">
                <label htmlFor="highlight-rule-name">规则名称</label>
                <input
                  id="highlight-rule-name"
                  type="text"
                  value={selected.name}
                  maxLength={40}
                  onChange={(event) => updateRule(selected.id, { name: event.target.value })}
                  placeholder="例如：IPv4 / IPv6 地址"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              <div className="field highlight-priority-field">
                <label htmlFor="highlight-rule-priority">优先级</label>
                <input
                  id="highlight-rule-priority"
                  type="number"
                  min={1}
                  max={999}
                  value={selected.priority}
                  onChange={(event) => {
                    const parsed = Number.parseInt(event.target.value, 10);
                    if (Number.isFinite(parsed)) {
                      updateRule(selected.id, { priority: Math.max(1, Math.min(999, parsed)) });
                    }
                  }}
                />
                <span className="field-hint">数字越小越优先</span>
              </div>
            </div>

            <div className="field">
              <label htmlFor="highlight-rule-pattern">正则表达式</label>
              <textarea
                id="highlight-rule-pattern"
                className={`highlight-pattern-input ${selectedError ? "is-invalid" : ""}`}
                value={selected.pattern}
                rows={2}
                maxLength={4000}
                onChange={(event) => updateRule(selected.id, { pattern: event.target.value })}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                placeholder="例如：\\b(?:error|fail(?:ed|ure)?)\\b"
              />
              <span className={`field-hint ${selectedError ? "highlight-pattern-error" : ""}`}>
                {selectedError ??
                  "使用 JavaScript 正则，一次匹配一行终端文本；可用 (?=…) / (?<=…) 等断言精确限定上下文。"}
              </span>
            </div>

            <div className="highlight-options-row">
              <label className="highlight-toggle">
                <input
                  type="checkbox"
                  checked={selected.caseInsensitive}
                  onChange={(event) =>
                    updateRule(selected.id, { caseInsensitive: event.target.checked })
                  }
                />
                忽略大小写
              </label>
              <label className="highlight-toggle">
                <input
                  type="checkbox"
                  checked={selected.enabled}
                  onChange={(event) => updateRule(selected.id, { enabled: event.target.checked })}
                />
                启用此规则
              </label>
            </div>

            <div className="field">
              <label>高亮颜色</label>
              <div className="highlight-color-picker">
                <div className="highlight-token-row">
                  {HIGHLIGHT_COLOR_TOKENS.map((token) => (
                    <button
                      key={token.key}
                      type="button"
                      className={`highlight-token ${selected.color === token.key ? "is-active" : ""}`}
                      style={{ background: palette.colors[token.key] }}
                      onClick={() => updateRule(selected.id, { color: token.key })}
                      title={`${token.label} · 跟随终端配色自动变化`}
                      aria-label={`${token.label}色（跟随终端配色）`}
                      aria-pressed={selected.color === token.key}
                    />
                  ))}
                </div>
                <label className="highlight-custom-color">
                  <input
                    type="color"
                    value={highlightColorCss(selected.color, palette)}
                    onChange={(event) => updateRule(selected.id, { color: event.target.value })}
                    aria-label="自定义高亮颜色"
                  />
                  <span>固定自定义色</span>
                  <code>{highlightColorCss(selected.color, palette)}</code>
                </label>
              </div>
              <span className="field-hint">
                调色板色块会跟随终端配色（预设或自定义）变化；右侧颜色选择器可设置固定十六进制颜色。
              </span>
            </div>
          </>
        ) : (
          <div className="highlight-editor-empty">
            <strong>没有选中的规则</strong>
            <span>从左侧选择一条规则，或者点击“新增”创建自定义高亮规则。</span>
          </div>
        )}

        <div className="highlight-preview-section">
          <div className="highlight-preview-head">
            <span>规则匹配预览</span>
            <button
              type="button"
              className="highlight-preview-reset"
              onClick={() => setSampleText(DEFAULT_SAMPLE)}
            >
              恢复示例文本
            </button>
          </div>
          <div
            className="highlight-preview-terminal"
            style={{ background: palette.colors.background, color: palette.colors.foreground }}
            aria-label="高亮规则匹配预览"
          >
            <pre>
              {previewLines.map(({ lineIndex, segments }) => (
                <div key={lineIndex}>
                  {segments.length === 0
                    ? " "
                    : segments.map((segment, index) =>
                        segment.color ? (
                          <span key={index} style={{ color: segment.color }}>
                            {segment.text}
                          </span>
                        ) : (
                          <span key={index}>{segment.text}</span>
                        ),
                      )}
                </div>
              ))}
            </pre>
          </div>
          <div className="field highlight-sample-field">
            <label htmlFor="highlight-sample-text">测试文本（可粘贴你自己的 ip a 输出）</label>
            <textarea
              id="highlight-sample-text"
              value={sampleText}
              rows={3}
              onChange={(event) => setSampleText(event.target.value)}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
