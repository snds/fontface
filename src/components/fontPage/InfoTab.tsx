import { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "@unicron/ui/sonner";
import type { FontDetail, PreviewInfo } from "@/api";
import { faceAddedAt } from "@/familyFacts";
import { EMBEDDING_NOTE, embeddingWords, languageList, lastTurnedOnText, scriptsOfBlocks, webAddress, widthWords } from "@/fontInfo";
import { copyWords, stateDetails, stateWords, summarize } from "@/fontState";
import { WEIGHT_NAMES, type Face } from "@/library";
import { Button } from "@unicron/ui/button";
import { Icon } from "@unicron/ui/icon";
import { cn } from "@/lib/utils";
import { useStateWording } from "@/components/ActivationSwitch";
import { characterSetLine, type CharactersState } from "@/components/CharacterGrid";
import { IS_MAC } from "@/components/TitleBar";
import { Tip } from "@/components/Tip";
import { colorVar } from "@/tags/api";
import type { Locations } from "@/tags/locations";
import { keepSeparate, resetChoices, useFamilyChoices, useOpenFamilyGroups } from "@/families/store";
import { nameRef, runChange } from "@/families/feedback";
import { reasonText, squash } from "@/familyGroups";
import { copyText } from "@/lib/clipboard";
import { ListCard } from "@/components/ListCard";
import { factsOf, FactsMessage, formatBytes, type FactsState } from "./parts";

export const REVEAL_LABEL = IS_MAC ? "Show in Finder" : "Show in Explorer";

interface Props {
  face: Face;
  /** Null while it's read (the rows from the list show meanwhile). */
  detail: FontDetail | null;
  characters: CharactersState;
  profile: PreviewInfo | undefined;
  locations: Locations;
  onReveal: (fontId: number) => void;
  /** More from the file (`fontFacts`): embedding, languages, websites, last turned on. */
  facts: FactsState;
  retry: () => void;
}

/** "12 October 2026", from a file time in seconds. */
const fileDate = (seconds: number) =>
  seconds > 0 ? new Date(seconds * 1000).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : null;

/** How many languages show before "Show all". */
const FIRST_LANGUAGES = 24;

/** A web address from the font: a link that opens in the browser, over https. Just the text if it
 *  isn't a web address. */
function WebLink({ raw }: { raw: string }) {
  const { text, href } = webAddress(raw);
  if (!href) return <>{text}</>;
  return (
    <a
      href={href}
      className="break-all text-primary-text underline decoration-1 underline-offset-3"
      onClick={(e) => {
        e.preventDefault();
        openUrl(href).catch((err) => toast.error("Couldn't open that address", { description: String(err) }));
      }}
    >
      {text.replace(/^(https?:\/\/)?(www\.)?/i, "").replace(/\/$/, "")}
    </a>
  );
}

/** A name and what the font says for it, with a button to copy it (`copy`: what it's called). */
function Row({ label, value, mono, full, copy, children }: { label: string; value: React.ReactNode; mono?: boolean; full?: boolean; copy?: string; children?: React.ReactNode }) {
  if (!value) return null;
  return (
    <div className="type-ui flex items-start gap-3 px-4 py-2">
      <dt className="w-28 shrink-0 text-text-label">{label}</dt>
      {/* Long text scrolls in its row, unless it's `full`. */}
      <dd className={cn("selectable min-w-0 flex-1 break-words", !full && "max-h-40 overflow-y-auto", mono && "font-mono text-xs leading-5")}>{value}</dd>
      {children}
      {copy && typeof value === "string" && (
        <Tip tip={`Copy ${copy}`}>
          <Button
            variant="ghost"
            size="icon-sm"
            className="-my-1 -mr-2"
            aria-label={`Copy ${copy}`}
            onClick={() => void copyText(value).then((ok) => (ok ? toast.success(`Copied the ${copy}`, { description: value }) : toast.error(`Couldn't copy the ${copy}`)))}
          >
            <Icon name="copy" size={16} />
          </Button>
        </Tip>
      )}
    </div>
  );
}

/** A card of rows (nothing when every row is empty). */
function Facts({ title, action, rows, children }: { title: string; action?: React.ReactNode; rows: React.ComponentProps<typeof Row>[]; children?: React.ReactNode }) {
  const shown = rows.filter((r) => r.value);
  if (!shown.length && !children) return null;
  return (
    <ListCard title={title} action={action}>
      {children}
      {shown.length > 0 && (
        <dl className="divide-y">
          {shown.map((r) => (
            <Row key={r.label} {...r} />
          ))}
        </dl>
      )}
    </ListCard>
  );
}

/** The languages CoreText says the font supports, by name: the first few, then Show all, which
 *  becomes Show fewer (one button that changes its words, so focus stays on it). */
function Languages({ codes }: { codes: string[] }) {
  const [all, setAll] = useState(false);
  const names = languageList(codes);
  if (!names.length) return <>None that macOS can name</>;
  const more = names.length > FIRST_LANGUAGES;
  const shown = all || !more ? names : names.slice(0, FIRST_LANGUAGES);
  return (
    <span>
      <span className="font-medium">{names.length.toLocaleString()}</span>: {shown.join(", ")}
      {more && (
        <>
          {all ? ". " : "… "}
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `Show all ${names.length.toLocaleString()}`}
          </Button>
        </>
      )}
    </span>
  );
}

/**
 * The chosen style's facts, in cards: what its license allows first, then its design, names,
 * coverage and file. Two columns where there's room.
 */
export function InfoTab({ face, detail, characters, profile, locations, onReveal, facts, retry }: Props) {
  const font = face.primary;
  // The label is there only when a row of this face draws a sample of characters.
  const characterSet = characters.status === "ready" ? characterSetLine(characters.data, profile?.label) : profile?.label;
  const weight = detail?.weight ?? font.weight;
  // On or off, in words: why it's locked, on until logout (or until Fontface quits), and so on.
  const wording = useStateWording();
  const state = summarize([face]);
  const words = stateWords(state, wording);
  const status = stateDetails(state, true, wording).join(" ") || `${words.charAt(0).toUpperCase()}${words.slice(1)}.`;
  const read = factsOf(facts);
  const answer = facts.status === "ready" ? facts.answer : null;
  const embedding = read?.embedding ? embeddingWords(read.embedding) : null;
  const scripts = characters.status === "ready" ? scriptsOfBlocks(characters.data.blocks).map((x) => x.name).join(", ") : null;
  const added = faceAddedAt(face);
  const license = detail?.license || detail?.licenseUrl;
  const several = face.copies.length > 1;
  const reveal = (id: number, path?: string) =>
    path ? (
      <Tip tip={REVEAL_LABEL}>
        <Button variant="ghost" size="icon-sm" className="-my-1 -mr-2" aria-label={`${REVEAL_LABEL}: ${path}`} onClick={() => onReveal(id)}>
          <Icon name="folder--open" size={16} />
        </Button>
      </Tip>
    ) : (
      <Button variant="ghost" size="sm" onClick={() => onReveal(id)}>
        <Icon name="folder--open" size={16} />
        {REVEAL_LABEL}
      </Button>
    );
  return (
    <div className="mx-auto flex max-w-[1040px] flex-col gap-5.5 p-6">
      <FamilyGroupNote face={face} />
      {/* Why the file's own details aren't here, when they can't be read (online-only, say). */}
      {facts.status !== "loading" && <FactsMessage state={facts} retry={retry} />}
      <div className="grid items-start gap-x-6 gap-y-5.5 @min-[720px]/fontpage:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5.5">
          {(embedding || license) && (
            <ListCard title="License">
              {embedding && (
                <div className="selectable flex flex-col gap-0.5 px-4 py-3">
                  <p className="type-ui-emphasis">{embedding.title}</p>
                  {[embedding.text, ...embedding.extra].map((x) => (
                    <p key={x} className="type-caption text-text-label">
                      {x}
                    </p>
                  ))}
                </div>
              )}
              {license && (
                <dl className="divide-y">
                  <Row label="License" value={detail?.license} />
                  <Row label="License page" value={detail?.licenseUrl && <WebLink raw={detail.licenseUrl} />} />
                </dl>
              )}
              <p className="type-caption px-4 py-2.5 text-text-label">{EMBEDDING_NOTE}</p>
            </ListCard>
          )}
          <Facts
            title="Design"
            rows={[
              { label: "Designer", value: detail?.designer },
              { label: "Designer website", value: read?.designerUrl && <WebLink raw={read.designerUrl} /> },
              { label: "Foundry", value: detail?.manufacturer },
              { label: read?.designerUrl ? "Foundry website" : "Website", value: read?.vendorUrl && <WebLink raw={read.vendorUrl} /> },
              { label: "Description", value: read?.description },
              { label: "Weight", value: `${weight}${WEIGHT_NAMES[weight] ? ` · ${WEIGHT_NAMES[weight]}` : ""}` },
              { label: "Width", value: widthWords(detail?.width ?? font.width) },
              { label: "Italic", value: font.italic && "Yes" },
              { label: "Monospaced", value: font.monospace && "Yes" },
              { label: "Copyright", value: detail?.copyright },
              { label: "Trademark", value: read?.trademark },
            ]}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-5.5">
          <Facts
            title="Names"
            rows={[
              { label: "Full name", value: font.fullName, copy: "full name" },
              { label: "PostScript", value: font.postscriptName, mono: true, copy: "PostScript name" },
              // The font's own names, when it's listed under another family or style.
              { label: "Its own family", value: face.family !== font.family && font.family },
              { label: "Its own style", value: face.style !== font.subfamily && font.subfamily },
              // Name ID 1, when the font's own family name is its name ID 16: what apps that list four
              // styles per family show ("Avenir Next Medium" for Avenir Next's Medium).
              { label: "In older apps", value: font.legacyFamily },
            ]}
          />
          <Facts
            title="Coverage"
            rows={[
              { label: "Characters", value: detail && `${detail.glyphCount.toLocaleString()} glyphs` },
              { label: "Character set", value: characterSet },
              { label: "Scripts", value: scripts },
              // In full: Show all shows every name on the page, not in a box that only scrolls by mouse.
              { label: "Languages", value: read?.languages && <Languages codes={read.languages} />, full: true },
              { label: "Sample text", value: read?.sampleText },
            ]}
          />
          <Facts
            title="File"
            action={!several && reveal(font.id)}
            rows={[
              { label: "On or off", value: status },
              { label: "Format", value: font.format },
              { label: "Version", value: detail?.version?.replace(/^version\s+/i, "") },
              { label: "Size", value: formatBytes(font.fileSize) },
              { label: "Added", value: added ? fileDate(added) : null },
              { label: "Last turned on", value: answer ? lastTurnedOnText(answer.lastTurnedOn, state.lock !== null) : null },
              // When the file was last changed.
              { label: "File changed", value: fileDate(font.mtime) },
              ...(several ? [] : [{ label: "Location", value: <CopyPlace copy={font} locations={locations} />, full: true }]),
            ]}
          />
          {several && (
            <ListCard title={`${face.copies.length} copies of this font`}>
              {face.copies.map((c) => (
                <div key={c.id} className="type-ui flex items-start gap-3 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <CopyPlace copy={c} locations={locations} state={copyWords(c, wording)} />
                  </div>
                  {reveal(c.id, c.path)}
                </div>
              ))}
            </ListCard>
          )}
        </div>
      </div>
    </div>
  );
}

/** Where a copy of the font is: its place in the library (and whether that copy is on), then its path. */
function CopyPlace({ copy, locations, state }: { copy: Face["primary"]; locations: Locations; state?: string }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="flex items-center gap-1.5">
        <span className="size-2 shrink-0 rounded-full" style={{ background: colorVar(locations.colorOfCopy(copy)) }} aria-hidden />
        <span className="truncate">{locations.describeCopy(copy)}</span>
        {state && <span className={cn("type-caption shrink-0", copy.osActive ? "text-primary-text" : "text-text-label")}>{state}</span>}
      </span>
      <span className="selectable font-mono text-[11px] break-all text-text-label">
        {copy.path}
        {copy.faceIndex > 0 ? ` (face ${copy.faceIndex})` : ""}
      </span>
    </span>
  );
}

/**
 * How this style got its family, when it isn't simply its own name: grouped by name or by an
 * automatic group (with Keep separate), or by your rule or choice (with a way back). Also your
 * rule for the family's own name, when it keeps the family out of automatic groups. Each change
 * has Undo.
 */
function FamilyGroupNote({ face }: { face: Face }) {
  const openFamilyGroups = useOpenFamilyGroups();
  const { rules } = useFamilyChoices();
  // The name it was placed by: its own, or the copy's your rule or grouping went by.
  const raw = face.name;
  const familyKey = squash(face.family);
  // Your rule for the family's own name, other than the one that placed this style.
  const familyKept = face.ruleKey !== familyKey && rules.get(familyKey)?.decision === "separate";
  if (face.groupedBy === "own" && !familyKept) return null;
  let text: string | null = null;
  // Each change has Undo.
  let action: { label: string; run: () => void } | null = null;
  if (face.groupedBy === "name" && face.auto) {
    // A whole family joined this one: Keep separate is for that family.
    const { from } = face.auto;
    const why = reasonText(face.auto);
    text = `Grouped into ${face.family} automatically, from “${from}” (${why.charAt(0).toLowerCase()}${why.slice(1)}).`;
    action = {
      label: `Keep “${from}” separate`,
      run: () => void runChange(() => keepSeparate(`Kept “${from}” separate from ${face.family}`, [nameRef(from)]), "Couldn't keep it separate"),
    };
  } else if (face.groupedBy === "name") {
    text = `Grouped by name into ${face.family}, from “${raw}”.`;
    action = {
      label: `Keep “${raw}” separate`,
      run: () => void runChange(() => keepSeparate(`Kept “${raw}” separate`, [nameRef(raw)]), "Couldn't keep it separate"),
    };
  } else if (face.groupedBy === "rule") {
    const ruleKey = face.ruleKey ?? squash(raw);
    text = face.kept ? `You chose to keep “${face.family}” separate.` : `Merged into ${face.family} by you, from “${raw}”.`;
    action = {
      label: face.kept ? "Allow grouping by name" : "Undo this merge",
      run: () =>
        void runChange(
          () => resetChoices(face.kept ? `Allowed grouping “${face.family}” by name` : `Took “${raw}” out of ${face.family}`, [], [ruleKey]),
          "Couldn't change it",
        ),
    };
  } else if (face.groupedBy === "choice") {
    text = face.kept ? "You chose to keep this style under its own family name." : `Moved into ${face.family} by you, from “${raw}”.`;
    action = {
      // Forgets the move: grouping by name (or the font's own name) decides again.
      label: face.kept ? "Allow grouping by name" : "Undo my move",
      run: () =>
        void runChange(() => resetChoices(face.kept ? `Allowed grouping ${face.style} by name` : `Took ${face.style} out of ${face.family}`, [face.key], []), "Couldn't change it"),
    };
  }
  return (
    <section aria-label="Family group" className="type-ui flex flex-col gap-2 rounded-xl bg-surface-sunken px-3.5 py-2.5 text-text-secondary">
      {text && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Icon name="flow" size={16} className="text-muted-foreground" />
          <span className="min-w-0 flex-1">{text}</span>
          {action && (
            <Button variant="link" size="sm" className="h-auto p-0" onClick={action.run}>
              {action.label}
            </Button>
          )}
          {/* Opens with this family picked. */}
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => openFamilyGroups([face])}>
            Family groups…
          </Button>
        </div>
      )}
      {familyKept && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Icon name="flow" size={16} className="text-muted-foreground" />
          <span className="min-w-0 flex-1">You chose to keep {face.family} separate: it isn't grouped into another family automatically.</span>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={() => void runChange(() => resetChoices(`Allowed grouping ${face.family} automatically`, [], [familyKey]), "Couldn't change it")}
          >
            Allow grouping
          </Button>
          {!text && (
            <Button variant="link" size="sm" className="h-auto p-0" onClick={() => openFamilyGroups([face])}>
              Family groups…
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
