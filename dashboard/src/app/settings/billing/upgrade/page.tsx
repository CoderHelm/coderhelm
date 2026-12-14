"use client";

/**
 * `/settings/billing/upgrade`: where every Upgrade button leads. It exists
 * only where billing does: on the hosted service, once the gateway has a
 * billing config, and (until billing is live for customers) only for the
 * install's own admins. Anywhere else it is a page that isn't there, and
 * nothing is asked of Stripe.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import NotFound from "@/app/not-found";
import { OwnTitle } from "@/components/page";
import {
  CardField,
  CardFieldSkeleton,
  type CardFieldState,
} from "@/components/billing/card-field";
import {
  PaymentAlert,
  type PaymentProblem,
} from "@/components/billing/payment-alert";
import { SmallSpinner } from "@/components/billing/order-summary";
import { useStripe } from "@/components/billing/use-stripe";
import { Callout } from "@/components/callout";
import { EmptyState } from "@/components/empty-state";
import { Page, PageHeader, cardClass } from "@/components/page";
import { useToast } from "@/components/toast";
import { buttonClass, fullWidthOnPhone } from "@/components/ui";
import { useCan, type Me } from "@/hooks/use-can";
import { api } from "@/lib/api";
import {
  attemptKey,
  billingApi,
  billingError,
  money,
  useBillingAccess,
  type BillingConfig,
  type BillingSummary,
} from "@/lib/billing";
import {
  API_ERRORS,
  CHECKOUT_COPY,
  fill,
  keyForStripeError,
  type DeclineAction,
} from "@/lib/billing-copy";
import { countryName } from "@/lib/billing-regions";
import { Checkout } from "./checkout";

export default function UpgradePage() {
  return (
    <Suspense fallback={<UpgradeSkeleton />}>
      <Upgrade />
    </Suspense>
  );
}

function Upgrade() {
  const { ready, me } = useCan();
  const access = useBillingAccess(me, ready);
  if (access.kind === "loading") return <UpgradeSkeleton />;
  if (access.kind === "hidden" || !me) return <Hidden />;
  return <ForTeam me={me} config={access.config} />;
}

/** The view for this team's billing state: checkout, a payment to finish, or why there's nothing to buy. */
function ForTeam({ me, config }: { me: Me; config: BillingConfig }) {
  const router = useRouter();
  const { toast } = useToast();
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [teamName, setTeamName] = useState("");
  const [failed, setFailed] = useState(false);
  const [resume, setResume] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    setSummary(null);
    Promise.all([
      billingApi.summary(),
      api.listTeams().catch(() => ({ teams: [] })),
    ])
      .then(([s, t]) => {
        setTeamName(t.teams.find((x) => x.current)?.org ?? "");
        setSummary(s);
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const onTeam = !!summary && summary.plan === "team" && !summary.internal;
  useEffect(() => {
    if (!onTeam) return;
    toast(`${teamName || "This team"} is already on Team.`);
    router.replace("/settings/billing");
  }, [onTeam, teamName, toast, router]);

  if (failed) {
    return (
      <Page>
        <PageHeader title="Upgrade to Team" />
        <div className="mt-6 max-w-xl">
          <Callout
            variant="error"
            title="We couldn't load billing."
            actions={
              <button
                type="button"
                className={buttonClass("secondary", "sm")}
                onClick={load}
              >
                Try again
              </button>
            }
          >
            <p>{"Your plan isn't affected."}</p>
          </Callout>
        </div>
      </Page>
    );
  }
  if (!summary || onTeam) return <UpgradeSkeleton />;
  if (summary.internal || summary.state === "internal") {
    return (
      <Plain title="This team is internal" testId="checkout-internal">
        <p>{"It isn't billed and has no limits."}</p>
      </Plain>
    );
  }
  if (!summary.can_manage) return <NoPermission summary={summary} />;
  if (summary.state === "disputed") {
    return (
      <Plain
        title="Billing needs a word with support"
        testId="checkout-disputed"
        action={
          <Link href="/support" className={buttonClass("secondary", "md")}>
            Contact support
          </Link>
        }
      >
        <p>{API_ERRORS.dispute_block}</p>
      </Plain>
    );
  }
  if (summary.state === "checkout_pending" && !resume) {
    return (
      <Pending
        summary={summary}
        config={config}
        onStartAgain={(s) => {
          setSummary(s);
          setResume(true);
        }}
      />
    );
  }
  if (
    summary.checkout_lock_by &&
    summary.state === "free" &&
    summary.checkout_lock_by !== me.name &&
    summary.checkout_lock_by !== me.email
  ) {
    return (
      <Plain
        title={fill(API_ERRORS.checkout_in_progress, {
          name: summary.checkout_lock_by,
        })}
        testId="checkout-locked"
        action={
          <button
            type="button"
            className={buttonClass("secondary", "md")}
            onClick={load}
          >
            Refresh
          </button>
        }
      >
        <p>One upgrade at a time. Refresh in a minute to see where it is.</p>
      </Plain>
    );
  }
  return (
    <Checkout me={me} config={config} initial={summary} teamName={teamName} />
  );
}

function Plain({
  title,
  children,
  action,
  testId,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  testId: string;
}) {
  return (
    <Page>
      <PageHeader title="Upgrade to Team" />
      <div className="mt-6 max-w-xl" data-testid={testId}>
        <EmptyState
          title={title}
          action={
            action ?? (
              <Link href="/" className={buttonClass("secondary", "md")}>
                Back
              </Link>
            )
          }
        >
          {children}
        </EmptyState>
      </div>
    </Page>
  );
}

/** Someone without billing.manage: who can, by name (spec 16.10). */
function NoPermission({ summary }: { summary: BillingSummary }) {
  const names = summary.managers.map((m) => m.name).filter(Boolean);
  const list =
    names.length <= 1
      ? names.join("")
      : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return (
    <Page>
      <PageHeader title="Upgrade to Team" />
      <div
        className="mt-6 max-w-xl"
        data-testid="checkout-no-permission"
      >
        <div className={`${cardClass} p-5`}>
          <div className="flex items-center gap-3">
            <div className="flex -space-x-2" aria-hidden="true">
              {names.slice(0, 3).map((n) => (
                <span
                  key={n}
                  className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-canvas bg-control text-xs font-medium text-fg-secondary"
                >
                  {n
                    .split(/\s+/)
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase()}
                </span>
              ))}
            </div>
            <p className="text-sm font-medium text-fg">
              {list
                ? fill(CHECKOUT_COPY.noPermission, { names: list })
                : "Billing is managed by your team's owners and admins."}
            </p>
          </div>
          <p className="mt-3 text-sm text-fg-muted">
            {CHECKOUT_COPY.noPermissionHint}
          </p>
          <p className="mt-1 text-sm text-fg-muted">
            Your team is on the {summary.plan === "team" ? "Team" : "Free"}{" "}
            plan.
          </p>
        </div>
      </div>
    </Page>
  );
}

/**
 * An upgrade left waiting for the bank's check (the tab closed mid-check,
 * spec 12.1 c): finish it with the same invoice, or start again.
 */
function Pending({
  summary,
  config,
  onStartAgain,
}: {
  summary: BillingSummary;
  config: BillingConfig;
  onStartAgain: (s: BillingSummary) => void;
}) {
  const { stripe, status } = useStripe(config);
  const [finishing, setFinishing] = useState<{
    clientSecret: string;
    amount: number;
  } | null>(null);
  const [busy, setBusy] = useState<"finish" | "again" | null>(null);
  const [problem, setProblem] = useState<PaymentProblem | null>(null);
  const [done, setDone] = useState(false);

  const confirmAndShow = async () => {
    let s = await billingApi.summary();
    try {
      s = await billingApi.confirm(attemptKey(), s.version);
    } catch {
      s = await billingApi.summary();
    }
    if (s.plan === "team") setDone(true);
    else
      setProblem({
        title: "Your payment is going through.",
        body: "This page updates by itself.",
        at: Date.now(),
      });
  };

  const finish = async () => {
    if (!stripe || !summary.checkout_pending) return;
    setBusy("finish");
    setProblem(null);
    try {
      const s = await billingApi.summary();
      const pi = await billingApi.payIntent(
        summary.checkout_pending.invoice_id,
        attemptKey(),
        s.version,
      );
      const got = await stripe.retrievePaymentIntent(pi.client_secret);
      const st = got.paymentIntent?.status;
      if (st === "succeeded" || st === "processing")
        return await confirmAndShow();
      if (st === "requires_action") {
        const next = await stripe.handleNextAction({
          clientSecret: pi.client_secret,
        });
        if (next.error)
          return setProblem({
            key: keyForStripeError(next.error) ?? "authentication_failed",
            at: Date.now(),
          });
        return await confirmAndShow();
      }
      // The bank refused the card it was checking: a card is needed again.
      setFinishing({ clientSecret: pi.client_secret, amount: pi.amount_due });
    } catch (e) {
      const err = billingError(e);
      setProblem(
        err?.code === "stripe_unavailable"
          ? { key: "stripe_unavailable", at: Date.now() }
          : { key: "our_error", at: Date.now() },
      );
    } finally {
      setBusy(null);
    }
  };

  const again = async () => {
    setBusy("again");
    setProblem(null);
    try {
      const s = await billingApi.summary();
      onStartAgain(await billingApi.abandon(attemptKey(), s.version));
    } catch (e) {
      const err = billingError(e);
      setProblem({
        title:
          err?.code === "payment_in_progress"
            ? API_ERRORS.payment_in_progress
            : "We couldn't start again. Try in a minute.",
        at: Date.now(),
      });
    } finally {
      setBusy(null);
    }
  };

  if (done) {
    return (
      <Plain
        title="You're on Team."
        testId="checkout-success"
        action={
          <Link
            href="/settings/billing"
            className={buttonClass("primary", "md")}
          >
            Go to billing
          </Link>
        }
      >
        <p>Thanks. A receipt is on its way.</p>
      </Plain>
    );
  }
  if (finishing && stripe) {
    return (
      <FinishWithCard
        stripe={stripe}
        summary={summary}
        intent={finishing}
        onPaid={confirmAndShow}
      />
    );
  }
  return (
    <Page>
      <PageHeader title="Upgrade to Team" />
      <div
        className="mt-6 max-w-xl space-y-4"
        data-testid="checkout-pending"
      >
        <Callout variant="info" title={CHECKOUT_COPY.pendingTitle}>
          <p>
            {CHECKOUT_COPY.pendingBody} Nothing more is charged by starting
            again.
          </p>
        </Callout>
        {problem && <PaymentAlert problem={problem} />}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            className={`${buttonClass("primary", "md")} ${fullWidthOnPhone} gap-2`}
            disabled={!!busy || status !== "ready"}
            onClick={() => void finish()}
          >
            {busy === "finish" && <SmallSpinner />}
            Finish payment
          </button>
          <button
            type="button"
            className={`${buttonClass("secondary", "md")} ${fullWidthOnPhone} gap-2`}
            disabled={!!busy}
            onClick={() => void again()}
          >
            {busy === "again" && <SmallSpinner />}
            Start again
          </button>
        </div>
      </div>
    </Page>
  );
}

/** Finish payment when the bank turned the first card down: the same invoice, a card typed again. */
function FinishWithCard({
  stripe,
  summary,
  intent,
  onPaid,
}: {
  stripe: NonNullable<ReturnType<typeof useStripe>["stripe"]>;
  summary: BillingSummary;
  intent: { clientSecret: string; amount: number };
  onPaid: () => Promise<void>;
}) {
  const [card, setCard] = useState<CardFieldState>({
    ready: false,
    complete: false,
    empty: true,
  });
  const els = useRef<{
    elements: import("@stripe/stripe-js").StripeElements | null;
  }>({ elements: null });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<PaymentProblem | null>(null);
  const [cardKey, setCardKey] = useState(0);
  const a = summary.address ?? {};
  const pay = async () => {
    const elements = els.current.elements;
    if (!elements || !card.complete) return;
    setBusy(true);
    setProblem(null);
    try {
      const checked = await elements.submit();
      if (checked.error) return;
      const r = await stripe.confirmPayment({
        elements,
        clientSecret: intent.clientSecret,
        confirmParams: {
          return_url: `${window.location.origin}/settings/billing/upgrade/?confirm=1`,
          payment_method_data: {
            billing_details: {
              name: summary.billing_name ?? "",
              email: summary.billing_email ?? "",
              address: {
                line1: a.line1 ?? "",
                line2: a.line2 ?? "",
                city: a.city ?? "",
                state: a.state ?? "",
                postal_code: a.postal_code ?? "",
                country: a.country ?? "",
              },
            },
          },
        },
        redirect: "if_required",
      });
      if (r.error) {
        const key = keyForStripeError(r.error);
        if (key) setProblem({ key, at: Date.now() });
        return;
      }
      await onPaid();
    } finally {
      setBusy(false);
    }
  };
  const onAction = (x: DeclineAction) => {
    setProblem(null);
    if (x === "different_card") setCardKey((k) => k + 1);
    else void pay();
  };
  return (
    <Page>
      <PageHeader
        title="Finish your upgrade"
        lead={`Billed to ${summary.billing_name ?? "your team"}${a.country ? `, ${countryName(a.country)}` : ""}. To change these details, start again.`}
      />
      <div
        className="mt-6 max-w-xl space-y-4"
        data-testid="checkout-finish"
      >
        <section aria-labelledby="pm-heading" className="space-y-3">
          <h2 id="pm-heading" className="text-section-title text-fg-strong">
            Payment method
          </h2>
          <div className="rounded-lg border border-line bg-surface p-4">
            <CardField
              key={cardKey}
              stripe={stripe}
              kind={{ mode: "payment", amount: intent.amount }}
              disabled={busy}
              onState={setCard}
              onElements={(elements) => (els.current.elements = elements)}
            />
          </div>
        </section>
        {problem && (
          <PaymentAlert
            problem={problem}
            onAction={onAction}
            without={["billing_history"]}
          />
        )}
        <div className="flex flex-col">
          <button
            type="button"
            data-testid="pay"
            disabled={busy}
            aria-disabled={!card.complete}
            onClick={() => void pay()}
            className={`${buttonClass("primary", "lg")} gap-2 ${!card.complete && !busy ? "cursor-not-allowed opacity-50" : ""}`}
          >
            {busy && <SmallSpinner />}
            {busy ? "Paying..." : `Pay ${money(intent.amount)} and upgrade`}
          </button>
        </div>
      </div>
    </Page>
  );
}

/** The page's outline while billing loads: both columns at their final size. */
function UpgradeSkeleton() {
  const bar = (w: string, h = "h-4") => (
    <div
      className={`animate-pulse rounded-sm bg-control motion-reduce:animate-none ${w} ${h}`}
    />
  );
  return (
    <Page>
      <div
        aria-busy="true"
        aria-label="Loading billing"
        data-testid="checkout-loading"
      >
        {bar("w-48", "h-8")}
        <div className="mt-2">{bar("w-96 max-w-full")}</div>
        <div className="mt-6 grid max-w-[60rem] gap-8 lg:grid-cols-[minmax(0,1fr)_23rem]">
          <div className="space-y-8">
            <div className="space-y-3">
              {bar("w-20")}
              {bar("w-64", "h-9")}
            </div>
            <div className="space-y-4">
              {bar("w-32")}
              <div className="grid gap-4 sm:grid-cols-2">
                {bar("w-full", "h-16")}
                {bar("w-full", "h-16")}
              </div>
              {bar("w-full", "h-16")}
              {bar("w-full", "h-16")}
            </div>
            <div className="rounded-lg border border-line bg-surface p-4">
              <CardFieldSkeleton />
            </div>
          </div>
          <div className={`${cardClass} hidden h-96 p-5 lg:block`}>
            {bar("w-32")}
            <div className="mt-6 space-y-3">
              {bar("w-full")}
              {bar("w-full")}
              {bar("w-2/3", "h-6")}
            </div>
          </div>
        </div>
      </div>
    </Page>
  );
}

/** Where billing doesn't exist: the app's own "Page not found", which carries its own heading. */
function Hidden() {
  return (
    <>
      <OwnTitle />
      <NotFound />
    </>
  );
}
