import { useSyncExternalStore } from "react";
import type { LibraryLayout } from "@/api";
import type { FontTarget } from "@/fontActions";

/**
 * The details panel beside the library's list (components/FamilyDetails.tsx): whether it shows,
 * and the selection it's about. Kept outside App, so selecting a row draws the panel again and
 * not the whole window.
 *
 * Each layout remembers its own, on this computer only: Tiles starts with the panel (a card has
 * little room for words), Rows and Table without it. Without storage it's those.
 */
const KEY = "fontface.details";
const STARTS: Record<LibraryLayout, boolean> = { tiles: true, rows: false, table: false };

function load(): Record<LibraryLayout, boolean> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Record<LibraryLayout, unknown>>;
    const of = (l: LibraryLayout) => (typeof saved?.[l] === "boolean" ? (saved[l] as boolean) : STARTS[l]);
    return { tiles: of("tiles"), rows: of("rows"), table: of("table") };
  } catch {
    return STARTS;
  }
}

let shown = load();
let target: FontTarget | null = null;
const listeners = new Set<() => void>();
const tell = () => {
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function toggleDetails(layout: LibraryLayout): boolean {
  shown = { ...shown, [layout]: !shown[layout] };
  try {
    localStorage.setItem(KEY, JSON.stringify(shown));
  } catch {
    // Not saved; it still works for this session.
  }
  tell();
  return shown[layout];
}

/** The library's list reported its selection (null: nothing selected). */
export function setDetailsTarget(to: FontTarget | null) {
  if (to === target) return;
  target = to;
  tell();
}

export const useDetailsShown = (layout: LibraryLayout): boolean => useSyncExternalStore(subscribe, () => shown[layout]);
export const useDetailsTarget = (): FontTarget | null => useSyncExternalStore(subscribe, () => target);
