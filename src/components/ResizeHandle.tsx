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
  /** Right-side panes grow when dragged left. */
  invert?: boolean;
}

/**
 * Accessible vertical pane divider. Drag with the mouse / touch, or focus it
 * and use ArrowLeft / ArrowRight (Shift = larger steps), Home / End; double
 * click restores the default width.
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
}: ResizeHandleProps) {
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startValue: number;
    lastValue: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      document.body.classList.remove("is-resizing-pane");
    };
  }, []);

  const clamp = (next: number) => Math.round(Math.min(max, Math.max(min, next)));

  const finishDrag = (target: HTMLDivElement, pointerId: number) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    document.body.classList.remove("is-resizing-pane");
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
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startValue: value,
      lastValue: value,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = invert ? drag.startX - event.clientX : event.clientX - drag.startX;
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
    if (event.key === "ArrowLeft") next = invert ? value + step : value - step;
    else if (event.key === "ArrowRight") next = invert ? value - step : value + step;
    else if (event.key === "Home") next = min;
    else if (event.key === "End") next = max;
    if (next === null) return;
    event.preventDefault();
    const clamped = clamp(next);
    onChange(clamped);
    onCommit(clamped);
  };

  return (
    <div
      className={`pane-resize-handle ${className}`.trim()}
      role="separator"
      aria-orientation="vertical"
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
