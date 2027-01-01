import { useId, useRef } from "react";
import { RadioGroup, RadioGroupItem } from "@unicron/ui/radio-group";
import { SegmentedToggle, SegmentedToggleItem } from "@unicron/ui/segmented-toggle";
import { cn } from "@/lib/utils";
import { shortcutAria, type ShortcutSpec } from "@/tips";
import { Tip } from "./Tip";
import { IS_MAC } from "./TitleBar";

/** One choice. */
export interface ChoiceOption<T extends string> {
  value: T;
  /** What it shows: words, an icon with words, or an icon alone (then give `tip`). */
  label: React.ReactNode;
  /** Shows only with the "list" look, under the label. */
  description?: React.ReactNode;
  /** Only for an option that shows no words (an icon alone): its name, a few words ("Align
   *  left"). It's the option's tooltip and its name for screen readers. An option with words
   *  has no tooltip (components/Tip.tsx). */
  tip?: string;
  /** The key that picks it from anywhere ("Mod+1"): on aria-keyshortcuts, and after the tip. */
  shortcut?: ShortcutSpec;
}

interface Props<T extends string> {
  /** The group's name for screen readers. Leave it out when `labelledBy` names it. */
  label?: string;
  /** Id of a visible element that names the group (e.g. a settings row's label). */
  labelledBy?: string;
  /** Id of an element that describes the group. */
  describedBy?: string;
  value: T;
  options: readonly ChoiceOption<T>[];
  onChange: (value: T) => void;
  /** "segments": Unicron's segmented toggle. "chips": separate rounded pills. "list": Unicron's
   *  radios, one line per choice, with a description under its words. */
  look?: "segments" | "chips" | "list";
  /** While the choice can't be changed: every option is greyed out, but keeps focus. If why
   *  matters, say it in the visible text beside it (a settings row's description). */
  disabled?: boolean;
}

/**
 * A single-choice control (WAI-ARIA radio group): one tab stop, arrow keys move the choice.
 * Only an option with no words of its own (`tip`) has a tooltip.
 */
export function ChoiceGroup<T extends string>(props: Props<T>) {
  const { look = "segments" } = props;
  return look === "chips" ? <Chips {...props} /> : look === "list" ? <List {...props} /> : <Segments {...props} />;
}

/** The option's shortcut for screen readers. */
const keyShortcuts = (o: ChoiceOption<string>) => (o.shortcut === undefined ? undefined : shortcutAria(o.shortcut, IS_MAC));

/** An icon-only option in its tooltip, its name. An option with words has none. */
function tipped(o: ChoiceOption<string>, option: React.ReactElement) {
  return o.tip ? (
    <Tip key={o.value} tip={o.tip} shortcut={o.shortcut}>
      {option}
    </Tip>
  ) : (
    option
  );
}

/** As wide as its words in the chosen (medium) weight, chosen or not, so picking one never moves
 *  what's beside the group. */
function SteadyWords({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-grid justify-items-center">
      <span className="col-start-1 row-start-1">{children}</span>
      <span aria-hidden className="type-ui-emphasis invisible col-start-1 row-start-1">
        {children}
      </span>
    </span>
  );
}

function Segments<T extends string>({ label, labelledBy, describedBy, value, options, onChange, disabled }: Props<T>) {
  return (
    <div className={cn("flex shrink-0", disabled && "opacity-50")}>
      <SegmentedToggle
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-disabled={disabled || undefined}
        // Read-only rather than disabled while it can't change: it keeps focus.
        readOnly={disabled}
        size="sm"
        value={value}
        onValueChange={(v) => onChange(v as T)}
      >
        {options.map((o) =>
          tipped(
            o,
            <SegmentedToggleItem key={o.value} value={o.value} aria-label={o.tip} aria-keyshortcuts={keyShortcuts(o)}>
              <SteadyWords>{o.label}</SteadyWords>
            </SegmentedToggleItem>,
          ),
        )}
      </SegmentedToggle>
    </div>
  );
}

function List<T extends string>({ label, labelledBy, describedBy, value, options, onChange, disabled }: Props<T>) {
  const base = useId();
  return (
    <div className={cn(disabled && "opacity-50")}>
      <RadioGroup
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-disabled={disabled || undefined}
        // Read-only rather than disabled while it can't change: it keeps focus.
        readOnly={disabled}
        value={value}
        onValueChange={(v) => onChange(v as T)}
      >
        {options.map((o, i) => {
          const id = `${base}-${i}`;
          return (
            // The whole line takes the press.
            <label key={o.value} className="flex items-start gap-2.5">
              <span className="flex h-5 shrink-0 items-center">
                <RadioGroupItem
                  value={o.value}
                  aria-labelledby={`${id}-label`}
                  aria-describedby={o.description ? `${id}-desc` : undefined}
                  aria-keyshortcuts={keyShortcuts(o)}
                />
              </span>
              <span className="flex min-w-0 flex-col">
                <span id={`${id}-label`} className="type-ui">
                  {o.label}
                </span>
                {o.description && (
                  <span id={`${id}-desc`} className="type-caption text-text-label">
                    {o.description}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </RadioGroup>
    </div>
  );
}

/** Ours: Unicron's filter chips turn on and off one by one. */
function Chips<T extends string>({ label, labelledBy, describedBy, value, options, onChange, disabled = false }: Props<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = Math.max(0, options.findIndex((o) => o.value === value));
  const move = (to: number) => {
    if (disabled) return;
    const i = (to + options.length) % options.length;
    onChange(options[i].value);
    refs.current[i]?.focus();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const keys: Record<string, () => void> = {
      ArrowRight: () => move(current + 1),
      ArrowDown: () => move(current + 1),
      ArrowLeft: () => move(current - 1),
      ArrowUp: () => move(current - 1),
      Home: () => move(0),
      End: () => move(options.length - 1),
    };
    const action = keys[e.key];
    if (action) {
      e.preventDefault();
      action();
    }
  };
  return (
    <div
      role="radiogroup"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-disabled={disabled || undefined}
      onKeyDown={onKeyDown}
      className="flex shrink-0 flex-wrap gap-2"
    >
      {options.map((o, i) => {
        const checked = i === current;
        return tipped(
          o,
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="radio"
            aria-checked={checked}
            aria-label={o.tip}
            aria-keyshortcuts={keyShortcuts(o)}
            tabIndex={checked ? 0 : -1}
            aria-disabled={disabled || undefined}
            onClick={() => !disabled && onChange(o.value)}
            className={cn(
              "h-7 rounded-full border px-3 whitespace-nowrap aria-disabled:opacity-50",
              checked ? "type-ui-emphasis border-transparent bg-surface-selected text-text-body" : "type-ui text-text-secondary hover:bg-surface-hover",
            )}
          >
            <SteadyWords>{o.label}</SteadyWords>
          </button>,
        );
      })}
    </div>
  );
}
