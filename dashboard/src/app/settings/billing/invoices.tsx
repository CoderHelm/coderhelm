"use client";

/**
 * Invoices (spec 16.6): a plain table (a list on a phone), ten at a time,
 * each row opening the invoice's drawer: what it billed, in words, the tax,
 * how it was paid, any refund, and for an open invoice Pay now. The PDF is
 * Stripe's file; everything else is ours.
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/popover";
import { SidePanel, Modal, ModalCancel, modalActions } from "@/components/modal";
import { SmallSpinner } from "@/components/billing/order-summary";
import { useToast } from "@/components/toast";
import { Callout } from "@/components/callout";
import { buttonClass, focusRing, inputClass, linkButton } from "@/components/ui";
import { attemptKey, billingDate, money, type BillingSummary } from "@/lib/billing";
import { DECLINES, knownKey } from "@/lib/billing-copy";
import { countryName } from "@/lib/billing-regions";
import {
  cardName,
  invoiceChip,
  invoiceDescription,
  lineWords,
  shortDate,
  taxIdName,
  teamBillingApi,
  type InvoiceDetail,
  type InvoiceRow,
} from "@/lib/billing-team";
import { DownloadIcon } from "@/components/billing/card-icon";
import { Block, Chip } from "./parts";
import { refusal } from "./dialogs";

const PAGE = 10;

export function Invoices({
  summary,
  onPay,
  onStale,
  testIdPrefix = "invoices",
}: {
  summary: BillingSummary;
  /** Pay this open invoice (the page's pay dialog). */
  onPay: (invoiceId: string, anotherCard?: boolean) => void;
  onStale: () => void;
  testIdPrefix?: string;
}) {
  const [rows, setRows] = useState<InvoiceRow[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    teamBillingApi
      .invoices()
      .then((r) => {
        setRows(r.invoices);
        setCursor(r.next_cursor ?? null);
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load, summary.version]);

  const loadMore = async () => {
    if (!rows) return;
    if (shown < rows.length) return setShown((n) => n + PAGE);
    if (!cursor) return;
    setMore(true);
    try {
      const r = await teamBillingApi.invoices(cursor);
      setRows((x) => [...(x ?? []), ...r.invoices]);
      setCursor(r.next_cursor ?? null);
      setShown((n) => n + PAGE);
    } catch {
      setFailed(true);
    } finally {
      setMore(false);
    }
  };

  const open = (id: string, el: HTMLElement) => {
    opener.current = el;
    setOpenId(id);
  };

  if (failed && !rows) {
    return (
      <Callout
        variant="error"
        title="We couldn't load the invoices"
        actions={
          <button type="button" className={buttonClass("secondary", "sm")} onClick={load}>
            Try again
          </button>
        }
      >
        <p>Your plan isn&apos;t affected.</p>
      </Callout>
    );
  }
  if (!rows) {
    return (
      <div className="overflow-hidden rounded-lg border border-line bg-surface" aria-busy="true" aria-label="Loading invoices">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex h-12 items-center gap-4 border-b border-line px-4 last:border-b-0">
            <Block className="h-4 w-24" />
            <Block className="h-4 w-28" />
            <Block className="h-4 flex-1" />
            <Block className="h-4 w-16" />
          </div>
        ))}
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-line bg-surface px-4 py-6 text-center" data-testid={`${testIdPrefix}-empty`}>
        <p className="text-sm text-fg-secondary">No invoices yet. They&apos;ll appear here after your first payment.</p>
      </div>
    );
  }
  const visible = rows.slice(0, shown);
  const hasMore = shown < rows.length || !!cursor;
  return (
    <div data-testid={testIdPrefix}>
      {/* Desktop and tablet: a table. */}
      <div className="hidden overflow-hidden rounded-lg border border-line bg-surface sm:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Invoices, newest first</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs text-fg-muted">
              <th scope="col" className="px-4 py-2.5 font-medium">
                Date
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Number
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Description
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Status
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">
                Amount
              </th>
              <th scope="col" className="w-12 px-2 py-2.5">
                <span className="sr-only">PDF</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {visible.map((r) => {
              const chip = invoiceChip(r, summary);
              return (
                <tr key={r.id} className="group cursor-pointer hover:bg-hover" data-testid="invoice-row" onClick={(e) => open(r.id, e.currentTarget)}>
                  <td className="whitespace-nowrap px-4 py-3 text-fg">{billingDate(r.created)}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <button
                      type="button"
                      className={`text-data text-fg-secondary underline-offset-4 hover:text-fg hover:underline ${focusRing} rounded-sm`}
                      onClick={(e) => {
                        e.stopPropagation();
                        open(r.id, e.currentTarget);
                      }}
                      aria-label={`Open invoice ${r.number ?? r.id}`}
                    >
                      {r.number ?? "Draft"}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-fg-secondary">{invoiceDescription(r)}</td>
                  <td className="px-4 py-3">
                    <Chip tone={chip.tone} testId="invoice-chip">
                      {chip.label}
                    </Chip>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-numeric text-fg">{money(r.total)}</td>
                  <td className="px-2 py-3 text-right">
                    {r.pdf_url ? (
                      <a
                        href={r.pdf_url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Download invoice ${r.number ?? ""} as PDF`.replace("  ", " ")}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-fg-muted hover:bg-control hover:text-fg ${focusRing}`}
                      >
                        <DownloadIcon />
                      </a>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {/* A phone: a list. */}
      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface sm:hidden">
        {visible.map((r) => {
          const chip = invoiceChip(r, summary);
          return (
            <li key={r.id}>
              <button type="button" className={`block min-h-11 w-full px-4 py-3 text-left hover:bg-hover ${focusRing}`} onClick={(e) => open(r.id, e.currentTarget)} data-testid="invoice-item">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium text-fg">{billingDate(r.created)}</span>
                  <span className="text-sm text-numeric text-fg">{money(r.total)}</span>
                </span>
                <span className="mt-1 flex items-center justify-between gap-3">
                  <span className="text-data text-fg-muted">{r.number ?? "Draft"}</span>
                  <Chip tone={chip.tone}>{chip.label}</Chip>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        {summary.next_charge && summary.state !== "canceling" ? (
          <p className="text-sm text-fg-muted" data-testid="next-invoice">
            Next invoice: {billingDate(summary.next_charge.at)}, {money(summary.next_charge.amount)} including tax
          </p>
        ) : (
          <span />
        )}
        {hasMore && (
          <button type="button" className={`${buttonClass("secondary", "sm")} gap-2`} onClick={() => void loadMore()} disabled={more} data-testid="invoices-more">
            {more && <SmallSpinner />}
            Load more
          </button>
        )}
      </div>
      <InvoiceDrawer
        invoiceId={openId}
        row={rows.find((r) => r.id === openId) ?? null}
        summary={summary}
        onClose={() => {
          setOpenId(null);
          window.setTimeout(() => opener.current?.focus(), 0);
        }}
        onPay={(id, another) => {
          setOpenId(null);
          onPay(id, another);
        }}
        onStale={onStale}
      />
    </div>
  );
}

function InvoiceDrawer({
  invoiceId,
  row,
  summary,
  onClose,
  onPay,
  onStale,
}: {
  invoiceId: string | null;
  row: InvoiceRow | null;
  summary: BillingSummary;
  onClose: () => void;
  onPay: (invoiceId: string, anotherCard?: boolean) => void;
  onStale: () => void;
}) {
  const [inv, setInv] = useState<InvoiceDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [refund, setRefund] = useState(false);
  useEffect(() => {
    setInv(null);
    setFailed(false);
    if (!invoiceId) return;
    teamBillingApi.invoice(invoiceId).then(setInv, () => setFailed(true));
  }, [invoiceId]);
  const base = inv ?? row;
  const chip = base ? invoiceChip(base, summary) : null;
  const isOpen = base?.status_chip === "open";
  const paid = base?.status_chip === "paid" || base?.status_chip === "partly_refunded";
  return (
    <>
      <SidePanel
        open={!!invoiceId}
        onOpenChange={(v) => !v && onClose()}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span>{base?.number ? `Invoice ${base.number}` : "Invoice"}</span>
            {chip && <Chip tone={chip.tone}>{chip.label}</Chip>}
          </span>
        }
        description={base ? `${billingDate(base.created)} · ${money(base.total)}` : undefined}
        testId="invoice-drawer"
        focusBody={false}
        footer={
          isOpen && invoiceId ? (
            <div className={modalActions}>
              <button type="button" className={buttonClass("secondary", "md")} onClick={() => onPay(invoiceId, true)} data-testid="drawer-pay-other">
                Pay with another card
              </button>
              <button type="button" className={buttonClass("primary", "md")} onClick={() => onPay(invoiceId)} data-testid="drawer-pay">
                Pay now
              </button>
            </div>
          ) : undefined
        }
      >
        {failed ? (
          <Callout variant="error" title="We couldn't load this invoice">
            <p>Try again in a moment. The PDF is still in the list.</p>
          </Callout>
        ) : !inv ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading the invoice">
            <Block className="h-9 w-64" />
            <Block className="h-24 w-full" />
            <Block className="h-40 w-full" />
          </div>
        ) : (
          <InvoiceBody inv={inv} summary={summary} onStale={onStale} onRefund={paid ? () => setRefund(true) : undefined} />
        )}
      </SidePanel>
      {inv && <RefundDialog open={refund} onOpenChange={setRefund} invoice={inv} summary={summary} onStale={onStale} />}
    </>
  );
}

function InvoiceBody({ inv, summary, onStale, onRefund }: { inv: InvoiceDetail; summary: BillingSummary; onStale: () => void; onRefund?: () => void }) {
  const a = summary.address;
  const tax = summary.tax_ids?.[0];
  const subtotal = inv.total - inv.tax;
  const reverse = inv.tax_lines.some((t) => t.reason === "reverse_charge");
  return (
    <div className="space-y-6 text-sm" data-testid="invoice-body">
      <div className="flex flex-wrap gap-2">
        {inv.pdf_url && (
          <a href={inv.pdf_url} target="_blank" rel="noreferrer" className={`${buttonClass("secondary", "sm")} gap-1.5`} data-testid="drawer-pdf">
            <DownloadIcon />
            Download PDF
          </a>
        )}
        <SendCopy invoice={inv} summary={summary} onStale={onStale} />
      </div>

      <section aria-labelledby="inv-billed">
        <h3 id="inv-billed" className="text-section-title text-fg">
          Billed to
        </h3>
        <div className="mt-2 space-y-0.5 text-fg-secondary">
          {summary.billing_name && <p className="text-fg">{summary.billing_name}</p>}
          {summary.billing_email && <p>{summary.billing_email}</p>}
          {a && (a.line1 || a.city) && (
            <p>
              {[a.line1, a.line2, a.city, [a.state, a.postal_code].filter(Boolean).join(" "), a.country ? countryName(a.country) : ""].filter(Boolean).join(", ")}
            </p>
          )}
          {tax && (
            <p>
              {taxIdName(tax.type)} {tax.value_masked}
            </p>
          )}
        </div>
        {inv.period_start && inv.period_end && (
          <p className="mt-3 text-fg-secondary">
            Period {billingDate(inv.period_start)} to {billingDate(inv.period_end)}
          </p>
        )}
      </section>

      <section aria-labelledby="inv-lines">
        <h3 id="inv-lines" className="text-section-title text-fg">
          What it covers
        </h3>
        <dl className="mt-2 divide-y divide-line rounded-lg border border-line" data-testid="invoice-lines">
          {inv.lines.map((l, i) => (
            <div key={i} className="flex justify-between gap-4 px-3 py-2.5">
              <dt className="min-w-0">
                <span className="block text-fg">{lineWords(l)}</span>
                {l.proration && <span className="block text-xs text-fg-muted">{l.amount < 0 ? "Credit for time already paid" : "Charged for the rest of the period"}</span>}
              </dt>
              <dd className="shrink-0 text-numeric text-fg">{money(l.amount)}</dd>
            </div>
          ))}
          {inv.discount?.label && (
            <div className="flex justify-between gap-4 px-3 py-2.5">
              <dt className="text-fg-secondary">{inv.discount.label}</dt>
              <dd className="text-numeric text-fg" />
            </div>
          )}
          <div className="flex justify-between gap-4 px-3 py-2.5">
            <dt className="text-fg-secondary">Subtotal</dt>
            <dd className="text-numeric text-fg">{money(subtotal)}</dd>
          </div>
          {reverse ? (
            <div className="flex justify-between gap-4 px-3 py-2.5">
              <dt className="text-fg-secondary">Reverse charge: the buyer accounts for VAT</dt>
              <dd className="text-numeric text-fg">{money(0)}</dd>
            </div>
          ) : inv.tax_lines.length > 0 ? (
            inv.tax_lines.map((t, i) => (
              <div key={i} className="flex justify-between gap-4 px-3 py-2.5">
                <dt className="text-fg-secondary">{t.label || "Sales tax"}</dt>
                <dd className="text-numeric text-fg">{money(t.amount)}</dd>
              </div>
            ))
          ) : (
            <div className="flex justify-between gap-4 px-3 py-2.5">
              <dt className="text-fg-secondary">Tax</dt>
              <dd className="text-numeric text-fg">{money(inv.tax)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-4 px-3 py-2.5">
            <dt className="font-semibold text-fg-strong">Total</dt>
            <dd className="text-numeric font-semibold text-fg-strong">{money(inv.total)}</dd>
          </div>
          <div className="flex justify-between gap-4 px-3 py-2.5">
            <dt className="text-fg-secondary">Amount paid</dt>
            <dd className="text-numeric text-fg">{money(inv.amount_paid)}</dd>
          </div>
        </dl>
      </section>

      {(inv.payment?.paid_at || inv.attempts.length > 0 || inv.credit_notes.length > 0) && (
        <section aria-labelledby="inv-paid" className="space-y-2 text-fg-secondary">
          <h3 id="inv-paid" className="text-section-title text-fg">
            Payment
          </h3>
          {inv.payment?.paid_at && (
            <p data-testid="invoice-paid">
              Paid {billingDate(inv.payment.paid_at)}
              {inv.payment.brand && inv.payment.last4 ? ` with ${cardName({ brand: inv.payment.brand, last4: inv.payment.last4 })}` : ""}.
            </p>
          )}
          {inv.attempts.length > 0 && (
            <p data-testid="invoice-attempts">
              {inv.attempts
                .map((t, i) => `${t.at ? `${shortDate(t.at)}: ` : ""}${i === 0 ? "" : "tried again, "}${DECLINES[knownKey(t.message_key)].title.replace(/\.$/, "").replace(/^./, (c) => (i === 0 ? c : c.toLowerCase()))}.`)
                .join(" ")}
            </p>
          )}
          {inv.credit_notes.map((c, i) => (
            <p key={i} data-testid="invoice-credit-note">
              Credit note {c.number ?? ""}, {money(c.refund_amount || c.amount)} refunded
              {inv.payment?.brand && inv.payment.last4 ? ` to ${cardName({ brand: inv.payment.brand, last4: inv.payment.last4 })}` : ""}
              {c.created ? ` on ${billingDate(c.created)}` : ""}. It can take 5 to 10 days to show on your statement.{" "}
              {c.pdf_url && (
                <a href={c.pdf_url} target="_blank" rel="noreferrer" className={linkButton}>
                  Credit note PDF
                </a>
              )}
            </p>
          ))}
        </section>
      )}

      {onRefund && (
        <p className="text-xs text-fg-muted">
          Annual plans can be refunded within 14 days of a charge.{" "}
          <button type="button" className={linkButton} onClick={onRefund} data-testid="invoice-refund">
            Request a refund
          </button>
        </p>
      )}
    </div>
  );
}

/** Send a copy: the billing email prefilled, editable (spec 16.6). */
function SendCopy({ invoice, summary, onStale }: { invoice: InvoiceDetail; summary: BillingSummary; onStale: () => void }) {
  const { toast } = useToast();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(summary.billing_email ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async () => {
    const addr = to.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) return setError("Enter an email like name@company.com");
    setBusy(true);
    setError("");
    try {
      await teamBillingApi.send(invoice.id, addr, attemptKey(), summary.version);
      toast(`Sent to ${addr}.`);
      setOpen(false);
    } catch (e) {
      const why = refusal(e);
      if (why.code === "stale") {
        onStale();
        return;
      }
      setError(why.text);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={buttonClass("secondary", "sm")} data-testid="drawer-send">
          Send to billing email
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-3" data-testid="send-popover">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="space-y-2"
        >
          <label htmlFor={`${id}-to`} className="block text-sm font-medium text-fg">
            Send a copy to
          </label>
          <input id={`${id}-to`} type="email" value={to} onChange={(e) => setTo(e.target.value)} className={inputClass} autoComplete="email" aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} />
          {error && (
            <p id={`${id}-err`} className="text-xs text-bad">
              {error}
            </p>
          )}
          <p className="text-xs text-fg-muted">The billing email or someone on the team.</p>
          <div className="flex justify-end">
            <button type="submit" className={`${buttonClass("primary", "sm")} gap-2`} disabled={busy} data-testid="send-submit">
              {busy && <SmallSpinner />}
              Send
            </button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function RefundDialog({ open, onOpenChange, invoice, summary, onStale }: { open: boolean; onOpenChange: (v: boolean) => void; invoice: InvoiceDetail; summary: BillingSummary; onStale: () => void }) {
  const { toast } = useToast();
  const id = useId();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await teamBillingApi.refundRequest(invoice.id, message.trim(), attemptKey(), summary.version);
      toast("Support has your request. They reply by email.");
      onOpenChange(false);
    } catch (e) {
      const why = refusal(e);
      if (why.code === "stale") {
        onStale();
        onOpenChange(false);
        return;
      }
      setError(why.text);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={(v) => !busy && onOpenChange(v)}
      title="Request a refund"
      description={`For invoice ${invoice.number ?? ""}, ${money(invoice.total)}. Support reads every request and replies by email.`}
      sheet
      testId="refund-dialog"
      footer={
        <div className={modalActions}>
          <ModalCancel disabled={busy} />
          <button type="button" className={`${buttonClass("primary", "md")} gap-2`} disabled={busy} onClick={() => void submit()} data-testid="refund-submit">
            {busy && <SmallSpinner />}
            Send to support
          </button>
        </div>
      }
    >
      <label htmlFor={`${id}-msg`} className="text-sm font-medium text-fg">
        What happened? <span className="font-normal text-fg-muted">Optional</span>
      </label>
      <textarea id={`${id}-msg`} rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} className={`${inputClass} mt-1.5 resize-y`} />
      {error && <p className="mt-2 text-sm text-bad">{error}</p>}
    </Modal>
  );
}
