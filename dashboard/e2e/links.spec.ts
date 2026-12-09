import { expect, test } from "@playwright/test";
import {
  commitUrl, compareUrl, fileUrl, isGithubUrl, issueUrl, jiraBase, parseRepoRef, prPanelHref, prUrl, prUrlOrRepo, repoUrl, reviewSessionHref, runHref,
  setLinkContext, ticketUrl, userUrl, validRepo,
} from "../src/lib/links";
import { overview } from "./prs-overview-data";
import { mockOverview } from "./prs-overview-mock";
import { detail } from "./prs-data";

// Every link the dashboard builds comes from src/lib/links.ts. These tests run
// it over invented data shaped like the real thing (owner/name repos, a run
// that has no repo at all, a ticket run's issue number 0, an enterprise host,
// a Jira site as the team's connection stores it), then click a chart point.

test("GitHub links: owner/name, a positive number, every segment encoded", () => {
  expect(prUrl("acme/web", 42)).toBe("https://github.com/acme/web/pull/42");
  expect(issueUrl("acme/web", "7")).toBe("https://github.com/acme/web/issues/7");
  expect(repoUrl("Acme-Inc/web.app")).toBe("https://github.com/Acme-Inc/web.app");
  expect(commitUrl("acme/web", "9fceb02d0ae598e95dc970b74767f19372d61af8")).toBe("https://github.com/acme/web/commit/9fceb02d0ae598e95dc970b74767f19372d61af8");
  expect(compareUrl("acme/web", "v1.0", "v1.1+rc")).toBe("https://github.com/acme/web/compare/v1.0...v1.1%2Brc");
  expect(fileUrl("acme/web", "HEAD", "/src/a b/c#d.ts", 12)).toBe("https://github.com/acme/web/blob/HEAD/src/a%20b/c%23d.ts#L12");
  expect(fileUrl("acme/web", "abc1234", "src/x.ts", 0)).toBe("https://github.com/acme/web/blob/abc1234/src/x.ts");
  expect(userUrl("octo-cat")).toBe("https://github.com/octo-cat");
  expect(userUrl("dependabot[bot]")).toBe("https://github.com/dependabot%5Bbot%5D");
});

test("what can't name a place builds no link", () => {
  // Real runs of ticket work carry no repo ("/") and issue number 0.
  expect(validRepo("/")).toBeNull();
  expect(prUrl("/", 3)).toBeNull();
  expect(prUrl("", 3)).toBeNull();
  expect(prUrl("acme", 3)).toBeNull();
  expect(prUrl("acme/web", 0)).toBeNull();
  expect(issueUrl("acme/web", 0)).toBeNull();
  expect(prUrl("acme/web", "x")).toBeNull();
  expect(commitUrl("acme/web", "not a sha")).toBeNull();
  expect(fileUrl("acme/web", "HEAD", "")).toBeNull();
  expect(userUrl("a/b")).toBeNull();
  expect(prUrlOrRepo("acme/web", 0)).toBe("https://github.com/acme/web");
});

test("an enterprise host moves every GitHub link, and only those", () => {
  expect(prUrl("acme/web", 5, { githubHost: "git.acme.example" })).toBe("https://git.acme.example/acme/web/pull/5");
  expect(prUrl("acme/web", 5, { githubHost: "https://git.acme.example/" })).toBe("https://git.acme.example/acme/web/pull/5");
  expect(isGithubUrl("https://git.acme.example/acme/web/pull/5", { githubHost: "git.acme.example" })).toBe(true);
  expect(isGithubUrl("https://github.com/acme/web/pull/5", { githubHost: "git.acme.example" })).toBe(false);
  expect(isGithubUrl("https://github.com.evil.example/x")).toBe(false);
  setLinkContext({ githubHost: "git.acme.example" });
  expect(issueUrl("acme/web", 1)).toBe("https://git.acme.example/acme/web/issues/1");
  setLinkContext({ githubHost: "github.com" });
  expect(issueUrl("acme/web", 1)).toBe("https://github.com/acme/web/issues/1");
});

test("Jira tickets use the team's own site, however its connection spells it", () => {
  expect(ticketUrl("ACME-12", "https://acme.atlassian.net")).toBe("https://acme.atlassian.net/browse/ACME-12");
  expect(ticketUrl("ACME-12", "acme.atlassian.net/")).toBe("https://acme.atlassian.net/browse/ACME-12");
  expect(ticketUrl("ACME-12", "jira.acme.example:8443")).toBe("https://jira.acme.example:8443/browse/ACME-12");
  expect(ticketUrl("ACME-12", null)).toBeNull();
  expect(ticketUrl("acme/web#12", "acme.atlassian.net")).toBeNull();
  expect(ticketUrl("ACME-", "acme.atlassian.net")).toBeNull();
  expect(jiraBase("https://x y")).toBeNull();
  setLinkContext({ jiraSite: "https://other.atlassian.net" });
  expect(ticketUrl("OPS-3")).toBe("https://other.atlassian.net/browse/OPS-3");
  setLinkContext({ jiraSite: null });
});

test("this dashboard's own pages take the subject in the query, encoded", () => {
  expect(runHref("01ABC")).toBe("/runs/detail?id=01ABC");
  expect(runHref("a b&c")).toBe("/runs/detail?id=a+b%26c");
  expect(runHref("01ABC", { tab: "changes" })).toBe("/runs/detail?id=01ABC&tab=changes");
  expect(runHref("01ABC", { output: "r.md" })).toBe("/runs/detail?id=01ABC&output=r.md#outputs");
  expect(reviewSessionHref("s 1")).toBe("/reviewer/session?id=s%201");
  expect(prPanelHref("acme/web", 42, "org=acme")).toBe("/prs?org=acme&pr=acme%2Fweb%2342");
  expect(prPanelHref("/", 42)).toBeNull();
});

test("a pull request named in text is found", () => {
  expect(parseRepoRef("see acme/web#42 now")).toEqual({ repo: "acme/web", number: 42 });
  expect(parseRepoRef("https://github.com/acme/web/pull/9")).toEqual({ repo: "acme/web", number: 9 });
  expect(parseRepoRef("nothing here")).toBeNull();
});

test("clicking a point on the aging chart opens that pull request, with its GitHub link", async ({ page }) => {
  await mockOverview(page, "normal");
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId("aging-dot").first()).toBeAttached();
  const first = overview("normal").aging.dots[0];
  const dot = page.locator(`[data-testid="aging-dot"][href*="${encodeURIComponent(first.key)}"]`).first();
  await dot.scrollIntoViewIfNeeded();
  const mark = (await dot.locator("path, circle, rect, polygon").first().boundingBox())!;
  const at = { x: mark.x + mark.width / 2, y: mark.y + mark.height / 2 };
  await page.mouse.move(at.x, at.y);
  await expect(page.getByTestId("aging-tip-go")).toContainText("Click or press Enter");
  expect(await page.getByTestId("aging-chart").evaluate((el) => getComputedStyle(el).cursor)).toBe("pointer");
  await page.mouse.click(at.x, at.y);
  await expect(page).toHaveURL(/\/prs\/?\?.*pr=/, { timeout: 60_000 });
  const panel = page.getByTestId("pr-detail");
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("link", { name: /Open on GitHub/ })).toHaveAttribute("href", detail().pr.url as string);
});

test("a chart point is reached with the keyboard and Enter opens its pull request", async ({ page }) => {
  await mockOverview(page, "normal");
  await page.goto("/prs/overview?org=acme");
  const dot = page.getByTestId("aging-dot").first();
  await dot.focus();
  await expect(page.getByTestId("aging-tip")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/prs\/?\?.*pr=/, { timeout: 60_000 });
  await expect(page.getByTestId("pr-detail")).toBeVisible();
});
