"use client";

/**
 * Stripe's Payment Element (the card fields), in our page: our skeleton at
 * the fields' final height until Stripe says `ready`, then a 120 ms fade, so
 * nothing jumps and no Stripe-coloured loader ever shows. One Elements group
 * per mount, created with the amount it will charge (deferred intent), and
 * updated when the amount or the theme changes.
 *
 * Decisions (spec 16.4 and 16.11, card research 8.1):
 *  - cards only (`paymentMethodTypes: ['card']`), with Apple Pay and Google
 *    Pay where the browser offers them, and Link off;
 *  - no name, email, phone or address fields inside: our own form asks for
 *    them once and they go to Stripe in `billing_details` at confirm;
 *  - `loader: 'never'` (our skeleton), `locale: 'auto'`;
 *  - Stripe's own consent text is off (`terms: never`): our consent line
 *    under the button is the one mandate, naming the Terms and cancellation.
 */

import { useEffect, useRef, useState } from "react";
import type {
  Stripe,
  StripeElements,
  StripePaymentElement,
  StripePaymentElementOptions,
} from "@stripe/stripe-js";
import { stripeAppearance } from "@/lib/stripe-appearance";

export type CardFieldMode =
  | { mode: "subscription"; amount: number }
  | { mode: "payment"; amount: number }
  | { mode: "setup" };

export interface CardFieldState {
  ready: boolean;
  complete: boolean;
  empty: boolean;
}

/** The heights of the card fields as Stripe draws them with our metrics: label 22 + 6, field 36, rows 16 apart, consent line. */
const SKELETON = { label: 22, gap: 6, field: 36, row: 16 };

export function CardField({
  stripe,
  kind,
  recurring,
  disabled = false,
  onState,
  onElements,
  onLoadError,
  testId = "card-field",
}: {
  stripe: Stripe;
  kind: CardFieldMode;
  /** Apple Pay's recurring sheet: what is charged, and how often. */
  recurring?: {
    label: string;
    amount: number;
    interval: "month" | "year";
    managementURL: string;
  };
  disabled?: boolean;
  onState?: (s: CardFieldState) => void;
  /** The group and the element, for `elements.submit()`, the confirm calls and `focus()`. */
  onElements?: (
    elements: StripeElements | null,
    element: StripePaymentElement | null,
  ) => void;
  onLoadError?: () => void;
  testId?: string;
}) {
  const host = useRef<HTMLDivElement | null>(null);
  const group = useRef<StripeElements | null>(null);
  const element = useRef<StripePaymentElement | null>(null);
  const [ready, setReady] = useState(false);
  const stateCb = useRef(onState);
  stateCb.current = onState;
  const elementsCb = useRef(onElements);
  elementsCb.current = onElements;
  const errorCb = useRef(onLoadError);
  errorCb.current = onLoadError;

  // One group per Stripe instance and mode. The amount and Apple Pay's
  // sheet are updated in place below, so typing isn't lost when tax changes.
  const amount = kind.mode === "setup" ? undefined : kind.amount;
  const initial = useRef({ amount, recurring });
  useEffect(() => {
    if (!host.current) return;
    const base = {
      currency: "usd",
      paymentMethodTypes: ["card"],
      appearance: stripeAppearance(),
      loader: "never" as const,
      locale: "auto" as const,
    };
    const first = initial.current.amount ?? 0;
    const elements =
      kind.mode === "setup"
        ? stripe.elements({ ...base, mode: "setup" })
        : kind.mode === "payment"
          ? stripe.elements({
              ...base,
              mode: "payment",
              amount: first,
              setupFutureUsage: "off_session",
            })
          : stripe.elements({ ...base, mode: "subscription", amount: first });
    const paymentOpts: StripePaymentElementOptions = {
      layout: { type: "tabs" },
      wallets: { applePay: "auto", googlePay: "auto", link: "never" },
      fields: {
        billingDetails: {
          name: "never",
          email: "never",
          phone: "never",
          address: "never",
        },
      },
      // Our own consent line under the button is the mandate (it names the
        // Terms and how to cancel); Stripe's would say the same thing twice.
        terms: { card: "never", applePay: "never", googlePay: "never" },
      business: { name: "CoderHelm" },
      ...(initial.current.recurring
        ? { applePay: applePayOptions(initial.current.recurring) }
        : {}),
    };
    const pe = elements.create("payment", paymentOpts);
    group.current = elements;
    element.current = pe;
    let state: CardFieldState = { ready: false, complete: false, empty: true };
    const emit = (next: Partial<CardFieldState>) => {
      state = { ...state, ...next };
      stateCb.current?.(state);
    };
    pe.on("ready", () => {
      setReady(true);
      emit({ ready: true });
    });
    pe.on("change", (e) => emit({ complete: e.complete, empty: e.empty }));
    pe.on("loaderror", () => errorCb.current?.());
    pe.mount(host.current);
    elementsCb.current?.(elements, pe);

    // Our fields grow to 16px under 640px wide (Safari zooms on less): the
    // card fields follow, and they follow a theme change too.
    const phone = window.matchMedia("(max-width: 639px)");
    const restyle = () => elements.update({ appearance: stripeAppearance() });
    phone.addEventListener?.("change", restyle);
    const themeWatch = new MutationObserver(restyle);
    themeWatch.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class"],
    });

    return () => {
      phone.removeEventListener?.("change", restyle);
      themeWatch.disconnect();
      pe.destroy();
      group.current = null;
      element.current = null;
      elementsCb.current?.(null, null);
      setReady(false);
    };
  }, [stripe, kind.mode]);

  // The amount charged follows the preview (tax, credit): Apple Pay's sheet
  // and the bank's check show the real total.
  useEffect(() => {
    if (amount === undefined || !group.current) return;
    if (amount === initial.current.amount) return;
    initial.current.amount = amount;
    group.current.update({ amount });
  }, [amount]);
  const recurringKey = recurring
    ? `${recurring.label}:${recurring.amount}:${recurring.interval}`
    : "";
  useEffect(() => {
    if (!recurring || !element.current) return;
    element.current.update({ applePay: applePayOptions(recurring) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recurringKey]);

  useEffect(() => {
    element.current?.update({ readOnly: disabled });
  }, [disabled]);

  return (
    <div
      className="relative"
      data-testid={testId}
      data-ready={ready ? "true" : "false"}
    >
      {!ready && <CardFieldSkeleton />}
      <div
        ref={host}
        // The frame paints nothing until Stripe has drawn it in our colours:
        // no white box on a dark page (`color-scheme` follows the page).
        className={`[color-scheme:dark] motion-safe:transition-opacity motion-safe:duration-[120ms] ${ready ? "opacity-100" : "pointer-events-none absolute inset-x-0 top-0 opacity-0"}`}
      />
    </div>
  );
}

function applePayOptions(r: {
  label: string;
  amount: number;
  interval: "month" | "year";
  managementURL: string;
}) {
  return {
    recurringPaymentRequest: {
      paymentDescription: r.label,
      managementURL: r.managementURL,
      regularBilling: {
        label: r.label,
        amount: r.amount,
        recurringPaymentIntervalUnit: r.interval,
        recurringPaymentIntervalCount: 1,
      },
    },
  };
}

/** The card fields' outline at their final size, in our colours. */
export function CardFieldSkeleton() {
  const block = (w: string) => (
    <div className={w}>
      <div
        className="animate-pulse rounded-sm bg-control motion-reduce:animate-none"
        style={{
          height: 14,
          width: "40%",
          marginBottom: SKELETON.gap + (SKELETON.label - 14),
        }}
      />
      <div
        className="animate-pulse rounded-md border border-line-strong bg-canvas motion-reduce:animate-none"
        style={{ height: SKELETON.field }}
      />
    </div>
  );
  return (
    <div
      aria-hidden="true"
      data-testid="card-field-skeleton"
      className="flex flex-col gap-4"
    >
      {block("w-full")}
      <div className="grid grid-cols-2 gap-3">
        {block("")}
        {block("")}
      </div>
    </div>
  );
}
