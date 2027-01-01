import { useEffect, useRef, useState } from "react";
import { PAIR_TEXT, swapPair, type PairFonts } from "@/compare";
import type { PagePatch, PairPageEntry } from "@/nav";
import { Button } from "@unicron/ui/button";
import { Icon } from "@unicron/ui/icon";
import { Slider } from "@/components/ui/slider";
import { usePreviewProfile } from "@/previewProfiles";
import { useFontPicker } from "./FontPicker";
import { FaceSample, PageTitle, StylePicker, type FaceRef } from "./ComparePage";
import { FacePreview, MissingHint } from "./FacePreview";
import { BackButton, useNarrowerThan } from "./fontPage/PageHeader";
import { BarStart, dragRegion, useTitleBar } from "./TitleBar";
import { Tip } from "./Tip";

interface Props {
  page: PairPageEntry;
  faceOf: (key: string) => FaceRef | undefined;
  /** What Back returns to, in words. */
  placeName: string;
  /** The preview bar's text: the heading, when there is some. */
  previewText: string;
  onBack: () => void;
  onChange: (patch: PagePatch) => void;
  announce: (text: string) => void;
}

const ROLES = { heading: "Heading", body: "Body" } as const;
type Role = keyof typeof ROLES;

/**
 * Pair (from a font's menus or the Font menu): a heading font and a body font, set together as a
 * simple page: a heading, a line under it in the heading font, and a paragraph in the body font.
 * A panel beside it has each font, its style and its size (the body's line height too); either can
 * be changed for another from the library, and Swap trades them. In a narrow window the panel
 * goes above the page.
 */
export function PairPage({ page, faceOf, placeName, previewText, onBack, onChange, announce }: Props) {
  const titleBar = useTitleBar();
  const headerRef = useRef<HTMLElement>(null);
  // Below 480px Swap is an icon only.
  const narrow = useNarrowerThan(headerRef, 480);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pick = useFontPicker();
  const [headingSize, setHeadingSize] = useState(60);
  const [bodySize, setBodySize] = useState(18);
  const [leading, setLeading] = useState(1.55);
  useEffect(() => headingRef.current?.focus({ preventScroll: true }), []);

  const fonts: PairFonts = { heading: page.heading, body: page.body };
  const heading = faceOf(page.heading);
  const body = faceOf(page.body);
  const name = (ref: FaceRef | undefined) => ref?.family.name ?? "a font that's no longer in your library";

  const choose = (role: Role) =>
    pick({
      title: role === "heading" ? "Choose the heading font" : "Choose the body font",
      multiple: false,
      onPick: ([family]) => {
        onChange({ [role]: family.representative.key });
        announce(`${ROLES[role]} font: ${family.name}`);
      },
    });

  const swap = () => {
    onChange(swapPair(fonts));
    announce(`Swapped: ${name(body)} is the heading, ${name(heading)} the body`);
  };

  return (
    <>
      <header ref={headerRef} className="@container/pagehead flex h-12 shrink-0 items-center gap-2 overflow-hidden border-b px-3 select-none" {...dragRegion(titleBar)}>
        <BarStart />
        <BackButton placeName={placeName} onBack={onBack} />
        <div className="flex min-w-0 flex-1">
          <PageTitle headingRef={headingRef} title="Pair" facts={`${heading?.family.name ?? "…"} and ${body?.family.name ?? "…"}`} />
        </div>
        {/* A tooltip, its name, only while its word is hidden. */}
        <Tip tip="Swap heading and body" hide={!narrow}>
          <Button variant="secondary" size="sm" onClick={swap} aria-label="Swap heading and body">
            <Icon name="swap-vertical" size={16} />
            <span className="@max-[480px]/pagehead:sr-only">Swap</span>
          </Button>
        </Tip>
      </header>
      <div className="@container/pair min-h-0 flex-1">
        <div className="flex h-full @max-[720px]/pair:flex-col-reverse">
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto fade-y">
            <section aria-label="Preview" className="mx-auto flex max-w-[640px] flex-col gap-5 px-8 pt-18 pb-24 @max-[720px]/pair:pt-8">
              {heading ? (
                <>
                  {/* Each in words the font can draw (a caps-only or symbol font gets text it has). */}
                  <FaceSample face={heading.face} typed={previewText} words={PAIR_TEXT.heading} size={headingSize} lineHeight={1.1} />
                  <FaceSample face={heading.face} words={PAIR_TEXT.subheading} size={Math.max(14, Math.round(headingSize * 0.45))} lineHeight={1.35} className="text-text-secondary" />
                </>
              ) : (
                <Missing role="heading" onChoose={() => choose("heading")} />
              )}
              {body ? (
                <>
                  <FaceSample face={body.face} words={PAIR_TEXT.body} size={bodySize} lineHeight={leading} className="mt-4" />
                  <FaceSample face={body.face} words={PAIR_TEXT.more} size={bodySize} lineHeight={leading} />
                </>
              ) : (
                <Missing role="body" onChoose={() => choose("body")} />
              )}
            </section>
          </div>
          <div className="flex w-80 shrink-0 flex-col divide-y overflow-y-auto border-l @max-[720px]/pair:w-full @max-[720px]/pair:flex-row @max-[720px]/pair:divide-x @max-[720px]/pair:divide-y-0 @max-[720px]/pair:border-b @max-[720px]/pair:border-l-0">
            <FontControls role="heading" face={heading} typed={previewText} onChoose={() => choose("heading")} onStyle={(key) => onChange({ heading: key })}>
              <SizeRow label="Size" value={headingSize} min={16} max={128} onChange={setHeadingSize} />
            </FontControls>
            <FontControls role="body" face={body} onChoose={() => choose("body")} onStyle={(key) => onChange({ body: key })}>
              <SizeRow label="Size" value={bodySize} min={10} max={32} onChange={setBodySize} />
              <SizeRow
                label="Line height"
                value={leading}
                min={1}
                max={2.2}
                step={0.05}
                unit=""
                onChange={(v) => setLeading(Math.round(v * 100) / 100)}
              />
            </FontControls>
          </div>
        </div>
      </div>
    </>
  );
}

/** One font's controls: which font (opens the library search), its style, and its sizes. `typed`:
 *  text from the toolbar it shows, marked when the font can't draw all of it. */
function FontControls({
  role,
  face,
  typed = "",
  onChoose,
  onStyle,
  children,
}: {
  role: Role;
  face: FaceRef | undefined;
  typed?: string;
  onChoose: () => void;
  onStyle: (key: string) => void;
  children: React.ReactNode;
}) {
  const { profile } = usePreviewProfile(face?.face.primary);
  return (
    <div role="group" aria-label={`${ROLES[role]} font`} className="flex min-w-0 flex-col gap-3 p-4 @max-[720px]/pair:flex-1">
      <h2 className="type-caption flex items-center gap-2 text-text-label">
        {ROLES[role]}
        {face && typed && <MissingHint text={typed} profile={profile} />}
      </h2>
      {/* The font's name in the font itself, under its label: no tooltip. */}
      <button
        type="button"
        onClick={onChoose}
        aria-label={`${ROLES[role]} font: ${face?.family.name ?? "none"}. Choose another`}
        className="flex h-14 w-full items-center gap-2 rounded-lg border bg-surface-raised pr-2.5 pl-3.5 text-left hover:bg-surface-hover"
      >
        <span className="min-w-0 flex-1">{face ? <FontName face={face} /> : <span className="type-ui text-text-label">Choose…</span>}</span>
        <Icon name="chevron--sort" size={16} className="text-text-label" />
      </button>
      {face && (
        <div className="type-ui flex min-w-0 items-center gap-2.5">
          <span aria-hidden className={ROW_LABEL}>
            Style
          </span>
          <StylePicker face={face} label={`${ROLES[role]} style`} named onChange={onStyle} />
        </div>
      )}
      {children}
    </div>
  );
}

const ROW_LABEL = "w-19 shrink-0 text-text-label";

/** A family's name drawn in the chosen style. */
function FontName({ face }: { face: FaceRef }) {
  const preview = usePreviewProfile(face.face.primary);
  return <FacePreview font={face.face.primary} preview={preview} typed="" own="family" size={22} family={face.family.name} tip={false} />;
}

/** A slider with its label before it and its value after. The label shows, so there's no tooltip. */
function SizeRow({
  label,
  value,
  min,
  max,
  step = 1,
  unit = " px",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="type-ui flex items-center gap-2.5">
      <span aria-hidden className={ROW_LABEL}>
        {label}
      </span>
      <Slider min={min} max={max} step={step} value={[value]} onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)} aria-label={label} />
      <span className="type-caption w-11 shrink-0 text-right tabular-nums">
        {value}
        {unit}
      </span>
    </div>
  );
}

function Missing({ role, onChoose }: { role: Role; onChoose: () => void }) {
  return (
    <p className="type-ui flex flex-wrap items-center gap-2 text-text-secondary">
      The {role} font isn't in your library anymore.
      <Button variant="secondary" size="sm" onClick={onChoose}>
        Choose a {role} font…
      </Button>
    </p>
  );
}
