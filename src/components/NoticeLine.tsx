import { Icon, type IconName } from "@unicron/ui/icon";

/** One calm line above a list: what's different about it, and a way to act on that (`children`). */
export function NoticeLine({ icon = "information", text, children }: { icon?: IconName; text: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mx-4 mt-3 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-surface-sunken px-3.5 py-2.5 text-text-secondary">
      <Icon name={icon} size={18} className="shrink-0" />
      <p className="type-ui min-w-48 flex-1 text-pretty">{text}</p>
      {children}
    </div>
  );
}
