// What the terms and the privacy policy say about paid plans. Applied only
// when pricing is live (../flags.ts); until then both read as they always did.

const UPDATED = "December 13, 2026";

// Replaces section 6 ("Usage & Fair Use": free of charge, future pricing).
const TERMS_SECTION_6 = `## 6. Plans, Billing & Refunds

### 6.1 Plans

The hosted Service has a Free plan and a paid Team plan, each priced per team, not per person. Team is $99 a month, or $948 a year, plus tax where it applies. The current prices and what each plan includes are at coderhelm.com/pricing. The Free plan has monthly limits on active repositories, runs and pull request reviews, counted per calendar month in UTC; work over a limit waits until the next month or until the team upgrades. Running the software yourself under its license is free and is never billed by us. The optional relay for self-hosted installs (CoderHelm's hosted address, GitHub App, Jira app or email used from your install) is $19 a month per install, with the first 30 days free, and is included for teams on Team; if it isn't paid, only the relay stops and the install keeps working.

### 6.2 Model Usage

As section 4 says, you connect your own model provider and it bills you directly for model usage. Our plans never include, charge for or mark up model usage.

### 6.3 Payment

Paid plans are billed in advance, monthly or yearly, in US dollars, to the card on file, through our payment processor, Stripe. Prices are exclusive of taxes: where we have to collect sales tax, VAT or a similar tax, it is added and shown before you pay. A plan renews at the end of each period until it is canceled. We give at least 30 days' notice of a price change before it applies to your next renewal.

### 6.4 Cancellation

You can cancel a paid plan at any time from Billing in the dashboard. It stays active until the end of the period you paid for, then the team moves to the Free plan. You can undo a cancellation at any time before then. Nothing is deleted when a plan ends.

### 6.5 Failed Payments

If a renewal payment fails, we try again and tell your billing contacts. The team keeps full access for 14 days. After that, new work follows the Free plan's limits until the invoice is paid; paying restores the paid plan at once and starts a new billing period that day, so paused days are never billed. If the invoice is still unpaid 30 days after that, the paid plan ends, the invoice is written off and the team stays on the Free plan. We never delete your data for not paying.

### 6.6 Refunds

Monthly charges are not refunded for unused time. You can ask for a full refund of an annual charge, the first or a renewal, within 14 days of that charge; the plan then ends. We always refund in full a charge we made by mistake, such as a double charge or a charge after a confirmed cancellation. Ask through support.

### 6.7 Disputes

If you dispute a charge with your bank, the team follows the Free plan's limits while the dispute is open, and a new paid plan can't be started until it is resolved. Please contact support first; we'll sort it out with you.

### 6.8 Fair Use

Paid plans have no usage limits. If a team's use is far beyond ordinary use, we may contact you about it; we don't stop work for it.
`;

const STRIPE_ROW =
  "| Stripe | Payments, invoices and tax calculation for paid plans | Billing name, email and address, tax ID, and card details (held by Stripe; we keep only the card's brand, last four digits and expiry) | United States |";

function updated(body: string): string {
  return body.replace(/\*\*Last updated:\*\* [^\n]+/, `**Last updated:** ${UPDATED}`);
}

export function termsWithBilling(body: string): string {
  const start = body.indexOf("## 6. ");
  const end = body.indexOf("## 7. ");
  if (start < 0 || end < start) throw new Error("terms: section 6 not found");
  return updated(body.slice(0, start) + TERMS_SECTION_6 + "\n" + body.slice(end));
}

export function privacyWithBilling(body: string): string {
  const anchor = "| Google (Analytics) |";
  const at = body.indexOf(anchor);
  if (at < 0) throw new Error("privacy: sub-processor table not found");
  const lineEnd = body.indexOf("\n", at);
  return updated(body.slice(0, lineEnd + 1) + STRIPE_ROW + "\n" + body.slice(lineEnd + 1));
}
