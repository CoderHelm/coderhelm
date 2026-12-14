"use client";

/**
 * The card dialog (spec 16.5), opened from Billing: "Replace card", or
 * "Update card and pay" when an invoice is waiting (past due, restricted).
 *
 *  - Replace: a SetupIntent (`POST /card/setup`), Stripe's `confirmSetup`
 *    (the bank's check when it asks), then `POST /card/default` makes the
 *    new card the one charged and lets the old one go.
 *  - Update and pay: the open invoice's own payment
 *    (`POST /invoices/{id}/pay-intent`) is confirmed with the new card while
 *    the person is here (so the bank's check can happen), saving the card
 *    for renewals; then `POST /card/default` makes it the default and pays
 *    any other open invoice with it (spec 12.3).
 *
 * The address isn't asked again: the one on file goes to Stripe with the
 * card, with Change to correct it for this card.
 *
 *   <CardDialog open={open} onOpenChange={setOpen} config={config} summary={summary}
 *     pay={summary.open_invoice ? { invoiceId, amount } : undefined} onDone={setSummary} />
 */

import { useRef, useState } from "react";
import type { StripeElements } from "@stripe/stripe-js";
import {
  BillingDetailsForm,
  addressComplete,
  type BillingDetails,
} from "@/components/billing/billing-details";
import {
  CardField,
  CardFieldSkeleton,
  type CardFieldState,
} from "@/components/billing/card-field";
import { SmallSpinner } from "@/components/billing/order-summary";
import {
  PaymentAlert,
  type PaymentProblem,
} from "@/components/billing/payment-alert";
import { useStripe } from "@/components/billing/use-stripe";
import { Callout } from "@/components/callout";
import { Modal, ModalCancel } from "@/components/modal";
import { useToast } from "@/components/toast";
import { buttonClass, linkButton } from "@/components/ui";
import {
  attemptKey,
  billingApi,
  billingError,
  money,
  type Address,
  type BillingConfig,
  type BillingSummary,
} from "@/lib/billing";
import {
  API_ERRORS,
  CHECKOUT_COPY,
  keyForStripeError,
  knownKey,
  type DeclineAction,
} from "@/lib/billing-copy";
import { countryName, guessCountry } from "@/lib/billing-regions";
import { siteUrl } from "@/lib/runtime-config";

export interface CardDialogPay {
  invoiceId: string;
  /** What the invoice asks for now, in cents (the summary's `open_invoice.amount_due`). */
  amount: number;
}

export function CardDialog({
  open,
  onOpenChange,
  config,
  summary,
  pay,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: BillingConfig;
  summary: BillingSummary;
  /** Set to pay this invoice with the new card. */
  pay?: CardDialogPay;
  /** The summary after the change (the new card, the paid invoice). */
  onDone?: (summary: BillingSummary) => void;
}) {
  const title = pay
    ? `Update card and pay ${money(pay.amount)}`
    : "Replace card";
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      wide="md"
      testId="card-dialog"
      focusBody={false}
    >
      {open && (
        <CardForm
          config={config}
          summary={summary}
          pay={pay}
          onDone={onDone}
          onClose={() => onOpenChange(false)}
        />
      )}
    </Modal>
  );
}

/** The card form itself: in the dialog, or as its own page (`/settings/billing/card`, where emails link). */
export function CardForm({
  config,
  summary,
  pay,
  onDone,
  onClose,
  cancel,
  onSaved,
}: {
  config: BillingConfig;
  summary: BillingSummary;
  pay?: CardDialogPay;
  onDone?: (summary: BillingSummary) => void;
  onClose: () => void;
  /** On its own page: the result is shown there instead of a toast and a close. */
  onSaved?: (message: string) => void;
  /** On its own page: a Cancel link instead of the dialog's Cancel. */
  cancel?: React.ReactNode;
}) {
  const { toast } = useToast();
  const { stripe, status } = useStripe(config);
  const terms = siteUrl();
  const [card, setCard] = useState<CardFieldState>({
    ready: false,
    complete: false,
    empty: true,
  });
  const els = useRef<StripeElements | null>(null);
  const [cardKey, setCardKey] = useState(0);
  const [busy, setBusy] = useState<false | "saving" | "bank">(false);
  const [problem, setProblem] = useState<PaymentProblem | null>(null);
  const [editAddress, setEditAddress] = useState(false);
  const [details, setDetails] = useState<BillingDetails>({
    email: summary.billing_email ?? "",
    name: summary.billing_name ?? "",
    address: { country: guessCountry(), ...(summary.address ?? {}) },
    taxOpen: false,
    taxType: "",
    taxValue: "",
  });
  const address: Address = details.address;
  const ready = card.complete && addressComplete(address) && !busy;
  const action = pay ? `Save card and pay ${money(pay.amount)}` : "Save card";

  const billingDetails = () => ({
    name: details.name || summary.billing_name || "",
    email: details.email || summary.billing_email || "",
    address: {
      line1: address.line1 ?? "",
      line2: address.line2 ?? "",
      city: address.city ?? "",
      state: address.state ?? "",
      postal_code: address.postal_code ?? "",
      country: address.country ?? "",
    },
  });

  const fail = (e: unknown) => {
    const err = billingError(e);
    if (err?.code === "stale")
      return setProblem({
        title: "Another admin changed the card a moment ago.",
        body: API_ERRORS.stale,
        at: Date.now(),
      });
    if (err?.code === "payment_failed")
      return setProblem({
        key: knownKey(err.body.message_key),
        at: Date.now(),
      });
    setProblem({
      key:
        err?.code === "stripe_unavailable" || err?.status === 503
          ? "stripe_unavailable"
          : "our_error",
      at: Date.now(),
    });
  };

  const save = async () => {
    if (!ready || !stripe || !els.current) {
      if (!addressComplete(address)) setEditAddress(true);
      return;
    }
    const elements = els.current;
    setProblem(null);
    setBusy("saving");
    const bank = window.setTimeout(() => setBusy("bank"), 1200);
    try {
      const checked = await elements.submit();
      if (checked.error) return;
      let pm: string | null = null;
      let version = (await billingApi.summary()).version;
      if (pay) {
        const intent = await billingApi.payIntent(
          pay.invoiceId,
          attemptKey(),
          version,
        );
        const r = await stripe.confirmPayment({
          elements,
          clientSecret: intent.client_secret,
          confirmParams: {
            return_url: `${window.location.origin}/settings/billing/`,
            payment_method_data: { billing_details: billingDetails() },
          },
          redirect: "if_required",
        });
        if (r.error) {
          const key = keyForStripeError(r.error);
          if (key) setProblem({ key, at: Date.now() });
          return;
        }
        pm =
          typeof r.paymentIntent?.payment_method === "string"
            ? r.paymentIntent.payment_method
            : (r.paymentIntent?.payment_method?.id ?? null);
      } else {
        const setup = await billingApi.cardSetup(attemptKey(), version);
        const r = await stripe.confirmSetup({
          elements,
          clientSecret: setup.client_secret,
          confirmParams: {
            return_url: `${window.location.origin}/settings/billing/`,
            payment_method_data: { billing_details: billingDetails() },
          },
          redirect: "if_required",
        });
        if (r.error) {
          const key = keyForStripeError(r.error);
          if (key) setProblem({ key, at: Date.now() });
          return;
        }
        pm =
          typeof r.setupIntent?.payment_method === "string"
            ? r.setupIntent.payment_method
            : (r.setupIntent?.payment_method?.id ?? null);
      }
      if (!pm) return setProblem({ key: "our_error", at: Date.now() });
      version = (await billingApi.summary()).version;
      const after = await billingApi.cardDefault(pm, attemptKey(), version);
      if (after.payment_error)
        return setProblem({
          key: knownKey(after.payment_error.message_key),
          at: Date.now(),
        });
      onDone?.(after);
      const c = after.default_pm;
      const said = pay
        ? "Paid. Thanks, you're all set."
        : c
          ? `Card ending ${c.last4} saved. We'll charge it from now on.`
          : "Card saved. We'll charge it from now on.";
      if (onSaved) return onSaved(said);
      toast(said);
      onClose();
    } catch (e) {
      fail(e);
    } finally {
      window.clearTimeout(bank);
      setBusy(false);
    }
  };

  const onAction = (a: DeclineAction) => {
    setProblem(null);
    if (a === "different_card") {
      setCard({ ready: false, complete: false, empty: true });
      setCardKey((k) => k + 1);
    } else void save();
  };

  return (
    <div className="space-y-4" inert={!!busy}>
      {status === "failed" ? (
        <Callout variant="error" title="The card form didn't load">
          <p>
            Check your connection, or turn off anything that blocks scripts on
            this page, then try again.
          </p>
        </Callout>
      ) : stripe ? (
        <CardField
          key={cardKey}
          stripe={stripe}
          kind={
            pay ? { mode: "payment", amount: pay.amount } : { mode: "setup" }
          }
          disabled={!!busy}
          onState={setCard}
          onElements={(e) => {
            els.current = e;
          }}
          testId="dialog-card-field"
        />
      ) : (
        <CardFieldSkeleton />
      )}

      {editAddress ? (
        <BillingDetailsForm
          value={details}
          onChange={setDetails}
          disabled={!!busy}
          addressOnly
        />
      ) : (
        <p className="text-sm text-fg-secondary" data-testid="dialog-address">
          Billing address:{" "}
          {address.country ? countryName(address.country) : "not set"}
          {address.postal_code ? `, ${address.postal_code}` : ""}.{" "}
          <button
            type="button"
            className={linkButton}
            onClick={() => setEditAddress(true)}
          >
            Change
          </button>
        </p>
      )}
      {!pay && (
        <p className="text-xs text-fg-muted">{CHECKOUT_COPY.authHold}</p>
      )}

      {problem && (
        <PaymentAlert
          problem={problem}
          onAction={onAction}
          without={["billing_history"]}
        />
      )}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-end">
        {cancel ?? <ModalCancel disabled={!!busy} />}
        <button
          type="button"
          data-testid="card-dialog-save"
          disabled={!!busy}
          aria-disabled={!ready}
          aria-busy={!!busy}
          onClick={() => void save()}
          className={`${buttonClass("primary", "md")} gap-2 ${!ready && !busy ? "cursor-not-allowed opacity-50" : ""}`}
        >
          {busy && <SmallSpinner />}
          {busy === "bank"
            ? CHECKOUT_COPY.waitingForBank
            : busy
              ? pay
                ? "Paying..."
                : "Saving..."
              : action}
        </button>
      </div>
      <p className="text-xs text-fg-muted" data-testid="card-consent">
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
        {CHECKOUT_COPY.security}
      </p>
    </div>
  );
}
