import { useEffect, useLayoutEffect, useMemo, useReducer, useRef } from "react";
import { flushSync } from "react-dom";
import { useVirtualizer } from "@tanstack/react-virtual";
import { addedAt, addedDateText } from "@/familyFacts";
import { stateWords, summarize } from "@/fontState";
import { activationIds, type Family } from "@/library";
import { usePreviewProfile } from "@/previewProfiles";
import { ContextMenuTrigger } from "@/components/ui/context-menu";
import { cn } from "@/lib/utils";
import { TagDots } from "@/tags/TagChips";
import { CutShort } from "../Tip";
import { StateControl, useStateWording } from "../ActivationSwitch";
import { FacePreview, MissingHint, SampleBadge } from "../FacePreview";
import { PREVIEW_BAR_SPACE } from "../PreviewBar";
import { activeInSight, describedBy, rowKey, useKeepFocus, type DisplayProps, type ListView, type Row } from "./LibraryPane";
import {
  areaHeight,
  firstVisibleIndex,
  GRID_PADDING,
  gridHeight,
  keptOffset,
  lettersSize,
  pageItems,
  reloadShift,
  rowCount,
  rowOf,
  rowStride,
  scrolledAnchor,
  TILE_GAP,
  tileColumns,
  tileHeight,
} from "./tileGrid";

/**
 * The Tiles layout: a grid of cards, one per family (or per style, with grouping off). Rows of
 * cards are virtualized with a fixed height for the preview size (tileGrid.ts), so nothing is
 * measured; two extra rows are drawn above and below. The column count follows the width at
 * every width (as many as fit, at least two, the cards stretching to fill the row), and when it
 * changes (or the size does) the first family showing stays at the top. When a reload
 * adds or removes cards above it (a scan filling the library in), the grid scrolls by whole rows
 * so it stays where it was, as Rows and Table do.
 *
 * It's a grid (role="grid", one Tab stop): the grid keeps focus and points at the active card
 * with aria-activedescendant. Left and Right go card by card, Up and Down by line; everything
 * else (selection, opening, menus, drag to tags) is LibraryPane's, as in the other layouts.
 */
export function FontTiles({ view, ...display }: DisplayProps & { view: ListView }) {
  const { rows, actions, activeIndex, reveal, focused, optionId, adapter } = view;
  const { size } = display;
  const scrollRef = useRef<HTMLDivElement>(null);
  // The grid's width inside its padding; null until measured. The window, the sidebar or
  // anything else resizing it draws the grid again only when the column count changes (in
  // between, the cards stretch by themselves), and before the next paint, so cards are never
  // shown squeezed into the old count.
  const width = useRef<number | null>(null);
  const drawn = useRef<{ columns: number | null; size: number }>({ columns: null, size });
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = (sync: boolean) => {
      width.current = Math.max(0, el.clientWidth - 2 * GRID_PADDING);
      if (tileColumns(width.current, drawn.current.size) === drawn.current.columns) return;
      if (sync) flushSync(() => redraw());
      else redraw();
    };
    measure(false);
    const observer = new ResizeObserver(() => measure(true));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const measured = width.current !== null;
  const columns = tileColumns(width.current ?? 0, size);
  useLayoutEffect(() => {
    drawn.current = { columns: measured ? columns : null, size };
  });
  const stride = rowStride(size);
  const height = tileHeight(size);
  const virtualizer = useVirtualizer({
    count: rowCount(rows.length, columns),
    getScrollElement: () => scrollRef.current,
    estimateSize: () => stride,
    paddingStart: GRID_PADDING,
    // Room under the last row, and when a row is scrolled into view, for the preview bar.
    paddingEnd: GRID_PADDING - TILE_GAP + PREVIEW_BAR_SPACE,
    scrollPaddingEnd: PREVIEW_BAR_SPACE,
    overscan: 2,
  });
  useKeepFocus(view);

  // The card at the top, by index and by key, kept up to date as the grid scrolls (see
  // scrolledAnchor). It stays at the top when the column count or the card size changes, and
  // where it was when a reload adds or removes cards above it.
  const anchor = useRef<{ index: number; key: string | undefined }>({ index: 0, key: undefined });
  const keyAt = (i: number) => (rows[i] ? rowKey(rows[i]) : undefined);
  const reset = `${view.resetKey}\u0000${view.top}`;
  const shown = useRef({ rows, columns, stride, reset });
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = { rows, columns, stride, reset };
    const resized = before.columns !== columns || before.stride !== stride;
    // Cards have a new height: positions from now on use it.
    if (resized) virtualizer.measure();
    // A new view, search or order goes to the top instead (below).
    if (before.reset !== reset) return;
    const was = anchor.current.index;
    if (before.rows !== rows) {
      const { key } = anchor.current;
      const at = key === undefined ? -1 : rows.findIndex((r) => rowKey(r) === key);
      // Gone: whichever card took its place.
      const index = at >= 0 ? at : Math.min(was, Math.max(0, rows.length - 1));
      anchor.current = { index, key: keyAt(index) };
    }
    if (resized) {
      const top = scrollRef.current?.scrollTop ?? 0;
      virtualizer.scrollToOffset(keptOffset(top, { index: was, columns: before.columns, stride: before.stride }, { index: anchor.current.index, columns, stride }));
    } else if (before.rows !== rows) {
      const shift = reloadShift(was, anchor.current.index, columns, stride);
      if (shift) virtualizer.scrollToOffset((scrollRef.current?.scrollTop ?? 0) + shift);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, columns, stride, reset]);

  // A new view or search starts at the top. (Declared after the effect above, so it wins.)
  useLayoutEffect(() => {
    anchor.current = { index: 0, key: keyAt(0) };
    virtualizer.scrollToOffset(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.resetKey, view.top]);

  // Key commands, keyboard focus and layout switches bring the active card into view, once the
  // grid knows how many cards fit across.
  const revealed = useRef(0);
  useEffect(() => {
    if (!measured) return;
    revealed.current = reveal;
    if (reveal && activeIndex >= 0) virtualizer.scrollToIndex(rowOf(activeIndex, columns), { align: "auto" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal, measured]);

  const activeRow = activeIndex >= 0 ? rowOf(activeIndex, columns) : -1;
  const activeItem = activeRow >= 0 ? virtualizer.getVirtualItems().find((item) => item.index === activeRow) : undefined;
  const scrollTop = virtualizer.scrollOffset ?? 0;
  const activeOnScreen = activeInSight(activeItem, scrollTop, virtualizer.scrollRect?.height ?? Infinity, reveal !== revealed.current, activeIndex);

  adapter.current = {
    element: scrollRef.current,
    across: columns,
    activeOnScreen,
    pageSize: () => pageItems(scrollRef.current?.clientHeight ?? 0, columns, stride),
    firstOnScreen: () => {
      const first = firstVisibleIndex(scrollRef.current?.scrollTop ?? 0, columns, stride);
      return rows[first] ? rowKey(rows[first]) : undefined;
    },
  };

  return (
    <ContextMenuTrigger
      render={
        <div
          ref={(el) => {
            scrollRef.current = el;
            adapter.current.element = el;
          }}
          {...view.container}
          onScroll={(e) => {
            // Also the scroll a column change makes: the anchor stays while its row is the top one.
            const index = scrolledAnchor(anchor.current.index, e.currentTarget.scrollTop, columns, stride);
            if (index !== anchor.current.index) anchor.current = { index, key: keyAt(index) };
          }}
          className={cn("min-h-0 flex-1 overflow-y-auto fade-y", actions.ring && !activeOnScreen ? "outline-2 -outline-offset-2 outline-ring/60" : "outline-none")}
          role="grid"
          aria-label="Fonts"
          aria-rowcount={rowCount(rows.length, columns)}
          aria-colcount={columns}
          aria-activedescendant={focused && activeItem ? optionId(activeIndex) : undefined}
        />
      }
    >
      {/* The height is worked out here rather than asked of the virtualizer, which only learns a
          new card height after this render: a scroll to keep the top card in place would stop
          short at the old height. */}
      <div className="relative" style={{ height: gridHeight(rows.length, columns, stride) + PREVIEW_BAR_SPACE }}>
        {measured &&
          virtualizer.getVirtualItems().map((item) => {
            const start = item.index * columns;
            return (
              <div
                key={item.key}
                role="row"
                aria-rowindex={item.index + 1}
                className="absolute top-0 left-0 grid w-full"
                style={{
                  transform: `translateY(${item.start}px)`,
                  height,
                  gap: TILE_GAP,
                  paddingInline: GRID_PADDING,
                  gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                }}
              >
                {rows.slice(start, start + columns).map((row, i) => (
                  <Tile key={rowKey(row)} {...display} actions={actions} row={row} id={optionId(start + i)} column={i + 1} height={height} />
                ))}
              </div>
            );
          })}
      </div>
    </ContextMenuTrigger>
  );
}

type TileProps = DisplayProps & { actions: ListView["actions"]; row: Row; id: string; column: number; height: number };

/** Profiles that draw the font's own name, so the font has the letters for "Aa". */
const HAS_LETTERS = new Set(["name", "trim", "case"]);

/** One card: "Aa" (or your own text, or a sample of a font with no letters) on a sunken area, then
 *  the name, the facts with tag dots, and on/off. The details panel has the rest in words. */
function Tile({ row, actions, id, column, height, previewText, size, busy, locations, onActivate, showAdded }: TileProps) {
  const family: Family = row.family;
  const single = !!family.ungroupedFrom;
  const key = rowKey(row);
  const selected = actions.selection.keys.has(key);
  const active = actions.selection.focus === key;
  const tab = active ? 0 : -1;
  const preview = usePreviewProfile(family.representative.primary);
  const copies = useMemo(() => family.faces.flatMap((f) => f.copies), [family]);
  const variable = family.faces.some((f) => f.primary.variable);
  const mono = family.faces.some((f) => f.primary.monospace);
  const count = family.faces.length;
  const styles = `${count} ${count === 1 ? "style" : "styles"}`;
  const state = summarize(family.faces);
  const wording = useStateWording();
  const label = `${family.name}${single ? "" : `, ${styles}`}${variable ? ", variable" : ""}, ${stateWords(state, wording)}`;
  const added = showAdded ? addedDateText(addedAt(family.faces)) : "";
  const places = [...new Set(copies.map(locations.describeCopy))].join("; ");
  const marks = [places && `In ${places}`, mono && "Monospaced", family.faces.some((f) => f.copies.length > 1) && "Has duplicate files", added && `Added ${added}`].filter(Boolean).join(". ");
  const letters = !previewText && (!preview.profile || HAS_LETTERS.has(preview.profile.kind));
  const facts = added ? `Added ${added}` : [!single && styles, variable && "variable", mono && "mono"].filter(Boolean).join(" · ");
  return (
    <div
      id={id}
      role="gridcell"
      aria-colindex={column}
      aria-selected={selected}
      aria-label={label}
      aria-describedby={describedBy(id, ["state", "tags", "sample", "marks"])}
      data-row-key={key}
      onClick={(e) => actions.onRowClick(e, key)}
      onDoubleClick={(e) => actions.onRowDoubleClick(e, row)}
      style={{ height }}
      className={cn(
        "group/row flex min-w-0 cursor-default flex-col overflow-hidden rounded-lg border",
        selected ? "border-line-strong bg-surface-selected" : "bg-card hover:bg-surface-hover",
        // Several selected: a stronger edge, since the fill alone is faint.
        selected && actions.selection.keys.size > 1 && "ring-2 ring-primary/70",
        active && actions.ring && "outline-2 outline-offset-2 outline-ring/60",
      )}
    >
      <div
        style={{ height: areaHeight(size) }}
        className={cn("relative flex shrink-0 items-center justify-center overflow-hidden bg-surface-sunken px-3", !state.lock && state.on === 0 && "text-text-label")}
      >
        {/* Centered while it fits; longer text starts at the left and fades at the right. */}
        <div className="max-w-full min-w-0">
          <FacePreview
            font={family.representative.primary}
            preview={preview}
            typed={letters ? "Aa" : previewText}
            own={single ? "full" : "family"}
            size={letters ? lettersSize(size) : size}
            family={family.name}
          />
        </div>
        <span className="absolute right-2 bottom-2 flex items-center gap-1.5">
          <SampleBadge profile={preview.profile} row={single ? "full" : "family"} id={`${id}-sample`} />
          <MissingHint text={previewText} profile={preview.profile} srId={`${id}-missing`} />
        </span>
      </div>
      <div className="flex min-h-0 flex-1 items-center gap-2 px-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <CutShort tip={family.name} handle={actions.tips}>
            <span className="type-ui-emphasis fade-truncate">{family.name}</span>
          </CutShort>
          <span className="type-caption flex min-w-0 items-center gap-1.5 text-text-label">
            {facts && (
              <span className="min-w-0 fade-truncate" aria-hidden>
                {facts}
              </span>
            )}
            <TagDots faces={family.faces} index={actions.index} srId={`${id}-tags`} tipHandle={actions.tips} />
          </span>
          {marks && (
            <span className="sr-only" id={`${id}-marks`}>
              {marks}.
            </span>
          )}
        </div>
        {/* No tag button on a card (there's no room): tag from the details panel, the right-click
            menu (Shift-F10), the selection bar, or by dragging onto a tag. */}
        <StateControl
          compact
          state={state}
          single={single}
          label={`Activate ${family.name}`}
          busy={family.switchable.some((face) => face.copies.some((c) => busy.has(c.path)))}
          tabIndex={tab}
          srId={`${id}-state`}
          tipHandle={actions.tips}
          onSwitch={(on, scope) => onActivate(activationIds(family.switchable, on), on, scope)}
        />
      </div>
    </div>
  );
}
