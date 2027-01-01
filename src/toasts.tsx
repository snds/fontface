import { toast, type ToastOptions } from "@unicron/ui/sonner";
import { Spinner } from "@unicron/ui/spinner";

/*
 * Toasts are Unicron's: `toast` and `Toaster` from @unicron/ui/sonner, never from the sonner package (its
 * toasts would go to a second list that nothing shows). Two kinds Unicron doesn't have yet are
 * here (recorded gaps).
 */

/** Work that's still going: a spinner before the words, and it stays until it's replaced (show
 *  another toast with its id). Returns the id. */
export function progressToast(title: string, options?: Omit<ToastOptions, "duration">) {
  return toast(
    <span className="flex items-center gap-2">
      <Spinner aria-hidden className="size-4" />
      {title}
    </span>,
    { ...options, duration: Infinity },
  );
}

/** A question with two answers. Unicron's toasts have one action, so the second, quieter one is
 *  sonner's own `cancel`, which Unicron's Toaster passes on (App.tsx styles it). */
export function questionToast(title: string, options: ToastOptions & { cancel: { label: string; onClick: () => void } }) {
  return toast(title, options);
}
