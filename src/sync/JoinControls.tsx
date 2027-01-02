import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { toast } from "@unicron/ui/sonner";
import { Button } from "@unicron/ui/button";
import { Icon, type IconName } from "@unicron/ui/icon";
import { RadioGroup, RadioRow } from "@unicron/ui/radio-group";
import { cn } from "@/lib/utils";
import { IS_MAC } from "@/components/TitleBar";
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
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { syncApi, type FolderContents, type SyncStatus } from "./api";
import { computerNames, joinFacts } from "./joinWords";
import { setSyncStatus } from "./store";

const COMPUTER = IS_MAC ? "Mac" : "computer";

/**
 * After sharing starts: syncs once, so it says what happened rather than what will. Taking another
 * computer's settings announces itself, with Undo (store.ts), whenever they arrive.
 */
async function firstSync(title: string, description: string) {
  const status = await syncApi.syncNow();
  setSyncStatus(status);
  if (status.settingsWaiting) toast.success(title, { description: `Your other ${COMPUTER}'s files are still arriving. This ${COMPUTER} takes its settings when they're here.` });
  else if (!(status.settings && status.settingsFrom)) toast.success(title, { description });
}

/** Chooses the sync folder. If other computers sync through it already, asks before joining them. */
export function ChooseFolder({ label, icon, title, disabled, describedBy }: { label: string; icon?: IconName; title: string; disabled?: boolean; describedBy: string }) {
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<(FolderContents & { path: string }) | null>(null);
  const [asking, setAsking] = useState(false);

  const start = async (path: string, settings: boolean) => {
    setBusy(true);
    try {
      setSyncStatus(await syncApi.setFolder(path, settings));
      await firstSync("Sync is on", settings ? "Your tags, families, which fonts are on, and settings sync through this folder." : `This ${COMPUTER} keeps its own settings.`);
    } catch (e) {
      toast.error("Couldn't use that folder", { description: String(e) });
    } finally {
      setBusy(false);
    }
  };

  const choose = async () => {
    const path = await open({ directory: true, multiple: false, title });
    if (typeof path !== "string") return;
    setBusy(true);
    try {
      const contents = await syncApi.lookInFolder(path);
      if (contents.computers.length) {
        setFound({ ...contents, path });
        setAsking(true);
      } else await start(path, true);
    } catch (e) {
      toast.error("Couldn't use that folder", { description: String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button size="sm" variant="outline" disabled={disabled || busy} focusableWhenDisabled aria-describedby={describedBy} onClick={choose}>
        {(busy || icon) && (
          <span className={cn("inline-flex", busy && "animate-spin")}>
            <Icon name={busy ? "sync" : icon!} size={16} />
          </span>
        )}
        {label}
      </Button>
      <Dialog open={asking} onOpenChange={setAsking}>
        {found && (
          <JoinDialog
            found={found}
            onStart={(settings) => {
              setAsking(false);
              void start(found.path, settings);
            }}
            onCancel={() => setAsking(false)}
          />
        )}
      </Dialog>
    </>
  );
}

function JoinDialog({ found, onStart, onCancel }: { found: FolderContents; onStart: (settings: boolean) => void; onCancel: () => void }) {
  const [settings, setSettings] = useState("theirs");
  const facts = joinFacts(found, COMPUTER);
  const fact = (icon: IconName, text: string) => (
    <li className="flex items-start gap-2.5">
      <span className="mt-px inline-flex shrink-0 text-text-secondary">
        <Icon name={icon} size={18} />
      </span>
      {text}
    </li>
  );
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Sync with {computerNames(found.computers)}?</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <div className="flex flex-col gap-4">
          <ul className="type-ui flex flex-col gap-2.5 font-normal">
            {fact("tag", facts.tags)}
            {fact("toggle--on", facts.fonts)}
            {facts.settings && fact("settings--adjust", facts.settings)}
          </ul>
          {found.settingsFrom && (
            <div className="flex flex-col gap-2">
              <h3 id="sync-join-settings" className="type-ui">
                Settings on this {COMPUTER}
              </h3>
              <RadioGroup aria-labelledby="sync-join-settings" value={settings} onValueChange={(v) => setSettings(String(v))}>
                <div className="flex flex-col gap-2">
                  <RadioRow
                    variant="card"
                    value="theirs"
                    label={`Use ${found.settingsFrom}'s settings`}
                    description="Appearance, previews, sidebar, and lists match, and stay in sync."
                  />
                  <RadioRow variant="card" value="own" label={`Keep this ${COMPUTER}'s settings`} description="Settings don't sync here. You can change this later." />
                </div>
              </RadioGroup>
            </div>
          )}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={() => onStart(!found.settingsFrom || settings === "theirs")}>Start Sync</Button>
      </DialogFooter>
    </DialogContent>
  );
}

/** The Settings switch under What syncs. Asks first when turning it on changes this computer's settings. */
export function ShareSettings({ status, id, labelledBy, describedBy }: { status: SyncStatus; id: string; labelledBy: string; describedBy: string }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = async (on: boolean) => {
    setBusy(true);
    try {
      setSyncStatus(await syncApi.setSettings(on));
      if (on) await firstSync("Settings sync is on", `Your other computers can use this ${COMPUTER}'s settings.`);
    } catch (e) {
      toast.error("Couldn't change that", { description: String(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Switch
        id={id}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        checked={status.settings}
        disabled={busy}
        focusableWhenDisabled
        onCheckedChange={(on) => (on && status.settingsFrom ? setAsking(true) : void set(on))}
      />
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Use {status.settingsFrom}'s settings?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>This {COMPUTER}'s appearance, previews, sidebar, and lists change to match, and stay in sync.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setAsking(false);
                void set(true);
              }}
            >
              Use Settings
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
