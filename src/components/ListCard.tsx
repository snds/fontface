import { cn } from "@/lib/utils";

/** A card of rows, divided edge to edge, under a heading (with `action` at its end). */
export function ListCard({
  title,
  action,
  note,
  className,
  children,
}: {
  title?: string;
  action?: React.ReactNode;
  /** A line under the heading, about every row. */
  note?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className={cn("flex flex-col gap-2", className)}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-0.5">
          <h2 className="type-ui-emphasis text-text-secondary">{title}</h2>
          {action}
          {note && <p className="type-caption basis-full text-text-label">{note}</p>}
        </div>
      )}
      <div className="divide-y overflow-hidden rounded-xl border bg-surface-raised">{children}</div>
    </section>
  );
}
