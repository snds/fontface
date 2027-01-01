import { useId } from "react";
import type { FontSummary, PreviewCase, PreviewInfo } from "@/api";
import type { VariationAt } from "@/axisField";
import { faceName, useFontFace } from "@/fontLoader";
import { featureSettings, previewCase, styleCss, type FeatureValues } from "@/previewStyle";
import { fittingText, PANGRAM } from "@/sampleText";
import { featureSampleText, groupFeatures, isOn, languageChoices, scriptsLine, type FeatureView, type Toggles } from "@/openType";
import { Button } from "@unicron/ui/button";
import { Icon } from "@unicron/ui/icon";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@unicron/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tip } from "@/components/Tip";
import { cn } from "@/lib/utils";
import { usePreviewStyle } from "@/components/PreviewStyle";
import { ListCard } from "@/components/ListCard";
import { PREVIEW_BAR_SPACE } from "@/components/PreviewBar";
import { CopyCssButton, FaceStateMessage, factsOf, FactsMessage, type FactsState } from "./parts";

/** The sample's words until you type your own: ligatures, a fraction, figures and punctuation that changes with case. */
export const OPENTYPE_TEXT = "Fine office affinity, 1/2 (H-O) 0123456789";

/** Each feature's sample size in px (its row's text-2xl), for optical size. */
const SAMPLE_SIZE = 24;

/** The language picker's choice for no language (the font's default forms). */
const NO_LANGUAGE = "default";

interface Props {
  font: FontSummary;
  profile: PreviewInfo | undefined;
  facts: FactsState;
  retry: () => void;
  /** The preview bar's text and size: the sample shows them. */
  previewText: string;
  size: number;
  /** The page's own switches, and what they add up to with the preview bar's features. */
  toggles: Toggles;
  values: FeatureValues;
  onToggle: (tag: string, on: boolean, defaultOn: boolean) => void;
  lang: string | undefined;
  onLang: (lang: string | undefined) => void;
  onReset: () => void;
  /** font-variation-settings from the Axes tab, for each text size (optical size may follow it). */
  variation: VariationAt;
  /** Copy as CSS (FontPage). */
  onCopyCss: () => void;
}

/**
 * The features the chosen style really has (its GSUB and GPOS tables), by group, each with a
 * switch and a sample in the font. The switches apply at once to the sample here and to the
 * Specimen, for every style of the family while the page is open; Reset puts them back. The
 * language picker sets the text's language, which turns on the font's own forms for it. Copy
 * as CSS copies the style with these switches and the Axes tab's values.
 */
export function OpenTypeTab(props: Props) {
  const { font, profile, facts, retry, previewText, size, toggles, values, onToggle, lang, onLang, onReset, variation, onCopyCss } =
    props;
  const state = useFontFace(font, true);
  const look = usePreviewStyle();
  const data = factsOf(facts);
  const pageFace = faceName(font);
  const fontFamily = `"${pageFace}"`;
  const features = featureSettings(values);
  const text = previewCase(previewText || fittingText([OPENTYPE_TEXT, PANGRAM], profile, font.family), look.options.case, {
    typed: !!previewText,
    missing: profile?.asciiMissing,
  });
  const groups = data ? groupFeatures(data.features, profile?.asciiMissing) : [];
  const languages = data ? languageChoices(data.scripts) : [];
  const changed = Object.keys(toggles).length > 0 || !!lang;
  // Against the font's own defaults, so the preview bar's features count too.
  const differing = groups.flatMap((g) => g.features).filter((f) => f.switchable && isOn(f.tag, f.defaultOn, toggles, look.features) !== f.defaultOn).length;
  return (
    <div className="mx-auto flex max-w-[840px] flex-col gap-5.5 px-6 pt-6" style={{ paddingBottom: PREVIEW_BAR_SPACE + 8 }}>
      <FaceStateMessage state={state} />
      <FactsMessage state={facts} retry={retry} what="features" />
      {data && (
        <>
          <div className="flex flex-col gap-3.5">
            <p
              dir="auto"
              lang={lang}
              data-face={pageFace}
              data-paper={look.colors.paperTone}
              className={cn("rounded-xl bg-surface-sunken px-6 py-7 leading-[1.25] break-words", state === "loading" && "preview-loading")}
              style={{
                ...styleCss(look.options, look.colors, size, false),
                backgroundColor: look.colors.paper,
                fontFamily,
                fontSize: size,
                fontFeatureSettings: features,
                fontVariationSettings: variation(size),
              }}
            >
              {text}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <p role="status" className="type-caption min-w-40 flex-1 text-text-label">
                {differing === 0 ? "Every feature is at the font's default" : `${differing} ${differing === 1 ? "feature" : "features"} changed from the font's defaults`}
              </p>
              {languages.length > 0 && (
                <Select
                  value={lang ?? NO_LANGUAGE}
                  onValueChange={(v) => typeof v === "string" && onLang(v === NO_LANGUAGE ? undefined : v)}
                  items={[{ value: NO_LANGUAGE, label: "Default forms" }, ...languages.map((l) => ({ value: l.value, label: l.label }))]}
                >
                  {/* It shows the language, not its own name, so its tooltip names it. */}
                  <Tip tip="Language">
                    <SelectTrigger size="sm" aria-label="Language" className="min-w-36">
                      <SelectValue />
                    </SelectTrigger>
                  </Tip>
                  <SelectContent className="max-h-80">
                    <SelectItem value={NO_LANGUAGE}>Default forms</SelectItem>
                    {languages.map((l) => (
                      <SelectItem key={l.value} value={l.value}>
                        <span className="truncate">{l.label}</span>
                        <span className="ml-auto pl-3 font-mono text-xs text-muted-foreground">{l.tag}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {/* Stays focusable once it has nothing left to undo, so focus doesn't fall out of the page. */}
              <Button variant="ghost" size="sm" disabled={!changed} focusableWhenDisabled onClick={onReset}>
                Reset
              </Button>
              <CopyCssButton onCopy={onCopyCss} />
            </div>
          </div>

          {data.appleFeatures && (
            <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
              <Icon name="information" size={16} className="mt-0.5 shrink-0" />
              {data.features.length === 0
                ? "This font keeps its features in Apple's own format (AAT) rather than OpenType, so they can't be switched here. macOS apps that offer typography settings can use them."
                : "This font also has features in Apple's own format (AAT). Those can't be switched here, but macOS apps that offer typography settings can use them."}
            </p>
          )}
          {data.features.length === 0 && !data.appleFeatures && <p className="text-sm text-muted-foreground">This style has no OpenType features.</p>}

          {groups.map((g) => (
            <ListCard key={g.id} title={g.label} note={g.note}>
              {g.features.map((f) => (
                <FeatureRow
                  key={f.tag}
                  feature={f}
                  on={isOn(f.tag, f.defaultOn, toggles, look.features)}
                  fontFamily={fontFamily}
                  face={pageFace}
                  ready={state === "ready"}
                  lang={lang}
                  variation={variation(SAMPLE_SIZE)}
                  caseMode={look.options.case}
                  onToggle={(on) => onToggle(f.tag, on, f.defaultOn)}
                />
              ))}
            </ListCard>
          ))}

          {data.scripts.length > 0 && (
            <p className="type-caption px-0.5 text-text-label">
              <span className="font-medium">Written for:</span> {scriptsLine(data.scripts)}.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function FeatureRow({
  feature,
  on,
  fontFamily,
  face,
  ready,
  lang,
  variation,
  caseMode,
  onToggle,
}: {
  feature: FeatureView;
  on: boolean;
  fontFamily: string;
  face: string;
  ready: boolean;
  lang: string | undefined;
  variation: string | undefined;
  caseMode: PreviewCase;
  onToggle: (on: boolean) => void;
}) {
  const id = useId();
  const sample = featureSampleText(feature, caseMode);
  return (
    <div className="flex min-h-15 items-center gap-3.5 px-4 py-2">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id={`${id}-label`} className="type-ui-emphasis truncate">
          {feature.label}
        </span>
        <span id={`${id}-detail`} className="truncate font-mono text-[11px] text-text-label">
          {feature.detail}
          {feature.defaultOn && <span className="font-sans"> · on unless turned off</span>}
        </span>
      </span>
      {sample && (
        // This feature alone, as its switch has it now (other switches would muddle it: with
        // Fractions on, every figure turns into a numerator). Never clipped above or below.
        <span
          aria-hidden
          lang={lang}
          data-face={face}
          className={cn("max-w-[50%] overflow-x-clip py-1 text-2xl leading-normal whitespace-nowrap", !on && "text-text-label", !ready && "preview-loading")}
          style={{ fontFamily, fontFeatureSettings: featureSettings({ [feature.tag]: on ? 1 : 0 }), fontVariationSettings: variation }}
        >
          {sample}
        </span>
      )}
      {/* The page's switch, for the sample and the Specimen (every style, while the page is
          open), named by the feature's label beside it: no tooltip. Vertical-text features can't
          show here, so their switch is greyed out (their group's note says why); it stays
          focusable, so it's still found from the keyboard. */}
      <Switch
        checked={on}
        disabled={!feature.switchable}
        focusableWhenDisabled
        onCheckedChange={(v) => onToggle(v)}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-detail`}
      />
    </div>
  );
}
