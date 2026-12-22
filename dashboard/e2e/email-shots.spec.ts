import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { guardPictures, TAKING, setPictureFont } from "./picture-font";

// The docs' picture of an email (docs/public/images/emails): the message as
// coderhelm-platform renders it (services/common/src/mail/golden, kept here
// with the invented shop Fernway), under the From and Subject a mail client
// shows. One picture, light: the mail client's colors, whatever the docs'
// theme. Only with EMAIL_SHOTS_DIR set.

const DIR = process.env.EMAIL_SHOTS_DIR;
test.skip(!DIR, "EMAIL_SHOTS_DIR not set");
if (TAKING) test.use({ deviceScaleFactor: 2, viewport: { width: 720, height: 1000 }, colorScheme: "light" });

test("change-reverted: the email when a change was reverted", async ({ page }) => {
  await setPictureFont(page);
  guardPictures(page);
  const html = fs.readFileSync(path.join(__dirname, "email-fixtures/change-reverted.html"), "utf8");
  await page.route("**/__email", (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html }));
  await page.goto("/__email");
  await expect(page.getByRole("heading", { name: "A change was reverted" })).toBeVisible();
  await page.evaluate(() => {
    // The mail names system fonts, which differ on every machine.
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("body, body *"))) {
      if (el === document.body || el.style.fontFamily) el.style.fontFamily = /monospace/.test(el.style.fontFamily) ? "var(--font-mono)" : "var(--font-sans)";
    }
    const head = document.createElement("div");
    head.style.cssText = "font:13px/1.5 var(--font-sans);color:#18181b;background:#fff;padding:12px 24px;border-bottom:1px solid #e4e4e7";
    head.innerText = "From: CoderHelm\nSubject: A CoderHelm change was reverted: #223 Cache the price lookup for a minute";
    document.body.prepend(head);
  });
  const end = await page.locator("[role=article]").evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
  await page.screenshot({ path: path.join(DIR!, "change-reverted.png"), clip: { x: 0, y: 0, width: 720, height: Math.ceil(end) }, fullPage: true });
});
