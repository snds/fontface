import { useEffect, useId, useRef, useState } from "react";
import type { ActivationMode, Axis, FontSummary } from "@/api";
import type { VariationAt } from "@/axisField";
import { activationIds, type Face, type Family } from "@/library";
import { faceName, useFontFace } from "@/fontLoader";
import { ROW_HEIGHT } from "@/previewFit";
import { isSampleKind, usePreviewProfile } from "@/previewProfiles";
import { cn } from "@/lib/utils";
import { summarize } from "@/fontState";
import { weightLines } from "@/specimenWeights";
import { previewCase, styleCss } from "@/previewStyle";
import { usePreviewStyle } from "@/components/PreviewStyle";
import { StateControl } from "@/components/ActivationSwitch";
import { CopiesBadge, FacePreview, SampleBadge, sampleWhy } from "@/components/FacePreview";
import { PreviewText } from "@/components/PreviewText";
import { createTipHandle, TipHost, type TipHandle } from "@/components/Tip";
import { joinIds } from "@/tips";
import { fittingText } from "@/sampleText";
import { FaceStateMessage, paragraphText, SectionTitle, waterfallText } from "./parts";

const WATERFALL = [12, 16, 24, 36, 48, 64];
/** The line at the top, and the weights beside the paragraph. */
const HERO_SIZE = 104;
const WEIGHT_SIZE = 28;
const WEIGHT_WORDS = "Handgloves 0123";
/** The "All styles" preview size. */
const STYLE_SIZE = 28;
/** "All styles" lines this far past the edges of the page's scroll area load their font, so
 *  they're ready by the time they scroll in. */
const NEAR = "400px 0px";

interface Props {
  family: Family;
  /** The chosen style. */
  face: Face;
  previewText: string;
  /** The chosen style's axes, once read: a variable style's weights come from its own. */
  axes: readonly Axis[] | undefined;
  /** font-variation-settings from the Axes tab, for each text size: optical size follows the
   *  size unless it's set by hand, so each waterfall line gets its own. */
  variation: VariationAt;
  /** font-feature-settings: the preview bar's features with the OpenType tab's switches on top. */
  features: string | undefined;
  /** Room the fit keeps for features that can draw past the plain ink (openType.featureSlack). */
  slack: number;
  /** The text's language, from the OpenType tab (the font's localized forms). */
  lang: string | undefined;
  busy: Set<string>;
  onChoose: (faceKey: string) => void;
  onActivate: (ids: number[], active: boolean, scope?: ActivationMode | null) => void;
}

/** The paragraph's size in px (text-lg). */
const PARAGRAPH_SIZE = 18;

/**
 * The chosen style, set big; a paragraph beside a few of the family's weights; the waterfall; then
 * every style with its own switch. All but the last follow the preview bar's preview styling and
 * the OpenType tab's switches; with a paper color, each sits on one sheet of it.
 */
export function SpecimenTab({ family, face, previewText, axes, variation, features, slack, lang, busy, onChoose, onActivate }: Props) {
  const font = face.primary;
  // The chosen style loads ahead of the "All styles" lines (which may have asked first).
  const state = useFontFace(font, true);
  const listRef = useRef<HTMLUListElement>(null);
  const near = useNearLines(listRef, family.faces);
  // One tooltip for every "All styles" line's switch (a family can have dozens).
  const [tips] = useState(createTipHandle);
  const { profile } = usePreviewProfile(font);
  const pageFace = faceName(font);
  const fontFamily = `"${pageFace}"`;
  const sample = waterfallText(previewText, profile, font.family);
  const paragraph = paragraphText(profile, font.family);
  const ownText = sample === (profile?.familyText ?? font.family);
  const sampleOnly = !previewText && sample === profile?.familyText && isSampleKind(profile);
  const look = usePreviewStyle();
  const paper = look.colors.paper;
  const sheet = paper ? { backgroundColor: paper, color: look.colors.ink } : undefined;
  // Marks each sheet's paper as dark or light, for color fonts' palettes (colorPalette.ts).
  const tone = look.colors.paperTone;
  const paragraphSample = paragraph === profile?.familyText && isSampleKind(profile);
  const paragraphShown = previewCase(paragraph, look.options.case, { sample: paragraphSample, missing: profile?.asciiMissing });
  const weights = weightLines(family.faces, face, axes);
  const hidden = state === "loading" && "preview-loading";
  // The typed text, or the family's name (or what the font can draw of it).
  const hero = previewText || profile?.familyText || font.family;
  const heroSample = !previewText && isSampleKind(profile);
  const sheetClass = cn(sheet && "rounded-lg px-4 py-3");
  return (
    <div className="flex max-w-[1040px] flex-col gap-10 px-12 pt-10 pb-14 @max-[720px]/fontpage:px-6">
      <FaceStateMessage state={state} />
      <div className={sheetClass} style={sheet} data-paper={tone}>
        <p
          dir="ltr"
          lang={lang}
          data-face={pageFace}
          // The page's heading says the name already.
          aria-hidden={!previewText || undefined}
          className={cn("leading-none tracking-[-0.02em] break-words transition-opacity", hidden)}
          style={{
            ...styleCss(look.options, look.colors, HERO_SIZE, false),
            fontFamily,
            // Smaller where the page is narrow.
            fontSize: `clamp(56px, 11cqi, ${HERO_SIZE}px)`,
            fontVariationSettings: variation(HERO_SIZE),
            fontFeatureSettings: features,
          }}
        >
          {previewCase(hero, look.options.case, { typed: !!previewText, sample: heroSample, missing: profile?.asciiMissing })}
        </p>
      </div>

      <div className={cn("grid gap-10", weights.length > 0 && "grid-cols-2 @max-[720px]/fontpage:grid-cols-1")}>
        <section aria-label="Paragraph" className={sheetClass} style={sheet} data-paper={tone}>
          <p
            dir="ltr"
            lang={lang}
            data-face={pageFace}
            aria-hidden={paragraphSample ? true : undefined}
            className={cn("max-w-[68ch] text-lg leading-7 break-words transition-opacity", !sheet && "text-text-secondary", hidden)}
            style={{
              ...styleCss(look.options, look.colors, PARAGRAPH_SIZE, false),
              fontFamily,
              fontVariationSettings: variation(PARAGRAPH_SIZE),
              fontFeatureSettings: features,
            }}
          >
            {paragraphShown}
          </p>
        </section>
        {weights.length > 0 && (
          <section aria-label="Weights" className={sheetClass} style={sheet} data-paper={tone}>
            <ul className="flex flex-col divide-y">
              {weights.map((w) => (
                <li key={`${w.face.key}-${w.wght ?? ""}`} className="flex items-baseline gap-4 py-1.5 first:pt-0">
                  <span className={cn("type-caption w-16 shrink-0 fade-truncate", sheet ? "opacity-70" : "text-text-label")}>{w.name}</span>
                  <WeightPreview font={w.face.primary} wght={w.wght} variation={variation} features={features} slack={slack} lang={lang} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <section aria-label="Waterfall">
        <SectionTitle>Waterfall</SectionTitle>
        <div className={sheetClass} style={sheet} data-paper={tone}>
          {WATERFALL.map((px) => (
            <div key={px} className="flex items-baseline gap-4 overflow-hidden whitespace-nowrap">
              <span className={cn("type-caption w-12 shrink-0 tabular-nums", sheet ? "opacity-70" : "text-text-label")}>{px} px</span>
              {/* Never shrunk: a row grows when the font's ink is taller than the line. Hidden only
                  while loading: a face that fails to load draws in the fallback font. */}
              <PreviewText
                fontFamily={fontFamily}
                face={pageFace}
                text={sample}
                size={px}
                ready={state !== "loading"}
                profile={profile}
                ownText={!previewText && ownText}
                typed={!!previewText}
                sample={sampleOnly}
                mode="waterfall"
                features={features}
                slack={slack}
                paper={false}
                lang={lang}
                className="min-w-0 flex-1"
                style={{ fontVariationSettings: variation(px) }}
              />
            </div>
          ))}
        </div>
      </section>

      <section aria-label="All styles">
        <SectionTitle>All styles</SectionTitle>
        <TipHost handle={tips} />
        <ul ref={listRef} className="flex flex-col">
          {family.faces.map((f) => (
            <StyleLine
              key={f.key}
              face={f}
              near={near.has(f.key)}
              chosen={f.key === face.key}
              previewText={previewText}
              busy={f.copies.some((c) => busy.has(c.path))}
              tips={tips}
              onChoose={onChoose}
              onActivate={onActivate}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}

/** A weight's words. A font that can't draw them shows what it can (sampleText.ts). */
function WeightPreview({ font, wght, variation, features, slack, lang }: { font: FontSummary; wght?: number; variation: VariationAt } & Pick<Props, "features" | "slack" | "lang">) {
  const state = useFontFace(font);
  const { profile } = usePreviewProfile(font);
  const face = faceName(font);
  const text = fittingText([WEIGHT_WORDS], profile, font.family);
  const own = text === profile?.familyText;
  // The line's own weight over the page's: of two settings for an axis, the last one counts.
  const settings = wght === undefined ? undefined : [variation(WEIGHT_SIZE), `"wght" ${wght}`].filter(Boolean).join(", ");
  return (
    <PreviewText
      fontFamily={`"${face}"`}
      face={face}
      text={text}
      size={WEIGHT_SIZE}
      ready={state !== "loading"}
      profile={profile}
      ownText={own}
      sample={own && isSampleKind(profile)}
      features={features}
      slack={slack}
      paper={false}
      lang={lang}
      className="min-w-0 flex-1"
      style={settings ? { fontVariationSettings: settings } : undefined}
    />
  );
}

/** The nearest ancestor that scrolls (the tab panel), or null for the window. */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if (overflowY === "auto" || overflowY === "scroll") return p;
  }
  return null;
}

/**
 * Which "All styles" lines (by face key) are on screen or near it. Only those load their font:
 * a family of 60 styles doesn't fetch 60 files when its page opens, and a line that scrolls away
 * before its turn gives up its place in the queue.
 */
function useNearLines(listRef: React.RefObject<HTMLUListElement | null>, faces: Face[]): ReadonlySet<string> {
  const [near, setNear] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new IntersectionObserver(
      (entries) =>
        setNear((before) => {
          const next = new Set(before);
          for (const entry of entries) {
            const key = (entry.target as HTMLElement).dataset.faceKey;
            if (!key) continue;
            if (entry.isIntersecting) next.add(key);
            else next.delete(key);
          }
          return next;
        }),
      { root: scrollParent(list), rootMargin: NEAR },
    );
    for (const line of list.querySelectorAll("li[data-face-key]")) observer.observe(line);
    return () => observer.disconnect();
  }, [listRef, faces]);
  return near;
}

/** One style: pick it to see it above (it's then the chosen style), and its own switch. Its
 *  preview loads only while the line is `near` the screen. */
function StyleLine({
  face,
  near,
  chosen,
  previewText,
  busy,
  tips,
  onChoose,
  onActivate,
}: {
  face: Face;
  near: boolean;
  chosen: boolean;
  previewText: string;
  busy: boolean;
  tips: TipHandle;
  onChoose: (faceKey: string) => void;
  onActivate: (ids: number[], active: boolean, scope?: ActivationMode | null) => void;
}) {
  const font = face.primary;
  const preview = usePreviewProfile(font);
  const label = `${face.style}${font.variable ? " (Variable)" : ""}`;
  const stateId = useId();
  const copiesId = useId();
  const sampleId = useId();
  // The line shows its style's name, so it has no tooltip. The marks inside it (copies, a sample
  // instead of the name) have none either, since they're inside a button; screen readers hear
  // them as its description.
  const described = joinIds(face.copies.length > 1 && copiesId, sampleWhy(preview.profile, "full") && sampleId);
  return (
    // Right-click a line for that style's menu (see FontPage).
    <li data-face-key={face.key} className="flex items-center gap-3 border-b py-1.5 last:border-b-0">
      <button
        type="button"
        aria-pressed={chosen}
        aria-label={label}
        aria-describedby={described}
        onClick={() => onChoose(face.key)}
        className={cn(
          "flex min-w-0 flex-1 flex-col items-stretch gap-0.5 rounded-sm px-2 py-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          chosen ? "bg-surface-selected" : "hover:bg-surface-hover",
        )}
      >
        <span className="type-caption flex min-w-0 items-center gap-2">
          <span className="fade-truncate font-medium">{label}</span>
          <span className="shrink-0 text-text-label tabular-nums">
            {font.weight}
            {font.italic ? " · italic" : ""}
          </span>
          <CopiesBadge face={face} srId={copiesId} tip={false} />
          <SampleBadge profile={preview.profile} row="full" id={sampleId} />
        </span>
        {near ? (
          <FacePreview font={font} preview={preview} typed={previewText} own="full" size={STYLE_SIZE} tip={false} />
        ) : (
          // Holds the line's height until its preview loads.
          <span aria-hidden className="block" style={{ height: STYLE_SIZE * ROW_HEIGHT }} />
        )}
      </button>
      <StateControl
        state={summarize([face])}
        single
        label={`Activate ${face.family} ${face.style}`}
        busy={busy}
        srId={stateId}
        tipHandle={tips}
        onSwitch={(on, scope) => onActivate(activationIds([face], on), on, scope)}
      />
    </li>
  );
}
