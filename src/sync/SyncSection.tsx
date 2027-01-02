import { useEffect, useState } from "react";
import { toast } from "@unicron/ui/sonner";
import { IS_MAC } from "@/components/TitleBar";
import { Button } from "@unicron/ui/button";
import { Icon, type IconName } from "@unicron/ui/icon";
import { copyText } from "@/lib/clipboard";
import { ConfirmButton, describe, SECTION_LIST, TextSetting, type GroupDef, type RowDef, type SectionDef } from "@/settings/parts";
import { syncApi, type SyncDevice, type SyncStatus } from "./api";
import { folderWords } from "./folderWords";
import { ChooseFolder, ShareSettings } from "./JoinControls";
import { loadSync, setSyncStatus, useSync } from "./store";

const COMPUTER = IS_MAC ? "Mac" : "computer";
const FILE_BROWSER = IS_MAC ? "Finder" : "File Explorer";
const n = (v: number) => v.toLocaleString();
const when = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** "2 minutes ago", "yesterday", or a date for anything older than a week. */
export function ago(ms: number): string {
  const s = Math.round((Date.now() - ms) / 1000);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (s < 45) return "just now";
  if (s < 3600) return rtf.format(-Math.round(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
  if (s < 7 * 86400) return rtf.format(-Math.round(s / 86400), "day");
  return when(ms);
}

/** Where a Fontface that doesn't update itself gets the current one. */
const DOWNLOAD_PAGE = "https://github.com/snds/releases/releases/tag/fontface-main";

/** What the Settings switch covers, and what it leaves alone. */
const SHARED_SETTINGS: [IconName, string][] = [
  ["contrast", "Appearance and translucent window"],
  ["text--scale", "Preview text, size, and style"],
  ["list", "Layout, sorting, and table columns"],
  ["side-panel", "What the sidebar and All show"],
  ["text--creation", "How families are grouped"],
  ["earth", "Google Fonts previews"],
];
const LOCAL_SETTINGS: [IconName, string][] = [
  ["login", "Opening, closing, and the Dock"],
  ["toggle--on", "How fonts turn on and off"],
  ["folder--open", "Folders and their colors"],
  ["shopping-bag", "Folders watched for purchases"],
  ["cloud--upload", "Backups"],
  ["restart", "Updates"],
];

function SettingsList({ title, items }: { title: string; items: [IconName, string][] }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <h3 className="type-label text-text-label">{title}</h3>
      <ul className="type-ui flex flex-col gap-2 font-normal">
        {items.map(([icon, text]) => (
          <li key={text} className="flex items-center gap-2">
            <span className="inline-flex shrink-0 text-text-secondary">
              <Icon name={icon} size={16} />
            </span>
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A computer that syncs here but can't share settings yet: why, and what to do there. */
function tooOld(d: SyncDevice): string {
  // A copy built on that computer has this version and never updates itself (README.md → Updates).
  return d.appVersion === "0.1.0"
    ? "Its Fontface is too old to share settings, and that copy doesn't update itself. Install the current Fontface there."
    : "Its Fontface is too old to share settings. Open Fontface there and update it in Settings › About.";
}

/** The Sync page of the settings. */
export function useSyncSection(): SectionDef {
  const { status } = useSync();
  const [busy, setBusy] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const [showList, setShowList] = useState(false);
  // Fresh status each time settings open (a device may have checked in since).
  useEffect(() => {
    loadSync();
  }, []);
  const meta = SECTION_LIST.find((s) => s.id === "sync")!;
  const intro = "Your tags, families, which fonts are on, and settings, shared through a folder you choose. Font files aren't copied.";

  if (!status || !status.enabled) {
    return {
      ...meta,
      intro,
      groups: [
        {
          id: "sync-start",
          rows: [
            {
              id: "syncFolder",
              label: "Sync folder",
              description: status
                ? "Choose one that iCloud Drive, Dropbox, OneDrive, Google Drive, Syncthing, or another sync app keeps up to date, and the same one on each computer. Fontface makes a “Fontface Sync” folder inside it."
                : "Sync is starting…",
              keywords: "sync folder cloud icloud dropbox onedrive google drive syncthing nextcloud other computers devices",
              control: (ids) => (
                // While sync starts, the row's description says so.
                <ChooseFolder label="Choose Folder…" icon="folder--open" title="Choose a folder to sync through" disabled={!status} describedBy={ids.description} />
              ),
            },
          ],
        },
      ],
    };
  }

  const syncNow = async () => {
    setBusy(true);
    try {
      setSyncStatus(await syncApi.syncNow());
      await loadSync();
    } catch (e) {
      toast.error("Couldn't sync", { description: String(e) });
    } finally {
      setBusy(false);
    }
  };

  const setDevice = async (name: string, group: string) => {
    try {
      setSyncStatus(await syncApi.setDevice(name, group));
    } catch (e) {
      toast.error("Couldn't change that", { description: String(e) });
      loadSync();
    }
  };

  const groups: GroupDef[] = [
    {
      id: "sync-folder",
      rows: [
        {
          id: "syncStatus",
          label: status.syncing || busy ? "Syncing…" : status.lastSync ? `Synced ${ago(status.lastSync)}` : "Not synced yet",
          description: describeStatus(status),
          keywords: "sync now status last synced",
          control: (ids) => (
            // While it syncs, the row's label says "Syncing…".
            <Button size="sm" variant="outline" disabled={busy} focusableWhenDisabled aria-describedby={ids.description} onClick={syncNow}>
              <Icon name="sync" size={16} className={busy || status.syncing ? "animate-spin" : undefined} />
              Sync Now
            </Button>
          ),
        },
        {
          id: "syncFolderPath",
          label: "Sync folder",
          description: status.folder ? folderWords(status.folder) : "",
          keywords: `sync folder change move turn off stop ${FILE_BROWSER}`,
          control: (ids) => (
            <>
              <ChooseFolder label="Change…" title="Choose another folder to sync through" describedBy={ids.description} />
              <ConfirmButton
                variant="ghost-destructive"
                label="Turn Off…"
                aria-describedby={ids.description}
                title="Turn off sync?"
                description={`This ${COMPUTER} stops sharing changes. Your tags and fonts here stay as they are, and so do the files in the sync folder, so your other computers keep what they have.`}
                confirm="Turn Off"
                onConfirm={async () => {
                  try {
                    setSyncStatus(await syncApi.turnOff());
                    toast.success("Sync is off");
                  } catch (e) {
                    toast.error("Couldn't turn sync off", { description: String(e) });
                  }
                }}
              />
            </>
          ),
        },
        ...(status.cloudFolder
          ? [
              {
                id: "syncKeepDownloaded",
                label: "Keep the sync folder downloaded",
                description: IS_MAC
                  ? "It's in a cloud drive, where files can be online-only. In Finder, Control-click the “Fontface Sync” folder and choose “Keep Downloaded” (or “Make Available Offline”), so syncing never waits for a download."
                  : "It's in a cloud drive, where files can be online-only. In File Explorer, right-click the “Fontface Sync” folder and choose “Always keep on this device”, so syncing never waits for a download.",
                keywords: "offline online-only download icloud google drive onedrive dropbox",
              },
            ]
          : []),
      ],
    },
    {
      id: "sync-what",
      title: "What syncs",
      rows: [
        {
          id: "syncChoices",
          label: "Tags, families, and which fonts are on",
          description: "Always shared while sync is on.",
          keywords: "what syncs shared tags families fonts on",
        },
        {
          id: "syncSettings",
          label: "Settings",
          description: status.settings ? "How Fontface looks and lists fonts." : `This ${COMPUTER} keeps its own settings.`,
          keywords: "what syncs shared settings preferences appearance preview sidebar layout same everywhere",
          control: (ids) => (
            <>
              <Button size="sm" variant="ghost" aria-expanded={showList} aria-describedby={ids.label} onClick={() => setShowList(!showList)}>
                {showList ? "Hide List" : "Show List"}
              </Button>
              <ShareSettings id={ids.control} labelledBy={ids.label} describedBy={ids.description} status={status} />
            </>
          ),
          below: () =>
            showList && (
              <div className="flex flex-wrap gap-6 pb-0.5">
                <SettingsList title="Shared" items={SHARED_SETTINGS} />
                <SettingsList title={`Stays on each ${COMPUTER}`} items={LOCAL_SETTINGS} />
              </div>
            ),
        },
      ],
    },
    {
      id: "sync-device",
      title: `This ${COMPUTER}`,
      rows: [
        {
          id: "syncDeviceName",
          label: "Name",
          description: `How this ${COMPUTER} appears on your other computers.`,
          keywords: "device computer name",
          labelsControl: true,
          control: (ids) => (
            <TextSetting
              id={ids.control}
              {...describe(ids)}
              value={status.deviceName}
              maxLength={100}
              className="w-50"
              onCommit={(name) => name.trim() && setDevice(name, status.group ?? "")}
            />
          ),
        },
        {
          id: "syncDeviceGroup",
          label: "Device group",
          description: "Optional. Computers in a group can share exceptions.",
          keywords: "device group work home",
          labelsControl: true,
          control: (ids) => (
            <TextSetting
              id={ids.control}
              {...describe(ids)}
              value={status.group ?? ""}
              maxLength={100}
              placeholder="None"
              className="w-50"
              onCommit={(group) => setDevice(status.deviceName, group)}
            />
          ),
        },
      ],
    },
    {
      id: "sync-others",
      title: "Other computers",
      rows: status.devices.length
        ? status.devices.map((d): RowDef => {
            const old = status.settings && !d.problem && d.tooOldForSettings;
            return {
              id: `syncDevice-${d.id}`,
              label: d.name,
              description: d.group ?? "",
              problem: d.problem,
              warning: old ? tooOld(d) : null,
              icon: d.problem || old ? "warning" : "laptop",
              keywords: "devices computers macs last seen synced",
              control: (ids) => (
                <>
                  {old && d.appVersion === "0.1.0" && (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-describedby={ids.label}
                      onClick={async () =>
                        (await copyText(DOWNLOAD_PAGE)) ? toast.success("Link copied", { description: `Open it on ${d.name}.` }) : toast.error("Couldn't copy the link", { description: DOWNLOAD_PAGE })
                      }
                    >
                      Copy Download Link
                    </Button>
                  )}
                  <span className="type-caption text-text-label">{d.lastSeen ? `Synced ${ago(d.lastSeen)}` : "Not synced yet"}</span>
                </>
              ),
            };
          })
        : [
            {
              id: "syncDevices",
              label: "None yet",
              description: `Choose the same folder in Fontface on your other computers. They appear here once their sync app has copied their files to this ${COMPUTER}.`,
              keywords: "devices computers macs last seen",
            },
          ],
    },
  ];

  if (status.missing.length) {
    const shown = status.missing.slice(0, 100);
    groups.push({
      id: "sync-missing",
      title: "Waiting for fonts",
      rows: [
        {
          id: "syncMissing",
          label: `${n(status.missing.length)} ${status.missing.length === 1 ? "font is" : "fonts are"} on elsewhere but not here`,
          description: `Each turns on when its file arrives on this ${COMPUTER}.`,
          keywords: "missing not on this device absent fonts",
          control: (ids) => (
            <Button size="sm" variant="outline" aria-expanded={showMissing} aria-describedby={ids.description} onClick={() => setShowMissing(!showMissing)}>
              {showMissing ? "Hide Fonts" : "Show Fonts"}
            </Button>
          ),
          below: () =>
            showMissing && (
              <ul className="max-h-60 overflow-y-auto rounded-lg border bg-background px-3 py-1.5 text-sm">
                {shown.map((m) => (
                  <li key={m.key} className="truncate py-0.5">
                    {m.family || m.key.slice(3).split("|")[0]}
                    {m.style && <span className="text-muted-foreground"> {m.style}</span>}
                  </li>
                ))}
                {status.missing.length > shown.length && (
                  <li className="py-0.5 text-muted-foreground">and {n(status.missing.length - shown.length)} more</li>
                )}
              </ul>
            ),
        },
      ],
    });
  }

  return { ...meta, intro, groups };
}

/** The line under the status: what's waiting, and anything wrong, in plain words. */
function describeStatus(s: SyncStatus): string {
  const parts: string[] = [];
  if (s.cloned) parts.push(`This ${COMPUTER}'s Fontface data was copied from another computer, so it now syncs as a computer of its own.`);
  if (s.newerFormat) parts.push(`Another computer uses a newer version of Fontface. Update Fontface on this ${COMPUTER} to sync with it.`);
  parts.push(...s.problems);
  if (s.pending > 0) parts.push(`${n(s.pending)} ${s.pending === 1 ? "change is" : "changes are"} waiting to be written to the folder.`);
  if (!parts.length) parts.push("Changes here are shared within a few seconds.");
  return parts.join(" ");
}
