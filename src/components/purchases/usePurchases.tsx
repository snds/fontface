import { useMemo, useRef, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { toast } from "@unicron/ui/sonner";
import { api, type PurchaseFind, type PurchaseImported, type PurchasesStatus } from "@/api";
import { watchNotice } from "@/purchaseWatch";
import { message } from "@/purchaseWords";
import { IS_MAC } from "../TitleBar";
import type { PurchaseActions, PurchaseAsk } from "./parts";
import { PurchaseDialogs } from "./PurchaseDialogs";

/** What App does for purchases that also changes the library. */
export interface PurchaseOps {
  add: (find: PurchaseFind, store: string | null) => Promise<void>;
  addPath: (path: string, store: string | null) => Promise<void>;
  replace: (find: PurchaseFind, dir: string) => Promise<void>;
  /** `transferred`: the license went to someone else (the download isn't offered again). */
  remove: (item: PurchaseImported, transferred?: boolean) => Promise<void>;
  subscriptionEnded: (store: string, name: string) => Promise<void>;
}

/**
 * Purchases' actions and dialogs, for its view, the sidebar and Settings. App keeps the status
 * (`reload` reads it again) and the operations under way, so both outlast any one screen.
 */
export function usePurchases(status: PurchasesStatus | null, reload: () => void, ops: PurchaseOps) {
  const [ask, setAsk] = useState<PurchaseAsk | null>(null);
  const [importing, setImporting] = useState<{ path: string; store: string } | null>(null);
  const [checking, setChecking] = useState(false);
  /** A watch setting change is in flight. */
  const [watchBusy, setWatchBusy] = useState(false);
  /** Why turning watching on didn't fully work (a folder macOS wouldn't let Fontface see). */
  const [watchNote, setWatchNote] = useState<string | null>(null);

  const run = async (op: () => Promise<unknown>, done?: string) => {
    try {
      await op();
      if (done) toast.success(done);
    } catch (e) {
      toast.error(message(e));
    } finally {
      reload();
    }
  };
  const setting = async (op: () => Promise<unknown>) => {
    if (watchBusy) return;
    setWatchBusy(true);
    await run(op);
    setWatchBusy(false);
  };

  const latest = useRef<PurchaseActions>(null!);
  latest.current = {
    add: (find, store) => void run(() => ops.add(find, store)),
    replace: (find, dir) => void run(() => ops.replace(find, dir)),
    dismiss: (find) => void run(() => api.purchasesDismiss(find.id)),
    bought: (item) => void run(() => api.purchasesConfirmLicense(item.dir), `${item.label} is no longer marked as a trial`),
    ask: setAsk,
    pick: async (directory) => {
      const path = await openDialog(
        directory
          ? { directory: true, title: "Import a folder of purchased fonts" }
          : { filters: [{ name: "Fonts or zip", extensions: ["zip", "otf", "ttf", "ttc", "otc"] }], title: "Import purchased fonts" },
      );
      if (typeof path !== "string") return;
      setImporting({ path, store: (await api.purchasesDetectStore(path).catch(() => null)) ?? "" });
    },
    checkNow: async () => {
      if (checking) return;
      setChecking(true);
      await run(async () => {
        const n = await api.purchasesCheckNow();
        toast.info(n ? `Found ${n} new font ${n === 1 ? "download" : "downloads"}` : "No new font downloads");
      });
      setChecking(false);
    },
    // Turning on is when macOS asks for access to Downloads; the answer decides what's shown.
    setWatching: (on) =>
      void setting(async () => {
        const change = await api.purchasesSetWatching(on);
        setWatchNote(on ? watchNotice(change, IS_MAC) : null);
        if (on && change.watching) toast.success("Watching for font downloads");
      }),
    addFolder: async () => {
      const path = await openDialog({ directory: true, title: "Watch a folder for font downloads" });
      if (typeof path === "string") void setting(() => api.purchasesAddFolder(path));
    },
    removeFolder: (path) => void setting(() => api.purchasesRemoveFolder(path)),
  };
  // One set of functions for good, each running the newest.
  const actions = useMemo(
    () => Object.fromEntries(Object.keys(latest.current).map((k) => [k, (...args: never[]) => (latest.current[k as keyof PurchaseActions] as (...a: never[]) => void)(...args)])) as unknown as PurchaseActions,
    [],
  );

  const dialogs = (
    <PurchaseDialogs
      stores={status?.stores ?? []}
      importing={importing}
      onStore={(store) => setImporting((was) => was && { ...was, store })}
      onImport={(go) => {
        if (go && importing) void run(() => ops.addPath(importing.path, importing.store || null));
        setImporting(null);
      }}
      ask={ask}
      onAnswer={(yes) => {
        setAsk(null);
        if (!yes || !ask) return;
        if (ask.kind === "ended") void run(() => ops.subscriptionEnded(ask.store, ask.name));
        else void run(() => ops.remove(ask.item, ask.kind === "transferred"), `Removed ${ask.item.label}`);
      }}
    />
  );
  return { actions, checking, watchBusy, watchNote, dialogs };
}
