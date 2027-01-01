import { useCallback, useEffect, useId, useRef } from "react";
import type { Folder, ScanProgress, ServiceInfo, SidebarSections, SkippedFiles } from "@/api";
import { INSTALLED_LABEL, SYSTEM_FONTS_ICON, type Family, type LibraryView, type PlaceCounts } from "@/library";
import { smartRows, sourceFolders, sourceOf, sourceRows, sourceView, type SourceKey } from "@/places";
import { addMenu, countClass, countShown, ROW_ACTIONS_CLASS, SECTION_STARTS_OPEN, SECTIONS, sectionMenu, sourceRevealed, stylesSaid, type SidebarCommand } from "@/sidebar";
import { skippedTotal, sumSkipped } from "@/skippedFiles";
import { Button } from "@unicron/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@unicron/ui/dropdown-menu";
import { Icon, type IconName } from "@unicron/ui/icon";
import { Spinner } from "@unicron/ui/spinner";
import { ScrollArea } from "@unicron/ui/scroll-area";
import { Monogram } from "@/components/Monogram";
import { MenuLines, SectionHeading } from "@/components/SectionHeading";
import { SIDEBAR_COUNT, sidebarRow } from "@/components/sidebarRow";
import { sidebarIsShown, toggleSidebar, useSidebarShown } from "@/sidebarShown";
import { ago } from "@/sync/SyncSection";
import { useSync } from "@/sync/store";
import { useUserName } from "@/userName";
import { DROPDOWN, Tip } from "@/components/Tip";
import { cn } from "@/lib/utils";
import { openTagDialog } from "@/tags/dialogs";
import { isOpen, setOpen, useOpenRows } from "@/tags/expanded";
import { ADOBE_LOCATION, FONT_BOOK_LOCATION, useLocations } from "@/tags/locations";
import { LocationMenu, type MenuAction } from "@/tags/menus";
import { TagsSection } from "@/tags/TagsSection";
import { shortcutAria } from "@/tips";
import { dragRegion, IS_MAC, useTitleBar } from "@/components/TitleBar";

interface Props {
  /** The place to open with is settled (useLastView): until then a change of view is the launch
   *  restoring it, not a move. */
  viewSettled: boolean;
  folders: Folder[];
  /** Style counts (duplicate copies count once) for the smart entries and Font Book, matching
   *  what each lists. */
  counts: PlaceCounts;
  /** The same, per folder. */
  folderCounts: Map<number, number>;
  /** The whole library, for tag counts. */
  families: Family[];
  services: ServiceInfo[];
  /** Fonts Creative Cloud has turned on, once known. */
  adobeCount: number | null;
  /** Font downloads found by the purchases watcher, waiting to be added. */
  newPurchases: number;
  view: LibraryView;
  scans: Map<number, ScanProgress>;
  /** What the sidebar shows (a setting). All Fonts and the user's folders are always there. */
  show: SidebarSections;
  /** A click on an entry: go there (App closes any open page). */
  onView: (v: LibraryView) => void;
  /** The view went away by itself (its tag was deleted or hidden): App falls back without
   *  closing an open page. */
  onFallback: (v: LibraryView) => void;
  onAddFolder: () => void;
  /** "+" › Import Purchased Fonts…: opens Purchases, where a zip, font files or a folder is
   *  picked. */
  onImportPurchases: () => void;
  onRemoveFolder: (f: Folder) => void;
  onRescan: (f: Folder) => void;
  onCancelScan: (f: Folder) => void;
  /** Point a folder that can't be found at where it moved ("Locate…"). */
  onLocateFolder?: (f: Folder) => void;
  /** Show a folder in Finder. */
  onRevealFolder: (f: Folder) => void;
  /** List the files a source's latest scan found but didn't add (Show Skipped Files…). */
  onShowSkipped: (name: string, skipped: SkippedFiles) => void;
  /** The Search row, and ⌘K: the whole library, with its search field ready. */
  onSearch: () => void;
  /** The gear, or the sync line (its own page). */
  onSettings: (section?: "sync") => void;
}

const n = (v: number) => v.toLocaleString();
const FILE_BROWSER = IS_MAC ? "Finder" : "Explorer";

/** A small icon-only button: `label` is its name, and its tooltip shows the same words. */
function IconAction({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <Tip tip={label}>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={label}
        // Ignore the second click of a double-click: Rescan turns into Stop under the cursor.
        onClick={(e) => e.detail <= 1 && onClick()}
      >
        <Icon name={icon} size={16} />
      </Button>
    </Tip>
  );
}

/** One line describing where a scan is up to. */
export function scanStatus(p: ScanProgress): string {
  if (p.phase === "starting") return "Starting…";
  if (p.phase === "discovering") return `Finding font files… ${n(p.found)} found`;
  return `Reading ${n(p.done)} of ${n(p.found)}`;
}

/** Several folders' scans as one (Font Book's three folders): reading once every one is. */
function combined(list: ScanProgress[]): ScanProgress | undefined {
  if (!list.length) return undefined;
  if (list.length === 1) return list[0];
  const reading = list.every((p) => p.phase === "reading");
  const sum = (pick: (p: ScanProgress) => number) => list.reduce((t, p) => t + pick(p), 0);
  return { ...list[0], phase: reading ? "reading" : "discovering", found: sum((p) => p.found), done: sum((p) => p.done), cloud: sum((p) => p.cloud) };
}

/**
 * The sidebar row of the place being viewed, else its first row: where focus goes back to when
 * settings close and focus had nowhere else to go.
 */
export function currentSidebarRow(): HTMLElement | null {
  // While the sidebar is hidden, the button that shows it stands in for its rows.
  if (!sidebarIsShown()) return document.querySelector<HTMLElement>("[data-sidebar-show]");
  return document.querySelector<HTMLElement>("[data-sidebar] [aria-current='page']") ?? document.querySelector<HTMLElement>("[data-sidebar] nav button");
}

interface RowProps {
  label: string;
  /** Its icon, in the row's text color: a Material Symbols name (outlined), or a service's mark. */
  /** A Material Symbols name, or the letters for a monogram (an online service, Monogram). */
  icon: IconName | { letters: string };
  /** Can't be found: a red icon. */
  missing?: boolean;
  scan?: ScanProgress;
  count: number | null;
  /** A highlighted badge before the count ("3 new"), with what screen readers hear for it. */
  badge?: { text: string; said: string };
  selected: boolean;
  onOpen: () => void;
  /** Shown in place of the count on hover or focus: Rescan or Stop (and Remove, for your folders). */
  actions?: React.ReactNode;
}

/**
 * A row in Sources. No chevrons: a source's folders are picked in the toolbar instead. The button
 * covers the whole row (its ::after), so a click on the count, the "n new" badge or the padding
 * opens the source too, like the rest of the row; the hover actions sit above it. Its icon is in
 * the row's text color (an outline, or letters in a square for an online service: Monogram). Its
 * count shows only while the row is the place being viewed, or is hovered or has keyboard focus
 * with no buttons of its own to show (sidebar.ts, countShown); screen readers always hear it.
 * While it's scanned, a spinner takes the count's place and a second line says how far along it
 * is. Its name shows, so it has no tooltip.
 */
function SourceRow({ label, icon, missing, scan, count, badge, selected, onOpen, actions }: RowProps) {
  return (
    <div className={cn(sidebarRow(selected), "relative")}>
      <button
        className="flex min-w-0 flex-1 items-center gap-2.5 after:absolute after:inset-0 after:rounded"
        aria-current={selected ? "page" : undefined}
        data-source-link=""
        onClick={onOpen}
      >
        {typeof icon === "string" ? (
          <Icon name={icon} size={18} className={cn("shrink-0", missing && "text-destructive")} />
        ) : (
          <Monogram letters={icon.letters} size={18} />
        )}
        <span className="flex min-w-0 flex-col text-left">
          <span className="fade-truncate">{label}</span>
          {scan && (
            <span className="type-caption fade-truncate pb-1 text-text-label tabular-nums" aria-hidden>
              {scanStatus(scan)}
            </span>
          )}
          {missing && !scan && (
            <span className="type-caption fade-truncate pb-1 text-destructive" aria-hidden>
              Can't be found
            </span>
          )}
        </span>
        <span className="sr-only">
          {count !== null ? `, ${stylesSaid(count)}` : ""}
          {badge ? `, ${badge.said}` : ""}
          {scan ? ", scanning" : ""}
          {missing ? ", can't be found" : ""}
        </span>
      </button>
      {badge && (
        <span aria-hidden className="type-caption shrink-0 rounded-full bg-info-fill px-1.5 text-info-on-fill tabular-nums">
          {badge.text}
        </span>
      )}
      {/* Count, or a spinner while it's scanned (always shown); swapped for actions on hover. */}
      <span aria-hidden className={cn(SIDEBAR_COUNT, countClass(countShown("source", selected || !!scan), !!actions))}>
        {scan ? <Spinner aria-hidden className="size-3.5" /> : count !== null ? n(count) : ""}
      </span>
      {actions && <span className={cn("relative z-10 -my-1 items-center", ROW_ACTIONS_CLASS)}>{actions}</span>}
    </div>
  );
}

/** Fontface's mark: the one place besides main actions, switches and links that's teal. */
function AppMark() {
  return (
    <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded bg-primary-fill text-[11px] leading-none font-semibold text-primary-on-fill">
      Aa
    </span>
  );
}

/**
 * The sidebar. At the top: the window buttons' strip with Hide Sidebar, then Fontface's name with
 * "Add fonts" (a new tag, a folder, or an import), then Search. Under it three sections with small
 * headings: Library (All Fonts and the smart entries, each with its count), Sources (System Fonts,
 * Google Fonts, Adobe Fonts, Purchases, then your folders A to Z, one row each) and Tags. A click
 * on the Sources or Tags heading closes or opens it, and its "…" button and right-click menu have
 * the section's commands (SectionHeading, sidebar.ts). At the foot: when sync last ran (while it's
 * on), then whose Mac it is and Settings (also Cmd+, and the app menu).
 *
 * Every source row's commands are on its right-click menu, which Shift-F10 opens too: Rescan or
 * Stop, Show in Finder, Show Skipped Files… (when its last scan found files it can't use),
 * Locate… (a folder that moved), its color, and for your folders Remove from Library…. Rows with
 * folders also show Rescan (or Stop) on hover, and your folders Remove.
 */
export function Sidebar(props: Props) {
  const { viewSettled, folders, counts, folderCounts, families, services, adobeCount, newPurchases, view, scans, show, onView, onFallback, onAddFolder } = props;
  const locations = useLocations(folders, services);
  const titleBar = useTitleBar();
  const shown = useSidebarShown();
  const userName = useUserName();
  const sync = useSync().status;
  const smart = smartRows(show);
  const sources = sourceRows(folders, show);
  const selectedSource = sourceOf(view, folders, services);
  const user = folders.filter((f) => f.kind === "user");
  const sourcesId = useId();
  const libraryId = useId();
  const sourcesOpen = isOpen(useOpenRows(), SECTIONS.sources.openId, SECTION_STARTS_OPEN);
  const setSourcesOpen = useCallback((to: boolean) => setOpen(SECTIONS.sources.openId, to, SECTION_STARTS_OPEN), []);
  // The view went to a source while Sources is collapsed (Add Folder… or Import Purchased Fonts…
  // from "Add fonts" or the heading's menu): Sources opens, so that place has its row.
  // The place reopened at launch ("Open where you left off") isn't such a move: a collapsed
  // Sources stays collapsed then, so changes up to and including the settling one are skipped.
  const lastSource = useRef(selectedSource);
  const settledBefore = useRef(viewSettled);
  useEffect(() => {
    const before = lastSource.current;
    lastSource.current = selectedSource;
    const wasSettled = settledBefore.current;
    settledBefore.current = viewSettled;
    if (wasSettled && sourceRevealed(before, selectedSource)) setSourcesOpen(true);
  }, [selectedSource, viewSettled, setSourcesOpen]);

  /** The sidebar's own commands: the "Add fonts" menu's and the Sources heading's. */
  const run = (id: SidebarCommand) => {
    if (id === "newTag") openTagDialog({ kind: "create" });
    else if (id === "addFolder") onAddFolder();
    else if (id === "importPurchases") props.onImportPurchases();
    else if (id === "importTags") openTagDialog({ kind: "import" });
    else if (id === "toggleSection") setSourcesOpen(!sourcesOpen);
  };

  /**
   * The commands for a source with library folders: Rescan (or Stop), Show in Finder for one
   * folder, and Show Skipped Files… when its latest scans found files they didn't add. `name`:
   * the source's.
   */
  const scanActions = (list: Folder[], scanning: boolean, name: string): MenuAction[] => {
    const reachable = list.filter((f) => !f.missing);
    if (!reachable.length) return [];
    const out: MenuAction[] = scanning
      ? [{ icon: "stop--outline", label: "Stop Scanning", onClick: () => list.filter((f) => scans.has(f.id)).forEach(props.onCancelScan) }]
      : [{ icon: "renew", label: "Rescan", onClick: () => reachable.forEach(props.onRescan) }];
    if (list.length === 1 && !list[0].missing) {
      out.push({ icon: "folder--open", label: `Show in ${FILE_BROWSER}`, onClick: () => props.onRevealFolder(list[0]) });
    }
    const skipped = sumSkipped(list.map((f) => f.skipped));
    if (skipped && skippedTotal(skipped) > 0) {
      out.push({ icon: "view--off", label: "Show Skipped Files…", onClick: () => props.onShowSkipped(name, skipped) });
    }
    return out;
  };

  /** The same Rescan (or Stop), as the hover button your folders have too. `name`: the source's. */
  const scanButton = (list: Folder[], scanning: boolean, name: string) => {
    const reachable = list.filter((f) => !f.missing);
    if (!reachable.length) return undefined;
    return scanning ? (
      <IconAction icon="stop--outline" label={`Stop scanning ${name}`} onClick={() => list.filter((f) => scans.has(f.id)).forEach(props.onCancelScan)} />
    ) : (
      <IconAction icon="renew" label={`Rescan ${name}`} onClick={() => reachable.forEach(props.onRescan)} />
    );
  };

  const row = (source: SourceKey) => {
    const list = sourceFolders(source, folders, services);
    const scan = combined(list.flatMap((f) => scans.get(f.id) ?? []));
    const selected = selectedSource === source;
    const open = () => onView(sourceView(source));
    if (source === "fontbook") {
      return (
        <LocationMenu
          key={source}
          location={FONT_BOOK_LOCATION}
          color={locations.colorOf(FONT_BOOK_LOCATION)}
          defaultColor={locations.defaultOf(FONT_BOOK_LOCATION)}
          before={scanActions(list, !!scan, INSTALLED_LABEL)}
        >
          <SourceRow
            label={INSTALLED_LABEL}
            icon={SYSTEM_FONTS_ICON}
            scan={scan}
            count={counts.installed}
            selected={selected}
            onOpen={open}
            actions={scanButton(list, !!scan, INSTALLED_LABEL)}
          />
        </LocationMenu>
      );
    }
    if (source === "adobe") {
      return (
        <LocationMenu key={source} location={ADOBE_LOCATION} color={locations.colorOf(ADOBE_LOCATION)} defaultColor={locations.defaultOf(ADOBE_LOCATION)}>
          <SourceRow
            label="Adobe Fonts"
            icon={{ letters: "A" }}
            count={adobeCount || null}
            selected={selected}
            onOpen={open}
          />
        </LocationMenu>
      );
    }
    if (source === "google" || source === "purchases") {
      const folder = list[0];
      const color = folder ? locations.colorOf(folder.path) : undefined;
      const google = source === "google";
      const name = google ? "Google Fonts" : "Purchases";
      return (
        <LocationMenu
          key={source}
          location={folder?.path ?? ""}
          color={color ?? "gray"}
          defaultColor={folder ? locations.defaultOf(folder.path) : "gray"}
          disabled={!folder}
          before={scanActions(list, !!scan, name)}
        >
          <SourceRow
            label={name}
            icon={google ? { letters: "G" } : "shopping-bag"}
            scan={scan}
            count={folder ? (folderCounts.get(folder.id) ?? 0) : 0}
            badge={!google && newPurchases > 0 ? { text: `${n(newPurchases)} new`, said: `${n(newPurchases)} new ${newPurchases === 1 ? "download" : "downloads"} to review` } : undefined}
            selected={selected}
            onOpen={open}
            actions={scanButton(list, !!scan, name)}
          />
        </LocationMenu>
      );
    }
    const folder = list[0];
    if (!folder) return null;
    const locate = folder.missing && props.onLocateFolder ? () => props.onLocateFolder!(folder) : undefined;
    return (
      <LocationMenu
        key={source}
        location={folder.path}
        color={locations.colorOf(folder.path)}
        defaultColor={locations.defaultOf(folder.path)}
        onLocate={locate}
        before={scanActions(list, !!scan, folder.label)}
        after={[{ icon: "close", label: "Remove from Library…", destructive: true, onClick: () => props.onRemoveFolder(folder) }]}
      >
        <SourceRow
          label={folder.label}
          icon={folder.missing ? "folder--off" : "folder"}
          missing={folder.missing}
          scan={scan}
          count={folderCounts.get(folder.id) ?? folder.fontCount}
          selected={selected}
          onOpen={open}
          actions={
            <>
              {locate ? (
                <IconAction icon="folder--open" label="Locate folder…" onClick={locate} />
              ) : scan ? (
                <IconAction icon="stop--outline" label="Stop scanning" onClick={() => props.onCancelScan(folder)} />
              ) : (
                <IconAction icon="renew" label="Rescan folder" onClick={() => props.onRescan(folder)} />
              )}
              <IconAction icon="close" label="Remove from library" onClick={() => props.onRemoveFolder(folder)} />
            </>
          }
        />
      </LocationMenu>
    );
  };

  const addLines = addMenu({ purchases: show.purchases, tags: show.tags });

  return (
    <aside className={cn("flex min-h-0 flex-col border-r bg-sidebar text-sidebar-foreground", !shown && "hidden")} data-sidebar="">
      {/* macOS: the window buttons sit here, in the sidebar's color, and the strip moves the window
          like the rest of the top row. */}
      <div className="flex h-12 shrink-0 items-center justify-end pr-2.5 select-none" {...dragRegion(titleBar)}>
        <Tip tip="Hide sidebar" shortcut="Mod+\\">
          <Button variant="ghost" size="icon-sm" aria-label="Hide sidebar" data-sidebar-hide="" onClick={toggleSidebar}>
            <Icon name="side-panel--close" size={18} />
          </Button>
        </Tip>
      </div>
      <div className="flex h-9 shrink-0 items-center gap-2 pr-2.5 pl-5">
        <AppMark />
        <span className="min-w-0 flex-1 fade-truncate text-sm font-semibold">Fontface</span>
        <DropdownMenu>
          <Tip tip="Add fonts">
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Add fonts" />}>
              <Icon name="add" size={18} />
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent align="end" width="auto" className="min-w-52">
            <MenuLines kit={DROPDOWN} lines={addLines} run={run} />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <nav aria-label="Sidebar" className="flex flex-col px-2.5 pt-1.5 pb-3">
          <button className={sidebarRow(false)} aria-keyshortcuts={shortcutAria("Mod+K", IS_MAC)} onClick={props.onSearch}>
            <Icon name="search" size={18} className="shrink-0" />
            <span className="flex-1">Search</span>
            <span aria-hidden className={SIDEBAR_COUNT}>
              {IS_MAC ? "⌘K" : "Ctrl+K"}
            </span>
          </button>

          <h2 id={libraryId} className="type-label mt-3 flex h-7 items-center pl-2.5 text-text-label">
            Library
          </h2>
          <div role="group" aria-labelledby={libraryId} className="flex flex-col gap-0.5">
            {smart.map((entry) => {
              const selected = view.kind === entry.kind;
              return (
                <button key={entry.kind} className={sidebarRow(selected)} aria-current={selected ? "page" : undefined} onClick={() => onView({ kind: entry.kind })}>
                  <Icon name={entry.icon} size={18} className="shrink-0" />
                  <span className="flex-1 fade-truncate">{entry.label}</span>
                  <span className={SIDEBAR_COUNT}>{n(counts[entry.kind])}</span>
                </button>
              );
            })}
          </div>

          <SectionHeading
            section="sources"
            open={sourcesOpen}
            onOpenChange={setSourcesOpen}
            contentId={sourcesId}
            count={sources.length}
            enter="[data-source-link]"
            menu={sectionMenu("sources", { open: sourcesOpen })}
            run={run}
          />
          {sourcesOpen && (
            <div id={sourcesId} role="group" aria-label={SECTIONS.sources.label} className="flex flex-col gap-0.5">
              {sources.map(row)}
              {user.length === 0 && (
                <button className="type-caption w-full px-2.5 py-1.5 text-left text-text-label hover:text-foreground" onClick={onAddFolder}>
                  Add a folder of fonts…
                </button>
              )}
            </div>
          )}

          {show.tags && (
            <TagsSection families={families} view={view} onView={onView} onFallback={onFallback} showBuiltin={show.builtinTags} viewSettled={viewSettled} />
          )}
        </nav>
      </ScrollArea>

      {sync?.enabled && (
        <button
          className="type-caption flex min-h-7 shrink-0 items-center gap-2 px-5 text-left text-text-label hover:text-foreground"
          onClick={() => props.onSettings("sync")}
        >
          <Icon name="sync" size={16} className={cn("shrink-0", sync.syncing && "animate-spin motion-reduce:animate-none")} />
          <span className="fade-truncate">{sync.syncing ? "Syncing…" : sync.lastSync ? `Synced ${ago(sync.lastSync)}` : "Not synced yet"}</span>
        </button>
      )}
      <div className="flex h-12 shrink-0 items-center gap-2.5 border-t pr-2.5 pl-5">
        {userName && (
          <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-selected text-[11px] leading-none font-semibold">
            {[...userName][0].toUpperCase()}
          </span>
        )}
        <span className="type-ui-emphasis min-w-0 flex-1 fade-truncate">{userName ?? `This ${IS_MAC ? "Mac" : "computer"}`}</span>
        <Tip tip="Settings" shortcut="Mod+,">
          <Button variant="ghost" size="icon-sm" aria-label="Settings" onClick={() => props.onSettings()}>
            <Icon name="settings" size={18} />
          </Button>
        </Tip>
      </div>
    </aside>
  );
}
