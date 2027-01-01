// For the tests that check colors: what a color token really is, worked out from the stylesheets
// the app loads (Unicron's tokens, then src/app-extension.css and src/tags/colors.css), for light
// or dark. The tokens point at each other, so the CSS text alone doesn't say.
import { readFileSync } from "node:fs";

export type Mode = "light" | "dark";
/** Channels and alpha from 0 to 1, as sRGB. */
export type Rgba = { r: number; g: number; b: number; a: number };

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
export const APP_CSS = read("./app-extension.css");
const SHEETS = [read("../node_modules/@unicron/tokens/dist/tokens.css"), APP_CSS, read("./tags/colors.css")];

const BLOCKS = SHEETS.flatMap((css) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selectors: selector.split(/,(?![^(]*\))/).map((s) => s.trim()),
    values: [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()] as const),
  })),
);

/** Every custom property on <html> in this mode, with the blocks for `extra` selectors over them. */
export function tokens(mode: Mode, extra: readonly string[] = []): Map<string, string> {
  const out = new Map<string, string>();
  const layers = [[":root", '[data-theme="fontface"]'], ...(mode === "dark" ? [[".dark"]] : []), ...extra.map((s) => [s])];
  for (const wanted of layers) {
    for (const { selectors, values } of BLOCKS) {
      if (selectors.some((s) => wanted.includes(s))) for (const [name, value] of values) out.set(name, value);
    }
  }
  return out;
}

/** The value of `name`, with every token it points at followed to the end. */
function flat(map: Map<string, string>, name: string): string {
  let value = map.get(name);
  if (value === undefined) throw new Error(`${name} isn't in the stylesheets`);
  for (let i = 0; /var\(/.test(value) && i < 20; i++) {
    value = value.replace(/var\((--[\w-]+)\)/g, (_, inner: string) => {
      const next = map.get(inner);
      if (next === undefined) throw new Error(`${name} points at ${inner}, which isn't in the stylesheets`);
      return next;
    });
  }
  return value;
}

function parse(value: string): Rgba {
  const hex = value.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { r: (n >> 16) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a: hex[2] ? parseInt(hex[2], 16) / 255 : 1 };
  }
  // Of the mixes, the app's own use sRGB, over a solid color or over nothing.
  const mix = value.match(/^color-mix\(in srgb, (#[0-9a-f]{6}) ([\d.]+)%, (#[0-9a-f]{6}|transparent)\)$/i);
  if (mix) {
    const top = { ...parse(mix[1]), a: Number(mix[2]) / 100 };
    return mix[3] === "transparent" ? top : over(top, parse(mix[3]));
  }
  throw new Error(`can't read the color ${value}`);
}

export const color = (map: Map<string, string>, name: string): Rgba => parse(flat(map, name));

/** `top` laid over a solid `back`. */
export function over(top: Rgba, back: Rgba): Rgba {
  const mix = (t: number, b: number) => top.a * t + (1 - top.a) * b;
  return { r: mix(top.r, back.r), g: mix(top.g, back.g), b: mix(top.b, back.b), a: 1 };
}

/** "#rrggbb" of a solid color. */
export const hex = ({ r, g, b }: Rgba): string => `#${[r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;
