"use client";

/**
 * Upgrade to Team (spec 16.4): our own page, not Stripe Checkout. Billing
 * details on the left, the order summary on the right with the exact total
 * on the Pay button; on a phone, one column with the summary folded into a
 * bar at the top and Pay at the end of the form.
 *
 * The payment, step by step (spec 12.1):
 *  1. Stripe checks the card fields (`elements.submit()`).
 *  2. `POST /subscribe` with the previewed total (`expected_total`): the
 *     gateway makes an incomplete subscription and answers its invoice's
 *     secret. The request carries an Idempotency-Key for this attempt and
 *     the summary's version.
 *  3. Stripe confirms the payment with the card typed here, opening the
 *     bank's check (3D Secure) over the page when the bank asks for one.
 *  4. `POST /subscribe/confirm`, and the success screen.
 *
 * A decline leaves the incomplete subscription in place: pressing Pay again
 * with the same details confirms the same invoice with whatever card is in
 * the fields now. Changed details (address, period, email) are a new attempt:
 * the old one is abandoned first, because the gateway's checkout lease
 * belongs to the attempt's key.
 */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  Stripe,
  StripeElements,
  StripePaymentElement,
} from "@stripe/stripe-js";
import {
  BillingDetailsForm,
  addressComplete,
  detailErrors,
  taxIdOf,
  type BillingDetails,
} from "@/components/billing/billing-details";
import {
  CardField,
  CardFieldSkeleton,
  type CardFieldState,
} from "@/components/billing/card-field";
import {
  IntervalChoice,
  OrderSummary,
  SmallSpinner,
} from "@/components/billing/order-summary";
import {
  PaymentAlert,
  type PaymentProblem,
} from "@/components/billing/payment-alert";
import { SuccessCheck } from "@/components/billing/success-check";
import { useStripe } from "@/components/billing/use-stripe";
import { Callout } from "@/components/callout";
import { EmptyState } from "@/components/empty-state";
import { Page, PageHeader, cardClass } from "@/components/page";
import { useToast } from "@/components/toast";
import { buttonClass, fullWidthOnPhone } from "@/components/ui";
import { api } from "@/lib/api";
import {
  attemptKey,
  billingApi,
  billingError,
  billingDate,
  brandName,
  money,
  ordinalDay,
  type BillingConfig,
  type BillingSummary,
  type Interval,
  type Preview,
  type SubscribeRequest,
} from "@/lib/billing";
import {
  API_ERRORS,
  CHECKOUT_COPY,
  fill,
  keyForStripeError,
  knownKey,
  type DeclineAction,
} from "@/lib/billing-copy";
import { countryName, guessCountry, needsVat } from "@/lib/billing-regions";
import { siteUrl } from "@/lib/runtime-config";
import type { Me } from "@/hooks/use-can";

type Phase = "idle" | "paying" | "bank" | "confirming";

interface Attempt {
  key: string;
  /** The request body it was for: the same body may reuse the key, another may not. */
  body: string;
  /** The answer was final (2xx or 4xx): the next request needs a new key even for the same body. */
  answered: boolean;
  clientSecret?: string;
}

interface Success {
  amount: number | null;
  card: { brand: string; last4: string } | null;
  email: string;
  processing: boolean;
}

const BANK_AFTER_MS = 1200;

function vatOnFile(
  summary: BillingSummary | null,
): { status: string; masked: string } | null {
  const v = summary?.tax_ids?.find(
    (t) => t.type === "eu_vat" || t.type === "gb_vat",
  );
  return v
    ? { status: v.verification ?? "pending", masked: v.value_masked }
    : null;
}

function LockGlyph() {
  return (
    <svg
      aria-hidden="true"
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mt-0.5 shrink-0"
    >
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

export function Checkout({
  me,
  config,
  initial,
  teamName,
}: {
  me: Me;
  config: BillingConfig;
  initial: BillingSummary;
  teamName: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();
  const { stripe, status: stripeStatus } = useStripe(config);

  const [summary, setSummary] = useState<BillingSummary>(initial);
  const summaryRef = useRef(summary);
  summaryRef.current = summary;
  const [interval, setInterval_] = useState<Interval>(
    params.get("interval") === "year" ? "year" : "month",
  );
  const [details, setDetails] = useState<BillingDetails>(() => ({
    email: initial.billing_email || me.email || "",
    name: initial.billing_name || teamName || "",
    address: { country: guessCountry(), ...(initial.address ?? {}) },
    taxOpen: false,
    taxType: "",
    taxValue: "",
  }));
  const [card, setCard] = useState<CardFieldState>({
    ready: false,
    complete: false,
    empty: true,
  });
  const elementsRef = useRef<{
    elements: StripeElements | null;
    element: StripePaymentElement | null;
  }>({ elements: null, element: null });
  const [cardKey, setCardKey] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [problem, setProblem] = useState<PaymentProblem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  const [lockedBy, setLockedBy] = useState<string | null>(null);
  const [success, setSuccess] = useState<Success | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const attempt = useRef<Attempt | null>(null);
  const live = useRef<HTMLParagraphElement | null>(null);
  const [announce, setAnnounce] = useState("");

  // ── The preview: tax for this address, debounced ─────────────────────────
  const [preview, setPreview] = useState<Preview | null>(null);
  const [recomputing, setRecomputing] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const addressReady = addressComplete(details.address);
  const taxId = taxIdOf(details);
  const previewBody = useMemo(
    () =>
      JSON.stringify({
        interval,
        address: addressReady ? details.address : undefined,
        tax_id: taxId,
      }),
    [interval, addressReady, details.address, taxId],
  );
  const [previewTick, setPreviewTick] = useState(0);
  useEffect(() => {
    let live = true;
    setRecomputing(true);
    setPreviewFailed(false);
    const t = window.setTimeout(() => {
      billingApi
        .preview(JSON.parse(previewBody))
        .then((p) => {
          if (!live) return;
          setPreview(p);
        })
        .catch(() => {
          if (!live) return;
          setPreview(null);
          setPreviewFailed(true);
        })
        .finally(() => live && setRecomputing(false));
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [previewBody, previewTick]);

  // ── VAT: an EU or UK buyer needs a VAT number Stripe has verified ────────
  const vat = needsVat(details.address.country);
  const onFile = vatOnFile(summary);
  const [vatState, setVatState] = useState<
    "idle" | "checking" | "verified" | "unverified" | "invalid"
  >(onFile?.status === "verified" ? "verified" : "idle");
  const checkedVat = useRef<string>("");
  const pollSummary = useCallback(
    async (
      until: (s: BillingSummary) => boolean,
      tries: number,
      everyMs: number,
    ) => {
      for (let i = 0; i < tries; i++) {
        try {
          const s = await billingApi.summary();
          setSummary(s);
          if (until(s)) return s;
        } catch {
          // a missed read is retried
        }
        await new Promise((r) => window.setTimeout(r, everyMs));
      }
      return null;
    },
    [],
  );
  const checkVat = useCallback(async () => {
    const t = taxIdOf(details);
    if (!vat || !t || checkedVat.current === `${t.type}:${t.value}`) return;
    checkedVat.current = `${t.type}:${t.value}`;
    setVatState("checking");
    try {
      const s = await billingApi.addTaxId(
        t,
        attemptKey(),
        summaryRef.current.version,
      );
      setSummary(s);
      const status = vatOnFile(s)?.status;
      if (status === "verified") return setVatState("verified");
      if (status === "unverified" || status === "unavailable")
        return setVatState("unverified");
      // Stripe asks the tax authority: every 3 seconds, for up to a minute.
      const done = await pollSummary(
        (x) =>
          ["verified", "unverified", "unavailable"].includes(
            vatOnFile(x)?.status ?? "",
          ),
        20,
        3000,
      );
      setVatState(
        vatOnFile(done)?.status === "verified"
          ? "verified"
          : done
            ? "unverified"
            : "checking",
      );
    } catch (e) {
      const err = billingError(e);
      checkedVat.current = "";
      if (err?.code === "stale") {
        setSummary(await billingApi.summary());
        setVatState("idle");
        return;
      }
      setVatState(err?.code === "tax_id_invalid" ? "invalid" : "idle");
    }
  }, [details, vat, pollSummary]);
  const vatOk = !vat || vatState === "verified";
  const taxStatus = !vat
    ? null
    : vatState === "checking"
      ? { tone: "muted" as const, text: API_ERRORS.vat_pending }
      : vatState === "verified"
        ? {
            tone: "good" as const,
            text:
              onFile && !details.taxValue
                ? `Verified: ${onFile.masked}`
                : "Verified with the tax authority.",
          }
        : vatState === "unverified"
          ? { tone: "bad" as const, text: API_ERRORS.vat_unverified }
          : vatState === "invalid"
            ? { tone: "bad" as const, text: API_ERRORS.tax_id_invalid }
            : null;
  // A verified VAT number already on file counts as given.
  const errors = detailErrors(
    onFile?.status === "verified"
      ? { ...details, taxValue: details.taxValue || onFile.masked }
      : details,
  );
  const detailsOk = Object.keys(errors).length === 0;

  // ── What Pay needs ───────────────────────────────────────────────────────
  const busy = phase !== "idle";
  // No total until the address is in: the tax isn't known before it.
  const total = addressReady ? (preview?.today ?? null) : null;
  const ready =
    card.complete &&
    detailsOk &&
    !!preview &&
    !recomputing &&
    vatOk &&
    !held &&
    !busy;
  const missing = !card.complete
    ? "Enter your card to pay."
    : !detailsOk
      ? "Fill in the billing details to pay."
      : !vatOk
        ? vatState === "checking"
          ? "Waiting for the VAT number check."
          : "Add a verified VAT number to pay."
        : recomputing || !preview
          ? "Working out the total."
          : null;
  const payLabel =
    phase === "bank"
      ? CHECKOUT_COPY.waitingForBank
      : phase === "paying" || phase === "confirming"
        ? "Paying..."
        : total !== null
          ? `Pay ${money(total)} and upgrade`
          : "Pay and upgrade";

  const billingDetailsForStripe = () => ({
    name: details.name.trim(),
    email: details.email.trim(),
    address: {
      line1: details.address.line1 ?? "",
      line2: details.address.line2 ?? "",
      city: details.address.city ?? "",
      state: details.address.state ?? "",
      postal_code: details.address.postal_code ?? "",
      country: details.address.country ?? "",
    },
  });

  const refreshSummary = async () => {
    const s = await billingApi.summary();
    setSummary(s);
    return s;
  };

  /** The payment went through (or is going through): confirm with the gateway and say so. */
  const finish = async (processing = false) => {
    setPhase("confirming");
    let s = summaryRef.current;
    for (let tries = 0; tries < 2; tries++) {
      try {
        s = await refreshSummary();
        s = await billingApi.confirm(attemptKey(), s.version);
        setSummary(s);
        break;
      } catch (e) {
        if (billingError(e)?.code !== "stale") break;
      }
    }
    if (s.plan !== "team") {
      // The bank or Stripe's event can be a moment behind the page.
      s =
        (await pollSummary(
          (x) => x.plan === "team",
          processing ? 40 : 8,
          processing ? 3000 : 1500,
        )) ?? s;
    }
    attempt.current = null;
    setPhase("idle");
    setSuccess({
      amount: total,
      card: s.default_pm
        ? { brand: s.default_pm.brand, last4: s.default_pm.last4 }
        : null,
      email: details.email.trim(),
      processing: s.plan !== "team",
    });
    setAnnounce(
      s.plan === "team"
        ? "Payment confirmed. You're on Team."
        : "Payment processing. This page updates by itself.",
    );
  };

  /** A refusal from the billing API, in the page's words. */
  const refused = async (e: unknown) => {
    const err = billingError(e);
    // A refused attempt can still have moved the billing row (the lease): the next try needs its version.
    await refreshSummary().catch(() => {});
    const now = Date.now();
    if (!err || err.status >= 500) {
      // Nothing final: the same request may be sent again with the same key.
      if (attempt.current) attempt.current.answered = false;
      setProblem({
        key:
          err?.code === "stripe_unavailable" || err?.status === 503
            ? "stripe_unavailable"
            : "our_error",
        at: now,
      });
      return;
    }
    if (attempt.current) attempt.current.answered = true;
    switch (err.code) {
      case "payment_failed":
        setProblem({ key: knownKey(err.body.message_key), at: now });
        return;
      case "too_many_attempts":
        setProblem({ key: "rate_limited", at: now });
        return;
      case "total_changed": {
        const t =
          typeof err.body.total === "number"
            ? money(err.body.total)
            : "a new amount";
        setProblem({
          title: fill(API_ERRORS.total_changed, { total: t }),
          at: now,
        });
        setPreviewTick((n) => n + 1);
        return;
      }
      case "stale":
        setProblem({ title: API_ERRORS.stale, at: now });
        return;
      case "checkout_in_progress":
        setLockedBy(typeof err.body.by === "string" ? err.body.by : "Someone");
        return;
      case "country_held":
        setHeld(details.address.country ?? "");
        return;
      case "vat_required":
      case "vat_unverified":
      case "vat_pending":
        setVatState(err.code === "vat_pending" ? "checking" : "unverified");
        setShowAllErrors(true);
        return;
      case "tax_id_invalid":
        setVatState("invalid");
        setProblem({ title: API_ERRORS.tax_id_invalid, at: now });
        return;
      case "address_incomplete":
        setShowAllErrors(true);
        setProblem({ title: API_ERRORS.address_incomplete, at: now });
        return;
      case "wrong_state":
      case "internal_team":
      case "dispute_block":
      case "billing_forbidden":
        await refreshSummary().catch(() => {});
        setProblem({
          title:
            API_ERRORS[err.code] ??
            (typeof err.body.message === "string"
              ? err.body.message
              : "Billing changed a moment ago."),
          at: now,
        });
        return;
      default:
        setProblem({ key: "our_error", at: now });
    }
  };

  const confirmWithStripe = async (
    s: Stripe,
    elements: StripeElements,
    clientSecret: string,
  ) => {
    const bankTimer = window.setTimeout(() => {
      setPhase("bank");
      setAnnounce(CHECKOUT_COPY.bankAnnounce);
    }, BANK_AFTER_MS);
    try {
      return await s.confirmPayment({
        elements,
        clientSecret,
        confirmParams: {
          return_url: `${window.location.origin}/settings/billing/upgrade/?confirm=1`,
          payment_method_data: { billing_details: billingDetailsForStripe() },
        },
        redirect: "if_required",
      });
    } finally {
      window.clearTimeout(bankTimer);
    }
  };

  const pay = async () => {
    setShowAllErrors(true);
    if (!ready || !stripe) return;
    const { elements } = elementsRef.current;
    if (!elements) return;
    setProblem(null);
    setNotice(null);
    setPhase("paying");
    setAnnounce("Paying...");
    try {
      const checked = await elements.submit();
      if (checked.error) {
        // Stripe shows what's wrong under its own field.
        setPhase("idle");
        return;
      }
      const body: SubscribeRequest = {
        interval,
        expected_total: total ?? 0,
        billing_name: details.name.trim(),
        billing_email: details.email.trim(),
        address: details.address,
        ...(taxId ? { tax_id: taxId } : {}),
      };
      const bodyText = JSON.stringify(body);
      let secret =
        attempt.current?.body === bodyText
          ? attempt.current.clientSecret
          : undefined;
      if (!secret) {
        if (
          attempt.current?.clientSecret &&
          attempt.current.body !== bodyText
        ) {
          // Stripe holds an attempt for other details: let it go first.
          try {
            const s = await refreshSummary();
            if (s.state === "checkout_pending")
              setSummary(await billingApi.abandon(attemptKey(), s.version));
          } catch {
            // a refusal here shows on the subscribe below
          }
          attempt.current = null;
        }
        const reuse =
          attempt.current &&
          attempt.current.body === bodyText &&
          !attempt.current.answered;
        const key =
          reuse && attempt.current ? attempt.current.key : attemptKey();
        attempt.current = { key, body: bodyText, answered: false };
        let res;
        try {
          res = await billingApi.subscribe(
            body,
            key,
            summaryRef.current.version,
          );
        } catch (e) {
          setPhase("idle");
          await refused(e);
          return;
        }
        attempt.current.answered = true;
        if (res.status === "active") return finish();
        attempt.current.clientSecret = res.client_secret;
        secret = res.client_secret;
        if (res.status === "requires_action") {
          const next = await stripe.handleNextAction({
            clientSecret: res.client_secret,
          });
          if (next.error) {
            setPhase("idle");
            setProblem({
              key: keyForStripeError(next.error) ?? "authentication_failed",
              at: Date.now(),
            });
            return;
          }
          return finish(next.paymentIntent?.status === "processing");
        }
      }
      const result = await confirmWithStripe(stripe, elements, secret);
      if (result.error) {
        setPhase("idle");
        const key = keyForStripeError(result.error);
        if (key) {
          setProblem({ key, at: Date.now() });
          setAnnounce("");
        }
        return;
      }
      const st = result.paymentIntent?.status;
      if (
        st === "succeeded" ||
        st === "processing" ||
        st === "requires_capture"
      )
        return finish(st === "processing");
      setPhase("idle");
      setProblem({ key: "generic", at: Date.now() });
    } catch {
      setPhase("idle");
      setProblem({ key: "our_error", at: Date.now() });
    }
  };

  const onAction = (a: DeclineAction) => {
    if (a === "different_card") {
      // A fresh card field: the old number is gone, the rest of the form stays.
      setProblem(null);
      setCard({ ready: false, complete: false, empty: true });
      setCardKey((k) => k + 1);
    } else if (a === "billing_history") {
      router.push("/settings/billing");
    } else {
      setProblem(null);
      void pay();
    }
  };

  // Back from a bank's page (a redirect): confirm and show the result.
  const returned = useRef(false);
  useEffect(() => {
    if (returned.current || params.get("confirm") !== "1") return;
    returned.current = true;
    void finish(params.get("redirect_status") === "processing");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  // A focused decline field once the alert says which.
  useEffect(() => {
    if (!problem?.key) return;
    if (
      ["incorrect_cvc", "incorrect_number", "invalid_expiry"].includes(
        problem.key,
      )
    ) {
      window.setTimeout(() => elementsRef.current.element?.focus(), 50);
    }
  }, [problem]);

  useEffect(() => {
    if (live.current) live.current.textContent = announce;
  }, [announce]);

  if (success) return <SuccessView success={success} teamName={teamName} />;
  if (lockedBy)
    return (
      <LockedView
        name={lockedBy}
        me={me}
        onRefresh={() => window.location.reload()}
      />
    );

  const recurringLabel = `CoderHelm Team (${interval === "year" ? "annual" : "monthly"})`;
  const renewDay =
    interval === "year"
      ? billingDate(new Date()).replace(/, \d{4}$/, "")
      : `the ${ordinalDay(new Date())}`;
  const thenAmount =
    preview?.then.amount ??
    (interval === "year"
      ? config.prices.team_year.amount
      : config.prices.team_month.amount);
  const terms = siteUrl();

  const payBlock = (where: "summary" | "form") => (
    // A column whose children stretch: the Pay button fills it without a width of its own.
    <div
      className={`flex-col gap-3 ${where === "summary" ? "hidden lg:flex" : "flex lg:hidden"}`}
    >
      {problem && <PaymentAlert problem={problem} onAction={onAction} />}
      <button
        type="button"
        onClick={() => void pay()}
        // Pressable while something is missing, so it can say what (and show
        // every field's error); `aria-disabled` tells assistive tech it won't pay.
        disabled={busy}
        aria-disabled={!ready}
        aria-describedby={missing && !busy ? `pay-hint-${where}` : undefined}
        aria-busy={busy}
        data-testid="pay"
        className={`${buttonClass("primary", "lg")} gap-2 ${!ready && !busy ? "cursor-not-allowed opacity-50 hover:bg-inverse" : ""}`}
      >
        {busy && <SmallSpinner />}
        {payLabel}
      </button>
      {missing && !busy && (
        <p id={`pay-hint-${where}`} className="text-xs text-fg-muted">
          {missing}
        </p>
      )}
      <p className="text-xs text-fg-muted">
        {CHECKOUT_COPY.consentBefore}
        {terms ? (
          <a href={`${terms}/terms`} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-fg">
            Terms
          </a>
        ) : (
          "Terms"
        )}
        {CHECKOUT_COPY.consentAfter}
      </p>
      <p className="flex items-start gap-1.5 text-xs text-fg-muted">
        <LockGlyph />
        <span>{CHECKOUT_COPY.security}</span>
      </p>
    </div>
  );

  const summaryCard = (pay: boolean) => (
    <OrderSummary
      config={config}
      interval={interval}
      preview={preview}
      recomputing={recomputing}
      addressReady={addressReady}
      previewFailed={previewFailed}
      dim={busy}
      testId={pay ? "order-summary" : "order-summary-phone"}
    >
      {pay ? payBlock("summary") : null}
    </OrderSummary>
  );

  return (
    <Page>
      <PageHeader
        title="Upgrade to Team"
        lead={`Unlimited repositories, runs and reviews for everyone on ${teamName || "your team"}. You bring your own model key, so this is the whole price.`}
      />
      <p
        ref={live}
        role="status"
        aria-live="polite"
        className="sr-only"
        data-testid="checkout-live"
      />
      <div className="mt-6 grid max-w-[60rem] gap-8 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start">
        {/* Phone: the summary as a bar, folded until asked. */}
        <div className="lg:hidden">
          <button
            type="button"
            aria-expanded={summaryOpen}
            aria-controls="phone-summary"
            onClick={() => setSummaryOpen((o) => !o)}
            data-testid="summary-bar"
            className={`flex w-full items-center justify-between gap-3 ${cardClass} min-h-11 text-left text-sm`}
          >
            <span className="min-w-0">
              <span className="font-medium text-fg">
                Team, {interval === "year" ? "annual" : "monthly"}.
              </span>{" "}
              <span className="text-fg-secondary">
                Total{" "}
                {total !== null
                  ? money(total)
                  : `${money(thenAmount)} plus tax`}
              </span>
            </span>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`h-4 w-4 shrink-0 text-fg-muted transition-transform motion-reduce:transition-none ${summaryOpen ? "rotate-180" : ""}`}
            >
              <path d="M6 8l4 4 4-4" />
            </svg>
          </button>
          {summaryOpen && (
            <div id="phone-summary" className="mt-3">
              {summaryCard(false)}
            </div>
          )}
        </div>

        <div
          className="min-w-0 space-y-8"
          inert={busy}
          data-testid="checkout-form"
        >
          {notice && <Callout variant="info">{notice}</Callout>}
          <section aria-labelledby="period-heading" className="space-y-3">
            <h2
              id="period-heading"
              className="text-section-title text-fg-strong"
            >
              Billing
            </h2>
            <IntervalChoice
              config={config}
              value={interval}
              onChange={setInterval_}
              disabled={busy}
            />
          </section>

          <section aria-labelledby="details-heading" className="space-y-3">
            <h2
              id="details-heading"
              className="text-section-title text-fg-strong"
            >
              Billing details
            </h2>
            <BillingDetailsForm
              value={details}
              onChange={(d) => {
                if (d.address.country !== details.address.country) {
                  setHeld(null);
                  setVatState(
                    vatOnFile(summary)?.status === "verified"
                      ? "verified"
                      : "idle",
                  );
                  checkedVat.current = "";
                }
                if (d.taxValue !== details.taxValue && vatState !== "verified")
                  setVatState("idle");
                setDetails(d);
              }}
              disabled={busy}
              showAllErrors={showAllErrors}
              taxStatus={taxStatus}
              onTaxBlur={() => void checkVat()}
            />
          </section>

          <section aria-labelledby="pm-heading" className="space-y-3">
            <h2 id="pm-heading" className="text-section-title text-fg-strong">
              Payment method
            </h2>
            {held ? (
              <Callout
                variant="warning"
                title="Online payment isn't open there yet"
                actions={
                  <Link
                    href="/support"
                    className={buttonClass("secondary", "sm")}
                  >
                    Contact support
                  </Link>
                }
              >
                <p data-testid="country-held">
                  {fill(API_ERRORS.country_held, {
                    country: countryName(held),
                  })}
                </p>
              </Callout>
            ) : (
              <div
                className="rounded-lg border border-line bg-surface p-4"
                data-testid="payment-panel"
              >
                {stripeStatus === "failed" ? (
                  <Callout variant="error" title="The card form didn't load">
                    <p>
                      Check your connection, or turn off anything that blocks
                      scripts on this page, then reload.
                    </p>
                  </Callout>
                ) : stripe ? (
                  <CardField
                    key={cardKey}
                    stripe={stripe}
                    kind={{ mode: "subscription", amount: total ?? thenAmount }}
                    recurring={{
                      label: recurringLabel,
                      amount: thenAmount,
                      interval,
                      managementURL: `${window.location.origin}/settings/billing/`,
                    }}
                    disabled={busy}
                    onState={setCard}
                    onElements={(elements, element) => {
                      elementsRef.current = { elements, element };
                    }}
                  />
                ) : (
                  <CardFieldSkeleton />
                )}
              </div>
            )}
            <p className="text-sm text-fg-muted" data-testid="charge-line">
              {total !== null
                ? `You'll be charged ${money(total)} today, then ${money(thenAmount)} plus tax every ${interval === "year" ? "year" : "month"} on ${renewDay}.`
                : `You'll be charged ${money(thenAmount)} plus tax today, then every ${interval === "year" ? "year" : "month"} on ${renewDay}.`}{" "}
              Cancel any time; Team stays until the end of the paid period.
            </p>
          </section>

          {payBlock("form")}
        </div>

        <aside
          className="hidden lg:sticky lg:top-6 lg:block"
          aria-label="Order summary"
        >
          {summaryCard(true)}
        </aside>
      </div>
    </Page>
  );
}

function SuccessView({
  success,
  teamName,
}: {
  success: Success;
  teamName: string;
}) {
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <Page>
      <div
        className="mx-auto flex max-w-md flex-col items-center py-16 text-center"
        data-testid="checkout-success"
      >
        <SuccessCheck />
        <h2
          ref={heading}
          tabIndex={-1}
          className="mt-5 text-xl font-semibold text-fg-strong outline-none"
        >
          {success.processing
            ? "Your payment is going through."
            : "You're on Team."}
        </h2>
        <p className="mt-2 text-sm text-fg-secondary">
          {success.processing
            ? "Your bank is still processing it. This page updates by itself, and we'll email you when it's done."
            : success.amount !== null && success.card
              ? `We charged ${money(success.amount)} to ${brandName(success.card.brand)} ending ${success.card.last4}. ${teamName || "Your team"} has unlimited repositories, runs and reviews now.`
              : `${teamName || "Your team"} has unlimited repositories, runs and reviews now.`}
        </p>
        {success.email && (
          <p className="mt-1 text-sm text-fg-muted">
            A receipt is on its way to {success.email}.
          </p>
        )}
        <div className="mt-6 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <Link
            href="/settings/billing"
            className={`${buttonClass("primary", "md")} ${fullWidthOnPhone}`}
          >
            Go to billing
          </Link>
          <Link
            href="/"
            className={`${buttonClass("secondary", "md")} ${fullWidthOnPhone}`}
          >
            Back to work
          </Link>
        </div>
      </div>
    </Page>
  );
}

function LockedView({
  name,
  me,
  onRefresh,
}: {
  name: string;
  me: Me;
  onRefresh: () => void;
}) {
  const mine = !!name && (name === me.name || name === me.email);
  return (
    <Page>
      <PageHeader title="Upgrade to Team" />
      <div className="mt-6 max-w-xl" data-testid="checkout-locked">
        <EmptyState
          title={
            mine
              ? "You're upgrading in another tab"
              : fill(API_ERRORS.checkout_in_progress, { name })
          }
          action={
            <button
              type="button"
              className={buttonClass("secondary", "md")}
              onClick={onRefresh}
            >
              Refresh
            </button>
          }
        >
          {mine
            ? "Finish there, or come back in a few minutes and start again here."
            : "One upgrade at a time. Refresh in a minute to see where it is."}
        </EmptyState>
      </div>
    </Page>
  );
}
