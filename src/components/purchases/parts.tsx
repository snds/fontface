import type { PurchaseFind, PurchaseImported } from "@/api";

/** Something about a purchase that asks first (PurchaseDialogs). */
export type PurchaseAsk =
  | { kind: "remove"; item: PurchaseImported }
  | { kind: "transferred"; item: PurchaseImported }
  | { kind: "ended"; store: string; name: string };

/** What the Purchases view and its settings can do (usePurchases). Each says what went wrong
 *  in a message of its own. */
export interface PurchaseActions {
  add: (find: PurchaseFind, store: string | null) => void;
  /** Swaps a newer download in for the purchase in `dir`. */
  replace: (find: PurchaseFind, dir: string) => void;
  dismiss: (find: PurchaseFind) => void;
  /** It's no longer a trial. */
  bought: (item: PurchaseImported) => void;
  ask: (ask: PurchaseAsk) => void;
  /** Picks a zip or font files, or a folder, to add. */
  pick: (directory: boolean) => void;
  checkNow: () => void;
  setWatching: (on: boolean) => void;
  addFolder: () => void;
  removeFolder: (path: string) => void;
}

/** A card of rows, divided edge to edge, under a heading. */
export function ListCard({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      {title && <h2 className="type-ui-emphasis px-0.5 text-text-secondary">{title}</h2>}
      <div className="divide-y overflow-hidden rounded-xl border bg-surface-raised">{children}</div>
    </section>
  );
}
