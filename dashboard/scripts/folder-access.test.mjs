// Unit tests for the one line about a folder macOS guards: only when the
// runner checked and was refused. `node --test scripts/folder-access.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { folderBlocked } from "../src/lib/folder-access.ts";

test("a clone in Documents says nothing until the runner checked and was refused", () => {
  const clone = "~/Documents/code/web";
  assert.equal(folderBlocked({}, clone), null);
  assert.equal(folderBlocked({ folder_access: [{ folder: "Documents", granted: null }] }, clone), null);
  assert.equal(folderBlocked({ folder_access: [{ folder: "Documents", granted: true }] }, clone), null);
  assert.equal(folderBlocked({ folder_access: [{ folder: "Documents", granted: false }] }, clone), "Documents");
  assert.equal(folderBlocked({ folder_access: [{ folder: "~/Desktop", granted: false }] }, "~/Desktop/api"), "Desktop");
});

test("a clone outside the guarded folders never gets the line", () => {
  assert.equal(folderBlocked({ folder_access: [{ folder: "Documents", granted: false }] }, "~/code/web"), null);
  assert.equal(folderBlocked({ folder_access: [{ folder: "Documents", granted: false }] }, ""), null);
});
