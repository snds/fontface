// Run with `npm run test:ui`. The tag colors (tags/colors.css): one for every name the app stores,
// and how well each shows against what it's drawn on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contrastRatio } from "./previewStyle.ts";
import { color, hex, over, tokens } from "./theme.testkit.ts";

const rust = readFileSync(new URL("../src-tauri/src/tags/colors.rs", import.meta.url), "utf8");
const PALETTE = [...rust.match(/PALETTE: &\[&str\] =\s*&\[([^\]]*)\]/)![1].matchAll(/"(\w+)"/g)].map((m) => m[1]);

/** WCAG 1.4.11, for marks. */
const MARK = 3;

test("every stored tag color has a color in light and in dark", () => {
  assert.equal(PALETTE.length, 12);
  for (const mode of ["light", "dark"] as const) for (const name of PALETTE) color(tokens(mode), `--tag-${name}`);
});

test("tag colors show at 3:1 on every surface, but for a few of Unicron's on a selected row", () => {
  const misses = new Set<string>();
  for (const mode of ["light", "dark"] as const) {
    const map = tokens(mode);
    const selected = color(map, "--surface-selected");
    for (const surface of ["--surface-ground", "--surface-sunken", "--surface-raised"]) {
      const back = color(map, surface);
      for (const [where, paint] of [["", back], [", selected", over(selected, back)]] as const) {
        for (const name of PALETTE) {
          if (contrastRatio(hex(color(map, `--tag-${name}`)), hex(paint)) < MARK) misses.add(`${mode} ${name} on ${surface}${where}`);
        }
      }
    }
  }
  // Unicron's own values, at 2.5:1 to 2.8:1 on a selected row. The tag's name is always beside
  // them. When Unicron changes them this fails: take them off the list.
  assert.deepEqual([...misses].sort(), [
    "dark gray on --surface-ground, selected",
    "dark gray on --surface-raised, selected",
    "dark indigo on --surface-ground, selected",
    "dark indigo on --surface-raised, selected",
    "dark purple on --surface-ground, selected",
    "dark purple on --surface-raised, selected",
    "light gray on --surface-ground, selected",
    "light gray on --surface-raised, selected",
    "light gray on --surface-sunken, selected",
  ]);
});
