/**
 * Billing's entries in the audit log (spec 14.3), in words. The gateway
 * writes `billing.<action>`; transitions are `billing.<from>_to_<to>`.
 */

const WORDS: Record<string, string> = {
  subscribe_started: "Billing: upgrade to Team started",
  free_to_team: "Billing: moved from Free to Team",
  card_added: "Billing: card added",
  card_default_changed: "Billing: card changed",
  card_removed: "Billing: card removed",
  cancel_scheduled: "Billing: Team set to end at the end of the period",
  cancel_undone: "Billing: Team kept",
  team_to_free: "Billing: moved from Team to Free",
  interval_changed: "Billing: billing interval changed",
  interval_change_scheduled: "Billing: move to monthly scheduled",
  interval_change_undone: "Billing: move to monthly undone",
  invoice_paid_manually: "Billing: invoice paid by hand",
  payment_failed: "Billing: payment failed",
  restricted: "Billing: Team paused for an unpaid invoice",
  recovered: "Billing: payment received, Team running again",
  details_changed: "Billing: billing details changed",
  billing_email_changed: "Billing: billing email changed",
  tax_id_added: "Billing: tax ID added",
  tax_id_removed: "Billing: tax ID removed",
  relay_install_linked: "Billing: relay install linked",
  relay_install_removed: "Billing: relay install removed",
  refund: "Billing: refund issued",
  coupon_applied: "Billing: discount applied",
  dispute_opened: "Billing: a charge was disputed",
  dispute_closed: "Billing: dispute closed",
  internal_set: "Billing: CoderHelm staff changed this team's plan",
  internal_unset: "Billing: CoderHelm staff changed this team's plan",
  repos_paused_by_plan: "Billing: repositories over the Free limit switched off",
  repos_resumed: "Billing: repositories switched back on",
};

const STATE: Record<string, string> = {
  free: "Free",
  checkout_pending: "waiting for payment",
  active: "Team",
  canceling: "ending",
  past_due: "past due",
  restricted: "paused",
  disputed: "disputed",
  internal: "internal",
};

/** "Billing: moved from Free to Team" for `billing.free_to_team`; a plain reading for anything new. */
export function billingActionWords(action: string): string {
  const key = action.replace(/^billing\./, "");
  if (WORDS[key]) return WORDS[key];
  const t = key.match(/^([a-z_]+?)_to_([a-z_]+)$/);
  if (t && STATE[t[1]] && STATE[t[2]]) return `Billing: ${STATE[t[1]]} to ${STATE[t[2]]}`;
  const words = key.replace(/[._]/g, " ");
  return `Billing: ${words}`;
}
