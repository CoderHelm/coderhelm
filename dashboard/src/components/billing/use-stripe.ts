"use client";

import { useEffect, useState } from "react";
import type { Stripe } from "@stripe/stripe-js";
import type { BillingConfig } from "@/lib/billing";
import { loadStripeFor } from "@/lib/stripe-loader";

/** Stripe for a billing config: `loading`, then the instance, or `failed` when the script didn't load. */
export function useStripe(config: BillingConfig | null): {
  stripe: Stripe | null;
  status: "loading" | "ready" | "failed";
} {
  const [state, setState] = useState<{
    stripe: Stripe | null;
    status: "loading" | "ready" | "failed";
  }>({ stripe: null, status: "loading" });
  const key = config?.publishable_key ?? "";
  useEffect(() => {
    if (!config || !key) return;
    let live = true;
    setState({ stripe: null, status: "loading" });
    loadStripeFor(config).then((s) => {
      if (live)
        setState(
          s
            ? { stripe: s, status: "ready" }
            : { stripe: null, status: "failed" },
        );
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}
