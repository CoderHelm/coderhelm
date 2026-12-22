import { expect, type Page } from "@playwright/test";

/**
 * Opens an address and waits until it is on the page the person ends on.
 *
 * Some addresses send the browser on once the app knows who is signed in (a
 * page only a self-hosted install has, a page that moved). The top bar is
 * drawn a moment before that, so waiting for it alone leaves a spec reading
 * a page that is being replaced. The page's own column (`<Page>`) is drawn
 * only when the page stays; on the way out there is none, or it holds the
 * "This page moved" note (components/redirect.tsx).
 */
export async function openPage(page: Page, address: string): Promise<void> {
  await page.goto(address);
  await expect(page.locator("main [data-page]:not(:has([data-page-moved]))").first()).toBeVisible();
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await expect(page.getByTestId("topbar")).toBeVisible();
}
