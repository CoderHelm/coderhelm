/**
 * Every word billing shows about a card or a payment going wrong, in one
 * place. Stripe's own error text is never shown (it is written for another
 * product and sometimes names fraud): a failed payment is turned into one of
 * these keys, here from Stripe.js's `code`/`decline_code`, on the server by
 * `common::billing::decline::message_key`. The two maps must agree; the
 * table is spec 16.12 word for word.
 *
 * Shared by the checkout, the card dialog and the billing page (banners,
 * invoice payments), so a decline reads the same wherever it happens.
 */

/** What a button next to a decline does. */
export type DeclineAction =
  | "different_card" // clear the card field and focus it
  | "try_again" // pay again with the same card
  | "confirm_bank" // run the bank's check again
  | "confirm_payment" // a renewal waiting for the bank's check
  | "billing_history"; // open Billing, where the invoices are

/** The field to put the cursor in, when the decline says which one is wrong. */
export type DeclineFocus = "number" | "cvc" | "expiry" | "address";

export interface DeclineCopy {
  title: string;
  body: string;
  /** Buttons, the main one first. "Use a different card" is always offered where a card can change. */
  actions: DeclineAction[];
  focus?: DeclineFocus;
}

/** "Nothing was charged." is part of each body where it is true. */
export const DECLINES = {
  generic: {
    title: "Your bank declined this card.",
    body: "Nothing was charged. Your bank didn't tell us why. Try a different card, or contact your bank and then try again.",
    actions: ["different_card", "try_again"],
  },
  insufficient_funds: {
    title: "This card doesn't have enough available credit or funds right now.",
    body: "Nothing was charged. Use a different card, or contact your bank to raise the limit.",
    actions: ["different_card"],
  },
  expired_card: {
    title: "This card has expired.",
    body: "Nothing was charged. Add a card with a later expiry date.",
    actions: ["different_card"],
  },
  incorrect_cvc: {
    title: "The security code didn't match.",
    body: "Nothing was charged. Check the 3-digit code on the back of the card (4 digits on the front for Amex) and try again.",
    actions: ["different_card"],
    focus: "cvc",
  },
  incorrect_number: {
    title: "The card number didn't match your bank's records.",
    body: "Nothing was charged. Check the number and try again.",
    actions: ["different_card"],
    focus: "number",
  },
  invalid_expiry: {
    title: "The expiry date doesn't look right.",
    body: "Nothing was charged. Check the month and year on the card.",
    actions: ["different_card"],
    focus: "expiry",
  },
  incorrect_address: {
    title: "Your bank couldn't match the postal code or address.",
    body: "Nothing was charged. Check it matches the address your bank has for this card.",
    actions: ["different_card"],
    focus: "address",
  },
  processing_error: {
    title: "We couldn't reach your bank.",
    body: "Nothing was charged. Wait a moment and try again. If it keeps happening, use a different card.",
    actions: ["try_again", "different_card"],
  },
  authentication_required: {
    title: "Your bank needs you to confirm this payment.",
    body: "Nothing was charged yet.",
    actions: ["confirm_bank", "different_card"],
  },
  authentication_required_renewal: {
    title: "Your bank needs you to confirm the {month} payment of {amount}.",
    body: "",
    actions: ["confirm_payment"],
  },
  authentication_failed: {
    title: "Your bank didn't confirm the payment.",
    body: "Nothing was charged. Try again or use a different card.",
    actions: ["try_again", "different_card"],
  },
  card_not_supported: {
    title: "This card can't be used for this payment.",
    body: "Nothing was charged. Some cards (for example prepaid, or cards limited to one country or currency) aren't accepted. Try a different card.",
    actions: ["different_card"],
  },
  invalid_amount: {
    title: "Your bank didn't allow a charge of this amount.",
    body: "Nothing was charged. Contact your bank, or use a different card.",
    actions: ["different_card"],
  },
  duplicate_transaction: {
    title: "This looks like a repeat of a payment made a moment ago.",
    body: "Check Billing history before trying again.",
    actions: ["billing_history"],
  },
  our_error: {
    title: "Something went wrong on our side.",
    body: "Nothing was charged. Try again in a moment.",
    actions: ["try_again"],
  },
  stripe_unavailable: {
    title: "We couldn't reach our payment provider.",
    body: "Nothing was charged. Try again in a minute.",
    actions: ["try_again"],
  },
  rate_limited: {
    title: "Too many tries.",
    body: "Wait 10 minutes or use a different card.",
    actions: ["different_card"],
  },
} as const satisfies Record<string, DeclineCopy>;

export type DeclineKey = keyof typeof DECLINES;

/** Button labels. */
export const DECLINE_ACTION_LABEL: Record<DeclineAction, string> = {
  different_card: "Use a different card",
  try_again: "Try again",
  confirm_bank: "Confirm with your bank",
  confirm_payment: "Confirm payment",
  billing_history: "View billing history",
};

/** Stripe's codes and decline codes for each key (spec 16.12). Anything unknown is `generic`. */
const CODES: Record<
  Exclude<
    DeclineKey,
    | "generic"
    | "authentication_required_renewal"
    | "stripe_unavailable"
    | "rate_limited"
  >,
  string[]
> = {
  insufficient_funds: [
    "insufficient_funds",
    "card_velocity_exceeded",
    "withdrawal_count_limit_exceeded",
  ],
  expired_card: ["expired_card"],
  incorrect_cvc: ["incorrect_cvc", "invalid_cvc"],
  incorrect_number: ["incorrect_number", "invalid_number"],
  invalid_expiry: ["invalid_expiry_month", "invalid_expiry_year"],
  incorrect_address: ["incorrect_zip", "incorrect_address"],
  processing_error: [
    "processing_error",
    "issuer_not_available",
    "reenter_transaction",
    "try_again_later",
    "approve_with_id",
  ],
  authentication_required: [
    "authentication_required",
    "authentication_not_handled",
  ],
  authentication_failed: [
    "payment_intent_authentication_failure",
    "setup_intent_authentication_failure",
  ],
  card_not_supported: ["card_not_supported", "currency_not_supported"],
  invalid_amount: ["invalid_amount"],
  duplicate_transaction: ["duplicate_transaction"],
  our_error: ["api_error"],
};

/**
 * The codes that read exactly as a plain decline. Fraud, lost and stolen
 * cards are on purpose among them: Stripe asks that the reason is never
 * told to the person paying.
 */
export const GENERIC_CODES = [
  "generic_decline",
  "do_not_honor",
  "call_issuer",
  "no_action_taken",
  "not_permitted",
  "service_not_allowed",
  "transaction_not_allowed",
  "restricted_card",
  "security_violation",
  "stop_payment_order",
  "revocation_of_authorization",
  "revocation_of_all_authorizations",
  "pickup_card",
  "invalid_account",
  "new_account_information_available",
  "do_not_try_again",
  "fraudulent",
  "lost_card",
  "stolen_card",
  "merchant_blacklist",
];

const BY_CODE: Record<string, DeclineKey> = Object.fromEntries([
  ...GENERIC_CODES.map((c) => [c, "generic"]),
  ...Object.entries(CODES).flatMap(([key, codes]) =>
    codes.map((c) => [c, key]),
  ),
]);

/** The key for a Stripe error: its decline code first, then its code; `generic` for anything else. */
export function declineKey(
  code?: string | null,
  declineCode?: string | null,
): DeclineKey {
  return (
    (declineCode && BY_CODE[declineCode]) ||
    (code && BY_CODE[code]) ||
    "generic"
  );
}

/** A key the server sent (`message_key`), or `generic` when it is one this build doesn't know. */
export function knownKey(key: unknown): DeclineKey {
  return typeof key === "string" && key in DECLINES
    ? (key as DeclineKey)
    : "generic";
}

/**
 * What Stripe.js handed back from a confirm, as our key; null when it is a
 * field the person is still filling in (Stripe shows that under the field
 * itself, in its own words, and we add nothing).
 */
export function keyForStripeError(
  error:
    { type?: string; code?: string; decline_code?: string } | undefined | null,
): DeclineKey | null {
  if (!error) return null;
  if (error.type === "validation_error") return null;
  if (
    error.type === "card_error" ||
    error.decline_code ||
    (error.code && BY_CODE[error.code])
  )
    return declineKey(error.code, error.decline_code);
  return "our_error";
}

// ── The API's refusals (spec 13.3), in the words the checkout shows ─────────

/** Messages for the billing API's error codes; `{name}`, `{total}` and `{country}` are filled in. */
export const API_ERRORS: Record<string, string> = {
  checkout_in_progress: "{name} is upgrading right now.",
  total_changed:
    "The total changed to {total} because of your address. Check it and pay again.",
  vat_required:
    "CoderHelm can only sell to VAT-registered businesses in the EU and UK. Add your VAT number.",
  vat_unverified:
    "We couldn't verify this VAT number. Check the number, or contact support.",
  vat_pending:
    "Checking your VAT number with the tax authority. This usually takes a few seconds.",
  country_held:
    "We can't take payments from {country} online yet. Contact support and we'll set it up with you.",
  billing_forbidden:
    "Only people who can manage billing can do this. Ask an owner or admin.",
  internal_team: "This team is internal: it isn't billed.",
  dispute_block:
    "This team's billing needs a word with support before it can change.",
  stale: "Billing changed a moment ago. Here's the latest.",
  stripe_unavailable:
    "We couldn't reach our payment provider. Nothing was charged. Try again in a minute.",
  too_many_attempts: "Too many tries. Wait 10 minutes or use another card.",
  tax_id_invalid:
    "That tax ID doesn't look right for this country. Check it and try again.",
  address_incomplete:
    "Enter the full billing address: street, city, postal code and country.",
  payment_in_progress: "Your payment is going through. Give it a moment.",
};

/** Fills `{name}`-style holes. */
export function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (all, k: string) => values[k] ?? all);
}

// ── The page's own lines ────────────────────────────────────────────────────

export const CHECKOUT_COPY = {
  security:
    "Card details go straight to Stripe over an encrypted connection. CoderHelm never sees or stores your full card number.",
  consent:
    "By saving this card, you allow CoderHelm to charge it for your subscription under our Terms. You can cancel any time in Billing.",
  /** The consent line around its "Terms" link. */
  consentBefore: "By saving this card, you allow CoderHelm to charge it for your subscription under our ",
  consentAfter: ". You can cancel any time in Billing.",
  authHold: "Your bank may show a temporary authorization. It isn't a charge.",
  waitingForBank: "Waiting for your bank",
  bankAnnounce:
    "Your bank may ask you to confirm this payment in a window from your bank.",
  pendingTitle: "Your upgrade is waiting for your bank's check.",
  pendingBody: "Finish it or start again.",
  internal: "This team is internal. It isn't billed.",
  noPermission: "Billing is managed by {names}.",
  noPermissionHint: "Ask one of them to change the plan or card.",
} as const;
