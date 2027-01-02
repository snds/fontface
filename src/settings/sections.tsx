import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "@unicron/ui/sonner";
import {
  api,
  type AppSettings,
  type Folder,
  type FontSummary,
  type PurchaseImported,
  type PurchasesStatus,
  type RemovedFile,
  type SidebarSections,
  type TagBackup,
  type TurnOffAllReport,
  type UpdateStatus,
} from "@/api";
import { previewCacheButton } from "@/googlePreviews";
import { AUTO_CHECK_LABEL, builtAt, canCheck, channelName, updateLabel, updateLine } from "@/updates";
import { refreshGooglePreviews, useGooglePreviewAnswers } from "@/googlePreviewStore";
import { INSTALLED_LABEL } from "@/library";
import { canCheckNow, WATCH_LABEL, watchExplainer } from "@/purchaseWatch";
import { dayWords, shortList } from "@/purchaseWords";
import type { PurchaseActions } from "@/components/purchases/parts";
import { WatchNote } from "@/components/purchases/PurchasesEmpty";
import { ChoiceGroup } from "@/components/ChoiceGroup";
import { IS_MAC } from "@/components/TitleBar";
import { Button } from "@unicron/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@unicron/ui/dropdown-menu";
import { Icon } from "@unicron/ui/icon";
import { Spinner } from "@unicron/ui/spinner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@unicron/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { createTipHandle, CutShort, Tip, TipHost } from "@/components/Tip";
import { openTagDialog } from "@/tags/dialogs";
import { ago, useSyncSection } from "@/sync/SyncSection";
import { useSync } from "@/sync/store";
import { AppTile } from "@/components/AppTile";
import { PLATFORM, TRANSLUCENCY_LABEL, TRANSLUCENCY_OPTIONS, translucencyDescription, translucencyDisabledReason, translucencyShown } from "@/translucency";
import { ConfirmButton, describe, NumberField, SECTION_LIST, TextSetting, type GroupDef, type RowDef, type RowIds, type SectionDef, type SectionId } from "./parts";
import { useTranslucency } from "./translucent";
import { useSettings } from "./useSettings";
import { useUpdates } from "./useUpdates";

const OS = IS_MAC ? "macOS" : "Windows";
const COMPUTER = IS_MAC ? "Mac" : "computer";
const FILE_BROWSER = IS_MAC ? "Finder" : "File Explorer";
/** Where Fontface's icon sits while it runs: the macOS menu bar, or the Windows notification area. */
const TRAY_PLACE = IS_MAC ? "menu bar" : "notification area";
const n = (v: number) => v.toLocaleString();
const fileName = (path: string) => path.split(/[\\/]/).pop() || path;
const meta = (id: SectionId) => SECTION_LIST.find((s) => s.id === id)!;
const when = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

type Flag = { [K in keyof AppSettings]: AppSettings[K] extends boolean ? K : never }[keyof AppSettings];

/** What Turn Off All covers, in words: what's on now, then what it leaves and what's waiting. */
const onNow = (on: number) => (on === 0 ? "No fonts on" : `${n(on)} font ${on === 1 ? "file" : "files"} on`);
function aboutOnNow(on: number, waiting: number): string {
  const parts = [on > 0 && "Turned on by Fontface."];
  if (waiting > 0) parts.push(`${n(waiting)} ${on > 0 ? "more " : ""}${waiting === 1 ? "is" : "are"} set to come back on.`);
  if (on === 0 && waiting === 0) parts.push("Fontface hasn't turned any on.");
  parts.push(`Fonts installed with ${OS} stay on.`);
  return parts.filter(Boolean).join(" ");
}

/** What happens to fonts turned off while Fontface was closed, and what each choice does. */
const RESTORE_CHOICES = [
  { value: "always", label: "Turn them back on", does: "Fontface turns them back on without asking." },
  { value: "ask", label: "Ask me", does: "Fontface lists them and asks once." },
  { value: "never", label: "Leave them off", does: "They show as off in Fontface too." },
];

/** Your folders, and what can be done with each (App's own, as in the sidebar). */
export interface FolderActions {
  list: Folder[];
  /** When each was last checked while Fontface has been open (ms), by folder id. */
  checked: ReadonlyMap<number, number>;
  /** The ones being read now. */
  reading: (id: number) => boolean;
  onAdd: () => void;
  onRescan: (f: Folder) => void;
  onLocate: (f: Folder) => void;
  onReveal: (f: Folder) => void;
  onRemove: (f: Folder) => void;
}

function folderRow(f: Folder, { checked, reading, onRescan, onLocate, onReveal, onRemove }: FolderActions): RowDef {
  const at = checked.get(f.id);
  return {
    id: `folder-${f.id}`,
    label: f.label,
    icon: f.missing ? "folder--off" : "folder",
    description: [`${n(f.fontCount)} ${f.fontCount === 1 ? "font" : "fonts"}`, reading(f.id) ? "checking now…" : at && `checked ${ago(at)}`].filter(Boolean).join(" · "),
    problem: f.missing ? "Fontface can't find this folder" : null,
    keywords: `folder library locations rescan remove locate ${f.path}`,
    control: (ids) => (
      <>
        {f.missing && (
          <Button size="sm" variant="outline" aria-label={`Locate ${f.label}…`} aria-describedby={ids.description} onClick={() => onLocate(f)}>
            Locate…
          </Button>
        )}
        <DropdownMenu>
          <Tip tip="More">
            <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={`More for ${f.label}`} />}>
              <Icon name="overflow-menu--horizontal" size={18} />
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent align="end" width="auto" className="min-w-44">
            {!f.missing && (
              <>
                <DropdownMenuItem disabled={reading(f.id)} onClick={() => onRescan(f)}>
                  Rescan
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onReveal(f)}>Show in {FILE_BROWSER}</DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem variant="destructive" onClick={() => onRemove(f)}>
              Remove from Library…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </>
    ),
  };
}

export interface SectionProps {
  /** The library, for counting the fonts Fontface has turned on. */
  fonts: FontSummary[];
  folders: FolderActions;
  onTurnOffAll: () => Promise<TurnOffAllReport>;
  /** Purchases, as App keeps them, and what can be done with them (usePurchases). */
  purchases: {
    status: PurchasesStatus | null;
    error: string | null;
    busy: ReadonlySet<string>;
    actions: PurchaseActions;
    checking: boolean;
    watchBusy: boolean;
    watchNote: string | null;
  };
  /** Opens the Family groups page. */
  onReviewFamilyGroups: () => void;
  /** Put Back: removed files are listed again (App scans their folders). */
  onPutBack: (paths: string[]) => Promise<void>;
}

/** The purchases in your library, a card for each store, with what can be done about each. */
function purchaseGroups({ status, busy, actions }: SectionProps["purchases"]): GroupDef[] {
  const stores = new Map<string, PurchaseImported[]>();
  for (const item of status?.imported ?? []) stores.set(item.storeName, [...(stores.get(item.storeName) ?? []), item]);
  const replacing = new Set(status?.finds.filter((f) => f.replaces && busy.has(`path:${f.path}`)).map((f) => f.replaces));
  return [...stores].map(([name, items]): GroupDef => {
    const subscription = items.find((i) => i.subscriptionBound);
    const storeBusy = !!subscription && (busy.has(`store:${subscription.store}`) || items.some((i) => busy.has(`dir:${i.dir}`)));
    const rows = items.map(
      (item): RowDef => ({
        id: `purchase-${item.dir}`,
        label: item.label,
        description: [
          `${item.fontFiles} font ${item.fontFiles === 1 ? "file" : "files"}`,
          `added ${dayWords(item.importedAt)}`,
          item.licenseFiles.length ? `license: ${shortList(item.licenseFiles, 2)}` : "no license file",
          item.mayBeTrial && "may be a trial",
        ]
          .filter(Boolean)
          .join(" · "),
        keywords: "purchase license transferred remove trial",
        control: () => (
          <DropdownMenu>
            <Tip tip="More">
              <DropdownMenuTrigger
                render={
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`More for ${item.label}`}
                    disabled={storeBusy || busy.has(`dir:${item.dir}`) || replacing.has(item.dir)}
                    focusableWhenDisabled
                  />
                }
              >
                <Icon name="overflow-menu--horizontal" size={18} />
              </DropdownMenuTrigger>
            </Tip>
            <DropdownMenuContent align="end" width="auto" className="min-w-44">
              <DropdownMenuItem onClick={() => api.purchasesReveal(item.dir).catch((e) => toast.error(String(e)))}>Show in {FILE_BROWSER}</DropdownMenuItem>
              {item.mayBeTrial && <DropdownMenuItem onClick={() => actions.bought(item)}>I Bought It</DropdownMenuItem>}
              <DropdownMenuItem onClick={() => actions.ask({ kind: "transferred", item })}>License Transferred…</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => actions.ask({ kind: "remove", item })}>
                Remove…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      }),
    );
    if (subscription) {
      rows.push({
        id: `ended-${subscription.store}`,
        label: "Subscription",
        description: "These fonts may only be used while it's active.",
        keywords: "ended cancel",
        control: () => (
          <Button size="sm" variant="ghost" disabled={storeBusy} focusableWhenDisabled onClick={() => actions.ask({ kind: "ended", store: subscription.store, name })}>
            My Subscription Ended…
          </Button>
        ),
      });
    }
    return { id: `store-${items[0].store}`, title: `From ${name}`, rows };
  });
}

/** Files shown in Settings › Library's list of removed fonts before "Show all". */
const REMOVED_SHOWN = 50;

/** The fonts you removed from the library (Remove from Library…), read when settings open, and
 *  Put Back for one or all of them. */
function useRemovedFonts(onPutBack: (paths: string[]) => Promise<void>) {
  const [files, setFiles] = useState<RemovedFile[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(false);
  // One tooltip shared by the list's rows: after "Show all" it can hold thousands.
  const [tips] = useState(createTipHandle);
  const load = useCallback(() => api.fontsRemoved().then(setFiles, () => setFiles([])), []);
  useEffect(() => void load(), [load]);
  const putBack = async (paths: string[]) => {
    setBusy(true);
    try {
      await onPutBack(paths);
    } catch (e) {
      toast.error("Couldn't put the fonts back", { description: String(e) });
    } finally {
      setBusy(false);
      await load();
      // The Put Back that had focus went with its row: the next one takes it.
      requestAnimationFrame(() => {
        if (document.activeElement && document.activeElement !== document.body) return;
        document.querySelector<HTMLElement>('[aria-label="Removed fonts"] button')?.focus();
      });
    }
  };
  return { files, busy, putBack, all, showAll: () => setAll(true), open, toggle: () => setOpen((o) => !o), tips };
}

/** Things the settings show that live outside the settings themselves, read when the screen opens. */
function useOutsideState() {
  const [backups, setBackups] = useState<TagBackup[] | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  /** The Google Fonts preview cache's size in bytes; null until read (or if it can't be). */
  const [previewCache, setPreviewCache] = useState<number | null>(null);
  const [clearingCache, setClearingCache] = useState(false);

  const loadBackups = useCallback(() => {
    api.backupsList().then(setBackups, () => setBackups([]));
  }, []);
  const loadPreviewCache = useCallback(() => {
    api.googlePreviewCache().then(
      (c) => setPreviewCache(c.bytes),
      () => setPreviewCache(null),
    );
  }, []);

  useEffect(() => {
    loadBackups();
    loadPreviewCache();
    getVersion().then(setVersion, () => {});
  }, [loadBackups, loadPreviewCache]);

  // The Google Fonts page stays open under Settings, and its rows keep saving preview files (more
  // of them once previews are turned on, or after Clear). The size is read again once their
  // answers settle for a moment.
  const answers = useGooglePreviewAnswers();
  const answersAtOpen = useRef(answers);
  useEffect(() => {
    if (answers === answersAtOpen.current) return;
    const timer = setTimeout(loadPreviewCache, 500);
    return () => clearTimeout(timer);
  }, [answers, loadPreviewCache]);

  const backUpNow = async () => {
    setBackingUp(true);
    try {
      const b = await api.backupsCreate();
      toast.success("Tags backed up", { description: `${n(b.tags)} ${b.tags === 1 ? "tag" : "tags"}, ${when(b.createdAt)}` });
    } catch (e) {
      toast.error("Couldn't back up tags", { description: String(e) });
    } finally {
      setBackingUp(false);
      loadBackups();
    }
  };

  const clearPreviewCache = async () => {
    setClearingCache(true);
    try {
      await api.clearGooglePreviewCache();
      toast.success("Preview cache cleared");
    } catch (e) {
      toast.error("Couldn't clear the preview cache", { description: String(e) });
    } finally {
      setClearingCache(false);
      // Rows still showing a family ask again; fonts already on screen keep drawing.
      refreshGooglePreviews();
      loadPreviewCache();
    }
  };

  return {
    backups,
    backingUp,
    backUpNow,
    version,
    previewCache,
    clearingCache,
    clearPreviewCache,
  };
}

type SidebarKey = keyof SidebarSections;

/** Settings › Sidebar, in the sidebar's own order: LIBRARY's smart entries, SOURCES, then TAGS. */
const SIDEBAR_GROUPS: { id: string; title: string; rows: { key: SidebarKey; label: string; description: string; keywords?: string }[] }[] = [
  {
    id: "library",
    title: "Library",
    rows: [
      {
        key: "yours",
        label: "Your Fonts",
        description: `Fonts you added: in your folders, Google Fonts or Purchases. Fonts that are only in ${OS}'s own font folders aren't listed.`,
        keywords: "smart mine my own added user folders",
      },
      { key: "recent", label: "Recently Added", description: "Fonts added in the last 30 days, newest first.", keywords: "smart new latest date added" },
      {
        key: "active",
        label: "Active",
        description: `Fonts that are on right now, apart from the ones ${OS} always keeps on.`,
        keywords: "smart on turned on activated enabled",
      },
      {
        key: "untagged",
        label: "Not Tagged",
        description: "Fonts with none of your own tags. Built-in tags don't count.",
        keywords: "smart untagged no tags labels organize",
      },
    ],
  },
  {
    id: "sources",
    title: "Sources",
    rows: [
      { key: "fontBook", label: INSTALLED_LABEL, description: `Fonts installed in ${OS}, from its font folders as one source.`, keywords: "installed system folders" },
      { key: "google", label: "Google Fonts", description: "Google's free fonts: get them, turn them on and off, update or uninstall them.", keywords: "service catalog download" },
      { key: "adobe", label: "Adobe Fonts", description: "Fonts Creative Cloud has turned on.", keywords: "service creative cloud" },
      { key: "purchases", label: "Purchases", description: "Fonts you bought, found in your downloads.", keywords: "service store downloads" },
    ],
  },
  {
    id: "tags",
    title: "Tags",
    rows: [
      { key: "tags", label: "Tags", description: "Your tags, each with its own view.", keywords: "labels organize" },
      {
        key: "builtinTags",
        label: "Built-in tags",
        description: "Tags another app made for you, such as Fixed Width and Style. When hidden, fonts still show them.",
        keywords: "labels style fixed width defaults automatic classification group",
      },
    ],
  },
];

/** Rows that only matter while another row is on: Built-in tags sit inside Tags. */
const SIDEBAR_NEEDS: Partial<Record<SidebarKey, SidebarKey>> = { builtinTags: "tags" };

/** Every settings section, in order, with its rows and their controls. */
export function useSections(props: SectionProps): SectionDef[] | null {
  const { settings: s, update, reset } = useSettings();
  const outside = useOutsideState();
  const { status: sync } = useSync();
  const syncSection = useSyncSection();
  const settingsSync = !!sync?.enabled && sync.settings;
  const removed = useRemovedFonts(props.onPutBack);
  const translucency = useTranslucency();
  const updates = useUpdates();
  // Font files Fontface has turned on, outside the OS's own font folders: what Turn Off All
  // covers (`wanted`), and how many of those macOS has on right now (`on`). The rest are set to
  // come back on, e.g. from a drive that isn't connected, or waiting on "Ask me".
  const { on: fontsOn, wanted: fontsWanted } = useMemo(() => {
    const files = (pick: (f: FontSummary) => boolean) => new Set(props.fonts.filter(pick).map((f) => f.path)).size;
    return {
      on: files((f) => f.activated && f.osActive && !f.installed),
      wanted: files((f) => f.activated && !f.installed),
    };
  }, [props.fonts]);
  const fontsWaiting = fontsWanted - fontsOn;
  if (!s) return null;

  // A row's switch: the row's label names it, so it has no tooltip.
  const flag = (key: Flag, ids: RowIds) => (
    <Switch id={ids.control} {...describe(ids)} checked={s[key]} onCheckedChange={(on) => update({ [key]: on })} />
  );

  const turnOffAll = async () => {
    try {
      const r = await props.onTurnOffAll();
      if (r.failed.length) {
        toast.warning(`Turned off ${n(r.turnedOff)}; ${n(r.failed.length)} couldn't be turned off`, {
          description: r.failed
            .slice(0, 3)
            .map(([file, why]) => `${fileName(file)}: ${why}`)
            .join(" · "),
        });
      } else {
        toast.success(r.turnedOff === 1 ? "Turned off 1 font file" : `Turned off ${n(r.turnedOff)} font files`);
      }
    } catch (e) {
      toast.error("Couldn't turn fonts off", { description: String(e) });
    }
  };

  const { backups } = outside;
  const buys = props.purchases;
  const purchases = buys.status;

  const general: SectionDef = {
    ...meta("general"),
    groups: [
      {
        id: "look",
        title: "Look",
        rows: [
          {
            id: "theme",
            label: "Appearance",
            description: `Match your ${COMPUTER}, or always use light or dark.`,
            keywords: "theme dark mode light mode color scheme system",
            control: (ids) => (
              <ChoiceGroup
                labelledBy={ids.label}
                describedBy={ids.description}
                value={s.theme}
                onChange={(theme) => update({ theme })}
                options={[
                  { value: "system", label: "System" },
                  { value: "light", label: "Light" },
                  { value: "dark", label: "Dark" },
                ]}
              />
            ),
          },
          {
            id: "translucency",
            label: TRANSLUCENCY_LABEL,
            description: translucencyDescription(PLATFORM, translucency),
            keywords: "transparent transparency translucent see-through blur frosted glass vibrancy mica sidebar window background reduce transparency contrast",
            control: (ids) => (
              <ChoiceGroup
                labelledBy={ids.label}
                describedBy={ids.description}
                value={translucencyShown(s.translucency, translucency)}
                onChange={(translucency) => update({ translucency })}
                // Greyed out while the system rules it out; the description says why.
                disabled={!!translucencyDisabledReason(PLATFORM, translucency)}
                options={TRANSLUCENCY_OPTIONS}
              />
            ),
          },
          {
            id: "previewText",
            label: "Preview text",
            description: "What every font shows when Fontface opens. Leave it empty to show each family's name.",
            keywords: "sample default type to preview",
            labelsControl: true,
            control: (ids) => (
              <TextSetting
                id={ids.control}
                {...describe(ids)}
                value={s.previewText}
                maxLength={500}
                placeholder="Family names"
                className="w-60"
                onCommit={(previewText) => update({ previewText })}
              />
            ),
          },
          {
            id: "previewSize",
            label: "Preview size",
            description: "The text size Fontface opens with.",
            keywords: "default font size points pixels",
            control: (ids) => <PreviewSize ids={ids} value={s.previewSize} onCommit={(previewSize) => update({ previewSize })} />,
          },
        ],
      },
      {
        id: "startup",
        title: "Opening and closing",
        // While settings sync, the ones on this page that don't are marked.
        action: settingsSync && (
          <span className="type-caption flex items-center gap-1 px-1 text-text-label">
            <Icon name="laptop" size={14} />
            This {COMPUTER} only
          </span>
        ),
        rows: [
          {
            id: "restoreLastView",
            label: "Open where you left off",
            description: "Reopen the last view, with its All, Active, Inactive and Variable filters.",
            keywords: "restore remember last view filters launch startup",
            labelsControl: true,
            control: (ids) => flag("restoreLastView", ids),
          },
          ...(IS_MAC
            ? ([
                {
                  id: "launchAtLogin",
                  label: "Open at login",
                  description: s.showInMenuBar
                    ? "Start Fontface when you log in to your Mac. It starts in the menu bar, with its window closed."
                    : "Start Fontface when you log in to your Mac.",
                  keywords: "launch startup login item",
                  labelsControl: true,
                  control: (ids) => flag("launchAtLogin", ids),
                },
              ] satisfies RowDef[])
            : []),
          {
            id: "showInMenuBar",
            label: `Show Fontface in the ${TRAY_PLACE}`,
            description: "Its menu opens Fontface and turns off fonts that are on until logout. While it's there, closing the window keeps Fontface running.",
            keywords: "menu bar tray status icon notification area system tray background close window quit",
            labelsControl: true,
            control: (ids) => flag("showInMenuBar", ids),
          },
          ...(IS_MAC
            ? ([
                {
                  id: "dockIcon",
                  label: "Show in the Dock",
                  // Greyed out without the menu bar icon: the words say so.
                  description: s.showInMenuBar
                    ? "With the window closed, Fontface can stay in the menu bar alone. To bring the window back, use its menu bar icon, or open Fontface again from Spotlight or Applications."
                    : "With the window closed, Fontface can stay in the menu bar alone. Turn on “Show Fontface in the menu bar” to choose.",
                  keywords: "dock icon hide menu bar only background accessory spotlight",
                  control: (ids) => (
                    <ChoiceGroup
                      labelledBy={ids.label}
                      describedBy={ids.description}
                      value={s.showInMenuBar ? s.dockIcon : "always"}
                      onChange={(dockIcon) => update({ dockIcon })}
                      // Greyed out without the menu bar icon (the Dock icon is then the way back); the
                      // description says so.
                      disabled={!s.showInMenuBar}
                      options={[
                        { value: "always", label: "Always" },
                        { value: "whileOpen", label: "Only while open" },
                      ]}
                    />
                  ),
                },
                {
                  id: "keepRunningInBackground",
                  label: "Keep running when the window is closed",
                  description: s.showInMenuBar
                    ? "While Fontface is in the menu bar, it always keeps running. Without it there, this decides: click Fontface's Dock icon to bring the window back."
                    : "Fontface keeps watching for font purchases. Click its Dock icon to bring the window back.",
                  keywords: "background close window dock quit",
                  labelsControl: true,
                  // Greyed out while Fontface is in the menu bar: the description says why.
                  control: (ids) => (
                    <Switch
                      id={ids.control}
                      {...describe(ids)}
                      checked={s.keepRunningInBackground || s.showInMenuBar}
                      disabled={s.showInMenuBar}
                      focusableWhenDisabled
                      onCheckedChange={(on) => update({ keepRunningInBackground: on })}
                    />
                  ),
                },
              ] satisfies RowDef[])
            : []),
        ],
      },
      {
        id: "google",
        title: "Google Fonts",
        rows: [
          {
            id: "googlePreviews",
            label: "Show previews of Google Fonts you haven't downloaded",
            description:
              "Fontface downloads a tiny file with each family's name from fonts.googleapis.com and fonts.gstatic.com. Google sees your IP address and which families you view. Text you type is never sent.",
            keywords: "google fonts preview previews online internet network privacy catalog browse ip address download",
            labelsControl: true,
            control: (ids) => flag("googlePreviews", ids),
          },
          {
            id: "googlePreviewCache",
            label: "Preview cache",
            description: "The small preview files Fontface keeps, so previews show again without going online. Clearing it doesn't touch fonts you downloaded.",
            keywords: "google fonts preview cache clear delete empty storage disk space",
            control: (ids) => {
              const button = previewCacheButton(outside.previewCache, outside.clearingCache);
              return (
                // Stays focusable while it's busy clearing.
                <Button
                  size="sm"
                  variant="outline"
                  aria-describedby={ids.description}
                  disabled={button.disabled}
                  focusableWhenDisabled
                  onClick={outside.clearPreviewCache}
                >
                  {outside.clearingCache ? <Spinner aria-hidden className="size-4" /> : <Icon name="clean" size={16} />}
                  {button.label}
                </Button>
              );
            },
          },
        ],
      },
    ],
  };

  const library: SectionDef = {
    ...meta("library"),
    groups: [
      {
        id: "folders",
        title: "Folders",
        action: (
          <Button size="sm" variant="outline" onClick={props.folders.onAdd}>
            <Icon name="add" size={16} />
            Add Folder…
          </Button>
        ),
        rows: [
          ...(props.folders.list.length
            ? props.folders.list.map((f) => folderRow(f, props.folders))
            : [
                {
                  id: "folders",
                  label: "No folders yet",
                  description: "Fontface reads fonts where they are. Nothing is copied or moved.",
                  keywords: "add folder library locations",
                },
              ]),
          {
            id: "scanAtLaunch",
            label: "Check folders when Fontface opens",
            description: "Finds fonts added, changed, or removed while it was closed.",
            keywords: "scan rescan launch startup changes",
            labelsControl: true,
            control: (ids) => flag("scanAtLaunch", ids),
          },
        ],
      },
      {
        id: "shows",
        title: "What the library shows",
        rows: [
          {
            id: "showInstalledInAll",
            label: "Installed fonts in All Fonts",
            description: `When off, fonts that are only in ${OS}'s own folders stay under ${INSTALLED_LABEL}.`,
            keywords: `system installed all fonts hide show ${OS} folders library fonts`,
            labelsControl: true,
            control: (ids) => flag("showInstalledInAll", ids),
          },
          {
            id: "familyGroups",
            label: "Family groups",
            description: "See how styles are grouped into families, and change it.",
            keywords: "family families group groups by name merge keep separate move styles automatic weight bold italic combine split typeface",
            control: (ids) => (
              <Button size="sm" variant="outline" aria-describedby={ids.description} onClick={props.onReviewFamilyGroups}>
                Review Groups…
              </Button>
            ),
          },
        ],
      },
      {
        id: "removed",
        title: "Removed from the library",
        rows: [
          {
            id: "removedFonts",
            label: removed.files?.length ? `${n(removed.files.length)} removed font ${removed.files.length === 1 ? "file" : "files"}` : "Removed fonts",
            description: removed.files?.length
              ? "Your files were never deleted."
              : "Fonts you remove from the library can be put back from here. Their files are never deleted.",
            keywords: "removed remove from library hidden excluded put back restore undo",
            control: (ids) =>
              removed.files?.length ? (
                <>
                  <Button size="sm" variant="ghost" aria-expanded={removed.open} onClick={removed.toggle}>
                    {removed.open ? "Hide Files" : "Show Files"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-describedby={ids.description}
                    disabled={removed.busy}
                    focusableWhenDisabled
                    onClick={() => removed.putBack(removed.files!.map((f) => f.path))}
                  >
                    {removed.files.length === 1 ? "Put Back" : "Put All Back"}
                  </Button>
                </>
              ) : null,
            below: () =>
              !removed.open || !removed.files?.length ? null : (
                <>
                  <TipHost handle={removed.tips} />
                  <ul className="flex flex-col divide-y rounded-lg border bg-background" aria-label="Removed fonts">
                    {(removed.all ? removed.files : removed.files.slice(0, REMOVED_SHOWN)).map((f) => (
                      <li key={f.path} className="flex items-center gap-3 px-3 py-2">
                        <Icon name="font--off" size={16} className="text-muted-foreground" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm">{fileName(f.path)}</span>
                          {/* The whole path, when it doesn't fit. Screen readers read it all already. */}
                          <CutShort handle={removed.tips} tip={f.path} contentClassName="max-w-sm break-all">
                            <span className="truncate font-mono text-[11px] text-muted-foreground">{f.path}</span>
                          </CutShort>
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">{when(f.removedAt * 1000)}</span>
                        <Button size="xs" variant="ghost" disabled={removed.busy} focusableWhenDisabled aria-label={`Put back ${fileName(f.path)}`} onClick={() => removed.putBack([f.path])}>
                          Put Back
                        </Button>
                      </li>
                    ))}
                  </ul>
                  {!removed.all && removed.files.length > REMOVED_SHOWN && (
                    <Button size="xs" variant="ghost" className="self-start" onClick={removed.showAll}>
                      Show all {n(removed.files.length)}
                    </Button>
                  )}
                </>
              ),
          },
        ],
      },
    ],
  };

  const sidebar: SectionDef = {
    ...meta("sidebar"),
    intro: "Choose what the sidebar shows. All Fonts and your folders are always there.",
    groups: SIDEBAR_GROUPS.map((group) => ({
      id: `sidebar-${group.id}`,
      title: group.title,
      rows: group.rows.map((r) => {
        const needs = SIDEBAR_NEEDS[r.key];
        const off = !!needs && !s.sidebar[needs];
        return {
          id: `sidebar-${r.key}`,
          label: r.label,
          description: off ? `${r.description} Shown only while Tags is on.` : r.description,
          keywords: `sidebar show hide ${r.keywords ?? ""}`,
          labelsControl: true,
          // Greyed out while the row it sits inside is off: the description says so.
          control: (ids: RowIds) => (
            <Switch
              id={ids.control}
              {...describe(ids)}
              checked={s.sidebar[r.key]}
              disabled={off}
              focusableWhenDisabled
              onCheckedChange={(on) => update({ sidebar: { [r.key]: on } })}
            />
          ),
        };
      }),
    })),
  };

  const activation: SectionDef = {
    ...meta("activation"),
    groups: [
      {
        id: "turning-on",
        title: "Turning fonts on",
        rows: [
          {
            id: "activationMode",
            label: "Turn fonts on",
            description: "Applies to fonts you turn on from now on.",
            keywords: "activation mode temporary persistent permanent permanently session until log out logout restart stay on",
            below: (ids) => (
              <ChoiceGroup
                look="list"
                labelledBy={ids.label}
                describedBy={ids.description}
                value={s.activationMode}
                onChange={(activationMode) => update({ activationMode })}
                options={[
                  {
                    value: "persistent",
                    label: "Until you turn them off",
                    description: `They stay on after you quit Fontface or restart your ${COMPUTER}.`,
                  },
                  {
                    value: "temporary",
                    label: "Until you log out or restart",
                    description: "Handy for a single job. Logging out or restarting turns them off.",
                  },
                ]}
              />
            ),
          },
          {
            id: "clearTemporaryOnQuit",
            label: "Turn temporary fonts off when Fontface quits",
            description:
              s.activationMode === "temporary"
                ? "Fonts on until you log out are turned off as soon as you quit Fontface."
                : "Only affects fonts turned on with “Until you log out or restart”, including ones still on from before.",
            keywords: "quit temporary clear session",
            labelsControl: true,
            control: (ids) => flag("clearTemporaryOnQuit", ids),
          },
        ],
      },
      {
        id: "opening",
        title: "When Fontface opens",
        rows: [
          {
            id: "restoreOnLaunch",
            label: "Fonts turned off while Fontface was closed",
            description: `${RESTORE_CHOICES.find((c) => c.value === s.restoreOnLaunch)?.does ?? ""} Fonts turned on until you log out always stay off.`,
            keywords: "restore reactivate launch startup ask turn back on leave off",
            control: (ids) => (
              <Select value={s.restoreOnLaunch} onValueChange={(v) => v && update({ restoreOnLaunch: v as typeof s.restoreOnLaunch })} items={RESTORE_CHOICES}>
                <SelectTrigger aria-labelledby={ids.label} aria-describedby={ids.description}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RESTORE_CHOICES.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ),
          },
        ],
      },
      {
        id: "everything",
        title: "Right now",
        rows: [
          {
            id: "turnOffAll",
            label: onNow(fontsOn),
            description: aboutOnNow(fontsOn, fontsWaiting),
            keywords: "turn off all deactivate disable everything reset active",
            control: (ids) => (
              <ConfirmButton
                variant="ghost-destructive"
                label="Turn Off All…"
                aria-describedby={ids.description}
                disabled={fontsWanted === 0}
                // Stays focusable when it disables itself after turning everything off.
                focusableWhenDisabled
                title="Turn off all fonts Fontface turned on?"
                description={`${
                  fontsOn > 0 ? `${n(fontsOn)} font ${fontsOn === 1 ? "file" : "files"} will be turned off, and apps will stop showing them. ` : ""
                }${
                  fontsWaiting > 0 ? `${n(fontsWaiting)} ${fontsWaiting === 1 ? "file" : "files"} set to come back on will stay off. ` : ""
                }You can turn them back on at any time.`}
                confirm="Turn Off All"
                onConfirm={turnOffAll}
              />
            ),
          },
        ],
      },
    ],
  };

  const purchasesSection: SectionDef = {
    ...meta("purchases"),
    groups: [
      {
        id: "watching",
        rows: [
          {
            id: "watchPurchases",
            label: WATCH_LABEL,
            description: purchases?.watching ? "Fontface looks in the folders below and offers to add fonts you buy." : watchExplainer(IS_MAC),
            problem: purchases ? null : buys.error && `Couldn't read your purchases. ${buys.error}`,
            keywords: "downloads watcher store privacy permission access check now",
            labelsControl: true,
            below: () => buys.watchNote && <WatchNote note={buys.watchNote} />,
            // Greyed out until Fontface knows whether it's watching, and while a change saves.
            control: (ids) => (
              <>
                {purchases && canCheckNow(purchases.watching, purchases.folders.length, false) && (
                  <Button size="sm" variant="ghost" disabled={buys.checking} focusableWhenDisabled onClick={buys.actions.checkNow}>
                    {buys.checking ? "Checking…" : "Check Now"}
                  </Button>
                )}
                <Switch
                  id={ids.control}
                  {...describe(ids)}
                  checked={purchases?.watching ?? false}
                  disabled={!purchases || buys.watchBusy}
                  focusableWhenDisabled
                  onCheckedChange={buys.actions.setWatching}
                />
              </>
            ),
          },
          ...(purchases?.folders ?? []).map(
            (f): RowDef => ({
              id: `watched-${f.path}`,
              label: fileName(f.path),
              description: f.path,
              problem: f.problem && `${f.path}: ${f.problem}`,
              icon: f.problem ? "warning--alt" : "folder",
              keywords: "watched folders downloads",
              control: () => (
                <Tip tip="Stop watching">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Stop watching ${fileName(f.path)}`}
                    disabled={buys.watchBusy}
                    focusableWhenDisabled
                    onClick={() => buys.actions.removeFolder(f.path)}
                  >
                    <Icon name="close" size={18} />
                  </Button>
                </Tip>
              ),
            }),
          ),
        ],
        footer: (
          <Button size="sm" variant="outline" disabled={!purchases || buys.watchBusy} focusableWhenDisabled onClick={buys.actions.addFolder}>
            <Icon name="add" size={16} />
            Watch Another Folder…
          </Button>
        ),
      },
      ...purchaseGroups(buys),
    ],
  };

  const backupsSection: SectionDef = {
    ...meta("backups"),
    groups: [
      {
        id: "automatic",
        title: "Tag backups",
        rows: [
          {
            id: "tagBackups",
            label: "Back up tags automatically",
            description: "Once a day, when Fontface opens, if you have tags.",
            keywords: "backup automatic daily tags",
            labelsControl: true,
            control: (ids) => flag("tagBackups", ids),
          },
          {
            id: "tagBackupKeep",
            label: "Backups to keep",
            description: "When there are more, the oldest are deleted. From 1 to 50.",
            keywords: "keep count number rotate delete old",
            labelsControl: true,
            control: (ids) => (
              <NumberField
                id={ids.control}
                {...describe(ids)}
                min={1}
                max={50}
                value={s.tagBackupKeep}
                onCommit={(tagBackupKeep) => update({ tagBackupKeep })}
              />
            ),
          },
        ],
      },
      {
        id: "saved",
        title: "Saved backups",
        rows: [
          {
            id: "backupList",
            label: backups && backups.length ? `${n(backups.length)} ${backups.length === 1 ? "backup" : "backups"}` : "Backups",
            description: "Each holds your tags and location colors. Font files are not included in backups.",
            keywords: `restore saved backups list import back up now show reveal ${FILE_BROWSER} folder`,
            control: (ids) => (
              <>
                <Button size="sm" variant="outline" aria-describedby={ids.description} onClick={() => api.backupsReveal().catch((e) => toast.error(String(e)))}>
                  <Icon name="folder--open" size={16} />
                  Show in {FILE_BROWSER}
                </Button>
                {/* Stays focusable while it's busy, so keyboard focus isn't lost. */}
                <Button size="sm" variant="outline" disabled={outside.backingUp} focusableWhenDisabled onClick={outside.backUpNow}>
                  {outside.backingUp ? <Spinner aria-hidden className="size-4" /> : <Icon name="cloud--upload" size={16} />}
                  {outside.backingUp ? "Backing up…" : "Back up now"}
                </Button>
              </>
            ),
            below: () =>
              !backups ? null : backups.length === 0 ? (
                <p className="text-xs text-muted-foreground">No backups yet.</p>
              ) : (
                <ul className="flex flex-col divide-y rounded-lg border bg-background" aria-label="Saved backups">
                  {backups.map((b) => (
                    <li key={b.path} className="flex items-center gap-3 px-3 py-2">
                      <Icon name="recently-viewed" size={16} className="text-muted-foreground" />
                      <span className="flex-1 text-sm">{when(b.createdAt)}</span>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {n(b.tags)} {b.tags === 1 ? "tag" : "tags"}
                      </span>
                      <Button
                        size="xs"
                        variant="ghost"
                        aria-label={`Restore tags from the backup made on ${when(b.createdAt)}`}
                        onClick={() => openTagDialog({ kind: "import", source: { kind: "fontface", path: b.path }, backupMadeAt: b.createdAt })}
                      >
                        Restore…
                      </Button>
                    </li>
                  ))}
                </ul>
              ),
          },
        ],
      },
    ],
  };

  const version = updates?.version ?? outside.version ?? "";
  const built = builtAt(version);
  const about: SectionDef = {
    ...meta("about"),
    groups: [
      {
        id: "app",
        rows: [
          {
            id: "version",
            label: `Fontface ${version.replace(/-.*/, "")}`.trim(),
            description: [built && `Built ${built.toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" })}.`, updates && channelName(updates)].filter(Boolean).join(" ") || "Version unknown",
            picture: <AppTile className="size-10 rounded-[10px] text-lg" />,
            keywords: "about version app name channel",
          },
          ...(updates
            ? ([
                {
                  id: "updates",
                  label: updateLabel(updates),
                  description: updateLine(updates),
                  keywords: "update updates check new version download install restart reload upgrade",
                  control: (ids) => <UpdateActions status={updates} describedBy={ids.description} />,
                  // The status line is the description; screen readers hear it change.
                  below: () => (
                    <p role="status" className="sr-only">
                      {updateLine(updates)}
                    </p>
                  ),
                },
                ...(updates.enabled
                  ? ([
                      {
                        id: "updateAutoCheck",
                        label: AUTO_CHECK_LABEL,
                        description: "When Fontface opens, and every six hours.",
                        keywords: "update updates automatic auto check background",
                        labelsControl: true,
                        control: (ids) => flag("updateAutoCheck", ids),
                      },
                    ] satisfies RowDef[])
                  : []),
              ] satisfies RowDef[])
            : []),
        ],
      },
      {
        id: "data",
        title: "Your data",
        rows: [
          {
            id: "appData",
            label: "App data",
            description: "Your library list, tags, downloads, purchases, and backups.",
            keywords: `data folder database application support show reveal ${FILE_BROWSER}`,
            control: (ids) => (
              <Button size="sm" variant="outline" aria-describedby={ids.description} onClick={() => api.appDataReveal().catch((e) => toast.error(String(e)))}>
                <Icon name="folder--open" size={16} />
                Show in {FILE_BROWSER}
              </Button>
            ),
          },
          {
            id: "reset",
            label: "Reset all settings",
            description: "Your fonts, folders, and tags aren't touched.",
            keywords: "defaults reset restore factory",
            control: (ids) => (
              <ConfirmButton
                variant="ghost-destructive"
                label="Reset…"
                aria-describedby={ids.description}
                title="Reset all settings?"
                description={`Every setting on these pages goes back to how it started${IS_MAC ? ", and Fontface stops opening at login" : ""}. Sync and watching for font purchases stay as they are. Your fonts, folders, tags and purchased fonts aren't touched.`}
                confirm="Reset"
                onConfirm={async () => {
                  if (await reset()) toast.success("Settings are back to their defaults");
                }}
              />
            ),
          },
        ],
      },
    ],
  };

  return [general, library, sidebar, activation, syncSection, purchasesSection, backupsSection, about];
}

/**
 * Settings › About's update actions: Restart to Update once an update is ready, Reload App and
 * Check for Updates otherwise, and the download page where Fontface can't replace itself.
 */
function UpdateActions({ status, describedBy }: { status: UpdateStatus; describedBy: string }) {
  const run = (p: Promise<unknown>, failure: string) => p.catch((e) => toast.error(failure, { description: String(e) }));
  return (
    <>
      {status.state === "available" && status.link && (
        <Button size="sm" variant="outline" onClick={() => run(openUrl(status.link!), "Couldn't open the download page")}>
          <Icon name="launch" size={16} />
          Get It from GitHub
        </Button>
      )}
      {status.state === "ready" ? (
        <Button size="sm" onClick={() => run(api.updateRestart(), "Couldn't restart to update")}>
          Restart to Update
        </Button>
      ) : (
        <>
          <Button size="sm" variant="ghost" onClick={() => run(api.appReload(), "Couldn't reload Fontface")}>
            <Icon name="replay" size={16} />
            Reload App
          </Button>
          {/* Stays focusable while it's busy, so keyboard focus isn't lost. */}
          <Button
            size="sm"
            variant="outline"
            aria-describedby={describedBy}
            disabled={!canCheck(status)}
            focusableWhenDisabled
            onClick={() => run(api.updateCheck(), "Couldn't check for updates")}
          >
            {status.state === "checking" || status.state === "downloading" ? <Spinner aria-hidden className="size-4" /> : <Icon name="renew" size={16} />}
            Check for Updates
          </Button>
        </>
      )}
    </>
  );
}

/** The preview size slider: moves freely, and saves when you let go. */
function PreviewSize({ ids, value, onCommit }: { ids: RowIds; value: number; onCommit: (size: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? value;
  return (
    <>
      <Slider
        className="w-40"
        min={10}
        max={128}
        value={[shown]}
        onValueChange={(v) => setDraft(Array.isArray(v) ? v[0] : v)}
        onValueCommitted={(v) => {
          const size = Array.isArray(v) ? v[0] : v;
          setDraft(null);
          if (size !== value) onCommit(size);
        }}
        // The thumb takes its name from the root's label.
        aria-labelledby={ids.label}
        aria-describedby={ids.description}
      />
      <span className="w-12 text-right font-mono text-xs text-muted-foreground tabular-nums" aria-hidden>
        {shown}px
      </span>
    </>
  );
}
