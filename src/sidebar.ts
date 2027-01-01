/**
 * The sidebar's sections, its menus and when a row shows its count. Pure (no React, no DOM), so
 * `npm run test:ui` covers it; src/components/Sidebar.tsx and src/tags/TagsSection.tsx draw it.
 *
 * The sidebar has three sections and no headings. Library (All Fonts and the smart entries) comes
 * first. A thin divider with a small icon starts Sources, and another starts Tags. A divider is a
 * button: a click (or Left and Right) collapses or expands its section, and a right-click (or
 * Shift-F10) opens the section's menu. The "+" at the bottom of the sidebar makes a new tag, adds
 * a folder, or imports fonts or tags.
 */

export type SidebarSection = "sources" | "tags";

export interface SectionInfo {
  /** Its name: what screen readers hear for its group of rows. */
  label: string;
  /** Material Symbols name, drawn outlined on the divider. */
  icon: IconName;
  /** Its open state's id in the sidebar's open-rows store (src/tags/expanded.ts). Sections start
   *  open, so only a collapsed one is remembered. */
  openId: string;
}

export const SECTIONS: Record<SidebarSection, SectionInfo> = {
  sources: { label: "Sources", icon: "workspace--import", openId: "section:sources" },
  tags: { label: "Tags", icon: "tag", openId: "section:tags" },
};

/** Sections start open. */
export const SECTION_STARTS_OPEN = true;

/**
 * Whether the view moving from source `before` to source `now` (sourceOf: null for the Library's
 * rows and tags) expands Sources when it's collapsed. It does when the view moves to a source by
 * other means than its row (Add Folder…, Import Purchased Fonts…), so the place in view keeps its
 * row, with its count and scan, and focus can go back to it; revealTag does the same for Tags.
 * Not while the view stays put, so collapsing Sources with a source in view keeps it collapsed.
 */
export const sourceRevealed = (before: string | null, now: string | null): boolean => now !== null && now !== before;

/** The divider's icon-only button's name, which its tooltip shows too: "Collapse Sources", or for
 *  a divider that doesn't collapse (Tags, whose click opens its menu), the section's name. */
export function dividerLabel(section: SidebarSection, { open, collapsible }: { open: boolean; collapsible: boolean }): string {
  const { label } = SECTIONS[section];
  if (!collapsible) return label;
  return `${open ? "Collapse" : "Expand"} ${label}`;
}

// ------------------------------------------------------------------------------------- counts
import type { IconName } from "@unicron/ui/icon";

/**
 * Where a row is. Library's rows (All Fonts and the smart entries) and the tag groups' headings
 * (My tags, Built-in, which count tags) always show their count. Sources and tags show theirs only
 * while the row is hovered, has keyboard focus or is the place being viewed, so the sidebar stays
 * quiet. Screen readers hear every count either way.
 */
export type CountPlace = "library" | "group" | "source" | "tag";

/** "always", or only on "hover" (keyboard focus and the place being viewed too). */
export type CountShown = "always" | "hover";

export function countShown(place: CountPlace, selected: boolean): CountShown {
  if (place === "library" || place === "group") return "always";
  return selected ? "always" : "hover";
}

/*
 * Keyboard focus in a row is `group-has-[:focus-visible]/item` (the row is a Tailwind
 * `group/item`), not `group-focus-within/item`: Chromium-based web views (Windows, Linux) focus a
 * button on click, so a click on a row would count as focus and swap the count of the row just
 * picked for its buttons. The classes are written out in full so Tailwind finds them.
 */

/** The classes for a row's own buttons (Rescan, Remove): shown on hover and keyboard focus. */
export const ROW_ACTIONS_CLASS = "hidden group-has-[:focus-visible]/item:flex group-hover/item:flex";

/**
 * The classes for a row's count. It keeps its room while it's hidden (`invisible`), so names never
 * move when it shows. `swaps`: the row shows its own buttons (Rescan, Remove) on hover and
 * keyboard focus, in the count's place, so the count hides then.
 */
export function countClass(shown: CountShown, swaps: boolean): string {
  if (shown === "always") return swaps ? "group-has-[:focus-visible]/item:hidden group-hover/item:hidden" : "";
  return swaps
    ? "invisible group-has-[:focus-visible]/item:hidden group-hover/item:hidden"
    : "invisible group-has-[:focus-visible]/item:visible group-hover/item:visible";
}

/** A style count in words, for screen readers: "1 style", "1,234 styles". */
export const stylesSaid = (n: number) => `${n.toLocaleString()} ${n === 1 ? "style" : "styles"}`;

// -------------------------------------------------------------------------------------- menus

/** A command in one of the sidebar's own menus. */
export type SidebarCommand =
  | "newTag"
  | "addFolder"
  | "importPurchases"
  | "importTags"
  | "exportTags"
  | "openAllTags"
  | "closeAllTags"
  | "toggleSection";

export interface MenuEntry {
  id: SidebarCommand;
  label: string;
  /** Material Symbols name. */
  icon: IconName;
  disabled?: boolean;
}

/** A menu: its entries in order, with "-" for a separator. */
export type MenuLine = MenuEntry | "-";

const NEW_TAG: MenuEntry = { id: "newTag", label: "New Tag…", icon: "tag--add" };
const ADD_FOLDER: MenuEntry = { id: "addFolder", label: "Add Folder…", icon: "folder--add" };
const IMPORT_TAGS: MenuEntry = { id: "importTags", label: "Import Tags…", icon: "download" };

/** What the sidebar shows, as far as its menus care (Settings › Sidebar). */
export interface MenuContext {
  /** The Purchases source is shown. */
  purchases: boolean;
  /** The Tags section is shown. */
  tags: boolean;
}

/** The "+" at the bottom of the sidebar: make a tag, add a folder, or import fonts or tags. Tag
 *  commands only while Tags shows, Purchases' only while Purchases does. */
export function addMenu({ purchases, tags }: MenuContext): MenuLine[] {
  const make: MenuEntry[] = [...(tags ? [NEW_TAG] : []), ADD_FOLDER];
  const imports: MenuEntry[] = [
    ...(purchases ? [{ id: "importPurchases", label: "Import Purchased Fonts…", icon: "shopping-bag" } as const] : []),
    ...(tags ? [IMPORT_TAGS] : []),
  ];
  return imports.length ? [...make, "-", ...imports] : make;
}

/** "Collapse Section" or "Expand Section", last in a divider's menu. */
function toggleEntry(open: boolean): MenuEntry {
  return open
    ? { id: "toggleSection", label: "Collapse Section", icon: "collapse-all" }
    : { id: "toggleSection", label: "Expand Section", icon: "expand-all" };
}

export interface DividerMenuContext {
  /** The section's rows show. */
  open: boolean;
  /** Tags: there's at least one tag (Export needs one). */
  anyTags?: boolean;
  /** Tags: some tag has tags inside it (Open and Close All Tags need one). */
  anyNested?: boolean;
}

/** A divider's menu. Sources: Add Folder…, then Collapse (or Expand) Section. Tags, which is
 *  always shown: New Tag…, Import Tags…, Export Tags…, then Open and Close All Tags. */
export function dividerMenu(section: SidebarSection, ctx: DividerMenuContext): MenuLine[] {
  if (section === "sources") return [ADD_FOLDER, "-", toggleEntry(ctx.open)];
  const out: MenuLine[] = [
    NEW_TAG,
    IMPORT_TAGS,
    { id: "exportTags", label: "Export Tags…", icon: "share", disabled: !ctx.anyTags },
  ];
  if (ctx.anyNested) {
    out.push(
      "-",
      { id: "openAllTags", label: "Open All Tags", icon: "chevron--sort" },
      { id: "closeAllTags", label: "Close All Tags", icon: "collapse-rows" },
    );
  }
  return out;
}
