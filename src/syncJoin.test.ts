// Run with `npm run test:ui`. What the window says before this computer joins others that sync.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computerNames, joinFacts } from "./sync/joinWords.ts";

test("names the computers it joins", () => {
  assert.equal(computerNames(["Work MacBook"]), "Work MacBook");
  assert.equal(computerNames(["Work MacBook", "Office PC", "Studio Mac"]), "Work MacBook and 2 more");
});

test("says what joining does for two computers, and for more", () => {
  const two = joinFacts({ computers: ["Work MacBook"], settingsFrom: "Work MacBook" }, "Mac");
  assert.equal(two.tags, "Tags and families from both Macs are combined.");
  assert.equal(two.fonts, "Fonts on at either Mac turn on at both, if the file is there.");
  assert.equal(two.settings, null, "the dialog asks about settings instead");
  const three = joinFacts({ computers: ["Work MacBook", "Office PC"], settingsFrom: null }, "Mac");
  assert.equal(three.tags, "Tags and families from all your Macs are combined.");
  assert.equal(three.fonts, "Fonts on at any Mac turn on at all of them, if the file is there.");
  assert.match(three.settings ?? "", /^This Mac's settings are shared/);
});
