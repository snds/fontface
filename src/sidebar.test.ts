// Run with `npm run test:ui`. The sidebar's sections, menus and counts (sidebar.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { addMenu, countClass, countShown, ROW_ACTIONS_CLASS, SECTIONS, sectionMenu, sectionOf, sourceRevealed, stylesSaid, type MenuLine } from "./sidebar.ts";

const labels = (lines: MenuLine[]) => lines.map((l) => (l === "-" ? "-" : l.label));

test("Library rows and the tag groups always show their counts; sources and tags only on hover or when viewed", () => {
  assert.equal(countShown("library", false), "always");
  assert.equal(countShown("group", false), "always");
  assert.equal(countShown("source", false), "hover");
  assert.equal(countShown("tag", false), "hover");
  assert.equal(countShown("source", true), "always", "the place being viewed shows its count");
  assert.equal(countShown("tag", true), "always");
});

test("a hidden count keeps its room, and a row with its own buttons swaps the count for them", () => {
  assert.equal(countClass("always", false), "");
  assert.equal(countClass("always", true), "group-has-[:focus-visible]/item:hidden group-hover/item:hidden");
  // Keyboard focus only: a click focuses the row's button on Windows and Linux, and the row just
  // picked must keep showing its count there.
  for (const shown of ["always", "hover"] as const)
    for (const swaps of [false, true]) assert.doesNotMatch(countClass(shown, swaps), /focus-within/);
  assert.doesNotMatch(ROW_ACTIONS_CLASS, /focus-within/);
  assert.match(ROW_ACTIONS_CLASS, /group-has-\[:focus-visible\]\/item:flex/);
  // Hidden but still taking its room, so names never move when it shows.
  assert.match(countClass("hover", false), /^invisible /);
  assert.match(countClass("hover", false), /group-hover\/item:visible/);
  assert.match(countClass("hover", false), /group-has-\[:focus-visible\]\/item:visible/);
  // With buttons of its own, hover and focus show the buttons, not the count.
  assert.match(countClass("hover", true), /^invisible /);
  assert.doesNotMatch(countClass("hover", true), /:visible/);
});

test("screen readers hear counts in words", () => {
  assert.equal(stylesSaid(1), "1 style");
  assert.equal(stylesSaid(0), "0 styles");
  assert.equal(stylesSaid(12345), `${(12345).toLocaleString()} styles`);
});

test("the + menu makes a tag, adds a folder, and imports fonts you bought and tags", () => {
  assert.deepEqual(labels(addMenu({ purchases: true, tags: true })), ["New Tag…", "Add Folder…", "-", "Import Purchased Fonts…", "Import Tags…"]);
  // Only what the sidebar shows (Settings › Sidebar).
  assert.deepEqual(labels(addMenu({ purchases: false, tags: true })), ["New Tag…", "Add Folder…", "-", "Import Tags…"]);
  assert.deepEqual(labels(addMenu({ purchases: true, tags: false })), ["Add Folder…", "-", "Import Purchased Fonts…"]);
  assert.deepEqual(labels(addMenu({ purchases: false, tags: false })), ["Add Folder…"]);
  for (const line of addMenu({ purchases: true, tags: true })) {
    if (line === "-") continue;
    // Menu items show their words, so they have no tooltip.
    assert.ok(!("tip" in line), `${line.label} has no tooltip`);
    assert.ok(line.icon, `${line.label} has an icon`);
  }
});

test("each section's menu has its commands, and closes or opens it", () => {
  assert.deepEqual(labels(sectionMenu("sources", { open: true })), ["Add Folder…", "-", "Collapse Section"]);
  assert.deepEqual(labels(sectionMenu("sources", { open: false })), ["Add Folder…", "-", "Expand Section"]);
  assert.deepEqual(labels(sectionMenu("tags", { open: true, anyTags: true, anyNested: true })), [
    "New Tag…",
    "Import Tags…",
    "Export Tags…",
    "-",
    "Open All Tags",
    "Close All Tags",
    "-",
    "Collapse Section",
  ]);
  // Open and Close All Tags only when some tag has tags inside it.
  assert.deepEqual(labels(sectionMenu("tags", { open: true, anyTags: true, anyNested: false })), ["New Tag…", "Import Tags…", "Export Tags…", "-", "Collapse Section"]);
  // Export is greyed out with no tags.
  const none = sectionMenu("tags", { open: true, anyTags: false, anyNested: false });
  const exportTags = none.find((l) => l !== "-" && l.id === "exportTags");
  assert.ok(exportTags && exportTags !== "-" && exportTags.disabled);
});

test("the toolbar names the section a place is in", () => {
  assert.equal(sectionOf({ kind: "all" }), "Library");
  assert.equal(sectionOf({ kind: "active" }), "Library");
  assert.equal(sectionOf({ kind: "installed" }), "Sources");
  assert.equal(sectionOf({ kind: "service", id: "google" }), "Sources");
  assert.equal(sectionOf({ kind: "folder", id: 3 }), "Sources");
  assert.equal(sectionOf({ kind: "tag", id: 3 }), "Tags");
  assert.notEqual(SECTIONS.sources.openId, SECTIONS.tags.openId);
});

test("the view moving to a source opens a collapsed Sources, so it keeps its row", () => {
  assert.equal(sourceRevealed(null, "folder:12"), true, "Add Folder… from All Fonts");
  assert.equal(sourceRevealed("fontbook", "purchases"), true, "Import Purchased Fonts… from another source");
  assert.equal(sourceRevealed("purchases", "purchases"), false, "collapsing Sources with a source in view keeps it collapsed");
  assert.equal(sourceRevealed("folder:12", null), false, "leaving for All Fonts or a tag");
  assert.equal(sourceRevealed(null, null), false);
});
