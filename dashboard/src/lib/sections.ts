import type { MouseEvent } from "react";

/** A click that stays on this page, not one that opens a new tab or window. */
export const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * Takes the reader to a section of the page: opens it if it is folded, brings
 * it into view, moves keyboard focus there and tints it for a moment. The
 * tint is what a person sees when the page is too short to scroll.
 *
 * A fold is the section's own <details>, or a button marked
 * data-section-toggle with aria-expanded.
 */
export function goToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const fold = el.querySelector<HTMLDetailsElement>(":scope > details:not([open])");
  if (fold) fold.open = true;
  el.querySelector<HTMLButtonElement>('[data-section-toggle][aria-expanded="false"]')?.click();
  window.history.replaceState(window.history.state, "", `#${id}`);
  // After the fold has drawn, so its height counts.
  requestAnimationFrame(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    if (!el.hasAttribute("tabindex")) el.tabIndex = -1;
    el.style.outline = "none";
    el.focus({ preventScroll: true });
    const tint = "color-mix(in srgb, var(--ch-accent) 14%, transparent)";
    el.animate(
      [
        { backgroundColor: tint, boxShadow: `0 0 0 8px ${tint}`, borderRadius: "4px" },
        { backgroundColor: tint, boxShadow: `0 0 0 8px ${tint}`, borderRadius: "4px", offset: 0.5 },
        { backgroundColor: "transparent", boxShadow: "0 0 0 8px transparent", borderRadius: "4px" },
      ],
      { duration: 1400, easing: "ease-out" },
    );
  });
}
