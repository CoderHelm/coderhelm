# Docs held for billing's go-live

What the docs say about plans and billing goes public at go-live, with the
pricing page, not before. A build with `NEXT_PUBLIC_PRICING_LIVE=1` (the
`PRICING_LIVE` repository variable, set at go-live) runs
`scripts/go-live.mjs` after `import-platform.mjs`, which:

- copies `pages/**` into `content/docs/**` (git-ignored there) and lists each
  new page in its folder's `meta.json`, after the page named in `PAGES` in the
  script;
- replaces each `{/* go-live:<name> */}` line in a docs page with
  `inserts/<name>.mdx`.

A build without the flag leaves every page as it is and removes the copied
pages, so nothing about billing is published. A live build changes tracked
files in the working tree (the inserts and `meta.json`): never commit them.
Edit the text here.

At go-live, after the first live build, run `npm run pages:record` and commit `published-pages.json`, so the new page stays published.
