import { expect, test, type Page } from "@playwright/test";
import { openForYou } from "./foryou-data";
import { openCourse } from "./navigator-data";
import { me, mockLocal, runDetail, runLocal } from "./local-runs-mock";

// How a person starts their own ticket, and why a run stayed in the cloud:
// assigning a ticket in Jira starts nothing, so For you and Navigator say
// how to start one assigned to them that nothing started; and a run whose
// Jira account two people claim, or whose name doesn't match, says so with
// the code that settles it. Invented data: Acme, BOOK and ACME tickets,
// Dana Ortiz.

const SHOTS = process.env.JOURNEY_SHOTS;
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };

async function shot(page: Page, name: string, testId?: string) {
  if (!SHOTS) return;
  if (testId) await page.getByTestId(testId).first().screenshot({ path: `${SHOTS}/${name}.png` });
  else await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

for (const [label, vp] of [["desktop", DESK], ["phone", PHONE]] as const) {
  test(`For you: a ticket assigned to you that nothing started says how to start it (${label})`, async ({ page }) => {
    await openForYou(page, "busy", vp);
    const row = page.locator('[data-testid="fy-ticket"][data-ticket="BOOK-112"]');
    await expect(row).toContainText("Assigned to you: Give it or add the label to start");
    // A ticket already started in Jira by the person says its status instead.
    await expect(page.locator('[data-testid="fy-ticket"][data-ticket="BOOK-109"]')).not.toContainText("Assigned to you");
    await row.scrollIntoViewIfNeeded();
    await shot(page, `foryou-assigned-${label}`, "fy-sprint");
    await row.getByTestId("fy-assigned-give").click();
    await expect(page.getByTestId("fy-give-sheet")).toBeVisible();
  });

  test(`Navigator: your ticket that nothing started says how to start it (${label})`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("coderhelm:navigator-view", "mine"));
    const tweak = (d: import("../src/lib/navigator").CourseData) => {
      d.view = "mine";
      d.items = d.items.filter((i) => i.assignee.kind === "person");
      for (const i of d.items) if (i.key === "ACME-251") i.run = null;
    };
    if (label === "desktop") {
      await openCourse(page, "scrum", vp, [], { tweak });
      const card = page.locator("[data-testid=navigator-card][data-key=ACME-251]");
      await expect(card.getByTestId("navigator-assigned")).toHaveText("Assigned to you: Give it or add the label to start");
      await card.scrollIntoViewIfNeeded();
      await shot(page, `navigator-assigned-${label}`);
      await card.click();
    } else {
      // A phone opens the ticket from its stage list; the drawer is the same.
      await openCourse(page, "scrum", vp, [], { tweak }, "/navigator?item=ACME-251");
    }
    const d = page.getByTestId("navigator-ticket");
    await expect(d.getByTestId("navigator-give-why")).toContainText("Assigned to you: Give it or add the label to start");
    await expect(d.getByTestId("navigator-give")).toBeVisible();
    await shot(page, `navigator-assigned-drawer-${label}`);
  });

  for (const [why, words] of [
    ["jira_link_contested", "Two people claim this Jira account"],
    ["jira_name_mismatch", "Jira name doesn't match the person who confirmed this account"],
  ] as const) {
    test(`The run page says why a ${why} run is in the cloud, with the code that settles it (${label})`, async ({ page }) => {
      await page.setViewportSize(vp);
      await mockLocal(page, {
        local: { run_id: "run_412", local: false, placement: { stage: "decided", executor: "cloud", why, mine: false, can_local: false, can_cloud: false } } as never,
        run: runDetail({ current_pass: "implement" }),
        me: me(),
      });
      await page.goto("/runs/detail?id=run_412&tab=overview");
      await expect(page.getByTestId("run-where-line")).toHaveText("Runs in CoderHelm's cloud");
      await expect(page.getByTestId("run-where-reason")).toContainText(words);
      const confirm = page.getByTestId("run-where-fix");
      await expect(confirm).toHaveText("Confirm it's me");
      await expect(confirm).toHaveAttribute("href", /^\/foryou\/?\?jira=code$/);
      await shot(page, `run-${why}-${label}`);
    });
  }
}

test("For you opens the Jira code at once from a run page's Confirm", async ({ page }) => {
  await openForYou(page, "busy", DESK);
  await page.route("**/api/foryou/link/jira", (r) =>
    r.request().method() === "POST" ? r.fulfill({ json: { code: "ABCD-EFGH-JKMN-PQRS", expires_at: new Date(Date.now() + 15 * 60_000).toISOString(), steps: [] } }) : r.fallback(),
  );
  await page.goto("/foryou?jira=code");
  await expect(page.getByText("ABCD-EFGH-JKMN-PQRS")).toBeVisible();
  await expect(page).not.toHaveURL(/jira=code/);
});

test("Activity links each follow-up ticket a run filed, with why", async ({ page }) => {
  await page.setViewportSize(DESK);
  await mockLocal(page, {
    local: runLocal({ executor: "cloud", route_reason: "unassigned", state: null, person_name: "", machine_name: "", progress: [] }),
    run: runDetail({
      status: "completed",
      progress_notes: [
        { message: "Filed 2 of 2 follow-up tickets: ACME-91, ACME-92", timestamp: new Date(Date.now() - 60_000).toISOString() },
        { message: "Filed ACME-91: Put an authorizer on the admin routes. Why: The admin routes take requests without a check. https://acme.atlassian.net/browse/ACME-91", timestamp: new Date(Date.now() - 50_000).toISOString() },
      ],
    }),
    me: me(),
  });
  await page.goto("/runs/detail?id=run_412&tab=activity");
  const link = page.getByRole("link", { name: /Filed ACME-91: Put an authorizer on the admin routes\. Why: The admin routes take requests without a check\./ });
  await expect(link).toHaveAttribute("href", "https://acme.atlassian.net/browse/ACME-91");
  await shot(page, "activity-followups-desktop");
});
