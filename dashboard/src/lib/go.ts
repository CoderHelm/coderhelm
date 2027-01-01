/**
 * Opens a page of the app from code that has no router at hand (a menu's
 * choice). `window.location.assign` would load the whole app again and lose
 * what every page had read. The shell hands the router over when it starts
 * (client-shell.tsx); before that, and for another site, the browser goes.
 */
type Push = (href: string) => void;
let push: Push | null = null;

export function setGo(p: Push | null): void {
  push = p;
}

export function go(href: string): void {
  if (push && href.startsWith("/") && !href.startsWith("//")) push(href);
  else window.location.assign(href);
}
