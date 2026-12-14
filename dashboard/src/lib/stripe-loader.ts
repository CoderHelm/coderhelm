/**
 * Stripe.js, loaded only where a card is typed: the checkout and the card
 * dialog, on the hosted service, after the billing config answered. The
 * package is imported with `import()` here and nowhere else, so no other
 * page's bundle carries it and no other page (and no self-hosted page, ever)
 * makes a request to stripe.com. `@stripe/stripe-js/pure` adds the script
 * only when `loadStripe` is called, not on import.
 *
 * The publishable key comes from `GET /api/billing/config` at run time; no
 * key is ever written in the dashboard.
 */

import type { Stripe } from "@stripe/stripe-js";
import { isSelfHosted } from "@/lib/runtime-config";
import type { BillingConfig } from "@/lib/billing";

let loading: { key: string; promise: Promise<Stripe | null> } | null = null;

/** Stripe for this config's key; null on a self-hosted install or when the script can't load. */
export function loadStripeFor(config: BillingConfig): Promise<Stripe | null> {
  if (isSelfHosted() || !config.publishable_key) return Promise.resolve(null);
  if (loading && loading.key === config.publishable_key) return loading.promise;
  const promise = import("@stripe/stripe-js/pure")
    .then(({ loadStripe }) => loadStripe(config.publishable_key))
    .catch(() => {
      loading = null;
      return null;
    });
  loading = { key: config.publishable_key, promise };
  return promise;
}
