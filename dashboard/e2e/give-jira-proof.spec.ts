import { expect, test, type Page, type Route } from "@playwright/test";
import { openCourse, type Sent } from "./navigator-data";
import { hers, PREVIEW } from "./give-all-data";

// Giving a ticket when Jira hasn't confirmed which account is the person's
// (a pick or a match, or no link): the Give sheet and the Give all panel say
// so in place and confirm it there, never sending the person to another
// page. With a code, the sheet asks again by itself and shows the preview
// once Jira has confirmed; with Atlassian sign-in, the same sheet opens again
// on return. Invented data: team Acme, ACME tickets, Dana Ortiz.

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const NEED = (atlassian: boolean) => ({
  error: "Another member of your team also fits Dana Ortiz in Jira, so your pick alone can't say it's you. Confirm it with a code from Jira and the ticket is given.",
  needs: "jira_proof",
  jira: { state: "unproven", name: "Dana Ortiz", method: "manual", why: "contested" },
  atlassian,
});

interface World {
  proven: boolean;
  sent: Sent[];
}

async function open(page: Page, opts: { atlassian?: boolean; path?: string } = {}) {
  const w: World = { proven: false, sent: [] };
  await page.addInitScript(() => localStorage.setItem("coderhelm:navigator-view", "everyone"));
  await openCourse(
    page,
    "scrum",
    { width: 1440, height: 900 },
    w.sent,
    {
      mutate: hers,
      before: async (p) => {
        // Until the code is used in Jira, every give answers that it needs proof.
        await p.route((url) => url.hostname === "localhost" && url.pathname === "/api/foryou/give", async (route) => {
          if (route.request().method() === "GET" && !w.proven) return json(route, NEED(!!opts.atlassian), 409);
          return route.fallback();
        });
        await p.route((url) => url.hostname === "localhost" && url.pathname === "/api/foryou/link/jira", async (route) => {
          w.sent.push({ method: route.request().method(), path: "/api/foryou/link/jira", body: "" });
          return json(route, { code: "ABCD-EFGH-JKMN", expires_at: new Date(Date.now() + 15 * 60_000).toISOString(), steps: [], atlassian: !!opts.atlassian });
        });
        await p.route((url) => url.hostname === "localhost" && url.pathname.startsWith("/api/navigator/give-all"), async (route) => {
          const path = new URL(route.request().url()).pathname;
          if (path === "/api/navigator/give-all/preview") return json(route, w.proven ? PREVIEW : { ...PREVIEW, linked: false, proof: NEED(!!opts.atlassian) });
          if (path === "/api/navigator/give-all") return json(route, { sprint: { id: "71", name: "Sprint 14" }, queue: null, can_give: true, offer: null });
          return route.fallback();
        });
      },
    },
    opts.path ?? "/navigator?item=ACME-251",
  );
  return w;
}

test("the Give sheet confirms the person in place with a code and shows the preview once Jira has", async ({ page }) => {
  const w = await open(page);
  await page.getByTestId("navigator-give").click();
  const sheet = page.getByTestId("fy-give-sheet");
  const proof = sheet.getByTestId("give-proof");
  await expect(proof).toContainText("Confirm it's you in Jira");
  await expect(proof.getByTestId("give-proof-why")).toContainText("Dana Ortiz");
  // No dead end: nothing sends the person to another page.
  await expect(sheet).not.toContainText("For you page");
  await expect(sheet.getByText("The preview couldn't be read")).toHaveCount(0);
  await expect(proof.getByTestId("give-proof-atlassian")).toHaveCount(0);
  await proof.getByTestId("give-proof-code").click();
  await expect(proof.getByTestId("give-proof-value")).toHaveText("ABCD-EFGH-JKMN");
  await expect(proof.getByTestId("give-proof-wait")).toContainText("Waiting for Jira");
  expect(w.sent.filter((s) => s.path === "/api/foryou/link/jira" && s.method === "POST")).toHaveLength(1);
  // The person uses the code in Jira: the sheet carries on by itself.
  w.proven = true;
  await expect(proof).toHaveCount(0, { timeout: 10_000 });
  await expect(sheet.getByTestId("fy-give-confirm")).toBeVisible();
  await expect(sheet.getByRole("group", { name: "When should CoderHelm start?" })).toBeVisible();
});

test("with Atlassian sign-in, one click leaves for Atlassian and the same sheet opens again on return", async ({ page }) => {
  await open(page, { atlassian: true });
  await page.getByTestId("navigator-give").click();
  const proof = page.getByTestId("fy-give-sheet").getByTestId("give-proof");
  const button = proof.getByTestId("give-proof-atlassian");
  await expect(button).toHaveText("Confirm with Atlassian");
  const href = (await button.getAttribute("href")) ?? "";
  expect(href).toContain("/auth/atlassian-link?return_to=");
  expect(decodeURIComponent(href.split("return_to=")[1])).toContain("/navigator");
  // The code stays one click away.
  await expect(proof.getByTestId("give-proof-code")).toHaveText("Use a code from Jira");
  // Leaving keeps the sheet; coming back opens it again.
  await page.route((url) => url.pathname === "/auth/atlassian-link", (route) => route.fulfill({ status: 204, body: "" }));
  await button.click();
  const kept = await page.evaluate(() => sessionStorage.getItem("coderhelm.give-after-link"));
  expect(kept).toContain("ACME-251");
  await page.reload();
  await expect(page.getByTestId("fy-give-sheet").getByTestId("give-proof")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("coderhelm.give-after-link"))).toBeNull();
});

test("Give all confirms the person in place too, then shows the list to give", async ({ page }) => {
  const w = await open(page, { path: "/navigator" });
  await page.getByTestId("navigator-give-all").click();
  const panel = page.getByTestId("give-all-panel");
  const proof = panel.getByTestId("give-all-unlinked");
  await expect(proof).toContainText("Confirm it's you in Jira");
  await expect(panel).not.toContainText("For you page");
  await expect(panel.getByTestId("give-all-confirm")).toBeDisabled();
  await proof.getByTestId("give-all-unlinked-code").click();
  await expect(proof.getByTestId("give-all-unlinked-value")).toHaveText("ABCD-EFGH-JKMN");
  w.proven = true;
  await expect(proof).toHaveCount(0, { timeout: 10_000 });
  await expect(panel.getByTestId("give-all-confirm")).toBeEnabled();
});
