import { expect, test } from "@playwright/test";

// coderhelm.com/install serves the runner's install script (CloudFront maps
// /install to /install.sh, infra/lib/frontend-stack.ts). The build ships it
// whole, as a POSIX shell script that runs only once it has fully arrived.
test("the runner's install script is in the build, whole", async ({ request }) => {
  const res = await request.get("/install.sh");
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body.startsWith("#!/bin/sh\n")).toBe(true);
  // Everything is in main(), called on the last line: a download cut short runs nothing.
  expect(body.trimEnd().endsWith('main "$@"')).toBe(true);
  // It installs only GitHub releases of the platform repo, checked with cosign.
  expect(body).toContain('REPO="CoderHelm/coderhelm-platform"');
  expect(body).toContain("cosign verify-blob");
  expect(body).toMatch(/refuses to run as root|not root/);
});
