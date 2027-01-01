import { cn } from "@/lib/utils";

// How a row looks in the Rows layout, and in the lists that read like it: Google Fonts' catalog
// and Adobe Fonts.

/** A row is 64px, or taller for a preview too big for that. */
export const rowHeight = (size: number) => Math.max(64, Math.round(size * 1.35) + 24);

/** `expands`: room before the name for the button that shows a family's styles. */
export const rowClass = (selected: boolean, ring: boolean, expands = true) =>
  cn(
    "group/row @container/row relative flex min-h-16 cursor-default items-center gap-5 rounded-lg py-2 pr-4",
    expands ? "pl-8" : "pl-4",
    selected ? "bg-surface-selected" : "hover:bg-surface-hover",
    ring && "outline-2 -outline-offset-2 outline-ring/60",
  );

/** The name's column, so every preview starts on one line. */
export const NAME_COLUMN = "flex w-52 shrink-0 flex-col gap-0.5 @max-[640px]/row:w-40";
export const META = "type-caption flex min-w-0 items-center gap-1 whitespace-nowrap text-text-label";
/** Small marks after the preview; gone where there's little room. */
export const MARKS = "type-caption flex shrink-0 items-center gap-1.5 text-text-label empty:hidden @max-[640px]/row:hidden";
