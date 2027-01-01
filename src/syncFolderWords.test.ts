import assert from "node:assert/strict";
import { test } from "node:test";
import { folderWords } from "./sync/folderWords.ts";

test("a cloud drive's folder reads by the drive's name", () => {
  assert.equal(folderWords("/Users/demo/Library/Mobile Documents/com~apple~CloudDocs"), "iCloud Drive › Fontface Sync");
  assert.equal(folderWords("/Users/demo/Library/CloudStorage/GoogleDrive-demo@example.com/My Drive/Apps/"), "Google Drive › My Drive › Apps › Fontface Sync");
  assert.equal(folderWords("/Users/demo/Library/CloudStorage/OneDrive-Personal"), "OneDrive › Fontface Sync");
});

test("any other folder keeps its path", () => {
  assert.equal(folderWords("/Volumes/Studio/Shared"), "/Volumes/Studio/Shared/Fontface Sync");
  assert.equal(folderWords("C:\\Users\\demo\\Sync"), "C:\\Users\\demo\\Sync\\Fontface Sync");
});
