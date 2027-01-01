import { SECTION_STARTS_OPEN, SECTIONS } from "@/sidebar";
import { setOpen, toggleOpen } from "./expanded";
import { buildIndex } from "./model";
import { organizeNow } from "./store";

/** The open-state id (see expanded.ts) of a tag row with tags inside it. */
export const tagOpenId = (id: number) => `tag:${id}`;

/**
 * Brings a tag's row into sight in the sidebar: opens the tags above it (its group is
 * always open; a closed Tags section stays closed, see followTag). Does nothing for a tag in Built-in while Settings › Sidebar hides that
 * group (`builtinHidden`).
 */
export function revealTag(id: number, builtinHidden: boolean) {
  const { tags, byKey } = organizeNow();
  const index = buildIndex(tags, byKey);
  if (!index.byId.has(id)) return;
  const group = index.groupOf(id);
  if (group === "builtin" && builtinHidden) return;
  for (const above of index.lineage.get(id)?.slice(1) ?? []) toggleOpen(tagOpenId(above), true);
}

/** Focus is nowhere (its element went away), or on a toast that is about to go. */
function focusLost(): boolean {
  const el = document.activeElement;
  return !el || el === document.body || !!el.closest("[data-sonner-toast]");
}

/**
 * After a tag moved: brings its row into sight and, once it's drawn, puts keyboard focus on it.
 * The row it was in, and a menu opened from there, are gone, so focus would otherwise drop to
 * the top of the window. With `force` unset, only if focus was lost like that, so a slow move or
 * an Undo doesn't pull focus from wherever the user has gone since. If the row isn't shown
 * (it's in Built-in and that's hidden), focus goes to the Tags section instead.
 */
export function followTag(id: number, builtinHidden: boolean, force = false) {
  setOpen(SECTIONS.tags.openId, true, SECTION_STARTS_OPEN);
  revealTag(id, builtinHidden);
  // A frame later: the row is drawn, and a closing menu has already put focus where it could.
  requestAnimationFrame(() => {
    if (!force && !focusLost()) return;
    const section = document.querySelector("[data-tags-section]");
    const to =
      document.querySelector<HTMLElement>(`[data-tag-id="${id}"] [data-tag-link]`) ??
      section?.querySelector<HTMLElement>("[data-tag-link]") ??
      section?.querySelector<HTMLElement>("button");
    to?.focus();
  });
}
