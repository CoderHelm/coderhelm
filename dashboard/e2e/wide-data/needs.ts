import type { Handler } from "./index";
import { iso, PR_URL, REPO, TITLE, TOKEN } from "./long";
import { RUN_ID, SESSION_ID } from "./ids";

// The Inbox's pull requests (`GET /api/prs?turn=you`) and the approve or
// merge screen (`GET /api/prs/detail`), with long names and an unbroken check.

const PR = {
  key: `${REPO}#12345`,
  org: "your-team",
  repo: REPO,
  number: 12345,
  title: TITLE,
  url: PR_URL,
  author: { login: "coderhelm[bot]", coderhelm: true },
  base: "main",
  state: "checks_failing",
  turn: "you",
  next: { code: "checks_failing", text: `Needs a fix for ${TOKEN}, then your approval`, from: ["person:dana-developer-with-a-long-login"], since: iso(300) },
  checks: { total: 9, passed: 7, failed: 2, running: 0, required_failed: [TOKEN, "build-and-test-every-package-in-the-monorepo-on-node-22"] },
  reviews: { approvals: 0, required: 2, coderhelm_verdict: "REQUEST_CHANGES" },
  size: { additions: 1204, deletions: 388 },
  coderhelm: { run_id: RUN_ID, session_id: SESSION_ID, what: `${TITLE}. ${TOKEN}` },
  waiting_since: iso(300),
};

export const needSourcesData: Handler = ({ method, path }) => {
  if (method !== "GET") return undefined;
  if (path === "/api/prs") return { prs: [PR], total: 1, next: null, counts: { turn: { you: 1 } } };
  if (path === "/api/prs/detail") return { pr: PR, checklist: [], ledger: { open_secs: 0, spans: [], totals: [] }, timeline: [], runs: [] };
  return undefined;
};
