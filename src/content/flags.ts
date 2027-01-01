// Build-time switches for what the public site shows.

// Billing's go-live. Off (today), the site names no price and says CoderHelm
// is free for now. On (NEXT_PUBLIC_PRICING_LIVE=1, the PRICING_LIVE repository
// variable at go-live), the plans and the links to them show, and so does what
// must wait for paying customers: the terms' plans, billing and refunds section, Stripe in the
// privacy policy's sub-processors, and the billing docs (docs/content/go-live/).
export const PRICING_LIVE = ["1", "true", "on", "yes"].includes(
  (process.env.NEXT_PUBLIC_PRICING_LIVE ?? "").trim().toLowerCase(),
);
