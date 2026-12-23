import type { RiskLevel, RiskMode, RiskRating } from "@/lib/api";
import type { StatusLook, Tone } from "@/components/list";

export const RISK_LOOK: Record<RiskLevel, StatusLook> = {
  low: { label: "Low risk", tone: "success", shape: "check" },
  medium: { label: "Medium risk", tone: "attention", shape: "triangle" },
  high: { label: "High risk", tone: "danger", shape: "diamond" },
};

export const RISK_TONE: Record<RiskLevel, Tone> = { low: "success", medium: "attention", high: "danger" };

export const MODE_LABEL: Record<RiskMode, string> = { off: "Off", watch: "Watch only", approve: "Approve" };

export const MODE_HELP: Record<RiskMode, string> = {
  off: "Pull requests aren't rated.",
  watch: "Rated and shown here. Nothing is posted on GitHub.",
  approve: "CoderHelm approves the low risk ones the policy allows.",
};

const names = (all: string[]) => (all.length > 2 ? `${all.slice(0, 2).join(", ")} and ${all.length - 2} more` : all.join(" and "));

/** What people did with it, in a few words. */
export function peopleDid({ people: p }: Pick<RiskRating, "people">): string {
  if (p.reverted_by) return `Merged, then reverted by #${p.reverted_by}`;
  const end = p.merged ? "merged" : p.closed ? "closed without merging" : "";
  const said = p.changes_by.length
    ? `${names(p.changes_by)} asked for changes`
    : p.approved_by.length
      ? `${names(p.approved_by)} approved`
      : "";
  if (said) return end ? `${said}, ${end}` : said;
  if (end) return p.merged ? "Merged without a person's approval" : "Closed without merging";
  return "No one has decided yet";
}

/** The policy's side: approved, would approve, or left to a person. */
export function policyDid(r: Pick<RiskRating, "approved_by_coderhelm" | "would_approve">): string {
  if (r.approved_by_coderhelm) return "Approved by CoderHelm";
  return r.would_approve ? "Would approve" : "Left to people";
}

export function RiskReasons({ rating }: { rating: RiskRating }) {
  return (
    <div className="grid gap-4 text-sm sm:grid-cols-2 [overflow-wrap:anywhere]">
      <div className="min-w-0">
        <p className="font-medium text-fg">Why {RISK_LOOK[rating.risk].label.toLowerCase()}</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-fg-secondary" data-testid="risk-reasons">
          {rating.reasons.map((r) => (
            <li key={r.text}>
              {r.text.replace(/`/g, "")}
              {r.level !== "low" && <span className="text-fg-muted"> ({r.level})</span>}
            </li>
          ))}
        </ul>
      </div>
      {rating.blocked_by.length > 0 && (
        <div className="min-w-0">
          <p className="font-medium text-fg">Why a person decides</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-fg-secondary" data-testid="risk-blocked">
            {rating.blocked_by.map((b) => (
              <li key={b}>{b.replace(/`/g, "")}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
