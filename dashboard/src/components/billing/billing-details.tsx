"use client";

/**
 * Who the invoices are for: the billing email, the name on invoices, the
 * full address (country first, so the fields after it fit that country) and
 * a business tax id. Asked once on the page; the card fields never ask for
 * any of it again (they get it at confirm).
 *
 * Errors show after a field is left, not while typing (Baymard), and go as
 * soon as the field is right. Every field has the browser's autofill token.
 */

import { useMemo, useState } from "react";
import { Combobox } from "@/components/combobox";
import { Field } from "@/components/settings/field";
import { linkButton } from "@/components/ui";
import type { Address } from "@/lib/billing";
import {
  countryName,
  countryOptions,
  needsVat,
  regionFor,
  taxIdTypes,
} from "@/lib/billing-regions";

export interface BillingDetails {
  email: string;
  name: string;
  address: Address;
  /** Shown once "Add a tax ID" is open (always, for a country that needs a VAT number). */
  taxOpen: boolean;
  taxType: string;
  taxValue: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The address is complete enough for tax and for Stripe (the gateway's own check). */
export function addressComplete(a: Address): boolean {
  const has = (v?: string) => !!v && v.trim().length > 0;
  const country = (a.country ?? "").toUpperCase();
  if (
    country.length !== 2 ||
    !has(a.line1) ||
    !has(a.city) ||
    !has(a.postal_code)
  )
    return false;
  return !regionFor(country).required || has(a.state);
}

/** The field errors for the details as they are; empty when they can be sent. */
export function detailErrors(
  d: BillingDetails,
): Partial<
  Record<
    "email" | "name" | "line1" | "city" | "state" | "postal_code" | "tax",
    string
  >
> {
  const out: ReturnType<typeof detailErrors> = {};
  const region = regionFor(d.address.country ?? "");
  if (!EMAIL.test(d.email.trim()))
    out.email = d.email.trim()
      ? "Enter an email like name@company.com"
      : "Enter the email for receipts and invoices";
  if (!d.name.trim()) out.name = "Enter the name to show on invoices";
  if (!d.address.line1?.trim()) out.line1 = "Enter the street address";
  if (!d.address.city?.trim()) out.city = "Enter the city";
  if (region.required && !d.address.state?.trim())
    out.state = `Choose the ${region.label.toLowerCase()}`;
  if (!d.address.postal_code?.trim())
    out.postal_code = `Enter your ${region.postal.startsWith("ZIP") ? region.postal : region.postal.toLowerCase()}`;
  if (needsVat(d.address.country) && !d.taxValue.trim())
    out.tax = "Enter your VAT number";
  return out;
}

/** The tax id to send, when one was given. */
export function taxIdOf(
  d: BillingDetails,
): { type: string; value: string } | undefined {
  const value = d.taxValue.trim().replace(/\s+/g, "");
  if (!d.taxOpen || !value) return undefined;
  const type = d.taxType || taxIdTypes(d.address.country ?? "")[0]?.type;
  return type ? { type, value } : undefined;
}

export function BillingDetailsForm({
  value,
  onChange,
  disabled = false,
  showAllErrors = false,
  taxStatus,
  onTaxBlur,
  addressOnly = false,
}: {
  value: BillingDetails;
  onChange: (next: BillingDetails) => void;
  disabled?: boolean;
  /** After a Pay press: every error shows, touched or not. */
  showAllErrors?: boolean;
  /** The line under the tax id: checking, verified, or why it isn't. */
  taxStatus?: { tone: "muted" | "good" | "bad"; text: string } | null;
  onTaxBlur?: () => void;
  /** Only the address (the card dialog's Change): no email, name or tax id. */
  addressOnly?: boolean;
}) {
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const errors = detailErrors(value);
  const shown = (k: keyof typeof errors) =>
    ((showAllErrors || touched[k]) && errors[k]) || undefined;
  const touch = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }));
  const country = value.address.country ?? "US";
  const region = regionFor(country);
  const types = taxIdTypes(country);
  const vat = needsVat(country);
  const set = (patch: Partial<BillingDetails>) =>
    onChange({ ...value, ...patch });
  const setAddr = (patch: Partial<Address>) =>
    set({ address: { ...value.address, ...patch } });
  const countries = useMemo(
    () => [
      {
        options: countryOptions().map((o) => ({
          value: o.value,
          label: o.label,
          keywords: [o.value],
        })),
      },
    ],
    [],
  );
  const taxType =
    value.taxType && types.some((t) => t.type === value.taxType)
      ? value.taxType
      : (types[0]?.type ?? "");
  const example = types.find((t) => t.type === taxType)?.example;

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4">
      <legend className="sr-only">
        {addressOnly ? "Billing address" : "Billing details"}
      </legend>
      {!addressOnly && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Billing email"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            spellCheck={false}
            value={value.email}
            onChange={(e) => set({ email: e.target.value })}
            onBlur={touch("email")}
            error={shown("email")}
            help="Receipts and invoices go here."
          />
          <Field
            label="Name on invoices"
            name="organization"
            autoComplete="organization"
            value={value.name}
            onChange={(e) => set({ name: e.target.value })}
            onBlur={touch("name")}
            error={shown("name")}
            help="Your company, as it should appear on invoices."
          />
        </div>
      )}
      <Field as="custom" label="Country or region">
        {(ids) => (
          <Combobox
            id={ids.id}
            label="Country or region"
            searchPlaceholder="Search countries"
            value={country}
            valueLabel={countryName(country)}
            onChange={(c) => setAddr({ country: c, state: "" })}
            groups={countries}
            disabled={disabled}
            testId="billing-country"
          />
        )}
      </Field>
      <Field
        label="Address"
        name="address-line1"
        autoComplete="address-line1"
        value={value.address.line1 ?? ""}
        onChange={(e) => setAddr({ line1: e.target.value })}
        onBlur={touch("line1")}
        error={shown("line1")}
      />
      <Field
        label="Address line 2 (optional)"
        name="address-line2"
        autoComplete="address-line2"
        value={value.address.line2 ?? ""}
        onChange={(e) => setAddr({ line2: e.target.value })}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          label="City"
          name="address-level2"
          autoComplete="address-level2"
          value={value.address.city ?? ""}
          onChange={(e) => setAddr({ city: e.target.value })}
          onBlur={touch("city")}
          error={shown("city")}
        />
        {region.options ? (
          <Field as="custom" label={region.label} error={shown("state")}>
            {(ids) => (
              <Combobox
                id={ids.id}
                label={region.label}
                placeholder="Choose"
                searchPlaceholder={`Search ${region.label.toLowerCase()}s`}
                value={value.address.state ?? ""}
                onChange={(v) => {
                  setAddr({ state: v });
                  setTouched((t) => ({ ...t, state: true }));
                }}
                groups={[{ options: region.options!.map((o) => ({ value: o.value, label: o.label, keywords: [o.value] })) }]}
                disabled={disabled}
                testId="billing-state"
              />
            )}
          </Field>
        ) : (
          <Field
            label={region.label}
            name="address-level1"
            autoComplete="address-level1"
            value={value.address.state ?? ""}
            onChange={(e) => setAddr({ state: e.target.value })}
          />
        )}
        <Field
          label={region.postal}
          name="postal-code"
          autoComplete="postal-code"
          value={value.address.postal_code ?? ""}
          onChange={(e) => setAddr({ postal_code: e.target.value })}
          onBlur={touch("postal_code")}
          error={shown("postal_code")}
        />
      </div>
      <p className="text-sm text-fg-muted">
        Your address sets the tax on your invoices.
      </p>

      {!addressOnly && types.length > 0 && !(value.taxOpen || vat) && (
        <button
          type="button"
          className={linkButton}
          onClick={() => set({ taxOpen: true, taxType })}
          data-testid="add-tax-id"
        >
          Add a tax ID
        </button>
      )}
      {!addressOnly && types.length > 0 && (value.taxOpen || vat) && (
        <div className={`grid gap-4 ${types.length > 1 ? "sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]" : "sm:max-w-sm"}`}>
          {types.length > 1 ? (
            <Field
              as="select"
              label="Tax ID type"
              value={taxType}
              onChange={(t) => set({ taxType: t })}
              options={types.map((t) => ({ value: t.type, label: t.label }))}
            />
          ) : null}
          <Field
            label={vat ? "VAT number" : types.length === 1 ? types[0].label : "Tax ID"}
            name="tax-id"
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="characters"
            mono
            value={value.taxValue}
            placeholder={example}
            onChange={(e) =>
              set({ taxValue: e.target.value, taxOpen: true, taxType })
            }
            onBlur={() => {
              setTouched((t) => ({ ...t, tax: true }));
              onTaxBlur?.();
            }}
            error={
              shown("tax") ??
              (taxStatus?.tone === "bad" ? taxStatus.text : undefined)
            }
            help={
              taxStatus && taxStatus.tone !== "bad" ? (
                <span
                  className={
                    taxStatus.tone === "good" ? "text-good" : undefined
                  }
                  data-testid="tax-status"
                >
                  {taxStatus.text}
                </span>
              ) : vat ? (
                "CoderHelm sells to VAT-registered businesses in the EU and UK. It's shown on your invoices."
              ) : (
                "For VAT, GST or other business tax IDs. Shown on invoices."
              )
            }
          />
        </div>
      )}
    </fieldset>
  );
}
