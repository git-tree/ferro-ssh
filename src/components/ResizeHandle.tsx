import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";

interface ResizeHandleProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  onCommit: (value: number) => void;
  onReset?: () => void;
  className?: string;
  /** Right-side panes grow when dragged left; bottom panes grow when dragged up. */
  invert?: boolean;
  orientation?: "vertical" | "horizontal";
}

/**
 * Accessible pane divider. Drag with the mouse / touch, or focus it and use
 * arrow keys (Shift = larger steps), Home / End; double click restores the
 * default size. Vertical handles resize width; horizontal handles resize height.
 */
export default function ResizeHandle({
  label,
  value,
  min,
  max,
  onChange,
  onCommit,
  onReset,
  className = "",
  invert = false,
  orientation = "vertical",
}: ResizeHandleProps) {
  const horizontal = orientation === "horizontal";
  const dragRef = useRef<{
    pointerId: number;
    startPos: number;
    startValue: number;
    lastValue: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      document.body.classList.remove("is-resizing-pane", "is-resizing-pane-row");
    };
  }, []);

  const clamp = (next: number) => Math.round(Math.min(max, Math.max(min, next)));

  const finishDrag = (target: HTMLDivElement, pointerId: number) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    document.body.classList.remove("is-resizing-pane", "is-resizing-pane-row");
    target.classList.remove("is-dragging");
    if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
    onCommit(drag.lastValue);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    target.classList.add("is-dragging");
    document.body.classList.add("is-resizing-pane");
    if (horizontal) document.body.classList.add("is-resizing-pane-row");
    dragRef.current = {
      pointerId: event.pointerId,
      startPos: horizontal ? event.clientY : event.clientX,
      startValue: value,
      lastValue: value,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const current = horizontal ? event.clientY : event.clientX;
    const delta = invert ? drag.startPos - current : current - drag.startPos;
    const next = clamp(drag.startValue + delta);
    drag.lastValue = next;
    onChange(next);
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    finishDrag(event.currentTarget, event.pointerId);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    const step = event.shiftKey ? 48 : 14;
    if (horizontal) {
      if (event.key === "ArrowUp") next = invert ? value + step : value - step;
      else if (event.key === "ArrowDown") next = invert ? value - step : value + step;
    } else if (event.key === "ArrowLeft") next = invert ? value + step : value - step;
    else if (event.key === "ArrowRight") next = invert ? value - step : value + step;
    if (event.key === "Home") next = min;
    else if (event.key === "End") next = max;
    if (next === null) return;
    event.preventDefault();
    const clamped = clamp(next);
    onChange(clamped);
    onCommit(clamped);
  };

  return (
    <div
      className={`pane-resize-handle ${horizontal ? "is-horizontal" : ""} ${className}`.trim()}
      role="separator"
      aria-orientation={horizontal ? "horizontal" : "vertical"}
      aria-label={label}
      aria-valuemin={Math.round(min)}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(value)}
      tabIndex={0}
      title={`${label}：拖动调整，方向键微调，双击恢复默认`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onLostPointerCapture={(event) => finishDrag(event.currentTarget, event.pointerId)}
      onKeyDown={handleKeyDown}
      onDoubleClick={() => onReset?.()}
    />
  );
}
