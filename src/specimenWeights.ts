import type { Axis, FontSummary } from "./api.ts";

/**
 * The Specimen tab's "Weights": a few of the family's weights side by side, lightest first. Pure,
 * so `npm run test:ui` covers it.
 */

/** At most this many lines. */
export const MAX_WEIGHTS = 4;

/** One line: a style of the family, and for a variable one the weight to set it at. */
export interface WeightLine<F> {
  face: F;
  name: string;
  /** The weight axis's value, when the line is an instance of a variable style. */
  wght?: number;
}

interface FaceLike {
  key: string;
  style: string;
  primary: Pick<FontSummary, "weight" | "width" | "italic" | "variable">;
}

const NAMES: readonly [number, string][] = [
  [100, "Thin"],
  [200, "Extra Light"],
  [300, "Light"],
  [400, "Regular"],
  [500, "Medium"],
  [600, "Semibold"],
  [700, "Bold"],
  [800, "Extra Bold"],
  [900, "Black"],
];

/** `count` of `items`, evenly spread, with the first and the last. */
export function spread<T>(items: readonly T[], count: number): T[] {
  if (items.length <= count) return [...items];
  return Array.from({ length: count }, (_, i) => items[Math.round((i * (items.length - 1)) / (count - 1))]);
}

/**
 * The lines for the chosen style: the styles that share its width and slant, one per weight, with
 * the chosen style for its own weight; or, where that's a single variable style, weights along its
 * axis. None when there's only one weight to show.
 */
export function weightLines<F extends FaceLike>(faces: readonly F[], chosen: F, axes: readonly Pick<Axis, "tag" | "min" | "max">[] = []): WeightLine<F>[] {
  const axis = chosen.primary.variable ? axes.find((a) => a.tag === "wght") : undefined;
  if (axis) {
    const inRange = NAMES.filter(([w]) => w >= axis.min && w <= axis.max);
    return inRange.length > 1 ? spread(inRange, MAX_WEIGHTS).map(([wght, name]) => ({ face: chosen, name, wght })) : [];
  }
  const byWeight = new Map<number, F>();
  for (const f of faces) {
    if (f.primary.variable || f.primary.width !== chosen.primary.width || f.primary.italic !== chosen.primary.italic) continue;
    if (!byWeight.has(f.primary.weight) || f.key === chosen.key) byWeight.set(f.primary.weight, f);
  }
  if (byWeight.size < 2) return [];
  const sorted = [...byWeight].sort(([a], [b]) => a - b).map(([, f]) => f);
  return spread(sorted, MAX_WEIGHTS).map((face) => ({ face, name: face.style }));
}
