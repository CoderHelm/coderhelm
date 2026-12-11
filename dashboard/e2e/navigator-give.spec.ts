import { expect, test, type Page } from "@playwright/test";
import { openCourse, type CourseOpts, type Sent } from "./navigator-data";
import type { CourseData } from "../src/lib/navigator";

// Giving a ticket to CoderHelm to start after another one, from Navigator's
// ticket: what is picked first and why, the one request that saves the order
// and gives the ticket, the waiting state with Start now, Change and Cancel,
// an older server that ignores the start, and the drawer's words for the
// server's real shapes. Invented data: team Acme, ACME tickets.

const open = async (page: Page, path: string, opts: CourseOpts = {}, width = 1440) => {
  const sent: Sent[] = [];
  await page.addInitScript(() => localStorage.setItem("coderhelm:navigator-view", "everyone"));
  await openCourse(page, "scrum", { width, height: 900 }, sent, opts, path);
  return sent;
};
const bodies = (sent: Sent[], path: string) => sent.filter((s) => s.path === path && s.method !== "GET").map((s) => (s.body ? JSON.parse(s.body) : null));
/** ACME-251 before CoderHelm has it: no run, and CoderHelm suggests it starts after ACME-246 merges. */
const fresh251 = (d: CourseData) => {
  const i = d.items.find((x) => x.key === "ACME-251")!;
  i.run = null;
};

test("a suggested order is picked first, said in one line, and saved with the give in one request", async ({ page }) => {
  const sent = await open(page, "/navigator?item=ACME-251", { mutate: fresh251 });
  const d = page.getByTestId("navigator-ticket");
  const give = d.getByTestId("navigator-give");
  await expect(give).toHaveText("Give to CoderHelm, start after ACME-246 merges");
  await expect(d.getByTestId("navigator-give-why")).toContainText("CoderHelm suggests waiting for ACME-246");
  // The suggestion the button carries isn't shown again below it.
  await expect(d.getByTestId("navigator-ticket-suggestions").getByText("Start ACME-251 after ACME-246 merges")).toHaveCount(0);
  await give.click();
  const sheet = page.getByTestId("fy-give-sheet");
  await expect(sheet.getByRole("group", { name: "When should CoderHelm start?" })).toBeVisible();
  await expect(sheet.getByRole("radio", { name: /After another ticket/ })).toBeChecked();
  await expect(sheet.getByTestId("fy-start-why")).toContainText("CoderHelm suggests it: Read in the code");
  await expect(sheet.getByTestId("fy-start-says")).toContainText("CoderHelm waits for ACME-246 to merge, then starts by itself. Nothing needs doing then");
  const confirm = sheet.getByTestId("fy-give-confirm");
  await expect(confirm).toHaveText("Give it, start after ACME-246 merges");
  // With the plan first, it says when the plan is written.
  await sheet.getByTestId("fy-plan-first-check").check();
  await expect(sheet.getByTestId("fy-start-says")).toContainText("then plans it by itself (against the code as it is then) and asks for your OK before it codes");
  await expect(confirm).toHaveText("Give it, plan after ACME-246 merges");
  await sheet.getByTestId("fy-plan-first-check").uncheck();
  await confirm.click();
  await expect(page.getByTestId("toast").filter({ hasText: "CoderHelm has ACME-251. It waits for ACME-246 to merge, then starts by itself." })).toBeVisible();
  expect(bodies(sent, "/api/foryou/give")).toEqual([{ key: "ACME-251", plan_first: false, start_after: { ticket: "ACME-246", condition: "merged" } }]);
  // No second rule request: the give saved it.
  expect(bodies(sent, "/api/navigator/rules")).toHaveLength(0);
  // The ticket, and its card on the board, say what it waits for.
  await expect(d.getByTestId("navigator-start-wait")).toContainText("Waiting for ACME-246 to merge, then CoderHelm starts");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-testid=navigator-card][data-key=ACME-251]").getByTestId("navigator-wait")).toHaveText("Waiting for ACME-246 to merge, then CoderHelm starts");
});

test("the picker searches 80 tickets, never offers a loop, and a met condition just starts", async ({ page }) => {
  const sent = await open(page, "/navigator?item=ACME-238", {
    mutate: (d) => {
      for (let n = 0; n < 80; n++) {
        d.items.push({ key: `ACME-${600 + n}`, title: n === 41 ? "Show the gift message on the packing slip, with the sender's name and a note when it was cut short" : `Invented ticket number ${n}`, stage: "to_plan", jira_status: "To Do", assignee: { kind: "nobody", name: null }, waits_on: [], status_line: "Not started", url: null });
      }
      // ACME-241 waits for ACME-238 (and ACME-246, ACME-249 through it): ACME-238 can't wait for those.
      d.rules.push({ id: "r9", subject_key: "ACME-241", kind: "start_after", object_key: "ACME-238", condition: "merged", source: "person", evidence: [] });
    },
  });
  await page.getByTestId("navigator-give").click();
  const sheet = page.getByTestId("fy-give-sheet");
  await expect(sheet.getByRole("radio", { name: /^Now/ })).toBeChecked();
  await expect(sheet.getByTestId("fy-give-confirm")).toHaveText("Give to CoderHelm");
  await sheet.getByRole("radio", { name: /After another ticket/ }).check();
  await expect(sheet.getByTestId("fy-give-confirm")).toBeDisabled();
  await sheet.getByTestId("fy-start-picker-ticket").click();
  await expect(page.getByTestId("combo-option")).toHaveCount(88);
  await expect(page.locator("[data-testid=combo-option][data-option=ACME-241]")).toHaveCount(0);
  await page.getByTestId("combo-search").fill("packing slip");
  await expect(page.getByTestId("combo-option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(sheet.getByTestId("fy-give-confirm")).toHaveText("Give it, start after ACME-641 merges");
  // A ticket that has merged already: CoderHelm starts now, and says why.
  await sheet.getByTestId("fy-start-picker-ticket").click();
  await page.getByTestId("combo-search").fill("ACME-236");
  await page.locator("[data-testid=combo-option][data-option=ACME-236]").click();
  await expect(sheet.getByTestId("fy-start-says")).toContainText("ACME-236 has merged already, so CoderHelm starts now.");
  await expect(sheet.getByTestId("fy-give-confirm")).toHaveText("Give it, start now");
  await sheet.getByTestId("fy-give-confirm").click();
  await expect(page.getByTestId("toast").filter({ hasText: "ACME-236 has merged already, so CoderHelm starts ACME-238 now." })).toBeVisible();
  expect(bodies(sent, "/api/foryou/give")).toEqual([{ key: "ACME-238", plan_first: false, start_after: { ticket: "ACME-236", condition: "merged" } }]);
});

test("a ticket that already waits on two keeps its order unless told otherwise", async ({ page }) => {
  const sent = await open(page, "/navigator?item=ACME-249");
  await expect(page.getByTestId("navigator-give")).toHaveText("Give to CoderHelm");
  await expect(page.getByTestId("navigator-give-why")).toHaveText("Its order says to wait for ACME-246 to merge and ACME-247 to merge.");
  await page.getByTestId("navigator-give").click();
  const sheet = page.getByTestId("fy-give-sheet");
  await expect(sheet.getByRole("radio", { name: /As its order says/ })).toBeChecked();
  await expect(sheet.getByTestId("fy-give-confirm")).toHaveText("Give it, start after ACME-246 merges and ACME-247 merges");
  await sheet.getByRole("radio", { name: /^Now/ }).check();
  await expect(sheet.getByTestId("fy-start-says")).toContainText("Its order said to wait for ACME-246 to merge and ACME-247 to merge: that is removed.");
  await sheet.getByTestId("fy-give-confirm").click();
  await expect.poll(() => bodies(sent, "/api/foryou/give")).toEqual([{ key: "ACME-249", plan_first: false, start_now: true }]);
});

test("a waiting ticket starts now, changes what it waits for, or is cancelled, each read again at once", async ({ page }) => {
  const sent = await open(page, "/navigator?item=ACME-246");
  const d = page.getByTestId("navigator-ticket");
  const wait = d.getByTestId("navigator-start-wait");
  await expect(wait).toContainText("Waiting for ACME-241 to merge, then CoderHelm starts");
  await expect(wait).toContainText("It starts by itself. Nothing needs doing then.");
  await expect(d.getByTestId("navigator-plan")).toContainText("No plan yet. CoderHelm writes it when it starts");
  // Change: another ticket.
  await wait.getByTestId("navigator-start-change").click();
  await wait.getByTestId("navigator-change-picker-ticket").click();
  await page.getByTestId("combo-search").fill("ACME-244");
  await page.locator("[data-testid=combo-option][data-option=ACME-244]").click();
  await wait.getByTestId("navigator-change-save").click();
  await expect(page.getByTestId("toast").filter({ hasText: "ACME-246 now waits for ACME-244 to merge." })).toBeVisible();
  expect(bodies(sent, "/api/foryou/give/start")).toEqual([{ key: "ACME-246", start_after: { ticket: "ACME-244", condition: "merged" } }]);
  await expect(wait).toContainText("Waiting for ACME-244 to merge, then CoderHelm starts");
  // Start now.
  await wait.getByTestId("navigator-start-now").click();
  await expect(page.getByTestId("toast").filter({ hasText: "CoderHelm starts ACME-246 now." })).toBeVisible();
  expect(bodies(sent, "/api/foryou/give/start").at(-1)).toEqual({ key: "ACME-246" });
  await expect(d.getByTestId("navigator-start-wait")).toHaveCount(0);

  // Cancel, on another waiting ticket.
  await page.goto("/navigator?item=ACME-250");
  await page.getByTestId("navigator-start-wait").getByTestId("navigator-start-cancel").click();
  await page.getByRole("button", { name: "Cancel it" }).click();
  await expect.poll(() => sent.filter((x) => x.path === "/api/navigator/items/ACME-250/give-back").length).toBe(1);
});

test("an older server never starts at once when asked to wait: the rule first, then the give", async ({ page }) => {
  const sent = await open(page, "/navigator?item=ACME-251", { mutate: fresh251, oldServer: true });
  await page.getByTestId("navigator-give").click();
  await page.getByTestId("fy-give-confirm").click();
  await expect(page.getByTestId("toast").filter({ hasText: "It waits for ACME-246 to merge" })).toBeVisible();
  expect(bodies(sent, "/api/navigator/rules")).toEqual([{ subject_key: "ACME-251", kind: "start_after", object_key: "ACME-246", condition: "merged" }]);
  expect(bodies(sent, "/api/foryou/give")).toEqual([{ key: "ACME-251", plan_first: false }]);
  const order = sent.filter((s) => s.method === "POST").map((s) => s.path);
  expect(order.indexOf("/api/navigator/rules")).toBeLessThan(order.indexOf("/api/foryou/give"));
});

test("an older server with no rules gives nothing when asked to wait, and a failed give takes its rule back", async ({ page }) => {
  const sent = await open(page, "/navigator?item=ACME-251", { mutate: fresh251, oldServer: true, noRules: true });
  await page.getByTestId("navigator-give").click();
  await page.getByTestId("fy-give-confirm").click();
  await expect(page.getByTestId("fy-give-sheet")).toContainText("can’t hold a ticket for another one yet, so nothing was given");
  expect(bodies(sent, "/api/foryou/give")).toHaveLength(0);

  const page2 = await page.context().newPage();
  const sent2 = await open(page2, "/navigator?item=ACME-251", { mutate: fresh251, oldServer: true, failGive: "Jira didn't take it: the label is not allowed." });
  await page2.getByTestId("navigator-give").click();
  await page2.getByTestId("fy-give-confirm").click();
  await expect(page2.getByTestId("fy-give-sheet")).toContainText("Jira didn't take it");
  await expect.poll(() => sent2.filter((s) => s.method === "DELETE" && s.path.startsWith("/api/navigator/rules/")).length).toBe(1);
});

test("on an older server, Start now takes away the rules that hold the ticket", async ({ page }) => {
  const sent = await open(page, "/navigator?item=ACME-246", { oldServer: true });
  await page.getByTestId("navigator-start-now").click();
  await expect(page.getByTestId("toast").filter({ hasText: "CoderHelm starts ACME-246 within 15 minutes." })).toBeVisible();
  expect(sent.filter((s) => s.method === "DELETE").map((s) => s.path)).toEqual(["/api/navigator/rules/r1"]);
});

test("a rule added to a ticket CoderHelm has started says it won't pause it", async ({ page }) => {
  await open(page, "/navigator?item=ACME-241");
  const d = page.getByTestId("navigator-ticket");
  await d.getByTestId("navigator-rule-toggle").click();
  await d.getByTestId("navigator-rule-add").click();
  await expect(page.getByTestId("toast").filter({ hasText: "CoderHelm has already started ACME-241, so this won’t pause it." })).toBeVisible();
});

test("the drawer prints the server's real shapes in words: never an object, never 'none'", async ({ page }) => {
  await open(page, "/navigator?item=ACME-238", {
    mutate: (d) => {
      const it = d.items.find((i) => i.key === "ACME-238")!;
      it.status_line = "In progress in Jira; its last pull request was closed without merging";
      it.pr = { number: 512, repo: "acme/api", state: "closed", review: "none", checks: "failing", url: "https://github.com/acme/api/pull/512" };
      it.deploy = { staging: { state: "not_deployed", reason: null }, production: { state: "not_deployed", reason: null } };
      d.rules[0].evidence = [1, 2, 3, 4, 5].map((n) => ({ text: `Evidence line ${n}`, repo: "acme/api", path: `api/addresses/part_${n}.ts` }));
    },
  });
  const d = page.getByTestId("navigator-ticket");
  await expect(d.getByTestId("navigator-pr")).toHaveText("acme/api#512 (opens in a new tab) · Closed without merging");
  // Nothing merged: where it is deployed says nothing.
  await expect(d.getByTestId("navigator-deploy")).toHaveCount(0);
  await expect(d.getByTestId("navigator-stage")).toHaveText("In progress");
  const steps = d.getByTestId("navigator-stepper").getByRole("listitem");
  await expect(steps.nth(0)).toHaveAttribute("data-state", "skipped");
  await expect(steps.nth(0)).toContainText("No plan");
  await expect(d.getByTestId("navigator-plan")).toContainText("No plan yet");

  // Every ticket on the board: no raw value anywhere.
  const keys = await page.locator("[data-testid=navigator-card]").evaluateAll((els) => els.map((e) => e.getAttribute("data-key")!));
  for (const key of keys) {
    await page.goto(`/navigator?item=${key}`);
    const text = await page.getByTestId("navigator-ticket").innerText();
    expect(text, key).not.toMatch(/\[object Object\]|\bundefined\b|\bnull\b|· none|\bnone ·|not_deployed/);
  }
  await page.goto("/navigator?item=ACME-239");
  await expect(page.getByTestId("navigator-deploy")).toHaveText("Not in staging or production yet");
  await expect(page.getByTestId("navigator-pr")).toContainText("Merged");

  // Evidence past two lines opens with a click, and says it can.
  await page.goto("/navigator?item=ACME-246");
  const rule = page.getByTestId("navigator-rule").first();
  const shown = rule.locator("[data-testid=navigator-evidence]:visible");
  await expect(shown).toHaveCount(2);
  await rule.getByText("Show 3 more lines of evidence").click();
  await expect(rule.getByTestId("navigator-evidence-more")).toHaveAttribute("open", "");
  await expect(shown).toHaveCount(5);
  await expect(rule.getByText("Hide the last 3 lines of evidence")).toBeVisible();
});

test("the give and the waiting ticket fit a phone, with names a screen reader reads", async ({ page }) => {
  await open(page, "/navigator?item=ACME-246", {}, 390);
  const wait = page.getByTestId("navigator-start-wait");
  await expect(wait.getByRole("heading", { name: "Waiting for ACME-241 to merge, then CoderHelm starts" })).toBeVisible();
  for (const name of ["Start now", "Change", "Cancel"]) await expect(wait.getByRole("button", { name, exact: true })).toBeVisible();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide).toBeLessThanOrEqual(1);
});
