"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type MemoryProposal } from "@/lib/api";
import { runHref } from "@/lib/links";
import { InlineMarkdown } from "@/components/markdown";
import { Chip, List, ListEmpty, ListError, ListRow, ListSection, ListSkeleton, MoreMenu } from "@/components/list";
import { useToast } from "@/components/toast";

function errorText(e: unknown, fallback: string) {
  return e instanceof Error && e.message ? e.message : fallback;
}

function day(value: string): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Who proposed it and from where, in one line. */
function from(p: MemoryProposal): string {
  const who = p.proposed_by || "Someone";
  if (p.via === "session" || !p.run_id) return `${who}, from their own Claude session`;
  return `${who}'s run on ${p.ticket || "a ticket"}`;
}

/**
 * Suggested by local runs: what runs on people's machines proposed for this
 * repository's memory. Nobody recalls a proposal; it becomes a memory once
 * CoderHelm sees the outcome (the pull request merged and stayed, and a
 * second run found the same) or when an admin keeps it.
 */
export function ProposalReview({ repo, canDecide, onKept }: { repo: string; canDecide: boolean; onKept: () => void }) {
  const { toast } = useToast();
  const [items, setItems] = useState<MemoryProposal[] | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const r = await api.listMemoryProposals(repo);
      setItems(r.proposals);
    } catch (e) {
      setItems([]);
      setError(errorText(e, "The request failed."));
    }
  }, [repo]);

  useEffect(() => {
    setItems(null);
    load();
  }, [load, reload]);

  const decide = async (p: MemoryProposal, keep: boolean) => {
    setBusy(p.id);
    try {
      if (keep) {
        await api.keepMemoryProposal(p.id, repo);
        toast("Kept: it is a memory now");
        onKept();
      } else {
        await api.dismissMemoryProposal(p.id, repo);
        toast("Dismissed");
      }
      setReload((n) => n + 1);
    } catch (e) {
      toast(errorText(e, "That didn't save. Try again."));
    } finally {
      setBusy("");
    }
  };

  // Nothing waiting and nothing wrong: the section stays out of the way.
  if (items !== null && items.length === 0 && !error) return null;

  return (
    <div className="mt-6" data-testid="memory-proposals">
      <ListSection
        id="proposals"
        title="Suggested by local runs"
        count={items !== null && !error ? items.length : undefined}
        description="Runs on people's machines can only suggest. A suggestion becomes a memory when CoderHelm sees the outcome, or when an admin keeps it."
      >
        {error ? (
          <ListError title="We couldn't load the suggestions" onRetry={() => setReload((n) => n + 1)}>
            {error}
          </ListError>
        ) : items === null ? (
          <ListSkeleton rows={2} label="Loading suggestions" />
        ) : items.length === 0 ? (
          <ListEmpty title="Nothing suggested" />
        ) : (
          <List label="Suggested memories">
            {items.map((p) => (
              <ListRow
                key={p.id}
                testId="memory-proposal"
                status={{ tone: "waiting" }}
                title={<span className="line-clamp-3 whitespace-normal"><InlineMarkdown>{p.text}</InlineMarkdown></span>}
                titleText={p.text}
                meta={[
                  <span key="from" data-testid="proposal-from">{from(p)}</span>,
                  day(p.created_at),
                  p.files.length > 0 ? p.files.slice(0, 3).join(", ") + (p.files.length > 3 ? ` and ${p.files.length - 3} more` : "") : null,
                ]}
                summary={p.waiting_for}
                chips={<Chip tone="neutral">{p.kind_label}</Chip>}
                actions={
                  canDecide ? (
                    <div className="flex items-center gap-2">
                      {p.run_id && (
                        <a href={runHref(p.run_id)} className="text-sm text-fg-muted underline underline-offset-2 hover:text-fg">
                          Open the run
                        </a>
                      )}
                      <MoreMenu
                        compact
                        label="Suggestion actions"
                        buttonLabel="Keep or dismiss this suggestion"
                        items={[
                          { label: busy === p.id ? "Keeping…" : "Keep as a memory", onSelect: () => decide(p, true) },
                          { label: "Dismiss", danger: true, onSelect: () => decide(p, false) },
                        ]}
                      />
                    </div>
                  ) : p.run_id ? (
                    <a href={runHref(p.run_id)} className="text-sm text-fg-muted underline underline-offset-2 hover:text-fg">
                      Open the run
                    </a>
                  ) : undefined
                }
              />
            ))}
          </List>
        )}
      </ListSection>
    </div>
  );
}
