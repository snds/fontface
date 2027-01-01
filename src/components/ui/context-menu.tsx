import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu"
import { DropdownMenuContent } from "@unicron/ui/dropdown-menu"
import { cn } from "@/lib/utils"

/*
 * A right-click menu. Unicron has none yet (a recorded gap), so what opens it is Fontface's; the
 * panel and everything in it are Unicron's menu (@unicron/ui/dropdown-menu), which Base UI lets
 * both kinds of menu share. Its items, groups, labels and submenus come straight from there.
 */

function ContextMenu({ ...props }: ContextMenuPrimitive.Root.Props) {
  return <ContextMenuPrimitive.Root data-slot="context-menu" {...props} />
}

function ContextMenuTrigger({ className, ...props }: ContextMenuPrimitive.Trigger.Props) {
  return <ContextMenuPrimitive.Trigger data-slot="context-menu-trigger" className={cn("select-none", className)} {...props} />
}

/** Unicron's menu panel, opening beside the pointer and as wide as its longest item. */
function ContextMenuContent({ ...props }: React.ComponentProps<typeof DropdownMenuContent>) {
  return <DropdownMenuContent side="right" alignOffset={4} sideOffset={0} width="auto" {...props} />
}

export { ContextMenu, ContextMenuTrigger, ContextMenuContent }
