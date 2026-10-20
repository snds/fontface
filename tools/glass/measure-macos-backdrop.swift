// Measures the worst backdrop Fontface's see-through window can sit on, on this Mac.
//
// Fontface's Sidebar and Whole window looks put macOS's sidebar material under the page: an
// NSVisualEffectView with material .sidebar, blending .behindWindow, that follows the window's
// active state (src-tauri/src/translucency.rs, through Tauri's window effects). The page's tints
// are checked against the worst backdrop that material makes (src/translucency.test.ts). The rule
// for finding it: draw the material over a pure black desktop for light mode and a pure white one
// for dark mode, with the window active and inactive, and take the darkest pixel (light) or the
// lightest pixel (dark). This script does exactly that and reads the pixels back off the screen.
//
//   swift tools/glass/measure-macos-backdrop.swift [outdir]
//   swift tools/glass/measure-macos-backdrop.swift --dry-run [outdir]
//
// It opens three windows of its own: a black or white backdrop just above the desktop (other
// windows stay above it, and clicks go through it), the probe, and a small second window that
// takes the focus for the inactive cases. It doesn't open Fontface, read any user data or change
// any setting, and it closes its windows when it's done. Capturing the screen needs Screen
// Recording permission for the app it's run from. More in tools/glass/README.md.

import AppKit
import ImageIO
import UniformTypeIdentifiers

let usage = """
    Usage: swift tools/glass/measure-macos-backdrop.swift [--dry-run] [outdir]

    Draws macOS's sidebar material (the one under Fontface's see-through window) over a black and
    a white desktop, with the window active and inactive, and writes results.json and the captured
    PNGs to outdir (a new folder in the temporary folder if it's left out).

      --dry-run  opens no windows and captures nothing: prints the planned cases and rectangles,
                 and checks the color math on a stand-in image
    """

/// The probe window's size, in points. The material is even across it, so it needn't be big.
let probeSize = NSSize(width: 420, height: 300)
/// The second window, which takes the focus for the inactive cases.
let otherSize = NSSize(width: 300, height: 100)
/// How far inside the probe's edges the capture stays, clear of its rounded corners and edge
/// highlight. The title bar's height comes off the top as well.
let inset: CGFloat = 32
/// Room kept around other windows, for the shadows they cast on the backdrop.
let shadowRoom: CGFloat = 64
/// How long the material gets to settle after each change (it fades between states).
let settle = Duration.seconds(1)
/// Today's guesses in src/translucency.test.ts (`WORST_BACKDROP`), for comparison.
let guesses = (light: "#999999", dark: "#737373")

func say(_ line: String = "") {
    FileHandle.standardOutput.write(Data((line + "\n").utf8))
}

// ------------------------------------------------------------------------------------- cases

enum Mode: String { case light, dark }
enum Desktop: String { case black, white }
enum Focus: String, CaseIterable { case active, inactive }

struct Case {
    let mode: Mode
    let desktop: Desktop
    /// Light over black and dark over white are the worst cases the rule asks for. The other two
    /// are for reference: how far the desktop moves the material.
    var isWorst: Bool { (mode == .light) == (desktop == .black) }
    var name: String { "\(mode.rawValue) over \(desktop.rawValue)" }
    func file(_ focus: Focus) -> String { "\(mode.rawValue)-over-\(desktop.rawValue)-\(focus.rawValue).png" }
}

let cases = [
    Case(mode: .light, desktop: .black),
    Case(mode: .dark, desktop: .white),
    Case(mode: .light, desktop: .white),
    Case(mode: .dark, desktop: .black),
]

// ---------------------------------------------------------------------------------- geometry

/// A rectangle as screencapture takes it: whole points from the top left of the main display,
/// with y going down.
struct ScreenRect: Encodable, CustomStringConvertible {
    let x, y, width, height: Int
    var argument: String { "\(x),\(y),\(width),\(height)" }
    var description: String { "x \(x), y \(y), \(width) × \(height)" }
}

/// Cocoa's screen coordinates start at the bottom left of the main display with y going up;
/// screencapture's start at its top left with y going down. Rounds inward to whole points.
func screenRect(_ r: NSRect, mainHeight: CGFloat) -> ScreenRect {
    let left = r.minX.rounded(.up), right = r.maxX.rounded(.down)
    let top = (mainHeight - r.maxY).rounded(.up), bottom = (mainHeight - r.minY).rounded(.down)
    return ScreenRect(x: Int(left), y: Int(top), width: Int(right - left), height: Int(bottom - top))
}

/// The other way, for window bounds from the window server, which count from the top left.
func cocoaRect(_ r: CGRect, mainHeight: CGFloat) -> NSRect {
    NSRect(x: r.minX, y: mainHeight - r.maxY, width: r.width, height: r.height)
}

struct Screen {
    /// The main display, in Cocoa's coordinates, and the part of it the menu bar and Dock leave.
    let frame, visible: NSRect
    let name, colorSpace: String
    let scale: CGFloat

    /// The display with the menu bar: Cocoa's coordinates start there, and so do screencapture's.
    @MainActor static func main() -> Screen {
        if let s = NSScreen.screens.first {
            return Screen(frame: s.frame, visible: s.visibleFrame, name: s.localizedName,
                          colorSpace: s.colorSpace?.localizedName ?? "unknown", scale: s.backingScaleFactor)
        }
        // No display to ask (a dry run with no window server): a 14-inch MacBook Pro's default.
        return Screen(frame: NSRect(x: 0, y: 0, width: 1512, height: 982),
                      visible: NSRect(x: 0, y: 0, width: 1512, height: 949),
                      name: "none found, so one is assumed", colorSpace: "unknown", scale: 2)
    }
}

/// Where the windows go. Worked out before any window opens, so a dry run shows the same plan.
struct Layout {
    let probe, other: NSRect
    /// The part of the probe that's captured.
    let area: NSRect
}

@MainActor func measuredArea(of probe: NSRect) -> NSRect {
    let content = NSRect(x: 0, y: 0, width: 100, height: 100)
    let titleBar = NSWindow.frameRect(forContentRect: content, styleMask: [.titled]).height - content.height
    var area = probe.insetBy(dx: inset, dy: inset)
    area.size.height -= titleBar
    return area
}

/// Puts the probe as near the middle as it can go with no other window (or its shadow) behind
/// it, since whatever is behind it shows through the material. The second window goes in the
/// corner farthest from it.
@MainActor func layout(on screen: Screen, avoiding taken: [NSRect]) -> Layout {
    let v = screen.visible
    let spare = NSSize(width: max(0, v.width - probeSize.width), height: max(0, v.height - probeSize.height))
    var spots: [NSRect] = []
    for fy in stride(from: 0.0, through: 1.0, by: 0.25) {
        for fx in stride(from: 0.0, through: 1.0, by: 0.125) {
            let origin = NSPoint(x: (v.minX + spare.width * fx).rounded(), y: (v.minY + spare.height * fy).rounded())
            spots.append(NSRect(origin: origin, size: probeSize))
        }
    }
    let gap = { (a: NSRect, b: NSRect) in hypot(a.midX - b.midX, a.midY - b.midY) }
    spots.sort { gap($0, v) < gap($1, v) }
    let reach = taken.map { $0.insetBy(dx: -shadowRoom, dy: -shadowRoom) }
    let probe = spots.first { spot in !reach.contains { $0.intersects(spot) } } ?? spots[0]

    let margin: CGFloat = 24
    let xs = [v.minX + margin, v.maxX - margin - otherSize.width]
    let ys = [v.minY + margin, v.maxY - margin - otherSize.height]
    let corners = xs.flatMap { x in ys.map { y in NSRect(origin: NSPoint(x: x, y: y), size: otherSize) } }
    let other = corners.max { gap($0, probe) < gap($1, probe) } ?? corners[0]
    return Layout(probe: probe, other: other, area: measuredArea(of: probe))
}

/// The backdrop's window level: just above the desktop and its icons, below every other window.
let backdropLevel = Int(CGWindowLevelForKey(.desktopIconWindow)) + 1

struct SeenWindow {
    let number, layer, pid: Int
    let owner: String
    /// From the top left of the main display, as the window server gives it.
    let bounds: CGRect
    /// Ordinary windows, and anything else that sits above the backdrop but below the probe
    /// (desktop widgets, say).
    var canBeBehindProbe: Bool { layer > backdropLevel && layer <= 0 }
}

/// Windows on screen that draw something, front to back. Their owners and bounds need no
/// permission (their titles would).
func onScreenWindows(_ option: CGWindowListOption, relativeTo id: CGWindowID = kCGNullWindowID) -> [SeenWindow] {
    let list = CGWindowListCopyWindowInfo(option, id) as? [[String: Any]] ?? []
    return list.compactMap { w in
        guard let number = w[kCGWindowNumber as String] as? Int,
              let layer = w[kCGWindowLayer as String] as? Int,
              (w[kCGWindowAlpha as String] as? Double ?? 1) > 0,
              let dict = w[kCGWindowBounds as String] as? NSDictionary,
              let bounds = CGRect(dictionaryRepresentation: dict as CFDictionary) else { return nil }
        return SeenWindow(number: number, layer: layer, pid: w[kCGWindowOwnerPID as String] as? Int ?? 0,
                          owner: w[kCGWindowOwnerName as String] as? String ?? "another app", bounds: bounds)
    }
}

/// Other apps' windows the probe has to keep clear of, in Cocoa's coordinates.
@MainActor func takenSpace(on screen: Screen) -> (windows: Int, rects: [NSRect]) {
    let own = Int(getpid())
    let taken = onScreenWindows(.optionOnScreenOnly).filter { $0.pid != own && $0.canBeBehindProbe }
    return (taken.count, taken.map { cocoaRect($0.bounds, mainHeight: screen.frame.height) })
}

// ---------------------------------------------------------------------------------- analysis

struct RGB: Encodable, Equatable { let r, g, b: Int }
struct Mean: Encodable { let r, g, b: Double }
struct Swatch: Encodable {
    let hex: String
    /// WCAG relative luminance, 0 to 1.
    let luminance: Double
}
struct Stats: Encodable {
    let pixels: Int
    let min, max: RGB
    let mean: Mean
    let darkest, lightest: Swatch
}

/// An 8-bit sRGB channel value, linearized for relative luminance.
let linear: [Double] = (0...255).map { v in
    let c = Double(v) / 255
    return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
}

func hex(_ r: Int, _ g: Int, _ b: Int) -> String { String(format: "#%02x%02x%02x", r, g, b) }

func rounded(_ x: Double, _ places: Double) -> Double {
    let scale = pow(10, places)
    return (x * scale).rounded() / scale
}

/// Reads an image in sRGB terms, the same terms as CSS colors: it's drawn into an sRGB bitmap,
/// so a capture tagged with the display's own profile is converted on the way.
func srgbStats(of image: CGImage) -> Stats? {
    let w = image.width, h = image.height
    guard w > 0, h > 0, let space = CGColorSpace(name: CGColorSpace.sRGB),
          let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                              space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue),
          let data = ctx.data else { return nil }
    ctx.setRenderingIntent(.relativeColorimetric)
    ctx.interpolationQuality = .none
    ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    let px = data.bindMemory(to: UInt8.self, capacity: w * h * 4)

    var (minR, minG, minB) = (255, 255, 255), (maxR, maxG, maxB) = (0, 0, 0), (sumR, sumG, sumB) = (0, 0, 0)
    var darkest = (l: Double.infinity, r: 0, g: 0, b: 0), lightest = (l: -Double.infinity, r: 0, g: 0, b: 0)
    for i in stride(from: 0, to: w * h * 4, by: 4) {
        let r = Int(px[i]), g = Int(px[i + 1]), b = Int(px[i + 2])
        minR = min(minR, r); minG = min(minG, g); minB = min(minB, b)
        maxR = max(maxR, r); maxG = max(maxG, g); maxB = max(maxB, b)
        sumR += r; sumG += g; sumB += b
        let l = 0.2126 * linear[r] + 0.7152 * linear[g] + 0.0722 * linear[b]
        if l < darkest.l { darkest = (l, r, g, b) }
        if l > lightest.l { lightest = (l, r, g, b) }
    }
    let n = Double(w * h)
    return Stats(
        pixels: w * h,
        min: RGB(r: minR, g: minG, b: minB),
        max: RGB(r: maxR, g: maxG, b: maxB),
        mean: Mean(r: rounded(Double(sumR) / n, 2), g: rounded(Double(sumG) / n, 2), b: rounded(Double(sumB) / n, 2)),
        darkest: Swatch(hex: hex(darkest.r, darkest.g, darkest.b), luminance: rounded(darkest.l, 4)),
        lightest: Swatch(hex: hex(lightest.r, lightest.g, lightest.b), luminance: rounded(lightest.l, 4)))
}

func loadImage(_ url: URL) -> CGImage? {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
    return CGImageSourceCreateImageAtIndex(source, 0, nil)
}

func writePNG(_ image: CGImage, to url: URL) -> Bool {
    guard let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else { return false }
    CGImageDestinationAddImage(dest, image, nil)
    return CGImageDestinationFinalize(dest)
}

/// Captures part of the screen as a PNG, with no sound. The image comes tagged with the display's
/// color profile.
func capture(_ area: ScreenRect, to url: URL) -> Bool {
    try? FileManager.default.removeItem(at: url)
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    p.arguments = ["-x", "-R", area.argument, url.path]
    do { try p.run() } catch { return false }
    p.waitUntilExit()
    return p.terminationStatus == 0 && FileManager.default.fileExists(atPath: url.path)
}

/// A stand-in for a capture: a gray ramp from `lo` to `hi`, tagged Display P3 the way a capture
/// is tagged with its display's profile. Grays are the same numbers in P3 and sRGB, so reading it
/// back must give the ramp's two ends.
func standIn(from lo: Int, to hi: Int) -> CGImage? {
    let w = 96, h = 24
    guard let p3 = CGColorSpace(name: CGColorSpace.displayP3),
          let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0,
                              space: p3, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
    for x in 0..<w {
        let v = CGFloat(lo + (hi - lo) * x / (w - 1)) / 255
        guard let gray = CGColor(colorSpace: p3, components: [v, v, v, 1]) else { return nil }
        ctx.setFillColor(gray)
        ctx.fill(CGRect(x: x, y: 0, width: 1, height: h))
    }
    return ctx.makeImage()
}

// ------------------------------------------------------------------------------------ report

struct Measurement: Encodable {
    let name, mode, desktop, window: String
    let worstCase: Bool
    let probe, area: ScreenRect
    let crop: String
    /// Missing when the capture failed.
    let srgb: Stats?
    let warnings: [String]
}

struct Display: Encodable {
    let name, colorSpace: String
    let widthPoints, heightPoints: Int
    let scale: Double
}

struct Worst: Encodable {
    /// The darkest pixel of light over black, active or inactive: the light, blur backdrop.
    let light: String?
    /// The lightest pixel of dark over white, active or inactive: the dark, blur backdrop.
    let dark: String?
}

struct Report: Encodable {
    let tool = "tools/glass/measure-macos-backdrop.swift"
    let dryRun: Bool
    let date: String
    let macOS: String
    let display: Display
    let material = "sidebar"
    let blending = "behindWindow"
    let state = "followsWindowActiveState"
    let reduceTransparency: Bool
    let increaseContrast: Bool
    let worstBackdrop: Worst
    let measurements: [Measurement]
}

func worst(of ms: [Measurement]) -> Worst {
    let light = ms.filter { $0.mode == "light" && $0.desktop == "black" }.compactMap { $0.srgb?.darkest }
    let dark = ms.filter { $0.mode == "dark" && $0.desktop == "white" }.compactMap { $0.srgb?.lightest }
    return Worst(light: light.min { $0.luminance < $1.luminance }?.hex,
                 dark: dark.max { $0.luminance < $1.luminance }?.hex)
}

@MainActor func report(dryRun: Bool, screen: Screen, measurements: [Measurement]) -> Report {
    Report(
        dryRun: dryRun,
        date: ISO8601DateFormatter().string(from: Date()),
        macOS: ProcessInfo.processInfo.operatingSystemVersionString,
        display: Display(name: screen.name, colorSpace: screen.colorSpace, widthPoints: Int(screen.frame.width),
                         heightPoints: Int(screen.frame.height), scale: Double(screen.scale)),
        reduceTransparency: NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency,
        increaseContrast: NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast,
        worstBackdrop: worst(of: measurements),
        measurements: measurements)
}

func save(_ report: Report, in out: URL) throws {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
    try encoder.encode(report).write(to: out.appendingPathComponent("results.json"))
}

func printTable(_ report: Report) {
    let widths = [18, 10, 10, 10, 20, 13, 13]
    func line(_ cells: [String]) -> String {
        zip(cells, widths + [0]).map { cell, w in cell.padding(toLength: max(w, cell.count), withPad: " ", startingAt: 0) }.joined()
    }
    let channels = { (c: RGB) in "\(c.r) \(c.g) \(c.b)" }
    say(line(["case", "window", "darkest", "lightest", "mean r g b", "min", "max", "pixels"]))
    var referenceShown = false
    for m in report.measurements {
        if !m.worstCase && !referenceShown {
            say("for reference:")
            referenceShown = true
        }
        guard let s = m.srgb else {
            say(line([m.name, m.window, "not captured"]))
            continue
        }
        let mean = String(format: "%.1f %.1f %.1f", s.mean.r, s.mean.g, s.mean.b)
        say(line([m.name, m.window, s.darkest.hex, s.lightest.hex, mean, channels(s.min), channels(s.max), "\(s.pixels)"]))
    }
    for m in report.measurements {
        for w in m.warnings { say("! \(m.name), \(m.window): \(w)") }
    }
    say()
    say("Worst-case backdrops, for the blur tint recipes:")
    say("  light: \(report.worstBackdrop.light ?? "not measured")  the darkest pixel of light over black (today's guess: \(guesses.light))")
    say("  dark:  \(report.worstBackdrop.dark ?? "not measured")  the lightest pixel of dark over white (today's guess: \(guesses.dark))")
}

let permissionHelp = """
    The screen couldn't be captured. Give the app you ran this from (Terminal, iTerm or your
    editor) permission in System Settings › Privacy & Security › Screen & System Audio Recording
    (called Screen Recording before macOS 15). Then quit and reopen that app, and run this again.
    """

// ------------------------------------------------------------------------------------ dry run

/// Everything but the windows and the capture: the plan, then the color math and the report on
/// stand-in images.
@MainActor func dryRun(out: URL) -> Int32 {
    let screen = Screen.main()
    let taken = takenSpace(on: screen)
    let plan = layout(on: screen, avoiding: taken.rects)
    let h = screen.frame.height
    let area = screenRect(plan.area, mainHeight: h)

    say("Dry run: no windows open and nothing is captured.")
    say("Main display: \(screen.name): \(Int(screen.frame.width)) × \(Int(screen.frame.height)) points at \(String(format: "%g", screen.scale))x, color space \(screen.colorSpace).")
    say("Rectangles are in points from the top left of the main display, as screencapture takes them.")
    say("  probe window:   \(screenRect(plan.probe, mainHeight: h))")
    say("  captured area:  \(area)")
    say("  second window:  \(screenRect(plan.other, mainHeight: h))")
    say("  other apps' windows on screen, kept clear of: \(taken.windows)")
    say("Screen Recording permission: \(CGPreflightScreenCaptureAccess() ? "given" : "not given, so a real run would stop and say how to give it").")
    say()
    say("Planned captures, each after \(settle.components.seconds) second to settle:")
    for c in cases {
        for f in Focus.allCases {
            say("  \(c.name), \(f.rawValue): screencapture -x -R \(area.argument) \(c.file(f))")
        }
    }
    say()

    do { try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true) } catch {
        say("Couldn't make the folder \(out.path): \(error.localizedDescription)")
        return 1
    }
    let (lo, hi) = (0x20, 0xe0)
    var measurements: [Measurement] = []
    for c in cases {
        for f in Focus.allCases {
            let url = out.appendingPathComponent(c.file(f))
            guard let image = standIn(from: lo, to: hi), writePNG(image, to: url),
                  let back = loadImage(url), let stats = srgbStats(of: back) else {
                say("Couldn't write and read back the stand-in image \(url.path).")
                return 1
            }
            let near = { (c: RGB, v: Int) in abs(c.r - v) <= 1 && abs(c.g - v) <= 1 && abs(c.b - v) <= 1 }
            guard near(stats.min, lo), near(stats.max, hi) else {
                say("The sRGB conversion is off: a P3 ramp from \(hex(lo, lo, lo)) to \(hex(hi, hi, hi)) read back as \(stats.darkest.hex) to \(stats.lightest.hex).")
                return 1
            }
            measurements.append(Measurement(
                name: c.name, mode: c.mode.rawValue, desktop: c.desktop.rawValue, window: f.rawValue, worstCase: c.isWorst,
                probe: screenRect(plan.probe, mainHeight: h), area: area, crop: c.file(f), srgb: stats, warnings: []))
        }
    }
    let r = report(dryRun: true, screen: screen, measurements: measurements)
    do { try save(r, in: out) } catch {
        say("Couldn't write results.json: \(error.localizedDescription)")
        return 1
    }
    say("Stand-in images (a gray ramp from \(hex(lo, lo, lo)) to \(hex(hi, hi, hi))), not measurements:")
    printTable(r)
    say()
    say("The color math checks out. Wrote results.json and \(measurements.count) stand-in PNGs to \(out.path)")
    return 0
}

// -------------------------------------------------------------------------------- measuring

@MainActor final class Bench: NSObject, NSApplicationDelegate {
    let out: URL
    let screen = Screen.main()
    var plan: Layout!
    var backdrop: NSWindow!, probe: NSWindow!, other: NSWindow!

    init(out: URL) { self.out = out }

    func applicationDidFinishLaunching(_ notification: Notification) {
        Task { exit(await run()) }
    }

    func run() async -> Int32 {
        plan = layout(on: screen, avoiding: takenSpace(on: screen).rects)
        openWindows()
        defer { closeWindows() }

        guard await focus(probe) else {
            say("The probe window never came to the front, so nothing was measured.")
            return 1
        }
        let crowded = surroundings()
        if !crowded.isEmpty {
            say("The probe window needs clear space around it, since what's behind it shows through.")
            say("\(crowded.joined(separator: " ")) Move those windows away from it. Waiting 30 seconds.")
            if !(await wait(upTo: .seconds(30)) { self.surroundings().isEmpty }) {
                say("Going on anyway: results.json marks the cases they spoil.")
            }
            _ = await focus(probe)
        }

        var measurements: [Measurement] = []
        for c in cases {
            backdrop.backgroundColor = c.desktop == .black ? .black : .white
            backdrop.display()
            probe.appearance = NSAppearance(named: c.mode == .light ? .aqua : .darkAqua)
            for f in Focus.allCases {
                let m = await measure(c, f)
                if m.srgb == nil {
                    say(permissionHelp)
                    return 1
                }
                measurements.append(m)
            }
        }
        closeWindows()

        let r = report(dryRun: false, screen: screen, measurements: measurements)
        do { try save(r, in: out) } catch {
            say("Couldn't write results.json: \(error.localizedDescription)")
            return 1
        }
        say()
        printTable(r)
        say()
        say("Wrote results.json and \(measurements.count) PNGs to \(out.path)")
        return 0
    }

    func openWindows() {
        // Pure black or white over the whole main display, just above the desktop and its icons.
        let backdrop = NSWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
        backdrop.level = NSWindow.Level(rawValue: backdropLevel)
        backdrop.backgroundColor = .black
        backdrop.isOpaque = true
        backdrop.hasShadow = false
        backdrop.ignoresMouseEvents = true
        backdrop.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
        backdrop.isReleasedWhenClosed = false
        backdrop.setFrame(screen.frame, display: true)
        backdrop.orderFrontRegardless()

        // Fontface's window, minus the page: an overlay title bar over the material.
        let probe = NSWindow(contentRect: plan.probe, styleMask: [.titled, .fullSizeContentView], backing: .buffered, defer: false)
        probe.title = "Backdrop probe"
        probe.titlebarAppearsTransparent = true
        probe.isOpaque = false
        probe.backgroundColor = .clear
        probe.isReleasedWhenClosed = false
        let material = NSVisualEffectView()
        material.material = .sidebar
        material.blendingMode = .behindWindow
        material.state = .followsWindowActiveState
        probe.contentView = material
        probe.setFrame(plan.probe, display: true)
        if probe.frame != plan.probe {
            plan = Layout(probe: probe.frame, other: plan.other, area: measuredArea(of: probe.frame))
        }

        let other = NSWindow(contentRect: plan.other, styleMask: [.titled], backing: .buffered, defer: false)
        other.title = "Measuring"
        other.isReleasedWhenClosed = false
        other.setFrame(plan.other, display: false)
        if let content = other.contentView {
            let note = NSTextField(wrappingLabelWithString: "Measuring the sidebar material. It takes about 15 seconds; please leave these windows alone.")
            note.frame = content.bounds.insetBy(dx: 16, dy: 12)
            content.addSubview(note)
        }
        other.orderFront(nil)

        (self.backdrop, self.probe, self.other) = (backdrop, probe, other)
    }

    func closeWindows() {
        for window in [probe, other, backdrop] {
            window?.orderOut(nil)
            window?.close()
        }
    }

    /// Makes `window` the key window of the active app. If macOS won't let a script come to the
    /// front on its own, asks for a click.
    func focus(_ window: NSWindow) async -> Bool {
        NSApp.activate()
        window.makeKeyAndOrderFront(nil)
        if await wait(upTo: .seconds(2), until: { NSApp.isActive && window.isKeyWindow }) { return true }
        say("Click the window titled “\(window.title)” to bring it to the front. Waiting 30 seconds.")
        return await wait(upTo: .seconds(30)) { NSApp.isActive && window.isKeyWindow }
    }

    func wait(upTo limit: Duration, until done: () -> Bool) async -> Bool {
        let end = ContinuousClock.now + limit
        while !done() {
            if ContinuousClock.now >= end { return false }
            try? await Task.sleep(for: .milliseconds(100))
        }
        return true
    }

    /// Windows between the backdrop and the probe (or close enough for their shadows to reach
    /// under it), which would show through the material, and any window over the captured area.
    /// A window as big as the whole display above the probe is taken for an invisible overlay.
    func surroundings() -> [String] {
        let h = screen.frame.height
        let reach = plan.area.insetBy(dx: -shadowRoom, dy: -shadowRoom)
        let behind = onScreenWindows(.optionOnScreenBelowWindow, relativeTo: CGWindowID(probe.windowNumber))
            .filter { $0.canBeBehindProbe && cocoaRect($0.bounds, mainHeight: h).intersects(reach) }
        let over = onScreenWindows(.optionOnScreenAboveWindow, relativeTo: CGWindowID(probe.windowNumber))
            .map { (window: $0, rect: cocoaRect($0.bounds, mainHeight: h)) }
            .filter { $0.rect.intersects(plan.area) && !$0.rect.contains(screen.frame) }
            .map(\.window)
        var notes: [String] = []
        if !behind.isEmpty { notes.append("Behind the probe: \(Set(behind.map(\.owner)).sorted().joined(separator: ", ")).") }
        if !over.isEmpty { notes.append("Over the probe: \(Set(over.map(\.owner)).sorted().joined(separator: ", ")).") }
        return notes
    }

    func measure(_ c: Case, _ f: Focus) async -> Measurement {
        var warnings: [String] = []
        _ = await focus(f == .active ? probe : other)
        try? await Task.sleep(for: settle)
        let asWanted = f == .active ? NSApp.isActive && probe.isKeyWindow : !probe.isKeyWindow && !probe.isMainWindow
        if !asWanted {
            warnings.append(f == .active ? "The probe wasn't the active window when captured." : "The probe was still the active window when captured.")
        }
        warnings += surroundings()

        let h = screen.frame.height
        let area = screenRect(plan.area, mainHeight: h)
        let url = out.appendingPathComponent(c.file(f))
        let stats = capture(area, to: url) ? loadImage(url).flatMap { srgbStats(of: $0) } : nil
        if let s = stats, s.min == s.max {
            let bare = c.desktop == .black ? 0 : 255
            if s.min == RGB(r: bare, g: bare, b: bare) {
                warnings.append("Only the bare \(c.desktop.rawValue) desktop came out: the probe window wasn't in the capture.")
            }
        }
        return Measurement(
            name: c.name, mode: c.mode.rawValue, desktop: c.desktop.rawValue, window: f.rawValue, worstCase: c.isWorst,
            probe: screenRect(plan.probe, mainHeight: h), area: area, crop: c.file(f), srgb: stats, warnings: warnings)
    }
}

// ------------------------------------------------------------------------------------- start

let arguments = Array(CommandLine.arguments.dropFirst())
if arguments.contains("-h") || arguments.contains("--help") {
    say(usage)
    exit(0)
}
let unknown = arguments.filter { $0.hasPrefix("-") && $0 != "--dry-run" }
let folders = arguments.filter { !$0.hasPrefix("-") }
if !unknown.isEmpty || folders.count > 1 {
    say(usage)
    exit(2)
}
let stamp: String = {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd-HHmmss"
    return f.string(from: Date())
}()
let out = folders.first.map { URL(fileURLWithPath: $0, isDirectory: true) }
    ?? FileManager.default.temporaryDirectory.appendingPathComponent("fontface-backdrop-\(stamp)", isDirectory: true)

MainActor.assumeIsolated {
    if arguments.contains("--dry-run") { exit(dryRun(out: out.standardizedFileURL)) }

    if NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency {
        say("Reduce transparency is on (System Settings › Accessibility › Display), so macOS draws the")
        say("material solid and Fontface's window isn't see-through. Turn it off to measure, then back on.")
        exit(1)
    }
    if !CGPreflightScreenCaptureAccess() {
        say(permissionHelp)
        exit(1)
    }
    if NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast {
        say("Increase contrast is on, so these numbers are for that setting.")
    }
    do { try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true) } catch {
        say("Couldn't make the folder \(out.path): \(error.localizedDescription)")
        exit(1)
    }
    say("Measuring macOS's sidebar material over a black and a white desktop. It takes about 15 seconds;")
    say("please leave the windows alone.")

    let app = NSApplication.shared
    app.setActivationPolicy(.regular)
    // A menu with Quit, so Command-Q stops it.
    let quit = NSMenu()
    quit.addItem(withTitle: "Quit", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    let appItem = NSMenuItem()
    appItem.submenu = quit
    app.mainMenu = NSMenu()
    app.mainMenu?.addItem(appItem)

    let bench = Bench(out: out.standardizedFileURL)
    app.delegate = bench
    app.run()
}
