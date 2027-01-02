// A stand-in back end for the screenshot bench (shoot.mjs): the app's Tauri commands answered
// from fixed data in the page, so the real UI renders in a plain browser. It runs before the app
// (the bench's entry imports it first).
//
// - The data never changes between runs: the same fonts, folders, tags and settings, and a
//   clock fixed at NOW, so "Recently Added" and dates read the same on any day.
// - The page's query string sets what differs per shot: ?theme=light|dark (the Appearance
//   setting), ?translucency=off|sidebar|window and ?layout=tiles|rows|table.
// - Font files come from the bench (shoot.mjs serves /font/<source>): the IBM Plex files in
//   node_modules, and fonts that come with macOS. Installed (system) fonts load by PostScript
//   name, as the app does.
// - A command this file doesn't answer is logged as "[bench] unmocked command: <name>" and
//   answers null; shoot.mjs lists them after a run.
//
// Keep the answers in step with src/api.ts, src/tags/api.ts and src/sync/api.ts:
// `npx tsc --noEmit -p tools/screens` checks the settings and data against their types.
import { mockConvertFileSrc, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import type {
  AdobeStatus,
  AppSettings,
  AppSettingsPatch,
  FactsAnswer,
  Folder,
  FontCharacters,
  FontDetail,
  FontSummary,
  GoogleCatalog,
  GoogleFamily,
  PreviewInfo,
  PurchaseFind,
  PurchaseImported,
  PurchasesStatus,
  ServiceInfo,
  TranslucencySetting,
  TranslucencyState,
  UpdateStatus,
} from "@/api";
import type { ImportPreview, Organize, Tag } from "@/tags/api";
import type { SyncStatus } from "@/sync/api";

// ------------------------------------------------------------------------------------ clock
// 1 June 2026, 12:00 UTC. Time still moves from there (timers and debounces need it to).

const NOW = Date.UTC(2026, 5, 1, 12);
const RealDate = Date;
const offset = NOW - RealDate.now();
class FixedDate extends RealDate {
  constructor(...args: [] | [string | number | Date] | [number, number, number?, number?, number?, number?, number?]) {
    if (args.length === 0) super(RealDate.now() + offset);
    else super(...(args as [number, number]));
  }
  static now() {
    return RealDate.now() + offset;
  }
}
window.Date = FixedDate as DateConstructor;
const nowSeconds = Math.floor(NOW / 1000);
const DAY = 86400;

// -------------------------------------------------------------------------------- the query

const query = new URLSearchParams(location.search);
const pick = <T extends string>(name: string, choices: readonly T[], fallback: T): T => {
  const v = query.get(name);
  return choices.includes(v as T) ? (v as T) : fallback;
};

// ---------------------------------------------------------------------------------- fonts
// [style, PostScript name, weight, italic, file]. The file is where the bench gets the bytes:
// "dep:<path in node_modules>" or "sys:<absolute path>" (a macOS font).

type Style = [string, string, number, boolean, string];

interface FamilySpec {
  family: string;
  folderId: number;
  /** Where the library says the files are (what Info and the Table show). */
  dir: string;
  ext: "otf" | "ttf" | "ttc";
  styles: Style[];
  installed?: boolean;
  monospace?: boolean;
  variable?: boolean;
  /** Days before NOW it came into the library. */
  addedDaysAgo: number;
  /** Which styles are on (by index); all of them when left out. Installed fonts are always on. */
  on?: number[];
  designer?: string;
  manufacturer?: string;
  version?: string;
}

const plex = (pkg: string, file: string, weights: [string, number][]): Style[] =>
  weights.flatMap(([name, w]) => [
    [name, `${file}-${name.replace(/ /g, "")}`, w, false, `dep:@fontsource/${pkg}/files/${pkg}-latin-${w}-normal.woff2`] as Style,
    [name === "Regular" ? "Italic" : `${name} Italic`, `${file}-${name === "Regular" ? "" : name.replace(/ /g, "")}Italic`, w, true, `dep:@fontsource/${pkg}/files/${pkg}-latin-${w}-italic.woff2`] as Style,
  ]);
const PLEX_WEIGHTS: [string, number][] = [
  ["Thin", 100],
  ["ExtraLight", 200],
  ["Light", 300],
  ["Regular", 400],
  ["Medium", 500],
  ["SemiBold", 600],
  ["Bold", 700],
];

const SYS = "/System/Library/Fonts";
const SUP = `${SYS}/Supplemental`;
const CLIENT = "/Volumes/Studio/Fonts/Client work";
const GOOGLE_DIR = "/Volumes/Studio/Fontface/Google Fonts";

const FAMILIES: FamilySpec[] = [
  // macOS System Fonts: installed, always on.
  {
    family: "Avenir Next",
    folderId: 1,
    dir: SYS,
    ext: "ttc",
    installed: true,
    addedDaysAgo: 400,
    styles: [
      ["Regular", "AvenirNext-Regular", 400, false, `sys:${SYS}/Avenir Next.ttc`],
      ["Italic", "AvenirNext-Italic", 400, true, `sys:${SYS}/Avenir Next.ttc`],
      ["Medium", "AvenirNext-Medium", 500, false, `sys:${SYS}/Avenir Next.ttc`],
      ["Demi Bold", "AvenirNext-DemiBold", 600, false, `sys:${SYS}/Avenir Next.ttc`],
      ["Bold", "AvenirNext-Bold", 700, false, `sys:${SYS}/Avenir Next.ttc`],
      ["Heavy", "AvenirNext-Heavy", 800, false, `sys:${SYS}/Avenir Next.ttc`],
    ],
  },
  {
    family: "Baskerville",
    folderId: 1,
    dir: SUP,
    ext: "ttc",
    installed: true,
    addedDaysAgo: 400,
    styles: [
      ["Regular", "Baskerville", 400, false, `sys:${SUP}/Baskerville.ttc`],
      ["Italic", "Baskerville-Italic", 400, true, `sys:${SUP}/Baskerville.ttc`],
      ["SemiBold", "Baskerville-SemiBold", 600, false, `sys:${SUP}/Baskerville.ttc`],
      ["Bold", "Baskerville-Bold", 700, false, `sys:${SUP}/Baskerville.ttc`],
    ],
  },
  {
    family: "Didot",
    folderId: 1,
    dir: SUP,
    ext: "ttc",
    installed: true,
    addedDaysAgo: 400,
    styles: [
      ["Regular", "Didot", 400, false, `sys:${SUP}/Didot.ttc`],
      ["Italic", "Didot-Italic", 400, true, `sys:${SUP}/Didot.ttc`],
      ["Bold", "Didot-Bold", 700, false, `sys:${SUP}/Didot.ttc`],
    ],
  },
  {
    family: "Futura",
    folderId: 1,
    dir: SUP,
    ext: "ttc",
    installed: true,
    addedDaysAgo: 400,
    styles: [
      ["Medium", "Futura-Medium", 500, false, `sys:${SUP}/Futura.ttc`],
      ["Medium Italic", "Futura-MediumItalic", 500, true, `sys:${SUP}/Futura.ttc`],
      ["Bold", "Futura-Bold", 700, false, `sys:${SUP}/Futura.ttc`],
      ["Condensed Medium", "Futura-CondensedMedium", 500, false, `sys:${SUP}/Futura.ttc`],
    ],
  },
  {
    family: "Georgia",
    folderId: 1,
    dir: SUP,
    ext: "ttf",
    installed: true,
    addedDaysAgo: 400,
    styles: [
      ["Regular", "Georgia", 400, false, `sys:${SUP}/Georgia.ttf`],
      ["Italic", "Georgia-Italic", 400, true, `sys:${SUP}/Georgia Italic.ttf`],
      ["Bold", "Georgia-Bold", 700, false, `sys:${SUP}/Georgia Bold.ttf`],
      ["Bold Italic", "Georgia-BoldItalic", 700, true, `sys:${SUP}/Georgia Bold Italic.ttf`],
    ],
  },
  {
    family: "Gill Sans",
    folderId: 1,
    dir: SUP,
    ext: "ttc",
    installed: true,
    addedDaysAgo: 400,
    styles: [
      ["Regular", "GillSans", 400, false, `sys:${SUP}/GillSans.ttc`],
      ["Italic", "GillSans-Italic", 400, true, `sys:${SUP}/GillSans.ttc`],
      ["Light", "GillSans-Light", 300, false, `sys:${SUP}/GillSans.ttc`],
      ["SemiBold", "GillSans-SemiBold", 600, false, `sys:${SUP}/GillSans.ttc`],
      ["Bold", "GillSans-Bold", 700, false, `sys:${SUP}/GillSans.ttc`],
    ],
  },
  {
    family: "Helvetica Neue",
    folderId: 1,
    dir: SYS,
    ext: "ttc",
    installed: true,
    addedDaysAgo: 400,
    styles: [
      ["Regular", "HelveticaNeue", 400, false, `sys:${SYS}/HelveticaNeue.ttc`],
      ["Italic", "HelveticaNeue-Italic", 400, true, `sys:${SYS}/HelveticaNeue.ttc`],
      ["Thin", "HelveticaNeue-Thin", 100, false, `sys:${SYS}/HelveticaNeue.ttc`],
      ["Light", "HelveticaNeue-Light", 300, false, `sys:${SYS}/HelveticaNeue.ttc`],
      ["Medium", "HelveticaNeue-Medium", 500, false, `sys:${SYS}/HelveticaNeue.ttc`],
      ["Bold", "HelveticaNeue-Bold", 700, false, `sys:${SYS}/HelveticaNeue.ttc`],
    ],
  },
  {
    family: "Hoefler Text",
    folderId: 1,
    dir: SUP,
    ext: "ttc",
    installed: true,
    addedDaysAgo: 400,
    styles: [
      ["Regular", "HoeflerText-Regular", 400, false, `sys:${SUP}/Hoefler Text.ttc`],
      ["Italic", "HoeflerText-Italic", 400, true, `sys:${SUP}/Hoefler Text.ttc`],
      ["Black", "HoeflerText-Black", 900, false, `sys:${SUP}/Hoefler Text.ttc`],
    ],
  },
  {
    family: "Menlo",
    folderId: 1,
    dir: SYS,
    ext: "ttc",
    installed: true,
    monospace: true,
    addedDaysAgo: 400,
    styles: [
      ["Regular", "Menlo-Regular", 400, false, `sys:${SYS}/Menlo.ttc`],
      ["Italic", "Menlo-Italic", 400, true, `sys:${SYS}/Menlo.ttc`],
      ["Bold", "Menlo-Bold", 700, false, `sys:${SYS}/Menlo.ttc`],
      ["Bold Italic", "Menlo-BoldItalic", 700, true, `sys:${SYS}/Menlo.ttc`],
    ],
  },
  {
    family: "Optima",
    folderId: 1,
    dir: SYS,
    ext: "ttc",
    installed: true,
    addedDaysAgo: 400,
    styles: [
      ["Regular", "Optima-Regular", 400, false, `sys:${SYS}/Optima.ttc`],
      ["Italic", "Optima-Italic", 400, true, `sys:${SYS}/Optima.ttc`],
      ["Bold", "Optima-Bold", 700, false, `sys:${SYS}/Optima.ttc`],
      ["ExtraBlack", "Optima-ExtraBlack", 900, false, `sys:${SYS}/Optima.ttc`],
    ],
  },
  // Client work: a folder of your own. Some styles on, some off.
  {
    family: "IBM Plex Sans",
    folderId: 2,
    dir: `${CLIENT}/IBM Plex Sans`,
    ext: "otf",
    addedDaysAgo: 3,
    on: [6, 7, 8, 9, 12, 13],
    designer: "Mike Abbink, Bold Monday",
    manufacturer: "IBM",
    version: "Version 3.2",
    styles: plex("ibm-plex-sans", "IBMPlexSans", PLEX_WEIGHTS),
  },
  {
    family: "DIN Condensed",
    folderId: 2,
    dir: CLIENT,
    ext: "ttf",
    addedDaysAgo: 12,
    on: [],
    styles: [["Bold", "DINCondensed-Bold", 700, false, `sys:${SUP}/DIN Condensed Bold.ttf`]],
  },
  {
    family: "Comic Sans MS",
    folderId: 2,
    dir: CLIENT,
    ext: "ttf",
    addedDaysAgo: 90,
    on: [],
    styles: [
      ["Regular", "ComicSansMS", 400, false, `sys:${SUP}/Comic Sans MS.ttf`],
      ["Bold", "ComicSansMS-Bold", 700, false, `sys:${SUP}/Comic Sans MS Bold.ttf`],
    ],
  },
  {
    family: "Impact",
    folderId: 2,
    dir: CLIENT,
    ext: "ttf",
    addedDaysAgo: 90,
    styles: [["Regular", "Impact", 400, false, `sys:${SUP}/Impact.ttf`]],
  },
  {
    family: "Times New Roman",
    folderId: 2,
    dir: CLIENT,
    ext: "ttf",
    addedDaysAgo: 120,
    on: [0, 1],
    styles: [
      ["Regular", "TimesNewRomanPSMT", 400, false, `sys:${SUP}/Times New Roman.ttf`],
      ["Italic", "TimesNewRomanPS-ItalicMT", 400, true, `sys:${SUP}/Times New Roman Italic.ttf`],
      ["Bold", "TimesNewRomanPS-BoldMT", 700, false, `sys:${SUP}/Times New Roman Bold.ttf`],
      ["Bold Italic", "TimesNewRomanPS-BoldItalicMT", 700, true, `sys:${SUP}/Times New Roman Bold Italic.ttf`],
    ],
  },
  {
    family: "Trebuchet MS",
    folderId: 2,
    dir: CLIENT,
    ext: "ttf",
    addedDaysAgo: 120,
    styles: [
      ["Regular", "TrebuchetMS", 400, false, `sys:${SUP}/Trebuchet MS.ttf`],
      ["Italic", "TrebuchetMS-Italic", 400, true, `sys:${SUP}/Trebuchet MS Italic.ttf`],
      ["Bold", "TrebuchetMS-Bold", 700, false, `sys:${SUP}/Trebuchet MS Bold.ttf`],
      ["Bold Italic", "Trebuchet-BoldItalic", 700, true, `sys:${SUP}/Trebuchet MS Bold Italic.ttf`],
    ],
  },
  {
    family: "Verdana",
    folderId: 2,
    dir: CLIENT,
    ext: "ttf",
    addedDaysAgo: 120,
    on: [0, 2],
    styles: [
      ["Regular", "Verdana", 400, false, `sys:${SUP}/Verdana.ttf`],
      ["Italic", "Verdana-Italic", 400, true, `sys:${SUP}/Verdana Italic.ttf`],
      ["Bold", "Verdana-Bold", 700, false, `sys:${SUP}/Verdana Bold.ttf`],
      ["Bold Italic", "Verdana-BoldItalic", 700, true, `sys:${SUP}/Verdana Bold Italic.ttf`],
    ],
  },
  // Google Fonts: Fontface's own download folder.
  {
    family: "IBM Plex Mono",
    folderId: 3,
    dir: `${GOOGLE_DIR}/ibm-plex-mono`,
    ext: "ttf",
    monospace: true,
    addedDaysAgo: 5,
    designer: "Mike Abbink, Bold Monday",
    manufacturer: "IBM",
    version: "Version 2.4",
    styles: plex("ibm-plex-mono", "IBMPlexMono", PLEX_WEIGHTS),
  },
];

// Made-up purchases (?purchases=some), drawn with fonts that are in node_modules.
const BOUGHT = query.get("purchases") === "some";
const PURCHASES_DIR = "/Volumes/Studio/Fontface/Purchases";
if (BOUGHT) {
  const files = { "Halden Grotesk": ["ibm-plex-sans", "HaldenGrotesk"], "Marrow Mono": ["ibm-plex-mono", "MarrowMono"] } as const;
  for (const [family, [pkg, file]] of Object.entries(files)) {
    FAMILIES.push({
      family,
      folderId: 5,
      dir: `${PURCHASES_DIR}/${family}`,
      ext: "otf",
      monospace: family === "Marrow Mono",
      addedDaysAgo: 40,
      on: family === "Marrow Mono" ? [] : undefined,
      styles: plex(pkg, file, PLEX_WEIGHTS.slice(3, 6)),
    });
  }
}

// A variable family (?variable=1), for the font page's Axes tab.
if (query.has("variable")) {
  const geist = (slant: string) => `dep:@fontsource-variable/geist/files/geist-latin-wght-${slant}.woff2`;
  FAMILIES.push({
    family: "Geist",
    folderId: 3,
    dir: CLIENT,
    ext: "ttf",
    variable: true,
    addedDaysAgo: 40,
    styles: [
      ["Regular", "Geist-Regular", 400, false, geist("normal")],
      ["Italic", "Geist-Italic", 400, true, geist("italic")],
    ],
  });
}

/** What every row draws: the family's name. Ascent and descent as most text faces have them. */
const PREVIEW: PreviewInfo = { kind: "name", ascent: 0.95, descent: 0.25 };

/** Font id → the bench's file for it (convertFileSrc below). */
const sources = new Map<number, string>();

const fonts: FontSummary[] = [];
for (const spec of FAMILIES) {
  spec.styles.forEach(([subfamily, postscriptName, weight, italic, source], i) => {
    const id = fonts.length + 1;
    const on = spec.installed || !spec.on || spec.on.includes(i);
    const file = spec.ext === "ttc" ? `${spec.family.replace(/ /g, "")}.ttc` : `${postscriptName}.${spec.ext}`;
    sources.set(id, source);
    fonts.push({
      id,
      folderId: spec.folderId,
      path: `${spec.dir}/${file}`,
      faceIndex: spec.ext === "ttc" ? i : 0,
      family: spec.family,
      subfamily,
      fullName: subfamily === "Regular" ? spec.family : `${spec.family} ${subfamily}`,
      postscriptName,
      weight,
      width: /Condensed/.test(subfamily) ? 3 : 5,
      italic,
      monospace: !!spec.monospace,
      variable: !!spec.variable,
      format: spec.ext === "otf" ? "OpenType CFF" : spec.ext === "ttc" ? "TrueType Collection" : "TrueType",
      activated: on,
      installed: !!spec.installed,
      mtime: 1700000000 + id,
      fileSize: 60000 + id * 1000,
      osActive: on,
      version: spec.version,
      designer: spec.designer,
      manufacturer: spec.manufacturer,
      glyphCount: spec.family.startsWith("IBM Plex") ? 1100 : 600,
      addedAt: nowSeconds - spec.addedDaysAgo * DAY - id,
      preview: PREVIEW,
    });
  });
}

const count = (folderId: number) => fonts.filter((f) => f.folderId === folderId).length;
const allFolders: Folder[] = [
  { id: 1, path: SYS, kind: "system", label: "macOS System Fonts", fontCount: count(1), missing: false },
  { id: 2, path: CLIENT, kind: "user", label: "Client work", fontCount: count(2), missing: false },
  { id: 3, path: GOOGLE_DIR, kind: "service", label: "Google Fonts", fontCount: count(3), missing: false },
  { id: 4, path: "/Volumes/Archive/Old fonts", kind: "user", label: "Old fonts", fontCount: 0, missing: true },
  ...(BOUGHT ? [{ id: 5, path: PURCHASES_DIR, kind: "service" as const, label: "Purchases", fontCount: count(5), missing: false }] : []),
];

// A first run (?first=1): only the computer's own fonts.
const FIRST = query.has("first");
const folders = FIRST ? allFolders.filter((f) => f.kind === "system") : allFolders;

const services: ServiceInfo[] = [
  { id: "google", folderId: FIRST ? null : 3 },
  { id: "adobe", folderId: null },
  { id: "purchases", folderId: BOUGHT ? 5 : null },
];

// ------------------------------------------------------------------------------------- tags

/** As src/library.ts keys a face. */
const faceKey = (f: FontSummary) => `ps:${f.postscriptName}|${f.variable ? "var" : "static"}|${f.italic ? "i" : "r"}`;

const tags: Tag[] = [
  { id: 1, name: "Client: Acme", color: "blue", builtin: false },
  { id: 2, name: "Headlines", color: "red", builtin: false },
  { id: 3, name: "Code", color: "green", builtin: false },
  { id: 4, name: "Sci-Fi", color: "purple", builtin: false },
  { id: 5, name: "Sci-Fi/Star Trek", color: "purple", builtin: false },
  { id: 6, name: "Style", color: "gray", builtin: true },
  { id: 7, name: "Style/Serif", color: "gray", builtin: true },
  { id: 8, name: "Style/Sans", color: "gray", builtin: true },
  { id: 9, name: "Fun", color: "gray", builtin: true },
];
const TAGGED: [RegExp, number][] = [
  [/IBM Plex Sans|Avenir/, 1],
  [/Didot|DIN|Impact|Futura/, 2],
  [/Mono|Menlo/, 3],
  [/Futura/, 5],
  [/Georgia|Baskerville|Didot|Hoefler|Times/, 7],
  [/Helvetica|Avenir|Gill|Futura|Optima|Plex Sans|Verdana|Trebuchet|DIN/, 8],
  [/Comic/, 9],
];
/** What a tag backup holds: more tags than a short window has room for. */
const importPreview = (): ImportPreview => ({
  label: "Tag backup",
  date: nowSeconds - DAY,
  tags: tags.map((t, i) => ({ name: t.name, color: t.color, exists: i < 4, builtin: t.builtin, fonts: 12 + i, matched: 10 + i, unmatched: 2, new: i, suggested: true, note: null, merged: [] })),
  fonts: 120,
  matchedFonts: 104,
  unmatchedFonts: 16,
  namedStyleMatches: 0,
  tidiedMatches: 0,
  missing: [],
  notes: ["Colors you picked for folders come back too."],
});
const organize: Organize = { tags, assignments: {}, locationColors: { [CLIENT]: "amber" } };
for (const f of fonts) {
  const ids = TAGGED.filter(([re]) => re.test(f.family)).map(([, id]) => id);
  if (ids.length) organize.assignments[faceKey(f)] = ids;
}

// ---------------------------------------------------------------------------------- catalogs

const GOOGLE = [
  "Abril Fatface", "Alegreya", "Anton", "Archivo", "Bebas Neue", "Bitter", "Cabin", "Caveat", "Crimson Text", "DM Sans",
  "EB Garamond", "Fira Sans", "IBM Plex Mono", "IBM Plex Sans", "IBM Plex Serif", "Inconsolata", "Inter", "Karla", "Lato",
  "Libre Baskerville", "Lora", "Merriweather", "Montserrat", "Noto Sans", "Nunito", "Open Sans", "Oswald",
  "Playfair Display", "Poppins", "Raleway", "Roboto", "Rubik", "Source Sans 3", "Space Grotesk", "Work Sans",
];
const googleFamilies: GoogleFamily[] = GOOGLE.map((family) => {
  const id = family.toLowerCase().replace(/ /g, "-");
  return {
    id,
    family,
    category: /Garamond|Lora|Merriweather|Playfair|Crimson|Baskerville|Bitter|Alegreya|Serif/.test(family)
      ? "serif"
      : /Caveat/.test(family)
        ? "handwriting"
        : /Mono|Inconsolata/.test(family)
          ? "monospace"
          : "sans-serif",
    variable: /Inter|Lora|Roboto|Open Sans|Montserrat|Raleway/.test(family),
    weights: [400, 700],
    styles: ["normal", "italic"],
    subsets: ["latin"],
    license: "OFL-1.1",
    lastModified: "2026-03-01",
    installed: family === "IBM Plex Mono" ? { dir: `${GOOGLE_DIR}/${id}`, lastModified: "2026-03-01" } : null,
    updateAvailable: family === "IBM Plex Mono",
    unavailable: null,
  };
});
const googleCatalog = (): GoogleCatalog => ({ families: googleFamilies, fetchedAt: Date.now(), stale: false });

const adobe: AdobeStatus = {
  appInstalled: true,
  fontStore: true,
  supported: true,
  faces: [
    { postscriptName: "MinionPro-Regular", family: "Minion Pro", style: "Regular" },
    { postscriptName: "MinionPro-It", family: "Minion Pro", style: "Italic" },
    { postscriptName: "MyriadPro-Regular", family: "Myriad Pro", style: "Regular" },
    { postscriptName: "MyriadPro-Bold", family: "Myriad Pro", style: "Bold" },
  ],
};

const find = (id: number, family: string, daysAgo: number, fontCount: number, from: string | null, more: Partial<PurchaseFind> = {}): PurchaseFind => ({
  id,
  path: `/Volumes/Studio/Downloads/${family}.zip`,
  name: `${family}.zip`,
  isFolder: false,
  store: from && "store",
  storeName: from && "Example Store",
  originUrl: from && `https://${from}/orders`,
  referrer: null,
  contents: { fonts: Array.from({ length: fontCount }, (_, i) => `${i}.otf`), families: [family], licenses: from ? ["License.pdf"] : [], skippedFonts: [], trial: false, tooLarge: false, unreadable: [] },
  status: "new",
  foundAt: nowSeconds - daysAgo * DAY,
  importedDir: null,
  missing: false,
  replaces: null,
  ...more,
});
const bought = (family: string, daysAgo: number, trial: boolean): PurchaseImported => ({
  dir: `${PURCHASES_DIR}/${family}`,
  label: family,
  store: "store",
  storeName: "Example Store",
  originUrl: null,
  sourceName: `${family}.zip`,
  importedAt: nowSeconds - daysAgo * DAY,
  fontFiles: 6,
  licenseFiles: trial ? [] : ["License.pdf"],
  subscriptionBound: false,
  mayBeTrial: trial,
  trialReminder: trial,
});
const purchases: PurchasesStatus = BOUGHT
  ? {
      watching: true,
      folders: [
        { path: "/Volumes/Studio/Downloads", problem: null },
        { path: "/Volumes/Studio/Invoices and licenses", problem: null },
      ],
      finds: [
        find(1, "Northline Serif", 0, 6, "northline.example"),
        find(2, "Halden Grotesk 2.1", 1, 12, "halden.example", { replaces: `${PURCHASES_DIR}/Halden Grotesk` }),
        find(3, "Osier Display", 4, 2, null),
      ],
      imported: [bought("Halden Grotesk", 88, false), bought("Marrow Mono", 40, true)],
      stores: [{ id: "store", name: "Example Store", subscriptionBound: false, mayBeTrial: false }],
    }
  : { watching: false, folders: [], finds: [], imported: [], stores: [] };

const updates: UpdateStatus = {
  version: "0.1.0",
  channel: "local",
  enabled: false,
  off: "This build was made on this computer, so it doesn't update itself.",
  auto_check: true,
  state: "idle",
  percent: null,
  offered: null,
  error: null,
  link: null,
  link_why: null,
  asked: false,
};

let joined = false;
const sync: SyncStatus = {
  enabled: false,
  folder: null,
  deviceId: "bench",
  deviceName: "Demo’s Mac",
  group: null,
  syncing: false,
  lastSync: null,
  pending: 0,
  devices: [],
  problems: [],
  missing: [],
  cloudFolder: false,
  cloned: false,
  newerFormat: false,
  settings: false,
  settingsFrom: null,
  settingsWaiting: false,
};
// Sync on, with something in every card (?busy=1).
const syncing: SyncStatus = {
  ...sync,
  enabled: true,
  folder: "/Users/demo/Library/Mobile Documents/com~apple~CloudDocs",
  deviceName: "Studio Mac",
  lastSync: NOW - 120_000,
  settings: !query.has("ownsettings"),
  settingsFrom: "Travel MacBook",
  devices: [
    { id: "a", name: "Travel MacBook", group: null, lastSeen: NOW - 3_600_000, appVersion: "0.1.0", problem: null, tooOldForSettings: false },
    { id: "b", name: "Office PC", group: null, lastSeen: NOW - 26 * 3_600_000, appVersion: "0.1.0", problem: null, tooOldForSettings: query.has("oldsync") },
  ],
  missing: ["Halden Grotesk", "Marrow Mono", "Northline Serif", "Osier Display"].map((family) => ({ key: `ps:${family}|static|r`, family, style: "Regular" })),
};

// ------------------------------------------------------------------------------- font pages

function detail(id: number): FontDetail | null {
  const f = fonts.find((x) => x.id === id);
  if (!f) return null;
  const plexFont = f.family.startsWith("IBM Plex");
  return {
    ...f,
    copyright: plexFont ? "Copyright © 2017 IBM Corp. All rights reserved." : null,
    license: plexFont ? "This Font Software is licensed under the SIL Open Font License, Version 1.1." : null,
    licenseUrl: plexFont ? "https://openfontlicense.org" : null,
    axes: f.variable
      ? [
          { tag: "wght", name: "Weight", min: 100, max: 900, default: 400, hidden: false },
          { tag: "opsz", name: "Optical size", min: 9, max: 144, default: 14, hidden: false },
          { tag: "GRAD", name: "Grade", min: 0, max: 100, default: 0, hidden: true },
        ]
      : [],
  };
}

function facts(id: number): FactsAnswer {
  const f = fonts.find((x) => x.id === id);
  const plexFont = !!f?.family.startsWith("IBM Plex");
  return {
    facts: {
      features: [
        { tag: "kern", gsub: false, gpos: true },
        { tag: "liga", sample: "fi fl", gsub: true, gpos: false },
        { tag: "frac", sample: "1/2", gsub: true, gpos: false },
        { tag: "sups", sample: "1 2 3", gsub: true, gpos: false },
        ...(plexFont
          ? [
              { tag: "zero", sample: "0", gsub: true, gpos: false },
              { tag: "ss01", name: "Alt a", sample: "a", gsub: true, gpos: false },
              { tag: "ss02", name: "Alt g", sample: "g", gsub: true, gpos: false },
            ]
          : []),
      ],
      scripts: [
        { tag: "DFLT", languages: [] },
        { tag: "latn", languages: ["ROM", "TRK"] },
      ],
      appleFeatures: false,
      instances: f?.variable
        ? [["Thin", 100], ["Light", 300], ["Regular", 400], ["SemiBold", 600], ["Bold", 700], ["Black", 900]].map(([name, wght]) => ({ name: String(name), values: [["wght", Number(wght)]] as [string, number][] }))
        : [],
      embedding: { kind: "installable", noSubsetting: false, bitmapOnly: false },
      generic: f?.monospace ? "monospace" : null,
      trademark: plexFont ? "IBM Plex is a trademark of IBM Corp." : null,
      description: null,
      vendorUrl: plexFont ? "https://www.ibm.com" : null,
      designerUrl: null,
      sampleText: null,
      languages: ["en", "fr", "de", "es", "it", "nl", "pt", "tr"],
    },
    unread: null,
    message: null,
    lastTurnedOn: f && f.activated && !f.installed ? nowSeconds - 2 * DAY : null,
  };
}

function characters(): FontCharacters {
  // No space: it has no ink.
  const block = (name: string, first: number, last: number) => ({
    name,
    runs: [[first, last]] as [number, number][],
    glyphNames: Array.from({ length: last - first + 1 }, (_, i) => (first + i === 0xdf ? "germandbls" : "")),
  });
  return {
    total: 158,
    placeholders: 0,
    empty: 1,
    lookup: "unicode",
    expert: false,
    limited: false,
    ascent: 0.95,
    descent: 0.25,
    inkTop: 0.75,
    inkBottom: 0.2,
    blocks: [block("Basic Latin", 0x21, 0x7e), block("Latin-1 Supplement", 0xc0, 0xff)],
  };
}

// --------------------------------------------------------------------------------- settings
// As src-tauri/src/settings.rs's defaults, except: no scan at launch, and launch on All Fonts.

let settings: AppSettings = {
  theme: pick("theme", ["system", "light", "dark"] as const, "system"),
  translucency: pick("translucency", ["off", "sidebar", "window"] as const, "window"),
  previewText: "",
  previewSize: 32,
  restoreLastView: false,
  launchAtLogin: false,
  keepRunningInBackground: false,
  showInMenuBar: true,
  dockIcon: "whileOpen",
  scanAtLaunch: false,
  showInstalledInAll: true,
  sidebar: { yours: true, recent: true, active: true, untagged: true, fontBook: true, google: true, adobe: true, purchases: true, tags: true, builtinTags: true },
  activationMode: "persistent",
  clearTemporaryOnQuit: false,
  restoreOnLaunch: "always",
  tagBackups: true,
  tagBackupKeep: 10,
  fontPageTab: "specimen",
  layout: pick("layout", ["tiles", "rows", "table"] as const, "rows"),
  groupStyles: true,
  groupByName: true,
  sort: { key: "name", desc: false },
  tableColumns: [],
  tableDensity: "regular",
  preview: { align: "left", case: "asTyped", outline: false, underline: false, ink: null, paper: null, features: [] },
  googlePreviews: true,
  catalogYoursFirst: true,
  updateAutoCheck: true,
};
const DEFAULTS = settings;

/** What the window shows for a setting, as src-tauri/src/translucency.rs works it out on a Mac
 *  that allows transparency. */
const translucency = (t: TranslucencySetting): TranslucencyState => ({
  look: t === "off" ? null : "blur",
  window: t === "window",
  reduced: false,
  unsupported: false,
  nextLaunch: false,
});

function changeSettings(next: AppSettings) {
  const before = settings.translucency;
  settings = next;
  emit("settings-changed", settings);
  if (settings.translucency !== before) emit("translucency-changed", translucency(settings.translucency));
  return settings;
}

// ---------------------------------------------------------------------------------- answers

mockWindows("main");
mockConvertFileSrc("macos");
// Font files come from the bench, by the file each face names.
const internals = (window as unknown as { __TAURI_INTERNALS__: { convertFileSrc: (path: string, protocol?: string) => string } }).__TAURI_INTERNALS__;
internals.convertFileSrc = (path, protocol = "asset") => {
  const source = protocol === "ff" ? sources.get(Number(path)) : undefined;
  return source ? `/font/${encodeURIComponent(source)}` : `/missing/${protocol}/${encodeURIComponent(path)}`;
};

const unmocked = new Set<string>();

mockIPC(
  (cmd, payload) => {
    const args = (payload ?? {}) as Record<string, unknown>;
    switch (cmd) {
      // Library
      case "list_folders":
        return folders;
      case "list_fonts":
        return FIRST ? fonts.filter((f) => f.installed) : fonts;
      case "scan_folder":
        // "message=1": finished, with a file it couldn't read. Otherwise it never finishes: a folder being read.
        if (query.has("message")) {
          return {
            folderId: args.folderId, files: 42, added: 3, updated: 1, unchanged: 38, removed: 0,
            failed: [{ path: `${CLIENT}/Broken.otf`, reason: "not a font" }], walkErrors: 0, cancelled: false,
            skipped: { type1: 0, type1Metrics: 0, woff: 0, woff2: 0, dfont: 0, eot: 0, windowsBitmap: 0, suitcase: 0, noExtension: 0, unreadable: 1 },
          };
        }
        void emit("scan-progress", { folderId: args.folderId, phase: "reading", found: 2169, done: 1204, cloud: 0, current: "" });
        return new Promise(() => {});
      case "tags_import_preview":
        return importPreview();
      case "list_services":
        return services;
      case "get_font":
        return detail(args.fontId as number);
      case "preview_profiles":
        return (args.ids as number[]).map((id) => ({ id, preview: PREVIEW, retry: false }));
      case "font_characters":
        return characters();
      case "character_name":
        return { 65: "LATIN CAPITAL LETTER A", 223: "LATIN SMALL LETTER SHARP S" }[args.code as number] ?? null;
      case "font_facts":
        return facts(args.fontId as number);
      case "fonts_removed":
        return query.has("busy") ? ["Draft One.otf", "Draft Two.otf"].map((f) => ({ path: `${CLIENT}/${f}`, folderId: 2, removedAt: nowSeconds - DAY })) : [];
      case "families_get":
        return { choices: [], rules: [] };
      case "activation_pending_restore":
        return { count: 0, families: [] };
      case "backups_list":
        return [
          { path: "/Volumes/Studio/Fontface/Backups/tags-2026-05-31.json", createdAt: NOW - DAY * 1000, tags: tags.length, bytes: 4096 },
        ];
      case "user_name":
        return "Demo User";
      case "set_menu_state":
      case "title_bar_double_click":
        return null;

      // Services
      case "google_catalog":
        return googleCatalog();
      case "google_install":
        // Never finishes: a download under way.
        void emit("google-progress", { id: args.id, file: 3, of: 10 });
        return new Promise(() => {});
      case "google_preview":
        return { state: "unavailable" };
      case "google_preview_cache":
        return { bytes: 12_400_000 };
      case "adobe_status":
        return adobe;
      case "purchases_status":
        return purchases;

      // Settings
      case "settings_get":
        return settings;
      case "settings_update": {
        const patch = args.patch as AppSettingsPatch;
        return changeSettings({
          ...settings,
          ...patch,
          sidebar: { ...settings.sidebar, ...patch.sidebar },
          preview: { ...settings.preview, ...patch.preview },
        });
      }
      case "settings_reset":
        return changeSettings(DEFAULTS);
      case "translucency_get":
        return translucency(settings.translucency);

      // Updates: a build that doesn't check, so nothing about them changes between runs
      case "update_status":
      case "update_check":
        return query.has("busy")
          ? { ...updates, version: "0.1.0-main.20260529170000", channel: "main", enabled: true, off: null, state: "ready", offered: "0.1.0-main.20260531120000" }
          : updates;
      case "update_restart":
      case "app_reload":
        return null;

      // Tags
      case "tags_list":
        return organize;

      // Sync
      case "sync_status":
        return query.has("busy") || joined ? syncing : sync;
      // Joining Travel MacBook from Settings › Sync, which shares its settings.
      case "plugin:dialog|open":
        return "/Users/demo/Library/Mobile Documents/com~apple~CloudDocs";
      case "sync_look_in_folder":
        return { computers: ["Travel MacBook"], settingsFrom: "Travel MacBook" };
      case "sync_set_folder":
        joined = true;
        return syncing;
      case "sync_now":
        setTimeout(() => void emit("sync-settings-joined", "Travel MacBook"), 50);
        return syncing;
      case "sync_exceptions":
        return {};

      // The app and its window (@tauri-apps/api/app, /window)
      case "plugin:app|version":
        return "0.1.0";
      case "plugin:app|name":
        return "Fontface";
      case "plugin:window|scale_factor":
        return 2;
      case "plugin:window|inner_size":
      case "plugin:window|outer_size":
        return { width: 2560, height: 1600 };
      case "plugin:window|inner_position":
      case "plugin:window|outer_position":
        return { x: 0, y: 0 };
      case "plugin:window|set_theme":
        return null;
      default:
        if (cmd.startsWith("plugin:window|is_")) return cmd === "plugin:window|is_focused" || cmd === "plugin:window|is_visible";
        if (!unmocked.has(cmd)) {
          unmocked.add(cmd);
          console.warn(`[bench] unmocked command: ${cmd}`);
        }
        return null;
    }
  },
  { shouldMockEvents: true },
);
