import { useEffect, useState } from "react";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@unicron/ui/dropdown-menu";
import { Button } from "@unicron/ui/button";
import { Icon } from "@unicron/ui/icon";
import { CONTEXT, DROPDOWN, Tip, type Kit } from "@/components/Tip";
import { cn } from "@/lib/utils";
import { SECTIONS, type MenuLine, type SidebarCommand, type SidebarSection } from "@/sidebar";
import { openMenuFromKeyboard } from "@/tags/menus";

/** A menu's lines (sidebar.ts) as items of a dropdown or right-click menu. Their words show, so
 *  they have no tooltips. */
export function MenuLines({ kit, lines, run }: { kit: Kit; lines: MenuLine[]; run: (id: SidebarCommand) => void }) {
  const { Item, Separator } = kit;
  return (
    <>
      {lines.map((line, i) =>
        line === "-" ? (
          <Separator key={`-${i}`} />
        ) : (
          <Item key={line.id} disabled={line.disabled} onClick={() => run(line.id)}>
            <Icon name={line.icon} size={16} />
            {line.label}
          </Item>
        ),
      )}
    </>
  );
}

/**
 * A sidebar section's small heading (Sources, Tags). A click opens or closes the section (Right
 * opens it, then moves into it; Left closes it), and a closed one says how many rows it holds.
 * The section's menu (`menu`, run by `run`) is on the "…" button, shown on hover and keyboard
 * focus, and on a right-click or Shift-F10. While fonts or tags are dragged (`dragging`), resting
 * on a closed heading opens it. `enter`: where Right goes once the section is open (a selector,
 * within its rows).
 */
export function SectionHeading({
  section,
  open,
  onOpenChange,
  contentId,
  count,
  menu,
  run,
  enter = "button",
  dragging = false,
}: {
  section: SidebarSection;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The id of the section's rows, which the heading shows and hides. */
  contentId: string;
  /** How many rows it holds, shown while it's closed. */
  count: number;
  menu: MenuLine[];
  run: (id: SidebarCommand) => void;
  enter?: string;
  dragging?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { label } = SECTIONS[section];

  useEffect(() => {
    if (open || !dragging || !hovered) return;
    const t = setTimeout(() => onOpenChange(true), 700);
    return () => clearTimeout(t);
  }, [open, dragging, hovered, onOpenChange]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      if (!open) onOpenChange(true);
      else document.getElementById(contentId)?.querySelector<HTMLElement>(enter)?.focus();
    } else if (e.key === "ArrowLeft" && open) {
      e.preventDefault();
      onOpenChange(false);
    }
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger
        className="group/heading mt-4 flex h-7 shrink-0 items-center gap-1 pr-1 pl-2.5"
        onKeyDown={openMenuFromKeyboard}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        data-section-heading={section}
      >
        <h2 className="flex min-w-0 flex-1">
          <button
            type="button"
            className="type-label -mx-1 inline-flex items-center gap-0.5 rounded-sm px-1 text-text-label hover:text-text-secondary"
            aria-expanded={open}
            aria-controls={open ? contentId : undefined}
            onClick={() => onOpenChange(!open)}
            onKeyDown={onKeyDown}
          >
            {label}
            <Icon name="chevron--down" size={14} className={cn("transition-transform", !open && "-rotate-90")} />
            {!open && <span className="type-caption tabular-nums">{count.toLocaleString()}</span>}
          </button>
        </h2>
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <Tip tip="More">
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`More for ${label}`}
                  // Invisible until hover or focus, but always there for keyboard and VoiceOver users.
                  className={cn("opacity-0 group-hover/heading:opacity-100 focus-visible:opacity-100", menuOpen && "opacity-100")}
                />
              }
            >
              <Icon name="overflow-menu--horizontal" size={16} />
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent align="end" width="auto" className="min-w-48">
            <MenuLines kit={DROPDOWN} lines={menu} run={run} />
          </DropdownMenuContent>
        </DropdownMenu>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-48">
        <MenuLines kit={CONTEXT} lines={menu} run={run} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
