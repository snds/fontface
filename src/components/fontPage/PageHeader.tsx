import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ActivationMode } from "@/api";
import { newTagsAsk, pageTarget, type FontActionId } from "@/fontActions";
import { activationIds, type Face, type Family } from "@/library";
import { Button } from "@unicron/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@unicron/ui/dropdown-menu";
import { Icon } from "@unicron/ui/icon";
import { Popover, PopoverContent, PopoverTrigger } from "@unicron/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@unicron/ui/select";
import { Tip } from "@/components/Tip";
import { summarize } from "@/fontState";
import { StateControl } from "@/components/ActivationSwitch";
import { FontActionItems, useFontActions } from "@/components/FontActions";
import { BarStart, dragRegion, useTitleBar } from "@/components/TitleBar";
import { cn } from "@/lib/utils";
import { TagPicker } from "@/tags/TagPicker";

/** Back: Cmd+[ on macOS, Alt+Left on Windows (App runs it). */
export const BACK_SHORTCUT = { mac: "Mod+[", other: "Alt+Left" };

/** A style's name in its family (grouping by name may have worked it out), with "(Variable)". */
export const styleLabel = (face: Face) => `${face.style}${face.primary.variable ? " (Variable)" : ""}`;

/** The Back button at the left of a page's top row: an icon, so its tooltip is its name. */
export function BackButton({ placeName, onBack }: { placeName: string; onBack: () => void }) {
  return (
    // The shortcut goes on aria-keyshortcuts.
    <Tip tip={`Back to ${placeName}`} shortcut={BACK_SHORTCUT}>
      <Button variant="ghost" size="icon-sm" aria-label={`Back to ${placeName}`} onClick={onBack}>
        <Icon name="arrow--left" size={20} />
      </Button>
    </Tip>
  );
}

/**
 * Whether a page's top row (`ref`) is narrower than `px`: the width at which its container query
 * (`@max-[px]/pagehead`) hides a button's words and leaves its icon. Such a button has a tooltip
 * with its name only while its words are hidden.
 */
export function useNarrowerThan(ref: React.RefObject<HTMLElement | null>, px: number): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The content box, as container queries measure it.
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < px));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, px]);
  return narrow;
}

interface Props {
  /** The page's tabs, in the row with the name. */
  tabs: React.ReactNode;
  /** Under the name: how many styles, and where the font is from. */
  facts: string;
  /** The panel beside the page: whether it shows, and what its button does. */
  details: { shown: boolean; onToggle: () => void };
  family: Family;
  /** The chosen style. */
  face: Face;
  placeName: string;
  headingRef: React.Ref<HTMLHeadingElement>;
  busy: Set<string>;
  onBack: () => void;
  onChoose: (faceKey: string) => void;
  onActivate: (ids: number[], active: boolean, scope?: ActivationMode | null) => void;
  /** Bumped by Cmd+T (or the Font menu's Tags…) to open the Tags popover; undefined while the
   *  ask is for another page (see `newTagsAsk`). */
  tagsAsk?: number;
}

/** What the More menu offers: the font actions the header doesn't show already. Compare and Pair
 *  are in it only while the header has no room for their buttons. */
const MORE: readonly FontActionId[] = ["familyGroup", "reveal", "copyPostScript", "remove"];
const MORE_NARROW: readonly FontActionId[] = ["compare", "pair", ...MORE];

/** The font page's More button: focus comes back to it from Family groups, and from Compare and
 *  Pair when they were in its menu. */
export const FONT_PAGE_MORE_ID = "font-page-more";
const COMPARE_ID = "font-page-compare";
const PAIR_ID = "font-page-pair";

/** Under this width Compare and Pair are in More. Under 860px the tabs take a row of their own
 *  (the header's container queries). */
const ROOMY = 1000;

/**
 * The font page's top row, 48px like the toolbar it replaces; on macOS it's part of the title
 * bar (drag it to move the window, double-click it to zoom). Back, the family name (the page's
 * heading) with its facts under it, the tabs, the style picker, the family switch or lock,
 * Compare and Pair, Tags (Cmd+T), More (Family Group…, Show in Finder, Copy PostScript Name,
 * Remove from Library…) and the details panel's button (Cmd+.). As it narrows, Compare and Pair
 * go into More, then the tabs take a second row.
 */
export function FontPageHeader({ tabs, facts, details, family, face, placeName, headingRef, busy, onBack, onChoose, onActivate, tagsAsk }: Props) {
  const titleBar = useTitleBar();
  const actions = useFontActions();
  const headerRef = useRef<HTMLElement>(null);
  const narrow = useNarrowerThan(headerRef, ROOMY);
  // Cmd+T opens Tags here: only an ask for this page that's newer than the last one seen (an
  // ask for a font page opened over this one leaves it alone; the first render isn't one).
  const [tagsOpen, setTagsOpen] = useState(false);
  // Each button's tooltip stays away while its own popup is open.
  const [moreOpen, setMoreOpen] = useState(false);
  const seenAsk = useRef(tagsAsk ?? 0);
  useEffect(() => {
    if (!newTagsAsk(seenAsk.current, tagsAsk)) return;
    seenAsk.current = tagsAsk!;
    setTagsOpen(true);
  }, [tagsAsk]);
  const target = pageTarget(family, face);
  const states = actions?.states(target);
  const summary = summarize(family.faces);
  // A lock says why in its own words, and a family partly on has its count beside the switch.
  const stateWord = summary.lock || (summary.on > 0 && summary.on < summary.total) ? null : summary.on > 0 ? "On" : "Off";
  return (
    <header
      ref={headerRef}
      className="@container/pagehead shrink-0 border-b px-3 select-none"
      {...dragRegion(titleBar)}
    >
      <div className="flex min-h-12 items-center gap-x-2 @max-[860px]/pagehead:flex-wrap">
        <BarStart />
        <BackButton placeName={placeName} onBack={onBack} />
        <div className="flex h-12 min-w-24 shrink flex-col justify-center @max-[860px]/pagehead:flex-1">
          {/* Focused when the page opens, so screen readers start here. */}
          <h1 ref={headingRef} tabIndex={-1} className="fade-truncate text-base leading-5 font-semibold outline-none">
            {family.name}
          </h1>
          <p className="type-caption fade-truncate text-text-label tabular-nums">{facts}</p>
        </div>
        <div className="ml-2 flex shrink-0 @max-[860px]/pagehead:order-last @max-[860px]/pagehead:ml-0 @max-[860px]/pagehead:basis-full @max-[860px]/pagehead:pb-2">
          {tabs}
        </div>
        <div className="ml-auto flex h-12 shrink-0 items-center gap-2">
          {family.faces.length > 1 && (
            <Select
              value={face.key}
              onValueChange={(key) => typeof key === "string" && onChoose(key)}
              items={family.faces.map((f) => ({ value: f.key, label: styleLabel(f) }))}
            >
              {/* It shows the style, not its own name, so its tooltip names it. */}
              <Tip tip="Style">
                <SelectTrigger size="sm" aria-label="Style" className="max-w-40 min-w-24">
                  <SelectValue />
                </SelectTrigger>
              </Tip>
              <SelectContent className="max-h-80">
                {family.faces.map((f) => (
                  <SelectItem key={f.key} value={f.key}>
                    <span className="truncate">{styleLabel(f)}</span>
                    <span className="ml-auto pl-3 font-mono text-xs text-muted-foreground">{f.primary.weight}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <StateControl
            state={summary}
            single={family.faces.length === 1}
            label={`Activate ${family.name}`}
            busy={family.switchable.some((f) => f.copies.some((c) => busy.has(c.path)))}
            srId="font-page-state"
            onSwitch={(on, scope) => onActivate(activationIds(family.switchable, on), on, scope)}
          />
          {/* The switch itself says it to screen readers. */}
          {stateWord && (
            <span aria-hidden className="type-ui -ml-0.5 w-5 text-text-secondary">
              {stateWord}
            </span>
          )}
          {!narrow && (
            <>
              <Button id={COMPARE_ID} variant="secondary" size="sm" disabled={!states?.compare.enabled} onClick={() => actions?.run("compare", target, { returnTo: COMPARE_ID })}>
                Compare…
              </Button>
              <Button id={PAIR_ID} variant="secondary" size="sm" disabled={!states?.pair.enabled} onClick={() => actions?.run("pair", target, { returnTo: PAIR_ID })}>
                Pair…
              </Button>
            </>
          )}
          <Popover open={tagsOpen} onOpenChange={setTagsOpen}>
            <Tip tip="Tags" shortcut="Mod+T" hide={tagsOpen}>
              <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Tags for ${family.name}`} />}>
                <Icon name="tag" size={18} />
              </PopoverTrigger>
            </Tip>
            <PopoverContent align="end">
              <TagPicker faces={family.faces} />
            </PopoverContent>
          </Popover>
          <DropdownMenu onOpenChange={setMoreOpen}>
            <Tip tip="More" hide={moreOpen}>
              {/* The id is on the trigger, so the tooltip, the menu and the button share it. */}
              <DropdownMenuTrigger id={FONT_PAGE_MORE_ID} render={<Button variant="ghost" size="icon-sm" aria-label="More" />}>
                <Icon name="overflow-menu--horizontal" size={18} />
              </DropdownMenuTrigger>
            </Tip>
            <DropdownMenuContent align="end" width="auto" className="min-w-56">
              <FontActionItems kind="dropdown" target={target} only={narrow ? MORE_NARROW : MORE} returnTo={FONT_PAGE_MORE_ID} />
            </DropdownMenuContent>
          </DropdownMenu>
          {/* Goes with the panel where there's no room for it. */}
          <span data-details-toggle="" className={cn("rounded-full @max-[696px]/pagehead:hidden", details.shown && "bg-surface-selected")}>
            <Tip tip={details.shown ? "Hide details" : "Show details"} shortcut="Mod+.">
              <Button variant="ghost" size="icon-sm" aria-label="Details" aria-pressed={details.shown} onClick={details.onToggle}>
                <Icon name="open-panel--right" size={18} />
              </Button>
            </Tip>
          </span>
        </div>
      </div>
    </header>
  );
}
