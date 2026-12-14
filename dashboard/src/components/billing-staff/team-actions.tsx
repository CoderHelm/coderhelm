"use client";

/**
 * Every staff action on a team's billing (spec 15.3, 12.7, 12.12, 12.14 to
 * 12.17, 12.22, 10.7), each as the dialog that runs it: what happens in
 * plain words, the fields, the button that names the amount.
 */

import { brandName } from "@/lib/billing";
import { centsOf, dollars, staffApi, type StaffInvoice, type StaffTeamDetail } from "@/lib/billing-staff";
import type { ActionSpec } from "./action-dialog";

const who = (t: StaffTeamDetail) => t.name || t.billing_name || "this team";

const card = (t: StaffTeamDetail) => (t.default_pm ? `${brandName(t.default_pm.brand)} ending ${t.default_pm.last4}` : "the card it was paid with");

/** What is left to refund on an invoice, in cents. */
export const refundable = (i: StaffInvoice) => Math.max(0, i.amount_paid - i.refunded);

export function internalSpec(t: StaffTeamDetail): ActionSpec {
  const on = !t.internal;
  return {
    action: "internal",
    title: on ? `Mark ${who(t)} as internal?` : `Make ${who(t)} a customer team again?`,
    body: () =>
      on ? (
        <p>
          It is never billed again and has no limits.{" "}
          {t.stripe?.subscription_id ? "Its subscription is canceled now with no refund; refund separately if needed." : "It has no subscription to cancel."}
        </p>
      ) : (
        <p>{"The team moves to Free today. If it uses more than Free allows this month, new work waits. Its billing recipients get an email saying CoderHelm staff changed the plan."}</p>
      ),
    confirm: () => (on ? "Mark internal" : "Move to Free"),
    danger: !on,
    run: (_f, reason, key) => staffApi.act(t.team_id, "internal", { internal: on, reason }, key),
    done: () => (on ? `${who(t)} is internal now.` : `${who(t)} is on Free now.`),
  };
}

export function cancelNowSpec(t: StaffTeamDetail): ActionSpec {
  const paid = (t.invoices ?? []).filter((i) => refundable(i) > 0);
  return {
    action: "cancel-now",
    title: `Cancel ${who(t)}'s plan now?`,
    body: (f) => (
      <>
        <p>Team ends now, with no proration. The team moves to the Free plan. Nothing is deleted.</p>
        {f.refund && (
          <p className="mt-2 font-medium text-fg">
            {`Refunds ${dollars(refundable(paid.find((i) => i.id === f.refund) ?? paid[0]))} to ${card(t)} too.`}
          </p>
        )}
      </>
    ),
    fields: paid.length
      ? [
          {
            name: "refund",
            label: "Refund",
            kind: "select",
            options: [{ value: "", label: "No refund" }, ...paid.map((i) => ({ value: i.id, label: `${i.number ?? "Invoice"}: refund ${dollars(refundable(i))}` }))],
          },
        ]
      : [],
    confirm: (f) => {
      const inv = paid.find((i) => i.id === f.refund);
      return inv ? `Cancel now and refund ${dollars(refundable(inv))}` : "Cancel now";
    },
    danger: true,
    run: (f, reason, key) => staffApi.act(t.team_id, "cancel-now", { reason, ...(f.refund ? { refund_invoice_id: f.refund } : {}) }, key),
    done: (f) => (f.refund ? "Canceled and refunded. The customer is emailed." : "Canceled. The team is on Free now."),
  };
}

export function refundSpec(t: StaffTeamDetail, inv: StaffInvoice): ActionSpec {
  const left = refundable(inv);
  const amountOf = (f: Record<string, string>) => (f.amount?.trim() ? centsOf(f.amount) : left);
  return {
    action: "refund",
    title: `Refund invoice ${inv.number ?? ""}`.trim(),
    body: (f) => {
      const a = amountOf(f);
      return (
        <>
          <p>
            {`Paid ${dollars(inv.amount_paid)}${inv.refunded ? `, ${dollars(inv.refunded)} refunded before` : ""}. Up to ${dollars(left)} can be refunded.`}
          </p>
          <p className="mt-2">
            {a !== null && a > 0 && a <= left
              ? `${dollars(a)} goes back to ${card(t)} through a credit note. It can take 5 to 10 days to show on their statement. The customer is emailed.`
              : "Enter an amount up to what is left."}
          </p>
        </>
      );
    },
    fields: [
      { name: "amount", label: "Amount", placeholder: dollars(left).slice(1), help: "Leave empty to refund everything that's left.", initial: "" },
      { name: "cancel", label: "Also cancel the plan now", kind: "check", help: "For an annual refund within 14 days: Team ends today and the team moves to Free." },
    ],
    check: (f) => {
      const a = amountOf(f);
      if (a === null) return "Enter an amount like 40 or 40.50.";
      if (a <= 0) return "Enter an amount above $0.00.";
      if (a > left) return `At most ${dollars(left)} can be refunded on this invoice.`;
      return null;
    },
    confirm: (f) => {
      const a = amountOf(f);
      const sum = a !== null && a > 0 && a <= left ? dollars(a) : "";
      return f.cancel === "1" ? `Refund ${sum} and cancel`.replace("  ", " ") : `Refund ${sum}`.trim();
    },
    danger: true,
    run: (f, reason, key) => {
      const a = amountOf(f);
      return staffApi.act(
        t.team_id,
        "refund",
        { invoice_id: inv.id, ...(f.amount?.trim() && a !== null ? { amount: a } : {}), reason, cancel_now: f.cancel === "1" },
        key,
      );
    },
    done: (f) => `Refunded ${dollars(amountOf(f) ?? left)}. The customer is emailed.`,
  };
}

export function reissueSpec(t: StaffTeamDetail, inv: StaffInvoice): ActionSpec {
  return {
    action: "reissue",
    title: `Re-issue invoice ${inv.number ?? ""}`.trim(),
    body: () => (
      <p>
        {`Issues a credit note for the whole ${dollars(inv.total)}, paid out of band so no money moves, and a new invoice with the same lines and ${who(t)}'s current billing details, marked paid. The old invoice stays in their list.`}
      </p>
    ),
    confirm: () => "Re-issue",
    run: (_f, reason, key) => staffApi.act(t.team_id, "reissue", { invoice_id: inv.id, reason }, key),
    done: () => "Re-issued. The new invoice is in the list.",
  };
}

export function restoreSpec(t: StaffTeamDetail, inv: StaffInvoice): ActionSpec {
  return {
    action: "restore-from-payment",
    title: "Restore Team from this payment?",
    body: () => (
      <p>
        {`${who(t)} paid ${dollars(inv.amount_paid)} after its plan ended. Restoring starts Team today with that payment as credit, and the automatic refund of it is cancelled.`}
      </p>
    ),
    confirm: () => "Restore Team",
    run: (_f, reason, key) => staffApi.act(t.team_id, "restore-from-payment", { invoice_id: inv.id, reason }, key),
    done: () => `${who(t)} is on Team again.`,
  };
}

export function couponSpec(t: StaffTeamDetail): ActionSpec {
  const removing = !!t.discount;
  return {
    action: "coupon",
    title: removing ? "Remove the discount?" : "Apply a coupon",
    body: () =>
      removing ? (
        <p>{`"${t.discount?.label}" stops at the next invoice. Invoices already issued keep it.`}</p>
      ) : (
        <p>The coupon applies to the subscription from its next invoice, and the invoice shows the discount line. Coupons are made in the Stripe Dashboard; paste its id here.</p>
      ),
    fields: removing ? [] : [{ name: "coupon", label: "Coupon id", mono: true, placeholder: "NONPROFIT50" }],
    check: (f) => (!removing && !f.coupon?.trim() ? "Paste the coupon's id." : null),
    confirm: () => (removing ? "Remove discount" : "Apply coupon"),
    danger: removing,
    run: (f, reason, key) => staffApi.act(t.team_id, "coupon", removing ? { remove: true, reason } : { coupon_id: f.coupon.trim(), reason }, key),
    done: () => (removing ? "Discount removed." : "Coupon applied."),
  };
}

export function clearDisputeSpec(t: StaffTeamDetail): ActionSpec {
  return {
    action: "clear-dispute",
    title: "Clear the dispute block?",
    body: () => <p>{`Lifts the block on ${who(t)} and resumes collection. Do this once the dispute is won, or when support has sorted it out with the customer.`}</p>,
    reasonLabel: "Note",
    confirm: () => "Clear block",
    run: (_f, reason, key) => staffApi.act(t.team_id, "clear-dispute", { note: reason }, key),
    done: () => "Dispute block cleared.",
  };
}

export function reconcileSpec(t: StaffTeamDetail): ActionSpec {
  return {
    action: "reconcile",
    title: "Reconcile with Stripe now?",
    body: () => <p>Reads the customer, subscription and invoices from Stripe and corrects the billing row to match. Safe to run any time.</p>,
    confirm: () => "Reconcile",
    run: (_f, reason, key) => staffApi.act(t.team_id, "reconcile", { reason }, key),
    done: () => "Reconciled with Stripe.",
  };
}

export function taxExemptSpec(t: StaffTeamDetail): ActionSpec {
  const removing = (t.tax?.exempt ?? "none") !== "none";
  return {
    action: "tax-exempt",
    title: removing ? "Remove the tax exemption?" : "Record a tax exemption",
    body: () =>
      removing ? (
        <p>Tax is charged again from the next invoice where it applies. The certificate stays on file.</p>
      ) : (
        <p>Upload the certificate the customer sent on their ticket (for example New York ST-119.1, ST-120 or ST-121). It is stored privately and encrypted, and no tax is charged from the next invoice.</p>
      ),
    fields: removing
      ? []
      : [
          {
            name: "kind",
            label: "Kind",
            kind: "select",
            options: [
              { value: "exempt", label: "Exempt (a certificate)" },
              { value: "reverse", label: "Reverse charge (a verified foreign business id)" },
            ],
          },
          { name: "certificate", label: "Certificate", kind: "file", help: "PDF or image, up to 10 MB." },
        ],
    check: (f) => (!removing && !f.certificate ? "Attach the certificate." : null),
    confirm: () => (removing ? "Remove exemption" : "Save exemption"),
    danger: removing,
    run: (f, reason, key) =>
      staffApi.act(
        t.team_id,
        "tax-exempt",
        removing ? { exempt: false, reason } : { exempt: true, kind: f.kind || "exempt", certificate_base64: f.certificate, content_type: f.certificate__type, reason },
        key,
      ),
    done: () => (removing ? "Exemption removed." : "Exemption saved."),
  };
}

export function holdOverrideSpec(t: StaffTeamDetail): ActionSpec {
  const allow = !t.tax?.hold_override;
  return {
    action: "tax-hold-override",
    title: allow ? "Let this team pay from a held country?" : "Hold this team's country again?",
    body: () =>
      allow ? (
        <p>Checkout refuses Mexico, Kenya, the United Arab Emirates and Saudi Arabia until staff confirm the buyer&apos;s tax registration. With this on, this team can pay online.</p>
      ) : (
        <p>Checkout refuses this team&apos;s country again. A plan already running isn&apos;t touched.</p>
      ),
    reasonLabel: "Note",
    reasonHelp: "Required: what was confirmed (for example the buyer's tax registration). Written to both audit logs.",
    confirm: () => (allow ? "Allow checkout" : "Hold again"),
    danger: !allow,
    run: (_f, reason, key) => staffApi.act(t.team_id, "tax-hold-override", { allow, note: reason }, key),
    done: () => (allow ? "This team can pay online now." : "Held again."),
  };
}
