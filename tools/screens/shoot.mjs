#!/usr/bin/env node
/**
 * Baseline screenshots of Fontface's main screens, the same every run, to compare one commit's
 * look with another's. See README.md.
 *
 *     node tools/screens/shoot.mjs [--root <dir>] [--label <name>] [--only <pattern>]
 *
 * --root   the checkout to shoot (default: this one). Another worktree works, say one of an
 *          older commit; it needs its node_modules (a link to this checkout's will do).
 * --label  the output folder's name (default: the root's short commit, plus "-dirty" when it
 *          has uncommitted changes). Shots go to tools/screens/out/<label>/.
 * --only   shoot only the shots whose names match this regular expression ("settings",
 *          "dark-window", "^library-").
 *
 * It builds the root's app with a stand-in back end (mock.ts), opens it in a headless Chromium
 * (browser.mjs) at 1280 × 800 and twice the pixels, and takes each screen in light and dark,
 * with each translucency choice. Files are named <screen>-<theme>-<translucency>.png; index.html
 * in the same folder shows them all.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OWN_ROOT = path.resolve(HERE, "../..");
const ORIGIN = "http://fontface.localhost";
const WIDTH = 1280;
const HEIGHT = 800;
const SCALE = 2;

const THEMES = ["light", "dark"];
const TRANSLUCENCY = ["off", "sidebar", "window"];

// ------------------------------------------------------------------------------- arguments

function parseArgs(argv) {
  const opts = { root: OWN_ROOT, label: null, only: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) fail(`${arg} needs a value.`);
      return v;
    };
    if (arg === "--root") opts.root = path.resolve(value());
    else if (arg === "--label") opts.label = value();
    else if (arg === "--only") opts.only = new RegExp(value());
    else if (arg === "--help" || arg === "-h") {
      console.log("node tools/screens/shoot.mjs [--root <dir>] [--label <name>] [--only <pattern>]");
      process.exit(0);
    } else fail(`Unknown option ${arg}. Try --help.`);
  }
  return opts;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** The root's short commit, and "-dirty" when tracked files have changed since. */
function commitLabel(root) {
  const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
  try {
    const sha = git("rev-parse", "--short", "HEAD");
    return git("status", "--porcelain", "--untracked-files=no") ? `${sha}-dirty` : sha;
  } catch {
    fail(`${root} isn't a git checkout, so there's no commit to name the shots after. Pass --label.`);
  }
}

// ----------------------------------------------------------------------------------- build

/** Builds the root's app into `outDir` as one script (app.js) and one stylesheet (app.css), with
 *  mock.ts running first. */
async function buildApp(root, outDir) {
  // This checkout's Vite and plugins build any root, so an older commit is built the same way.
  const { build } = await import("vite");
  const { default: react } = await import("@vitejs/plugin-react");
  const { default: tailwindcss } = await import("@tailwindcss/vite");
  const ENTRY = "\0fontface-screens-entry";
  const entry = {
    name: "fontface-screens-entry",
    resolveId: (id) => (id === ENTRY ? ENTRY : null),
    load: (id) =>
      id === ENTRY ? `import ${JSON.stringify(path.join(HERE, "mock.ts"))};\nimport ${JSON.stringify(path.join(root, "src/main.tsx"))};\n` : null,
  };
  await build({
    configFile: false,
    root,
    base: "./",
    mode: "production",
    logLevel: "warn",
    publicDir: false,
    plugins: [entry, react(), tailwindcss()],
    resolve: { alias: { "@": path.join(root, "src") } },
    build: {
      outDir,
      emptyOutDir: true,
      sourcemap: false,
      minify: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: Infinity,
      cssCodeSplit: false,
      modulePreload: false,
      rollupOptions: {
        input: ENTRY,
        output: {
          format: "iife",
          inlineDynamicImports: true,
          entryFileNames: "app.js",
          assetFileNames: (asset) => (asset.names?.[0] ?? asset.name ?? "").endsWith(".css") ? "app.css" : "[name][extname]",
        },
      },
    },
  });
}

// ----------------------------------------------------------------------------------- serving

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".ttc": "font/collection",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
const typeOf = (file) => TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";

/** Only fonts that come with the system are served from outside the checkout. */
const SYSTEM_FONT_DIRS = ["/System/Library/Fonts/", "/Library/Fonts/"];

/** Answers the page's requests: the page, the build, and font files by the source mock.ts names
 *  ("dep:<path in node_modules>" or "sys:<a system font file>"). */
function server(root, buildDir, missingFonts) {
  const read = (file) => (fs.existsSync(file) && fs.statSync(file).isFile() ? { type: typeOf(file), body: fs.readFileSync(file) } : null);
  const inside = (dir, rel) => {
    const file = path.resolve(dir, rel);
    return file.startsWith(dir + path.sep) ? file : null;
  };
  return (url) => {
    const { origin, pathname } = new URL(url);
    if (origin !== ORIGIN) return null;
    if (pathname === "/") return read(path.join(HERE, "page.html"));
    if (pathname.startsWith("/font/")) {
      const source = decodeURIComponent(pathname.slice("/font/".length));
      let file = null;
      if (source.startsWith("dep:")) {
        const rel = source.slice(4);
        file = [root, OWN_ROOT].map((r) => inside(path.join(r, "node_modules"), rel)).find((f) => f && fs.existsSync(f)) ?? null;
      } else if (source.startsWith("sys:")) {
        const abs = path.resolve(source.slice(4));
        if (SYSTEM_FONT_DIRS.some((d) => abs.startsWith(d))) file = abs;
      }
      const found = file && read(file);
      if (!found) missingFonts.add(source);
      return found;
    }
    const file = inside(buildDir, decodeURIComponent(pathname.slice(1)));
    return file && read(file);
  };
}

// ------------------------------------------------------------------------------- the screens

/** Waits until `expression` (run in the page) is truthy, or fails after `ms`. */
async function waitFor(page, expression, what, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    if (await page.eval(`!!(${expression})`)) return;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** The middle of the smallest visible element matching `selector` whose aria-label or text
 *  has `text` in it (an icon's name comes first in a menu item's text), or is `text` exactly. */
async function find(page, selector, text, { exact = false } = {}) {
  const box = await page.eval(`(() => {
    const text = ${JSON.stringify(text ?? "")};
    const exact = ${exact};
    const all = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((e) => {
      const r = e.getBoundingClientRect();
      // Not hidden, and not a screen-reader-only label (1 px).
      if (r.width < 4 || r.height < 4) return false;
      const label = e.getAttribute("aria-label") ?? "";
      const content = (e.textContent ?? "").trim();
      return !text || (exact ? label === text || content === text : label.includes(text) || content.includes(text));
    });
    all.sort((a, b) => a.getBoundingClientRect().width * a.getBoundingClientRect().height - b.getBoundingClientRect().width * b.getBoundingClientRect().height);
    const r = all[0]?.getBoundingClientRect();
    return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2, left: r.x, top: r.y } : null;
  })()`);
  if (!box) throw new Error(`Couldn't find ${selector}${text ? ` "${text}"` : ""}`);
  return box;
}

/** Fonts loaded, previews drawn, and nothing in the page changing for a moment. */
async function settle(page) {
  return page.eval(`(async () => {
    const end = performance.now() + 8000;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    await document.fonts.ready;
    while (document.querySelector(".preview-loading") && performance.now() < end) await sleep(50);
    await new Promise((resolve) => {
      let quiet;
      const done = () => {
        observer.disconnect();
        resolve();
      };
      const observer = new MutationObserver(() => {
        clearTimeout(quiet);
        quiet = setTimeout(done, 300);
      });
      observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      quiet = setTimeout(done, 300);
      setTimeout(done, Math.max(0, end - performance.now()));
    });
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return document.querySelectorAll(".preview-loading").length;
  })()`);
}

const LIBRARY_READY = `document.querySelector("aside") && document.querySelector("main") && document.fonts.status === "loaded"`;
/** The family the font page, the menu and the dialog use: its files are in node_modules. */
const FAMILY = "IBM Plex Sans";
/** The families Compare and Pair show: their files are in node_modules too. */
const TOGETHER = ["IBM Plex Mono", "IBM Plex Sans"];

/** Scrolls the list until the family's row is in the middle (the list only draws the rows near what
 *  shows), then returns where its name is. */
async function familyName(page, family = FAMILY) {
  const familyRow = `[role=option][aria-label^="${family},"]`;
  await page.eval(`(async () => {
    const list = document.querySelector('[role=listbox][aria-label="Fonts"]');
    for (let i = 0; i < 50 && list && !document.querySelector('${familyRow}'); i++) {
      list.scrollTop += list.clientHeight / 2;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    document.querySelector('${familyRow}')?.scrollIntoView({ block: "center" });
  })()`);
  await waitFor(page, `document.querySelector('${familyRow}')`, `the ${family} row`);
  await settle(page);
  return find(page, `${familyRow} span`, family, { exact: true });
}

async function openRowMenu(page) {
  const name = await familyName(page);
  await page.click(name.x, name.y, { button: "right" });
  await waitFor(page, `document.querySelector("[role=menu]")`, "the font menu");
}

/** A family's page, on one of its tabs. */
async function openFontPage(page, tabName, family = FAMILY) {
  const name = await familyName(page, family);
  await page.click(name.x, name.y, { count: 2 });
  await waitFor(page, `document.querySelector("[data-page-top] h1")?.textContent.includes(${JSON.stringify(family)})`, "the font page");
  if (!tabName) return;
  const tab = await find(page, "[role=tab]", tabName);
  await page.click(tab.x, tab.y);
  await page.mouse("mouseMoved", WIDTH + 10, HEIGHT + 10);
}

/** Selects families that have files of their own, and opens Compare or Pair from their menu. */
async function openTogether(page, families, item) {
  await familyName(page);
  for (const [i, family] of families.entries()) {
    const name = await find(page, `[role=option][aria-label^="${family},"] span`, family, { exact: true });
    await page.click(name.x, name.y, { modifiers: i ? 4 : 0 });
  }
  const last = await find(page, `[role=option][aria-label^="${families[families.length - 1]},"] span`, families[families.length - 1], { exact: true });
  await page.click(last.x, last.y, { button: "right" });
  await waitFor(page, `document.querySelector("[role=menu]")`, "the font menu");
  const choice = await find(page, "[role=menuitem]", item);
  await page.click(choice.x, choice.y);
  await waitFor(page, `document.querySelector("[data-page-top] h1")?.textContent === ${JSON.stringify(item)}`, item);
  await page.mouse("mouseMoved", WIDTH + 10, HEIGHT + 10);
}

async function openSettings(page, section) {
  // Cmd+, as on a Mac.
  await page.key(",", "Comma", 188, 4);
  await waitFor(page, `document.getElementById("settings-search")`, "Settings");
  if (!section) return;
  const row = await find(page, "nav[aria-label=Settings] button", section, { exact: true });
  await page.click(row.x, row.y);
}

/** Settings › Sync, as far as the question before joining another computer. */
async function joinSync(page) {
  await openSettings(page, "Sync");
  const choose = await find(page, "main button", "Choose Folder");
  await page.click(choose.x, choose.y);
  await waitFor(page, `document.querySelector("[role=dialog] [role=radiogroup]")`, "the Sync with… dialog");
}

/** Opens a place from the sidebar. */
async function openPlace(page, label) {
  const row = await find(page, "aside button, aside [role=treeitem]", label);
  await page.click(row.x, row.y);
  await waitFor(page, `document.querySelector("main h1, main h2")?.textContent.includes(${JSON.stringify(label)})`, label);
}

/** Each screen: its name, the library layout it starts from, and what opens it.
 *  `query`: more fonts for it to show (mock.ts): "purchases=some", "variable=1", "busy=1" (sync on, an
 *  update ready), "first=1" (a first run), or "message=1" (a rescan that ends with a message).
 *  `height`: the window's, when it isn't the usual 800. */
const SCREENS = [
  { name: "library-tiles", layout: "tiles" },
  { name: "library-rows", layout: "rows" },
  { name: "library-table", layout: "table" },
  {
    // A selected row, with a red, a purple and a gray tag on it.
    name: "row-selected",
    layout: "rows",
    async open(page) {
      const name = await familyName(page, "Futura");
      await page.click(name.x, name.y);
      await page.mouse("mouseMoved", WIDTH + 10, HEIGHT + 10);
    },
  },
  { name: "font-page", layout: "rows", open: openFontPage },
  {
    name: "characters",
    layout: "rows",
    async open(page) {
      await openFontPage(page, "Characters");
      await waitFor(page, `document.querySelector("button[data-cell]")`, "the characters");
    },
  },
  { name: "opentype", layout: "rows", open: (page) => openFontPage(page, "OpenType") },
  { name: "axes", layout: "rows", query: "variable=1", open: (page) => openFontPage(page, "Axes", "Geist") },
  { name: "info", layout: "rows", open: (page) => openFontPage(page, "Info") },
  { name: "compare-lines", layout: "rows", open: (page) => openTogether(page, TOGETHER, "Compare") },
  {
    name: "compare-columns",
    layout: "rows",
    async open(page) {
      await openTogether(page, TOGETHER, "Compare");
      const columns = await find(page, "[data-page-top] [role=radio]", "Columns");
      await page.click(columns.x, columns.y);
    },
  },
  { name: "pair", layout: "rows", open: (page) => openTogether(page, TOGETHER.slice(0, 2), "Pair") },
  {
    name: "google-fonts",
    layout: "rows",
    async open(page) {
      await openPlace(page, "Google Fonts");
      await waitFor(page, `document.querySelector('[role=option][aria-label^="Abril"]')`, "the catalog");
      // One download under way (mock.ts leaves it at its third file).
      const get = await find(page, "main button", "Get Anton");
      await page.click(get.x, get.y);
    },
  },
  { name: "adobe-fonts", layout: "rows", open: (page) => openPlace(page, "Adobe Fonts") },
  { name: "purchases", layout: "rows", query: "purchases=some", open: (page) => openPlace(page, "Purchases") },
  { name: "purchases-empty", layout: "rows", open: (page) => openPlace(page, "Purchases") },
  { name: "settings", layout: "rows", open: openSettings },
  { name: "settings-library", layout: "rows", query: "busy=1", open: (page) => openSettings(page, "Library") },
  { name: "settings-sync", layout: "rows", query: "busy=1", open: (page) => openSettings(page, "Sync") },
  {
    name: "settings-sync-list",
    layout: "rows",
    query: "busy=1",
    async open(page) {
      await openSettings(page, "Sync");
      const list = await find(page, "main button", "Show List");
      await page.click(list.x, list.y);
    },
  },
  {
    name: "settings-sync-old",
    layout: "rows",
    query: "busy=1&oldsync=1",
    async open(page) {
      await openSettings(page, "Sync");
      await waitFor(page, `document.getElementById("group-sync-others")`, "Other computers");
      await page.eval(`document.getElementById("group-sync-others").scrollIntoView({ block: "center" })`);
    },
  },
  { name: "settings-sync-own", layout: "rows", query: "busy=1&ownsettings=1", open: (page) => openSettings(page, "Sync") },
  { name: "settings-sync-off", layout: "rows", open: (page) => openSettings(page, "Sync") },
  { name: "settings-sync-join", layout: "rows", open: joinSync },
  {
    name: "settings-sync-joined",
    layout: "rows",
    async open(page) {
      await joinSync(page);
      const start = await find(page, "[role=dialog] button", "Start Sync");
      await page.click(start.x, start.y);
      await waitFor(page, `document.querySelector("[data-sonner-toast]")`, "the message");
    },
  },
  { name: "settings-general-sync", layout: "rows", query: "busy=1", open: openSettings },
  { name: "settings-purchases", layout: "rows", query: "purchases=some", open: (page) => openSettings(page, "Purchases") },
  { name: "settings-about", layout: "rows", query: "busy=1", open: (page) => openSettings(page, "About") },
  { name: "first-run", layout: "rows", query: "first=1", open: (page) => waitFor(page, `document.querySelector("main h1")?.textContent.startsWith("Welcome")`, "the first-run page") },
  {
    name: "scanning",
    layout: "rows",
    async open(page) {
      const row = await find(page, "aside button, aside [role=treeitem]", "Client work");
      await page.click(row.x, row.y, { button: "right" });
      const rescan = await find(page, "[role=menuitem]", "Rescan");
      await page.click(rescan.x, rescan.y);
      await waitFor(page, `document.querySelector("main [role=progressbar]")`, "the folder being read");
    },
  },
  {
    name: "settings-activation",
    layout: "rows",
    async open(page) {
      await openSettings(page);
      const section = await find(page, "nav[aria-label=Settings] button", "Activation");
      await page.click(section.x, section.y);
      await waitFor(page, `document.querySelector("nav[aria-label=Settings] [aria-current=page]")?.textContent.includes("Activation")`, "Activation");
    },
  },
  {
    name: "message",
    layout: "rows",
    query: "message=1",
    async open(page) {
      const row = await find(page, "aside button, aside [role=treeitem]", "Client work");
      await page.click(row.x, row.y, { button: "right" });
      const rescan = await find(page, "[role=menuitem]", "Rescan");
      await page.click(rescan.x, rescan.y);
      await waitFor(page, `document.querySelector("[data-sonner-toast]")`, "the message");
    },
  },
  { name: "menu", layout: "rows", open: openRowMenu },
  {
    name: "dialog",
    layout: "rows",
    async open(page) {
      await openRowMenu(page);
      const item = await find(page, "[role=menuitem]", "Remove from Library");
      await page.click(item.x, item.y);
      await waitFor(page, `document.querySelector("[role=alertdialog]")`, "the Remove from Library dialog");
    },
  },
  {
    // The smallest window Fontface allows (900 × 560 in tauri.conf.json), where a long dialog scrolls.
    name: "dialog-long",
    layout: "rows",
    query: "busy=1",
    height: 560,
    async open(page) {
      await openSettings(page, "Backups");
      await page.eval(`document.querySelector('[aria-label^="Restore tags"]')?.scrollIntoView({ block: "center" })`);
      await settle(page);
      const restore = await find(page, "button", "Restore tags");
      await page.click(restore.x, restore.y);
      await waitFor(page, `document.querySelector("[role=dialog] table")`, "the Restore tags dialog");
    },
  },
];

// -------------------------------------------------------------------------------- the sheet

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function contactSheet({ label, root, shots }) {
  const byScreen = SCREENS.map((s) => ({ screen: s.name, shots: shots.filter((x) => x.screen === s.name) })).filter((g) => g.shots.length);
  const groups = byScreen
    .map(
      (g) => `
    <section>
      <h2>${esc(g.screen)}</h2>
      <div class="grid">${g.shots
        .map(
          (s) => `
        <figure${s.error ? ' class="failed"' : ""}>
          ${s.error ? `<div class="missing">${esc(s.error)}</div>` : `<a href="${esc(s.file)}"><img src="${esc(s.file)}" alt="${esc(s.name)}" loading="lazy" /></a>`}
          <figcaption>${esc(s.name)}</figcaption>
        </figure>`,
        )
        .join("")}
      </div>
    </section>`,
    )
    .join("");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Fontface screens · ${esc(label)}</title>
    <style>
      :root { color-scheme: light dark; --bg: #fafafa; --fg: #171717; --muted: #737373; --line: #e5e5e5; }
      @media (prefers-color-scheme: dark) { :root { --bg: #0a0a0a; --fg: #f5f5f5; --muted: #a3a3a3; --line: #262626; } }
      body { margin: 0; padding: 24px 16px 48px; background: var(--bg); color: var(--fg); font: 14px/1.5 system-ui, sans-serif; }
      header, section { max-width: 1600px; margin: 0 auto; }
      h1 { font-size: 18px; margin: 0 0 4px; }
      h2 { font-size: 15px; margin: 32px 0 12px; padding-top: 16px; border-top: 1px solid var(--line); }
      p { margin: 0; color: var(--muted); }
      .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
      @media (max-width: 900px) { .grid { grid-template-columns: minmax(0, 1fr); } }
      figure { margin: 0; }
      img { display: block; width: 100%; height: auto; border: 1px solid var(--line); border-radius: 6px; }
      figcaption { margin-top: 6px; font-family: ui-monospace, monospace; font-size: 12px; color: var(--muted); }
      .missing { aspect-ratio: 16 / 10; display: grid; place-items: center; padding: 16px; border: 1px dashed #dc2626; border-radius: 6px; color: #dc2626; }
    </style>
  </head>
  <body>
    <header>
      <h1>Fontface screens · ${esc(label)}</h1>
      <p>${shots.filter((s) => !s.error).length} of ${shots.length} shots of ${esc(root)}, ${WIDTH} × ${HEIGHT} at ${SCALE}×, in Chromium. Translucent shots show a stand-in desktop, not the real material.</p>
    </header>${groups}
  </body>
</html>
`;
}

// ------------------------------------------------------------------------------------- run

const opts = parseArgs(process.argv.slice(2));
const root = opts.root;
if (!fs.existsSync(path.join(root, "src/main.tsx"))) fail(`${root} doesn't look like a Fontface checkout (no src/main.tsx).`);
if (!fs.existsSync(path.join(root, "node_modules"))) {
  fail(`${root} has no node_modules. Install them there, or link this checkout's:\n  ln -s ${fs.realpathSync(path.join(OWN_ROOT, "node_modules"))} ${path.join(root, "node_modules")}`);
}
const label = opts.label ?? commitLabel(root);
if (!label || /[/\\]|^\.\.?$/.test(label)) fail(`"${label}" can't be a folder name.`);
const outDir = path.join(HERE, "out", label);

const plan = SCREENS.flatMap((screen) =>
  THEMES.flatMap((theme) => TRANSLUCENCY.map((translucency) => ({ screen, theme, translucency, name: `${screen.name}-${theme}-${translucency}` }))),
).filter((s) => !opts.only || opts.only.test(s.name));
if (!plan.length) fail(`No shot matches ${opts.only}.`);

const buildDir = fs.mkdtempSync(path.join(os.tmpdir(), "fontface-screens-build-"));
console.log(`Building ${root}…`);
await buildApp(root, buildDir);

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const missingFonts = new Set();
const page = await launch({ serve: server(root, buildDir, missingFonts) });
const shots = [];
const problems = [];
try {
  await page.size(WIDTH, HEIGHT, SCALE);
  // The app words some things per system: shoot it as on a Mac, in US English, in UTC.
  await page.userAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)");
  await page.locale("en-US");
  await page.timezone("UTC");
  for (const { screen, theme, translucency, name } of plan) {
    const file = `${name}.png`;
    const logStart = page.logs.length;
    try {
      await page.size(WIDTH, screen.height ?? HEIGHT, SCALE);
      await page.clearStorage(ORIGIN);
      await page.media({
        "prefers-color-scheme": theme,
        "prefers-reduced-motion": "no-preference",
        "prefers-reduced-transparency": "no-preference",
        "prefers-contrast": "no-preference",
        "forced-colors": "none",
      });
      // Off the window, so nothing starts out hovered.
      await page.mouse("mouseMoved", WIDTH + 10, HEIGHT + 10);
      await page.goto(`${ORIGIN}/?translucency=${translucency}&layout=${screen.layout}&${screen.query ?? ""}`);
      await waitFor(page, LIBRARY_READY, "the library");
      await settle(page);
      if (screen.open) {
        await screen.open(page);
        // The pointer leaves what it clicked, so no hover or tooltip shows.
        await page.mouse("mouseMoved", WIDTH + 10, HEIGHT + 10);
      }
      const loading = await settle(page);
      if (loading) throw new Error(`${loading} previews were still loading`);
      await page.screenshot(path.join(outDir, file));
      shots.push({ screen: screen.name, name, file });
      console.log(`  ${file}`);
    } catch (e) {
      shots.push({ screen: screen.name, name, file, error: e.message });
      console.log(`  ${file}: FAILED, ${e.message}`);
    }
    for (const { level, text } of page.logs.slice(logStart)) {
      if (level === "error" || level === "exception" || level === "warning" || level === "assert") problems.push(`${name}: [${level}] ${text}`);
    }
  }
} finally {
  await page.close();
  fs.rmSync(buildDir, { recursive: true, force: true });
}

fs.writeFileSync(path.join(outDir, "index.html"), contactSheet({ label, root, shots }));

const failed = shots.filter((s) => s.error);
console.log(`\n${shots.length - failed.length} of ${shots.length} shots in ${path.relative(process.cwd(), outDir) || "."}/ (index.html shows them all).`);
if (missingFonts.size) console.log(`\nFont files not found (those previews show as unavailable):\n${[...missingFonts].map((s) => `  ${s}`).join("\n")}`);
const unique = [...new Set(problems.map((p) => p.replace(/^[^:]+: /, "")))];
if (unique.length) console.log(`\nThe page reported:\n${unique.map((p) => `  ${p}`).join("\n")}`);
process.exit(failed.length ? 1 : 0);
