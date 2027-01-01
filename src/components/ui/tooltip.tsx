import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"
import { cn } from "@/lib/utils"
import { noteTooltipEscape } from "@/tips"

/*
 * Unicron's tooltip (@unicron/ui/tooltip): its look, class for class. The parts stay Fontface's
 * because Unicron's has no way to do three things the app needs (a recorded gap): Esc that closes
 * the tooltip and still does its other job, a popup above toasts that never makes the page taller,
 * and one tooltip shared by a list's rows (a typed `handle`). Use it through components/Tip.tsx.
 */

const TooltipProvider = TooltipPrimitive.Provider

/**
 * Esc closes an open tooltip and still does what it does where focus is, in the same press:
 * closes the dialog, popover or menu around it, clears a list's selection, goes Back, leaves
 * Settings. Base UI would keep the key from going on, so the first Esc would only close the
 * tooltip. The press is noted as one a tooltip closed on (tips.ts, keyHandled), so the window's
 * Esc handlers don't take the tooltip's preventDefault for something having handled it.
 */
function Tooltip<Payload>({ onOpenChange, ...props }: TooltipPrimitive.Root.Props<Payload>) {
  return (
    <TooltipPrimitive.Root
      data-slot="tooltip"
      onOpenChange={(open, details) => {
        onOpenChange?.(open, details)
        if (open || details.reason !== "escape-key" || details.isCanceled) return
        details.allowPropagation()
        if (details.event) noteTooltipEscape(details.event)
      }}
      {...props}
    />
  )
}

function TooltipTrigger({ ...props }: TooltipPrimitive.Trigger.Props) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}

function TooltipContent({
  className,
  side = "top",
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  children,
  ...props
}: TooltipPrimitive.Popup.Props &
  Pick<
    TooltipPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset"
  >) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        // Fixed, so a tooltip that follows its control past the window's edge (a row the list
        // scrolled away) never makes the page taller.
        positionMethod="fixed"
        // Above everything, toasts too (sonner's layer is 999999999): a button in a toast (a
        // scan's Details) shows its tooltip over the toast, not under it.
        className="isolate z-[1000000000]"
      >
        <TooltipPrimitive.Popup
          data-slot="tooltip-content"
          className={cn(
            "bg-text-body text-surface-ground type-caption motion-fade motion-fade-fast inline-flex w-fit max-w-(--c-tooltip-max-width) origin-(--transform-origin) items-center gap-1.5 rounded px-2 py-1 break-words has-data-[slot=kbd]:pr-1",
            className
          )}
          {...props}
        >
          {children}
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  )
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
