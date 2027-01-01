import { useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { toast } from "@unicron/ui/sonner";
import type { ActivationMode, FontSummary, GoogleFamily, GoogleInstallResult, PreviewInfo } from "@/api";
import { faceName, remoteFace, useFontFace, useRemoteFace, type FaceState } from "@/fontLoader";
import { LIBRARY_LIST_ATTR } from "@/focusReturn";
import type { FontTarget } from "@/fontActions";
import { summarize } from "@/fontState";
import { catalogItems } from "@/catalogOrder";
import {
  CATALOG_SHOWS,
  CATEGORIES,
  hasUpdate,
  factsText,
  noMatchText,
  openFace,
  progressText,
  rowLabel,
  rowPlan,
  switchFaces,
  turnOnFaces,
  switchIds,
  uninstallWords,
  wasStopped,
  type DownloadProgress,
  type Holding,
  type RowPlan,
} from "@/googleCatalog";
import {
  describesRowFile,
  fileStatus,
  KEEPS_TRYING,
  matchLibrary,
  onlineChoice,
  outsideAlphabet,
  rowSource,
  wantsAlphabet,
  type LibraryMatch,
} from "@/googlePreviews";
import {
  listenForPreviewSetting,
  refreshGooglePreviews,
  retryGooglePreview,
  useGoogleOffline,
  useGooglePreview,
  type PreviewRequest,
} from "@/googlePreviewStore";
import type { Family } from "@/library";
import { ROW_HEIGHT } from "@/previewFit";
import { isSampleKind, usePreviewProfile, useProfileWait } from "@/previewProfiles";
import { applyCase } from "@/previewStyle";
import { listKeyCommand } from "@/selection";
import { isMenuKey, openMenuFromKeyboard } from "@/tags/menus";
import { useTagIndex } from "@/tags/model";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@unicron/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenuItem } from "@unicron/ui/dropdown-menu";
import { EmptyState } from "@unicron/ui/empty";
import { Icon } from "@unicron/ui/icon";
import { Spinner } from "@unicron/ui/spinner";
import { cn } from "@/lib/utils";
import { StateControl } from "./ActivationSwitch";
import { ChoiceGroup } from "./ChoiceGroup";
import { MissingHint, SampleBadge } from "./FacePreview";
import { FontActionItems } from "./FontActions";
import type { GoogleView } from "./google/useGoogleView";
import { NoticeLine } from "./NoticeLine";
import { Tip } from "./Tip";
import { activeInSight, ROW_CONTROLS, type ListHandle, type OpenRequest } from "./library/LibraryPane";
import { MARKS, META, NAME_COLUMN, rowClass, rowHeight } from "./library/rowLook";
import { useSelection } from "./library/useSelection";
import { PREVIEW_BAR_SPACE } from "./PreviewBar";
import { usePreviewStyle } from "./PreviewStyle";
import { PreviewText } from "./PreviewText";
import { IS_MAC } from "./TitleBar";

/*
 * The Google Fonts source's own view: the whole catalog, as the place to get Google Fonts and
 * manage them (docs/ARCHITECTURE.md, Front end). The sidebar's Google Fonts row opens it, under
 * the main toolbar, whose search, count and View options (google/GoogleViewOptions.tsx) work on
 * it; the preview bar's text, size and styling do too. Under the toolbar a slim bar has the
 * categories and All / Downloaded / Updates (googleCatalog.ts). When Google can't be reached, a
 * line above the list says so.
 *
 * Each family's row reads like the library's: name and facts, preview, then what fits it
 * (googleCatalog.rowPlan): Get; for a family you have, the on/off switch (Option-click, busy
 * marks, every state's mark), with the place your own copy is in beside it; Update when there's
 * a newer version; how far a download is, with Stop. On hover: Uninstall for a download (asks
 * first, then offers Undo), or Google's version of a family that's your own copy. Double-click
 * or Return opens the font page of a family you have, and right-click (or Shift-F10) its menu.
 *
 * Like the library list, it's a listbox: the list keeps focus and points at the active row with
 * aria-activedescendant, arrow keys, Home/End and Page Up/Down move, and only the active row's
 * own buttons and switch are in the Tab order. One row is selected at a time.
 */

/** How tall a group's heading is in the list ("Installed": yours first). */
const HEADING_HEIGHT = 32;

/** What icon families in the library preview with (online previews of them ask Google for the
 *  same code points): home, search, settings, favorite and star. Every Material Icons and
 *  Material Symbols font has them at these code points (the live install test checks), so they
 *  draw without relying on ligatures (icon names typed as words). The profile alone isn't
 *  enough: Material Symbols also has plain letters, so it would draw its name. */
const ICON_PREVIEW = "    ";

/** How long an online preview stays hidden while it loads; after that the name shows meanwhile. */
const ONLINE_WAIT_MS = 1000;
/** A local font in one of these states can't be previewed (online-only, too large, broken). */
const LOCAL_FAILED = new Set<FaceState>(["error", "cloud", "too-large"]);

/** A family's row key: its catalog id, so the selection and Back find it whatever the order. */
const rowKeyOf = (id: string) => `g:${id}`;

/** What a row's preview shows: the name in the interface font, or text in a page font. */
type Shown =
  | { kind: "plain"; hidden?: boolean }
  | { kind: "font"; face: string; text: string; ready: boolean; profile?: PreviewInfo; ownText: boolean; typed: boolean; sample: boolean };

/** A ready online file whose font wouldn't load (the cache may have let it go): ask once more. */
function useRetry(request: PreviewRequest | undefined, path: string | undefined, state: FaceState) {
  useEffect(() => {
    if (request && path && state === "error") retryGooglePreview(request);
    // The path names the request's file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, state]);
}

/** The name in the interface font, the same height as a preview: no preview came (offline, or
 *  Google has none). `hidden`: kept invisible while a preview loads. */
function PlainName({ family, height, hidden }: { family: GoogleFamily; height: number; hidden?: boolean }) {
  return (
    <div className={cn("truncate text-lg font-medium transition-opacity", hidden && "preview-loading")} style={{ height, lineHeight: `${height}px` }}>
      {family.family}
    </div>
  );
}

/** Typed characters an online preview can't show: its file holds only basic Latin letters, so
 *  what you type never leaves the computer. The family itself may well have them. An icon with
 *  no words beside it: its tooltip is its label, with the characters, and screen readers hear
 *  the same. */
function AlphabetHint({ text }: { text: string }) {
  const { options } = usePreviewStyle();
  // The text as previews draw it: in the preview bar's case.
  const outside = outsideAlphabet(applyCase(text, options.case));
  if (!outside.length) return null;
  const label = `Not in online preview: ${outside.join(" ")}`;
  return (
    <Tip tip={label}>
      <span className="inline-flex shrink-0 items-center text-muted-foreground">
        <Icon name="privacy" size={14} />
        <span className="sr-only">{label}</span>
      </span>
    </Tip>
  );
}

/**
 * A catalog row's name, facts and preview. The preview comes from, in order: the downloaded
 * files; a copy of the family already in your library; an online preview file (when they're on,
 * googlePreviews.ts); or the name in the interface font. Icon families show a few of their
 * icons. Like the library list, a local font waits for its profile at most 300 ms, then draws
 * the name. Every preview is `size` tall whatever draws it, so a row never changes height when
 * its font arrives.
 */
function FamilyInfo({
  family,
  match,
  text,
  online,
  size,
  facts: factsLine,
  quiet,
  factsId,
}: {
  family: GoogleFamily;
  match: LibraryMatch<FontSummary> | undefined;
  text: string;
  online: boolean;
  size: number;
  /** Its category and styles, under the name. */
  facts: string;
  /** It's off: a quieter preview, as in the library. */
  quiet: boolean;
  /** The facts line's id: the row's description for screen readers. */
  factsId: string;
}) {
  const icons = family.category === "icons";
  const height = ROW_HEIGHT * size;
  const font = match?.font;
  const localState = useFontFace(font);
  const { profile: localProfile, pending } = usePreviewProfile(font);
  const waited = useProfileWait(pending, font ? faceName(font) : "");
  const source = rowSource({ match, localFailed: !!font && LOCAL_FAILED.has(localState), online });

  // Online: the row's own file, and the alphabet file for typed text (icon families keep their icons).
  const rowRequest: PreviewRequest | undefined = source === "online" ? { id: family.id, token: family.lastModified, kind: "row" } : undefined;
  const alphabetRequest: PreviewRequest | undefined =
    source === "online" && wantsAlphabet(text, icons) ? { id: family.id, token: family.lastModified, kind: "alphabet" } : undefined;
  const row = useGooglePreview(rowRequest);
  const alphabet = useGooglePreview(alphabetRequest);
  const rowPath = rowRequest && row.answer?.state === "ready" ? row.answer.path : undefined;
  const alphabetPath = alphabetRequest && alphabet.answer?.state === "ready" ? alphabet.answer.path : undefined;
  const rowFace = useRemoteFace(rowPath, row.generation);
  const alphabetFace = useRemoteFace(alphabetPath, alphabet.generation);
  useRetry(rowRequest, rowPath, rowFace);
  useRetry(alphabetRequest, alphabetPath, alphabetFace);
  const rowStatus = fileStatus(rowRequest && row.answer, rowFace);
  const choice = onlineChoice(rowStatus, alphabetRequest ? fileStatus(alphabet.answer, alphabetFace) : undefined);
  const onlineWaited = useProfileWait(source === "online" && choice.draw === "loading", family.id, ONLINE_WAIT_MS);
  // The row's own file, drawn in its page font: the name, the icons or a sample of its script.
  const rowProfile = row.answer?.profile;
  const rowText = row.answer?.text || family.family;
  const rowShown: Shown | undefined =
    source === "online" && rowPath
      ? {
          kind: "font",
          face: remoteFace(rowPath)!,
          text: rowText,
          ready: choice.draw === "row",
          profile: rowProfile,
          ownText: !icons && !!rowProfile && rowText === (rowProfile.familyText ?? family.family),
          typed: false,
          sample: icons || (row.answer?.sample ?? isSampleKind(rowProfile)),
        }
      : undefined;

  let shown: Shown;
  if ((source === "download" || source === "library") && font) {
    // Typed preview text wins, as everywhere; icon names typed as words draw as icons.
    shown = {
      kind: "font",
      face: faceName(font),
      text: text || (icons ? ICON_PREVIEW : localProfile?.familyText || family.family),
      ready: localState === "ready" && (icons || !pending || waited),
      profile: localProfile,
      ownText: !text && !icons && !!localProfile && font.family === family.family,
      typed: !!text,
      sample: icons || (!text && isSampleKind(localProfile)),
    };
  } else if (source === "online" && choice.draw === "alphabet" && alphabetPath) {
    shown = { kind: "font", face: remoteFace(alphabetPath)!, text, ready: true, profile: alphabet.answer?.profile, ownText: false, typed: true, sample: false };
  } else if (rowShown && (choice.draw === "row" || (choice.draw === "loading" && !onlineWaited))) {
    // While its font loads it's hidden (and fades in), so nothing draws in the fallback font.
    shown = rowShown;
  } else if (source === "online" && choice.draw === "plain") {
    shown = { kind: "plain" };
  } else if (source === "online") {
    // Waiting for an answer: hidden for a moment, then the name until the preview comes.
    shown = { kind: "plain", hidden: !onlineWaited };
  } else {
    shown = { kind: "plain" };
  }

  const f = shown.kind === "font" ? shown : null;
  // The marks describe the file the row settles on, also while its font is still loading
  // (the preview shows the name meanwhile), so it doesn't change as the font arrives.
  const facts = f ?? (rowShown && describesRowFile(rowStatus) ? rowShown : null);
  return (
    <>
      <div className={NAME_COLUMN}>
        <span className="type-ui-emphasis fade-truncate" aria-hidden>
          {family.family}
        </span>
        <span id={factsId} className={META}>
          <span className="fade-truncate">{factsLine}</span>
          <span className="sr-only">. License: {family.license}.</span>
        </span>
      </div>
      <div className={cn("min-w-0 flex-1", quiet && "text-text-label")}>
        {f ? (
          <PreviewText
            fontFamily={`"${f.face}"`}
            face={f.face}
            text={f.text}
            size={size}
            ready={f.ready}
            profile={f.profile}
            ownText={f.ownText}
            typed={f.typed}
            sample={f.sample}
          />
        ) : (
          <PlainName family={family} height={height} hidden={shown.kind === "plain" && shown.hidden} />
        )}
      </div>
      <span className={MARKS}>
        {/* While its font loads, a badge would describe characters the row isn't showing yet. */}
        {facts && facts.sample && !icons && (
          <span className={cn("contents", !f && "[&>*]:invisible")}>
            <SampleBadge profile={facts.profile} row="family" />
          </span>
        )}
        {facts?.typed && <MissingHint text={facts.text} profile={facts.profile} />}
        {facts?.typed && source === "online" && <AlphabetHint text={facts.text} />}
      </span>
    </>
  );
}

/** What a row's buttons do. Each runs on that row's family. */
interface RowCommands {
  stop: (fam: GoogleFamily) => void;
  get: (fam: GoogleFamily, copy: boolean) => void;
  update: (fam: GoogleFamily) => void;
  uninstall: (fam: GoogleFamily) => void;
  activate: (fam: GoogleFamily, on: boolean, scope: ActivationMode | null) => void;
}

/** A row's quiet button (Uninstall, or Get beside your own copy): it shows while the row is
 *  hovered, selected or current in the focused list, or has keyboard focus inside it. Hidden,
 *  it keeps its place, so nothing moves when it shows. */
const HOVER_ONLY =
  "opacity-0 group-hover/row:opacity-100 group-aria-selected/row:opacity-100 group-data-[current]/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100";

/** A row's buttons and switch, after its preview: what `rowPlan` says fits. First the hover
 *  button, then where your own copy is, Update (or how a download is going), and the switch or
 *  Get. Only the active row's controls are in the Tab order (`tab`). */
function RowControls({
  fam,
  plan,
  holding,
  place,
  progress,
  switchBusy,
  tab,
  stateId,
  commands,
}: {
  fam: GoogleFamily;
  plan: RowPlan;
  holding: Holding | undefined;
  /** Where your own copy is ("Type Projects"). */
  place: string;
  /** Its download, while one runs. */
  progress: DownloadProgress | undefined;
  switchBusy: boolean;
  tab: number;
  stateId: string;
  commands: RowCommands;
}) {
  const name = fam.family;
  const working = plan.main === "working" || plan.extras.includes("working");
  return (
    // Clicks on the controls don't select the row or open the font page.
    <div className="flex min-w-32 shrink-0 items-center justify-end gap-3" data-no-drag onDoubleClick={(e) => e.stopPropagation()}>
      {plan.hover === "uninstall" && (
        <Tip tip="Uninstall">
          <Button size="icon-sm" variant="ghost" tabIndex={tab} aria-label={`Uninstall ${name}`} className={HOVER_ONLY} onClick={() => commands.uninstall(fam)}>
            <Icon name="trash-can" size={16} />
          </Button>
        </Tip>
      )}
      {plan.hover === "getCopy" && (
        <Tip tip="Get Google's version">
          <Button size="icon-sm" variant="ghost" tabIndex={tab} aria-label={`Get Google's version of ${name}`} className={HOVER_ONLY} onClick={() => commands.get(fam, true)}>
            <Icon name="download" size={16} />
          </Button>
        </Tip>
      )}
      {place && !working && <span className="type-caption max-w-40 fade-truncate text-text-label @max-[640px]/row:hidden">In {place}</span>}
      {working && (
        <span className="type-caption whitespace-nowrap text-text-label tabular-nums">
          {progress ? (progress.stopping ? "Stopping…" : progressText(progress)) : "Working…"}
        </span>
      )}
      {progress && !progress.stopping && (
        <Button size="sm" variant="ghost" tabIndex={tab} aria-label={`Stop downloading ${name}`} onClick={() => commands.stop(fam)}>
          Stop
        </Button>
      )}
      {plan.extras.includes("update") && (
        <Button size="sm" variant="outline" tabIndex={tab} aria-label={`Update ${name}`} onClick={() => commands.update(fam)}>
          <Icon name="update-now" size={16} />
          Update
        </Button>
      )}
      {plan.main === "switch" && (
        <StateControl
          state={summarize(switchFaces(holding))}
          single={false}
          label={`Activate ${name}`}
          busy={switchBusy || working}
          tabIndex={tab}
          srId={stateId}
          onSwitch={(on, scope) => commands.activate(fam, on, scope)}
        />
      )}
      {plan.main === "get" && (
        <Button size="sm" variant="outline" tabIndex={tab} aria-label={`Get ${name}`} onClick={() => commands.get(fam, false)}>
          <Icon name="download" size={16} />
          Get
        </Button>
      )}
      {/* The row's name says so too ("can't be downloaded here"). */}
      {plan.main === "unavailable" && <span className="type-caption text-text-label">Not downloadable here</span>}
    </div>
  );
}

interface Props {
  /** The catalog and its filters (useGoogleView, kept by App for the toolbar). */
  view: GoogleView;
  /** The whole library: a family that's downloaded, or already in your library elsewhere,
   *  previews from those files. */
  fonts: FontSummary[];
  /** The preview bar's text and size. */
  previewText: string;
  size: number;
  /** Settings › General › "Show previews of Google Fonts you haven't downloaded". */
  onlinePreviews: boolean;
  /** "Installed" (yours first): families you have (downloaded, or already in your library) come first. */
  yoursFirst: boolean;
  /** Where a copy of yours comes from, briefly ("Type Projects"). */
  sourceOf: (copy: FontSummary) => string;
  /** Families with a download or uninstall in progress (owned by the app, so it survives leaving this view). */
  busy: Set<string>;
  /** How far each download is, by catalog id. */
  downloads: ReadonlyMap<string, DownloadProgress>;
  /** Files with an on/off request in progress (the library's). */
  switching: Set<string>;
  /** "Update all" is running (owned by the app). */
  updatingAll: boolean;
  /** Downloads or updates a family. `unchanged` in the result: an update found nothing new. */
  onInstall: (id: string) => Promise<GoogleInstallResult>;
  /** Stops a family's download. */
  onStop: (id: string) => void;
  /** Uninstalls a downloaded family (already confirmed here); the app offers Undo. */
  onRemove: (family: GoogleFamily) => Promise<void>;
  onUpdateAll: (families: GoogleFamily[]) => Promise<void>;
  onActivate: (ids: number[], on: boolean, scope: ActivationMode | null) => void;
  /** Double-click or Return on a family you have: its font page. */
  onOpen: (request: OpenRequest) => void;
  /** What the font menu and its shortcuts work on: the selected family, if you have it. */
  onTarget: (target: FontTarget | null) => void;
  /** The library family a style is listed under. */
  familyOfFace: (key: string) => Family | undefined;
  /** Changes with the search and filters: the list goes back to the top, nothing selected. */
  resetKey: string;
  ref?: React.Ref<ListHandle>;
}

export function GoogleFontsPanel({
  view,
  fonts,
  previewText,
  size,
  onlinePreviews,
  yoursFirst,
  sourceOf,
  busy,
  downloads,
  switching,
  updatingAll,
  onInstall,
  onStop,
  onRemove,
  onUpdateAll,
  onActivate,
  onOpen,
  onTarget,
  familyOfFace,
  resetKey,
  ref,
}: Props) {
  const { catalog, loading, error, reload, show, setShow, category, setCategory, holdings, visible } = view;
  const listId = useId();
  const tagIndex = useTagIndex();
  const scrollRef = useRef<HTMLDivElement>(null);

  // A preview font per family that's downloaded, or already in the library elsewhere: its most
  // regular style. No network.
  const matches = useMemo(() => matchLibrary(catalog?.families ?? [], fonts), [catalog, fonts]);

  // Switching online previews on or off asks again for every row that had no file, and rows that
  // asked before Rust saved the switch ask again once it has.
  useEffect(() => refreshGooglePreviews(), [onlinePreviews]);
  useEffect(() => listenForPreviewSetting(), []);

  // Yours: downloaded here, or a copy already in your library. Each group keeps the catalog's order.
  const items = useMemo(() => catalogItems(visible, (f) => !!f.installed || holdings.has(f.id), yoursFirst), [visible, holdings, yoursFirst]);
  const updates = useMemo(() => catalog?.families.filter(hasUpdate) ?? [], [catalog]);
  const byId = useMemo(() => new Map(visible.map((f) => [f.id, f])), [visible]);

  // ---------------------------------------------------------------- selection and keyboard

  const order = useMemo(() => items.flatMap((i) => (i.kind === "family" ? [rowKeyOf(i.family.id)] : [])), [items]);
  const itemIndex = useMemo(() => new Map(items.map((i, n) => [i.kind === "family" ? rowKeyOf(i.family.id) : i.id, n])), [items]);
  const position = useMemo(() => new Map(order.map((k, n) => [k, n + 1])), [order]);
  const sel = useSelection(order, `${resetKey}:${yoursFirst}`);
  const { selection } = sel;
  const familyOfKey = (key: string | null) => (key ? byId.get(key.slice(2)) : undefined);
  const [focused, setFocused] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const pressedAt = useRef(-Infinity);
  const [reveal, setReveal] = useState(0);
  const revealActive = () => setReveal((n) => n + 1);
  const menuOnActive = useRef(false);
  const activeIndex = selection.focus === null ? -1 : (itemIndex.get(selection.focus) ?? -1);
  const optionId = (key: string) => `${listId}-${key}`;

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (items[i].kind === "heading" ? HEADING_HEIGHT : rowHeight(size)),
    getItemKey: (i) => {
      const item = items[i];
      return item.kind === "heading" ? item.id : rowKeyOf(item.family.id);
    },
    paddingStart: 6,
    // Room under the last row, and when a row is scrolled into view, for the preview bar.
    paddingEnd: PREVIEW_BAR_SPACE,
    scrollPaddingEnd: PREVIEW_BAR_SPACE,
    overscan: 6,
  });

  // New filters, search or order start at the top.
  useLayoutEffect(() => {
    virtualizer.scrollToOffset(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey, yoursFirst]);
  // Key commands, keyboard focus and Back bring the active row into view (clicks don't scroll).
  const revealed = useRef(0);
  useEffect(() => {
    revealed.current = reveal;
    if (reveal && activeIndex >= 0) virtualizer.scrollToIndex(activeIndex, { align: "auto" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);
  const activeItem = activeIndex >= 0 ? virtualizer.getVirtualItems().find((item) => item.index === activeIndex) : undefined;
  const activeOnScreen = activeInSight(activeItem, virtualizer.scrollOffset ?? 0, virtualizer.scrollRect?.height ?? Infinity, reveal !== revealed.current, activeIndex);
  const firstOnScreen = () => {
    const top = scrollRef.current?.scrollTop ?? 0;
    const item = virtualizer.getVirtualItems().find((i) => items[i.index].kind === "family" && i.start + i.size / 2 >= top);
    const row = item ? items[item.index] : undefined;
    return row?.kind === "family" ? rowKeyOf(row.family.id) : undefined;
  };
  const pageSize = () => Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? 0) / rowHeight(size)));

  // While the list has focus it always has an active row.
  useEffect(() => {
    if (focused && selection.focus === null && order.length) sel.ensureFocus(firstOnScreen());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, selection.focus, order.length]);

  // A row's own control with keyboard focus that goes away (Get becomes the switch, the row
  // scrolls out of the drawn ones): focus goes back to the list, whose active row speaks for it.
  const innerFocus = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const was = innerFocus.current;
    if (!was || was.isConnected) return;
    const now = document.activeElement;
    if (now !== null && now !== document.body) return;
    innerFocus.current = null;
    scrollRef.current?.focus({ preventScroll: true });
  });

  /** What the font actions work on for a row: the family's styles you have, else nothing. */
  const targetFor = (key: string | null): FontTarget | null => {
    const fam = familyOfKey(key);
    const holding = fam ? holdings.get(fam.id) : undefined;
    const faces = switchFaces(holding);
    const face = openFace(faces);
    const family = face && familyOfFace(face.key);
    if (!fam || !face || !family) return null;
    // Turning on from the font menu or the Font menu picks the same copies as the row's switch.
    return { where: "list", items: [{ rowKey: rowKeyOf(fam.id), family, face, kind: "family" }], faces, onFaces: turnOnFaces(holding) };
  };
  const selected = selection.keys.size === 1 ? [...selection.keys][0] : null;
  const selectedTarget = useMemo(() => targetFor(selected), [selected, holdings, byId, familyOfFace]); // eslint-disable-line react-hooks/exhaustive-deps
  const reportTarget = useRef(onTarget);
  reportTarget.current = onTarget;
  useEffect(() => reportTarget.current(selectedTarget), [selectedTarget]);
  useEffect(() => () => reportTarget.current(null), []);
  const [menuTarget, setMenuTarget] = useState<FontTarget | null>(null);

  /** Its font page, for a family you have. */
  const openRow = (fam: GoogleFamily | undefined) => {
    const face = fam && openFace(switchFaces(holdings.get(fam.id)));
    if (fam && face) onOpen({ faceKey: face.key, styleKey: face.key, rowKey: rowKeyOf(fam.id), name: fam.family });
  };

  useImperativeHandle(
    ref,
    () => ({
      focusRow: (key) => {
        const listed = key !== null && itemIndex.has(key);
        if (listed) sel.focus(key, false);
        revealActive();
        scrollRef.current?.focus({ preventScroll: true });
        return listed;
      },
    }),
    [itemIndex, sel],
  );

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (!e.currentTarget.contains(target) || target.closest("input, textarea")) return;
    setKeyboard(true);
    const onList = target === e.currentTarget;
    if (isMenuKey(e)) {
      if (onList) revealActive();
      menuOnActive.current = onList;
      openMenuFromKeyboard(e, onList && activeOnScreen && selection.focus ? document.getElementById(optionId(selection.focus)) : null);
      menuOnActive.current = false;
      return;
    }
    const command = listKeyCommand(e, IS_MAC);
    if (!command) return;
    if (command.kind === "clear") {
      // With nothing selected, Esc is left to whatever comes next.
      if (selection.keys.size) {
        e.preventDefault();
        sel.clear();
      }
      return;
    }
    // The active row's own controls keep their keys.
    if (!onList) return;
    switch (command.kind) {
      case "move":
        // One row at a time: Shift moves too, without extending.
        e.preventDefault();
        revealActive();
        sel.move(command.move, { extend: false, pageSize: pageSize(), across: 1 });
        return;
      case "open":
        e.preventDefault();
        revealActive();
        openRow(familyOfKey(selection.focus));
        return;
      case "toggle":
        // Space selects the active row (there's only ever one).
        e.preventDefault();
        if (selection.focus) sel.focus(selection.focus, true);
        return;
      case "selectAll":
        e.preventDefault();
        return;
    }
  };

  // ------------------------------------------------------------------------- actions

  /** Runs an action on a family and shows the message it resolves with, or its error. */
  const run = async (fam: GoogleFamily, action: () => Promise<string | void>) => {
    try {
      const message = await action();
      if (message) toast.success(message);
    } catch (e) {
      if (!wasStopped(e)) toast.error(fam.family, { description: e instanceof Error ? e.message : String(e) });
    }
  };
  const [removing, setRemoving] = useState<GoogleFamily | null>(null);
  // The last one stays drawn while the dialog fades out.
  const [removingShown, setRemovingShown] = useState<GoogleFamily | null>(null);
  if (removing && removing !== removingShown) setRemovingShown(removing);
  const removeConfirmed = useRef(false);
  const commands: RowCommands = {
    stop: (fam) => onStop(fam.id),
    get: (fam, copy) =>
      void run(fam, () => onInstall(fam.id).then(() => (copy ? `Downloaded Google's ${fam.family} and turned it on` : `${fam.family} downloaded and turned on`))),
    update: (fam) =>
      void run(fam, async () => ((await onInstall(fam.id)).unchanged ? `${fam.family} is already up to date` : `${fam.family} updated`)),
    uninstall: (fam) => {
      removeConfirmed.current = false;
      setRemoving(fam);
    },
    activate: (fam, on, scope) => onActivate(switchIds(holdings.get(fam.id), on), on, scope),
  };

  // ---------------------------------------------------------------------------- view

  const container = (
    <div
      ref={scrollRef}
      tabIndex={0}
      // Where focus goes back to from a dialog that has nowhere better (focusReturn.ts).
      {...{ [LIBRARY_LIST_ATTR]: "" }}
      role="listbox"
      aria-label="Google Fonts families"
      aria-activedescendant={focused && activeItem && selection.focus ? optionId(selection.focus) : undefined}
      // Keyboard focus shows on the active row; while that row is out of sight, on the list itself.
      className={cn("min-h-0 flex-1 overflow-y-auto fade-y", focused && keyboard && !activeOnScreen ? "outline-2 -outline-offset-2 outline-ring/60" : "outline-none")}
      onKeyDown={onKeyDown}
      onMouseDown={() => {
        pressedAt.current = performance.now();
        setKeyboard(false);
      }}
      onFocus={(e) => {
        if (e.target !== e.currentTarget) {
          innerFocus.current = e.target as HTMLElement;
          return;
        }
        innerFocus.current = null;
        const fromKeyboard = performance.now() - pressedAt.current > 300;
        setFocused(true);
        setKeyboard(fromKeyboard);
        sel.ensureFocus(firstOnScreen());
        const from = e.relatedTarget as HTMLElement | null;
        const fromPopup = !from || !!from.closest('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]');
        if (fromKeyboard && !fromPopup) revealActive();
      }}
      onBlur={(e) => {
        if (e.target === e.currentTarget) setFocused(false);
        // Focus went somewhere else on purpose: nothing to bring back if that control goes.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) innerFocus.current = null;
      }}
      onContextMenuCapture={(e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>("[data-row-key]");
        const key = el?.dataset.rowKey ?? (menuOnActive.current ? selection.focus : null);
        setMenuTarget(targetFor(key));
        // Right-clicking a row selects it, like Finder. It never opens the font.
        if (key) sel.focus(key, true);
      }}
    />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* The slim bar: what kind of families, and which of them. */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2">
        <ChoiceGroup look="chips" label="Category" value={category} options={[...CATEGORIES]} onChange={setCategory} />
        <span className="min-w-2 flex-1" />
        {show === "updates" && updates.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => !updatingAll && void onUpdateAll(updates)} disabled={updatingAll} focusableWhenDisabled>
            {updatingAll ? "Updating…" : "Update All"}
          </Button>
        )}
        <ChoiceGroup
          label="Show families"
          value={show}
          // How many have an update, so it's seen without picking it.
          options={CATALOG_SHOWS.map((o) => (o.value === "updates" && updates.length ? { ...o, label: `${o.label} ${updates.length.toLocaleString()}` } : o))}
          onChange={setShow}
        />
      </div>
      <CatalogNotice onlinePreviews={onlinePreviews} stale={!!catalog?.stale} loading={loading} onRefresh={() => reload(true)} />
      {category === "icons" && (
        <NoticeLine text="Icon fonts draw an icon when you type its name, such as “home”, in apps that support ligatures (letters drawn as one shape)." />
      )}

      {error && !catalog ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <Icon name="cloud--offline" size={36} className="text-muted-foreground" />
          <p className="max-w-sm text-sm text-muted-foreground">Couldn't load the Google Fonts catalog. {error}</p>
          <Button onClick={() => reload(true)}>Try again</Button>
        </div>
      ) : !catalog ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
          <Spinner aria-hidden className="size-4.5" />
          Loading the catalog…
        </div>
      ) : (
        <ContextMenu>
          <ContextMenuTrigger render={container}>
            <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
              {virtualizer.getVirtualItems().map((item) => {
                const row = items[item.index];
                if (row.kind === "heading") {
                  return (
                    // Not an option: each row's name already says whether you have it.
                    <div
                      key={item.key}
                      data-index={item.index}
                      ref={virtualizer.measureElement}
                      aria-hidden
                      className="absolute inset-x-2 top-0 flex items-end px-4 pb-1.5"
                      style={{ transform: `translateY(${item.start}px)`, height: HEADING_HEIGHT }}
                    >
                      <h3 className="type-label text-text-label">
                        {row.label} · {row.count.toLocaleString()}
                      </h3>
                    </div>
                  );
                }
                const fam = row.family;
                const key = rowKeyOf(fam.id);
                const holding = holdings.get(fam.id);
                const working = busy.has(fam.id);
                const plan = rowPlan(fam, holding, working);
                const isSelected = selection.keys.has(key);
                const active = selection.focus === key;
                const id = optionId(key);
                const faces = switchFaces(holding);
                const state = summarize(faces);
                const switchBusy = faces.some((face) => face.copies.some((c) => switching.has(c.path)));
                return (
                  <div
                    key={item.key}
                    data-index={item.index}
                    data-row-key={key}
                    ref={virtualizer.measureElement}
                    id={id}
                    role="option"
                    aria-selected={isSelected}
                    aria-setsize={order.length}
                    aria-posinset={position.get(key)}
                    aria-label={rowLabel(fam, plan, holding)}
                    aria-describedby={`${id}-facts ${id}-state`}
                    // The current row of the focused list shows its hover button, as hover does.
                    data-current={active && focused ? "" : undefined}
                    className={cn(rowClass(isSelected, active && focused && keyboard, false), "absolute inset-x-2 top-0")}
                    style={{ transform: `translateY(${item.start}px)` }}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest(ROW_CONTROLS)) return;
                      sel.click(key, { toggle: false, range: false });
                    }}
                    onDoubleClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (e.target as HTMLElement).closest(ROW_CONTROLS)) return;
                      openRow(fam);
                    }}
                  >
                    <FamilyInfo
                      family={fam}
                      match={matches.get(fam.id)}
                      text={previewText}
                      online={onlinePreviews}
                      size={size}
                      facts={factsText(fam, holding)}
                      quiet={plan.main === "switch" && !state.lock && state.on === 0}
                      factsId={`${id}-facts`}
                    />
                    <RowControls
                      fam={fam}
                      plan={plan}
                      holding={holding}
                      place={plan.have && !plan.downloaded ? sourceOf(faces[0].primary) : ""}
                      progress={downloads.get(fam.id)}
                      switchBusy={switchBusy}
                      tab={active ? 0 : -1}
                      stateId={`${id}-state`}
                      commands={commands}
                    />
                  </div>
                );
              })}
            </div>
            {visible.length === 0 && (
              <EmptyState size="sm" icon="search" title={noMatchText(view.filters)} />
            )}
          </ContextMenuTrigger>
          <ContextMenuContent className="min-w-56">
            {menuTarget ? (
              <FontActionItems kind="context" target={menuTarget} index={tagIndex} />
            ) : (
              <DropdownMenuItem disabled>Get this family to use its menu</DropdownMenuItem>
            )}
          </ContextMenuContent>
        </ContextMenu>
      )}

      <AlertDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
        {/* Uninstalled: the button that opened it is gone, so focus goes to the list. */}
        <AlertDialogContent finalFocus={() => (removeConfirmed.current ? scrollRef.current : null) ?? true}>
          <AlertDialogHeader>
            <AlertDialogTitle>Uninstall {removingShown?.family}?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription render={<div className="flex flex-col gap-2" />}>
            {removingShown && uninstallWords(removingShown.family, holdings.get(removingShown.id)).map((w) => <p key={w}>{w}</p>)}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const fam = removing;
                removeConfirmed.current = true;
                setRemoving(null);
                if (fam) void run(fam, () => onRemove(fam));
              }}
            >
              Uninstall
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * A line above the list, only while something's wrong: Google can't be reached for online
 * previews, or the catalog shown is the last saved copy.
 */
function CatalogNotice({ onlinePreviews, stale, loading, onRefresh }: { onlinePreviews: boolean; stale: boolean; loading: boolean; onRefresh: () => void }) {
  const offline = useGoogleOffline() && onlinePreviews;
  const words = [offline && `Google can't be reached, so some families show their names. ${KEEPS_TRYING}`, stale && "Showing the last saved catalog."]
    .filter(Boolean)
    .join(" ");
  if (!words) return null;
  return (
    <NoticeLine icon="cloud--offline" text={words}>
      {stale && (
        <Button size="sm" variant="ghost" onClick={() => !loading && onRefresh()} disabled={loading} focusableWhenDisabled>
          {loading ? "Checking…" : "Try Again"}
        </Button>
      )}
    </NoticeLine>
  );
}
