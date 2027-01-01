import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "@unicron/ui/sonner";
import { Button } from "@unicron/ui/button";
import { Icon, type IconName } from "@unicron/ui/icon";
import { PRIVACY_SETTINGS_LABEL, PRIVACY_SETTINGS_URL } from "@/purchaseWatch";
import { message } from "@/purchaseWords";
import { IS_MAC } from "../TitleBar";
import { ListCard } from "../ListCard";
import { type PurchaseActions } from "./parts";

function Way({ icon, title, body, children }: { icon: IconName; title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3.5 px-4 py-3.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-text-secondary">
        <Icon name={icon} size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-ui-emphasis">{title}</span>
        <span className="type-caption text-pretty text-text-label">{body}</span>
      </div>
      {children}
    </div>
  );
}

/** Why watching couldn't see a folder, and where to allow it. */
export function WatchNote({ note }: { note: string }) {
  return (
    <div role="status" className="type-caption flex flex-col items-start gap-2 text-pretty text-text-secondary">
      <p>{note}</p>
      {IS_MAC && (
        <Button size="sm" variant="outline" onClick={() => openUrl(PRIVACY_SETTINGS_URL).catch((e) => toast.error(message(e)))}>
          {PRIVACY_SETTINGS_LABEL}
        </Button>
      )}
    </div>
  );
}

/** Purchases with nothing added and nothing to review: the three ways to add fonts you bought. */
export function PurchasesEmpty({ watching, watchBusy, checking, watchNote, actions }: { watching: boolean; watchBusy: boolean; checking: boolean; watchNote: string | null; actions: PurchaseActions }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-6">
      <div className="m-auto flex w-full max-w-140 flex-col gap-6">
        <div className="flex flex-col gap-1.5 px-0.5">
          <h2 className="text-2xl leading-8 font-semibold">Add the fonts you bought</h2>
          <p className="text-base text-pretty text-text-secondary">Fontface copies them into its own folder and keeps the license beside them.</p>
        </div>
        <ListCard>
          {watching ? (
            <Way icon="download" title="Watching Downloads" body="Nothing new yet. Fonts you download show up here.">
              <Button size="sm" variant="outline" disabled={checking} focusableWhenDisabled onClick={actions.checkNow}>
                {checking ? "Checking…" : "Check Now"}
              </Button>
            </Way>
          ) : (
            <Way icon="download" title="Watch Downloads" body={`Fontface offers to add each font you buy.${IS_MAC ? " macOS asks once for permission." : ""}`}>
              <Button size="sm" disabled={watchBusy} focusableWhenDisabled aria-label="Turn on watching Downloads" onClick={() => actions.setWatching(true)}>
                Turn On
              </Button>
            </Way>
          )}
          <Way icon="ZIP" title="Import a zip or font file" body="For something you bought earlier.">
            <Button size="sm" variant="outline" aria-label="Choose a zip or font file…" onClick={() => actions.pick(false)}>
              Choose…
            </Button>
          </Way>
          <Way icon="folder" title="Import a folder" body="For many purchases kept together.">
            <Button size="sm" variant="outline" aria-label="Choose a folder…" onClick={() => actions.pick(true)}>
              Choose…
            </Button>
          </Way>
        </ListCard>
        {watchNote && <WatchNote note={watchNote} />}
      </div>
    </div>
  );
}
