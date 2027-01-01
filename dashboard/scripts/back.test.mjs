import test from "node:test";
import assert from "node:assert/strict";
import { entryBefore, pageOf } from "../src/lib/back.ts";

const O = "https://x.test";
const list = (...urls) => urls.map((u, index) => ({ key: `k${index}`, url: O + u, index }));

test("tabs and filters are the same page, another id is another page", () => {
  assert.equal(pageOf(`${O}/runs/detail/?id=A&tab=log`), pageOf(`${O}/runs/detail?id=A`));
  assert.notEqual(pageOf(`${O}/runs/detail?id=A`), pageOf(`${O}/runs/detail?id=B`));
  assert.equal(pageOf(`${O}/?status=failed`), pageOf(`${O}/`));
});

test("goes past every view of this page, to the page before as it was left", () => {
  const e = list("/", "/?status=failed", "/runs/detail?id=A", "/runs/detail?id=A&tab=log", "/runs/detail?id=A&tab=details");
  assert.equal(entryBefore(e, e[4]).url, `${O}/?status=failed`);
  assert.equal(entryBefore(e, e[1]), null);
  assert.equal(entryBefore(e, null), null);
});

test("what lies ahead (after going back) is never the page before", () => {
  const e = list("/", "/plans", "/voyages");
  assert.equal(entryBefore(e, e[1]).url, `${O}/`);
});
