// Reading what someone typed in the start box, and the server's "pick one" answer.

/** The body of a 409 `choose_repo`: nothing started, the person picks. */
export interface RepoChoice {
  why: string;
  likely: string | null;
  candidates: { repo: string; about?: string }[];
}

/** The ticket the whole text names, as the server reads it: a GitHub issue's address or `owner/name#42`, a Jira ticket's address or `WEB-42`. */
export function ticketIn(text: string): string | null {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  const jira = /^https:\/\/[a-z0-9-]+\.atlassian\.net\/browse\/([A-Za-z][A-Za-z0-9_]*-\d{1,9})(?:[/?#].*)?$/.exec(t) ?? /^([A-Za-z][A-Za-z0-9_]{0,19}-\d{1,9})$/.exec(t);
  if (jira) return jira[1].toUpperCase();
  const issue = /^(?:https?:\/\/(?:www\.)?github\.com\/)?([\w.-]+\/[\w.-]+)(?:#|\/issues\/)(\d+)(?:[/?#].*)?$/.exec(t);
  return issue ? `${issue[1]}#${issue[2]}` : null;
}

/** What a 409 says when the repository has to be picked; null for any other answer. */
export function choiceOf(code: string | undefined, body: Record<string, unknown> | undefined): RepoChoice | null {
  if (code !== "choose_repo" || !Array.isArray(body?.candidates)) return null;
  const likely = typeof body.likely === "string" ? body.likely : null;
  const all = (body.candidates as { repo?: unknown; about?: unknown }[]).flatMap((c) =>
    typeof c?.repo === "string" ? [{ repo: c.repo, about: typeof c.about === "string" ? c.about : undefined }] : [],
  );
  // The likely one leads.
  all.sort((a, b) => Number(b.repo === likely) - Number(a.repo === likely));
  return { why: typeof body.why === "string" ? body.why : "", likely, candidates: all };
}
