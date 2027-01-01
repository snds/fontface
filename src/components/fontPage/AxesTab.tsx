import { useId, useRef, useState } from "react";
import type { Axis, FontSummary, NamedInstance, PreviewInfo } from "@/api";
import { commitAxis, currentInstance, discardAxis, opticalSize, OPSZ, pickNamedStyle, typeAxis, variationAt, type AxisDraft, type VariationAt } from "@/axisField";
import { faceName, useFontFace } from "@/fontLoader";
import { previewCase, styleCss } from "@/previewStyle";
import { fittingText } from "@/sampleText";
import { Button } from "@unicron/ui/button";
import { Input } from "@unicron/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ListCard } from "@/components/ListCard";
import { PREVIEW_BAR_SPACE } from "@/components/PreviewBar";
import { usePreviewStyle } from "@/components/PreviewStyle";
import { cn } from "@/lib/utils";
import { CopyCssButton, FaceStateMessage, FactsMessage, type FactsState } from "./parts";

interface Props {
  font: FontSummary;
  profile: PreviewInfo | undefined;
  /** The preview bar's text and size: the sample shows them. */
  previewText: string;
  size: number;
  /** font-variation-settings for each text size, and the page's font-feature-settings and language. */
  variation: VariationAt;
  features: string | undefined;
  lang: string | undefined;
  /** Every axis of the style (hidden ones too), or null while they're being read. */
  axes: Axis[] | null;
  values: Record<string, number>;
  onChange: (tag: string, value: number) => void;
  /** Sets every axis at once (a named style), or clears them all (Reset: the defaults). */
  onSet: (values: Record<string, number>) => void;
  /** The style's named styles, read from its file (`fontFacts`). */
  instances: NamedInstance[] | null;
  facts: FactsState;
  retry: () => void;
  /** Copy as CSS, and whether it's waiting for the style's features (FontPage). */
  onCopyCss: () => void;
  copyWait?: boolean;
}

const tidy = (v: number) => String(Math.round(v * 100) / 100);

/** The sample's word until you type your own, and each named style's letters. */
const AXES_TEXT = "Hamburgefonts";
const STYLE_TEXT = "Ag";
const STYLE_SIZE = 28;
/** How many named styles show before Show All. */
const FIRST_STYLES = 12;

/**
 * The style set big, its named styles (each sets every axis), then a slider and a number field
 * per variable axis, with Copy as CSS, Reset, and Show Hidden Axes when the font hides some (axes
 * its maker keeps for fine-tuning). The values apply to Specimen, Characters and OpenType too, for
 * this style. Optical size follows each preview's text size until it's set by hand or its switch
 * is turned off (axisField.ts); Reset and turning the switch back on make it follow again.
 */
export function AxesTab(props: Props) {
  const { font, profile, previewText, size, variation, features, lang, axes, values, onChange, onSet, instances, facts, retry, onCopyCss, copyWait } = props;
  const state = useFontFace(font, true);
  const look = usePreviewStyle();
  const [showHidden, setShowHidden] = useState(false);
  if (!axes) return <p className="type-ui px-6 pt-6 text-text-label">Reading the axes…</p>;
  if (!axes.length) return <p className="type-ui px-6 pt-6 text-text-label">This style has no axes to adjust.</p>;
  const hidden = axes.filter((a) => a.hidden).length;
  const shown = showHidden ? axes : axes.filter((a) => !a.hidden);
  const changed = Object.keys(values).length > 0;
  const face = faceName(font);
  return (
    <div className="mx-auto flex max-w-[1040px] flex-col gap-6 px-6 pt-2" style={{ paddingBottom: PREVIEW_BAR_SPACE + 8 }}>
      <FaceStateMessage state={state} />
      {/* As tall at every size, so nothing below moves as the size changes. */}
      <div className={cn("flex h-62 items-center", look.colors.paper && "mt-4 rounded-xl px-6")} style={{ backgroundColor: look.colors.paper }}>
        <p
          dir="auto"
          lang={lang}
          data-face={face}
          data-paper={look.colors.paperTone}
          className={cn("w-full fade-truncate py-6 leading-[1.25]", state === "loading" && "preview-loading")}
          style={{
            ...styleCss(look.options, look.colors, size, false),
            fontFamily: `"${face}"`,
            fontSize: size,
            fontFeatureSettings: features,
            fontVariationSettings: variation(size),
          }}
        >
          {previewCase(previewText || fittingText([AXES_TEXT], profile, font.family), look.options.case, {
            typed: !!previewText,
            missing: profile?.asciiMissing,
          })}
        </p>
      </div>
      <FactsMessage state={facts} retry={retry} what="named styles" />
      {instances && instances.length > 0 && (
        <NamedStyles instances={instances} axes={axes} values={values} onSet={onSet} face={face} text={fittingText([STYLE_TEXT], profile, font.family)} />
      )}
      <ListCard
        title="Axes"
        action={
          <span className="flex flex-wrap gap-1">
            {hidden > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setShowHidden(!showHidden)}>
                {showHidden ? "Show Fewer Axes" : "Show Hidden Axes"}
              </Button>
            )}
            {/* Stays focusable once every axis is back at its default, so focus doesn't fall out of
                the page. */}
            <Button variant="ghost" size="sm" disabled={!changed} focusableWhenDisabled onClick={() => onSet({})}>
              Reset
            </Button>
            <CopyCssButton onCopy={onCopyCss} waiting={copyWait} />
          </span>
        }
      >
        {shown.map((a) => {
          const follows = a.tag === OPSZ && !(OPSZ in values);
          return (
            <AxisRow
              key={a.tag}
              axis={a}
              value={values[a.tag] ?? (follows ? opticalSize(a, size) : a.default)}
              onChange={(v) => onChange(a.tag, v)}
              // Optical size: follows the text size until it's set by hand.
              follow={
                a.tag === OPSZ
                  ? {
                      on: follows,
                      set: (on) => {
                        if (!on) return onChange(OPSZ, opticalSize(a, size));
                        const rest = { ...values };
                        delete rest[OPSZ];
                        onSet(rest);
                      },
                    }
                  : undefined
              }
            />
          );
        })}
      </ListCard>
    </div>
  );
}

/** The style's named styles, each drawn in itself: one press sets every axis to it. */
function NamedStyles({
  instances,
  axes,
  values,
  onSet,
  face,
  text,
}: {
  instances: NamedInstance[];
  axes: Axis[];
  values: Record<string, number>;
  onSet: (values: Record<string, number>) => void;
  face: string;
  text: string;
}) {
  const id = useId();
  const [all, setAll] = useState(false);
  const current = currentInstance(instances, axes, values);
  const more = instances.length > FIRST_STYLES;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-0.5">
        <h2 id={id} className="type-ui-emphasis text-text-secondary">
          Named styles
        </h2>
        {more && (
          <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>
            {all ? "Show Fewer" : `Show All ${instances.length}`}
          </Button>
        )}
      </div>
      <div role="group" aria-labelledby={id} className="grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-2">
        {instances.map((n, i) => {
          // The one in use always shows.
          if (!all && i >= FIRST_STYLES && i !== current) return null;
          const on = i === current;
          return (
            <button
              key={`${n.name}-${i}`}
              type="button"
              aria-pressed={on}
              onClick={() => onSet(pickNamedStyle(n, instances, axes, values))}
              className={cn(
                "flex min-w-0 flex-col items-center gap-0.5 rounded-lg border px-1 py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                on ? "border-primary bg-primary-soft" : "bg-surface-raised hover:bg-surface-hover",
              )}
            >
              <span
                aria-hidden
                data-face={face}
                className="max-w-full overflow-x-clip leading-9 whitespace-nowrap"
                style={{ fontFamily: `"${face}"`, fontSize: STYLE_SIZE, fontVariationSettings: variationAt(axes, pickNamedStyle(n, instances, axes, {}))(STYLE_SIZE) }}
              >
                {text}
              </span>
              <span className="type-caption max-w-full fade-truncate text-text-secondary">{n.name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function AxisRow({
  axis,
  value,
  onChange,
  follow,
}: {
  axis: Axis;
  value: number;
  onChange: (v: number) => void;
  /** Optical size's switch: whether it follows the text size, and to turn that on or off. */
  follow?: { on: boolean; set: (on: boolean) => void };
}) {
  const id = useId();
  const name = axis.name ?? axis.tag;
  // What's typed in the number field, until it's finished (Return or leaving the field), and
  // the value from before typing, for Esc (see axisField.ts).
  const [draft, setDraft] = useState<AxisDraft | null>(null);
  const discard = useRef(false);
  /** It followed the text size when typing began, so Esc makes it follow again. */
  const followed = useRef(false);
  const commit = () => {
    const v = commitAxis(draft, axis);
    if (v !== undefined) onChange(v);
  };
  const edge = "type-caption w-10 shrink-0 text-text-label tabular-nums";
  return (
    // In a narrow page the slider takes a line of its own, under the name and the field.
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <label htmlFor={id} className="flex w-36 min-w-0 flex-col @max-[720px]/fontpage:flex-1">
        <span className="type-ui-emphasis truncate">{name}</span>
        <span className="truncate font-mono text-[11px] text-text-label">
          {axis.tag}
          {axis.hidden && <span className="font-sans"> · hidden</span>}
        </span>
      </label>
      <div className="flex min-w-40 flex-1 items-center gap-3 @max-[720px]/fontpage:order-last @max-[720px]/fontpage:basis-full">
        <span className={cn(edge, "text-right")}>{tidy(axis.min)}</span>
        {/* Named by the row's label: no tooltip. */}
        <Slider
          min={axis.min}
          max={axis.max}
          step={(axis.max - axis.min) / 200 || 1}
          value={[value]}
          onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
          aria-label={name}
        />
        <span className={edge}>{tidy(axis.max)}</span>
      </div>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        min={axis.min}
        max={axis.max}
        step="any"
        value={draft?.text ?? tidy(value)}
        onChange={(e) => {
          // Values in range show as they're typed; anything else waits until the field is left.
          if (!draft) followed.current = !!follow?.on;
          const next = typeAxis(draft, e.target.value, value, axis);
          setDraft(next.draft);
          if (next.apply !== undefined) onChange(next.apply);
        }}
        onBlur={() => {
          if (!discard.current) commit();
          discard.current = false;
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commit();
            setDraft(null);
          } else if (e.key === "Escape") {
            // Back to the value from before typing (values applied while typing are undone too), out
            // of the field; the next Esc goes back.
            e.preventDefault();
            const before = discardAxis(draft);
            if (before !== undefined) {
            if (followed.current) follow?.set(true);
            else onChange(before);
          }
            discard.current = true;
            e.currentTarget.blur();
          }
        }}
        className="h-7.5 w-18 shrink-0 text-right tabular-nums"
      />
      {follow && (
        <label className="type-ui flex shrink-0 items-center gap-2">
          <Switch
            checked={follow.on}
            onCheckedChange={(on) => {
              setDraft(null);
              follow.set(on);
            }}
            aria-labelledby={`${id}-follow`}
          />
          <span id={`${id}-follow`}>Follow text size</span>
        </label>
      )}
    </div>
  );
}
