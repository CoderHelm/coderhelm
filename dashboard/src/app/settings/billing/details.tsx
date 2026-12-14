"use client";

/**
 * Billing details (spec 16.3 item 5, 12.12): the billing email, the name on
 * invoices, the address and the tax ID, each with Edit. Changes apply to
 * future invoices; finalized ones are never changed.
 */

import { useEffect, useId, useState } from "react";
import { BillingDetailsForm, addressComplete, type BillingDetails } from "@/components/billing/billing-details";
import { SmallSpinner } from "@/components/billing/order-summary";
import { Modal, ModalCancel, modalActions } from "@/components/modal";
import { useConfirm } from "@/components/confirm-dialog";
import { Select } from "@/components/select";
import { useToast } from "@/components/toast";
import { buttonClass, inputClass, linkButton } from "@/components/ui";
import { attemptKey, type Address, type BillingSummary } from "@/lib/billing";
import { countryName, guessCountry, taxIdTypes } from "@/lib/billing-regions";
import { billingChanged, taxChip, taxIdName, teamBillingApi } from "@/lib/billing-team";
import { Chip, DetailRow } from "./parts";
import { refusal } from "./dialogs";

type Field = "email" | "name" | "address" | "tax";

export function addressLine(a?: Address | null): string {
  if (!a) return "";
  return [a.line1, a.line2, a.city, [a.state, a.postal_code].filter(Boolean).join(" "), a.country ? countryName(a.country) : ""].filter((x) => x && x.trim()).join(", ");
}

export function DetailsCard({ summary, onDone, onStale }: { summary: BillingSummary; onDone: (s: BillingSummary) => void; onStale: () => void }) {
  const [editing, setEditing] = useState<Field | null>(null);
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const tax = summary.tax_ids?.[0];
  const chip = taxChip(tax?.verification);
  const edit = (f: Field, label: string) => (
    <button type="button" className={buttonClass("ghost", "sm")} onClick={() => setEditing(f)} aria-label={`Edit ${label.toLowerCase()}`} data-testid={`edit-${f}`}>
      Edit
    </button>
  );
  const removeTax = async () => {
    if (!tax?.id) return;
    const ok = await confirm({ title: "Remove this tax ID?", message: "Future invoices won't show it. Invoices already sent keep it.", confirmLabel: "Remove tax ID", destructive: true });
    if (!ok) return;
    try {
      const s = await teamBillingApi.removeTaxId(tax.id, attemptKey(), summary.version);
      onDone(s);
      billingChanged();
      toast("Tax ID removed.");
    } catch (e) {
      const why = refusal(e);
      if (why.code === "stale") return onStale();
      toast(why.text, "error");
    }
  };
  return (
    <>
      <dl className="divide-y divide-line rounded-lg border border-line bg-surface" data-testid="details-card">
        <DetailRow label="Billing email" action={edit("email", "Billing email")} testId="detail-email">
          {summary.billing_email || <span className="text-fg-muted">Not set</span>}
        </DetailRow>
        <DetailRow label="Name on invoices" action={edit("name", "Name on invoices")} testId="detail-name">
          {summary.billing_name || <span className="text-fg-muted">Not set</span>}
        </DetailRow>
        <DetailRow label="Address" action={edit("address", "Address")} testId="detail-address">
          {addressLine(summary.address) || <span className="text-fg-muted">Not set</span>}
        </DetailRow>
        <DetailRow
          label="Tax ID"
          testId="detail-tax"
          action={
            tax ? (
              tax.id ? (
                <button type="button" className={buttonClass("ghost", "sm")} onClick={() => void removeTax()} data-testid="remove-tax">
                  Remove
                </button>
              ) : null
            ) : (
              <button type="button" className={buttonClass("ghost", "sm")} onClick={() => setEditing("tax")} data-testid="edit-tax">
                Add
              </button>
            )
          }
        >
          {tax ? (
            <span className="flex flex-wrap items-center gap-2">
              <span>
                {taxIdName(tax.type)} <span className="text-data">{tax.value_masked}</span>
              </span>
              {chip && (
                <Chip tone={chip.tone} testId="tax-chip">
                  {chip.label}
                </Chip>
              )}
            </span>
          ) : (
            <span className="text-fg-muted">None. Add one for VAT, GST or another business tax ID.</span>
          )}
        </DetailRow>
      </dl>
      <p className="mt-2 text-xs text-fg-muted">
        Changes apply to future invoices. Need an earlier invoice changed?{" "}
        <a href="/support" className={linkButton}>
          Contact support
        </a>
        .
      </p>
      <EditDialog field={editing} onClose={() => setEditing(null)} summary={summary} onDone={onDone} onStale={onStale} />
    </>
  );
}

const TITLES: Record<Field, string> = { email: "Billing email", name: "Name on invoices", address: "Billing address", tax: "Add a tax ID" };

function EditDialog({ field, onClose, summary, onDone, onStale }: { field: Field | null; onClose: () => void; summary: BillingSummary; onDone: (s: BillingSummary) => void; onStale: () => void }) {
  const { toast } = useToast();
  const id = useId();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [details, setDetails] = useState<BillingDetails>({ email: "", name: "", address: {}, taxOpen: false, taxType: "", taxValue: "" });
  const [taxType, setTaxType] = useState("");
  const [taxValue, setTaxValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const country = summary.address?.country ?? guessCountry();
  const types = taxIdTypes(country);
  useEffect(() => {
    if (!field) return;
    setError("");
    setEmail(summary.billing_email ?? "");
    setName(summary.billing_name ?? "");
    setDetails({ email: summary.billing_email ?? "", name: summary.billing_name ?? "", address: { country, ...(summary.address ?? {}) }, taxOpen: false, taxType: "", taxValue: "" });
    setTaxType(types[0]?.type ?? "");
    setTaxValue("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field]);

  const save = async () => {
    if (!field) return;
    setError("");
    if (field === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter an email like name@company.com");
    if (field === "name" && !name.trim()) return setError("Enter the name to show on invoices");
    if (field === "address" && !addressComplete(details.address)) return setError("Enter the full billing address: street, city, postal code and country.");
    if (field === "tax" && !taxValue.trim()) return setError("Enter the tax ID");
    setBusy(true);
    try {
      const key = attemptKey();
      const s =
        field === "tax"
          ? await teamBillingApi.addTaxId({ type: taxType || types[0]?.type || "eu_vat", value: taxValue.trim().replace(/\s+/g, "") }, key, summary.version)
          : await teamBillingApi.details(field === "email" ? { billing_email: email.trim() } : field === "name" ? { billing_name: name.trim() } : { address: details.address }, key, summary.version);
      onDone(s);
      billingChanged();
      toast(field === "email" ? `Invoices go to ${email.trim()} from now on.` : field === "tax" ? "Tax ID added. Future invoices show it." : "Saved. Future invoices use it.");
      onClose();
    } catch (e) {
      const why = refusal(e);
      if (why.code === "stale") {
        onStale();
        onClose();
        return;
      }
      setError(why.text);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!field}
      onOpenChange={(v) => !v && !busy && onClose()}
      title={field ? TITLES[field] : ""}
      description={field === "email" ? "Receipts and invoices go here. Both the old and the new address get a note." : field === "tax" ? "For VAT, GST or other business tax IDs. Shown on invoices." : "Changes apply to future invoices."}
      sheet={field !== "address"}
      wide={field === "address" ? "md" : undefined}
      testId="details-dialog"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      footer={
        <div className={modalActions}>
          <ModalCancel disabled={busy} />
          <button type="submit" className={`${buttonClass("primary", "md")} gap-2`} disabled={busy} data-testid="details-save">
            {busy && <SmallSpinner />}
            {busy ? "Saving..." : "Save"}
          </button>
        </div>
      }
    >
      <div className="space-y-3" inert={busy}>
        {field === "email" && (
          <div>
            <label htmlFor={`${id}-email`} className="text-sm font-medium text-fg">
              Billing email
            </label>
            <input id={`${id}-email`} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputClass} mt-1.5`} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} />
          </div>
        )}
        {field === "name" && (
          <div>
            <label htmlFor={`${id}-name`} className="text-sm font-medium text-fg">
              Name on invoices
            </label>
            <input id={`${id}-name`} autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} className={`${inputClass} mt-1.5`} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} />
          </div>
        )}
        {field === "address" && <BillingDetailsForm value={details} onChange={setDetails} disabled={busy} addressOnly />}
        {field === "tax" && (
          <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <div>
              <label htmlFor={`${id}-type`} className="text-sm font-medium text-fg">
                Type
              </label>
              <Select
                id={`${id}-type`}
                className="mt-1.5 w-full"
                value={taxType || types[0]?.type || ""}
                onChange={(v) => setTaxType(v)}
                options={(types.length ? types : [{ type: "eu_vat", label: "VAT" }]).map((t) => ({ value: t.type, label: t.label }))}
              />
            </div>
            <div>
              <label htmlFor={`${id}-value`} className="text-sm font-medium text-fg">
                Number
              </label>
              <input id={`${id}-value`} value={taxValue} onChange={(e) => setTaxValue(e.target.value)} className={`${inputClass} mt-1.5`} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} />
            </div>
          </div>
        )}
        {error && (
          <p id={`${id}-err`} role="alert" className="text-sm text-bad" data-testid="details-error">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
