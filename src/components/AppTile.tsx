import { cn } from "@/lib/utils";

/** Fontface's mark: the one place besides main actions, switches and links that's teal. */
export function AppTile({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("flex size-5 shrink-0 items-center justify-center rounded bg-primary-fill text-[11px] leading-none font-semibold text-primary-on-fill", className)}>
      Aa
    </span>
  );
}
