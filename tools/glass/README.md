# Glass: measuring the backdrop

These tools measure what Fontface's see-through window (Settings › General › Translucent window)
can sit on at worst. The tints in `src/app-extension.css` are checked for readable text against that
worst case (`src/translucency.test.ts`). For the blur look, today's worst cases are guesses. This
folder replaces them with numbers measured on a real Mac.

## The rule

1. Draw the real material over a pure black desktop for light mode, and over a pure white
   desktop for dark mode.
2. Do it on real hardware (not a virtual machine or a screen share), with the window both active
   and inactive.
3. Take the darkest pixel (light mode) or the lightest pixel (dark mode). That pixel is the
   worst-case backdrop.

Why black and white: light mode puts dark text on a light tint, so the darker the backdrop, the
worse the text reads. Dark mode is the reverse. No desktop is darker than black or lighter than
white, so what the material makes of them bounds every real desktop.

## macOS

### What it measures

Fontface's Sidebar and Whole window looks use the same material: an `NSVisualEffectView` with the
sidebar material, blending what's behind the window, and following the window's active state
(`src-tauri/src/translucency.rs`, applied through Tauri's window effects). It goes flatter while
the window isn't the active one. `measure-macos-backdrop.swift` draws that same view, with the same
settings, under the same kind of title bar.

The plain look (Linux) has no material. The desktop shows as it is, so its worst cases are pure
black and pure white, and there's nothing to measure.

### How it works

1. A borderless window covers the main display in pure black or white, just above the desktop
   and its icons. Other windows stay above it, and clicks go through it.
2. The probe window holds the material, set to light or dark.
3. For each case, the script makes the probe the active window, waits a second for the material
   to settle, and captures an area inside it with `screencapture`. The area stays clear of the
   title bar, the rounded corners and the edges. Then it makes a second, small window active, so
   the probe goes inactive, and captures again.
4. It converts each capture from the display's color profile to sRGB, the space CSS colors are
   in. Then it reports, per case: the lowest, highest and mean value of each channel, the darkest
   and lightest pixel by relative luminance, and the pixel count.

The cases are light over black and dark over white (the worst cases), plus light over white and
dark over black for reference.

Whatever sits behind the probe shows through it, so the script puts the probe where no other
window is. If no spot is clear, it names the windows in the way and waits for you to move them.

It doesn't open Fontface, read your files or change any setting. It closes its windows when it's
done.

### Run it

It needs macOS 14 or later, and Swift (from Xcode, or from the Command Line Tools:
`xcode-select --install`). From the repository's root folder:

```bash
swift tools/glass/measure-macos-backdrop.swift              # results go to a new folder in the temporary folder
swift tools/glass/measure-macos-backdrop.swift <folder>     # or to a folder you choose
swift tools/glass/measure-macos-backdrop.swift --dry-run    # no windows, no capture: see below
```

- **Permission.** Capturing the screen needs Screen Recording permission for the app you run it
  from (Terminal, iTerm or your editor). Turn it on in System Settings › Privacy & Security ›
  Screen & System Audio Recording, then quit and reopen that app. Without it, the script stops
  and says so.
- **Reduce transparency.** With it on (System Settings › Accessibility › Display), macOS draws the
  material solid, and the script stops. Turn it off to measure, and back on afterwards if you use
  it.
- **Hands off.** A run takes about 15 seconds. Leave the mouse and keyboard alone. If macOS won't
  let the script come to the front by itself, it asks you to click its window. Command-Q stops it.
- **More than one Mac.** Run it on each Mac and display you can (built-in and external), and keep
  the worst numbers.

`--dry-run` does everything except open windows and capture the screen. It prints the planned
cases and rectangles, then checks the color conversion and the report on stand-in images, and
writes those to the folder too.

### What comes out

- A table in the terminal, ending with the two numbers that matter: the light and dark worst-case
  backdrops.
- `results.json`, with the same numbers. `worstBackdrop.light` and `worstBackdrop.dark` are the
  two that matter. It also records the rectangles (in points from the top left of the main
  display), the display and its color profile, the macOS version, and any warnings, such as
  another window behind the probe.
- One PNG per case, as captured. Each is tagged with the display's color profile; the numbers in
  `results.json` are already converted to sRGB.

## What the numbers feed

Today the blur look's worst-case backdrops are guesses: `#999999` in light mode and `#737373` in
dark mode (`WORST_BACKDROP` in `src/translucency.test.ts`). The measured `worstBackdrop.light`
and `worstBackdrop.dark` replace them, as the bottom layer of the light, blur and dark, blur tint
recipes.

Each surface's tint opacity is then the lowest value, in 1% steps, at which every recipe on that
surface still passes its contrast floor over that backdrop: text, muted text, borders and the
focus ring. If the real light backdrop is lighter than the guess (or the real dark one darker),
the tints can be more see-through.

## Windows and Linux

These come later.

- Windows 11's Mica is tinted from the desktop picture, not from the windows behind, so it needs
  its own method. It comes with the first Windows build.
- Linux has no standard blur. Its plain look shows the desktop as it is, so pure black and pure
  white are already its worst cases.
