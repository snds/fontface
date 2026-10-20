// Run with `npm run test:ui`. The Monogram's letters, its filled look and its mask ids
// (components/Monogram.tsx), from the markup React renders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

// Node runs .ts files but not .tsx: compile the component with TypeScript as it loads, and point
// the app's "@/" paths (tsconfig.json) at src/.
registerHooks({
  resolve(specifier, context, next) {
    if (!specifier.startsWith("@/")) return next(specifier, context);
    const base = new URL(specifier.slice(2), import.meta.url).href;
    const url = [".ts", ".tsx"].map((ext) => base + ext).find((u) => existsSync(new URL(u)));
    return url ? { url, shortCircuit: true } : next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith(".tsx")) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});
const { Monogram } = await import("./components/Monogram.tsx");

const render = (props: Parameters<typeof Monogram>[0]) => renderToStaticMarkup(createElement(Monogram, props));
const attr = (markup: string, tag: string, name: string) => markup.match(new RegExp(`<${tag}\\b[^>]*\\b${name}="([^"]*)"`))?.[1];
/** IBM Plex Sans SemiBold's cap height, and the ink width of "MW", its widest common pair of
 *  capitals, as shares of the font size. */
const CAP_HEIGHT = 0.698;
const WIDE_PAIR = 1.657;
/** Inside the square's 2-unit stroke: 16 units less a unit each side. */
const INSIDE = 14;

/** Where the letters' capitals sit: their middle is the square's middle (12) at every size. */
function letterBox(markup: string) {
  const fontSize = Number(attr(markup, "text", "font-size"));
  const middle = Number(attr(markup, "text", "y")) - (fontSize * CAP_HEIGHT) / 2;
  return { fontSize, x: Number(attr(markup, "text", "x")), middle, anchor: attr(markup, "text", "text-anchor") };
}

test("one letter, 11 units tall, its capitals in the middle of the square", () => {
  const markup = render({ letters: "G" });
  assert.match(markup, /<text\b[^>]*>G<\/text>/);
  const box = letterBox(markup);
  assert.equal(box.fontSize, 11);
  assert.equal(box.x, 12);
  assert.equal(box.anchor, "middle");
  assert.ok(Math.abs(box.middle - 12) < 1e-9, `capitals centred: ${box.middle}`);
});

test("two letters are smaller, so a wide pair fits inside the stroke, and stay centred", () => {
  const markup = render({ letters: "GA" });
  assert.match(markup, /<text\b[^>]*>GA<\/text>/);
  const box = letterBox(markup);
  assert.ok(box.fontSize < 11);
  assert.ok(box.fontSize * WIDE_PAIR <= INSIDE, `"MW" is ${box.fontSize * WIDE_PAIR} units wide`);
  assert.equal(box.x, 12);
  assert.equal(box.anchor, "middle");
  assert.ok(Math.abs(box.middle - 12) < 1e-9, `capitals centred: ${box.middle}`);
});

test("outlined by default: the square's stroke and the letters in the text color, no mask", () => {
  const markup = render({ letters: "A" });
  assert.doesNotMatch(markup, /<mask\b/);
  assert.equal(attr(markup, "rect", "fill"), "none");
  assert.equal(attr(markup, "rect", "stroke"), "currentColor");
  assert.equal(attr(markup, "rect", "stroke-width"), "2");
  assert.equal(attr(markup, "text", "fill"), "currentColor");
});

test("filled: a solid square in the text color, the letters cut out by a mask, with no color of their own", () => {
  const markup = render({ letters: "G", fill: true });
  const mask = markup.match(/<mask id="([^"]+)">(.*?)<\/mask>/);
  assert.ok(mask, "a mask");
  const [whole, id, inside] = mask;
  // In the mask, black is the cut: the letters are only there.
  assert.match(inside, /<text\b[^>]*fill="black"[^>]*>G<\/text>/);
  const drawn = markup.replace(whole, "");
  assert.doesNotMatch(drawn, /<text\b/, "no letters painted over the square");
  assert.equal(attr(drawn, "rect", "mask"), `url(#${id})`);
  assert.equal(attr(drawn, "rect", "fill"), "currentColor");
  // Whatever is behind shows through the letters: nothing drawn has a fixed color.
  for (const [, , value] of drawn.matchAll(/\b(fill|stroke|color)="([^"]*)"/g)) assert.ok(value === "currentColor" || value === "none", value);
  assert.doesNotMatch(drawn, /style="[^"]*color/);
});

test("each Monogram has its own mask id, and its square uses that one", () => {
  const markup = renderToStaticMarkup(
    createElement(Fragment, null, createElement(Monogram, { letters: "G", fill: true }), createElement(Monogram, { letters: "A", fill: true })),
  );
  const ids = [...markup.matchAll(/<mask id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, 2);
  assert.notEqual(ids[0], ids[1]);
  assert.deepEqual([...markup.matchAll(/mask="url\(#([^)]+)\)"/g)].map((m) => m[1]), ids);
});

test("decorative next to its name; a label makes it an image screen readers name", () => {
  const plain = render({ letters: "G" });
  assert.equal(attr(plain, "svg", "aria-hidden"), "true");
  assert.equal(attr(plain, "svg", "focusable"), "false");
  assert.equal(attr(plain, "svg", "data-slot"), "icon");
  assert.equal(attr(plain, "svg", "role"), undefined);
  const labelled = render({ letters: "G", label: "Google Fonts" });
  assert.equal(attr(labelled, "svg", "role"), "img");
  assert.equal(attr(labelled, "svg", "aria-label"), "Google Fonts");
  assert.equal(attr(labelled, "svg", "aria-hidden"), undefined);
  assert.equal(attr(labelled, "svg", "data-slot"), "icon");
});
