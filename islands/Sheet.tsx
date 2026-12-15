import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { dismiss, fromSearch, minimized, type View, view } from "./state.ts";
import { Icon } from "./Icons.tsx";
import RefView from "./RefView.tsx";
import ResultsView, { matchLabel } from "./ResultsView.tsx";
import FilterView from "./FilterView.tsx";
import { ChooseView, QrView } from "./ShareView.tsx";

function render(v: View) {
  switch (v.kind) {
    case "ref":
      return (
        <RefView
          key={v.r.reference}
          r={v.r}
          back={v.back}
          live={v.live}
        />
      );
    case "results":
      return <ResultsView />;
    case "filter":
      return <FilterView />;
    case "choose":
      return <ChooseView />;
    case "qr":
      return <QrView />;
  }
}

/** Released lower than this (px), a drag closes the sheet. */
const CLOSE_BELOW = 180;

/**
 * The one sheet. Non-modal on purpose, so the search bar stays usable while
 * it's open; the scrim and Escape close it, and go(null) returns focus. A
 * sheet from the search bar minimizes instead, and its grab bar toggles it.
 *
 * Dragging the grab bar caps the height (--drag): never taller than the content,
 * and the body scrolls when shorter. Dragged low enough, it closes.
 */
export default function Sheet() {
  const v = view.value;
  const dialog = useRef<HTMLDialogElement>(null);
  const isOpen = !!v;
  const min = minimized.value;
  // A live reference follows the search bar, so typing keeps focus there.
  const takesFocus = isOpen && !(v.kind === "ref" && v.live);
  const start = useRef<{ y: number; h: number; min: boolean } | null>(null);
  // A drag ends with a click on the bar, which must not also toggle it.
  const dragged = useRef(false);

  const height = () => dialog.current!.offsetHeight;
  const setHeight = (px: number | null) => {
    const style = dialog.current?.style;
    if (px === null) style?.removeProperty("--drag");
    else style?.setProperty("--drag", `${Math.max(px, 44)}px`);
  };

  // A cap above the content would stop the sheet growing when more loads.
  const trim = () => {
    const cap = parseFloat(dialog.current!.style.getPropertyValue("--drag"));
    if (cap - height() >= 1) setHeight(null);
  };

  // Each view opens at its full height.
  useEffect(() => setHeight(null), [v?.kind]);

  function onPointerDown(e: PointerEvent) {
    if (e.button) return;
    dragged.current = false;
    start.current = { y: e.clientY, h: height(), min };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: PointerEvent) {
    // No capture means the drag ended somewhere we didn't hear about.
    const bar = e.currentTarget as Element;
    if (!start.current || !bar.hasPointerCapture(e.pointerId)) return;
    const dy = e.clientY - start.current.y;
    if (!dragged.current && Math.abs(dy) < 8) return;
    dragged.current = true;
    if (minimized.peek()) {
      if (dy > 0) return;
      minimized.value = false;
    }
    setHeight(start.current.h - dy);
  }

  function onDragEnd() {
    const from = start.current;
    start.current = null;
    if (!from || !dragged.current || minimized.peek()) return;
    const h = height();
    // A short sheet needs a real pull, not a nudge, before it closes.
    if (h < CLOSE_BELOW && (from.min || from.h - h >= 48)) {
      setHeight(null);
      dismiss();
      return;
    }
    // Small pulls can't add up to a sliver.
    const floor = Math.min(CLOSE_BELOW, from.h);
    if (h < floor) setHeight(floor);
    trim();
  }

  function onClick(e: MouseEvent) {
    // detail is 0 for keyboard clicks, which never end a drag.
    if (dragged.current && e.detail) dragged.current = false;
    else if (fromSearch(v!)) minimized.value = !min;
    else setHeight(null);
  }

  function onKeyDown(e: KeyboardEvent) {
    const step = { ArrowUp: 48, ArrowDown: -48 }[e.key];
    if (!step) return;
    e.preventDefault();
    if (min) minimized.value = false;
    else {
      setHeight(Math.max(height() + step, CLOSE_BELOW));
      trim();
    }
  }

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && dismiss();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen]);

  useEffect(() => {
    if (takesFocus) dialog.current?.focus();
  }, [takesFocus]);

  if (!v) return null;
  const hint = fromSearch(v)
    ? "Drag to resize, tap to minimize"
    : "Drag to resize, tap for full height";
  return (
    <>
      {!min && <div class="scrim" onClick={dismiss} />}
      <dialog
        open
        ref={dialog}
        tabIndex={-1}
        class={min ? "sheet glass min" : "sheet glass"}
      >
        <button
          type="button"
          class="grab-bar"
          aria-expanded={fromSearch(v) ? !min : undefined}
          aria-label={min ? undefined : hint}
          title={min ? "Expand" : hint}
          onClick={onClick}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onLostPointerCapture={onDragEnd}
        >
          <span class="grab" aria-hidden="true" />
          {min && (
            <span class="grab-title">
              {v.kind === "ref" ? v.r.reference : matchLabel()}
              <Icon name="chevron-up" />
            </span>
          )}
        </button>
        <div class="view">{render(v)}</div>
      </dialog>
    </>
  );
}

export function BackBtn(
  { label, onClick }: { label: string; onClick: () => void },
) {
  return (
    <button type="button" class="btn-subtle" onClick={onClick}>
      <Icon name="chevron-left" />
      {label}
    </button>
  );
}

/** Back link left, title centered, actions right. */
export function Head(
  { back, title, children }: {
    back?: ComponentChildren;
    title: string;
    children?: ComponentChildren;
  },
) {
  return (
    <div class="sheet-head">
      <div>{back}</div>
      <h2>{title}</h2>
      <div>{children}</div>
    </div>
  );
}
