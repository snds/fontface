import { useEffect, useRef, useState } from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { Toggle } from "@base-ui/react/toggle";
import { Toolbar } from "@base-ui/react/toolbar";
import type { PreviewOptions } from "@/api";
import {
  DEFAULT_PREVIEW,
  isDefaultPreview,
  PREVIEW_ALIGNS,
  PREVIEW_CASES,
  PREVIEW_FEATURES,
  resolveColors,
  THEME_COLORS,
} from "@/previewStyle";
import {
  buttonStep,
  commitSize,
  discardSize,
  draftSize,
  keyStep,
  MAX_SIZE,
  MIN_SIZE,
  openDraft,
  sizeLabel,
  sizeOptions,
  typeSize,
  type SizeDraft,
} from "@/previewSize";
import { shortcutAria } from "@/tips";
import { sizeShortcut } from "@/viewOptions";
import { Icon, type IconName } from "@unicron/ui/icon";
import { Input } from "@unicron/ui/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@unicron/ui/popover";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger } from "@unicron/ui/select";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { ColorChoice, colorName, ContrastNote, INKS, PAPERS } from "./PreviewOptions";
import { Tip, TipShortcut } from "./Tip";
import { IS_MAC } from "./TitleBar";

/*
 * The preview bar: floats over the bottom of every list view (the library's layouts, the sources
 * and tags, the Google Fonts and Adobe Fonts views) and Compare, with everything that changes how previews
 * look: your own text, the size (a slider, and a select of common sizes or "Custom…" for any
 * size), then alignment, case (with outline and underline), OpenType features, ink and paper
 * colors (with the contrast), and Reset.
 *
 * The text and the slider are fields of their own. The rest is a toolbar (role="toolbar"): one
 * Tab stop, Left and Right move along it, Home and End go to its ends. Its controls are icons, so
 * each has its name (and shortcut) as a tooltip, and most open a small panel above the bar. The
 * panels sit outside the toolbar (Base UI's detached popover triggers), so their own keys and
 * buttons stay theirs. The list keeps room under its last row for the bar (PREVIEW_BAR_SPACE), so
 * the bar never hides it. In a narrow list the slider goes; the select stays.
 *
 * Every choice but the text and the size is saved as a setting at once (Settings › Reset covers
 * it); the text and the size last the session, starting from Settings' defaults.
 */

/** Room a list keeps under its last row and when it scrolls a row into view, so the bar (about
 *  50px tall, 20px up from the bottom) never covers it. */
export const PREVIEW_BAR_SPACE = 88;

/** Cmd+= and Cmd+- (Ctrl on Windows) step through the common sizes (App, and View › Bigger and
 *  Smaller Preview). */
const BIGGER = "Mod+=";
const SMALLER = "Mod+-";

/** One of the bar's buttons: the same size in every state, so nothing moves. Pressed
 *  toggles (data-pressed) and buttons whose panel holds a choice that isn't the default (`ON`)
 *  are shaded. */
const ITEM =
  "relative flex size-8 shrink-0 items-center justify-center rounded text-muted-foreground outline-none transition-colors select-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:opacity-40 aria-disabled:hover:bg-transparent data-pressed:bg-foreground/10 data-pressed:text-foreground data-popup-open:bg-foreground/5 data-popup-open:text-foreground";
const ON = "bg-foreground/10 text-foreground";
/** A choice in a panel: a toggle button with room for its check, so pressing it moves nothing. */
const CHOICE =
  "flex h-7 items-center gap-1 rounded-sm border px-2 text-xs whitespace-nowrap text-muted-foreground outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-pressed:border-transparent data-pressed:bg-foreground/10 data-pressed:text-foreground";

interface Props {
  /** Your own text for every preview ("" shows each font's name). */
  previewText: string;
  onPreviewText: (text: string) => void;
  size: number;
  onSize: (size: number) => void;
  preview: PreviewOptions;
  onPreview: (patch: Partial<PreviewOptions>) => void;
  /** The theme now: the theme's colors and the contrast depend on it. */
  dark: boolean;
}

/** A panel above one of the bar's buttons: its handle, and whether it's open (the button's
 *  tooltip waits while it is, so it doesn't cover the panel). */
function usePanel() {
  const [handle] = useState(() => PopoverPrimitive.createHandle<undefined>());
  const [open, setOpen] = useState(false);
  return { handle, open, setOpen };
}

export function PreviewBar({ previewText, onPreviewText, size, onSize, preview, onPreview, dark }: Props) {
  const alignPanel = usePanel();
  const casePanel = usePanel();
  const featuresPanel = usePanel();
  const colorsPanel = usePanel();

  const colors = resolveColors(preview, dark);
  const theme = dark ? THEME_COLORS.dark : THEME_COLORS.light;
  const inkShown = colors.ink ?? theme.ink;
  const paperShown = colors.paper ?? theme.paper;
  const plain = isDefaultPreview(preview);
  const currentAlign = PREVIEW_ALIGNS.find((a) => a.id === preview.align) ?? PREVIEW_ALIGNS[0];
  const currentCase = PREVIEW_CASES.find((c) => c.id === preview.case) ?? PREVIEW_CASES[0];
  const features = PREVIEW_FEATURES.filter((f) => preview.features.includes(f.id));
  const caseSaid = [currentCase.label, preview.outline && "outline", preview.underline && "underline"].filter(Boolean).join(", ");

  return (
    <>
      <div className="pointer-events-none absolute inset-x-6 bottom-5 z-10 @container/bar">
        <div
          role="group"
          aria-label="Preview"
          className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border bg-popover py-2 pr-2.5 pl-2 text-popover-foreground shadow-popover"
        >
          <TextField text={previewText} onText={onPreviewText} />
          <span className="type-caption flex shrink-0 items-center gap-2 text-text-label @max-[640px]/bar:hidden">
            <span aria-hidden>Size</span>
            {/* 2px a step; the select beside it has any size. */}
            <Slider
              aria-label="Preview size"
              className="w-28"
              min={MIN_SIZE}
              max={MAX_SIZE}
              step={2}
              value={[size]}
              onValueChange={(v) => onSize(Array.isArray(v) ? v[0] : v)}
            />
          </span>
          <Toolbar.Root
            aria-label="Preview style"
            className="flex shrink-0 items-center gap-0.5"
            // Keys from a select's list (portaled, but React still passes its events up) aren't the bar's.
            onKeyDown={(e) => {
              if (!e.currentTarget.contains(e.target as Node)) e.preventBaseUIHandler();
            }}
          >
            <SizeField size={size} onSize={onSize} />
            <Toolbar.Separator className="mx-1.5 h-5 w-px shrink-0 bg-border" />
            <Tip tip="Alignment" hide={alignPanel.open}>
              <Toolbar.Button
                render={<PopoverTrigger handle={alignPanel.handle} />}
                aria-label={`Alignment: ${currentAlign.label}`}
                className={cn(ITEM, preview.align !== DEFAULT_PREVIEW.align && ON)}
              >
                <Icon name={currentAlign.icon} size={18} />
              </Toolbar.Button>
            </Tip>
            <Tip tip="Case and lines" hide={casePanel.open}>
              <Toolbar.Button
                render={<PopoverTrigger handle={casePanel.handle} />}
                aria-label={`Case and lines: ${caseSaid}`}
                className={cn(ITEM, "text-[13px] font-medium", (preview.case !== "asTyped" || preview.outline || preview.underline) && ON)}
              >
                <span
                  aria-hidden
                  className={cn(preview.underline && "underline underline-offset-2")}
                  style={preview.outline ? { WebkitTextStroke: "0.75px currentColor", WebkitTextFillColor: "transparent" } : undefined}
                >
                  {preview.case === "asTyped" ? "Aa" : currentCase.short}
                </span>
              </Toolbar.Button>
            </Tip>
            <Tip tip="OpenType features" hide={featuresPanel.open}>
              <Toolbar.Button
                render={<PopoverTrigger handle={featuresPanel.handle} />}
                aria-label="OpenType features"
                className={cn(ITEM, "text-[13px] font-medium italic", features.length > 0 && ON)}
              >
                {/* "fi": the letters a ligature joins, for the features. */}
                <span aria-hidden>fi</span>
              </Toolbar.Button>
            </Tip>
            <Tip tip="Ink and paper" hide={colorsPanel.open}>
              <Toolbar.Button
                render={<PopoverTrigger handle={colorsPanel.handle} />}
                aria-label={`Ink and paper: ${colorName(preview.ink, INKS)} on ${colorName(preview.paper, PAPERS)}${colors.low ? ". Hard to read with these colors" : ""}`}
                className={ITEM}
              >
                {/* The ink, on a ring of the paper. */}
                <span aria-hidden className="size-4 rounded-full border-3 ring-1 ring-foreground/25" style={{ background: inkShown, borderColor: paperShown }} />
                {colors.low && <WarningDot />}
              </Toolbar.Button>
            </Tip>
            {/* Greyed out once there's nothing to reset, but still focusable, like the bar's other items. */}
            <Tip tip="Reset preview">
              <Toolbar.Button disabled={plain} aria-label="Reset preview" className={ITEM} onClick={() => !plain && onPreview({ ...DEFAULT_PREVIEW })}>
                <Icon name="reset" size={18} />
              </Toolbar.Button>
            </Tip>
          </Toolbar.Root>
        </div>
      </div>

      <Popover handle={alignPanel.handle} onOpenChange={alignPanel.setOpen}>
        <PopoverContent side="top" sideOffset={8} className="w-auto">
          <PopoverTitle>Alignment</PopoverTitle>
          <div role="group" aria-label="Alignment" className="flex gap-1">
            {PREVIEW_ALIGNS.map((a) => (
              // One alignment at a time: pressing the one already on leaves it on.
              <Toggle key={a.id} pressed={preview.align === a.id} onPressedChange={(on) => on && onPreview({ align: a.id })} className={CHOICE}>
                <Icon name={a.icon} size={16} />
                {a.label}
              </Toggle>
            ))}
          </div>
        </PopoverContent>
      </Popover>

      <Popover handle={casePanel.handle} onOpenChange={casePanel.setOpen}>
        <PopoverContent side="top" sideOffset={8} className="w-auto">
          <PopoverTitle>Case</PopoverTitle>
          <div role="group" aria-label="Case" className="flex gap-1">
            {PREVIEW_CASES.map((c) => (
              <Toggle
                key={c.id}
                pressed={preview.case === c.id}
                // One case at a time: pressing the one already on leaves it on.
                onPressedChange={(on) => on && onPreview({ case: c.id })}
                className={CHOICE}
              >
                {c.label}
              </Toggle>
            ))}
          </div>
          <div role="group" aria-label="Lines" className="flex gap-1">
            <Toggle pressed={preview.outline} onPressedChange={(on) => onPreview({ outline: on })} className={cn(CHOICE, "group/choice pr-2.5 pl-1.5")}>
              <Icon name="checkmark" size={14} className="invisible group-data-pressed/choice:visible" />
              Outline
            </Toggle>
            <Toggle pressed={preview.underline} onPressedChange={(on) => onPreview({ underline: on })} className={cn(CHOICE, "group/choice pr-2.5 pl-1.5")}>
              <Icon name="checkmark" size={14} className="invisible group-data-pressed/choice:visible" />
              Underline
            </Toggle>
          </div>
        </PopoverContent>
      </Popover>

      <Popover handle={featuresPanel.handle} onOpenChange={featuresPanel.setOpen}>
        <PopoverContent side="top" sideOffset={8} className="w-auto">
          <PopoverTitle>OpenType features</PopoverTitle>
          <div role="group" aria-label="OpenType features" className="grid grid-cols-2 gap-1">
            {PREVIEW_FEATURES.map((f) => (
              <Toggle
                key={f.id}
                pressed={preview.features.includes(f.id)}
                onPressedChange={(on) =>
                  onPreview({ features: PREVIEW_FEATURES.map((x) => x.id).filter((x) => (x === f.id ? on : preview.features.includes(x))) })
                }
                className={cn(CHOICE, "group/choice pr-2.5 pl-1.5")}
              >
                <Icon name="checkmark" size={14} className="invisible group-data-pressed/choice:visible" />
                {f.label}
              </Toggle>
            ))}
          </div>
        </PopoverContent>
      </Popover>

      <Popover handle={colorsPanel.handle} onOpenChange={colorsPanel.setOpen}>
        <PopoverContent side="top" sideOffset={8} className="w-auto">
          <PopoverTitle className="sr-only">Ink and paper</PopoverTitle>
          <ColorChoice label="Ink" value={preview.ink} theme={theme.ink} presets={INKS} onChange={(ink) => onPreview({ ink })} />
          <ColorChoice label="Paper" value={preview.paper} theme={theme.paper} presets={PAPERS} onChange={(paper) => onPreview({ paper })} />
          <div className="max-w-64">
            <ContrastNote colors={colors} inkChosen={!!preview.ink} />
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}

/** A small red dot on a color button: the ink and paper are hard to read together. */
function WarningDot() {
  return <span aria-hidden className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-destructive ring-1 ring-popover" />;
}

/** Your own words: previews follow as you type. Return keeps them and leaves the field, and its
 *  Clear goes back to font names. */
function TextField({ text, onText }: { text: string; onText: (text: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="relative min-w-0 flex-1">
      <Input
        ref={inputRef}
        value={text}
        placeholder="Type to preview…"
        aria-label="Preview text"
        onChange={(e) => onText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        // Bare in the bar, as the bar is its box.
        className="h-8 bg-transparent pr-8 pl-2 not-focus:[--line-rule:transparent]"
      />
      {text && (
        <Tip tip="Clear preview text">
          <button
            type="button"
            aria-label="Clear preview text"
            onClick={() => {
              onText("");
              inputRef.current?.focus();
            }}
            className="absolute top-1/2 right-1 flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-surface-hover hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Icon name="close" size={14} />
          </button>
        </Tip>
      )}
    </div>
  );
}

/**
 * The size: a select of the common sizes (and the size in use, when it's another), with
 * "Custom…" at the end, which turns the same field into a number field with up and down
 * steppers (previewSize.ts has its keys). Cmd+= and Cmd+- step through the common sizes
 * wherever the bar shows (the library list, Google Fonts and Adobe Fonts: App.tsx). The field is
 * as wide in both forms, so nothing beside it moves.
 */
function SizeField({ size, onSize }: { size: number; onSize: (size: number) => void }) {
  const [draft, setDraft] = useState<SizeDraft | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  /** Set as the field closes from the keyboard: focus goes back to the select. */
  const refocus = useRef(false);
  /** Set once the field has closed, so a late blur doesn't close it twice. */
  const closed = useRef(true);
  const editing = draft !== null;

  useEffect(() => {
    if (editing) {
      closed.current = false;
      inputRef.current?.focus();
      inputRef.current?.select();
    } else if (refocus.current) {
      refocus.current = false;
      triggerRef.current?.focus();
    }
  }, [editing]);

  // The size changed from elsewhere while the field is open (Cmd+= or Cmd+-): it shows the new one.
  useEffect(() => {
    setDraft((d) => (d && draftSize(d) !== size ? { ...d, text: String(size) } : d));
  }, [size]);

  const close = (to: number, focusSelect: boolean) => {
    if (closed.current) return;
    closed.current = true;
    refocus.current = focusSelect;
    onSize(to);
    setDraft(null);
  };
  const step = (d: SizeDraft, to: number) => {
    setDraft({ ...d, text: String(to) });
    onSize(to);
  };

  // Its name, with both shortcuts (Cmd+- and Cmd+=) after it.
  const sizeTip = (
    <>
      Preview size
      <TipShortcut shortcut={SMALLER} />
      <TipShortcut shortcut={BIGGER} />
    </>
  );

  if (draft) {
    const now = draftSize(draft);
    return (
      <div className="flex h-8 w-[4.75rem] shrink-0 items-center rounded pr-0.5 pl-2.5 ring-1 ring-ring/60 focus-within:ring-3 focus-within:ring-ring/50">
        <Tip tip="Preview size">
          <Toolbar.Input
            ref={inputRef}
            role="spinbutton"
            inputMode="numeric"
            aria-label="Preview size"
            aria-valuenow={now}
            aria-valuemin={MIN_SIZE}
            aria-valuemax={MAX_SIZE}
            aria-valuetext={sizeLabel(now)}
            value={draft.text}
            onChange={(e) => {
              const typed = typeSize(draft, e.target.value);
              setDraft(typed.draft);
              if (typed.apply !== undefined) onSize(typed.apply);
            }}
            onKeyDown={(e) => {
              // Cmd+= and Cmd+- go on to the window's shortcut (the field then shows the new size).
              if (sizeShortcut(e, IS_MAC)) return;
              const to = keyStep(now, e);
              if (to !== null) {
                e.preventDefault();
                // Home and End are the field's here, not the bar's.
                e.stopPropagation();
                step(draft, to);
              } else if (e.key === "Enter") {
                e.preventDefault();
                close(commitSize(draft), true);
              } else if (e.key === "Escape") {
                e.preventDefault();
                close(discardSize(draft), true);
              }
            }}
            onBlur={() => close(commitSize(draft), false)}
            className="w-7 min-w-0 bg-transparent text-xs tabular-nums outline-none"
          />
        </Tip>
        <span aria-hidden className="text-xs text-muted-foreground">
          px
        </span>
        {/* Pointer only (the arrow keys do the same): pressing them keeps focus in the field. */}
        <span className="ml-auto flex flex-col">
          <Stepper label="Bigger preview" icon="chevron--up" onStep={() => step(draft, buttonStep(now, 1))} />
          <Stepper label="Smaller preview" icon="chevron--down" onStep={() => step(draft, buttonStep(now, -1))} />
        </span>
      </div>
    );
  }

  return (
    <Select
      value={String(size)}
      onValueChange={(value) => {
        if (value === "custom") setDraft(openDraft(size));
        else if (typeof value === "string" && Number.isFinite(Number(value))) onSize(Number(value));
      }}
    >
      <Tip tip={sizeTip}>
        <Toolbar.Button
          ref={triggerRef}
          render={<SelectTrigger size="sm" />}
          aria-label="Preview size"
          aria-keyshortcuts={`${shortcutAria(SMALLER, IS_MAC)} ${shortcutAria(BIGGER, IS_MAC)}`}
          className="h-8 w-[4.75rem] shrink-0 rounded border-transparent bg-transparent pr-1 pl-2.5 text-xs text-muted-foreground not-focus:[--line-rule:transparent] hover:bg-foreground/5 hover:text-foreground data-popup-open:bg-foreground/5 data-popup-open:text-foreground dark:bg-transparent dark:hover:bg-foreground/5"
        >
          <span className="min-w-0 flex-1 text-left tabular-nums">{sizeLabel(size)}</span>
        </Toolbar.Button>
      </Tip>
      <SelectContent side="top" align="center" sideOffset={8} className="min-w-28">
        {sizeOptions(size).map((n) => (
          <SelectItem key={n} value={String(n)} className="tabular-nums">
            {sizeLabel(n)}
          </SelectItem>
        ))}
        <SelectSeparator />
        <SelectItem value="custom">Custom…</SelectItem>
      </SelectContent>
    </Select>
  );
}

function Stepper({ label, icon, onStep }: { label: string; icon: IconName; onStep: () => void }) {
  return (
    <Tip tip={label}>
      <button
        type="button"
        tabIndex={-1}
        aria-label={label}
        onPointerDown={(e) => e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onStep}
        className="flex h-3 w-4 items-center justify-center rounded-sm text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
      >
        <Icon name={icon} size={14} />
      </button>
    </Tip>
  );
}
