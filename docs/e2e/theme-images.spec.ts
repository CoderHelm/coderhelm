import { expect, test } from '@playwright/test';

// A picture of the product shows in the page's theme: the dark file on the
// dark docs (the default), the light file after switching to light. Never both.

test('a docs picture shows its dark file on a dark page and its light file on a light page', async ({ page }) => {
  await page.goto('/getting-started/navigator/');
  const first = page.locator('[data-theme-image]').first().locator('xpath=..');
  const light = first.locator('[data-theme-image="light"] img');
  const dark = first.locator('[data-theme-image="dark"] img');
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await expect(dark).toBeVisible();
  await expect(light).toBeHidden();
  await expect(dark).toHaveAttribute('src', /navigator-board-dark\./);

  await page.evaluate(() => localStorage.setItem('theme', 'light'));
  await page.reload();
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
  await expect(light).toBeVisible();
  await expect(dark).toBeHidden();
  await expect(light).toHaveAttribute('src', /navigator-board\.[^/]*png$/);
});

test('every picture on a page comes as a pair, one of each shown', async ({ page }) => {
  await page.goto('/getting-started/voyages/');
  const pairs = await page.locator('[data-theme-image="dark"]').count();
  expect(pairs).toBeGreaterThan(10);
  expect(await page.locator('[data-theme-image="light"]').count()).toBe(pairs);
  // On the dark page no light picture is drawn.
  const shown = await page.locator('[data-theme-image="light"] img').evaluateAll((imgs) => imgs.filter((i) => (i as HTMLElement).offsetParent !== null).length);
  expect(shown).toBe(0);
});
