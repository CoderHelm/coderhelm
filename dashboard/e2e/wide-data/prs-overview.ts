import type { Handler } from "./index";
import { ORG, REPO, SENTENCE, TITLE, TOKEN } from "./long";
import { overview } from "../prs-overview-data";

// The Pull requests overview: the bad week, with every repo, title, owner,
// event and sentence stretched to the longest text the page will get.

const LOGIN = "dana-developer-with-a-long-login";

function wide(): unknown {
  let s = JSON.stringify(overview("bad"));
  // Each invented repo becomes a long one, still one per name.
  s = s.replace(/acme\/([a-z-]+)/g, (_m, name: string) => `${REPO}-${name}`);
  s = s.replace(/"org":"acme"/g, `"org":"${ORG}"`).replace(/"acme"/g, `"${ORG}"`);
  for (const t of ["Round cart totals per currency", "Show stock per warehouse on the book page", "Cache the bestseller list for an hour"]) s = s.split(t).join(`${TITLE} ${TOKEN}`);
  const o = JSON.parse(s);
  for (const a of o.summary.attention) {
    a.parts.push({ t: ` ${SENTENCE} ${TOKEN}` });
    if (a.owner) a.owner = `${LOGIN}-${TOKEN}`;
  }
  for (const e of o.events) e.text = `${e.text}: ${SENTENCE} ${TOKEN}`;
  o.summary.changed.parts.push({ t: ` ${SENTENCE} ${TOKEN}` });
  o.failures.flaky = { count: 1, new: 1, top: [{ check: TOKEN, repo: REPO, retries: 12 }] };
  return o;
}

export const prsOverviewData: Handler = ({ method, path }) => {
  if (method !== "GET") return undefined;
  if (path === "/api/prs/overview") return wide();
  return undefined;
};
