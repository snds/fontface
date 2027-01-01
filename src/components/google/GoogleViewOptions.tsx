import { useId } from "react";
import { Button } from "@unicron/ui/button";
import { Checkbox } from "@unicron/ui/checkbox";
import { Icon } from "@unicron/ui/icon";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@unicron/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { Tip } from "../Tip";

/** Where the catalog and its files come from. */
const SOURCE = "Catalog by Fontsource. Files from Google.";

/**
 * View options on Google Fonts: active or variable families only, whether yours come first, and
 * loading the catalog again. (Its layout is always Rows, and how previews look is the preview
 * bar's.)
 */
export function GoogleViewOptions({
  activeOnly,
  onActiveOnly,
  variableOnly,
  onVariableOnly,
  yoursFirst,
  onYoursFirst,
  loading,
  onRefresh,
}: {
  activeOnly: boolean;
  onActiveOnly: (on: boolean) => void;
  variableOnly: boolean;
  onVariableOnly: (on: boolean) => void;
  yoursFirst: boolean;
  onYoursFirst: (on: boolean) => void;
  loading: boolean;
  onRefresh: () => void;
}) {
  const id = useId();
  return (
    <Popover>
      <Tip tip="View options">
        <PopoverTrigger
          // Shaded while it narrows the list; the toolbar says how beside the place's name.
          render={<Button variant="ghost" size="icon-sm" aria-label="View options" className={cn((activeOnly || variableOnly) && "bg-surface-selected")} />}
        >
          <Icon name="filter" size={18} />
        </PopoverTrigger>
      </Tip>
      <PopoverContent align="end" className="w-80">
        <PopoverTitle className="sr-only">View options</PopoverTitle>
        <div className="flex flex-col gap-2" role="group" aria-labelledby={`${id}-show`}>
          <span id={`${id}-show`} className="text-xs font-medium text-muted-foreground">
            Show
          </span>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={activeOnly} onCheckedChange={(on) => onActiveOnly(on)} />
            Active families only
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={variableOnly} onCheckedChange={(on) => onVariableOnly(on)} />
            Variable fonts only
          </label>
        </div>
        <label className="flex items-start justify-between gap-3">
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-medium" id={`${id}-yours`}>
              Families you have first
            </span>
            <span className="text-xs text-muted-foreground" id={`${id}-yours-desc`}>
              Off: one list, from A to Z.
            </span>
          </span>
          <Switch
            checked={yoursFirst}
            onCheckedChange={(on) => onYoursFirst(on)}
            aria-labelledby={`${id}-yours`}
            aria-describedby={`${id}-yours-desc`}
            className="mt-0.5"
          />
        </label>
        <Button variant="outline" size="sm" className="self-start" onClick={() => !loading && onRefresh()} disabled={loading} focusableWhenDisabled>
          <Icon name="renew" size={16} className={cn(loading && "animate-spin")} />
          Refresh Catalog
        </Button>
        <p className="text-xs text-muted-foreground">{SOURCE}</p>
      </PopoverContent>
    </Popover>
  );
}
