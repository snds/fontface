import { Icon, type IconName } from "@unicron/ui/icon";
import { ListCard } from "./ListCard";

/** One way to begin: what it is, and its button. */
export function Way({ icon, title, body, children }: { icon: IconName; title: string; body: string; children: React.ReactNode }) {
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

/** An empty place that asks one question or says one thing, with the ways to begin (`children`:
 *  `Way`s) in a card, and a line under it (`foot`). */
export function WaysPage({ title, body, foot, children }: { title: string; body: string; foot?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-6">
      <div className="m-auto flex w-full max-w-140 flex-col gap-6">
        <div className="flex flex-col gap-1.5 px-0.5">
          <h2 className="text-2xl leading-8 font-semibold">{title}</h2>
          <p className="text-base text-pretty text-text-secondary">{body}</p>
        </div>
        <ListCard>{children}</ListCard>
        {foot}
      </div>
    </div>
  );
}
