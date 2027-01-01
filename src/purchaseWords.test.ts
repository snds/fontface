// Run with `npm run test:ui`. What the Purchases view says about a download (purchaseWords.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayWords, downloadSource, fileName, findFacts, findName } from "./purchaseWords.ts";

const contents = { fonts: ["a.otf"], families: [] as string[], licenses: [] as string[], skippedFonts: [] as string[], trial: false, tooLarge: false, unreadable: [] as string[] };

test("a download says what's in it", () => {
  assert.deepEqual(findFacts({ contents }), ["1 font", "no license file found"]);
  assert.deepEqual(findFacts({ contents: { ...contents, fonts: ["a", "b"], licenses: ["EULA.pdf"], trial: true, skippedFonts: ["a.woff"] } }), [
    "2 fonts",
    "license included",
    "looks like a trial",
    "1 web, app, or duplicate file left out",
  ]);
  assert.equal(findName({ name: "order-12.zip", contents }), "order-12.zip");
  assert.equal(findName({ name: "order-12.zip", contents: { ...contents, families: ["A", "B", "C", "D"] } }), "A, B, C +1 more");
});

test("when it was found, in words", () => {
  const now = new Date(2027, 0, 1, 9, 0);
  const at = (...d: [number, number, number, number?]) => new Date(d[0], d[1], d[2], d[3] ?? 12).getTime() / 1000;
  assert.equal(dayWords(at(2027, 0, 1, 1), now), "today");
  assert.equal(dayWords(at(2026, 11, 31, 23), now), "yesterday");
  assert.equal(dayWords(at(2026, 11, 29), now), "December 29, 2026");
  assert.equal(dayWords(at(2027, 0, 1), new Date(2027, 2, 4)), "January 1");
});

test("where it came from: only https pages open", () => {
  assert.deepEqual(downloadSource("https://www.store.example/a"), { host: "store.example", url: "https://www.store.example/a", openable: true });
  assert.equal(downloadSource("http://store.example/a")?.openable, false);
  assert.equal(downloadSource("not a page"), null);
  assert.equal(downloadSource(null), null);
  assert.equal(fileName("/Users/me/Downloads/Font.zip"), "Font.zip");
});
