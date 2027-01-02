import {
  DialogClose,
  DialogContent as UnicronDialogContent,
  DialogHeader as UnicronDialogHeader,
} from "@unicron/ui/dialog"
import { Button } from "@unicron/ui/button"
import { Icon } from "@unicron/ui/icon"
import { DialogDragStrip, useTitleBar } from "@/components/TitleBar"
import { Tip } from "@/components/Tip"
import { cn } from "@/lib/utils"

export { Dialog, DialogBody, DialogDescription, DialogFooter, DialogTitle } from "@unicron/ui/dialog"

/**
 * Unicron's dialog in Fontface's window. On macOS the app's top row is the title bar, so the
 * dialog keeps clear of it and the row still moves the window while the backdrop covers it
 * (Unicron docs/05-consuming.md → Desktop title bar). Its close button is an icon with no words,
 * so it has a tooltip with its name and key (Tip.tsx), which Unicron's own doesn't (a recorded gap).
 */
function DialogContent({ className, children, showCloseButton = true, size = "question", ...props }: React.ComponentProps<typeof UnicronDialogContent>) {
  const titleBar = useTitleBar()
  return (
    <UnicronDialogContent
      beforeContent={<DialogDragStrip />}
      showCloseButton={false}
      size={size}
      className={cn(titleBar && "[--c-dialog-titlebar-inset:--spacing(13)]", className)}
      {...props}
    >
      {children}
      {/* Last, so focus starts in the content. Where Unicron puts its own: centred on the title's line. */}
      {showCloseButton && (
        <span className="absolute top-5 right-4.5 flex h-(--type-title-leading) items-center">
          <Tip tip="Close" shortcut="Esc">
            <DialogClose render={<Button variant="ghost" size="icon" aria-label="Close" />}>
              <Icon name="close" />
            </DialogClose>
          </Tip>
        </span>
      )}
    </UnicronDialogContent>
  )
}

/** Unicron's header, keeping clear of the close button above. */
function DialogHeader({ className, ...props }: React.ComponentProps<typeof UnicronDialogHeader>) {
  return <UnicronDialogHeader className={cn("pr-[calc(var(--c-dialog-padding)+--spacing(12))]", className)} {...props} />
}

export { DialogContent, DialogHeader }
