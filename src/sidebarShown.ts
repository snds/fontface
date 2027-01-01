import { useSyncExternalStore } from "react";

/**
 * Whether the sidebar shows. Hidden with its button or ⌘\ (Ctrl+\ on Windows), the key every app
 * on Unicron uses for it. Remembered on this computer only, like the sidebar's open rows
 * (tags/expanded.ts); without storage it starts shown.
 */
const KEY = "fontface.sidebar.hidden";
const listeners = new Set<() => void>();

function load(): boolean {
  try {
    return localStorage.getItem(KEY) !== "1";
  } catch {
    return true;
  }
}
let shown = load();

export const sidebarIsShown = () => shown;

export function setSidebarShown(to: boolean) {
  if (to === shown) return;
  shown = to;
  try {
    localStorage.setItem(KEY, to ? "0" : "1");
  } catch {
    // Not saved; it still works for this session.
  }
  for (const l of listeners) l();
}

/** Focus follows from one of the two buttons to the other, which takes its place. */
export function toggleSidebar() {
  const to = !shown;
  const moveFocus = !!document.activeElement?.closest("[data-sidebar], [data-sidebar-show]");
  setSidebarShown(to);
  if (moveFocus) requestAnimationFrame(() => document.querySelector<HTMLElement>(to ? "[data-sidebar-hide]" : "[data-page-top] [data-sidebar-show], [data-sidebar-show]")?.focus());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useSidebarShown = (): boolean => useSyncExternalStore(subscribe, () => shown);
