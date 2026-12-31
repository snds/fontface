import { useId } from "react";
import { cn } from "@/lib/utils";

/*
 * A brand-free mark for a source that is an online service: one or two letters ("G" for Google
 * Fonts, "A" for Adobe Fonts; two only to tell apart sources that start with the same letter) in a
 * rounded square, drawn in the app's own type (IBM Plex Sans) on the 24-unit grid Material Symbols
 * uses, with the same 2-unit stroke as the outlined icons around it, in the text color. No
 * company's logo: plain letters name the service without borrowing its mark.
 *
 * Filled (selected, on or pressed, like a filled icon), the square is solid and the letters are cut
 * out of it with a mask, not painted in a color: whatever is behind shows through them, a
 * see-through window too.
 */

/** IBM Plex Sans' cap height, as a share of the font size: the letters' baseline is placed so their
 *  capitals sit in the middle of the square. */
const CAP_HEIGHT = 0.698;
const LETTER_SIZE = 11;
/** Two letters share the 14 units inside the stroke: at 8 a wide pair such as "MW" still fits. */
const TWO_LETTER_SIZE = 8;

interface MonogramProps {
  /** 1 or 2 characters. */
  letters: string;
  /** The box it sits in, as for an <Icon>. */
  size?: number;
  fill?: boolean;
  /** What screen readers call it. Leave it out when the name shows next to it: it's then decorative. */
  label?: string;
  className?: string;
}

/** Letters in a rounded square, at the size of an <Icon>. */
export function Monogram({ letters, size = 18, fill = false, label, className }: MonogramProps) {
  const maskId = useId();
  const letterSize = letters.length > 1 ? TWO_LETTER_SIZE : LETTER_SIZE;
  const text = (color: string) => (
    <text
      x={12}
      y={12 + (letterSize * CAP_HEIGHT) / 2}
      textAnchor="middle"
      fill={color}
      fontSize={letterSize}
      fontWeight={600}
      style={{ fontFamily: "var(--font-sans)" }}
    >
      {letters}
    </text>
  );
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable={false}
      className={cn("shrink-0", className)}
      data-slot="icon"
    >
      {fill ? (
        <>
          {/* White keeps the square, black cuts the letters out. */}
          <mask id={maskId}>
            <rect width={24} height={24} fill="white" />
            {text("black")}
          </mask>
          <rect x={4} y={4} width={16} height={16} rx={3.5} fill="currentColor" stroke="currentColor" strokeWidth={2} mask={`url(#${maskId})`} />
        </>
      ) : (
        <>
          <rect x={4} y={4} width={16} height={16} rx={3.5} fill="none" stroke="currentColor" strokeWidth={2} />
          {text("currentColor")}
        </>
      )}
    </svg>
  );
}
