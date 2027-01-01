import { Switch as UnicronSwitch } from "@unicron/ui/switch"
import { cn } from "@/lib/utils"

/**
 * Unicron's switch, with one thing it lacks (a recorded gap): `focusableWhenDisabled`. While
 * `disabled`, it's greyed out and ignores presses but stays in the Tab order and takes the
 * pointer, so focus doesn't drop when it greys out under it. Base UI's Switch has no such option
 * (a disabled one leaves the Tab order), so it's read-only then, and says it's unavailable
 * (aria-disabled).
 */
function Switch({
  className,
  focusableWhenDisabled = false,
  disabled,
  readOnly,
  ...props
}: Omit<React.ComponentProps<typeof UnicronSwitch>, "size"> & {
  focusableWhenDisabled?: boolean
}) {
  const held = focusableWhenDisabled && !!disabled
  return (
    <UnicronSwitch
      disabled={held ? false : disabled}
      readOnly={held || readOnly}
      aria-disabled={held || undefined}
      className={cn("aria-disabled:cursor-not-allowed aria-disabled:opacity-50", className)}
      {...props}
    />
  )
}

export { Switch }
