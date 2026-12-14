"use client";

/**
 * Settings, System, Hybrid: "Billing for CoderHelm's hosted parts" (spec 8.5,
 * 16.9). What CoderHelm last said about this install's relay: a free month,
 * who pays, grandfathered, a billing problem, or stopped with each part's
 * own alternative; and the link-code flow that ties the install to the
 * hosted team that pays.
 *
 * It shows nothing while CoderHelm keeps no billing record for this install
 * (`billed` false, which is every install while billing isn't live): then
 * there is nothing true to say about paying.
 */

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { billingDate } from "@/lib/billing";
import { OWN_DOMAIN_HREF } from "@/lib/hybrid";
import { groupedCode, installRelayApi, minutesLeft, type InstallRelayBilling, type RelayLinkStart } from "@/lib/relay-billing";
import { Callout } from "./callout";
import { ExternalLinkIcon } from "./icons";
import { Time } from "./list";
import { SmallSpinner } from "./billing/order-summary";
import { buttonClass, linkButton } from "./ui";

const LINK_KEY = "coderhelm:relay-link";

/** What stops on a stopped relay, and the install's own way to do it instead (8.5). */
const PARTS: { part: string; stops: string; instead: string; href: string; action: string }[] = [
  {
    part: "GitHub events and tokens",
    stops: "GitHub events aren't reaching this install, and runs that need GitHub wait.",
    instead: "Use your own GitHub App: one switch, as before.",
    href: "/settings/system#hybrid-github",
    action: "Use my own GitHub App",
  },
  {
    part: "Email through CoderHelm",
    stops: "Email through CoderHelm is paused.",
    instead: "Send through your own Amazon SES instead.",
    href: "/settings/emails",
    action: "Send through my Amazon SES",
  },
  {
    part: "Jira relay",
    stops: "Jira events through CoderHelm stop.",
    instead: "Use your own Jira app, or a plain Jira webhook.",
    href: "/settings/jira",
    action: "Set up my own Jira app",
  },
  {
    part: "Notion, Confluence and Google Drive sign-ins",
    stops: "New sign-ins through CoderHelm are paused; the ones you have keep working until they expire.",
    instead: "Register your own app for each.",
    href: "/settings/integrations",
    action: "Use my own apps",
  },
];

function hostOf(url?: string | null): string | null {
  try {
    return url ? new URL(url).host : null;
  } catch {
    return null;
  }
}

function readLink(): RelayLinkStart | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(LINK_KEY) || "null") as RelayLinkStart | null;
    return v && minutesLeft(v.expires_at) ? v : null;
  } catch {
    return null;
  }
}

export function RelayBillingCard() {
  const [status, setStatus] = useState<InstallRelayBilling | null>(null);
  const [checking, setChecking] = useState(false);
  const [link, setLink] = useState<RelayLinkStart | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [, tick] = useState(0);

  const load = useCallback(async (refresh = false) => {
    setChecking(refresh);
    try {
      setStatus(await installRelayApi.status(refresh));
    } catch {
      // Not on this release, or not an admin: nothing to show.
      setStatus((s) => s);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void load();
    setLink(readLink());
  }, [load]);

  // The code's minutes count down, and the status is asked again while a link is open.
  useEffect(() => {
    if (!link) return;
    const clock = window.setInterval(() => {
      tick((n) => n + 1);
      if (!minutesLeft(link.expires_at)) {
        setLink(null);
        sessionStorage.removeItem(LINK_KEY);
      }
    }, 30_000);
    const poll = window.setInterval(() => void load(true), 60_000);
    return () => {
      window.clearInterval(clock);
      window.clearInterval(poll);
    };
  }, [link, load]);

  // Linked on app.coderhelm.com: the code is done with.
  const state = status?.billing_state;
  const settled = !!status?.billing_team_name && (state === "paid" || state === "included");
  useEffect(() => {
    if (settled && link) {
      setLink(null);
      sessionStorage.removeItem(LINK_KEY);
    }
  }, [settled, link]);

  if (!status || !status.hybrid || !status.billed || !state) return null;

  const who = status.billing_team_name ?? "your hosted team";
  // Where the team pays, as CoderHelm named it (its own hosted address).
  const site = hostOf(status.manage_url) ?? "CoderHelm";

  const setUp = async () => {
    setStarting(true);
    setProblem(null);
    // Opened at once, inside the click, so the browser lets it through.
    const tab = window.open("", "_blank");
    try {
      const l = await installRelayApi.link();
      setLink(l);
      sessionStorage.setItem(LINK_KEY, JSON.stringify(l));
      if (tab) tab.location.href = l.url;
    } catch (e) {
      tab?.close();
      setProblem(
        e instanceof ApiError && e.status === 429
          ? "Too many links for this install. Try again in an hour."
          : e instanceof ApiError && e.code === "not_registered"
            ? "This install isn't registered with CoderHelm yet."
            : "CoderHelm didn't answer. Nothing changed. Try again in a minute.",
      );
    } finally {
      setStarting(false);
    }
  };

  const setUpButton = (primary = true) => (
    <button
      type="button"
      onClick={() => void setUp()}
      disabled={starting}
      className={`${buttonClass(primary ? "primary" : "secondary", "sm")} gap-2`}
      data-testid="relay-set-up"
    >
      {starting && <SmallSpinner />}
      Set up billing
    </button>
  );

  const manage = status.manage_url ? (
    <a href={status.manage_url} target="_blank" rel="noopener noreferrer" className={`${buttonClass("secondary", "sm")} gap-1.5`} data-testid="relay-manage">
      Manage on {site}
      <ExternalLinkIcon />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : null;

  let body: React.ReactNode = null;
  let actions: React.ReactNode = null;
  switch (state) {
    case "free_month":
      body = (
        <p>
          {status.free_until ? `Free until ${billingDate(status.free_until)}.` : "Free for the first 30 days."} After that, $19 a month for this install, or included if your
          hosted team is on Team.
        </p>
      );
      actions = setUpButton();
      break;
    case "paid":
    case "included":
      body = (
        <p>
          Paid by <span className="font-medium text-fg">{who}</span> on {site}. {state === "included" ? "Included with Team." : "$19 a month."}
        </p>
      );
      actions = manage;
      break;
    case "grandfathered":
      body = <p>Free: this install used the relay before billing started. Thank you.</p>;
      break;
    case "past_due":
      body = (
        <Callout variant="warning" title={`${who}'s payment didn't go through`} live={false}>
          <p>{`Everything keeps working while they sort it out. Ask an admin of that team to update its card on ${site}.`}</p>
        </Callout>
      );
      actions = manage;
      break;
    case "grace":
    case "ended":
      body = (
        <Callout variant="warning" title={state === "grace" ? "Billing for this install ended" : "This install left the relay's billing"} live={false}>
          <p>
            {state === "grace"
              ? "CoderHelm's hosted parts keep working for 30 days from when it ended. Set up billing to keep them, or switch each part to your own."
              : "The hosted parts work until the end of the period already paid. Turning a part on again needs billing set up."}
          </p>
        </Callout>
      );
      actions = setUpButton();
      break;
    case "stopped":
      body = (
        <div className="space-y-3">
          <Callout
            variant="error"
            title="CoderHelm's relay is paused for this install: billing isn't set up"
            testId="relay-stopped"
            live={false}
          >
            <p>GitHub events, tokens and email through CoderHelm have stopped; everything else works. Set up billing, or switch each part to your own.</p>
            {status.address_until && (
              <p>
                Your CoderHelm address stops on {billingDate(status.address_until)}. Move to your own domain or use your CloudFront address, which always works.
              </p>
            )}
          </Callout>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface" aria-label="What stopped, and what to use instead" data-testid="relay-alternatives">
            {[...PARTS, ...(status.address_until ? [{ part: "Your coderhelm.com address", stops: `It stops on ${billingDate(status.address_until)}.`, instead: "Use your own domain, or the CloudFront address.", href: OWN_DOMAIN_HREF, action: "Use my own domain" }] : [])].map((p) => (
              <li key={p.part} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="text-sm font-medium text-fg">{p.part}</p>
                  <p className="text-sm text-fg-muted">
                    {p.stops} {p.instead}
                  </p>
                </div>
                <Link href={p.href} className={buttonClass("secondary", "sm")}>
                  {p.action}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      );
      actions = setUpButton();
      break;
  }

  const left = link ? minutesLeft(link.expires_at) : null;
  // A code is open: Open again takes its place, so there is one way forward.
  if (left && actions && state !== "paid" && state !== "included" && state !== "past_due") actions = null;
  return (
    <div className="min-w-0 px-4 py-5" id="hybrid-billing" data-testid="relay-billing" data-state={state}>
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <h3 className="text-sm font-semibold text-fg">{"Billing for CoderHelm's hosted parts"}</h3>
          <div className="mt-1 max-w-prose space-y-2 text-sm text-fg-muted" data-testid="relay-billing-line">
            {state !== "stopped" && state !== "past_due" && state !== "grace" && state !== "ended" && body}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {(state === "stopped" || state === "past_due" || state === "grace" || state === "ended") && <div className="mt-3">{body}</div>}

      {link && left && (
        <div className="mt-4 rounded-lg border border-accent-line bg-accent-soft px-4 py-3" role="status" data-testid="relay-link-code">
          <p className="text-sm text-fg">
            Confirmation code <span className="font-mono text-base font-semibold tracking-wide text-fg-strong">{groupedCode(link.code)}</span>
          </p>
          <p className="mt-1 text-sm text-fg-secondary">
            Enter it on the CoderHelm page that opened. The code expires in {left}.
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            <a href={link.url} target="_blank" rel="noopener noreferrer" className={`${linkButton} gap-1.5`} data-testid="relay-open-again">
              Open again
              <ExternalLinkIcon />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            <button type="button" className={linkButton} onClick={() => void load(true)} disabled={checking}>
              {checking ? "Checking..." : "I've linked it: check now"}
            </button>
          </div>
        </div>
      )}

      {problem && (
        <div className="mt-3">
          <Callout variant="error" testId="relay-link-problem">
            <p>{problem}</p>
          </Callout>
        </div>
      )}

      {status.checked_at && (
        <p className="mt-3 text-xs text-fg-muted" data-testid="relay-checked">
          {status.stale ? "CoderHelm didn't answer just now. This is what it said " : "Checked with CoderHelm "}
          <Time iso={status.checked_at} />.{" "}
          <button type="button" className="underline underline-offset-4 hover:text-fg" onClick={() => void load(true)} disabled={checking}>
            {checking ? "Checking..." : "Check again"}
          </button>
        </p>
      )}
    </div>
  );
}
