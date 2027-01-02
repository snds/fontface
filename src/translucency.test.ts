// Run with `npm run test:ui`. The see-through window: its words, when it's greyed out
// (translucency.ts), and whether its tints keep text readable (src/app-extension.css).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { TranslucencyState } from "./api.ts";
import {
  platformOf,
  translucencyDescription,
  translucencyDisabledReason,
  translucencyShown,
  TRANSLUCENCY_OPTIONS,
  type Platform,
} from "./translucency.ts";
import { contrastRatio, luminance, THEME_COLORS } from "./previewStyle.ts";
import { APP_CSS, color, hex, over, tokens, type Mode, type Rgba } from "./theme.testkit.ts";

const t = (over: Partial<TranslucencyState> = {}): TranslucencyState => ({
  look: null,
  window: false,
  reduced: false,
  unsupported: false,
  nextLaunch: false,
  ...over,
});
const PLATFORMS: Platform[] = ["mac", "windows", "linux"];

test("each system is told apart from the web view's user agent", () => {
  assert.equal(platformOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15"), "mac");
  assert.equal(platformOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/130.0"), "windows");
  assert.equal(platformOf("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15"), "linux");
});

test("Linux says why it starts off, in plain words", () => {
  const linux = translucencyDescription("linux", t());
  assert.match(linux, /Linux has no standard blur/);
  assert.match(linux, /starts off/);
  for (const p of ["mac", "windows"] as const) {
    assert.match(translucencyDescription(p, t()), /so text keeps its contrast/, p);
    assert.doesNotMatch(translucencyDescription(p, t()), /starts off/, p);
  }
});

test("turned on after a solid window was made, it says to open Fontface again", () => {
  assert.match(translucencyDescription("linux", t({ nextLaunch: true })), /Open Fontface again to see it\.$/);
  assert.match(translucencyDescription("windows", t({ nextLaunch: true })), /Open Fontface again to see it\.$/);
  assert.doesNotMatch(translucencyDescription("mac", t({ look: "blur" })), /again/);
});

test("the system's reduce-transparency choice greys the choice out and says where it is", () => {
  assert.equal(translucencyDisabledReason("mac", t({ look: "blur", window: true })), false);
  assert.match(translucencyDisabledReason("mac", t({ reduced: true })) || "", /System Settings › Accessibility › Display/);
  assert.match(translucencyDisabledReason("windows", t({ reduced: true })) || "", /Transparency effects are off/);
  assert.match(translucencyDisabledReason("linux", t({ reduced: true })) || "", /reduce transparency/);
  assert.match(translucencyDisabledReason("windows", t({ unsupported: true })) || "", /^Needs Windows 11/);
  // Greyed out, the setting's description says why: there's no tooltip to say it.
  for (const p of PLATFORMS) {
    const why = translucencyDisabledReason(p, t({ reduced: true })) || "";
    assert.match(why, /\.$/, `${p}: a whole sentence, as visible text`);
    assert.ok(translucencyDescription(p, t({ reduced: true })).endsWith(` ${why}`), p);
    assert.doesNotMatch(translucencyDescription(p, t()), /stays solid\.$/, `${p}: only while it's greyed out`);
  }
});

test("the choice shows Off while the system rules it out", () => {
  assert.equal(translucencyShown("window", t({ look: "blur", window: true })), "window");
  assert.equal(translucencyShown("sidebar", t({ nextLaunch: true })), "sidebar", "chosen, waiting for the next launch");
  assert.equal(translucencyShown("window", t({ reduced: true })), "off");
  assert.equal(translucencyShown("sidebar", t({ unsupported: true })), "off");
});

test("three choices, whose words say what they do, so no tooltips", () => {
  assert.deepEqual(
    TRANSLUCENCY_OPTIONS.map((o) => [o.value, o.label]),
    [
      ["off", "Off"],
      ["sidebar", "Sidebar"],
      ["window", "Whole window"],
    ],
  );
  assert.ok(TRANSLUCENCY_OPTIONS.every((o) => !("tip" in o)));
});

test("index.html and the page keep the same first-paint key and states", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const page = readFileSync(new URL("./settings/translucent.ts", import.meta.url), "utf8");
  assert.match(html, /localStorage\.getItem\("fontface\.translucent"\)/);
  assert.match(page, /const KEY = "fontface\.translucent";/);
  assert.match(html, /shown\[0\] === "blur" \|\| shown\[0\] === "plain"/);
  assert.match(html, /shown\[1\] === "window"/);
  assert.match(page, /"\+window"/);
});

test("both Rust and the page start off on Linux only", () => {
  const rust = readFileSync(new URL("../src-tauri/src/settings.rs", import.meta.url), "utf8");
  assert.match(rust, /TRANSLUCENCY_BY_DEFAULT: Translucency = if cfg!\(target_os = "linux"\) \{ Translucency::Off \} else \{ Translucency::Window \};/);
  const page = readFileSync(new URL("./translucency.ts", import.meta.url), "utf8");
  assert.match(page, /TRANSLUCENCY_BY_DEFAULT: TranslucencySetting = PLATFORM === "linux" \? "off" : "window";/);
});

// ---------------------------------------------------------------------------------- contrast

// The tints in src/app-extension.css, checked against the worst desktop each look can sit on: with
// "plain" (Linux) the raw desktop, so pure black under the light theme and pure white under the
// dark one. With "blur" the OS's own material sits between the desktop and the page, so the
// worst is that material over a black or white desktop. These are cautious guesses at it
// (macOS's sidebar material and Windows 11's Mica are lighter than this in light mode and darker
// in dark mode), so the real window should do better than what's checked here.
// On a Mac, tools/glass/measure-macos-backdrop.swift measures the real thing (tools/glass/README.md).
const WORST_BACKDROP = {
  light: { blur: 0x99 / 255, plain: 0 },
  dark: { blur: 0x73 / 255, plain: 1 },
} as const;

/** WCAG AA for body text, and AAA for the main text colors. */
const FAINT_TEXT = 4.5;
const MAIN_TEXT = 7;

const gray = (v: number): Rgba => ({ r: v, g: v, b: v, a: 1 });
const ratio = (a: Rgba, b: Rgba) => contrastRatio(hex(a), hex(b));

/** The colors in the see-through window: `<html>`'s, then the sidebar's and the content's own. */
function seeThrough(mode: Mode, look: "blur" | "plain") {
  const html = [`[data-translucent="${look}"]`, `[data-translucent="${look}"][data-translucent-window]`];
  const sidebar = tokens(mode, [...html, "[data-translucent] aside"]);
  const content = tokens(mode, html);
  const back = gray(WORST_BACKDROP[mode][look]);
  const sidebarPaint = over(color(sidebar, "--sidebar"), back);
  const pane = over(color(content, "--pane"), back);
  return { sidebar, content, sidebarPaint, pane };
}

test("faint text stays at WCAG AA, and main text at AAA, wherever the desktop shows through", () => {
  for (const mode of ["light", "dark"] as const) {
    for (const look of ["blur", "plain"] as const) {
      const { sidebar, content, sidebarPaint, pane } = seeThrough(mode, look);
      const where = `${mode}, ${look}`;
      const check = (place: string, map: Map<string, string>, text: string, back: Rgba, floor: number) => {
        const r = ratio(color(map, text), back);
        assert.ok(r >= floor, `${where}: ${text} on the ${place} is ${r.toFixed(2)}:1`);
      };
      const selectedRow = over(color(sidebar, "--sidebar-accent"), sidebarPaint);
      const selectedInPane = over(color(content, "--surface-selected"), pane);
      check("sidebar", sidebar, "--muted-foreground", sidebarPaint, FAINT_TEXT);
      check("selected sidebar row", sidebar, "--muted-foreground-on-fill", selectedRow, FAINT_TEXT);
      check("font lists and pages", content, "--muted-foreground", pane, FAINT_TEXT);
      check("selected font row", content, "--muted-foreground-on-fill", selectedInPane, FAINT_TEXT);
      check("sidebar", sidebar, "--sidebar-foreground", sidebarPaint, MAIN_TEXT);
      check("selected sidebar row", sidebar, "--sidebar-accent-foreground", selectedRow, MAIN_TEXT);
      check("font lists and pages", content, "--foreground", pane, MAIN_TEXT);
    }
  }
});

test("the frosted menus stay readable over the see-through window", () => {
  // The menu's blur softens the page behind it, not the desktop, so at worst it's the frost over a
  // tinted surface over the worst desktop.
  for (const mode of ["light", "dark"] as const) {
    for (const look of ["blur", "plain"] as const) {
      const { sidebarPaint, pane } = seeThrough(mode, look);
      const map = tokens(mode);
      for (const [place, behind] of [["sidebar", sidebarPaint], ["content", pane]] as const) {
        const menu = over(color(map, "--surface-popover-frost"), behind);
        const row = over(color(map, "--surface-quiet"), menu);
        for (const [text, back, floor] of [
          ["--text-body", menu, MAIN_TEXT],
          ["--text-body", row, MAIN_TEXT],
          ["--text-label", menu, FAINT_TEXT],
          ["--critical-text", menu, FAINT_TEXT],
        ] as const) {
          const r = ratio(color(map, text), back);
          assert.ok(r >= floor, `${mode}, ${look}: ${text} on a menu over the ${place} is ${r.toFixed(2)}:1`);
        }
      }
    }
  }
});

test("menus turn solid while anything asks for less transparency", () => {
  for (const mode of ["light", "dark"] as const) {
    assert.equal(color(tokens(mode, ["[data-reduce-transparency]"]), "--surface-popover-frost").a, 1, mode);
    assert.ok(color(tokens(mode), "--surface-popover-frost").a < 1, `${mode}: frosted otherwise`);
  }
  const page = readFileSync(new URL("./settings/translucent.ts", import.meta.url), "utf8");
  assert.match(page, /toggleAttribute\("data-reduce-transparency", current\.reduced\)/);
});

test("the solid window's text holds the same floors", () => {
  for (const mode of ["light", "dark"] as const) {
    const map = tokens(mode);
    for (const [text, surface, floor] of [
      ["--muted-foreground", "--surface-ground", FAINT_TEXT],
      ["--muted-foreground", "--sidebar", FAINT_TEXT],
      ["--foreground", "--surface-ground", MAIN_TEXT],
      ["--sidebar-foreground", "--sidebar", MAIN_TEXT],
    ] as const) {
      const r = ratio(color(map, text), color(map, surface));
      assert.ok(r >= floor, `${mode}: ${text} on ${surface} is ${r.toFixed(2)}:1`);
    }
  }
});

test("the see-through font lists stay within the surfaces preview colors are checked against", () => {
  // previewStyle.ts warns about an ink that's hard to read on the theme's surfaces. The pane,
  // even at its worst, must look like one of them, so those warnings still hold.
  for (const mode of ["light", "dark"] as const) {
    const surfaces = THEME_COLORS[mode].surfaces.map(luminance);
    const [lo, hi] = [Math.min(...surfaces), Math.max(...surfaces)];
    for (const look of ["blur", "plain"] as const) {
      const pane = hex(seeThrough(mode, look).pane);
      assert.ok(luminance(pane) >= lo && luminance(pane) <= hi, `${mode}, ${look}: the pane at worst is ${pane}`);
    }
  }
});

test("the sidebar's faint text gets stronger where the desktop shows through, and stays fainter than its main text", () => {
  assert.ok(APP_CSS.includes("[data-translucent] aside {"));
  for (const mode of ["light", "dark"] as const) {
    const { sidebar, sidebarPaint } = seeThrough(mode, "blur");
    const on = (map: Map<string, string>, name: string) => ratio(color(map, name), sidebarPaint);
    assert.ok(on(sidebar, "--muted-foreground") > on(tokens(mode), "--muted-foreground"), mode);
    assert.ok(on(sidebar, "--muted-foreground") < on(sidebar, "--sidebar-foreground"), mode);
  }
  assert.equal(tokens("light").get("--muted-foreground"), "var(--text-label)");
});
