import assert from "node:assert/strict";
import { test } from "node:test";
import { cssContent, sentenceName } from "./characterName.ts";

test("names read as sentences", () => {
  assert.equal(sentenceName("LATIN SMALL LETTER SHARP S"), "Latin small letter sharp s");
  assert.equal(sentenceName("LATIN CAPITAL LETTER A"), "Latin capital letter A");
  assert.equal(sentenceName("LATIN SMALL LETTER A"), "Latin small letter a");
  assert.equal(sentenceName("CJK UNIFIED IDEOGRAPH-5B57"), "CJK unified ideograph-5B57");
  assert.equal(sentenceName("HYPHEN-MINUS"), "Hyphen-minus");
});

test("CSS content takes the code", () => {
  assert.equal(cssContent(0xdf), 'content: "\\00DF";');
  assert.equal(cssContent(0x1f600), 'content: "\\1F600";');
});
