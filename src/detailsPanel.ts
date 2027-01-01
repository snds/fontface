import { useSyncExternalStore } from "react";
import type { LibraryLayout } from "@/api";
import type { FontTarget } from "@/fontActions";

/** Where a details panel can show: beside the list, by its layout; on a font page; and on its
 *  Characters tab, where it's about one character. */
export type DetailsPlace = LibraryLayout | "page" | "characters";

/**
 * The details panel beside the library's list (components/FamilyDetails.tsx) and on the font page:
 * whether it shows, and the list's selection it's about. Kept outside App, so selecting a row
 * draws the panel again and not the whole window.
 *
 * Each place remembers its own, on this computer only: Tiles starts with the panel (a card has
 * little room for words), and so does Characters; the others start without it. Without storage
 * it's those.
 */
const KEY = "fontface.details";
const STARTS: Record<DetailsPlace, boolean> = { tiles: true, rows: false, table: false, page: false, characters: true };

function load(): Record<DetailsPlace, boolean> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Record<DetailsPlace, unknown>>;
    const of = (place: DetailsPlace) => (typeof saved?.[place] === "boolean" ? (saved[place] as boolean) : STARTS[place]);
    return { tiles: of("tiles"), rows: of("rows"), table: of("table"), page: of("page"), characters: of("characters") };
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

export function toggleDetails(place: DetailsPlace): boolean {
  shown = { ...shown, [place]: !shown[place] };
  try {
    localStorage.setItem(KEY, JSON.stringify(shown));
  } catch {
    // Not saved; it still works for this session.
  }
  tell();
  return shown[place];
}

/** The library's list reported its selection (null: nothing selected). */
export function setDetailsTarget(to: FontTarget | null) {
  if (to === target) return;
  target = to;
  tell();
}

export const useDetailsShown = (place: DetailsPlace): boolean => useSyncExternalStore(subscribe, () => shown[place]);
export const useDetailsTarget = (): FontTarget | null => useSyncExternalStore(subscribe, () => target);
