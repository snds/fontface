import type { FontSummary } from "@/api";
import type { Face } from "@/library";
import { CutShort, Tip, type TipHandle } from "@/components/Tip";
import { cn } from "@/lib/utils";
import { colorVar, type Tag } from "./api";
import type { Locations } from "./locations";
import { leafOf, type TagIndex } from "./model";

/**
 * A tag as a small pill: a dot in its color, then its name. Text stays in the body color. A
 * nested tag shows only its own part of the name; its whole name (and how many styles have it,
 * for a dashed one) is the tooltip on its words. `plain` (the Table): the dot and the name with
 * no pill; a tag only some styles have gets a ring for its dot. `tipHandle`: a list's shared
 * tooltip.
 */
export function TagChip({ tag, partial, plain, className, tipHandle }: { tag: Tag; partial?: string; plain?: boolean; className?: string; tipHandle?: TipHandle }) {
  const leaf = leafOf(tag.name);
  const words = (
    <CutShort tip={partial ? `${tag.name}: ${partial}` : tag.name} more={!!partial || leaf !== tag.name} handle={tipHandle}>
      <span className="fade-truncate" aria-hidden>
        {leaf}
      </span>
    </CutShort>
  );
  if (plain) {
    return (
      <span className={cn("type-caption flex max-w-40 min-w-0 items-center gap-1.5 text-text-secondary", className)}>
        <span
          className="size-2 shrink-0 rounded-full"
          style={partial ? { boxShadow: `inset 0 0 0 1.5px ${colorVar(tag.color)}` } : { background: colorVar(tag.color) }}
          aria-hidden
        />
        {words}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex h-5 max-w-40 shrink-0 items-center gap-1 rounded-full px-1.5 text-[11px] leading-none text-foreground",
        partial && "border border-dashed",
        className,
      )}
      style={{
        background: `color-mix(in oklch, ${colorVar(tag.color)} var(--tag-tint), transparent)`,
        borderColor: partial ? colorVar(tag.color) : undefined,
      }}
    >
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: colorVar(tag.color) }} aria-hidden />
      {words}
    </span>
  );
}

/**
 * The tags on some faces (one style, or a family's styles). A tag only some of them have is
 * drawn dashed. Shows at most `max`, then "+n"; `wrap` lets them take more than one line;
 * `plain` draws no pills, and only the first name where there's little room. `srId` goes on the screen-reader text ("Tags:
 * …", every tag), so a list row can point its description at it.
 */
export function TagChips({ faces, index, max = 3, wrap, plain, srId, tipHandle }: { faces: Face[]; index: TagIndex; max?: number; wrap?: boolean; plain?: boolean; srId?: string; tipHandle?: TipHandle }) {
  const counts = new Map<number, number>();
  for (const face of faces) for (const id of index.tagsOf(face)) counts.set(id, (counts.get(id) ?? 0) + 1);
  if (!counts.size) return null;
  const ordered = index.ordered.filter((n) => counts.has(n.tag.id)).map((n) => n.tag);
  const shown = ordered.slice(0, max);
  const rest = ordered.slice(max);
  const label = ordered
    .map((t) => (counts.get(t.id)! < faces.length ? `${t.name} (on ${counts.get(t.id)} of ${faces.length} styles)` : t.name))
    .join(", ");
  return (
    <span className={cn("flex min-w-0 items-center", plain && "@container/tags w-full", plain ? "gap-2.5" : "gap-1", wrap && "flex-wrap")}>
      <span className="sr-only" id={srId}>
        Tags: {label}.
      </span>
      {shown.map((t, i) => {
        const n = counts.get(t.id)!;
        return <TagChip key={t.id} tag={t} plain={plain} className={plain ? (i === 0 ? "min-w-0" : "@max-[176px]/tags:hidden") : undefined} partial={n < faces.length ? `${n} of ${faces.length} styles` : undefined} tipHandle={tipHandle} />;
      })}
      {/* A narrow Table column has room for one name. */}
      {plain && <MoreTags tags={ordered.slice(1)} tipHandle={tipHandle} className="@min-[176px]/tags:hidden" />}
      <MoreTags tags={rest} tipHandle={tipHandle} className={plain ? "@max-[176px]/tags:hidden" : undefined} />
    </span>
  );
}

/** "+2": tags there's no room for. The names it stands for are its tooltip. */
function MoreTags({ tags, className, tipHandle }: { tags: readonly Tag[]; className?: string; tipHandle?: TipHandle }) {
  if (!tags.length) return null;
  return (
    <Tip tip={tags.map((t) => t.name).join(", ")} handle={tipHandle} contentClassName="max-w-md">
      <span className={cn("shrink-0 text-[11px] text-text-label", className)} aria-hidden>
        +{tags.length}
      </span>
    </Tip>
  );
}

/**
 * The tags on some faces as colored dots (Tiles' card footer): at most `max`, then "+n". A tag
 * only some of them have is a ring instead of a dot. Every name is in the tooltip (the dots have
 * no words) and in the screen-reader text ("Tags: …", on `srId`), so the color is never the only
 * sign. `tipHandle`: a list's shared tooltip.
 */
export function TagDots({ faces, index, max = 4, srId, tipHandle }: { faces: Face[]; index: TagIndex; max?: number; srId?: string; tipHandle?: TipHandle }) {
  const counts = new Map<number, number>();
  for (const face of faces) for (const id of index.tagsOf(face)) counts.set(id, (counts.get(id) ?? 0) + 1);
  if (!counts.size) return null;
  const ordered = index.ordered.filter((n) => counts.has(n.tag.id)).map((n) => n.tag);
  const partial = (t: Tag) => counts.get(t.id)! < faces.length;
  const label = ordered.map((t) => (partial(t) ? `${t.name} (on ${counts.get(t.id)} of ${faces.length} styles)` : t.name)).join(", ");
  const rest = ordered.length - max;
  return (
    <Tip tip={ordered.map((t) => t.name).join(", ")} handle={tipHandle} contentClassName="max-w-md">
      <span className="flex shrink-0 items-center gap-1">
        <span className="sr-only" id={srId}>
          Tags: {label}.
        </span>
        {ordered.slice(0, max).map((t) => (
          <span
            key={t.id}
            aria-hidden
            className="size-2 rounded-full"
            style={partial(t) ? { boxShadow: `inset 0 0 0 1.5px ${colorVar(t.color)}` } : { background: colorVar(t.color) }}
          />
        ))}
        {rest > 0 && (
          <span className="text-[11px] text-muted-foreground" aria-hidden>
            +{rest}
          </span>
        )}
      </span>
    </Tip>
  );
}

/**
 * Where these copies are, in words: the source's name ("Google Fonts"), and how many more there
 * are ("Client work +1"), whose full list is the tooltip. `srId` goes on the screen-reader text
 * ("In …"), which has the folders too. `tipHandle`: a list's shared tooltip.
 */
export function PlaceNames({
  copies,
  locations,
  names: inOrder,
  srId,
  tipHandle,
}: {
  copies: FontSummary[];
  locations: Locations;
  /** The sources' names, when the list has them in an order of its own (the Table's Source sort). */
  names?: string[];
  srId?: string;
  tipHandle?: TipHandle;
}) {
  const names = inOrder ?? [...new Set(copies.map(locations.sourceOf))].filter(Boolean);
  const places = [...new Set(copies.map(locations.describeCopy))];
  if (!names.length) return null;
  const shown = (
    <span aria-hidden className="min-w-0 fade-truncate">
      {names[0]}
      {names.length > 1 && ` +${names.length - 1}`}
    </span>
  );
  return (
    <>
      <span className="sr-only" id={srId}>
        In {places.join("; ")}.
      </span>
      {names.length > 1 ? (
        <Tip tip={names.join(", ")} handle={tipHandle} contentClassName="max-w-md">
          {shown}
        </Tip>
      ) : (
        shown
      )}
    </>
  );
}
