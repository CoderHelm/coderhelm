// Repo names on Your machine: the org said once when every repo shares it,
// and names that wrap only between words.

/** The one org every repo is under, if there is one: then rows show only the repo name. */
export function oneOrg(repos: string[]): string | null {
  const orgs = new Set(repos.map((r) => r.split("/")[0]));
  return orgs.size === 1 && repos.length > 0 && repos.every((r) => r.includes("/")) ? [...orgs][0] : null;
}

/** A repo's name for a row: without the org when every repo shares it. */
export function repoName(repo: string, org: string | null): string {
  return org && repo.startsWith(`${org}/`) ? repo.slice(org.length + 1) : repo;
}

/** The name split where a line may break: after `/`, `-`, `_` and `.`, never inside a word. */
export function breakParts(name: string): string[] {
  return name.split(/(?<=[/_.-])/);
}
