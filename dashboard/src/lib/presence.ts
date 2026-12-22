// Whether someone is using CoderHelm in this tab, not only leaving it open:
// the tab is in front, and they clicked, typed, scrolled or moved here in the
// last few minutes. The bell and a run's page say so to the server, which then
// sends nothing about what they already see. Kept in memory only.

const HERE_MS = 3 * 60_000;
const EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;

let last = 0;
let listening = false;

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  // Opening the page is using it.
  last = Date.now();
  const now = () => {
    last = Date.now();
  };
  for (const e of EVENTS) window.addEventListener(e, now, { passive: true, capture: true });
}

/** Someone is using this tab now. */
export function isHere(): boolean {
  listen();
  return typeof document !== "undefined" && document.visibilityState === "visible" && Date.now() - last < HERE_MS;
}
