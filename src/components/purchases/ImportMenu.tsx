import { Button } from "@unicron/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@unicron/ui/dropdown-menu";
import { Icon } from "@unicron/ui/icon";
import type { PurchaseActions } from "./parts";

/** Import…, in the toolbar on Purchases: what to bring in, and where the ones you have are managed. */
export function ImportMenu({ actions, onManage }: { actions: PurchaseActions; onManage: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="shrink-0" />}>
        <Icon name="add" size={16} />
        Import…
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" width="auto" className="min-w-48">
        <DropdownMenuItem onClick={() => actions.pick(false)}>
          <Icon name="ZIP" size={16} />
          Zip or Font File…
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => actions.pick(true)}>
          <Icon name="folder" size={16} />
          Folder…
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onManage}>
          <Icon name="settings--adjust" size={16} />
          Manage Purchases…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
