import { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "@unicron/ui/sonner";
import type { PurchaseFind, PurchaseImported, PurchasesStatus } from "@/api";
import { Button } from "@unicron/ui/button";
import { Icon } from "@unicron/ui/icon";
import { Spinner } from "@unicron/ui/spinner";
import { dayWords, downloadSource, fileName, findFacts, findName, message } from "@/purchaseWords";
import { ListCard } from "../ListCard";
import { type PurchaseActions } from "./parts";
import { StoreSelect } from "./StoreSelect";

/** Whether there's anything to review above the purchases in your library. */
export const needsReview = (status: PurchasesStatus | null, busy: ReadonlySet<string>) =>
  !!status && (status.finds.some((f) => f.status === "new") || status.imported.some((i) => i.trialReminder) || [...busy].some((k) => k.startsWith("path:")));

/** One thing to decide: a picture, what it is, and the choices. */
function Ask({ icon, attention, title, children, actions }: { icon: React.ReactNode; attention?: boolean; title: React.ReactNode; children: React.ReactNode; actions: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 px-4 py-3">
      <span className={attention ? "flex size-14 shrink-0 items-center justify-center rounded-lg bg-message-needs-you text-needs-you-text" : "flex size-14 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-text-secondary"}>{icon}</span>
      <div className="flex min-w-60 flex-1 flex-col gap-0.5">
        <span className="type-ui-emphasis text-pretty">{title}</span>
        {children}
      </div>
      <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2">{actions}</div>
    </div>
  );
}

/**
 * What waits for you on Purchases, above the fonts already in your library: downloads Fontface
 * found, and fonts that may still be trials.
 */
export function PurchaseReview({ status, busy, actions }: { status: PurchasesStatus; busy: ReadonlySet<string>; actions: PurchaseActions }) {
  const finds = status.finds.filter((f) => f.status === "new");
  const reminders = status.imported.filter((i) => i.trialReminder);
  /** Imports under way that have no card of their own (a zip or folder you picked). */
  const adding = [...busy].filter((k) => k.startsWith("path:")).map((k) => k.slice(5)).filter((p) => !finds.some((f) => f.path === p));
  const replacing = new Set(finds.filter((f) => f.replaces && busy.has(`path:${f.path}`)).map((f) => f.replaces));
  return (
    <>
      {(finds.length > 0 || adding.length > 0) && (
        <ListCard title={finds.length ? `${finds.length} new ${finds.length === 1 ? "download" : "downloads"}` : "Adding"}>
          {adding.map((path) => (
            <p key={path} role="status" className="type-ui flex items-center gap-2 px-4 py-3 text-text-secondary">
              <Spinner aria-hidden className="size-4" />
              Adding {fileName(path)}…
            </p>
          ))}
          {finds.map((find) => (
            <Find key={find.id} find={find} status={status} busy={busy} actions={actions} />
          ))}
        </ListCard>
      )}
      {reminders.length > 0 && (
        <ListCard title={reminders.length === 1 ? "Needs an answer" : `${reminders.length} need an answer`}>
          {reminders.map((item) => (
            <Ask
              key={item.dir}
              attention
              icon={<Icon name="time" size={22} />}
              title={`Is ${item.label} still a trial?`}
              actions={
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${item.label}…`}
                    disabled={busy.has(`dir:${item.dir}`) || replacing.has(item.dir)}
                    focusableWhenDisabled
                    onClick={() => actions.ask({ kind: "remove", item })}
                  >
                    Remove…
                  </Button>
                  <Button size="sm" variant="outline" aria-label={`I bought ${item.label}`} disabled={busy.has(`dir:${item.dir}`)} focusableWhenDisabled onClick={() => actions.bought(item)}>
                    I Bought It
                  </Button>
                </>
              }
            >
              <span className="type-caption text-text-label">Trial fonts usually can't be used for paid work. Added {dayWords(item.importedAt)}.</span>
            </Ask>
          ))}
        </ListCard>
      )}
    </>
  );
}

function Find({ find, status, busy, actions }: { find: PurchaseFind; status: PurchasesStatus; busy: ReadonlySet<string>; actions: PurchaseActions }) {
  const [store, setStore] = useState("");
  const from = downloadSource(find.referrer ?? find.originUrl);
  const working = busy.has(`path:${find.path}`);
  /** A newer version of something already added. */
  const older: PurchaseImported | undefined = find.replaces ? status.imported.find((i) => i.dir === find.replaces) : undefined;
  const name = findName(find);
  const dismiss = (
    <Button size="sm" variant="ghost" aria-label={`Dismiss ${name}`} disabled={working} focusableWhenDisabled onClick={() => actions.dismiss(find)}>
      Dismiss
    </Button>
  );
  const icon = <Icon name={find.isFolder ? "folder" : find.name.toLowerCase().endsWith(".zip") ? "ZIP" : "font"} size={22} />;
  if (find.contents.tooLarge) {
    return (
      <Ask icon={icon} title={find.name} actions={dismiss}>
        <span className="type-caption text-pretty text-text-label">This holds too many fonts to be one download. To add it, choose Import, then Folder.</span>
      </Ask>
    );
  }
  const facts = findFacts(find);
  const unreadable = find.contents.unreadable.length;
  return (
    <Ask
      icon={icon}
      title={name}
      actions={
        <>
          {!find.store && !older && <StoreSelect label={`Store for ${name}`} value={store} stores={status.stores} onChange={setStore} />}
          {dismiss}
          {older ? (
            <Button
              size="sm"
              disabled={working || busy.has(`dir:${older.dir}`) || find.missing}
              focusableWhenDisabled
              aria-label={`Replace ${older.label} with ${name}`}
              onClick={() => actions.replace(find, older.dir)}
            >
              {working && <Spinner aria-hidden className="size-4" />}
              Replace
            </Button>
          ) : (
            <Button size="sm" disabled={working || find.missing} focusableWhenDisabled aria-label={`Add ${name} to Library`} onClick={() => actions.add(find, find.store ?? (store || null))}>
              {working && <Spinner aria-hidden className="size-4" />}
              Add to Library
            </Button>
          )}
        </>
      }
    >
      <span className="type-caption text-pretty text-text-label">
        {facts.join(" · ")}
        {from && " · "}
        {from &&
          (from.openable ? (
            <button className="underline-offset-2 hover:underline" onClick={() => openUrl(from.url).catch((e) => toast.error(message(e)))}>
              from {from.host}
            </button>
          ) : (
            `from ${from.host}`
          ))}
        {" · "}
        {dayWords(find.foundAt)}
      </span>
      {older && <span className="type-caption text-pretty text-text-secondary">Newer than the version you added {dayWords(older.importedAt)}. The same styles turn back on.</span>}
      {(find.missing || unreadable > 0) && (
        <span className="type-caption text-pretty text-destructive">
          {find.missing ? "The download is gone. Download it again, or dismiss this." : `${unreadable} ${unreadable === 1 ? "file" : "files"} couldn't be read.`}
        </span>
      )}
    </Ask>
  );
}
