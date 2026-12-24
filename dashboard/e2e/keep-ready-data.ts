// "Get it ready to merge" where a page isn't about it: nobody asked, and
// nothing is set. keep-ready.spec.ts covers the card and its settings.
const ANSWERS: Record<string, unknown> = {
  "/api/prs/care": { state: "off", message: "CoderHelm isn't working on this pull request.", reason: null, care: null },
  "/api/prs/care/settings": { mine: false, github_login: "dana-ortiz", repos_off: [] },
  // Its risk, where nothing has rated it: the card isn't drawn.
  "/api/prs/risk": { state: "none", mode: "watch", rating: null },
};

/** The answer to a read of it, or undefined for any other path. */
export const keepReadyOff = (path: string): unknown => ANSWERS[path];
