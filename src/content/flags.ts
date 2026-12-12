// Build-time switches for what the public site shows.

// Pricing goes public at billing's go-live, not before: the pricing page, its
// Markdown twin, the Pricing link in the nav and footer, its llms.txt lines,
// the home page's price line and the billing parts of the terms and privacy
// policy all exist only in a build with NEXT_PUBLIC_PRICING_LIVE=1. Off, the
// site is exactly what it was, and /pricing/ is a not-found page.
export const PRICING_LIVE = ["1", "true", "on", "yes"].includes(
  (process.env.NEXT_PUBLIC_PRICING_LIVE ?? "").trim().toLowerCase(),
);
