import { toast } from "@unicron/ui/sonner";
import type { Face } from "@/library";
import { IS_MAC } from "@/components/TitleBar";
import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@unicron/ui/dropdown-menu";
import { Icon } from "@unicron/ui/icon";
import type { Exception } from "./api";
import { setException, useSync } from "./store";

const HERE = IS_MAC ? "On this Mac" : "On this computer";

/** Only fonts with a PostScript name sync (a `file:` key names a path on this computer). */
const syncable = (faces: Face[]) => [...new Set(faces.map((f) => f.key).filter((k) => k.startsWith("ps:")))];

/**
 * "On this Mac: Follow sync / Always on / Never on", for a font's right-click menu. Shown only
 * while sync is on. With several fonts, the current choice is ticked only if they all share it.
 */
export function SyncFontMenuItems({ faces }: { faces: Face[] }) {
  const { status, exceptions } = useSync();
  if (!status?.enabled) return null;
  const keys = syncable(faces);
  const values = new Set<Exception>(keys.map((k) => exceptions.get(k) ?? "follow"));
  const current = values.size === 1 ? [...values][0] : "";
  const choose = (value: Exception) =>
    setException(keys, value).catch((e) => toast.error("Couldn't change that", { description: String(e) }));
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        {/* Greyed out for fonts with no PostScript name, which can't sync. */}
        <DropdownMenuSubTrigger disabled={!keys.length}>
          <Icon name="sync" size={16} />
          {HERE}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="min-w-52">
          <DropdownMenuRadioGroup value={current} onValueChange={(v) => choose(v as Exception)}>
            <DropdownMenuRadioItem value="follow">Follow sync</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="on">Always on here</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="off">Never on here</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  );
}
