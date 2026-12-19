import { test, type Page } from "@playwright/test";
import { mockVoyages } from "./voyages-data";

// Pictures of New voyage, each way in and each step, at 1440 and on a phone,
// in the dark theme and in the light tokens (`data-theme="light"` on <html>,
// with the system asking for light; the dashboard ships dark today, so the
// light pictures check the page uses only tokens). Only runs with
// VOYAGE_NEW_SHOTS_DIR set.

const DIR = process.env.VOYAGE_NEW_SHOTS_DIR;
test.skip(!DIR, "VOYAGE_NEW_SHOTS_DIR not set");

const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } } as const;
type Size = keyof typeof SIZES;
const SCHEMES = ["dark", "light"] as const;
type Scheme = (typeof SCHEMES)[number];

async function shot(page: Page, name: string, size: Size, scheme: Scheme) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${DIR}/${name}-${size}-${scheme}.png`, fullPage: true });
}

const SCREENS: { name: string; url: string; then?: (page: Page) => Promise<void> }[] = [
  { name: "01-idea-empty", url: "/voyages/new" },
  { name: "02-idea-typed", url: "/voyages/new", then: async (page) => void (await page.getByTestId("idea-text").fill("Let shoppers save addresses so checkout is faster. Maybe manage them in the account too.")) },
  { name: "03-idea-conversation", url: "/voyages/new?id=v_idea" },
  { name: "04-idea-template", url: "/voyages/new?way=idea&template=new-endpoint-plus-ui" },
  { name: "05-spec-empty", url: "/voyages/new?way=spec" },
  {
    name: "06-spec-files",
    url: "/voyages/new?way=spec",
    then: async (page) => {
      await page.getByTestId("file-input").setInputFiles([
        { name: "saved-addresses-spec.md", mimeType: "text/markdown", buffer: Buffer.from("# Saved addresses\n") },
        { name: "checkout-research.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") },
      ]);
      await page.getByTestId("source-row").nth(1).waitFor();
    },
  },
  { name: "07-tickets", url: "/voyages/new?way=tickets" },
  { name: "08-reading", url: "/voyages/new?id=v_reading" },
  { name: "09-create", url: "/voyages/new?id=v_saved&step=create", then: async (page) => void (await page.getByTestId("create-step").waitFor()) },
];

for (const scheme of SCHEMES) {
  for (const size of Object.keys(SIZES) as Size[]) {
    test.describe(`${size} ${scheme}`, () => {
      test.use({ viewport: SIZES[size], deviceScaleFactor: size === "phone" ? 2 : 1, colorScheme: scheme });
      for (const s of SCREENS) {
        test(s.name, async ({ page }) => {
          await mockVoyages(page);
          await page.goto(s.url);
          await page.getByTestId("page-header").waitFor();
          // After the page has drawn, so React sees the page it rendered.
          if (scheme === "light") await page.evaluate(() => (document.documentElement.dataset.theme = "light"));
          if (s.then) await s.then(page);
          await shot(page, s.name, size, scheme);
        });
      }
    });
  }
}
