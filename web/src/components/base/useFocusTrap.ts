import { type RefObject, useEffect, useRef } from "react";

// While a panel or a question is open, the keyboard stays in it: Tab goes round, and Escape closes only the one on top. When
// it closes, the focus goes back to where it was.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';
const open: { el: () => HTMLElement | null; close?: () => void }[] = [];
export const focusables = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);

const onKey = (e: KeyboardEvent) => {
  const top = open[open.length - 1];
  const el = top?.el();
  if (!el) return;
  if (e.key === "Escape" && top.close) {
    e.stopImmediatePropagation();
    return top.close();
  }
  if (e.key !== "Tab") return;
  const all = focusables(el);
  if (!all.length) return e.preventDefault();
  const at = all.indexOf(document.activeElement as HTMLElement);
  const outside = !el.contains(document.activeElement);
  const to = outside || (!e.shiftKey && at === all.length - 1) ? all[0] : e.shiftKey && at <= 0 ? all[all.length - 1] : null;
  if (!to) return;
  e.preventDefault();
  to.focus();
};

// `close` is what Escape does. Without it, whoever uses this takes care of Escape.
export const useFocusTrap = (ref: RefObject<HTMLElement>, close?: () => void, on = true) => {
  // It is taken while drawing, before a field of the panel with autoFocus gets the focus.
  const from = useRef<HTMLElement | null>(null);
  if (!on) from.current = null;
  else if (!from.current) from.current = document.activeElement as HTMLElement | null;
  useEffect(() => {
    if (!on) return;
    const before = from.current;
    const me = { el: () => ref.current, close: close && (() => close()) };
    if (!open.length) window.addEventListener("keydown", onKey);
    open.push(me);
    if (ref.current && !ref.current.contains(document.activeElement)) ref.current.focus();
    return () => {
      open.splice(open.indexOf(me), 1);
      if (!open.length) window.removeEventListener("keydown", onKey);
      if (before?.isConnected) before.focus();
    };
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
};
