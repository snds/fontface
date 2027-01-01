import { useId, useState } from "react";
import type { ActivationMode } from "@/api";
import { useDetailsTarget } from "@/detailsPanel";
import type { FontActionId, FontTarget, TargetItem } from "@/fontActions";
import { summarize } from "@/fontState";
import { activationIds, isOnNow, type Face } from "@/library";
import { usePreviewProfile } from "@/previewProfiles";
import { TagChips } from "@/tags/TagChips";
import type { Locations } from "@/tags/locations";
import { useTagIndex } from "@/tags/model";
import { TagPicker } from "@/tags/TagPicker";
import { Button } from "@unicron/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@unicron/ui/dropdown-menu";
import { EmptyState } from "@unicron/ui/empty";
import { Icon } from "@unicron/ui/icon";
import { Popover, PopoverContent, PopoverTrigger } from "@unicron/ui/popover";
import { StateControl } from "./ActivationSwitch";
import { FacePreview } from "./FacePreview";
import { FontActionItems, useFontActions } from "./FontActions";
import { Tip } from "./Tip";

/** Styles listed before "Show all". */
const FEW_STYLES = 6;
const SAMPLE_SIZE = 40;
/** What More offers: what the panel doesn't show already. */
const MORE: readonly FontActionId[] = ["info", "pair", "familyGroup", "copyPostScript", "remove"];
/** Focus comes back to these from the pages they open. */
const OPEN_ID = "details-open";
const COMPARE_ID = "details-compare";
const MORE_ID = "details-more";

interface Props {
  previewText: string;
  busy: Set<string>;
  locations: Locations;
  /** "Show in Finder", or the other system's words. */
  revealLabel: string;
  onActivate: (ids: number[], active: boolean, scope?: ActivationMode | null) => void;
}

const isBusy = (face: Face, busy: Set<string>) => face.copies.some((c) => busy.has(c.path));
const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
/** "4 on", counting as the toolbar does; fonts the system keeps on have no switch to count. */
const onText = (faces: readonly Face[]) => (faces.every((f) => f.installed) ? "always on" : `${faces.filter(isOnNow).length.toLocaleString()} on`);

/**
 * The panel beside the library's list, about what's selected there: the family, its styles with
 * their switches, its tags, and where it lives. ⌘. shows or hides it (detailsPanel.ts). Where
 * the list has under 720px it goes, with its button, so the list keeps its room.
 *
 * A section, not an aside: `aside` is the sidebar's, with its own colors in a see-through window.
 */
export function FamilyDetails(props: Props) {
  const target = useDetailsTarget();
  return (
    <section
      aria-label="Details"
      data-details=""
      className="flex w-85 shrink-0 flex-col border-l @max-[720px]/library:hidden"
    >
      {!target?.items.length ? (
        <EmptyState size="sm" icon="information" title="No font selected" body="Select a font to see its styles, tags, and where it lives." />
      ) : target.items.length > 1 ? (
        <Several {...props} target={target} />
      ) : (
        // A new family starts with its first styles and at the top.
        <One key={target.items[0].family.id} {...props} target={target} item={target.items[0]} />
      )}
    </section>
  );
}

function Several({ target, busy, onActivate }: Props & { target: FontTarget }) {
  const { faces } = target;
  const switchable = faces.filter((f) => !f.installed);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto fade-y">
      <div className="flex flex-col gap-5 p-5">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="text-xl leading-7 font-semibold">{plural(target.items.length, "font", "fonts")} selected</h2>
            <p className="type-caption text-text-label tabular-nums">
              {plural(faces.length, "style", "styles")} · {onText(faces)}
            </p>
          </div>
          <StateControl
            state={summarize(faces)}
            single={false}
            compact
            label="Activate the selected fonts"
            busy={faces.some((f) => isBusy(f, busy))}
            onSwitch={(on, scope) => onActivate(activationIds(switchable, on), on, scope)}
          />
        </header>
        <TagsSection faces={faces} name="the selected fonts" />
      </div>
    </div>
  );
}

function One({ target, item, previewText, busy, locations, revealLabel, onActivate }: Props & { target: FontTarget; item: TargetItem }) {
  const actions = useFontActions();
  const [all, setAll] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const stylesId = useId();
  const { family, face } = item;
  const preview = usePreviewProfile(face.primary);
  const facts = [plural(family.faces.length, "style", "styles"), onText(family.faces), family.faces.some((f) => f.primary.variable) && "variable"]
    .filter(Boolean)
    .join(" · ");
  const shown = all ? family.faces : family.faces.slice(0, FEW_STYLES);
  const states = actions?.states(target);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto fade-y">
      <div className="flex flex-col gap-5 p-5">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {/* The whole name, on as many lines as it takes. */}
            <h2 className="selectable text-xl leading-7 font-semibold break-words">{family.name}</h2>
            <p className="type-caption text-text-label tabular-nums">{facts}</p>
          </div>
          <StateControl
            state={summarize(family.faces)}
            single={family.faces.length === 1}
            compact
            label={`Activate ${family.name}`}
            busy={family.switchable.some((f) => isBusy(f, busy))}
            onSwitch={(on, scope) => onActivate(activationIds(family.switchable, on), on, scope)}
          />
        </header>

        <FacePreview font={face.primary} preview={preview} typed={previewText} own="family" size={SAMPLE_SIZE} family={family.name} />

        <div className="flex items-center gap-2">
          <Button id={OPEN_ID} size="sm" onClick={() => actions?.run("open", target, { returnTo: OPEN_ID })}>
            Open Font Page
          </Button>
          <Button id={COMPARE_ID} variant="secondary" size="sm" disabled={!states?.compare.enabled} onClick={() => actions?.run("compare", target, { returnTo: COMPARE_ID })}>
            Compare…
          </Button>
          <DropdownMenu onOpenChange={setMoreOpen}>
            <Tip tip="More" hide={moreOpen}>
              <DropdownMenuTrigger id={MORE_ID} render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${family.name}`} />}>
                <Icon name="overflow-menu--horizontal" size={18} />
              </DropdownMenuTrigger>
            </Tip>
            <DropdownMenuContent align="end" width="auto">
              <FontActionItems kind="dropdown" target={target} only={MORE} returnTo={MORE_ID} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <section aria-labelledby={stylesId}>
          <h3 id={stylesId} className="type-label mb-1 text-text-label">
            Styles
          </h3>
          <ul className="flex flex-col">
            {shown.map((f) => (
              <li key={f.key} className="flex min-h-9 items-center gap-3">
                <span className="type-ui min-w-0 flex-1 fade-truncate">{f.style}</span>
                <span className="type-caption shrink-0 text-text-label tabular-nums">{f.primary.variable ? "Variable" : f.primary.weight}</span>
                <StateControl
                  state={summarize([f])}
                  single
                  compact
                  label={`Activate ${f.family} ${f.style}`}
                  busy={isBusy(f, busy)}
                  onSwitch={(on, scope) => onActivate(activationIds([f], on), on, scope)}
                />
              </li>
            ))}
          </ul>
          {family.faces.length > FEW_STYLES && (
            // Its words line up with the styles' names.
            <div className="-ml-2.5">
              <Button variant="ghost" size="sm" aria-expanded={all} onClick={() => setAll(!all)}>
                {all ? "Show Fewer" : `Show All ${family.faces.length.toLocaleString()}`}
              </Button>
            </div>
          )}
        </section>

        <TagsSection faces={family.faces} name={family.name} />

        <PlaceSection target={target} face={face} locations={locations} revealLabel={revealLabel} />
      </div>
    </div>
  );
}

/** Where the chosen style's file is, and a button that shows it there. */
function PlaceSection({ target, face, locations, revealLabel }: { target: FontTarget; face: Face; locations: Locations; revealLabel: string }) {
  const actions = useFontActions();
  const id = useId();
  const copy = face.primary;
  return (
    <section aria-labelledby={id} className="flex flex-col items-start gap-2">
      <h3 id={id} className="type-label text-text-label">
        Where it lives
      </h3>
      <div className="flex w-full flex-col gap-0.5">
        <span className="type-ui">{locations.describeCopy(copy)}</span>
        <span className="selectable type-caption break-all text-text-label">{copy.path}</span>
        {face.copies.length > 1 && <span className="type-caption text-text-label">{plural(face.copies.length, "copy", "copies")} in all. Show Info lists them.</span>}
      </div>
      <Button variant="secondary" size="sm" onClick={() => actions?.run("reveal", target)}>
        {revealLabel}
      </Button>
    </section>
  );
}

/** The font page's panel: what the page around it doesn't show already, its tags and where the
 *  chosen style lives. */
export function PageDetails({ target, locations, revealLabel }: { target: FontTarget; locations: Locations; revealLabel: string }) {
  const { family, face } = target.items[0];
  return (
    <div className="min-h-0 flex-1 overflow-y-auto fade-y">
      <div className="flex flex-col gap-5 p-5">
        <TagsSection faces={family.faces} name={family.name} />
        <PlaceSection target={target} face={face} locations={locations} revealLabel={revealLabel} />
      </div>
    </div>
  );
}

function TagsSection({ faces, name }: { faces: Face[]; name: string }) {
  const index = useTagIndex();
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <section aria-labelledby={id}>
      <div className="mb-1 flex items-center">
        <h3 id={id} className="type-label flex-1 text-text-label">
          Tags
        </h3>
        <Popover open={open} onOpenChange={setOpen}>
          <Tip tip="Edit tags" hide={open}>
            <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Edit tags for ${name}`} />}>
              <Icon name="add" size={18} />
            </PopoverTrigger>
          </Tip>
          <PopoverContent align="end">
            <TagPicker faces={faces} />
          </PopoverContent>
        </Popover>
      </div>
      {faces.some((f) => index.tagsOf(f).length > 0) ? (
        <TagChips faces={faces} index={index} max={Infinity} wrap />
      ) : (
        <p className="type-caption text-text-label">No tags yet.</p>
      )}
    </section>
  );
}
