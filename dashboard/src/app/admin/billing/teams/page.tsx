"use client";

/**
 * `/admin/billing/teams?id=TEAM#…` (spec 16.15): one team's billing for
 * CoderHelm staff. The billing row read only, its Stripe objects, invoices,
 * the events Stripe sent, its relay installs and tax, and every staff action
 * (15.3) behind a dialog that asks for a reason and, for money and plan
 * changes, a fresh second factor.
 */

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ApiError, api } from "@/lib/api";
import { billingDate, brandName } from "@/lib/billing";
import {
  dollars,
  invoiceChip,
  planLabel,
  stripeRoot,
  relayLook,
  staffApi,
  takePending,
  type PendingAction,
  type StaffInvoice,
  type StaffTeamDetail,
} from "@/lib/billing-staff";
import { ActionDialog, type ActionSpec } from "@/components/billing-staff/action-dialog";
import { PlanChip } from "@/components/billing-staff/plan-chip";
import {
  cancelNowSpec,
  clearDisputeSpec,
  couponSpec,
  holdOverrideSpec,
  internalSpec,
  reconcileSpec,
  refundSpec,
  refundable,
  reissueSpec,
  restoreSpec,
  taxExemptSpec,
} from "@/components/billing-staff/team-actions";
import { Callout } from "@/components/callout";
import { ExternalLinkIcon } from "@/components/icons";
import { Chip, List, ListEmpty, ListError, ListRow, Time, type Tone } from "@/components/list";
import { Page, PageHeader, Section, cardClass } from "@/components/page";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { buttonClass, linkButton } from "@/components/ui";

const INVOICE_TONE: Record<string, Tone> = {
  Paid: "success",
  Open: "info",
  "Past due": "danger",
  Void: "muted",
  Uncollectible: "danger",
  Refunded: "merged",
  "Partly refunded": "merged",
  Draft: "muted",
};

const STATE_WORDS: Record<string, string> = {
  free: "Free",
  checkout_pending: "Checkout waiting for the bank",
  active: "Active",
  canceling: "Ends at period end",
  past_due: "Past due",
  restricted: "Paused (Free limits)",
  disputed: "Disputed",
  internal: "Internal",
};

export default function StaffTeamBillingPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ForId />
    </Suspense>
  );
}

function ForId() {
  const id = useSearchParams().get("id") ?? "";
  if (!id) {
    return (
      <Page>
        <PageHeader title="Team billing" lead="Open a team from the platform admin page to see its billing." />
      </Page>
    );
  }
  return <TeamBilling id={id} />;
}

function Loading() {
  return (
    <Page className="space-y-4" testId="staff-team-loading">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-44" />
      <Skeleton className="h-64" />
    </Page>
  );
}

type Load =
  | { kind: "loading" }
  | { kind: "denied" }
  | { kind: "missing" }
  | { kind: "error"; message: string }
  | { kind: "ready"; team: StaffTeamDetail; partial: boolean };

function TeamBilling({ id }: { id: string }) {
  const { toast } = useToast();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [spec, setSpec] = useState<ActionSpec | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const path = `/admin/billing/teams?id=${encodeURIComponent(id)}`;

  const read = useCallback(async () => {
    try {
      const team = await staffApi.team(id);
      setLoad({ kind: "ready", team, partial: false });
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return setLoad({ kind: "denied" });
      // An older gateway has only the list: show the team's row from it.
      if (e instanceof ApiError && (e.status === 404 || e.status === 405)) {
        try {
          const [list, teams] = await Promise.all([staffApi.teams({ q: id }), api.adminTeams().catch(() => null)]);
          const row = list.teams.find((t) => t.team_id === id);
          if (!row) return setLoad({ kind: "missing" });
          const name = row.name || teams?.teams.find((t) => t.team_id === id)?.name;
          return setLoad({ kind: "ready", team: { ...row, name }, partial: true });
        } catch (e2) {
          if (e2 instanceof ApiError && (e2.status === 401 || e2.status === 403)) return setLoad({ kind: "denied" });
          return setLoad({ kind: e2 instanceof ApiError && e2.status === 404 ? "missing" : "error", message: e2 instanceof Error ? e2.message : "The request failed." });
        }
      }
      setLoad({ kind: "error", message: e instanceof Error ? e.message : "The request failed." });
    }
  }, [id]);
  useEffect(() => {
    void read();
  }, [read]);

  const team = load.kind === "ready" ? load.team : null;

  // Back from signing in again: the action that asked for it opens again, filled in.
  useEffect(() => {
    if (!team) return;
    const p = takePending(path);
    if (!p) return;
    const s = specFor(team, p.action, p.target);
    if (!s) return;
    setPending(p);
    setSpec(s);
    setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.team_id]);

  const start = (s: ActionSpec) => {
    setPending(null);
    setSpec(s);
    setOpen(true);
  };

  if (load.kind === "loading") return <Loading />;
  if (load.kind === "denied") {
    return (
      <Page>
        <PageHeader detail crumb={false} title="Access denied" lead="This page is only for CoderHelm platform administrators." />
      </Page>
    );
  }
  if (load.kind !== "ready" || !team) {
    return (
      <Page>
        <PageHeader title="Team billing" />
        <ListError title={load.kind === "missing" ? "No billing for this team" : "Couldn't load this team's billing"} onRetry={load.kind === "error" ? () => void read() : undefined}>
          {load.kind === "missing" ? "There is no team with this id, or it has no billing row yet." : load.kind === "error" ? load.message : null}
        </ListError>
      </Page>
    );
  }

  const label = planLabel(team);
  const name = team.name || team.billing_name || team.team_id;
  const invoices = team.invoices ?? [];

  return (
    <Page testId="staff-team-billing">
      <PageHeader
        detail
        eyebrow="Team billing"
        title={name}
        status={<PlanChip label={label} />}
        lead={
          <span className="font-mono text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="staff-team-id">
            {team.team_id}
          </span>
        }
        actions={
          <button type="button" className={buttonClass("secondary", "md")} onClick={() => start(reconcileSpec(team))} data-testid="staff-reconcile">
            Reconcile now
          </button>
        }
      />

      {load.partial && (
        <div className="mt-6">
          <Callout variant="info" title="Only the billing row is shown" testId="staff-partial">
            <p>{"This gateway doesn't send a team's invoices, events, relay installs and tax to staff yet. The actions that don't need them still work."}</p>
          </Callout>
        </div>
      )}

      <Section title="Billing row" id="row" description="Read only. It changes through Stripe, the customer's own actions and the actions below.">
        <dl className={`${cardClass} grid gap-x-8 gap-y-3 sm:grid-cols-2`} data-testid="staff-row">
          <Item term="Plan">{label}</Item>
          <Item term="State">{STATE_WORDS[team.state] ?? team.state}</Item>
          <Item term="Billing">{team.interval === "year" ? "Annual" : team.interval === "month" ? "Monthly" : "None"}</Item>
          <Item term="Pays a month">{team.monthly_amount ? dollars(team.monthly_amount) : "$0.00"}</Item>
          {team.current_period_end && <Item term={team.cancel_at_period_end ? "Ends" : "Renews"}>{billingDate(team.current_period_end)}</Item>}
          {team.past_due_since && <Item term="Past due since">{billingDate(team.past_due_since)}</Item>}
          {team.restricted_until && <Item term="Canceled if unpaid on">{billingDate(team.restricted_until)}</Item>}
          <Item term="Dispute block">{team.dispute_block ? "Yes: subscribing is blocked" : "No"}</Item>
          {team.default_pm && (
            <Item term="Card">{`${brandName(team.default_pm.brand)} ending ${team.default_pm.last4}, expires ${String(team.default_pm.exp_month).padStart(2, "0")}/${team.default_pm.exp_year}`}</Item>
          )}
          {team.discount && <Item term="Discount">{team.discount.label}</Item>}
          {team.billing_email && <Item term="Billing email">{team.billing_email}</Item>}
          {team.billing_name && <Item term="Name on invoices">{team.billing_name}</Item>}
          <Item term="This month">{`${team.runs.toLocaleString("en-US")} runs, ${team.build_minutes.toLocaleString("en-US")} build minutes`}</Item>
        </dl>
        {team.stripe && (team.stripe.customer_id || team.stripe.subscription_id) && (
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2" data-testid="staff-stripe-links">
            {team.stripe.customer_id && <StripeLink base={team.stripe.dashboard_url} kind="customers" id={team.stripe.customer_id} label="Customer in Stripe" />}
            {team.stripe.subscription_id && <StripeLink base={team.stripe.dashboard_url} kind="subscriptions" id={team.stripe.subscription_id} label="Subscription in Stripe" />}
          </div>
        )}
      </Section>

      <Section title="Plan" id="plan-actions" description="Every change needs a reason, goes in both audit logs and is emailed to support.">
        <List label="Plan actions">
          <ActionRow
            title={team.internal ? "Internal" : "Mark internal"}
            summary={team.internal ? "Never billed, no limits. Make it a customer team again to bill it." : "Never billed again; any subscription is canceled now."}
            button={team.internal ? "Make a customer team" : "Mark internal"}
            onClick={() => start(internalSpec(team))}
            testId="staff-internal"
          />
          {!team.internal && (
            <ActionRow
              title="Cancel now"
              summary="Ends Team today, with an optional refund. For support cases; customers cancel at period end themselves."
              button="Cancel now"
              danger
              disabled={team.plan !== "team"}
              note={team.plan !== "team" ? "No plan to cancel." : undefined}
              onClick={() => start(cancelNowSpec(team))}
              testId="staff-cancel-now"
            />
          )}
          {!team.internal && (
            <ActionRow
              title={team.discount ? `Discount: ${team.discount.label}` : "Coupon"}
              summary={team.discount ? "Applied by staff from the Stripe Dashboard's coupons." : "For special cases: a non-profit, a make-good."}
              button={team.discount ? "Remove discount" : "Apply coupon"}
              disabled={!team.discount && team.plan !== "team" && team.state !== "canceling"}
              note={!team.discount && team.plan !== "team" ? "Needs a subscription." : undefined}
              onClick={() => start(couponSpec(team))}
              testId="staff-coupon"
            />
          )}
          {team.dispute_block && (
            <ActionRow
              title="Dispute block"
              summary="A charge was disputed: the team is on Free limits and can't subscribe until staff clear it."
              button="Clear block"
              onClick={() => start(clearDisputeSpec(team))}
              testId="staff-clear-dispute"
            />
          )}
        </List>
      </Section>

      {!load.partial && (
        <Section title="Invoices" id="invoices">
          {invoices.length === 0 ? (
            <ListEmpty title="No invoices yet">They appear after the first payment.</ListEmpty>
          ) : (
            <List label="Invoices">
              {invoices.map((inv) => (
                <InvoiceRow key={inv.id} team={team} inv={inv} start={start} />
              ))}
            </List>
          )}
        </Section>
      )}

      {!load.partial && (
        <Section title="Relay installs" id="relay" actions={<Link href="/admin/billing/installs" className={linkButton}>Every relay install</Link>}>
          {(team.relay_installs ?? []).length === 0 ? (
            <ListEmpty title="No relay installs">This team doesn&apos;t pay for or include any self-hosted install.</ListEmpty>
          ) : (
            <List label="Relay installs">
              {(team.relay_installs ?? []).map((r) => {
                const look = relayLook(r.state);
                return (
                  <ListRow
                    key={r.install_id}
                    testId="staff-team-install"
                    status={{ tone: look.tone }}
                    title={r.address}
                    meta={[<span key="id" className="font-mono">{r.install_id}</span>, `Since ${billingDate(r.since)}`]}
                    chips={<Chip tone={look.tone}>{look.label}</Chip>}
                  />
                );
              })}
            </List>
          )}
        </Section>
      )}

      {!load.partial && team.tax && <TaxSection team={team} start={start} />}

      {!load.partial && (
        <Section title="Events received" id="events" description="The last 50 events Stripe sent for this team, newest first.">
          {(team.events ?? []).length === 0 ? (
            <ListEmpty title="No events yet" />
          ) : (
            <ol className="min-w-0 divide-y divide-line rounded-lg border border-line bg-surface" data-testid="staff-events">
              {(team.events ?? []).slice(0, 50).map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2 text-sm">
                  <span className="font-mono text-xs text-fg-secondary [overflow-wrap:anywhere]">{e.type}</span>
                  <span className="text-xs text-fg-muted">
                    <Time iso={e.at} />
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Section>
      )}

      <ActionDialog
        spec={spec}
        open={open}
        onOpenChange={setOpen}
        path={path}
        target={spec ? targetOf(spec) : team.team_id}
        initial={pending}
        onDone={(m) => {
          toast(m, "success");
          void read();
        }}
      />
    </Page>
  );
}

/** Which invoice (or the team) an action is on, so it can open again after signing in. */
function targetOf(spec: ActionSpec & { invoice?: string }): string {
  return spec.invoice ?? "";
}

function withInvoice(s: ActionSpec, inv: StaffInvoice): ActionSpec {
  return Object.assign(s, { invoice: inv.id });
}

function specFor(team: StaffTeamDetail, action: string, target: string): ActionSpec | null {
  const inv = (team.invoices ?? []).find((i) => i.id === target);
  switch (action) {
    case "internal":
      return internalSpec(team);
    case "cancel-now":
      return cancelNowSpec(team);
    case "coupon":
      return couponSpec(team);
    case "clear-dispute":
      return team.dispute_block ? clearDisputeSpec(team) : null;
    case "tax-exempt":
      return taxExemptSpec(team);
    case "tax-hold-override":
      return holdOverrideSpec(team);
    case "refund":
      return inv ? withInvoice(refundSpec(team, inv), inv) : null;
    case "reissue":
      return inv ? withInvoice(reissueSpec(team, inv), inv) : null;
    case "restore-from-payment":
      return inv ? withInvoice(restoreSpec(team, inv), inv) : null;
    default:
      return null;
  }
}

function Item({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-muted">{term}</dt>
      <dd className="mt-0.5 text-sm text-fg [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function StripeLink({ base, kind, id, label }: { base?: string | null; kind: string; id: string; label: string }) {
  const root = stripeRoot(base);
  return (
    <a href={`${root}/${kind}/${encodeURIComponent(id)}`} target="_blank" rel="noopener noreferrer" className={`${linkButton} gap-1.5`}>
      {label}
      <ExternalLinkIcon />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function ActionRow({
  title,
  summary,
  button,
  onClick,
  danger = false,
  disabled = false,
  note,
  testId,
}: {
  title: string;
  summary: string;
  button: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  note?: string;
  testId: string;
}) {
  return (
    <ListRow
      testId={testId}
      title={title}
      summary={note ? `${summary} ${note}` : summary}
      summaryTone="muted"
      summaryClamp={false}
      actions={
        <button type="button" disabled={disabled} onClick={onClick} className={buttonClass(danger ? "danger" : "secondary", "sm")}>
          {button}
        </button>
      }
    />
  );
}

function InvoiceRow({ team, inv, start }: { team: StaffTeamDetail; inv: StaffInvoice; start: (s: ActionSpec) => void }) {
  const chip = invoiceChip(inv.status_chip);
  const tone = INVOICE_TONE[chip] ?? "neutral";
  const left = refundable(inv);
  const paid = inv.amount_paid > 0;
  const ended = team.state === "free" && !team.internal;
  const menu = [
    { label: left > 0 ? `Refund (up to ${dollars(left)})` : "Refund", onSelect: () => start(withInvoice(refundSpec(team, inv), inv)), disabled: left <= 0, note: left <= 0 ? "Nothing left to refund." : undefined },
    { label: "Re-issue with current details", onSelect: () => start(withInvoice(reissueSpec(team, inv), inv)), disabled: chip !== "Paid", note: chip !== "Paid" ? "Only a paid invoice is re-issued." : undefined },
    ...(ended && paid ? [{ label: "Restore Team from this payment", onSelect: () => start(withInvoice(restoreSpec(team, inv), inv)) }] : []),
  ];
  return (
    <ListRow
      testId="staff-invoice"
      data={{ invoice: inv.id }}
      title={<span className="font-mono">{inv.number ?? inv.id}</span>}
      titleText={inv.number ?? inv.id}
      meta={[
        billingDate(inv.created),
        <span key="t" className="text-numeric">{`Total ${dollars(inv.total)}`}</span>,
        inv.refunded ? <span key="r" className="text-numeric">{`Refunded ${dollars(inv.refunded)}`}</span> : null,
      ]}
      chips={
        <>
          <Chip tone={tone}>{chip === "Partly refunded" ? `Partly refunded ${dollars(inv.refunded)}` : chip}</Chip>
          {inv.pdf_url && (
            <a href={inv.pdf_url} target="_blank" rel="noopener noreferrer" className={linkButton} aria-label={`Download invoice ${inv.number ?? inv.id} as PDF`}>
              PDF
            </a>
          )}
        </>
      }
      menu={menu}
      menuLabel={`Actions for invoice ${inv.number ?? inv.id}`}
    />
  );
}

function TaxSection({ team, start }: { team: StaffTeamDetail; start: (s: ActionSpec) => void }) {
  const tax = team.tax!;
  const exempt = tax.exempt !== "none";
  const ids = useMemo(() => tax.tax_ids ?? [], [tax.tax_ids]);
  const verify = (v?: string): { label: string; tone: Tone } =>
    v === "verified" ? { label: "Verified", tone: "success" } : v === "pending" ? { label: "Checking", tone: "waiting" } : { label: "Couldn't verify", tone: "danger" };
  return (
    <Section title="Tax" id="tax">
      <dl className={`${cardClass} grid gap-x-8 gap-y-3 sm:grid-cols-2`} data-testid="staff-tax">
        <Item term="Billing country">{tax.country ?? "Not given yet"}</Item>
        <Item term="Tax ids">
          {ids.length === 0 ? (
            "None"
          ) : (
            <span className="flex flex-col gap-1">
              {ids.map((t) => {
                const v = verify(t.verification);
                return (
                  <span key={`${t.type}:${t.value_masked}`} className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs">{t.value_masked}</span>
                    <Chip tone={v.tone}>{v.label}</Chip>
                  </span>
                );
              })}
            </span>
          )}
        </Item>
        <Item term="Exemption">
          {exempt
            ? `${tax.exempt === "reverse" ? "Reverse charge" : "Exempt"}${tax.certificate ? `, certificate received ${billingDate(tax.certificate.received_at)} by ${tax.certificate.staff}` : ""}`
            : "None"}
        </Item>
        {(tax.held_country || tax.hold_override) && (
          <Item term="Held country">
            {`${typeof tax.held_country === "string" ? `${tax.held_country}: ` : ""}${tax.hold_override ? "allowed by staff" : "checkout refused until staff allow it"}`}
          </Item>
        )}
      </dl>
      <List label="Tax actions" className="mt-3">
        <ActionRow
          title={exempt ? "Tax exemption" : "Exemption certificate"}
          summary={exempt ? "No tax is charged on this team's invoices." : "Upload a certificate the customer sent on a ticket."}
          button={exempt ? "Remove exemption" : "Upload certificate"}
          danger={exempt}
          disabled={!team.stripe?.customer_id}
          note={!team.stripe?.customer_id ? "The team has no Stripe customer yet." : undefined}
          onClick={() => start(taxExemptSpec(team))}
          testId="staff-tax-exempt"
        />
        {(tax.held_country || tax.hold_override) && (
          <ActionRow
            title="Held country"
            summary={tax.hold_override ? "This team may pay online from its country." : "Checkout is refused for this team's country."}
            button={tax.hold_override ? "Hold again" : "Allow checkout"}
            onClick={() => start(holdOverrideSpec(team))}
            testId="staff-hold-override"
          />
        )}
      </List>
    </Section>
  );
}
