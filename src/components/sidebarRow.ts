import { cn } from "@/lib/utils";

/**
 * A sidebar row: Unicron's Nav Item (32px, its icon column, the neutral fill when it's the place
 * in view). Ours because a Nav Item takes no letters for an icon, no drag and drop, and no menu of
 * its own (gaps to close in Unicron).
 */
export const sidebarRow = (selected: boolean) =>
  cn(
    "group/item flex min-h-8 w-full items-center gap-2.5 rounded px-2.5 text-left",
    selected ? "type-ui-emphasis bg-sidebar-accent text-sidebar-accent-foreground" : "type-ui text-text-secondary hover:bg-surface-hover",
  );

/** A row's count, at its end. */
export const SIDEBAR_COUNT = "type-caption shrink-0 text-text-label tabular-nums";
