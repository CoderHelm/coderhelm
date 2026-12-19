// The folders macOS guards (Documents, Desktop, Downloads): whether the
// runner may read the one a clone is in, as the runner checked it on the
// machine (`folder_access` on its heartbeat). Said only when the check says
// no; a path alone is never a reason. No "@/" imports: Node reads it in
// scripts/folder-access.test.mjs.

import type { Machine } from "./local-runs";

/** The guarded folder holding `clone` ("~/Documents/code/web") that the runner can't read, as "Documents"; else null. */
export function folderBlocked(m: Pick<Machine, "folder_access">, clone: string | undefined): string | null {
  if (!clone) return null;
  const top = clone.replace(/^~\//, "").split("/")[0];
  const f = (m.folder_access ?? []).find((x) => x.folder.replace(/^~\//, "").split("/")[0].toLowerCase() === top.toLowerCase());
  return f && f.granted === false ? f.folder.replace(/^~\//, "") : null;
}
