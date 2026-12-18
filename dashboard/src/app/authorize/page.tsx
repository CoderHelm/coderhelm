"use client";

import { Suspense, useEffect, useId, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Page, PageHeader, cardClass } from "@/components/page";
import { Problem } from "@/components/problem";
import { Callout } from "@/components/callout";
import { Skeleton } from "@/components/skeleton";
import { Code } from "@/components/settings/code";
import { CheckIcon } from "@/components/icons";
import { focusRing, fullWidthOnPhone, primaryButton, secondaryButton } from "@/components/ui";
import { connectedAppsApi, KNOWLEDGE_SCOPE, WRITE_SCOPE, type ConsentRequest, type ConsentScope, type LookupScope } from "@/lib/connected-apps";

// The consent page an MCP client (Claude, Cursor, VS Code...) sends someone
// to: who is asking, where the answer goes, what the app may do. The answer
// is the person's own, from their signed-in session; the gateway turns it
// into a one-time code for the app, or a refusal.

export default function AuthorizePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Consent />
    </Suspense>
  );
}

function Loading() {
  return (
    <Page narrow>
      <div className="space-y-3" aria-busy="true" aria-label="Loading the request">
        <Skeleton className="h-8 w-2/3 rounded" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </div>
    </Page>
  );
}

function Consent() {
  const params = useSearchParams();
  const token = params.get("request") || "";
  const [req, setReq] = useState<ConsentRequest | null>(null);
  const [error, setError] = useState(token ? "" : "This page needs the link the app opened. Go back to the app and connect again.");
  const [allowWrite, setAllowWrite] = useState(false);
  const [allowKnowledge, setAllowKnowledge] = useState(false);
  const [lookups, setLookups] = useState<string[]>([]);
  const [sending, setSending] = useState<"" | "allow" | "deny">("");
  const [leaving, setLeaving] = useState("");
  const writeId = useId();
  const knowledgeId = useId();

  useEffect(() => {
    if (!token) return;
    let live = true;
    connectedAppsApi
      .describe(token)
      .then((r) => {
        if (!live) return;
        setReq(r);
        // Everything the person's role allows starts ticked; they untick
        // what they don't want the app to have.
        const write = r.scopes.find((s) => s.key === WRITE_SCOPE);
        setAllowWrite(!!write && r.can_act && write.allowed !== false);
        const know = r.scopes.find((s) => s.key === KNOWLEDGE_SCOPE);
        setAllowKnowledge(!!know && know.allowed !== false);
        setLookups((r.lookup_scopes ?? []).filter((s) => s.allowed !== false && s.default).map((s) => s.key));
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : "The request failed."));
    return () => {
      live = false;
    };
  }, [token]);

  const answer = async (approve: boolean) => {
    if (!req) return;
    setSending(approve ? "allow" : "deny");
    try {
      const r = await connectedAppsApi.decide(token, approve, approve && allowWrite, approve && allowKnowledge, req.lookup_scopes ? (approve ? lookups : []) : undefined);
      setLeaving(approve ? `Done. Going back to ${req.client_name}…` : `Going back to ${req.client_name}…`);
      window.location.assign(r.redirect_to);
    } catch (e) {
      setSending("");
      setError(e instanceof Error ? e.message : "The request failed.");
    }
  };

  if (error) {
    return (
      <Page narrow testId="consent">
        <PageHeader title="Connect an app" />
        <div className="mt-6">
          <Problem title="This request can't be used" testId="consent-problem">
            {error}
          </Problem>
        </div>
      </Page>
    );
  }
  if (!req) return <Loading />;

  const lookupKeys = new Set((req.lookup_scopes ?? []).map((s) => s.key));
  const read = req.scopes.filter((s) => s.key !== WRITE_SCOPE && s.key !== KNOWLEDGE_SCOPE && !lookupKeys.has(s.key));
  const write = req.scopes.find((s) => s.key === WRITE_SCOPE);
  const know = req.scopes.find((s) => s.key === KNOWLEDGE_SCOPE);

  return (
    <Page narrow testId="consent">
      <PageHeader
        title={`Let ${req.client_name} use CoderHelm as you?`}
        lead={
          <p>
            It will act as <strong className="font-medium text-fg">{req.email}</strong> in this team, and can do only what your role
            allows. Everything your role allows starts ticked; untick what you don&apos;t want the app to have. You can remove it at any
            time.
          </p>
        }
      />

      <div className="mt-6 space-y-4">
        <section aria-labelledby="consent-who" className={cardClass} data-testid="consent-who">
          <h2 id="consent-who" className="mb-2 text-sm font-semibold text-fg">
            Who is asking
          </h2>
          <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
            <dt className="text-fg-muted">App</dt>
            <dd className="min-w-0 text-fg [overflow-wrap:anywhere]" data-testid="consent-app">
              {req.client_name}
            </dd>
            <dt className="text-fg-muted">Sends you back to</dt>
            <dd className="min-w-0" data-testid="consent-host">
              <Code>{req.redirect_host}</Code>
            </dd>
          </dl>
          <p className="mt-3 text-xs text-fg-muted">
            The app chose its own name, so check the address it sends you back to. If you didn&apos;t just add CoderHelm to an app, choose
            Don&apos;t allow.
          </p>
        </section>

        <section aria-labelledby="consent-what" className={cardClass}>
          <h2 id="consent-what" className="mb-3 text-sm font-semibold text-fg">
            What it may do
          </h2>
          <ul className="space-y-3 text-sm" aria-label="What the app may do">
            {read.map((s) => (
              <li key={s.key} className="flex items-start gap-2 text-fg" data-testid="consent-scope">
                <span aria-hidden="true" className="mt-0.5 text-good">
                  <CheckIcon />
                </span>
                <ScopeWords s={s} />
              </li>
            ))}
            {(req.lookup_scopes ?? []).map((s) => (
              <LookupChoice
                key={s.key}
                s={s}
                checked={lookups.includes(s.key)}
                onChange={(on) => setLookups((l) => (on ? [...l, s.key] : l.filter((k) => k !== s.key)))}
              />
            ))}
            {write && (
              <li className="flex items-start gap-2" data-testid="consent-scope">
                <input
                  id={writeId}
                  type="checkbox"
                  className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`}
                  checked={allowWrite}
                  disabled={!req.can_act}
                  onChange={(e) => setAllowWrite(e.target.checked)}
                />
                <label htmlFor={writeId} className={req.can_act ? "text-fg" : "text-fg-muted"}>
                  {write.label}
                </label>
              </li>
            )}
            {know && (
              <li className="flex items-start gap-2" data-testid="consent-scope">
                <input
                  id={knowledgeId}
                  type="checkbox"
                  className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`}
                  checked={allowKnowledge}
                  disabled={know.allowed === false}
                  onChange={(e) => setAllowKnowledge(e.target.checked)}
                  data-testid="consent-knowledge"
                />
                <label htmlFor={knowledgeId} className={know.allowed === false ? "text-fg-muted" : "text-fg"}>
                  <ScopeWords s={know} />
                  <span className="block text-xs text-fg-muted">
                    {know.allowed === false && know.why ? know.why : "The app gets passages from the knowledge bases you can read in Chat, nothing more."}
                  </span>
                </label>
              </li>
            )}
          </ul>
          {req.reader && (
            <p className="mt-3 text-xs text-fg-muted" data-testid="consent-reader">
              You signed in as a reader: you read what the team opens to readers, change nothing, and don&apos;t take a seat.
            </p>
          )}
          {!req.can_act && (
            <p className="mt-3 text-xs text-fg-muted" data-testid="consent-read-only">
              Your role only reads, so the app can only read too.
            </p>
          )}
        </section>

        {leaving ? (
          <Callout variant="success" title={leaving} testId="consent-leaving" />
        ) : (
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" className={`${secondaryButton} ${fullWidthOnPhone}`} disabled={!!sending} onClick={() => answer(false)}>
              {sending === "deny" ? "Sending…" : "Don't allow"}
            </button>
            <button type="button" className={`${primaryButton} ${fullWidthOnPhone}`} disabled={!!sending} onClick={() => answer(true)}>
              {sending === "allow" ? "Connecting…" : "Allow"}
            </button>
          </div>
        )}

        <p className="text-xs text-fg-muted">
          A tick never gives the app more than your role: every call it makes is checked against your role and written to the team&apos;s log. See and remove connected apps in{" "}
          <Link href="/connect/" className="text-fg-secondary underline underline-offset-2 hover:text-fg">
            Knowledge, AI tools
          </Link>
          .
        </p>
      </div>
    </Page>
  );
}

/** A scope in plain words: what it reads, then the bases it opens. */
function ScopeWords({ s }: { s: Pick<ConsentScope, "label" | "plain" | "opens"> }) {
  return (
    <span>
      {s.plain ? <strong className="font-medium text-fg">{s.plain}: </strong> : null}
      {s.label}
      {s.opens && s.opens.length > 0 && (
        <span className="block text-xs text-fg-muted" data-testid="consent-opens">
          Opens {s.opens.join(", ")}
        </span>
      )}
    </span>
  );
}

function LookupChoice({ s, checked, onChange }: { s: LookupScope; checked: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  const off = s.allowed === false;
  return (
    <li className="flex items-start gap-2" data-testid="consent-lookup" data-key={s.key}>
      <input
        id={id}
        type="checkbox"
        className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`}
        checked={checked && !off}
        disabled={off}
        onChange={(e) => onChange(e.target.checked)}
      />
      <label htmlFor={id} className={off ? "text-fg-muted" : "text-fg"}>
        <ScopeWords s={s} />
        {off && s.why && (
          <span className="block text-xs text-fg-muted" data-testid="consent-why">
            {s.why}
          </span>
        )}
      </label>
    </li>
  );
}
