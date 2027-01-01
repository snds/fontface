import { Icon } from "@unicron/ui/icon";
import { Input } from "@unicron/ui/input";
import { sidebarRow } from "@/components/sidebarRow";
import { dragRegion, useTitleBar } from "@/components/TitleBar";
import { cn } from "@/lib/utils";
import { SECTION_LIST, type SectionId } from "./parts";

/** The search field's id, so Cmd+, can focus it while settings are open. */
export const SETTINGS_SEARCH_ID = "settings-search";

/**
 * The sidebar while settings are open: a way back to the library, the search, then the
 * sections. Same width, color, rows and top strip as the library sidebar, so the window keeps its
 * shape. It can't be hidden: it's the only way around Settings.
 */
export function SettingsNav({
  current,
  query,
  onQuery,
  searchRef,
  onSection,
  onBack,
}: {
  current: SectionId;
  /** The search. While there is one, results come from every section, so none is marked. */
  query: string;
  onQuery: (q: string) => void;
  searchRef: React.Ref<HTMLInputElement>;
  onSection: (id: SectionId) => void;
  onBack: () => void;
}) {
  const titleBar = useTitleBar();
  const searching = query.trim().length > 0;
  return (
    <aside className="flex min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      {/* macOS: the window buttons sit here, and the strip moves the window (see TitleBar.tsx). */}
      {titleBar && <div className="h-12 shrink-0 select-none" {...dragRegion(true)} />}
      <nav aria-label="Settings" className={cn("flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto fade-y px-2.5 pb-3", !titleBar && "pt-3")}>
        {/* Its shortcut shows on it; screen readers hear it from aria-keyshortcuts. */}
        <button type="button" className={cn(sidebarRow(false), "shrink-0")} aria-keyshortcuts="Escape" onClick={onBack}>
          <Icon name="arrow--left" size={18} />
          <span className="min-w-0 flex-1 fade-truncate">Back to Library</span>
          <kbd className="type-caption text-text-label" aria-hidden>
            esc
          </kbd>
        </button>
        <div className="relative mt-2 mb-2.5 shrink-0">
          <Icon name="search" size={16} className="pointer-events-none absolute top-1/2 left-2.5 z-10 -translate-y-1/2 text-text-label" />
          <Input
            ref={searchRef}
            id={SETTINGS_SEARCH_ID}
            type="search"
            placeholder="Search settings"
            aria-label="Search settings"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.preventDefault();
                onQuery("");
              }
            }}
            className="pl-8"
          />
        </div>
        {SECTION_LIST.map((s) => {
          const selected = !searching && s.id === current;
          return (
            <button key={s.id} type="button" className={cn(sidebarRow(selected), "shrink-0")} aria-current={selected ? "page" : undefined} onClick={() => onSection(s.id)}>
              <Icon name={s.icon} size={18} />
              <span className="min-w-0 flex-1 fade-truncate">{s.label}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
