import { expect, test } from "@playwright/test";
import { capture, prepare, SHOTS_DIR } from "./landing-shots-kit";
import { LINUX, machine, me, mockLocal } from "./local-runs-mock";

// About this Mac on Your machine, and the two switches for sharing the
// machine with a run, from invented data, dark and light. Only runs with
// LANDING_SHOTS_DIR set (see landing-shots-kit.ts).

test.skip(!SHOTS_DIR, "LANDING_SHOTS_DIR not set");
test.beforeEach(({ page }) => prepare(page));

const NOTES = [
  { kind: "proxy_not_set_up", detail: "proxy.acme.dev:3128", line: "Your shell uses an HTTPS proxy (proxy.acme.dev:3128) that CoderHelm wasn't given.", fix: "Runs pass it on to Claude. To make it the runner's own too, run: coderhelm setup --proxy <url>", warn: true },
  { kind: "custom_ca", line: "Runs trust your organization's own certificate authority.", fix: "If a run can't reach a registry, check the CA file still exists: coderhelm setup --ca <file>", warn: false },
  { kind: "keychain_dialog", line: "macOS may ask whether claude can use your login keychain, where Claude's sign-in for runs is kept.", fix: "If it asks, choose Always Allow. A run waits for that answer; after 15 minutes without one it stops and CoderHelm's cloud carries on.", warn: true },
  { kind: "commits_unsigned", line: "Commits CoderHelm pushes are signed and show Verified on GitHub.", fix: "Runs never use your own signing key, so 1Password or Touch ID never holds one up.", warn: false },
  { kind: "kept_awake", line: "This Mac stays awake while a run goes, when it's plugged in.", fix: "A closed lid still sleeps most Macs; the run picks up when it wakes.", warn: false },
];

for (const [name, viewport] of [["", { width: 1440, height: 1600 }], ["-phone", { width: 390, height: 1800 }]] as const) {
  test.describe(`size${name || "-1440"}`, () => {
    test.use({ viewport, deviceScaleFactor: 2 });

    test("about this mac", async ({ page }) => {
      await mockLocal(page, { me: me({ machines: [machine({ notes: NOTES }), LINUX] }) });
      await page.goto("/machine");
      const card = page.getByTestId("machine-notes");
      await expect(card).toBeVisible();
      await capture(page, `machine-notes${name}`, card);
    });

    test("sharing the machine", async ({ page }) => {
      await mockLocal(page);
      await page.goto("/machine/settings?id=dev_mac");
      const row = page.getByTestId("setting-keep-awake");
      await expect(row).toBeVisible();
      await row.scrollIntoViewIfNeeded();
      await capture(page, `machine-sharing${name}`, page.locator("section", { has: row }).first());
    });
  });
}
