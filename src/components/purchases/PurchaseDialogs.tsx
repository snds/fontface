import { useState } from "react";
import type { PurchasesStatus } from "@/api";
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
import { fileName } from "@/purchaseWords";
import type { PurchaseAsk } from "./parts";
import { StoreSelect } from "./StoreSelect";

/** What each question says. */
function words(ask: PurchaseAsk): { title: string; body: string; confirm: string } {
  switch (ask.kind) {
    case "remove":
      return {
        title: `Remove “${ask.item.label}”?`,
        body: "Its fonts are turned off and the copy Fontface made is deleted. Your original download isn't touched.",
        confirm: "Remove",
      };
    case "transferred":
      return {
        title: `Mark “${ask.item.label}” as transferred?`,
        body: "Use this when you've passed the license on to someone else, so you can't keep using these fonts. They're turned off and the copy Fontface made is deleted. Fontface won't offer this download again. Your original download isn't touched.",
        confirm: "Turn Off and Remove",
      };
    case "ended":
      return {
        title: `Remove all ${ask.name} fonts?`,
        body: "Fonts from this subscription may only be used while it's active. They'll be turned off and the copies Fontface made deleted.",
        confirm: "Remove",
      };
  }
}

/** Purchases' dialogs: which store an import is from, and the questions before removing. */
export function PurchaseDialogs({
  stores,
  importing,
  onStore,
  onImport,
  ask,
  onAnswer,
}: {
  stores: PurchasesStatus["stores"];
  importing: { path: string; store: string } | null;
  onStore: (store: string) => void;
  onImport: (go: boolean) => void;
  ask: PurchaseAsk | null;
  onAnswer: (yes: boolean) => void;
}) {
  // The last one stays drawn while its dialog fades out.
  const [asked, setAsked] = useState(ask);
  if (ask && ask !== asked) setAsked(ask);
  const [picked, setPicked] = useState(importing);
  if (importing && importing !== picked) setPicked(importing);
  const say = asked && words(asked);
  return (
    <>
      <AlertDialog open={importing !== null} onOpenChange={(open) => !open && onImport(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Where is {picked ? fileName(picked.path) : "this"} from?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>Fontface files purchases by store, and keeps their license with them.</AlertDialogDescription>
          <div>
            <StoreSelect label="Store" value={picked?.store ?? ""} stores={stores} onChange={onStore} />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => onImport(true)}>Add to Library</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={ask !== null} onOpenChange={(open) => !open && onAnswer(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{say?.title}</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogDescription>{say?.body}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => onAnswer(true)}>
              {say?.confirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
