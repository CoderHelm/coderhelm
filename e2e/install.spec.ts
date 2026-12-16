import { expect, test } from "@playwright/test";

// coderhelm.com/install is a redirect to coderhelm-platform's own
// scripts/runner/install.sh (infra/lib/frontend-stack.ts,
// RUNNER_INSTALL_SCRIPT), so the site build carries no copy of it.
test("the site build carries no copy of the runner's install script", async ({ request }) => {
  const res = await request.get("/install.sh");
  expect(res.status()).not.toBe(200);
});
