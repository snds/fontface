import type { PurchaseFind } from "./api.ts";

// What the Purchases view and its settings say about a download. Pure, so `npm run test:ui`
// covers it.

/** The page a download came from: a host to show, and whether it can be opened (https only). */
export function downloadSource(url: string | null): { host: string; url: string; openable: boolean } | null {
  try {
    if (!url) return null;
    const u = new URL(url);
    return { host: u.hostname.replace(/^www\./, ""), url, openable: u.protocol === "https:" };
  } catch {
    return null;
  }
}

/** "today", "yesterday", "December 29", or "December 29, 2025" in another year. */
export function dayWords(secs: number, now = new Date()): string {
  const day = new Date(secs * 1000);
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(now) - start(day)) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return day.toLocaleDateString("en-US", { month: "long", day: "numeric", year: day.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}

/** A few names, then how many more. */
export const shortList = (items: readonly string[], max = 3) =>
  items.length <= max ? items.join(", ") : `${items.slice(0, max).join(", ")} +${items.length - max} more`;

/** What to call a download: its families, or its file's name. */
export const findName = (find: Pick<PurchaseFind, "contents" | "name">) => (find.contents.families.length ? shortList(find.contents.families) : find.name);

/** What's in a download, before where it came from: "6 fonts", "license included". */
export function findFacts({ contents: c }: Pick<PurchaseFind, "contents">): string[] {
  return [
    `${c.fonts.length} ${c.fonts.length === 1 ? "font" : "fonts"}`,
    c.licenses.length ? "license included" : "no license file found",
    ...(c.trial ? ["looks like a trial"] : []),
    ...(c.skippedFonts.length ? [`${c.skippedFonts.length} web, app, or duplicate ${c.skippedFonts.length === 1 ? "file" : "files"} left out`] : []),
  ];
}

export const fileName = (path: string) => path.split(/[/\\]/).pop() || path;
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
