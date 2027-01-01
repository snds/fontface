import type { LibraryLayout } from "@/api";
import { Button } from "@unicron/ui/button";
import { Icon } from "@unicron/ui/icon";
import { Input } from "@unicron/ui/input";
import { Kbd } from "@unicron/ui/kbd";
import { IS_MAC, BarStart, dragRegion, useTitleBar } from "./TitleBar";
import { LayoutSwitch } from "./ViewOptions";
import { Tip } from "./Tip";
import { cn } from "@/lib/utils";

/** The search field's id, so ⌘F can focus it (also from a font page). */
export const LIBRARY_SEARCH_ID = "library-search";

interface Props {
  query: string;
  onQuery: (q: string) => void;
  /** The sidebar section the place is in, before its name ("Tags / Editorial"). */
  section?: string;
  /** The place in view. */
  title: string;
  /** After its name: what's listed and how many are on. */
  count?: string | false | null;
  /** What View options narrow the list to ("Active only"), with a button that clears it: a
   *  narrowed list always says so. */
  narrowed?: { label: string; onClear: () => void };
  layout: LibraryLayout;
  onLayout: (layout: LibraryLayout) => void;
  /** The View options button and its popover (on Adobe Fonts, its own buttons). */
  viewOptions?: React.ReactNode;
  /** The details panel beside the list: whether it shows, and the button that shows or hides it
   *  (none where the view has no panel). */
  details?: { shown: boolean; onToggle: () => void };
  /** On Purchases: Import…. */
  importing?: React.ReactNode;
  /** Only where you are: nothing here to search or arrange yet. */
  bare?: boolean;
  /** What the search field searches, when it isn't the library: "Search Google Fonts". */
  searchLabel?: string;
  /** Layouts the view can't show (the layout switch greys them out). */
  unavailableLayouts?: readonly LibraryLayout[];
}

/**
 * The list view's top bar: where you are and how much is in it, then Search, Import (Purchases),
 * the layout switch and View options (which also narrows the list: on or off, variable only).
 * How previews look (your own text, the size, the styling) is the preview bar's, at the bottom
 * of the list (PreviewBar.tsx).
 */
export function Toolbar({
  query,
  onQuery,
  section,
  title,
  count,
  narrowed,
  layout,
  onLayout,
  viewOptions,
  details,
  importing,
  bare,
  searchLabel = "Search fonts",
  unavailableLayouts,
}: Props) {
  const titleBar = useTitleBar();
  return (
    // On macOS this row is also the window's title bar (see TitleBar.tsx). It can be narrow (a
    // small window gives it well under 800px), so under 800px (a container query on the width
    // inside its padding) the layout switch folds into View options, search gets narrower and
    // the section's name goes. Search always keeps room to type, and nothing paints past the
    // window's edge.
    <header
      className="@container/toolbar flex h-12 shrink-0 items-center gap-2 overflow-hidden border-b pr-3 pl-4 select-none"
      {...dragRegion(titleBar)}
    >
      <BarStart />
      <div className="type-ui flex min-w-0 flex-1 items-baseline gap-2 whitespace-nowrap">
        {section && (
          <span aria-hidden className="shrink-0 text-text-label @max-[800px]/toolbar:hidden">
            {section} /
          </span>
        )}
        <h1 className="type-ui-emphasis min-w-12 fade-truncate">{title}</h1>
        {count && <span className="type-caption min-w-0 fade-truncate text-text-label tabular-nums">{count}</span>}
        {narrowed && (
          <span className="shrink-0 self-center">
            <Button variant="secondary" size="xs" aria-label={`${narrowed.label}. Show all`} onClick={narrowed.onClear}>
              {narrowed.label}
              <Icon name="close" size={14} />
            </Button>
          </span>
        )}
      </div>
      {!bare && (
      <>
      <div className="relative w-60 min-w-36 shrink-0 @max-[800px]/toolbar:w-44">
        <Icon name="search" size={16} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={LIBRARY_SEARCH_ID}
          type="search"
          placeholder={searchLabel}
          aria-label={searchLabel}
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          className={query ? "pl-8" : "pr-12 pl-8"}
        />
        {/* Gone once there are words, where the field's own clear button is. */}
        {!query && (
          <Kbd aria-hidden className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2">
            {IS_MAC ? "⌘F" : "Ctrl+F"}
          </Kbd>
        )}
      </div>
      {importing}
      <LayoutSwitch value={layout} onChange={onLayout} unavailable={unavailableLayouts} className="@max-[800px]/toolbar:hidden" />
      {viewOptions}
      {details && (
        // Goes with the panel where there's no room for it (FamilyDetails.tsx).
        <span data-details-toggle="" className={cn("rounded-full @max-[692px]/toolbar:hidden", details.shown && "bg-surface-selected")}>
          <Tip tip={details.shown ? "Hide details" : "Show details"} shortcut="Mod+.">
            <Button variant="ghost" size="icon-sm" aria-label="Details" aria-pressed={details.shown} onClick={details.onToggle}>
              <Icon name="open-panel--right" size={18} />
            </Button>
          </Tip>
        </span>
      )}
      </>
      )}
    </header>
  );
}
