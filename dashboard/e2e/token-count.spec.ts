import { expect, test } from "@playwright/test";
import { tokenCount, tokenRange, tokenShort } from "../src/lib/token-count";

// The one formatter for model use outside Settings, Budget: a unit test, no page.

test("token counts read short and the same everywhere", () => {
  expect(tokenShort(0)).toBe("0");
  expect(tokenShort(-5)).toBe("0");
  expect(tokenShort(900)).toBe("900");
  expect(tokenShort(1_000)).toBe("1K");
  expect(tokenShort(8_400)).toBe("8.4K");
  expect(tokenShort(84_000)).toBe("84K");
  expect(tokenShort(840_000)).toBe("840K");
  // Rounds up into the next unit rather than "1000K".
  expect(tokenShort(999_700)).toBe("1M");
  expect(tokenShort(1_200_000)).toBe("1.2M");
  expect(tokenShort(3_000_000)).toBe("3M");
  expect(tokenShort(45_600_000)).toBe("45.6M");
  expect(tokenShort(184_000_000)).toBe("184M");
  expect(tokenShort(1_150_000_000)).toBe("1.15B");
});

test("a count says tokens, and one is one token", () => {
  expect(tokenCount(1)).toBe("1 token");
  expect(tokenCount(840_000)).toBe("840K tokens");
  expect(tokenCount(1_200_000)).toBe("1.2M tokens");
  expect(tokenCount(0)).toBe("0 tokens");
});

test("a range says each end once", () => {
  expect(tokenRange(630_000, 1_980_000)).toBe("630K to 2M tokens");
  expect(tokenRange(1_200_000, 1_240_000)).toBe("1.2M tokens");
});
