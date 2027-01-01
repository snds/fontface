import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "@unicron/ui/sonner";
import { Button } from "@unicron/ui/button";
import { PRIVACY_SETTINGS_LABEL, PRIVACY_SETTINGS_URL } from "@/purchaseWatch";
import { message } from "@/purchaseWords";
import { IS_MAC } from "../TitleBar";
import { Way, WaysPage } from "../WaysPage";
import { type PurchaseActions } from "./parts";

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
    <WaysPage
      title="Add the fonts you bought"
      body="Fontface copies them into its own folder and keeps the license beside them."
      foot={watchNote && <WatchNote note={watchNote} />}
    >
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
    </WaysPage>
  );
}
