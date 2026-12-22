import type { Page } from "@playwright/test";
import { iso, machine, me, mockLocal, policy } from "./local-runs-mock";

// Your machine with the shape of a real install, in invented words: one
// machine just connected, six repos under one long org name, the person's
// own Claude settings suggesting the same 19 commands for every repo, three
// scripts of each repo's own, nothing run yet, and the team's token limit
// reached. Plus a sparse (1 repo, no suggestions) and a heavy (12 repos, 40
// suggestions) version of it. Used by machine-page.spec.ts and
// machine-page-shots.spec.ts.

export const ORG = "Fernway-Online-Shop-Engineering";

const NAMES = ["terraform_platform", "stock-reservations-api", "checkout-web", "shop-mobile-app", "data_pipelines", "fulfillment-service"];
const MORE = ["catalog-store", "price-tables", "staff-scheduler", "invoice_exports", "warehouse-sensors", "fernway-docs-site"];

/** The commands a person's own Claude settings allow, as the runner suggests them for each repo. */
export const GLOBAL_19 = [
  "rtk aws *", "rtk wc *", "rtk gh *", "git reset *", "git commit *", "date -u -v-3d +%s *", "rtk git status *",
  "rtk git diff *", "rtk npm test *", "npm run lint *", "git log *", "git checkout *", "rtk cargo test *", "rtk grep *",
  "rtk ls *", "git add *", "git stash *", "rtk pytest *", "make test *",
];

const EXTRA_21 = [
  "pnpm install *", "pnpm run build *", "pnpm run typecheck *", "yarn test *", "go test *", "go vet *", "cargo clippy *",
  "cargo fmt *", "python -m pytest *", "ruff check *", "terraform fmt *", "terraform validate *", "echo *", "sleep *",
  "rtk tail *", "kubectl get pods *", "git push *", "rtk curl *", "find . -name *.log -mtime +7 -delete *", "head -n 50 *", "bundle exec rspec *",
];

const SCRIPTS: Record<string, [string, string][]> = {
  terraform_platform: [["make plan-local *", "Makefile"], ["make fmt *", "Makefile"], ["make validate *", "Makefile"]],
  "stock-reservations-api": [["pnpm run test *", "package.json"], ["pnpm run lint *", "package.json"], ["pnpm run db:migrate *", "package.json"]],
  "checkout-web": [["npm run test *", "package.json"], ["npm run lint *", "package.json"], ["npm run build *", "package.json"]],
  "shop-mobile-app": [["yarn test *", "package.json"], ["yarn lint *", "package.json"], ["yarn typecheck *", "package.json"]],
  data_pipelines: [["make test *", "Makefile"], ["make lint *", "Makefile"], ["make dbt-compile *", "Makefile"]],
  "fulfillment-service": [["go test ./... *", "Makefile"], ["make lint *", "Makefile"], ["make build *", "Makefile"]],
};

const NOTES = [
  { kind: "proxy_not_set_up", detail: "proxy.fernway.test:3128", line: "Your shell uses an HTTPS proxy (proxy.fernway.test:3128) that CoderHelm wasn't given.", fix: "Runs pass it on to Claude. To make it the runner's own too, run: coderhelm setup --proxy <url>", warn: true },
  { kind: "keychain_dialog", line: "macOS may ask whether claude can use your login keychain, where Claude's sign-in for runs is kept.", fix: "If it asks, choose Always Allow. A run waits for that answer; after 15 minutes without one it stops and CoderHelm's cloud carries on.", warn: true },
  { kind: "commits_unsigned", line: "Commits CoderHelm pushes are signed and show Verified on GitHub.", fix: "Runs never use your own signing key, so 1Password or Touch ID never holds one up.", warn: false },
];

function suggestionsFor(repos: string[], global: string[]) {
  return repos.flatMap((full) => {
    const name = full.split("/")[1];
    const own = (SCRIPTS[name] ?? [["make test *", "Makefile"], ["make lint *", "Makefile"], ["make build *", "Makefile"]]).map(([shape, from]) => ({ repo: full, shape, from, default: true }));
    return [...own, ...global.map((shape) => ({ repo: full, shape, from: "your Claude settings" }))];
  });
}

export type Shape = "real" | "sparse" | "heavy";

/** The /api/local-runs/me answer for one of the three shapes. */
export function machineMe(shape: Shape = "real") {
  const names = shape === "sparse" ? NAMES.slice(1, 2) : shape === "heavy" ? [...NAMES, ...MORE] : NAMES;
  const repos = names.map((n) => `${ORG}/${n}`);
  const global = shape === "sparse" ? [] : shape === "heavy" ? [...GLOBAL_19, ...EXTRA_21] : GLOBAL_19;
  const base = me();
  return me({
    settings: {
      ...(base.settings as Record<string, unknown>),
      repos,
      slots: 2,
      allowed_commands: shape === "sparse" ? {} : { dev_mac: [{ shape: "docker compose up *", repo: repos[1], note: "Removed from the repo's defaults", on: false }, { shape: "just seed *", repo: repos[0], note: "You said Always on Dec 15, from FWY-88", on: true }] },
      allowed_domains: shape === "sparse" ? {} : { dev_mac: [{ host: "api.staging.fernway.test", repo: repos[1], note: "You said Always on Dec 15, from FWY-91", on: true }] },
    },
    machines: [
      machine({
        machine_name: "Dana's MacBook Pro",
        claude_version: "2.4.1",
        runner_version: "0.5.0",
        auth: "org_plan",
        running: [],
        last_seen: iso(0),
        repos: repos.map((repo, i) => ({ repo, ready: !(shape !== "sparse" && i === 3), ...(shape !== "sparse" && i === 3 ? { code: "toolchain_missing", tool: "node 22" } : {}) })),
        suggestions: suggestionsFor(repos, global),
        notes: NOTES,
      }),
    ],
    queue: [],
    recent: [],
    stats: null,
    email: "dana@fernway.test",
  });
}

/** Mocks every call Your machine makes, with the team's token limit reached. */
export async function mockMachinePage(page: Page, shape: Shape = "real") {
  const db = await mockLocal(page, { me: machineMe(shape), policy: policy({ allowable_commands: [], repos: [] }) });
  // After mockLocal, so this answer wins: the month's tokens are used up.
  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/usage", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ month: "2026-12", total_tokens: 50_000_000, tokens_in: 30_000_000, tokens_out: 20_000_000, total_runs: 0, max_tokens: 50_000_000 }) }),
  );
  return db;
}
