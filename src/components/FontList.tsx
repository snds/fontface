import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { addedAt, addedDateText, faceAddedAt } from "@/familyFacts";
import { stateWords, summarize, type StateSummary } from "@/fontState";
import { activationIds, type Face, type Family } from "@/library";
import { usePreviewProfile } from "@/previewProfiles";
import { Badge } from "@unicron/ui/badge";
import { Button } from "@unicron/ui/button";
import { ContextMenuTrigger } from "@/components/ui/context-menu";
import { Icon } from "@unicron/ui/icon";
import { cn } from "@/lib/utils";
import { PlaceNames, TagDots } from "@/tags/TagChips";
import { StateControl, useStateWording } from "./ActivationSwitch";
import { CopiesBadge, FacePreview, MissingHint, SampleBadge } from "./FacePreview";
import { PREVIEW_BAR_SPACE } from "./PreviewBar";
import { Tip } from "./Tip";
import { activeInSight, describedBy, rowKey, RowTagButton, useKeepFocus, type DisplayProps, type ListView, type Row } from "./library/LibraryPane";

/** A row is 64px, or taller for a preview too big for that. */
const rowHeight = (size: number) => Math.max(64, Math.round(size * 1.35) + 24);

/**
 * The Rows layout: families, with the styles of expanded families under them. Only rows on
 * screen exist (virtualized, measured as they draw). It's a listbox: the list itself keeps focus
 * and points at the active row with aria-activedescendant (see LibraryPane, which owns the
 * selection, keyboard and menus for every layout). Only the active row's own controls (expand,
 * tags, switch) are in the Tab order, so Tab leaves the list in one step.
 */
export function FontList({ view, ...display }: DisplayProps & { view: ListView }) {
  const { rows, actions, activeIndex, reveal, focused, optionId, adapter } = view;
  const { size } = display;
  const scrollRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight(size),
    getItemKey: (i) => {
      const row = rows[i];
      return row.kind === "family" ? `f:${row.family.id}` : `s:${row.face.key}:${row.family.id}`;
    },
    // Keep the row at the top of the view in place when rows are added above it, so the list
    // doesn't jump while a scan fills it in.
    anchorTo: "end",
    paddingStart: 6,
    // Room under the last row, and when a row is scrolled into view, for the preview bar.
    paddingEnd: PREVIEW_BAR_SPACE,
    scrollPaddingEnd: PREVIEW_BAR_SPACE,
    overscan: 6,
  });
  // A focused switch or button whose row scrolls out of the drawn ones hands focus back to the list.
  useKeepFocus(view);

  // A new view or search, or a new order with nothing active, starts at the top. (Declared
  // after the virtualizer so this runs after its scroll anchoring, and wins.)
  useLayoutEffect(() => {
    virtualizer.scrollToOffset(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.resetKey, view.top]);

  // Key commands, keyboard focus and layout switches bring the active row into view (clicks
  // don't scroll the list). Only when asked: later changes to where the row is never scroll by
  // themselves.
  const revealed = useRef(0);
  useEffect(() => {
    revealed.current = reveal;
    if (reveal && activeIndex >= 0) virtualizer.scrollToIndex(activeIndex, { align: "auto" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);

  const activeItem = activeIndex >= 0 ? virtualizer.getVirtualItems().find((item) => item.index === activeIndex) : undefined;
  // Drawn (rows just past the edges are too) and in sight. Up to date whenever the virtualizer
  // renders (its range changes, or a scroll starts or ends).
  const scrollTop = virtualizer.scrollOffset ?? 0;
  const activeOnScreen = activeInSight(activeItem, scrollTop, virtualizer.scrollRect?.height ?? Infinity, reveal !== revealed.current, activeIndex);

  adapter.current = {
    element: scrollRef.current,
    across: 1,
    activeOnScreen,
    pageSize: () => Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? 0) / rowHeight(size))),
    firstOnScreen: () => {
      const top = scrollRef.current?.scrollTop ?? 0;
      const item = virtualizer.getVirtualItems().find((i) => i.start + i.size / 2 >= top);
      return item ? rowKey(rows[item.index]) : undefined;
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
          // Keyboard focus shows on the active row; while that row is out of sight, on the list itself.
          className={cn("min-h-0 flex-1 overflow-y-auto fade-y", actions.ring && !activeOnScreen ? "outline-2 -outline-offset-2 outline-ring/60" : "outline-none")}
          role="listbox"
          aria-label="Fonts"
          aria-activedescendant={focused && activeItem ? optionId(activeIndex) : undefined}
        />
      }
    >
      <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => {
          const row = rows[item.index];
          const rowProps = { ...display, actions, row, id: optionId(item.index), position: item.index + 1, count: rows.length };
          return (
            <div
              key={item.key}
              data-index={item.index}
              data-row-key={rowKey(row)}
              ref={virtualizer.measureElement}
              className="absolute inset-x-2 top-0"
              style={{ transform: `translateY(${item.start}px)` }}
            >
              {row.kind === "family" ? <FamilyRow {...rowProps} family={row.family} /> : <FaceRow {...rowProps} face={row.face} />}
            </div>
          );
        })}
      </div>
    </ContextMenuTrigger>
  );
}

const rowClass = (selected: boolean, ring: boolean) =>
  cn(
    "group/row @container/row relative flex min-h-16 cursor-default items-center gap-5 rounded-lg py-2 pr-4 pl-8",
    selected ? "bg-surface-selected" : "hover:bg-surface-hover",
    ring && "outline-2 -outline-offset-2 outline-ring/60",
  );

/** The name's column, so every preview starts on one line. */
const NAME_COLUMN = "flex w-52 shrink-0 flex-col gap-0.5 @max-[640px]/row:w-40";
const META = "type-caption flex min-w-0 items-center gap-1 whitespace-nowrap text-text-label";

/** The preview, quieter while the font is off, as its switch says. */
const previewClass = (state: StateSummary) => cn("min-w-0 flex-1", !state.lock && state.on === 0 && "text-text-label");

type RowProps = DisplayProps & { actions: ListView["actions"]; row: Row; id: string; position: number; count: number };

/** The option's own attributes and handlers. Its name is short (name, styles, on/off), so the
 *  arrow keys move quickly; the rest of what the row shows is its description. */
function optionProps({ actions, id, position, count, row }: RowProps, label: string, description: string) {
  const key = rowKey(row);
  const selected = actions.selection.keys.has(key);
  const active = actions.selection.focus === key;
  return {
    selected,
    active,
    attrs: {
      id,
      role: "option" as const,
      "aria-selected": selected,
      "aria-setsize": count,
      "aria-posinset": position,
      "aria-label": label,
      "aria-describedby": description,
      className: rowClass(selected, active && actions.ring),
      onClick: (e: React.MouseEvent) => actions.onRowClick(e, key),
      onDoubleClick: (e: React.MouseEvent) => actions.onRowDoubleClick(e, row),
    },
  };
}

function FamilyRow(props: RowProps & { family: Family }) {
  const { family, row, expanded, onToggleExpanded, previewText, size, busy, locations, onActivate, actions, showAdded } = props;
  // "Group styles into families" off: one style on its own, named "Family Style".
  const single = !!family.ungroupedFrom;
  const isOpen = expanded.has(family.id);
  const duplicates = family.faces.some((f) => f.copies.length > 1);
  const key = rowKey(row);
  const copies = useMemo(() => family.faces.flatMap((f) => f.copies), [family]);
  const preview = usePreviewProfile(family.representative.primary);
  const variable = family.faces.some((f) => f.primary.variable);
  const styles = `${family.faces.length} ${family.faces.length === 1 ? "style" : "styles"}`;
  const mono = family.faces.some((f) => f.primary.monospace);
  const state = summarize(family.faces);
  const wording = useStateWording();
  const label = `${family.name}${single ? "" : `, ${styles}`}${variable ? ", variable" : ""}, ${stateWords(state, wording)}`;
  const added = showAdded ? addedDateText(addedAt(family.faces)) : "";
  const marks = [mono && "Monospaced", duplicates && "Has duplicate files", added && `Added ${added}`].filter(Boolean).join(". ");
  const { active, attrs } = optionProps(props, label, describedBy(props.id, ["state", "marks"]));
  const tab = active ? 0 : -1;
  const facts = [
    // As the Table's Weights column and the Weight sort have it (familyGroups.traitsOf).
    single ? `${family.representative.traits.weight}${family.representative.traits.italic ? " italic" : ""}` : styles,
    variable && "variable",
    mono && "mono",
  ].filter(Boolean);
  return (
    <div {...attrs}>
      {!single && (
        // An icon only: its name ("Expand", "Collapse") is its tooltip. In the row's margin, so
        // names line up with and without it.
        <Tip handle={actions.tips} tip={isOpen ? "Collapse" : "Expand"}>
          <Button
            variant="ghost"
            size="icon-xs"
            className="absolute top-1/2 left-1 size-6 -translate-y-1/2"
            aria-label={isOpen ? `Collapse ${family.name}` : `Expand ${family.name}`}
            aria-expanded={isOpen}
            tabIndex={tab}
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpanded(family.id);
            }}
          >
            <Icon name="chevron--right" size={16} className={cn("text-text-label transition-transform", isOpen && "rotate-90")} />
          </Button>
        </Tip>
      )}
      <div className={NAME_COLUMN}>
        <span className="type-ui-emphasis fade-truncate">{family.name}</span>
        <span className={META}>
          <span className="shrink-0">{facts.join(" · ")} ·</span>
          <PlaceNames copies={copies} locations={locations} srId={`${props.id}-places`} tipHandle={actions.tips} />
          <TagDots faces={family.faces} index={actions.index} srId={`${props.id}-tags`} tipHandle={actions.tips} />
          {marks && (
            <span className="sr-only" id={`${props.id}-marks`}>
              {marks}.
            </span>
          )}
        </span>
      </div>
      <div className={previewClass(state)}>
        <FacePreview font={family.representative.primary} preview={preview} typed={previewText} own={single ? "full" : "family"} size={size} family={family.name} />
      </div>
      <span className="type-caption flex shrink-0 items-center gap-1.5 text-text-label empty:hidden @max-[640px]/row:hidden">
        {added && (
          <span className="whitespace-nowrap" aria-hidden>
            Added {added}
          </span>
        )}
        {duplicates && (single ? <CopiesBadge face={family.faces[0]} /> : <Badge variant="outline">Duplicates</Badge>)}
        <SampleBadge profile={preview.profile} row={single ? "full" : "family"} id={`${props.id}-sample`} />
        <MissingHint text={previewText} profile={preview.profile} srId={`${props.id}-missing`} />
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <RowTagButton rowKey={key} actions={actions} label={family.name} tabIndex={tab} />
        <StateControl
          state={state}
          single={single}
          label={`Activate ${family.name}`}
          busy={family.switchable.some((face) => face.copies.some((c) => busy.has(c.path)))}
          tabIndex={tab}
          words
          srId={`${props.id}-state`}
          tipHandle={actions.tips}
          onSwitch={(on, scope) => onActivate(activationIds(family.switchable, on), on, scope)}
        />
      </span>
    </div>
  );
}

function FaceRow(props: RowProps & { face: Face }) {
  const { face, row, previewText, size, busy, locations, onActivate, actions, showAdded } = props;
  const font = face.primary;
  const preview = usePreviewProfile(font);
  const key = rowKey(row);
  // Its style in the family it's listed under (grouping by name may have worked it out).
  const style = `${face.style}${font.variable ? " (Variable)" : ""}`;
  const state = summarize([face]);
  const wording = useStateWording();
  const label = `${style}, ${face.family}, ${stateWords(state, wording)}`;
  const added = showAdded ? addedDateText(faceAddedAt(face)) : "";
  const { active, attrs } = optionProps(props, label, describedBy(props.id, ["state", "copies", "added"]));
  const tab = active ? 0 : -1;
  return (
    // Inset one step past the family's name, with a rail under the family's chevron, so the styles
    // read as the family's. The name's column gives up the inset, so previews keep one line.
    <div {...attrs} className={cn(attrs.className, "pl-13 before:absolute before:inset-y-0 before:left-4 before:w-px before:bg-border")}>
      <div className={cn(NAME_COLUMN, "w-47 @max-[640px]/row:w-35")}>
        <span className="type-ui fade-truncate">{face.style}</span>
        <span className={META}>
          <span className="shrink-0">
            {[`${font.weight}${font.italic ? " italic" : ""}`, font.variable && "variable"].filter(Boolean).join(" · ")} ·
          </span>
          <PlaceNames copies={face.copies} locations={locations} srId={`${props.id}-places`} tipHandle={actions.tips} />
          <TagDots faces={[face]} index={actions.index} srId={`${props.id}-tags`} tipHandle={actions.tips} />
        </span>
      </div>
      <div className={previewClass(state)}>
        <FacePreview font={font} preview={preview} typed={previewText} own="full" size={size} />
      </div>
      <span className="type-caption flex shrink-0 items-center gap-1.5 text-text-label empty:hidden @max-[640px]/row:hidden">
        {added && (
          <span className="whitespace-nowrap" id={`${props.id}-added`}>
            Added {added}
          </span>
        )}
        <CopiesBadge face={face} srId={`${props.id}-copies`} />
        <SampleBadge profile={preview.profile} row="full" id={`${props.id}-sample`} />
        <MissingHint text={previewText} profile={preview.profile} srId={`${props.id}-missing`} />
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <RowTagButton rowKey={key} actions={actions} label={`${face.family} ${face.style}`} tabIndex={tab} />
        <StateControl
          state={state}
          single
          label={`Activate ${face.family} ${face.style}`}
          busy={face.copies.some((c) => busy.has(c.path))}
          tabIndex={tab}
          words
          srId={`${props.id}-state`}
          tipHandle={actions.tips}
          onSwitch={(on, scope) => onActivate(activationIds([face], on), on, scope)}
        />
      </span>
    </div>
  );
}
