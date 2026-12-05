// The published releases of the platform, as both the docs build
// (scripts/import-platform.mjs) and the deploy's scheduled check
// (scripts/newest-release.mjs, .github/workflows/deploy.yml) read them, so
// the two always agree on which release is the newest.

/** A release's tag: vX.Y.Z on the stable channel, vX.Y.Z-beta.N on the beta one. */
export const RELEASE_TAG = /^v\d+\.\d+\.\d+(?:-beta\.\d+)?$/;

/** beta or stable, from the release's own flag, else from its tag. */
export const channelOf = (tag, prerelease) => ((prerelease ?? tag.includes('-')) ? 'beta' : 'stable');

/** The beta a stable release names as the one it promotes ("... the beta v1.2.3-beta.N ..."). */
const PROMOTES = /\bthe beta (v\d+\.\d+\.\d+-beta\.\d+)\b/;

/**
 * Every published release (beta and stable) from GitHub's releases API rows,
 * newest published first, published at or after `since` (milliseconds).
 * Drafts and tags that name no release version are left out. GitHub lists
 * releases by creation, so a stable release promoted from an older beta can
 * come after newer betas there; this order is by publication.
 */
export function publishedReleases(rows, since = 0) {
  return rows
    .filter((r) => r && !r.draft && r.published_at && RELEASE_TAG.test(r.tag_name))
    .map((r) => ({
      name: r.tag_name,
      date: r.published_at.slice(0, 10),
      at: Date.parse(r.published_at),
      channel: channelOf(r.tag_name, r.prerelease),
      promotes: PROMOTES.exec(r.body ?? '')?.[1] ?? null,
    }))
    .filter((r) => r.at >= since)
    .sort((a, b) => b.at - a.at);
}

/** The same list from git tags, for a build that cannot reach GitHub's API. */
export function releasesFromTags(tags, since = 0) {
  return tags
    .filter((t) => RELEASE_TAG.test(t.name))
    .map((t) => ({ name: t.name, date: t.date, at: Date.parse(`${t.date}T00:00:00Z`) || 0, channel: channelOf(t.name), promotes: null }))
    .filter((t) => t.at >= since)
    .sort((a, b) => b.at - a.at);
}

/** GitHub's published releases of `repo` (owner/name), newest first, reading up to `pages` pages of 100. */
export async function fetchReleases(repo, { pages = 20 } = {}) {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'coderhelm-docs-build' };
  if (token) headers.authorization = `Bearer ${token}`;
  const rows = [];
  for (let page = 1; page <= pages; page++) {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, { headers, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for the releases of ${repo}`);
    const batch = await res.json();
    rows.push(...batch);
    if (batch.length < 100) break;
  }
  return publishedReleases(rows);
}
