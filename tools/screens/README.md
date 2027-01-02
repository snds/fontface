# Screenshot bench

Takes the same screenshots of Fontface's main screens every time, so one commit's look can be
compared with another's. It's the baseline for the Unicron migration: shoot before a change,
shoot after, and compare.

It runs the real app's front end in a headless browser, with a stand-in back end that answers
from fixed data. No Rust build is needed.

## Run it

From the project folder:

```sh
npm run screens -- [--root <dir>] [--label <name>] [--only <pattern>]
```

`npm run screens` runs `node tools/screens/shoot.mjs`, so either form works.

- `--root <dir>`: the checkout to shoot. The default is this one. Another worktree works too,
  such as one of an older commit. It needs its own `node_modules`; a link to this checkout's
  will do.
- `--label <name>`: the output folder's name. The default is the root's short commit, with
  `-dirty` added when tracked files have uncommitted changes.
- `--only <pattern>`: takes only the shots whose names match this regular expression, such as
  `settings`, `dark-window` or `^library-`.

The shots go to `tools/screens/out/<label>/`, which git ignores. Open `index.html` there to see
them all on one page. A full run takes about a minute.

To shoot an older commit next to the current one:

```sh
git worktree add ../fontface-old <commit>
ln -s "$PWD/node_modules" ../fontface-old/node_modules
npm run screens -- --root ../fontface-old
npm run screens
```

Two runs of the same code give byte-identical files, so `cmp` or any image diff tool shows what
changed.

## What it needs

- macOS. Some of the fixed fonts are macOS's own (Avenir Next, Georgia, Menlo and others). The
  rest are the IBM Plex files in `node_modules`.
- A headless Chromium. The bench uses the newest `chrome-headless-shell` in Playwright's cache
  (`~/Library/Caches/ms-playwright/chromium_headless_shell-*`). If there's none, install one with
  `npx playwright install chromium-headless-shell`, or set `FONTFACE_SCREENS_BROWSER` to a
  Chromium binary.
- The project's `node_modules`. The bench uses the Vite, React plugin and Tailwind plugin the
  project already has, and adds no packages.

## The shots

Each screen is taken in light and dark, and with each translucency choice: Off, Sidebar and
Whole window. That's 7 screens × 2 themes × 3 choices = 42 shots, at 1280 × 800 and twice the
pixels.

| Screen | What it shows |
|---|---|
| `library-tiles` | All Fonts as Tiles |
| `library-rows` | All Fonts as Rows |
| `library-table` | All Fonts as a Table |
| `row-selected` | A selected row, with a red, a purple and a gray tag on it |
| `compare-lines`, `compare-columns` | Two families in Compare, each way |
| `pair` | Two families in Pair |
| `font-page` | IBM Plex Sans's page, on the Specimen tab |
| `settings` | Settings, on General |
| `menu` | The menu for IBM Plex Sans's row (right-click) |
| `dialog` | Remove from Library, asking about IBM Plex Sans |
| `message` | The message after a rescan found a file it couldn't read |
| `dialog-long` | Restoring tags, in the smallest window (560 tall), where the dialog's middle scrolls |

Files are named `<screen>-<theme>-<translucency>.png`, such as `settings-dark-sidebar.png`.

## How it stays the same every run

- **Fixed data.** `mock.ts` answers every command the screens use, from the same fonts, folders,
  tags and settings each time. The clock is fixed at 1 June 2026, so dates and "Recently Added"
  don't drift.
- **Same settings for the page.** Each shot starts from a fresh page and empty storage. It runs
  as on a Mac, in US English and in UTC.
- **Nothing moving.** `page.html` turns off transitions, animations, smooth scrolling and the
  blinking text cursor. Each shot waits until the fonts have loaded and the page has stopped
  changing. The pointer is moved off the window before each shot, so nothing shows as hovered.
- **No network.** The bench answers every request the page makes itself. It opens no port.

## What it doesn't show

- **It renders in Chromium, not WebKit.** Fontface runs in the system web view, which is WebKit
  on macOS. Text rendering, blur and some controls differ a little between the two. Compare
  shots from this bench with each other, not with the running app.
- **Translucency is a stand-in.** A browser can't show the desktop behind the window. So
  `page.html` paints a fixed backdrop with bold shapes and blurs it, and the app's see-through
  tints sit on top of that. The real macOS material also tints and saturates what's behind, and
  changes when the window is inactive. Use these shots to see what changed between commits, not
  to measure contrast against a real desktop.
- **macOS fonts can change.** A different macOS version may ship slightly different system font
  files. Compare shots taken on the same Mac.

## Keeping the stand-in back end current

The app's commands are in `src/api.ts`, `src/tags/api.ts` and `src/sync/api.ts`. When one changes:

- Update `mock.ts` to match.
- Check its data against the app's types: `npx tsc --noEmit -p tools/screens`.
- Run the bench. It lists any command `mock.ts` doesn't answer, and anything else the page
  reported, after the shots.

To add a screen, add an entry to `SCREENS` in `shoot.mjs`, with what opens it.
