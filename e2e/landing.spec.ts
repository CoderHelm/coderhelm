import { expect, test } from "@playwright/test";

// The home page: one ticket's day at Fernway, an invented shop, told in
// sections that each move the clock on. It has to read at phone and desktop
// width, and its product moments are drawn in HTML, never screenshots.

const widths = [390, 1440];

const SECTIONS = [
  ["rule", "Priya teaches it once. Everyone's runs follow it."],
  ["plan", "At 9:14 Priya gets a plan that already follows her rule"],
  ["machine", "Dana keeps working while her Mac takes the ticket"],
  ["steer", "At 10:05 Sam steers it in one line from his editor"],
  ["review", "At 11:40 the review catches a bug before Sam has to"],
  ["merge", "By lunch Dana approves it, and CoderHelm merges it"],
  ["night", "Refunds fail at 2:14 at night. Leo wakes up to a fix."],
  ["more", "The rest of the team's week"],
  ["self-host", "Run all of it in your own AWS account"],
  ["start", "Try it on your next ticket"],
];

for (const width of widths) {
  test.describe(`home at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("shows each section in order with no sideways scroll", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your engineering team, faster together.");
      await expect(page.locator("main h2")).toHaveText(SECTIONS.map(([, h]) => h));
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sideways).toBeLessThanOrEqual(0);
    });

    test("the hero is a headline, one sentence and two buttons, then the ticket and its day", async ({ page }) => {
      await page.goto("/");
      const hero = page.locator("section[aria-labelledby=hero-h]");
      await expect(hero.locator("h1 + p")).toHaveCount(1);
      await expect(hero.getByRole("link", { name: "Get started" })).toHaveAttribute("href", /app\.coderhelm\.com/);
      await expect(hero.getByRole("link", { name: "Read the docs" })).toBeVisible();
      await expect(hero).toContainText("Show refunds in the order history");
      // The day's stops each lead to their section.
      const stops = hero.getByRole("navigation", { name: "One ticket's day" }).getByRole("link");
      await expect(stops).toHaveCount(7);
      for (const href of await stops.evaluateAll((as) => as.map((a) => a.getAttribute("href")!))) {
        expect(await page.locator(href).count(), href).toBe(1);
      }
      // Both buttons are in the first screen.
      const last = (await hero.getByRole("link", { name: "Read the docs" }).boundingBox())!;
      expect(last.y + last.height).toBeLessThan(900);
    });

    test("keeps the sign in and get started buttons", async ({ page }) => {
      await page.goto("/");
      const header = page.locator("header");
      if (width < 1024) await header.locator('summary[aria-label="Menu"]').click();
      await expect(header.getByRole("link", { name: "Sign in" }).locator("visible=true")).toHaveAttribute("href", /app\.coderhelm\.com/);
      await expect(header.getByRole("link", { name: "Get started" }).locator("visible=true")).toHaveAttribute("href", /app\.coderhelm\.com/);
      await expect(page.locator("main").getByRole("link", { name: "Get started" }).first()).toBeVisible();
    });

    test("every product moment fits the screen", async ({ page }) => {
      await page.goto("/");
      for (const fig of await page.locator("main figure").all()) {
        const box = (await fig.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    });
  });
}

test("every section is a heading, two short sentences at most and two links at most", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  for (const [id] of SECTIONS) {
    if (id === "more") continue;
    const s = page.locator(`#${id}`);
    const text = (await s.locator("p:not(figure p)").first().innerText()).trim();
    const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
    expect(sentences.length, id).toBeLessThanOrEqual(2);
    for (const sentence of sentences) expect(sentence.split(/\s+/).length, `${id}: ${sentence}`).toBeLessThanOrEqual(20);
    expect(text, id).not.toMatch(/[()]/);
    expect(await s.locator("a:not(figure a)").count(), id).toBeLessThanOrEqual(2);
  }
  // The section words stay short; the product moments carry the rest.
  const words = (await page.locator("main").innerText()).split(/\s+/).filter(Boolean).length;
  expect(words).toBeLessThan(1150);
});

test("no two sections in a row share a layout", async ({ page }) => {
  await page.goto("/");
  const layouts = await page.locator("main > section").evaluateAll((els) => els.map((e) => e.getAttribute("data-layout")));
  expect(layouts.every(Boolean), layouts.join(",")).toBe(true);
  for (let n = 1; n < layouts.length; n++) expect(layouts[n], `${layouts[n - 1]} then ${layouts[n]}`).not.toBe(layouts[n - 1]);
});

test("the product is drawn in HTML: no screenshots, no admin chrome, a caption for screen readers", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("main img")).toHaveCount(0);
  const figures = page.locator("main figure");
  expect(await figures.count()).toBe(7);
  for (const f of await figures.all()) expect(((await f.locator("figcaption").textContent()) ?? "").length).toBeGreaterThan(30);
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/example\.com|\bEdit\b|\bRemove\b|\(\d+\)/);
});

test("the sequences show their final state when a visitor asks for less motion", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto("/");
  const moving = await page.evaluate(() => document.getAnimations().length);
  expect(moving).toBe(0);
  await expect(page.locator("#merge").getByText("Merged by CoderHelm").first()).toBeVisible();
  await expect(page.locator("#machine").getByText("Coding, step 2 of 4")).toBeVisible();
  for (const el of await page.locator("#merge .hide-at").all()) await expect(el).toHaveCSS("opacity", "0");
  await ctx.close();
});

test("the sections each link to their page or docs", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#steer").getByRole("link", { name: "Connect your editor" })).toHaveAttribute("href", "https://docs.coderhelm.com/mcp/");
  await expect(page.locator("#machine").getByRole("link", { name: "How runs on your machine work" })).toHaveAttribute("href", "/run-on-your-machine/");
  await expect(page.locator("#review").getByRole("link", { name: "How code review works" })).toHaveAttribute("href", "/reviewer/");
  await expect(page.locator("#rule").getByRole("link", { name: "How team rules work" })).toHaveAttribute("href", "https://docs.coderhelm.com/concepts/agents/");
  await expect(page.locator("#start").getByRole("link", { name: "Get started" })).toHaveAttribute("href", /app\.coderhelm\.com/);
  await expect(page.locator("#start").getByRole("link", { name: "See pricing" })).toHaveAttribute("href", "/pricing/");
});

test("the Product menu fits a small laptop: five groups named by what a team gets, no group name repeated in its items", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/");
  await page.locator("header summary", { hasText: "Product" }).click();
  const panel = page.locator("header details[open] > div");
  const groups = ["Takes on the work", "Gets work merged", "Keeps things healthy", "Knows your team", "For admins"];
  await expect(panel.locator("p")).toHaveText(groups);
  for (const g of groups) {
    const items = await panel.locator("div", { has: page.locator("p", { hasText: g }) }).last().locator("a").allTextContents();
    expect(items.length, g).toBeGreaterThan(0);
    const words = g.toLowerCase().split(" ").filter((w) => w.length > 3 && !["your", "work", "things"].includes(w));
    for (const item of items) for (const w of words) expect(item.toLowerCase(), `${g}: ${item}`).not.toContain(w);
  }
  await expect(panel.locator("a").first()).toHaveText("Tickets to pull requests");
  for (const [label, href] of [["Runs on your machine", "/run-on-your-machine/"], ["Code review", "/reviewer/"], ["Sprint planning", "/navigator/"], ["Security", "/security/"]]) {
    await expect(panel.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", href);
  }
  const box = (await panel.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1024);
  expect(box.y + box.height).toBeLessThanOrEqual(768);
});

test("the desktop nav is Product, Docs and Pricing with one gap, then Sign in and one Get started; the changelog is in the footer", async ({ page }) => {
  for (const width of [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const items = page.locator("header nav > ul > li");
    await expect(page.locator("header nav > ul > li > details > summary, header nav > ul > li > a")).toHaveText(["Product", "Docs", "Pricing"]);
    await expect(page.locator("header").getByRole("link", { name: "Changelog" })).toHaveCount(0);
    await expect(page.locator("footer").getByRole("link", { name: "Changelog" })).toHaveAttribute("href", "https://docs.coderhelm.com/changelog/");
    const rects = await items.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
    const gaps = rects.slice(1).map((r, i) => Math.round(r.left - rects[i].right));
    expect(new Set(gaps).size, gaps.join(",")).toBe(1);
    const right = page.locator("header nav > div > a");
    await expect(right).toHaveText(["Sign in", "Get started"]);
    const [signIn, start] = await right.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
    expect(Math.round(start.left - signIn.right)).toBe(gaps[0]);
    const docs = page.locator("header nav > ul").getByRole("link", { name: "Docs" });
    const size = (l: typeof docs) => l.evaluate((el) => getComputedStyle(el).fontSize);
    expect(await size(right.first())).toBe(await size(docs));
    const docsBox = (await docs.boundingBox())!;
    expect(Math.abs(signIn.top + signIn.height / 2 - (docsBox.y + docsBox.height / 2))).toBeLessThanOrEqual(1);
    await expect(page.locator("header").getByRole("link", { name: "Get started" }).locator("visible=true")).toHaveCount(1);
  }
});

test("no Read as Markdown button or For agents links on the pages people read", async ({ page, request }) => {
  for (const path of ["/", "/reviewer/", "/run-on-your-machine/"]) {
    await page.goto(path);
    await expect(page.getByRole("link", { name: "Read as Markdown" })).toHaveCount(0);
    await expect(page.locator("footer")).not.toContainText("For agents");
    await expect(page.locator("footer")).not.toContainText("llms.txt");
  }
  // The files stay published for the tools that read them.
  for (const path of ["/llms.txt", "/index.md", "/reviewer.md"]) expect((await request.get(path)).status(), path).toBe(200);
});

test("every section shares one container width", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const lefts = await page.locator("main > section > div").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
  expect(new Set(lefts).size, lefts.join(",")).toBe(1);
});

test("the footer and nav describe the platform", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator("footer")).toContainText("ship together");
  await expect(page.locator("footer")).not.toContainText("AI engineer");
  // Security is in the Product menu and under Company in the footer.
  const nav = page.locator("header nav > ul");
  await nav.locator("summary", { hasText: "Product" }).click();
  await expect(nav.locator("details[open]").getByRole("link", { name: "Security", exact: true })).toHaveAttribute("href", "/security/");
  const company = page.locator("footer div", { has: page.locator("h2", { hasText: "Company" }) }).last();
  await expect(company.getByRole("link", { name: "Security" })).toHaveAttribute("href", "/security/");
});

test("the link preview shows the platform headline", async ({ page, request }) => {
  await page.goto("/");
  const meta = (key: string) => page.locator(`meta[property="${key}"], meta[name="${key}"]`).first().getAttribute("content");
  for (const key of ["og:image:alt", "twitter:image:alt"]) {
    expect(await meta(key), key).toContain("Your engineering team, faster together.");
  }
  expect(await meta("og:image:width")).toBe("1200");
  expect(await meta("og:image:height")).toBe("630");
  const png = await (await request.get("/og-image.png")).body();
  // PNG header: width and height as big-endian numbers at bytes 16 and 20.
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test("the generated text versions name no account", async ({ request }) => {
  for (const path of ["/llms.txt", "/llms-full.txt", "/index.md"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect((await res.text()).toLowerCase(), path).not.toContain("nambok");
  }
});

test("has no eyebrow labels, gradient text or decorative grid", async ({ page }) => {
  await page.goto("/");
  const decorated = await page.evaluate(() =>
    [...document.querySelectorAll("main *")].filter((el) => {
      const s = getComputedStyle(el);
      return s.backgroundImage.includes("gradient") || (s.textTransform === "uppercase" && (el.textContent ?? "").trim().length > 0);
    }).length,
  );
  expect(decorated).toBe(0);
});

test("every link on the page leads to a page or anchor that exists", async ({ page, request }) => {
  await page.goto("/");
  const hrefs = await page.locator("a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
  for (const href of new Set(hrefs)) {
    if (href.startsWith("#")) {
      expect(await page.locator(href).count(), href).toBe(1);
    } else if (href.startsWith("/")) {
      const path = href.split("#")[0];
      const res = await request.get(path.endsWith("/") || path.includes(".") ? path : `${path}/`);
      expect(res.status(), href).toBe(200);
    }
  }
});

// The three feature pages: in the Product menu, in the sitemap and llms.txt,
// each with a screenshot that loads, and a link to its docs.
const featurePages = [
  { path: "/navigator/", h1: "Your sprint in order, and what is stuck", docs: "https://docs.coderhelm.com/getting-started/navigator/", label: "Sprint planning" },
  { path: "/voyages/", h1: "Projects too big for one run", docs: "https://docs.coderhelm.com/getting-started/voyages/", label: "Large projects" },
  { path: "/open-pull-requests/", h1: "Every open pull request, and whose turn it is", docs: "https://docs.coderhelm.com/getting-started/pull-requests/", label: "Pull requests" },
  { path: "/rewards/", h1: "Rewards: more budget for what delivers", docs: "https://docs.coderhelm.com/concepts/earned-budget/", label: "How it learns" },
  { path: "/token-limits/", h1: "You decide what it spends", docs: "https://docs.coderhelm.com/concepts/token-limits/", label: "Spending limits" },
  { path: "/run-on-your-machine/", h1: "Your tickets, coded by your own Claude, on your own machine", docs: "https://docs.coderhelm.com/run-on-your-machine/", label: "Runs on your machine" },
];

for (const f of featurePages) {
  for (const width of widths) {
    test(`${f.path} reads at ${width}px with a screenshot and its docs`, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(f.path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(f.h1);
      await expect(page.locator(`main a[href="${f.docs}"]`).first()).toBeVisible();
      const imgs = page.locator("main img");
      expect(await imgs.count()).toBeGreaterThanOrEqual(1);
      for (const img of await imgs.all()) {
        await img.scrollIntoViewIfNeeded();
        expect((await img.getAttribute("alt"))?.length ?? 0).toBeGreaterThan(30);
        await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      // Every link on it resolves.
      const hrefs = await page.locator("a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
      for (const href of new Set(hrefs)) {
        const path = href.split("#")[0];
        expect((await request.get(path.endsWith("/") || path.includes(".") ? path : `${path}/`)).status(), href).toBe(200);
      }
    });
  }

  test(`${f.path} is in the Product menu, llms.txt, the sitemap and has a Markdown twin`, async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.locator("header summary", { hasText: "Product" }).click();
    await expect(page.locator("header details[open]").getByRole("link", { name: f.label, exact: true })).toHaveAttribute("href", f.path);
    expect(await (await request.get("/llms.txt")).text()).toContain(`https://coderhelm.com${f.path.replace(/\/$/, "")}.md`);
    expect(await (await request.get("/sitemap.xml")).text()).toContain(`https://coderhelm.com${f.path}`);
    const md = await request.get(`${f.path.replace(/\/$/, "")}.md`);
    expect(md.status()).toBe(200);
    expect(await md.text()).toContain(`# ${f.h1}`);
  });
}

test("/voyages/ shows each of its five screenshots, two in one section included", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/voyages/");
  await expect(page.locator("main img")).toHaveCount(5);
  await expect(page.locator("section#people img")).toHaveCount(2);
});

test("the Product menu lists Large projects right before Sprint planning, under Takes on the work", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator("header summary", { hasText: "Product" }).click();
  const labels = await page.locator("header details[open] ul a").allTextContents();
  expect(labels.slice(0, 4)).toEqual(["Tickets to pull requests", "Runs on your machine", "Large projects", "Sprint planning"]);
});

test("the new copy follows the style rules", async ({ request }) => {
  for (const path of ["/index.md", "/navigator.md", "/voyages.md", "/open-pull-requests.md", "/rewards.md", "/token-limits.md", "/run-on-your-machine.md"]) {
    const text = await (await request.get(path)).text();
    expect(text, path).not.toMatch(/[\u2192\u21d2\u279c\u2014]/);
    expect(text.toLowerCase(), path).not.toMatch(/\bphases?\b/);
    expect(text, path).not.toMatch(/Coderhelm|Coder Helm/);
  }
});
