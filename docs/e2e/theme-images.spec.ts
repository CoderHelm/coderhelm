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

test('a picture is drawn at most half as wide as its pixels, so it is sharp and at its real size', async ({ page }) => {
  for (const [path, name] of [['/concepts/phone/', 'answer-dark'], ['/getting-started/voyages/', 'epic-sync-dark'], ['/getting-started/for-you/', 'desktop-busy-dark']]) {
    await page.goto(path);
    const picture = page.locator(`[data-theme-image="dark"] img[src*="${name}."]`);
    await picture.scrollIntoViewIfNeeded();
    await expect.poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    const [drawn, pixels, ratio] = await picture.evaluate((i: HTMLImageElement) => [i.offsetWidth, i.naturalWidth, i.offsetWidth / i.offsetHeight - i.naturalWidth / i.naturalHeight]);
    expect(drawn).toBeLessThanOrEqual(pixels / 2);
    expect(Math.abs(ratio)).toBeLessThan(0.02);
  }
});
