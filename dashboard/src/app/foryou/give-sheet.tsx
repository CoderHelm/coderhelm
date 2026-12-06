"use client";

// Give to CoderHelm: the preview first, then the start. One ticket (with a
// plan preview: what is known, and that the plan comes first) or several at
// once from the summary line (a checked list). Nothing starts until the
// person confirms.

import { useEffect, useState } from "react";
import { Drawer } from "@/components/drawer";
import { CheckIcon, LockIcon } from "@/components/icons";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { buttonClass, focusRing } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { foryouApi, type GivePreview, type Ticket } from "@/lib/foryou";
import { FitBadge, Mark } from "./parts";

export type GiveTarget = { keys: string[]; planFirst: boolean };

export function GiveSheet({
  target,
  tickets,
  onClose,
  onGiven,
}: {
  target: GiveTarget | null;
  tickets: Ticket[];
  onClose: () => void;
  onGiven: (keys: string[], planFirst: boolean, message: string) => void;
}) {
  const one = target && target.keys.length === 1 ? target.keys[0] : null;
  const [preview, setPreview] = useState<GivePreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [planFirst, setPlanFirst] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPreview(null);
    setLoadError(null);
    setError(null);
    setPlanFirst(target?.planFirst ?? false);
    setChecked(new Set(target?.keys ?? []));
    if (!one) return;
    let live = true;
    foryouApi.givePreview(one).then(
      (p) => {
        if (!live) return;
        setPreview(p);
        if (!target?.planFirst) setPlanFirst(p.plan_first_default && p.fit.band !== "good");
      },
      (e) => live && setLoadError(e instanceof ApiError ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [one, target]);

  const start = async () => {
    const keys = one ? [one] : [...checked];
    if (!keys.length) return;
    setBusy(true);
    setError(null);
    try {
      let message = "";
      for (const k of keys) {
        const r = await foryouApi.give(k, planFirst);
        message = keys.length > 1 ? `CoderHelm picked up ${keys.length} tickets. You stay the owner of each.` : r.message;
      }
      onGiven(keys, planFirst, message);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const title = one ? "Give to CoderHelm" : `Give ${target?.keys.length ?? 0} tickets to CoderHelm`;
  const ticket = one ? tickets.find((t) => t.key === one) : null;
  return (
    <Drawer
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      title={
        <span className="flex items-center gap-2">
          <Mark /> {title}
        </span>
      }
      description={one ? `${one} · ${ticket?.title ?? preview?.title ?? ""}` : "Check the list. Nothing starts until you confirm."}
      testId="fy-give-sheet"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <button type="button" onClick={onClose} className={buttonClass("ghost")}>
            Cancel
          </button>
          <button type="button" onClick={() => void start()} disabled={busy || (!one && checked.size === 0)} data-testid="fy-give-confirm" className={`${buttonClass("secondary")} gap-1.5 border-sky-400/40 text-sky-200`}>
            <Mark className="h-4 w-4" />
            {busy ? "Giving…" : one ? (planFirst ? "Draft the plan" : "Give to CoderHelm") : "Give the checked tickets"}
          </button>
        </div>
      }
    >
      <div className="space-y-5 text-sm">
        {one && !preview && !loadError && (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        )}
        {loadError && <Problem title="The preview couldn't be read">{loadError}</Problem>}
        {one && preview && (
          <>
            <p className="flex flex-wrap items-center gap-2">
              <FitBadge ticket={preview.key} fit={preview.fit} />
              {preview.points != null && <span className="rounded border border-zinc-700 px-1.5 text-xs text-zinc-300">{preview.points} pt</span>}
              <span className="text-zinc-400">Nothing starts until you confirm</span>
            </p>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Plan preview</h3>
              <p className="mt-1 text-zinc-300" data-testid="fy-plan-text">
                {preview.plan.text}
              </p>
              {preview.criteria.length > 0 && (
                <>
                  <p className="mt-2 text-zinc-400">What the ticket asks for:</p>
                  <ol className="mt-1 list-decimal space-y-1 pl-5 text-zinc-200">
                    {preview.criteria.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ol>
                </>
              )}
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Repositories it will touch</h3>
              {preview.repos.length ? (
                <p className="mt-1 flex flex-wrap gap-2">
                  {preview.repos.map((r) => (
                    <span key={r} className="rounded-full border border-zinc-700 px-2 py-0.5 text-zinc-200">
                      {r}
                    </span>
                  ))}
                </p>
              ) : (
                <p className="mt-1 text-zinc-300">Not known yet: CoderHelm picks it from the ticket and the code first.</p>
              )}
              {preview.files.length > 0 && <p className="mt-1 text-zinc-400 [overflow-wrap:anywhere]">{preview.files.join(", ")}</p>}
            </div>
            {preview.fit.why.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">What it has</h3>
                <ul className="mt-1 space-y-1">
                  {preview.fit.why.map((w) => (
                    <li key={w} className="flex gap-2 text-zinc-200">
                      <span aria-hidden="true" className="mt-0.5 text-emerald-400">
                        <CheckIcon />
                      </span>
                      <span className="min-w-0 [overflow-wrap:anywhere]">{w}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {!one && target && (
          <fieldset>
            <legend className="sr-only">Tickets to give</legend>
            <div className="divide-y divide-zinc-800 rounded-lg border border-zinc-800">
              {target.keys.map((k) => {
                const t = tickets.find((x) => x.key === k);
                return (
                  <label key={k} className="flex cursor-pointer items-start gap-3 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={checked.has(k)}
                      onChange={(e) => {
                        const next = new Set(checked);
                        if (e.target.checked) next.add(k);
                        else next.delete(k);
                        setChecked(next);
                      }}
                      className={`mt-1 h-4 w-4 ${focusRing}`}
                      data-testid="fy-batch-check"
                    />
                    <span className="min-w-0">
                      <span className="text-zinc-400">{k}</span> <span className="text-zinc-100">{t?.title}</span>
                      <br />
                      <span className="text-xs text-zinc-400">{[t?.points != null ? `${t.points} pt` : "", ...(t?.repos ?? [])].filter(Boolean).join(" · ")}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        {target && (
          <div className="flex gap-3 rounded-lg border border-sky-400/30 bg-sky-400/5 p-3">
            <span aria-hidden="true" className="mt-0.5 text-zinc-300">
              <LockIcon />
            </span>
            <p className="text-zinc-300">
              <b className="text-zinc-100">You stay the owner. CoderHelm is the delegate.</b> The ticket stays assigned to you in Jira. CoderHelm opens one pull request on its own branch, and someone other than you approves it. You can stop it at any time.
            </p>
          </div>
        )}
        {target && (
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={planFirst} onChange={(e) => setPlanFirst(e.target.checked)} className={`mt-0.5 h-4 w-4 ${focusRing}`} data-testid="fy-plan-first-check" />
            <span className="text-zinc-200">Pause after the plan and wait for my OK before coding</span>
          </label>
        )}
        {error && <Problem title="It didn't start">{error}</Problem>}
      </div>
    </Drawer>
  );
}
