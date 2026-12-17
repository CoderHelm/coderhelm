// What runs can do in each repo: why a rule is there, what a team's list
// narrows, and the first words runs never get. `node --test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { firstWordRefusal, teamAllowsOnly, whyAllowed } from "../src/lib/run-rules.ts";

test("an empty team list narrows nothing", () => {
  assert.equal(teamAllowsOnly([]), "");
  assert.equal(whyAllowed("You said Always on Dec 16, from ACME-412", [], "pnpm test:e2e"), "You said Always on Dec 16, from ACME-412");
});

test("a team list narrows, and says so", () => {
  assert.equal(teamAllowsOnly(["make test *"]), "your team allows only `make test *`");
  assert.equal(teamAllowsOnly(["make test *", "pnpm run e2e *"]), "your team allows only `make test *` and `pnpm run e2e *`");
  assert.equal(teamAllowsOnly(["a", "b", "c", "d", "e", "f"]), "your team allows only `a`, `b`, `c`, `d` and 2 more");
  assert.equal(whyAllowed("You added it on Dec 16", ["make test *"], "pnpm test:e2e"), "Your team's list leaves this out, so runs ask each time");
  assert.equal(whyAllowed("You added it on Dec 16", ["make test *"], "make test *"), "You added it on Dec 16");
});

test("every rule says why it is there", () => {
  assert.equal(whyAllowed("", [], "make lint"), "You allowed it");
  assert.equal(whyAllowed("Allowed from ACME-412", [], "make lint"), "You said Always, from ACME-412");
  assert.equal(whyAllowed("From package.json", [], "pnpm run lint *"), "From package.json");
});

test("first words runs never get are refused before saving", () => {
  assert.match(firstWordRefusal("kubectl get pods") ?? "", /`kubectl`/);
  assert.match(firstWordRefusal("aws s3 ls") ?? "", /`aws`/);
  assert.equal(firstWordRefusal("make test-integration *"), null);
  assert.equal(firstWordRefusal("  "), null);
});
