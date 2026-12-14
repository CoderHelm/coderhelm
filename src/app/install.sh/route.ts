import fs from "node:fs";
import path from "node:path";

// coderhelm.com/install: the CoderHelm runner's install script, for
// `curl -fsSL https://coderhelm.com/install | sh`. CloudFront serves
// /install from this file (infra/lib/frontend-stack.ts) as plain text.
//
// The script is a copy of coderhelm-platform's scripts/runner/install.sh
// (src/content/runner-install.sh). It never downloads the runner from this
// site: it fetches a GitHub release of CoderHelm/coderhelm-platform and
// checks its signature first, so this copy only has to be current, never
// trusted with a binary. Refresh it with:
//   gh api -H "Accept: application/vnd.github.raw" \
//     "repos/CoderHelm/coderhelm-platform/contents/scripts/runner/install.sh?ref=main" > src/content/runner-install.sh

export const dynamic = "force-static";

export function GET() {
  const script = fs.readFileSync(path.join(process.cwd(), "src", "content", "runner-install.sh"), "utf8");
  return new Response(script, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
