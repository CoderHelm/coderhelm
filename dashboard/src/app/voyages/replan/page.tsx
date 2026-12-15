"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Page, PageHeader, Section, cardClass } from "@/components/page";
import { Callout } from "@/components/callout";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { runHref } from "@/lib/links";
import { voyagesApi, type ReplanView, type Voyage } from "@/lib/voyages";
import { Chip, ItemStatePill } from "../parts";
import { WithCode } from "../detail/overview";

// A stuck item's replan (screen 16): what it holds up first (who waits, the
// forecast if it's fixed today, what each day costs), then what failed, then
// five ways on, the suggested one first. Nothing changes until "Do it".

export default function ReplanPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Replan />
    </Suspense>
  );
}

function Loading() {
  return (
    <Page className="[overflow-wrap:anywhere]" narrow>
      <div className="space-y-3" aria-busy="true" aria-label="Loading the replan">
        <Skeleton className="h-4 w-56" />
        <Skeleton className="h-7 w-72" />
        <Skeleton className="mt-6 h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    </Page>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-md border border-line bg-inset p-3">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold text-fg-strong text-numeric">{value}</p>
      <p className="text-xs text-fg-muted">{sub}</p>
    </div>
  );
}

function Replan() {
  const params = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const id = params.get("id") ?? "";
  const itemId = params.get("item") ?? "";
  const [view, setView] = useState<ReplanView | null>(null);
  const [voyage, setVoyage] = useState<Voyage | null>(null);
  const [error, setError] = useState("");
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");

  useEffect(() => {
    if (!id || !itemId) {
      setError("This link is missing the voyage or the item.");
      return;
    }
    voyagesApi.getVoyage(id).then(setVoyage).catch(() => {});
    voyagesApi
      .getVoyageReplan(id, itemId)
      .then((r) => {
        setView(r);
        setChoice((r.choices.find((c) => c.suggested) ?? r.choices[0])?.id ?? "");
      })
      .catch((e: Error) => setError(e.message || "The replan didn’t load."));
  }, [id, itemId]);

  const back = `/voyages/detail?id=${encodeURIComponent(id)}`;
  if (error) {
    return (
      <Page className="[overflow-wrap:anywhere]" narrow>
        <PageHeader title="Replan" crumb={false} />
        <div className="mt-6">
          <Callout variant="error" title="The replan didn’t load" actions={id ? <Link href={back} className={buttonClass("secondary", "sm")}>Back to the voyage</Link> : undefined}>
            {error}
          </Callout>
        </div>
      </Page>
    );
  }
  if (!view) return <Loading />;

  const item = view.item;
  const failures = Math.max(item.failed_checks ?? 0, item.failed_runs ?? 0);
  const title = failures ? `${item.key} failed ${failures} time${failures === 1 ? "" : "s"}` : `${item.key} is stuck`;
  const picked = view.choices.find((c) => c.id === choice);

  const doIt = async () => {
    if (!picked) return;
    setBusy(true);
    setRefused("");
    try {
      await voyagesApi.replanVoyageItem(id, itemId, { choice: picked.id });
      toast(`${picked.label}: done for ${item.key}.`);
      router.push(back);
    } catch (e) {
      setRefused((e as Error).message || "That didn’t go through. Try again.");
      setBusy(false);
    }
  };

  return (
    <Page className="[overflow-wrap:anywhere]" narrow testId="replan-page">
      <PageHeader
        title={title}
        crumb={false}
        eyebrow={`${voyage?.title ?? "Voyage"} · Replan`}
        status={<ItemStatePill state={item.state ?? "stuck"} />}
        lead={`${item.title}. ${view.why_stopped}`}
      />

      <Section title="What it holds up" id="holds-up">
        <div className="grid gap-3 sm:grid-cols-3" data-testid="impact">
          <Tile label="Waiting on it" value={`${view.waiting.length} item${view.waiting.length === 1 ? "" : "s"}`} sub={view.waiting.join(", ") || "Nothing waits on it"} />
          <Tile label="Forecast if fixed today" value={view.forecast_if_fixed_today} sub={view.forecast_change} />
          <Tile label="Each day it waits" value={view.cost_per_day} sub={view.on_longest_chain ? "It’s on the longest chain" : "Not on the longest chain"} />
        </div>
      </Section>

      <Section title="What failed" id="what-failed">
        <div className={`${cardClass} text-sm text-fg-secondary`}>
          <p>
            <WithCode text={view.failure} />
          </p>
          <p className="mt-2">
            <Link href={runHref(view.run_id)} className={`rounded text-accent underline decoration-accent-line underline-offset-4 hover:text-accent-strong ${focusRing}`}>
              Open the run
            </Link>
          </p>
        </div>
      </Section>

      <Section title="What to do" id="ways-on">
        <div role="radiogroup" aria-label="What to do" className="space-y-2" data-testid="choices">
          {view.choices.map((c) => {
            const on = c.id === choice;
            return (
              <label
                key={c.id}
                data-testid="choice"
                data-choice={c.id}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${on ? "border-accent-line bg-accent-soft" : "border-line hover:border-line-emphasis"}`}
              >
                <input type="radio" name="way" value={c.id} checked={on} onChange={() => setChoice(c.id)} className={`mt-0.5 h-4 w-4 shrink-0 accent-[var(--ch-accent-solid)] ${focusRing}`} />
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg">
                    {c.label}
                    {c.suggested && <Chip tone="accent">Suggested</Chip>}
                  </span>
                  <span className="mt-0.5 block text-xs text-fg-muted">{c.text}</span>
                </span>
              </label>
            );
          })}
        </div>
      </Section>

      {refused && (
        <div className="mt-4">
          <Callout variant="error">{refused}</Callout>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
        <Link href={back} className={buttonClass("ghost")}>
          Not now
        </Link>
        <button type="button" className={buttonClass("primary")} onClick={doIt} disabled={busy || !picked} data-testid="do-it">
          {busy ? "Working…" : "Do it"}
        </button>
      </div>
    </Page>
  );
}
