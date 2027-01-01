import { useEffect, useId, useRef } from "react";
import { addToCompare, COMPARE_MAX, COMPARE_TEXT, COMPARE_WORD, COMPARE_WORD_SIZE, focusAfterMove, moveInCompare, removeFromCompare, replaceInCompare, shownFamilies, type CompareList } from "@/compare";
import { faceName, useFontFace, type FaceState } from "@/fontLoader";
import { isSampleKind, usePreviewProfile } from "@/previewProfiles";
import { previewCase, styleCss } from "@/previewStyle";
import { sampleFor } from "@/sampleText";
import type { Face, Family } from "@/library";
import type { CompareMode, ComparePageEntry, PagePatch } from "@/nav";
import { Button } from "@unicron/ui/button";
import { Icon } from "@unicron/ui/icon";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@unicron/ui/select";
import { cn } from "@/lib/utils";
import { ChoiceGroup } from "./ChoiceGroup";
import { MissingHint } from "./FacePreview";
import { useFontPicker } from "./FontPicker";
import { BackButton, styleLabel, useNarrowerThan } from "./fontPage/PageHeader";
import { FaceStateMessage } from "./fontPage/parts";
import { PREVIEW_BAR_SPACE } from "./PreviewBar";
import { usePreviewStyle } from "./PreviewStyle";
import { PreviewText } from "./PreviewText";
import { BarStart, dragRegion, useTitleBar } from "./TitleBar";
import { Tip } from "./Tip";

/** A face found by its key, with its whole family (App's `familyOfFace`). */
export interface FaceRef {
  family: Family;
  face: Face;
}

interface Props {
  page: ComparePageEntry;
  faceOf: (key: string) => FaceRef | undefined;
  /** What Back returns to, in words. */
  placeName: string;
  /** The preview bar's text, for every font ("" shows the page's own words). */
  previewText: string;
  /** The text size in this mode, and the preview bar that changes it. */
  size: number;
  bar: React.ReactNode;
  onBack: () => void;
  onChange: (patch: PagePatch) => void;
  /** Opens a font's page over this one; focus comes back to `returnTo` (an element id). */
  onOpen: (faceKey: string, returnTo: string) => void;
  announce: (text: string) => void;
}

/**
 * Compare (from the selection bar, a font's menus or the Font menu): the same text in 2 to 8
 * fonts. Lines stacks one line per font; Columns sets a word and a paragraph in each, side by
 * side. The preview bar drives every font (its text, size, case, features, and colors), with a
 * size of its own for each mode. Each font has its own style picker, so a family is compared in
 * any of its styles. Fonts can be added (the library search), moved and removed;
 * with more than 8 asked for, the rest are left out and a note says so.
 */
export function ComparePage({ page, faceOf, placeName, previewText, size, bar, onBack, onChange, onOpen, announce }: Props) {
  const titleBar = useTitleBar();
  const headerRef = useRef<HTMLElement>(null);
  // Below 640px Add Font… is an icon only.
  const narrow = useNarrowerThan(headerRef, 640);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const base = useId();
  const pick = useFontPicker();
  useEffect(() => headingRef.current?.focus({ preventScroll: true }), []);

  const mode = page.mode;
  const list: CompareList = { faces: page.faces, left: page.left };
  const update = (next: CompareList) => onChange({ faces: next.faces, left: next.left });
  const count = page.faces.length;
  const laneName = (ref: FaceRef | undefined) => (ref ? `${ref.family.name} ${styleLabel(ref.face)}` : "A font that's no longer in your library");
  const openId = (i: number) => `${base}-open-${i}`;
  const moveId = (i: number, by: -1 | 1) => `${base}-move-${i}-${by < 0 ? "up" : "down"}`;
  const full = count >= COMPARE_MAX;

  const addFonts = () =>
    pick({
      title: "Add fonts to compare",
      description: `Compare shows up to ${COMPARE_MAX} fonts at once.`,
      multiple: true,
      confirm: "Add",
      // A family adds its usual style: one already shown in that style isn't offered again.
      exclude: shownFamilies(page.faces, faceOf),
      onPick: (families) => {
        const next = addToCompare(list, families.map((f) => f.representative.key));
        update(next);
        const added = next.faces.length - list.faces.length;
        announce(next.left ? `Added ${added}; ${next.left} more didn't fit` : `Added ${added} to Compare`);
      },
    });

  const remove = (key: string, i: number) => {
    const ref = faceOf(key);
    update(removeFromCompare(list, key));
    announce(`Removed ${laneName(ref)}`);
    // Focus goes to the font that took its place, else the one before, else Add Fonts.
    requestAnimationFrame(() => (document.getElementById(openId(i)) ?? document.getElementById(openId(i - 1)) ?? addRef.current)?.focus());
  };

  // Lanes are keyed by place, not by font: choosing another style keeps the lane (and its focused
  // style picker) where it is, and moving one keeps every lane's controls in place, with focus
  // following the moved font (below).
  const lanes = page.faces.map((key, i) => {
    const ref = faceOf(key);
    return (
      <Lane
        key={i}
        mode={mode}
        name={laneName(ref)}
        face={ref}
        openId={openId(i)}
        moveId={(by) => moveId(i, by)}
        typed={previewText}
        words={COMPARE_TEXT[mode]}
        size={size}
        first={i === 0}
        last={i === count - 1}
        taken={page.faces}
        onOpen={() => onOpen(key, openId(i))}
        onStyle={(to) => update(replaceInCompare(list, key, to))}
        onMove={(by) => {
          update(moveInCompare(list, key, by));
          announce(`Moved ${laneName(ref)} ${by < 0 ? (mode === "lines" ? "up" : "left") : mode === "lines" ? "down" : "right"}`);
          // Focus goes with the font to its new place (the other Move button once it's at the end).
          const next = focusAfterMove(i, by, count);
          if (next) requestAnimationFrame(() => document.getElementById(moveId(next.lane, next.by))?.focus());
        }}
        onRemove={() => remove(key, i)}
      />
    );
  });

  return (
    <>
      <header
        ref={headerRef}
        className="@container/pagehead flex h-12 shrink-0 items-center gap-2 overflow-hidden border-b px-3 select-none"
        {...dragRegion(titleBar)}
      >
        {/* Equal sides, so Lines and Columns sit in the middle of the page. */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <BarStart />
          <BackButton placeName={placeName} onBack={onBack} />
          <PageTitle
            headingRef={headingRef}
            title="Compare"
            facts={`${count} ${count === 1 ? "font" : "fonts"}, up to ${COMPARE_MAX}`}
          />
        </div>
        <ChoiceGroup<CompareMode>
          label="Show as"
          value={mode}
          onChange={(m) => onChange({ mode: m })}
          options={[
            { value: "lines", label: "Lines" },
            { value: "columns", label: "Columns" },
          ]}
        />
        <div className="flex min-w-0 flex-1 justify-end">
          {/* A tooltip only while its words are hidden. Stays focusable while Compare is full, so
              focus doesn't fall out of the page. */}
          <Tip tip="Add Font" hide={!narrow}>
            <Button ref={addRef} variant="secondary" size="sm" disabled={full} focusableWhenDisabled onClick={addFonts}>
              <Icon name="add" size={16} />
              <span className="@max-[640px]/pagehead:sr-only">Add Font…</span>
            </Button>
          </Tip>
        </div>
      </header>
      <div className="relative flex min-h-0 flex-1 flex-col">
        {page.left > 0 && (
          <p className="type-ui mx-6 mt-4 flex items-start gap-2 rounded-lg border bg-surface-raised px-3 py-2" role="note">
            <Icon name="information" size={16} className="mt-0.5 text-text-label" />
            <span>
              Compare shows up to {COMPARE_MAX} fonts at once, so {page.left.toLocaleString()} of the fonts you chose {page.left === 1 ? "isn't" : "aren't"} shown. Remove one to make room.
            </span>
          </p>
        )}
        {count < 2 && (
          <div className="type-ui mx-6 mt-4 flex flex-wrap items-center gap-3 text-text-secondary">
            <span>{count === 0 ? "No fonts to compare yet." : "Add another font to compare it with."}</span>
            <Button variant="secondary" size="sm" onClick={addFonts}>
              <Icon name="add" size={16} />
              Add Font…
            </Button>
          </div>
        )}
        {mode === "lines" ? (
          <div className="min-h-0 flex-1 overflow-y-auto fade-y">
            <div className="flex flex-col px-2 pt-1.5" style={{ paddingBottom: PREVIEW_BAR_SPACE }}>
              {lanes}
            </div>
          </div>
        ) : (
          // With more fonts than fit, the columns scroll sideways.
          <div className="min-h-0 flex-1 overflow-auto">
            <div className="flex min-h-full divide-x">{lanes}</div>
          </div>
        )}
        {count > 0 && bar}
      </div>
    </>
  );
}

/** A page's name in its top row, with a line of facts under it. Focused when the page opens, so
 *  screen readers start here. */
export function PageTitle({ headingRef, title, facts }: { headingRef: React.Ref<HTMLHeadingElement>; title: string; facts: string }) {
  return (
    <div className="flex h-12 min-w-0 flex-col justify-center">
      <h1 ref={headingRef} tabIndex={-1} className="fade-truncate text-base leading-5 font-semibold outline-none">
        {title}
      </h1>
      <p className="type-caption fade-truncate text-text-label tabular-nums">{facts}</p>
    </div>
  );
}

/** One font in Compare: its name (opens its page), its style picker, Move and Remove, and the text. */
function Lane({
  mode,
  name,
  face,
  openId,
  moveId,
  typed,
  words,
  size,
  first,
  last,
  taken,
  onOpen,
  onStyle,
  onMove,
  onRemove,
}: {
  mode: CompareMode;
  name: string;
  face: FaceRef | undefined;
  openId: string;
  /** The Move buttons' ids (focus follows a moved font). */
  moveId: (by: -1 | 1) => string;
  /** Text you typed, shown as typed; else `words`, or text the font can draw. */
  typed: string;
  words: string;
  size: number;
  first: boolean;
  last: boolean;
  /** Face keys shown in any lane: not offered again in this lane's style picker. */
  taken: readonly string[];
  onOpen: () => void;
  onStyle: (faceKey: string) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const lines = mode === "lines";
  const { profile } = usePreviewProfile(face?.face.primary);
  // Move and Remove are icons: each tooltip is its name. Their names for screen readers also say
  // which font (every lane has them).
  const up = lines ? "up" : "left";
  const down = lines ? "down" : "right";
  const heading = face ? (
    <>
      <Button
        id={openId}
        variant="link"
        size="sm"
        className="h-auto max-w-full min-w-0 px-0 text-text-body"
        onClick={onOpen}
        aria-label={`Open ${face.family.name}`}
      >
        <span className="type-ui-emphasis fade-truncate">{face.family.name}</span>
      </Button>
      {/* Typed text this font can't draw: those characters show in another font. */}
      {typed && <MissingHint text={typed} profile={profile} />}
    </>
  ) : (
    <span id={openId} tabIndex={-1} className="type-ui text-text-label italic outline-none">
      This font isn't in your library anymore.
    </span>
  );
  // They show on hover, and while focus is in the lane (so the keyboard reaches them in sight).
  const controls = (
    <div className="flex shrink-0 opacity-0 transition-opacity group-focus-within/lane:opacity-100 group-hover/lane:opacity-100">
      <Tip tip={`Move ${up}`}>
        <Button id={moveId(-1)} variant="ghost" size="icon-sm" disabled={first} focusableWhenDisabled aria-label={`Move ${name} ${up}`} onClick={() => onMove(-1)}>
          <Icon name={lines ? "arrow--up" : "arrow--left"} size={16} />
        </Button>
      </Tip>
      <Tip tip={`Move ${down}`}>
        <Button id={moveId(1)} variant="ghost" size="icon-sm" disabled={last} focusableWhenDisabled aria-label={`Move ${name} ${down}`} onClick={() => onMove(1)}>
          <Icon name={lines ? "arrow--down" : "arrow--right"} size={16} />
        </Button>
      </Tip>
      <Tip tip="Remove from Compare">
        <Button variant="ghost" size="icon-sm" aria-label={`Remove ${name} from Compare`} onClick={onRemove}>
          <Icon name="close" size={16} />
        </Button>
      </Tip>
    </div>
  );
  const style = face && <StylePicker face={face} taken={taken} onChange={onStyle} />;
  if (lines) {
    return (
      <section aria-label={name} className="group/lane @container/lane flex min-h-32 min-w-0 items-center gap-6 rounded-lg border-b px-4 py-3 focus-within:bg-surface-hover hover:bg-surface-hover">
        <div className="flex w-48 shrink-0 @max-[760px]/lane:w-36 flex-col items-start gap-1.5">
          <div className="flex max-w-full items-center gap-2">{heading}</div>
          {style}
        </div>
        <div className="min-w-0 flex-1">{face && <FaceLine face={face.face} typed={typed} words={words} size={size} />}</div>
        {controls}
      </section>
    );
  }
  return (
    <section
      aria-label={name}
      className="group/lane flex min-w-64 flex-1 basis-0 flex-col gap-5 px-6 pt-4"
      // Room for the preview bar, and a little more, so a paragraph's end is never against it.
      style={{ paddingBottom: PREVIEW_BAR_SPACE + 24 }}
    >
      <div className="flex flex-col items-start gap-1.5">
        <div className="flex min-h-8 w-full items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">{heading}</div>
          {controls}
        </div>
        {style}
      </div>
      {face && (
        <>
          {/* A few letters, large: for the eye only. */}
          <div aria-hidden className="overflow-hidden">
            <FaceLine face={face.face} typed="" words={COMPARE_WORD} size={COMPARE_WORD_SIZE} quiet />
          </div>
          <FaceSample face={face.face} typed={typed} words={words} size={size} lineHeight={1.55} />
        </>
      )}
    </section>
  );
}

/** One line of text in a font, as the library's rows draw it: never shrunk, and it fades at the
 *  edge when it's longer than its room. `quiet`: a font that can't be drawn says nothing (the
 *  text under it does). */
function FaceLine({ face, typed, words, size, quiet }: { face: Face; typed: string; words: string; size: number; quiet?: boolean }) {
  const state: FaceState = useFontFace(face.primary, true);
  const { profile } = usePreviewProfile(face.primary);
  if (state !== "loading" && state !== "ready") return quiet ? null : <FaceStateMessage state={state} />;
  const name = faceName(face.primary);
  const text = sampleFor(typed, words, profile, face.primary.family);
  const own = !typed && text === profile?.familyText;
  return (
    <PreviewText
      fontFamily={`"${name}"`}
      face={name}
      text={text}
      size={size}
      ready={state === "ready"}
      profile={profile}
      ownText={own}
      typed={!!typed}
      sample={own && isSampleKind(profile)}
      mode="waterfall"
    />
  );
}

/** A style picker for one font: the other styles of its family. It shows the style, not its
 *  own name, so its tooltip is its name (`label`). */
export function StylePicker({
  face,
  taken = [],
  label = "Style",
  named,
  onChange,
}: {
  face: FaceRef;
  taken?: readonly string[];
  label?: string;
  /** Its label shows beside it (Pair's side panel): no tooltip, and it fills its row. */
  named?: boolean;
  onChange: (faceKey: string) => void;
}) {
  if (face.family.faces.length < 2) return <span className="type-caption fade-truncate text-text-label">{styleLabel(face.face)}</span>;
  return (
    <Select
      value={face.face.key}
      onValueChange={(key) => typeof key === "string" && onChange(key)}
      items={face.family.faces.map((f) => ({ value: f.key, label: styleLabel(f) }))}
    >
      <Tip tip={label} hide={named}>
        <SelectTrigger size="sm" aria-label={`${label} of ${face.family.name}`} className={named ? "min-w-0 flex-1" : "max-w-full min-w-24"}>
          <SelectValue />
        </SelectTrigger>
      </Tip>
      <SelectContent className="max-h-80">
        {face.family.faces.map((f) => {
          // Shown in another column already: greyed out, and it says so.
          const shown = f.key !== face.face.key && taken.includes(f.key);
          return (
            <SelectItem key={f.key} value={f.key} disabled={shown}>
              <span className="truncate">{styleLabel(f)}</span>
              {shown && <span className="ml-auto shrink-0 pl-3 text-xs text-muted-foreground">In Compare</span>}
              <span className={cn("pl-3 font-mono text-xs text-muted-foreground", !shown && "ml-auto")}>{f.traits.weight}</span>
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

/**
 * Text set in one style, wrapping: what you typed, else `words` if the font can draw them, else
 * text it can (sampleText.ts), so a caps-only, symbol or non-Latin font never shows another
 * font's letters under its own name. A sample of the font's characters (not words) is hidden from
 * screen readers. Hidden while its font loads; a font that can't be drawn says why. It follows the
 * preview bar where the page has one (Compare, not Pair).
 */
export function FaceSample({
  face,
  typed = "",
  words,
  size,
  lineHeight,
  className,
  style,
}: {
  face: Face;
  typed?: string;
  words: string;
  size: number;
  lineHeight: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  const state: FaceState = useFontFace(face.primary, true);
  const { profile } = usePreviewProfile(face.primary);
  const look = usePreviewStyle();
  if (state !== "loading" && state !== "ready") return <FaceStateMessage state={state} />;
  const name = faceName(face.primary);
  const text = sampleFor(typed, words, profile, face.primary.family);
  const sample = !typed && text === profile?.familyText && isSampleKind(profile);
  return (
    <div
      dir="ltr"
      data-face={name}
      data-paper={look.colors.paperTone}
      aria-hidden={sample || undefined}
      className={cn("break-words transition-opacity", state === "loading" && "preview-loading", className)}
      style={{ ...style, ...styleCss(look.options, look.colors, size), fontFamily: `"${name}"`, fontFeatureSettings: look.featureCss, fontSize: size, lineHeight }}
    >
      {previewCase(text, look.options.case, { typed: !!typed, sample, missing: profile?.asciiMissing })}
    </div>
  );
}
