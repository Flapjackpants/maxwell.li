"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";

export const DESKTOP_QUERY = "(min-width: 1024px) and (pointer: fine)";

type Point = { x: number; y: number };
const origin = { x: 0, y: 0 };

// Measure the stationary layout slot, independent of the panel's scroll animation.
function limits(slot: HTMLElement, area: HTMLElement) {
  const bounds = area.getBoundingClientRect();
  const rect = slot.getBoundingClientRect();
  return ({ x, y }: Point) => ({
    x: Math.max(bounds.left - rect.left, Math.min(bounds.right - rect.right, x)),
    y: Math.max(bounds.top - rect.top, Math.min(bounds.bottom - rect.bottom, y)),
  });
}

// Each section isolates its stacking order from navigation and adjacent sections.
let front = 5;

export function DesktopWindow({ className = "", children }: { className?: string; children: ReactNode }) {
  const slot = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; start: Point; clamp: ReturnType<typeof limits> } | null>(null);
  const [offset, setOffset] = useState(origin);
  const moved = offset.x !== 0 || offset.y !== 0;

  useEffect(() => {
    const node = slot.current;
    const area = node?.closest<HTMLElement>("[data-window-area]");
    if (!moved || !node || !area) return;

    const media = window.matchMedia(DESKTOP_QUERY);
    const resize = () => {
      if (!media.matches) {
        drag.current = null;
        setOffset(origin);
        return;
      }
      setOffset(limits(node, area));
    };
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    observer.observe(area);
    media.addEventListener("change", resize);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", resize);
    };
  }, [moved]);

  function raise() {
    if (slot.current && window.matchMedia(DESKTOP_QUERY).matches) {
      slot.current.style.zIndex = String(++front);
    }
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || event.pointerType === "touch") return;
    if (!window.matchMedia(DESKTOP_QUERY).matches) return;
    raise();
    const bar = event.target;
    if (!(bar instanceof HTMLElement) || !bar.matches(".hud-panel__bar")) return;
    const area = event.currentTarget.closest<HTMLElement>("[data-window-area]");
    if (!area) return;
    event.preventDefault();
    bar.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId,
      start: { x: event.clientX - offset.x, y: event.clientY - offset.y },
      clamp: limits(event.currentTarget, area),
    };
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (active?.id !== event.pointerId) return;
    setOffset(active.clamp({
      x: event.clientX - active.start.x,
      y: event.clientY - active.start.y,
    }));
  }

  return (
    <div
      ref={slot}
      className={`desktop-window ${className}`}
      style={{ "--window-offset": `${offset.x}px ${offset.y}px` } as CSSProperties}
      onPointerDown={startDrag}
      onPointerMove={move}
      onLostPointerCapture={() => { drag.current = null; }}
      onFocus={raise}
    >
      {children}
    </div>
  );
}
