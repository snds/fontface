import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog"
import { DialogClose, DialogDescription } from "@unicron/ui/dialog"
import { Button } from "@unicron/ui/button"
import { DialogContent } from "./dialog"

/*
 * A question before something is removed or lost, in Unicron's question-size dialog. Base UI's
 * alert dialog holds it, so a screen reader announces it as an alert and a press outside doesn't
 * answer it. Unicron's ConfirmDialog does neither (a recorded gap). Focus starts on Cancel, the
 * first control.
 */

export { DialogFooter as AlertDialogFooter, DialogHeader as AlertDialogHeader, DialogTitle as AlertDialogTitle } from "@unicron/ui/dialog"

const AlertDialog = AlertDialogPrimitive.Root

function AlertDialogContent({ ...props }: React.ComponentProps<typeof DialogContent>) {
  return <DialogContent showCloseButton={false} {...props} />
}

function AlertDialogDescription({ ...props }: React.ComponentProps<typeof DialogDescription>) {
  return <DialogDescription size="body" {...props} />
}

const AlertDialogAction = Button

function AlertDialogCancel({ ...props }: React.ComponentProps<typeof DialogClose>) {
  return <DialogClose render={<Button variant="secondary" />} {...props} />
}

export { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription }
