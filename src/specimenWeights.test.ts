import assert from "node:assert/strict";
import { test } from "node:test";
import { spread, weightLines } from "./specimenWeights.ts";

const face = (key: string, weight: number, more: { italic?: boolean; width?: number; variable?: boolean } = {}) => ({
  key,
  style: key,
  primary: { weight, width: more.width ?? 5, italic: more.italic ?? false, variable: more.variable ?? false },
});

test("spread keeps the first and the last", () => {
  assert.deepEqual(spread([1, 2, 3], 4), [1, 2, 3]);
  assert.deepEqual(spread([1, 2, 3, 4, 5, 6, 7], 4), [1, 3, 5, 7]);
});

test("one line per weight, in the chosen style's slant and width", () => {
  const faces = [face("Bold", 700), face("Regular", 400), face("Italic", 400, { italic: true }), face("Condensed", 300, { width: 3 }), face("Book", 400)];
  assert.deepEqual(weightLines(faces, faces[1]).map((l) => l.name), ["Regular", "Bold"]);
  // The chosen style stands for its own weight.
  assert.deepEqual(weightLines(faces, faces[4]).map((l) => l.name), ["Book", "Bold"]);
  // The only italic: nothing to set beside it.
  assert.deepEqual(weightLines(faces, faces[2]), []);
});

test("a variable style's weights come from its axis", () => {
  const v = face("Variable", 400, { variable: true });
  const at = (min: number, max: number) => weightLines([v], v, [{ tag: "wght", min, max }]).map((l) => l.wght);
  assert.deepEqual(at(300, 600), [300, 400, 500, 600]);
  assert.deepEqual(at(100, 900), [100, 400, 600, 900]);
  assert.deepEqual(at(400, 450), []);
  assert.deepEqual(weightLines([v], v, [{ tag: "opsz", min: 8, max: 144 }]), []);
});
