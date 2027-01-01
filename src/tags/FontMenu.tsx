import { focusBack } from "@/focusReturn";
import type { Face } from "@/library";
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@unicron/ui/dropdown-menu";
import { Icon } from "@unicron/ui/icon";
import { colorVar } from "./api";
import { openTagDialog } from "./dialogs";
import { tagCoverage, type TagIndex } from "./model";
import { applyTags } from "./TagPicker";

const subContent = "max-h-[min(26rem,var(--available-height))] min-w-52";

/** "Sci-Fi/Star Trek" as "Sci-Fi › Star Trek", for lists that don't show the tree. */
const pathLabel = (name: string) => name.split("/").join(" › ");

/** What a menu is about: one style by name, else a count. */
export function describeFaces(faces: Face[]): string {
  if (faces.length === 1) return `${faces[0].family} ${faces[0].style}`;
  const families = new Set(faces.map((f) => f.family));
  return families.size === 1 ? `${[...families][0]}, ${faces.length} styles` : `${faces.length.toLocaleString()} styles`;
}

/** What a font's right-click menu is about: one style by name, else a count. */
export function FontMenuLabel({ faces }: { faces: Face[] }) {
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel className="max-w-72 truncate">{describeFaces(faces)}</DropdownMenuLabel>
    </DropdownMenuGroup>
  );
}

/**
 * Add to tag (the tag tree, Find a tag…, New tag…) and Remove from tag (the tags they have), for
 * a font's right-click menu (list rows, a selection, the font page). Menus also jump to an item
 * when you type the first letters of its name. Only your own tags are listed: built-in tags are
 * read-only (src/tagActions.ts), so fonts aren't added to them or taken off them by hand.
 */
export function TagSubmenus({ faces, index }: { faces: Face[]; index: TagIndex }) {
  const coverage = tagCoverage(faces, index);
  const count = (id: number) => coverage.get(id) ?? 0;
  const own = index.byGroup.filter((g) => g.group === "mine");
  const has = index.ordered.filter((node) => !node.tag.builtin && count(node.tag.id) > 0);
  return (
    <>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Icon name="tag--add" size={16} />
          Add to tag
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className={subContent}>
          <DropdownMenuItem onClick={() => openTagDialog({ kind: "pick", faces, returnFocus: focusBack() })}>
            <Icon name="search" size={16} />
            Find a tag…
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => openTagDialog({ kind: "create", faces })}>
            <Icon name="add" size={16} />
            New tag…
          </DropdownMenuItem>
          {own.length > 0 && <DropdownMenuSeparator />}
          {own.flatMap((g) =>
            g.nodes.map((node) => {
              const all = count(node.tag.id) === faces.length;
              return (
                <DropdownMenuItem
                  key={node.tag.id}
                  disabled={all}
                  style={{ paddingLeft: 10 + node.depth * 14 }}
                  onClick={() => applyTags([node.tag.id], faces, true)}
                >
                  <Icon name="tag--filled" size={16} style={{ color: colorVar(node.tag.color) }} />
                  <span className="flex-1 truncate">{node.label}</span>
                  {all && <Icon name="checkmark" size={16} aria-label="already added" />}
                </DropdownMenuItem>
              );
            }),
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger disabled={!has.length}>
          <Icon name="tag--off" size={16} />
          Remove from tag
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className={subContent}>
          {has.map((node) => {
            const n = count(node.tag.id);
            return (
              <DropdownMenuItem key={node.tag.id} onClick={() => applyTags([node.tag.id], faces, false)}>
                <Icon name="tag--filled" size={16} style={{ color: colorVar(node.tag.color) }} />
                <span className="flex-1 truncate">{pathLabel(node.tag.name)}</span>
                {n < faces.length && (
                  <span className="font-mono text-[11px] text-muted-foreground tabular-nums" aria-label={`on ${n} of ${faces.length}`}>
                    {n}/{faces.length}
                  </span>
                )}
              </DropdownMenuItem>
            );
          })}
          {has.length > 1 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() =>
                  applyTags(
                    has.map((node) => node.tag.id),
                    faces,
                    false,
                  )
                }
              >
                <Icon name="clear-all" size={16} />
                Remove all tags
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  );
}
