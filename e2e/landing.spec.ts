import { expect, test } from "@playwright/test";

// The home page: the headline beside the product itself, the parts of the
// platform each with its own screen, the real pull request, and links that all
// lead somewhere. It has to read at phone and desktop width.

const widths = [390, 1440];

for (const width of widths) {
  test.describe(`home at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("shows each section in order with no sideways scroll", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/An engineering platform/);
      const headings = await page.locator("main h2").allTextContents();
      expect(headings).toEqual([
        "Your tickets, coded by your own Claude, on your own machine",
        "What the platform does",
        "Every open pull request, and whose turn it is",
        "Your sprint in order, and what is stuck",
        "Projects too big for one run",
        "Rewards: more budget for what delivers",
        "You decide what it spends",
        "From ticket to pull request",
        "An example pull request",
        "After the pull request opens",
        "Run it in your own AWS account",
        "What else it does",
      ]);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sideways).toBeLessThanOrEqual(0);
    });

    test("the Navigator section shows its five screens, each linking to the Navigator docs", async ({ page }) => {
      await page.goto("/");
      const section = page.locator("section", { has: page.getByRole("heading", { level: 2, name: "Your sprint in order, and what is stuck" }) });
      await expect(section).toBeVisible();
      for (const title of ["Mine, the sprint switcher and what is stuck", "Give it after another ticket merges", "The board and the forecast", "The order of work", "On a phone, and in Chat"]) {
        await expect(section.getByText(title, { exact: true })).toBeVisible();
      }
      // Its pitch has four points, and links to its own page and its docs.
      await expect(section.locator("ul").first().locator("li")).toHaveCount(4);
      await expect(section.getByRole("link", { name: "More about Navigator" })).toHaveAttribute("href", "/navigator/");
      await expect(section.getByRole("link", { name: "Read the docs" })).toHaveAttribute("href", "https://docs.coderhelm.com/getting-started/navigator/");
      const links = section.locator('a[href*="/getting-started/navigator/"]');
      expect(await links.count()).toBeGreaterThanOrEqual(3);
      const imgs = section.locator("img");
      expect(await imgs.count()).toBeGreaterThanOrEqual(3);
      for (let i = 0; i < 3; i++) {
        const img = imgs.nth(i);
        await img.scrollIntoViewIfNeeded();
        expect((await img.getAttribute("alt"))?.length ?? 0).toBeGreaterThan(20);
        await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      }
    });

    test("shows the product in the hero, loaded first, with alt text", async ({ page }) => {
      await page.goto("/");
      const img = page.locator("section[aria-labelledby=hero-h] img");
      await expect(img).toHaveCount(1);
      await expect(img).toBeVisible();
      expect((await img.getAttribute("alt"))?.length ?? 0).toBeGreaterThan(30);
      await expect(img).toHaveAttribute("loading", "eager");
      await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      const box = (await img.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    });

    test("keeps the sign in and get started buttons", async ({ page }) => {
      await page.goto("/");
      const header = page.locator("header");
      if (width < 1024) await header.locator('summary[aria-label="Menu"]').click();
      await expect(header.getByRole("link", { name: "Sign in" }).locator("visible=true")).toHaveAttribute("href", /app\.coderhelm\.com/);
      await expect(header.getByRole("link", { name: "Get started" }).locator("visible=true")).toHaveAttribute("href", /app\.coderhelm\.com/);
      await expect(page.locator("main").getByRole("link", { name: "Get started" }).first()).toBeVisible();
    });
  });
}

test("each part of the platform has its own screenshot, sized and lazy", async ({ page }) => {
  await page.goto("/");
  const parts = page.locator("#platform li");
  await expect(parts).toHaveCount(6);
  await expect(page.locator("#platform h3")).toHaveText(["Tickets to pull requests", "Code review", "Alerts", "Releases", "Chat and knowledge", "App map"]);
  const imgs = await page.locator("#platform img").evaluateAll((els) =>
    els.map((el) => ({ alt: el.getAttribute("alt") ?? "", loading: el.getAttribute("loading"), width: el.getAttribute("width"), height: el.getAttribute("height") })),
  );
  expect(imgs).toHaveLength(6);
  for (const i of imgs) {
    expect(i.alt.length).toBeGreaterThan(30);
    expect(i.loading).toBe("lazy");
    expect(Number(i.width)).toBeGreaterThan(0);
    expect(Number(i.height)).toBeGreaterThan(0);
  }
  // Every picture loads, in AVIF or WebP where the browser takes them.
  for (const img of await page.locator("main img").all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
});

test("every open pull request: the overview, the list and the phone, each linked to its docs", async ({ page }) => {
  await page.goto("/");
  const s = page.locator("#pull-requests");
  // Every screen is titled under its picture, the first one too, and no
  // caption repeats its title as a sentence.
  await expect(s.locator("h3")).toHaveText(["How long they have been open", "Pull requests overview", "Merged and kept", "Pull requests list", "For you", "From your phone"]);
  await expect(s.locator("figcaption")).toHaveCount(0);
  await expect(s.locator("ul").first().locator("li")).toHaveCount(5);
  await expect(s.getByRole("link", { name: "Merged and kept" })).toHaveAttribute("href", "https://docs.coderhelm.com/getting-started/pull-requests-overview/");
  await expect(s.getByRole("link", { name: "More about pull requests" })).toHaveAttribute("href", "/open-pull-requests/");
  await expect(s.getByRole("link", { name: "Read the docs" })).toHaveAttribute("href", "https://docs.coderhelm.com/getting-started/pull-requests-overview/");
  await expect(s.getByRole("link", { name: "For you" })).toHaveAttribute("href", "https://docs.coderhelm.com/getting-started/for-you/");
  await expect(s.getByRole("link", { name: "Pull requests overview" })).toHaveAttribute("href", "https://docs.coderhelm.com/getting-started/pull-requests-overview/");
  await expect(s.getByRole("link", { name: "Pull requests list" })).toHaveAttribute("href", "https://docs.coderhelm.com/getting-started/pull-requests/");
  await expect(s.getByRole("link", { name: "From your phone" })).toHaveAttribute("href", "https://docs.coderhelm.com/concepts/phone/");
  // How long they have been open, four desktop screens and two phone screens, each described and loading.
  const imgs = s.locator("img");
  await expect(imgs).toHaveCount(7);
  for (const img of await imgs.all()) {
    expect((await img.getAttribute("alt"))?.length ?? 0).toBeGreaterThan(30);
    await expect(img).toHaveAttribute("loading", "lazy");
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  // The retired Inbox is not named on the page.
  expect(await s.innerText()).not.toMatch(/\bInbox\b/);
});

test("the Pull requests pictures keep their own height, and fade only where the page goes on", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const pics = page.locator("#pull-requests picture");
  await expect(pics).toHaveCount(7);
  const info = await pics.evaluateAll((els) =>
    els.map((el) => {
      const img = el.querySelector("img")!;
      const mask = getComputedStyle(el.parentElement!).maskImage || getComputedStyle(el.parentElement!).webkitMaskImage || "none";
      return { alt: img.alt.slice(0, 20), fades: mask.includes("gradient"), attr: Number(img.getAttribute("height")) / Number(img.getAttribute("width")), shown: img.getBoundingClientRect().height / img.getBoundingClientRect().width };
    }),
  );
  // How long they have been open, merged and kept, For you and the two phone screens end on a
  // whole card, so they do not fade; the overview and the list go on below their frame, so they do.
  expect(info.map((i) => i.fades)).toEqual([false, true, false, true, false, false, false]);
  for (const i of info) {
    // Shown at the size the file has, never cropped to a fixed shape.
    expect(Math.abs(i.shown - i.attr), i.alt).toBeLessThan(0.02);
  }
});

test("Voyages is a section: three points, a voyage's page, and the docs link", async ({ page }) => {
  await page.goto("/");
  const s = page.locator("#voyages");
  await expect(s.getByRole("heading", { level: 2, name: "Projects too big for one run" })).toBeVisible();
  await expect(s.locator("ul").first().locator("li")).toHaveCount(3);
  await expect(s.getByRole("link", { name: "Read the docs" })).toHaveAttribute("href", "https://docs.coderhelm.com/getting-started/voyages/");
  const img = s.locator("img");
  await expect(img).toHaveCount(1);
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});

test("Rewards is a major section: six points, the strategy board, and links to its page and docs", async ({ page }) => {
  await page.goto("/");
  const s = page.locator("#rewards");
  await expect(s.getByRole("heading", { level: 2, name: "Rewards: more budget for what delivers" })).toBeVisible();
  await expect(s.locator("ul").first().locator("li")).toHaveCount(6);
  await expect(s.getByRole("link", { name: "More about rewards" })).toHaveAttribute("href", "/rewards/");
  await expect(s.getByRole("link", { name: "Read the docs" })).toHaveAttribute("href", "https://docs.coderhelm.com/concepts/earned-budget/");
  const img = s.locator("img");
  await expect(img).toHaveCount(1);
  expect((await img.getAttribute("alt"))?.length ?? 0).toBeGreaterThan(30);
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});

test("Token limits is a major section: three points, the panel with a paused feature, and links to its page and docs", async ({ page }) => {
  await page.goto("/");
  const s = page.locator("#token-limits");
  await expect(s.getByRole("heading", { level: 2, name: "You decide what it spends" })).toBeVisible();
  await expect(s.locator("ul").first().locator("li")).toHaveCount(3);
  await expect(s.getByRole("link", { name: "More about token limits" })).toHaveAttribute("href", "/token-limits/");
  await expect(s.getByRole("link", { name: "Read the docs" })).toHaveAttribute("href", "https://docs.coderhelm.com/concepts/token-limits/");
  const img = s.locator("img");
  await expect(img).toHaveCount(1);
  expect(await img.getAttribute("alt")).toContain("paused");
  // A phone gets the page as a phone shows it, so its words can be read.
  await page.setViewportSize({ width: 390, height: 900 });
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).currentSrc)).toContain("phone-token-limits");
  await page.setViewportSize({ width: 1440, height: 900 });
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
});

test("the Features menu fits a small laptop, with Rewards and Token limits under Control", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/");
  await page.locator("header summary", { hasText: "Features" }).click();
  const panel = page.locator("header details[open] > div");
  await expect(panel.locator("p")).toHaveText(["Write and review", "In production", "Context", "Control"]);
  const box = (await panel.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1024);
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
  await expect(page.locator("footer")).toContainText("An engineering platform");
  await expect(page.locator("footer")).not.toContainText("AI engineer");
  const nav = page.locator("header nav > ul");
  await expect(nav.getByRole("link", { name: "Trust" })).toHaveAttribute("href", "/security/");
  await expect(nav.getByRole("link", { name: "Security", exact: true })).toHaveCount(0);
});

test("the link preview shows the platform headline", async ({ page, request }) => {
  await page.goto("/");
  const meta = (key: string) => page.locator(`meta[property="${key}"], meta[name="${key}"]`).first().getAttribute("content");
  for (const key of ["og:image:alt", "twitter:image:alt"]) {
    expect(await meta(key), key).toContain("An engineering platform for your tickets, pull requests, alerts and releases.");
  }
  expect(await meta("og:image:width")).toBe("1200");
  expect(await meta("og:image:height")).toBe("630");
  const png = await (await request.get("/og-image.png")).body();
  // PNG header: width and height as big-endian numbers at bytes 16 and 20.
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test("the generated text versions name no account in the thread", async ({ request }) => {
  for (const path of ["/llms.txt", "/llms-full.txt", "/index.md"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect((await res.text()).toLowerCase(), path).not.toContain("nambok");
  }
  expect(await (await request.get("/index.md")).text()).toContain("**Developer** on `.env.example`: we should remove this too no?");
});

test("quotes the real pull request and links to it", async ({ page }) => {
  await page.goto("/");
  const pr = page.locator("#a-real-one");
  await expect(pr.getByRole("link", { name: "Add GA4 gtag.js to Next.js marketing site" })).toHaveAttribute("href", "https://github.com/CoderHelm/coderhelm/pull/7");
  await expect(pr.getByText("we should remove this too no?")).toBeVisible();
  await expect(pr.getByRole("link", { name: "5b016f4" })).toHaveAttribute("href", "https://github.com/CoderHelm/coderhelm/commit/5b016f4");
  // The person in the thread is labelled by role, never by account name.
  await expect(pr.getByText("Developer", { exact: true })).toHaveCount(2);
  await expect(pr.getByText("coderhelm[bot]", { exact: true })).toHaveCount(2);
  expect((await page.locator("body").innerText()).toLowerCase()).not.toContain("nambok");
  expect((await page.content()).toLowerCase()).not.toContain("nambok");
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

// The three feature pages: in the Features menu, in the sitemap and llms.txt,
// each with a screenshot that loads, and a link to its docs.
const featurePages = [
  { path: "/navigator/", h1: "Your sprint in order, and what is stuck", docs: "https://docs.coderhelm.com/getting-started/navigator/", label: "Navigator" },
  { path: "/open-pull-requests/", h1: "Every open pull request, and whose turn it is", docs: "https://docs.coderhelm.com/getting-started/pull-requests/", label: "Open pull requests" },
  { path: "/rewards/", h1: "Rewards: more budget for what delivers", docs: "https://docs.coderhelm.com/concepts/earned-budget/", label: "Rewards" },
  { path: "/token-limits/", h1: "You decide what it spends", docs: "https://docs.coderhelm.com/concepts/token-limits/", label: "Token limits" },
  { path: "/run-on-your-machine/", h1: "Your tickets, coded by your own Claude, on your own machine", docs: "https://docs.coderhelm.com/run-on-your-machine/", label: "Your own Claude" },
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

  test(`${f.path} is in the Features menu, llms.txt, the sitemap and has a Markdown twin`, async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.locator("header summary", { hasText: "Features" }).click();
    await expect(page.locator("header details[open]").getByRole("link", { name: f.label, exact: true })).toHaveAttribute("href", f.path);
    expect(await (await request.get("/llms.txt")).text()).toContain(`https://coderhelm.com${f.path.replace(/\/$/, "")}.md`);
    expect(await (await request.get("/sitemap.xml")).text()).toContain(`https://coderhelm.com${f.path}`);
    const md = await request.get(`${f.path.replace(/\/$/, "")}.md`);
    expect(md.status()).toBe(200);
    expect(await md.text()).toContain(`# ${f.h1}`);
  });
}

test("the new copy follows the style rules", async ({ request }) => {
  for (const path of ["/navigator.md", "/open-pull-requests.md", "/rewards.md", "/token-limits.md", "/run-on-your-machine.md"]) {
    const text = await (await request.get(path)).text();
    expect(text, path).not.toMatch(/[\u2192\u21d2\u279c\u2014]/);
    expect(text.toLowerCase(), path).not.toMatch(/\bphases?\b/);
    expect(text, path).not.toMatch(/Coderhelm|Coder Helm/);
  }
});
