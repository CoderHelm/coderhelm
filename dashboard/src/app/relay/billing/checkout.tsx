"use client";

/**
 * Paying for one self-hosted install's relay (spec 8.3, 12.10, 16.4 in relay
 * mode), or stopping it once it is paid (8.6). The checkout's own parts
 * (the period choice, billing details, the card field, the decline alert,
 * the success check) from components/billing.
 *
 * The total: once the address has a country and a postal code, the page
 * asks the gateway's relay preview (`POST /api/relay/preview`) for the exact
 * total with tax and any proration, and shows it on the Pay button before
 * anything is charged; a team whose plan includes the relay is told so. An
 * older gateway without the preview answers 404, and the page falls back to
 * the charge's own check: the server compares `expected_total` (12.1) and
 * answers 409 `total_changed` with the real total, nothing is charged, and
 * the page shows the new total on the Pay button before anyone pays it.
 */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StripeElements, StripePaymentElement } from "@stripe/stripe-js";
import { api } from "@/lib/api";
import {
  attemptKey,
  billingApi,
  billingDate,
  billingError,
  brandName,
  money,
  price,
  type BillingConfig,
  type BillingSummary,
  type Interval,
} from "@/lib/billing";
import { API_ERRORS, CHECKOUT_COPY, fill, keyForStripeError, knownKey, type DeclineAction } from "@/lib/billing-copy";
import { relayLook } from "@/lib/billing-staff";
import { guessCountry } from "@/lib/billing-regions";
import {
  linkedAddress,
  relayApi,
  type RelayInstallBilling,
  type RelayPreview,
  type RelaySubscribeRequest,
} from "@/lib/relay-billing";
import { siteUrl } from "@/lib/runtime-config";
import type { Me } from "@/hooks/use-can";
import { BillingDetailsForm, detailErrors, taxIdOf, type BillingDetails } from "@/components/billing/billing-details";
import { CardField, CardFieldSkeleton, type CardFieldState } from "@/components/billing/card-field";
import { IntervalChoice, SmallSpinner } from "@/components/billing/order-summary";
import { PaymentAlert, type PaymentProblem } from "@/components/billing/payment-alert";
import { SuccessCheck } from "@/components/billing/success-check";
import { useStripe } from "@/components/billing/use-stripe";
import { Callout } from "@/components/callout";
import { EmptyState } from "@/components/empty-state";
import { Chip, ListError } from "@/components/list";
import { Modal, ModalCancel } from "@/components/modal";
import { Page, PageHeader, cardClass } from "@/components/page";
import { buttonClass, fullWidthOnPhone } from "@/components/ui";
import { RelaySkeleton } from "./parts";

const INCLUDES = [
  "GitHub events and tokens through CoderHelm's GitHub App",
  "The Jira relay and the integration apps' sign-ins",
  "Email through CoderHelm",
  "Your name.coderhelm.com address",
];

interface Attempt {
  key: string;
  body: string;
  answered: boolean;
  clientSecret?: string;
}

export function RelayForInstall({ installId, config, me }: { installId: string; config: BillingConfig; me: Me }) {
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [teamName, setTeamName] = useState("");
  const [failed, setFailed] = useState(false);
  const [stopped, setStopped] = useState<RelayInstallBilling | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    Promise.all([billingApi.summary(), api.listTeams().catch(() => ({ teams: [] as { current?: boolean; org?: string }[] }))])
      .then(([s, t]) => {
        setTeamName(t.teams.find((x) => x.current)?.org ?? "");
        setSummary(s);
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  if (failed) {
    return (
      <Page>
        <PageHeader title="Relay billing" />
        <div className="mt-6 max-w-xl">
          <ListError title="We couldn't load billing" onRetry={load}>
            {"Nothing changed. The install's relay isn't affected."}
          </ListError>
        </div>
      </Page>
    );
  }
  if (!summary) return <RelaySkeleton />;

  const inst = summary.relay_installs?.find((r) => r.install_id === installId) ?? null;
  const address = inst?.address ?? linkedAddress(installId) ?? "this install";
  const team = teamName || "Your team";

  if (stopped) return <StoppedView address={address} result={stopped} />;
  if (!summary.can_manage) {
    const names = summary.managers.map((m) => m.name).filter(Boolean);
    return (
      <Plain title="Ask someone who manages billing" testId="relay-no-permission">
        {names.length
          ? `Billing for ${team} is managed by ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`}. Ask one of them to pay for this install's relay.`
          : `Ask an owner or admin of ${team} to pay for this install's relay.`}
      </Plain>
    );
  }
  if (inst && ["paid", "included", "past_due"].includes(inst.state)) {
    return <Manage summary={summary} installId={installId} address={address} state={inst.state} since={inst.since} team={team} config={config} onStopped={setStopped} />;
  }
  if (summary.internal || summary.plan === "team") {
    return (
      <Plain title="Included with your Team plan" testId="relay-included-plan">
        {`${address}'s relay is included with ${team}'s plan. There's nothing to pay.`}
      </Plain>
    );
  }
  if (summary.state === "disputed") {
    return (
      <Plain title="Billing needs a word with support" testId="relay-disputed" action={<Link href="/support" className={buttonClass("secondary", "md")}>Contact support</Link>}>
        {API_ERRORS.dispute_block}
      </Plain>
    );
  }
  return <RelayCheckout installId={installId} address={address} config={config} me={me} initial={summary} team={teamName} />;
}

function Plain({ title, children, action, testId }: { title: string; children: React.ReactNode; action?: React.ReactNode; testId: string }) {
  return (
    <Page>
      <PageHeader title="Relay billing" />
      <div className="mt-6 max-w-xl" data-testid={testId}>
        <EmptyState title={title} action={action ?? <Link href="/" className={buttonClass("secondary", "md")}>Back to work</Link>}>
          {children}
        </EmptyState>
      </div>
    </Page>
  );
}

// ── Checkout ────────────────────────────────────────────────────────────────

function RelayCheckout({
  installId,
  address,
  config,
  me,
  initial,
  team,
}: {
  installId: string;
  address: string;
  config: BillingConfig;
  me: Me;
  initial: BillingSummary;
  team: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const { stripe, status: stripeStatus } = useStripe(config);
  const [summary, setSummary] = useState(initial);
  const summaryRef = useRef(summary);
  summaryRef.current = summary;
  const [interval, setInterval_] = useState<Interval>(params.get("interval") === "year" ? "year" : "month");
  const [details, setDetails] = useState<BillingDetails>(() => ({
    email: initial.billing_email || me.email || "",
    name: initial.billing_name || team || "",
    address: { country: guessCountry(), ...(initial.address ?? {}) },
    taxOpen: false,
    taxType: "",
    taxValue: "",
  }));
  const [card, setCard] = useState<CardFieldState>({ ready: false, complete: false, empty: true });
  const els = useRef<{ elements: StripeElements | null; element: StripePaymentElement | null }>({ elements: null, element: null });
  const [cardKey, setCardKey] = useState(0);
  const [busy, setBusy] = useState<null | "paying" | "bank" | "confirming">(null);
  const [problem, setProblem] = useState<PaymentProblem | null>(null);
  const [showAllErrors, setShowAllErrors] = useState(false);
  const [unlinked, setUnlinked] = useState(false);
  // The total the gateway said, for this period and these details.
  const [known, setKnown] = useState<{ total: number; for: string } | null>(null);
  // The gateway's preview for these details (tax and total before paying).
  const [preview, setPreview] = useState<{ p: RelayPreview; for: string } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [includedNow, setIncludedNow] = useState(false);
  const [done, setDone] = useState<{ amount: number | null; card: string | null } | null>(null);
  const attempt = useRef<Attempt | null>(null);
  const [announce, setAnnounce] = useState("");

  const base = interval === "year" ? config.prices.relay_year.amount : config.prices.relay_month.amount;
  const shape = JSON.stringify({ interval, a: details.address, t: taxIdOf(details) ?? null });
  const shown = preview && preview.for === shape ? preview.p : null;
  const total = known && known.for === shape ? known.total : null;
  const tax = shown ? shown.tax : total !== null ? total - base : null;
  const errors = detailErrors(details);
  const detailsOk = Object.keys(errors).length === 0;
  const ready = card.complete && detailsOk && !busy && !previewing;
  const missing = !card.complete ? "Enter your card to pay." : !detailsOk ? "Fill in the billing details to pay." : null;
  const payLabel =
    busy === "bank" ? CHECKOUT_COPY.waitingForBank : busy ? "Paying..." : total !== null ? `Pay ${money(total)} and start the relay` : "Start the relay";

  // The preview, 400 ms after the period, address or tax id last changed.
  const previewable = !!details.address.country && !!details.address.postal_code?.trim();
  useEffect(() => {
    if (!previewable || done) return;
    let gone = false;
    const t = taxIdOf(details);
    const asked = shape;
    setPreviewing(true);
    const timer = window.setTimeout(() => {
      relayApi
        .preview({ install_id: installId, interval, address: details.address, ...(t ? { tax_id: t } : {}) })
        .then((p) => {
          if (gone) return;
          if (p.included) return setIncludedNow(true);
          setPreview({ p, for: asked });
          setKnown({ total: p.today, for: asked });
        })
        .catch((e) => {
          if (gone) return;
          const err = billingError(e);
          if (err?.code === "link_first") setUnlinked(true);
          else if (err?.code === "relay_already_paid") window.location.reload();
          // Anything else (an older gateway's 404, the network): the charge's
          // own total check still guards the payment.
        })
        .finally(() => {
          if (!gone) setPreviewing(false);
        });
    }, 400);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      setPreviewing(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape, previewable, installId]);

  const refresh = async () => {
    const s = await billingApi.summary();
    setSummary(s);
    return s;
  };

  const finish = async () => {
    setBusy("confirming");
    let s = summaryRef.current;
    try {
      s = await refresh();
      await relayApi.confirm(installId, attemptKey(), s.version);
      s = await refresh();
    } catch {
      // The payment went through; the webhook settles the install a moment later.
    }
    attempt.current = null;
    setBusy(null);
    setDone({
      amount: total,
      card: s.default_pm ? `${brandName(s.default_pm.brand)} ending ${s.default_pm.last4}` : null,
    });
    setAnnounce(`The relay is on for ${address}.`);
  };

  const refused = async (e: unknown) => {
    const err = billingError(e);
    await refresh().catch(() => {});
    const now = Date.now();
    if (!err || err.status >= 500) {
      if (attempt.current) attempt.current.answered = false;
      setProblem({ key: err?.code === "stripe_unavailable" || err?.status === 503 ? "stripe_unavailable" : "our_error", at: now });
      return;
    }
    if (attempt.current) attempt.current.answered = true;
    const say = (title: string) => setProblem({ title, at: now });
    switch (err.code) {
      case "total_changed": {
        const t = typeof err.body.total === "number" ? err.body.total : null;
        if (t !== null) setKnown({ total: t, for: shape });
        return say(fill(API_ERRORS.total_changed, { total: t !== null ? money(t) : "a new amount" }));
      }
      case "link_first":
        return setUnlinked(true);
      case "relay_already_paid":
        // Paid a moment ago, or by another tab: the page shows it as paid.
        window.location.reload();
        return;
      case "checkout_in_progress":
        return say(fill(API_ERRORS.checkout_in_progress, { name: typeof err.body.by === "string" ? err.body.by : "Someone" }));
      case "too_many_attempts":
      case "rate_limited":
        return setProblem({ key: "rate_limited", at: now });
      case "payment_failed":
        return setProblem({ key: knownKey(err.body.message_key), at: now });
      case "stale":
        return say(API_ERRORS.stale);
      default: {
        const words = API_ERRORS[err.code];
        if (words) return say(fill(words, { country: details.address.country ?? "your country", name: "Someone", total: "" }));
        const msg = typeof err.body.message === "string" ? err.body.message : typeof err.body.error === "string" ? err.body.error : "";
        return say(msg || "That didn't go through. Nothing was charged. Try again.");
      }
    }
  };

  const pay = async () => {
    setShowAllErrors(true);
    if (!ready || !stripe) return;
    const elements = els.current.elements;
    if (!elements) return;
    setProblem(null);
    setBusy("paying");
    try {
      const checked = await elements.submit();
      if (checked.error) return setBusy(null);
      const t = taxIdOf(details);
      const body: RelaySubscribeRequest = {
        install_id: installId,
        interval,
        expected_total: total ?? base,
        billing_name: details.name.trim(),
        billing_email: details.email.trim(),
        address: details.address,
        ...(t ? { tax_id: t } : {}),
      };
      const text = JSON.stringify(body);
      let secret = attempt.current?.body === text ? attempt.current.clientSecret : undefined;
      if (!secret) {
        const reuse = attempt.current && attempt.current.body === text && !attempt.current.answered;
        const key = reuse && attempt.current ? attempt.current.key : attemptKey();
        attempt.current = { key, body: text, answered: false };
        let res;
        try {
          res = await relayApi.subscribe(body, key, summaryRef.current.version);
        } catch (e) {
          setBusy(null);
          await refused(e);
          return;
        }
        attempt.current.answered = true;
        if (res.status === "active") return finish();
        attempt.current.clientSecret = res.client_secret;
        secret = res.client_secret;
      }
      const bank = window.setTimeout(() => {
        setBusy("bank");
        setAnnounce(CHECKOUT_COPY.bankAnnounce);
      }, 1200);
      let result;
      try {
        result = await stripe.confirmPayment({
          elements,
          clientSecret: secret,
          confirmParams: {
            return_url: `${window.location.origin}/relay/billing/?install=${encodeURIComponent(installId)}&confirm=1`,
            payment_method_data: {
              billing_details: {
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
              },
            },
          },
          redirect: "if_required",
        });
      } finally {
        window.clearTimeout(bank);
      }
      if (result.error) {
        setBusy(null);
        const key = keyForStripeError(result.error);
        if (key) setProblem({ key, at: Date.now() });
        return;
      }
      return finish();
    } catch {
      setBusy(null);
      setProblem({ key: "our_error", at: Date.now() });
    }
  };

  const onAction = (a: DeclineAction) => {
    setProblem(null);
    if (a === "different_card") {
      setCard({ ready: false, complete: false, empty: true });
      setCardKey((k) => k + 1);
    } else if (a === "billing_history") router.push("/settings/billing");
    else void pay();
  };

  // Back from a bank's page.
  const returned = useRef(false);
  useEffect(() => {
    if (returned.current || params.get("confirm") !== "1") return;
    returned.current = true;
    void finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  if (unlinked) {
    return (
      <Plain title="Link this install first" testId="relay-link-first">
        {"Start from the install: Settings, System, Hybrid, then Set up billing. It opens a page here with a code."}
      </Plain>
    );
  }
  if (done) return <Success address={address} done={done} email={details.email.trim()} />;
  if (includedNow) {
    return (
      <Plain title="Included with your Team plan" testId="relay-included-plan">
        {`${address}'s relay is included with ${team || "your team"}'s plan. There's nothing to pay.`}
      </Plain>
    );
  }

  const every = interval === "year" ? "year" : "month";
  const terms = siteUrl();
  const payBlock = (where: "summary" | "form") => (
    <div className={`flex-col gap-3 ${where === "summary" ? "hidden lg:flex" : "flex lg:hidden"}`}>
      {problem && <PaymentAlert problem={problem} onAction={onAction} />}
      <button
        type="button"
        data-testid="relay-pay"
        disabled={!!busy}
        aria-disabled={!ready}
        aria-busy={!!busy}
        aria-describedby={missing && !busy ? `relay-pay-hint-${where}` : undefined}
        onClick={() => void pay()}
        className={`${buttonClass("primary", "lg")} gap-2 ${!ready && !busy ? "cursor-not-allowed opacity-50 hover:bg-inverse" : ""}`}
      >
        {busy && <SmallSpinner />}
        {payLabel}
      </button>
      {missing && !busy && (
        <p id={`relay-pay-hint-${where}`} className="text-xs text-fg-muted">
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
      <p className="text-xs text-fg-muted">{CHECKOUT_COPY.security}</p>
    </div>
  );

  return (
    <Page>
      <PageHeader
        title="Pay for the relay"
        lead={`Relay for ${address}: ${price(config.prices.relay_month.amount)} a month, or ${price(config.prices.relay_year.amount)} a year, plus tax where it applies. Billed to ${team || "your team"}.`}
      />
      <p role="status" aria-live="polite" className="sr-only" data-testid="relay-live">
        {announce}
      </p>
      <div className="mt-6 grid max-w-[60rem] gap-8 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start">
        <div className="lg:hidden">
          <RelaySummary address={address} interval={interval} base={base} total={total} tax={tax} recomputing={previewing} config={config} dim={!!busy} testId="relay-summary-phone" />
        </div>
        <div className="min-w-0 space-y-8" inert={!!busy} data-testid="relay-form">
          <section aria-labelledby="relay-period" className="space-y-3">
            <h2 id="relay-period" className="text-section-title text-fg-strong">
              Billing
            </h2>
            <IntervalChoice
              config={config}
              value={interval}
              onChange={setInterval_}
              disabled={!!busy}
              amounts={{ month: config.prices.relay_month.amount, year: config.prices.relay_year.amount }}
            />
          </section>
          <section aria-labelledby="relay-details" className="space-y-3">
            <h2 id="relay-details" className="text-section-title text-fg-strong">
              Billing details
            </h2>
            <BillingDetailsForm value={details} onChange={setDetails} disabled={!!busy} showAllErrors={showAllErrors} />
          </section>
          <section aria-labelledby="relay-pm" className="space-y-3">
            <h2 id="relay-pm" className="text-section-title text-fg-strong">
              Payment method
            </h2>
            <div className="rounded-lg border border-line bg-surface p-4" data-testid="relay-payment-panel">
              {stripeStatus === "failed" ? (
                <Callout variant="error" title="The card form didn't load">
                  <p>Check your connection, or turn off anything that blocks scripts on this page, then reload.</p>
                </Callout>
              ) : stripe ? (
                <CardField
                  key={cardKey}
                  stripe={stripe}
                  kind={{ mode: "subscription", amount: total ?? base }}
                  recurring={{
                    label: `CoderHelm relay (${interval === "year" ? "annual" : "monthly"})`,
                    amount: base,
                    interval,
                    managementURL: `${window.location.origin}/settings/billing/`,
                  }}
                  disabled={!!busy}
                  onState={setCard}
                  onElements={(elements, element) => {
                    els.current = { elements, element };
                  }}
                />
              ) : (
                <CardFieldSkeleton />
              )}
            </div>
            <p className="text-sm text-fg-muted" data-testid="relay-charge-line">
              {total !== null
                ? `You'll be charged ${money(total)} today, then ${money(base)} plus tax every ${every}.`
                : `You'll be charged ${money(base)} plus tax today, then every ${every}. The exact total shows before anything is charged.`}{" "}
              Stop any time; the relay stays until the end of the paid period.
            </p>
          </section>
          {payBlock("form")}
        </div>
        <aside className="hidden lg:sticky lg:top-6 lg:block" aria-label="Order summary">
          <RelaySummary address={address} interval={interval} base={base} total={total} tax={tax} recomputing={previewing} config={config} dim={!!busy} testId="relay-summary">
            {payBlock("summary")}
          </RelaySummary>
        </aside>
      </div>
    </Page>
  );
}

function RelaySummary({
  address,
  interval,
  base,
  total,
  tax,
  recomputing,
  config,
  dim,
  children,
  testId,
}: {
  address: string;
  interval: Interval;
  base: number;
  total: number | null;
  tax: number | null;
  recomputing: boolean;
  config: BillingConfig;
  dim: boolean;
  children?: React.ReactNode;
  testId: string;
}) {
  return (
    <section
      aria-labelledby={`${testId}-heading`}
      data-testid={testId}
      className={`${cardClass} p-5 transition-opacity motion-reduce:transition-none ${dim ? "opacity-60" : ""}`}
    >
      <h2 id={`${testId}-heading`} className="text-section-title text-fg-strong">
        Order summary
      </h2>
      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="min-w-0">
            <span className="font-medium text-fg">Relay</span>
            <span className="block text-xs text-fg-muted [overflow-wrap:anywhere]">
              {address}, {interval === "year" ? "annual" : "monthly"}
            </span>
          </dt>
          <dd className="shrink-0 text-numeric text-fg">{money(base)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4" data-testid="relay-summary-tax">
          <dt className="text-fg-secondary">Tax</dt>
          <dd className="shrink-0 text-right">
            {recomputing && <SmallSpinner />}{" "}
            {tax !== null ? (
              <span className={`text-numeric ${recomputing ? "text-fg-muted" : ""}`}>{money(tax)}</span>
            ) : (
              <span className="text-fg-muted">Enter your address to see tax</span>
            )}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-line pt-3" data-testid="relay-summary-total">
          <dt className="text-lg font-semibold text-fg-strong">Total today</dt>
          <dd className="shrink-0 text-lg font-semibold text-numeric text-fg-strong">
            {total !== null ? (
              <span className={recomputing ? "text-fg-muted" : ""}>{money(total)}</span>
            ) : (
              <span className="text-fg-muted">{money(base)} plus tax</span>
            )}
          </dd>
        </div>
      </dl>
      <p className="mt-1 text-xs text-fg-muted">
        Then {money(base)} plus tax a {interval === "year" ? "year" : "month"}. When this team already pays for something, today&apos;s charge covers the rest of its current period.
      </p>
      {children && <div className="mt-5">{children}</div>}
      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-xs font-medium text-fg-muted">Includes</h3>
        <ul className="mt-2 space-y-1.5 text-sm text-fg-secondary">
          {INCLUDES.map((t) => (
            <li key={t} className="flex items-start gap-2">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-good">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              {t}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-fg-muted">
          On Team ({price(config.prices.team_month.amount)} a month), every linked install&apos;s relay is included.{" "}
          <Link href="/settings/billing/upgrade" className="underline underline-offset-4 hover:text-fg">
            See Team
          </Link>
        </p>
      </div>
    </section>
  );
}

function Success({ address, done, email }: { address: string; done: { amount: number | null; card: string | null }; email: string }) {
  const heading = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <Page>
      <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center" data-testid="relay-success">
        <SuccessCheck />
        <h2 ref={heading} tabIndex={-1} className="mt-5 text-xl font-semibold text-fg-strong outline-none">
          The relay is on
        </h2>
        <p className="mt-2 text-sm text-fg-secondary">
          {done.amount !== null && done.card ? `We charged ${money(done.amount)} to ${done.card}. ` : done.card ? `Charged to ${done.card}. ` : ""}
          {address} keeps using CoderHelm&apos;s relay. The install shows it within a few minutes.
        </p>
        {email && <p className="mt-1 text-sm text-fg-muted">A receipt is on its way to {email}.</p>}
        <div className="mt-6 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <Link href="/settings/billing" className={`${buttonClass("primary", "md")} ${fullWidthOnPhone}`}>
            Go to billing
          </Link>
          <Link href="/" className={`${buttonClass("secondary", "md")} ${fullWidthOnPhone}`}>
            Back to work
          </Link>
        </div>
      </div>
    </Page>
  );
}

// ── Paid: stopping it ───────────────────────────────────────────────────────

function Manage({
  summary,
  installId,
  address,
  state,
  since,
  team,
  config,
  onStopped,
}: {
  summary: BillingSummary;
  installId: string;
  address: string;
  state: string;
  since: string;
  team: string;
  config: BillingConfig;
  onStopped: (r: RelayInstallBilling) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const look = relayLook(state);
  const included = state === "included";
  const stop = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const s = await billingApi.summary();
      onStopped(await relayApi.stop(installId, attemptKey(), s.version));
    } catch (e) {
      const err = billingError(e);
      setProblem(
        err?.code === "schedule_pending"
          ? "This team's plan has a change waiting for the end of its period. Stop the relay after it, or ask support."
          : err?.code === "stale"
            ? API_ERRORS.stale
            : "That didn't go through. Nothing changed. Try again in a moment.",
      );
    } finally {
      setBusy(false);
    }
  };
  const end = summary.current_period_end ? billingDate(summary.current_period_end) : null;
  return (
    <Page>
      <PageHeader title="Relay billing" lead={`The relay for one self-hosted install, billed to ${team}.`} />
      <div className="mt-6 max-w-2xl">
        <section className={`${cardClass} p-5`} data-testid="relay-manage-card" data-state={state}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-fg-muted">The install</p>
              <h2 className="mt-0.5 text-lg font-semibold text-fg-strong [overflow-wrap:anywhere]">{address}</h2>
            </div>
            <Chip tone={look.tone}>{look.label}</Chip>
          </div>
          <p className="mt-3 text-sm text-fg-secondary">
            {included
              ? `Included with ${team}'s Team plan.`
              : `${price(config.prices.relay_month.amount)} a month plus tax, billed to ${team}${end ? `. Renews ${end}` : ""}.`}{" "}
            Linked {billingDate(since)}.
          </p>
          {state === "past_due" && (
            <div className="mt-3">
              <Callout variant="warning" title="The team's payment didn't go through" live={false}>
                <p>{"The relay keeps working while it's sorted out. Update the card on the Billing page."}</p>
              </Callout>
            </div>
          )}
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <Link href="/settings/billing" className={`${buttonClass("secondary", "md")} ${fullWidthOnPhone}`}>
              Go to billing
            </Link>
            <button type="button" className={`${buttonClass("danger", "md")} ${fullWidthOnPhone}`} onClick={() => setOpen(true)} data-testid="relay-stop">
              Stop paying for this install
            </button>
          </div>
        </section>
      </div>
      <Modal
        open={open}
        onOpenChange={(o) => !busy && setOpen(o)}
        title={`Stop paying for ${address}?`}
        role="alertdialog"
        sheet
        testId="relay-stop-dialog"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            <ModalCancel disabled={busy}>Keep paying</ModalCancel>
            <button type="button" className={`${buttonClass("danger", "md")} gap-2`} disabled={busy} onClick={() => void stop()} data-testid="relay-stop-confirm">
              {busy && <SmallSpinner />}
              Stop paying
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-sm text-fg-secondary">
          <p>
            {included
              ? "The relay keeps working for 30 days, then stops for this install."
              : `The relay keeps working until the end of the period already paid${end ? ` (${end})` : ""}, then for 30 more days, then it stops. There's no refund for the rest of the period.`}
          </p>
          <p>Everything else on the install keeps working, and its admins can switch each part to their own.</p>
          {problem && (
            <Callout variant="error">
              <p>{problem}</p>
            </Callout>
          )}
        </div>
      </Modal>
    </Page>
  );
}

function StoppedView({ address, result }: { address: string; result: RelayInstallBilling }) {
  return (
    <Plain title="Stopped" testId="relay-stopped-result">
      {result.paid_until
        ? `${address} keeps the relay until ${billingDate(result.paid_until)}${result.grace_until ? `, then 30 more days until ${billingDate(result.grace_until)}` : ""}. Nothing more is charged for it.`
        : result.grace_until
          ? `${address} keeps the relay until ${billingDate(result.grace_until)}. Nothing is charged for it.`
          : `Nothing more is charged for ${address}.`}
    </Plain>
  );
}
