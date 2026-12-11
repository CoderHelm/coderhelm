import type { Handler } from "./index";
import { ORG, REPO, SENTENCE, TITLE, TOKEN } from "./long";
import { overview } from "../prs-overview-data";
import type { PrsOverview } from "../../src/lib/api";

// The Pull requests overview: the big team, with every repo, title, owner,
// sentence and closed pull request stretched to the longest text the page
// will get.

const LOGIN = "dana-developer-with-a-long-login";

function wide(): unknown {
  let s = JSON.stringify(overview("big"));
  // Each invented repo becomes a long one, still one per name.
  s = s.replace(/acme\/([a-z-]+)/g, (_m, name: string) => `${REPO}-${name}`);
  s = s.replace(/"org":"acme"/g, `"org":"${ORG}"`).replace(/"acme"/g, `"${ORG}"`);
  const o = JSON.parse(s) as PrsOverview;
  for (const g of [...o.groups, ...(o.forgotten ? [o.forgotten] : [])]) {
    g.why = `${g.why} ${SENTENCE} ${TOKEN}`;
    for (const p of g.prs) {
      p.title = `${TITLE} ${TOKEN}`;
      if (p.owner) p.owner = `${LOGIN}-${TOKEN}`;
      if (p.note) p.note = `${p.note} ${TOKEN}`;
    }
  }
  for (const d of o.ages.dots) d.title = `${TITLE} ${TOKEN}`;
  if (o.better.rate) for (const c of o.better.rate.closed) c.why = `${c.why} ${SENTENCE} ${TOKEN}`;
  for (const r of o.details.repos) r.repo = `${r.repo}-${TOKEN}`;
  o.alerts = [{ kind: "main_red", text: `main has been failing in ${REPO} for 3 hours. ${SENTENCE} ${TOKEN}`, detail: TOKEN, url: "https://github.com/acme/web/commits/main", prs: [] }];
  return o;
}

/** The settings with every repo list, pattern and address at its longest. */
function settings(): unknown {
  const pats = [`${TOKEN}/**/${TOKEN}/**`, `**/payments-${TOKEN}/**`, `*.${TOKEN}`];
  return {
    sensitive: { [REPO]: pats, [`${REPO}-second-${TOKEN}`]: pats },
    sla: { critical: 7, high: 30, medium: 90, low: 180 },
    digest: { enabled: true, channel: "email", to: [`${LOGIN}-${TOKEN}@example.com`, `octocat-${TOKEN}@example.com`] },
    nudges: { enabled: true },
  };
}

export const prsOverviewData: Handler = ({ method, path }) => {
  if (method !== "GET") return undefined;
  if (path === "/api/prs/overview") return wide();
  if (path === "/api/prs/settings") return settings();
  return undefined;
};
