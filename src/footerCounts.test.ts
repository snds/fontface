// Run with `npm run test:ui`. The toolbar's counts (footerCounts.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { adobeCountText, catalogCountText, libraryCountText, placeCountText } from "./footerCounts.ts";

test("the library's count says every family and style, in full words", () => {
  assert.equal(libraryCountText(2514, 11047), "2,514 families · 11,047 styles");
  assert.equal(libraryCountText(1, 1), "1 family · 1 style");
  assert.equal(libraryCountText(1, 12), "1 family · 12 styles");
  assert.equal(libraryCountText(0, 0), "0 families · 0 styles");
  assert.equal(libraryCountText(1234567, 1234567), "1,234,567 families · 1,234,567 styles", "never shortened");
});

test("a catalog's count says how many families, of how many, and how many you downloaded", () => {
  assert.equal(catalogCountText(1918, 1918, 644), "1,918 families · 644 downloaded");
  assert.equal(catalogCountText(312, 1918, 644), "312 of 1,918 families · 644 downloaded");
  assert.equal(catalogCountText(1, 1, 0), "1 family · 0 downloaded");
  assert.equal(catalogCountText(0, 1918, 1), "0 of 1,918 families · 1 downloaded");
});

test("beside a place's name: what's listed, and how many are on", () => {
  assert.equal(placeCountText(2514, 11047, 312), "2,514 families · 11,047 styles · 312 on");
  assert.equal(placeCountText(1, 1, 0), "1 family · 1 style · 0 on");
  assert.equal(placeCountText(1, 1, 1, true), "1 style · 1 on");
});

test("Adobe Fonts: how many families Creative Cloud has on", () => {
  assert.equal(adobeCountText(3, 3), "3 families on");
  assert.equal(adobeCountText(1, 3), "1 of 3 families on");
});
