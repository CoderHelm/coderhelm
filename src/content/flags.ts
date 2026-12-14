// Build-time switches for what the public site shows.

// Billing's go-live. Off (today), the pricing page shows the planned prices
// as "coming soon" and says everything is free while paid plans are finished.
// On (NEXT_PUBLIC_PRICING_LIVE=1, the PRICING_LIVE repository variable at
// go-live), the coming-soon words go, and what must wait for paying customers
// appears: the terms' plans, billing and refunds section, Stripe in the
// privacy policy's sub-processors, and the billing docs (docs/content/go-live/).
export const PRICING_LIVE = ["1", "true", "on", "yes"].includes(
  (process.env.NEXT_PUBLIC_PRICING_LIVE ?? "").trim().toLowerCase(),
);
