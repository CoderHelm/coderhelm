import { expect, test } from "@playwright/test";
import { gapWords } from "../src/app/prs/overview/model";

// The overview's words for a number it can't show yet (model.ts gapWords),
// tested on their own: each reason the platform sends has its own wording.

test('gapWords: reason "few" reads exactly "Too few to rate yet"', () => {
  expect(gapWords({ path: "strip.first_review.delta", reason: "few", text: "Too few yet." })).toBe("Too few to rate yet");
});

test('gapWords: "few" never reads as missing history or as not recorded', () => {
  const few = gapWords({ path: "strip.review.delta", reason: "few", text: "" });
  expect(few).not.toBe(gapWords({ path: "strip.review.delta", reason: "history", text: "" }));
  expect(few).not.toBe(gapWords({ path: "strip.review.delta", reason: "not_recorded", text: "" }));
});

test("gapWords: history and not recorded keep their own words", () => {
  expect(gapWords({ path: "x", reason: "history", text: "" })).toBe("Not enough history yet");
  expect(gapWords({ path: "x", reason: "not_recorded", text: "" })).toBe("Not recorded yet");
  expect(gapWords(undefined)).toBe("Not enough history yet");
});

test("formatTokens: billions read as 1.15B, and the edge below a billion never reads 1000M", async () => {
  const { formatTokens } = await import("../src/lib/usage");
  expect(formatTokens(1_153_100_000)).toBe("1.15B");
  expect(formatTokens(2_400_000_000)).toBe("2.4B");
  expect(formatTokens(999_700_000)).toBe("1B");
  expect(formatTokens(47_000_000)).toBe("47M");
  expect(formatTokens(999_400_000)).toBe("999M");
});
