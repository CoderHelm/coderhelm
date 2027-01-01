import { expect, test, type Page, type Route } from "@playwright/test";

// A team of its own for another GitHub account: asked about after GitHub,
// made once, opened. And switching teams never leaves the last team's data
// on the screen, in this tab or another. Every API call is answered here.

const GH = "/settings/integrations/github/";
const ASKED = `${GH}?github_link=choose_team`;
const NEW = { kind: "new_team", account: "dana-reyes", account_type: "User", repositories: 4, current_team: "Northwind" };
const YOURS = { kind: "yours", account: "dana-reyes", team: { team_id: "t_2", org: "dana-reyes" } };
const OF_ORG = [{ name: "northwind/storefront", enabled: true, ticket_source: "github", onboard_status: "ready" }];
const OF_MINE = ["dana-reyes/recipes", "dana-reyes/blog"].map((name) => ({ name, enabled: false, ticket_source: "github" }));

type Mock = {
  /** The session's team; every page of the context shares it, as a cookie is. */
  team: "t_1" | "t_2";
  two: boolean;
  role: string;
  choice: unknown;
  /** Answers the next Create or Switch with this instead. */
  fail?: { status: number; body: unknown };
  hold?: Promise<void>;
  posts: { path: string; body: string | null }[];
  went: string[];
};

async function mock(page: Page, o: Partial<Mock> = {}): Promise<Mock> {
  const w: Mock = { team: "t_1", two: false, role: "owner", choice: null, posts: [], went: [], ...o };
  await answer(page, w);
  return w;
}

async function answer(page: Page, w: Mock) {
  const json = (r: Route, b: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
  await page.route((u) => u.hostname !== "localhost", (r) => r.abort());
  await page.route((u) => u.hostname === "localhost" && /^\/(api|auth)\//.test(u.pathname), async (r) => {
    const url = new URL(r.request().url());
    const p = url.pathname;
    const mine = w.team === "t_2";
    if (p === "/auth/github") {
      w.went.push(url.search);
      return r.fulfill({ status: 200, contentType: "text/html", body: "<p>GitHub</p>" });
    }
    if (r.request().method() === "POST" && (p === "/api/teams/switch" || p === "/api/github/team-choice")) {
      w.posts.push({ path: p, body: r.request().postData() });
      await w.hold;
      const fail = w.fail;
      w.fail = undefined;
      if (fail) return json(r, fail.body, fail.status);
      if (p === "/api/github/team-choice") {
        w.two = true;
        return json(r, { team_id: "t_2", org: "dana-reyes" });
      }
      w.team = JSON.parse(r.request().postData() ?? "{}").team_id;
      return json(r, { team_id: w.team });
    }
    if (p === "/api/me") return json(r, { user_id: "u_1", team_id: w.team, github_login: "dana-reyes", email: "dana@example.com", name: "Dana Reyes", avatar_url: "", role: w.role, auth_provider: "github" });
    if (p === "/api/usage") return json(r, { month: "2026-12", tokens_in: 0, tokens_out: 0, total_runs: 0, total_tokens: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(r, { banners: [] });
    if (p === "/api/teams") return json(r, { teams: [{ team_id: "t_1", org: "Northwind", status: "active", current: !mine }, ...(w.two ? [{ team_id: "t_2", org: "dana-reyes", status: "active", current: mine }] : [])] });
    if (p === "/api/github/team-choice") return json(r, w.choice ?? { error: "ended" }, w.choice ? 200 : 404);
    if (p === "/api/repos") return json(r, { repos: mine ? OF_MINE : OF_ORG });
    if (p === "/api/github/installation-status") return json(r, { status: "connected", github_org: mine ? "dana-reyes" : "northwind", installation_id: mine ? 9 : 7 });
    if (p === "/api/instructions/global") return json(r, { content: "" });
    if (p === "/api/integrations") return json(r, { can_edit: true, items: [], migrated: 0 });
    return json(r, {});
  });
}

const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const menu = async (page: Page, size: string) => {
  if (size === "phone") await page.getByRole("button", { name: /menu/i }).first().click();
  await page.getByRole("button", { name: /Switch team/ }).click();
};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const [size, viewport] of Object.entries(sizes)) {
  test.describe(size, () => {
    test.use({ viewport });

    test("both ways in ask GitHub for another account", async ({ page }) => {
      const w = await mock(page);
      await page.goto(GH);
      await page.getByRole("link", { name: "Connect another account" }).click();
      await expect(page.getByText("GitHub", { exact: true })).toBeVisible();
      await page.goto("/");
      await menu(page, size);
      await page.getByRole("link", { name: "New team" }).click();
      await expect.poll(() => w.went).toEqual(["?purpose=team_link&another=1", "?purpose=team_link&another=1"]);
    });

    test("nothing is made until Create team, then it opens on its repositories", async ({ page }) => {
      const w = await mock(page, { choice: NEW });
      await page.goto(ASKED);
      const dialog = page.getByRole("dialog", { name: "Create a team for dana-reyes?" });
      await expect(dialog).toContainText("Only you. Others need an invite.");
      await expect(dialog).toContainText("Personal, 4 repositories");
      await expect(page).toHaveURL(new RegExp(`${GH}$`));
      expect(await fits(page)).toBe(true);
      expect(w.posts).toEqual([]);
      await dialog.getByRole("button", { name: "Create team" }).click();
      await expect(page.getByText("You're in dana-reyes now")).toBeVisible();
      await expect(page.getByText("dana-reyes/recipes").or(page.getByText("recipes", { exact: true })).first()).toBeVisible();
      await expect(page.getByText("storefront")).toHaveCount(0);
      // The page names nothing: the server knows what was asked.
      expect(w.posts.map((x) => x.path)).toEqual(["/api/github/team-choice", "/api/teams/switch"]);
      expect(w.posts[0].body ?? "").toBe("");
    });

    test("a switch shows nothing of the last team while the next one opens", async ({ page }) => {
      let go = () => {};
      const w = await mock(page, { two: true, hold: new Promise<void>((r) => (go = r)) });
      await page.goto("/");
      await menu(page, size);
      await page.getByRole("button", { name: "dana-reyes" }).first().click();
      const cover = page.getByTestId("opening-team");
      await expect(cover).toBeVisible();
      const box = await cover.boundingBox();
      expect(box).toMatchObject({ x: 0, y: 0, width: viewport.width, height: viewport.height });
      go();
      await expect.poll(() => w.team).toBe("t_2");
      await expect(cover).toHaveCount(0);
    });

    test("a switch that fails says so and stays", async ({ page }) => {
      const w = await mock(page, { two: true, fail: { status: 500, body: { error: "no" } } });
      await page.goto("/");
      await menu(page, size);
      await page.getByRole("button", { name: "dana-reyes" }).first().click();
      await expect(page.getByText("Couldn't switch to dana-reyes. You're still in Northwind.")).toBeVisible();
      await expect(page.getByTestId("opening-team")).toHaveCount(0);
      expect(w.team).toBe("t_1");
    });
  });
}

test("Not now, and Escape, make nothing", async ({ page }) => {
  const w = await mock(page, { choice: NEW });
  await page.goto(ASKED);
  await expect(page.getByRole("button", { name: "Create team" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Not now" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto(ASKED);
  await expect(page.getByRole("button", { name: "Create team" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(w.posts).toEqual([]);
});

test("pressing twice asks once, and the dialog can't be closed half way", async ({ page }) => {
  let go = () => {};
  const w = await mock(page, { choice: NEW, hold: new Promise<void>((r) => (go = r)) });
  await page.goto(ASKED);
  await page.getByRole("button", { name: "Create team" }).dblclick();
  await expect(page.getByRole("button", { name: "Creating…" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(w.posts.length).toBe(1);
  go();
  await expect(page.getByText("You're in dana-reyes now")).toBeVisible();
});

test("a refusal is said in the server's words, and trying again works", async ({ page }) => {
  await mock(page, { choice: NEW, fail: { status: 429, body: { error: "Too many new teams were started from here. Try again in an hour." } } });
  await page.goto(ASKED);
  await page.getByRole("button", { name: "Create team" }).click();
  await expect(page.getByText("Too many new teams were started from here. Try again in an hour.")).toBeVisible();
  await page.getByRole("button", { name: "Create team" }).click();
  await expect(page.getByText("You're in dana-reyes now")).toBeVisible();
});

test("made, but not opened: trying again opens it", async ({ page }) => {
  const w = await mock(page, { choice: NEW });
  await page.route("**/api/teams/switch", (r) => (w.posts.some((p) => p.path === "/api/teams/switch") ? r.fallback() : (w.posts.push({ path: "/api/teams/switch", body: null }), r.fulfill({ status: 500, contentType: "application/json", body: "{}" }))));
  await page.goto(ASKED);
  await page.getByRole("button", { name: "Create team" }).click();
  await expect(page.getByText(/The team was created/)).toBeVisible();
  await page.getByRole("button", { name: /Open dana-reyes/ }).click();
  await expect(page.getByText("You're in dana-reyes now")).toBeVisible();
  expect(w.posts.filter((p) => p.path === "/api/github/team-choice").length).toBe(1);
});

test("an account on a team of theirs is a switch", async ({ page }) => {
  const w = await mock(page, { two: true, choice: YOURS });
  await page.goto(ASKED);
  await page.getByRole("button", { name: "Switch to dana-reyes" }).click();
  await expect.poll(() => w.team).toBe("t_2");
  expect(w.posts.map((x) => x.path)).toEqual(["/api/teams/switch"]);
});

test("too late, taken, or not theirs: nothing to press but close", async ({ page }) => {
  await mock(page);
  await page.goto(ASKED);
  await expect(page.getByText(/It took too long/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Create team" })).toHaveCount(0);
  await page.goto(`${GH}?github_link=owned_elsewhere`);
  await expect(page.getByText(/already belongs to another CoderHelm team/)).toBeVisible();
  await page.goto(`${GH}?github_link=not_yours`);
  await expect(page.getByText(/a member who is an admin of every repository/)).toBeVisible();
});

test("back from installing the app on another account, GitHub is asked whose it is", async ({ page }) => {
  const w = await mock(page);
  await page.goto(`${GH}?installation_id=9&setup_action=install&state=another`);
  await expect.poll(() => w.went).toEqual(["?purpose=team_link&another=1&installation_id=9"]);
});

test("another open tab leaves the last team when this one switches", async ({ page, context }) => {
  const w = await mock(page, { two: true });
  const other = await context.newPage();
  await answer(other, w);
  await other.goto("/settings/repos/");
  await expect(other.getByText(/storefront/).first()).toBeVisible();
  await page.goto("/");
  await menu(page, "desktop");
  await page.getByRole("button", { name: "dana-reyes" }).first().click();
  await expect(other).toHaveURL(/localhost:\d+\/$/);
  await expect(other.getByText(/storefront/)).toHaveCount(0);
  await expect(other.getByRole("button", { name: /Switch team/ })).toContainText("dana-reyes");
});

test("what one team left in the browser never shows in another, and is there again on the way back", async ({ page }) => {
  const w = await mock(page, { two: true });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Switch team/ })).toBeVisible();
  const PLAN = JSON.stringify([{ id: "m1", role: "user", content: "Northwind's secret launch" }]);
  await page.evaluate((plan) => {
    localStorage.setItem("coderhelm:chat-draft:new", "Northwind draft");
    localStorage.setItem("coderhelm:palette:recent", JSON.stringify([{ label: "northwind/storefront", href: "/settings/repos/" }]));
    localStorage.setItem("a-key-added-later", "Northwind");
    localStorage.setItem("coderhelm:chat-rail", "hidden");
    sessionStorage.setItem("coderhelm:plan-chat-v2", plan);
  }, PLAN);
  const kept = () =>
    page.evaluate(() => {
      const shown = (s: Storage) => Object.fromEntries(Object.keys(s).filter((k) => !k.startsWith("coderhelm.put-away:")).map((k) => [k, s.getItem(k)]));
      return JSON.stringify([shown(localStorage), shown(sessionStorage)]);
    });
  const to = async (name: string) => {
    await menu(page, "desktop");
    await page.getByRole("button", { name: new RegExp(`^(?!Team:).*${name}`) }).first().click();
    await expect(page.getByTestId("opening-team")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Switch team/ })).toContainText(name);
  };
  await to("dana-reyes");
  expect(w.team).toBe("t_2");
  expect(await kept()).not.toMatch(/northwind/i);
  expect(await page.evaluate(() => localStorage.getItem("coderhelm:chat-rail"))).toBe("hidden");
  await page.goto("/plans/new/");
  await expect(page.getByText("secret launch")).toHaveCount(0);
  await to("Northwind");
  expect(await page.evaluate(() => [localStorage.getItem("coderhelm:chat-draft:new"), sessionStorage.getItem("coderhelm:plan-chat-v2")])).toEqual(["Northwind draft", PLAN]);
});

test("a tab that comes back on another team brings the others along, once", async ({ page, context }) => {
  const w = await mock(page, { two: true });
  const other = await context.newPage();
  await answer(other, w);
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Switch team/ })).toContainText("Northwind");
  await other.goto("/settings/repos/");
  await expect(other.getByText(/storefront/).first()).toBeVisible();
  // No switch was pressed here: the way back from GitHub set the session.
  w.team = "t_2";
  await page.goto(GH);
  await expect(other).toHaveURL(/localhost:\d+\/$/);
  await expect(other.getByRole("button", { name: /Switch team/ })).toContainText("dana-reyes");
  await other.goto("/settings/repos/");
  await expect(other.getByText(/recipes/).first()).toBeVisible();
  await expect(page).toHaveURL(/integrations\/github/);
});

test("a tab that slept through the switch leaves when it is looked at", async ({ page }) => {
  const w = await mock(page, { two: true });
  await page.goto("/settings/repos/");
  await expect(page.getByText(/storefront/).first()).toBeVisible();
  w.team = "t_2";
  await page.evaluate(() => {
    localStorage.setItem("coderhelm.storage-of", "u_1|t_2");
    // The page leaves at once: this call has answered by then.
    setTimeout(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })), 50);
  });
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.getByRole("button", { name: /Switch team/ })).toContainText("dana-reyes");
});

for (const on of ["the next team", "the last team again"]) {
  test(`Back to a page that was left, with the session on ${on}, never stays on the opening screen`, async ({ page }) => {
    const w = await mock(page, { two: true });
    await page.goto("/plans/new/");
    await expect(page.getByRole("button", { name: /Switch team/ })).toContainText("Northwind");
    // The way out is held, so this page can be looked at again as Back shows it.
    let held = true;
    await page.route((u) => u.pathname === "/", (r) => (held ? r.fulfill({ status: 204 }) : r.continue()));
    await menu(page, "desktop");
    await page.getByRole("button", { name: "dana-reyes" }).first().click();
    await expect(page.getByTestId("opening-team")).toBeVisible();
    await expect.poll(() => w.team).toBe("t_2");
    held = false;
    const again = on === "the next team" ? "t_2" : "t_1";
    w.team = again;
    await page.evaluate((team) => {
      localStorage.setItem("coderhelm.storage-of", `u_1|${team}`);
      // The page leaves at once: this call has answered by then.
      setTimeout(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })), 50);
    }, again);
    await expect(page).toHaveURL(/localhost:\d+\/$/);
    await expect(page.getByRole("button", { name: /Switch team/ })).toContainText(again === "t_2" ? "dana-reyes" : "Northwind");
  });
}

test("another person signing in on the same team moves the tab too", async ({ page }) => {
  await mock(page);
  await page.goto("/settings/repos/");
  await expect(page.getByText(/storefront/).first()).toBeVisible();
  const say = (user_id: string) =>
    page.evaluate((id) => {
      const other = new BroadcastChannel("coderhelm-team");
      other.postMessage({ team_id: "t_1", user_id: id });
    }, user_id);
  await say("u_1");
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/settings\/repos/);
  await say("u_2");
  await expect(page).toHaveURL(/localhost:\d+\/$/);
});

test("unsaved settings don't hold a tab back on the last team", async ({ page }) => {
  const w = await mock(page, { two: true });
  const asked: string[] = [];
  page.on("dialog", (d) => {
    asked.push(d.type());
    void d.dismiss();
  });
  await page.goto("/settings/instructions/");
  await page.locator("main [contenteditable=true], main textarea").first().click();
  await page.keyboard.type("Only for Northwind");
  await expect(page.getByText(/unsaved/i).first()).toBeVisible();
  w.team = "t_2";
  await page.evaluate(() => new BroadcastChannel("coderhelm-team").postMessage({ team_id: "t_2" }));
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.getByRole("button", { name: /Switch team/ })).toContainText("dana-reyes");
  expect(asked).toEqual([]);
});

test("someone who only looks isn't offered a team", async ({ page }) => {
  await mock(page, { two: true, role: "viewer" });
  await page.goto("/");
  await menu(page, "desktop");
  await expect(page.getByRole("button", { name: "dana-reyes" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "New team" })).toHaveCount(0);
});
