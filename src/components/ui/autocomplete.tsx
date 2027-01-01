"use client"

import { Autocomplete as AutocompletePrimitive } from "@base-ui/react/autocomplete"
import { Input } from "@unicron/ui/input"
import { cn } from "@/lib/utils"

/** A text field that suggests values as you type, keeping whatever is typed. Unicron has none yet (a
 *  recorded gap): the field is Unicron's, and the list looks like its Select's. */
const Autocomplete = AutocompletePrimitive.Root

function AutocompleteInput({ ...props }: AutocompletePrimitive.Input.Props) {
  return <AutocompletePrimitive.Input data-slot="autocomplete-input" render={<Input />} {...props} />
}

function AutocompleteContent({
  className,
  children,
  side = "top",
  sideOffset = 4,
  align = "start",
  ...props
}: AutocompletePrimitive.Popup.Props & Pick<AutocompletePrimitive.Positioner.Props, "side" | "sideOffset" | "align">) {
  return (
    <AutocompletePrimitive.Portal>
      <AutocompletePrimitive.Positioner side={side} sideOffset={sideOffset} align={align} className="isolate z-50 outline-hidden">
        <AutocompletePrimitive.Popup
          data-slot="autocomplete-content"
          className={cn(
            "max-h-[min(var(--available-height),20rem)] w-(--anchor-width) max-w-(--available-width) origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-lg bg-popover p-1 text-popover-foreground rule-box motion-anchor motion-anchor-fast outline-none data-[empty]:hidden",
            className
          )}
          {...props}
        >
          {children}
        </AutocompletePrimitive.Popup>
      </AutocompletePrimitive.Positioner>
    </AutocompletePrimitive.Portal>
  )
}

const AutocompleteList = AutocompletePrimitive.List

function AutocompleteItem({ className, ...props }: AutocompletePrimitive.Item.Props) {
  return (
    <AutocompletePrimitive.Item
      data-slot="autocomplete-item"
      className={cn(
        "type-ui flex min-h-10 w-full cursor-default items-center gap-2 rounded-lg px-3 py-2.5 outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground",
        className
      )}
      {...props}
    />
  )
}

export { Autocomplete, AutocompleteContent, AutocompleteInput, AutocompleteItem, AutocompleteList }
