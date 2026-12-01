"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import { Problem } from "@/components/problem";
import { Modal } from "@/components/modal";
import { Field } from "@/components/settings";
import { useToast } from "@/components/toast";
import { Chip, List, ListEmpty, ListRow, ListSkeleton, ListToolbar } from "@/components/list";
import { api, errorStatus, type SsoProvider } from "@/lib/api";
import { isSelfHosted } from "@/lib/runtime-config";
import { buttonClass, linkButton, smallSecondaryButton } from "@/components/ui";
import { Avatar } from "@/components/support";
import { memberDetail, memberName, useLandOnHash, useSignInSettings, type Person } from "../shared";
import { WhoMayJoin } from "../who-may-join";

export default function SignInMembersGuarded() {
  return (
    <RoleGuard need="sign_in">
      <SignInMembers />
    </RoleGuard>
  );
}

const PROVIDER_NAME: Record<SsoProvider, string> = { okta: "Okta", microsoft: "Microsoft Entra" };

function linkedTo(p: Person, provider: SsoProvider): boolean {
  return provider === "okta" ? !!p.okta_linked : !!p.microsoft_linked;
}

function shortDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/**
 * Everyone on the team and how they sign in: their second factor, the
 * single sign-on providers they have linked, and when they were last here.
 * Filters narrow it to who still needs something; each row has its one action.
 */
function SignInMembers() {
  const { toast } = useToast();
  const { data, setData, failed, load } = useSignInSettings();
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [resetting, setResetting] = useState<Person | null>(null);
  const [claimUrl, setClaimUrl] = useState<{ who: string; url: string } | null>(null);

  // A link from a provider's page or the overview opens on its filter.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const provider = q.get("provider");
    if (provider === "okta" || provider === "microsoft") setFilter(`unlinked-${provider}`);
    else if (q.get("filter") === "no-2fa") setFilter("no-2fa");
  }, []);

  const selfHosted = data ? data.self_hosted : isSelfHosted();
  // The overview links to #who-may-join.
  useLandOnHash(!!data);
  const people = useMemo(() => data?.people ?? [], [data]);
  const options = data?.sso_options ?? [];
  const required = data?.require_sso ?? null;
  const claims = data?.claim_links ?? [];
  // A provider gets a column once it is set up, or while it is required.
  const providers = options.filter((o) => o.set_up || o.provider === required).map((o) => o.provider);
  const twoFactorRequired = !!data?.require_2fa;

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: people.length, "no-2fa": people.filter((p) => !p.two_factor).length };
    for (const pr of ["okta", "microsoft"] as SsoProvider[]) c[`unlinked-${pr}`] = people.filter((p) => !linkedTo(p, pr)).length;
    return c;
  }, [people]);

  const shown = people.filter((p) => {
    if (filter === "no-2fa" && p.two_factor) return false;
    if (filter.startsWith("unlinked-") && linkedTo(p, filter.slice(9) as SsoProvider)) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return [p.name, p.email, p.github_login, p.label].some((v) => (v ?? "").toLowerCase().includes(q));
  });

  const filterOptions = [
    { value: "all", label: "Everyone", count: counts.all },
    { value: "no-2fa", label: "No two-factor", count: counts["no-2fa"], tone: twoFactorRequired ? ("attention" as const) : undefined },
    ...providers.map((pr) => ({
      value: `unlinked-${pr}`,
      label: `Not linked to ${PROVIDER_NAME[pr]}`,
      count: counts[`unlinked-${pr}`],
      tone: pr === required ? ("attention" as const) : undefined,
    })),
  ];

  const makeClaim = async (p: Person) => {
    try {
      const r = await api.issueClaimLink(p.user_id);
      setClaimUrl({ who: memberName(p), url: r.url });
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't make the link. Try again.", "error");
    }
  };
  const revokeClaim = async (userId: string) => {
    try {
      await api.revokeClaimLink(userId);
      toast("Link revoked");
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't revoke it. Try again.", "error");
    }
  };

  const emptyWords = (): { title: string; body: string } => {
    if (search) return { title: "Nobody matches", body: "Check the spelling, or search by email." };
    if (filter === "no-2fa") return { title: "Everyone has two-factor sign-in", body: "Anyone who joins later sets it up at their first sign-in when it's required." };
    if (filter.startsWith("unlinked-")) {
      const name = PROVIDER_NAME[filter.slice(9) as SsoProvider];
      return { title: `Everyone has linked ${name}`, body: `Nobody would be locked out by requiring ${name}.` };
    }
    return { title: "No members yet", body: "Invite people in Members and roles." };
  };

  return (
    <Page>
      <div className="mb-6">
        <PageHeader
          title="Members"
          lead={`How each person ${selfHosted ? "in the organization" : "on this team"} signs in: their second factor, the single sign-on providers they have linked, and when they were last here.`}
        />
      </div>
      <div className="max-w-4xl space-y-4">
        {failed ? (
          <Problem title="Couldn't load the members" onRetry={load}>
            Nothing has changed. Check your connection and try again.
          </Problem>
        ) : !data ? (
          <ListSkeleton rows={5} />
        ) : (
          <>
            {selfHosted && data.is_org !== false && <WhoMayJoin data={data} setData={setData} />}
            {required && counts[`unlinked-${required}`] > 0 && (
              <p className="max-w-prose text-sm text-zinc-300" data-testid="claim-intro">
                {PROVIDER_NAME[required]} is required, so the {counts[`unlinked-${required}`] === 1 ? "person" : `${counts[`unlinked-${required}`]} people`} not linked to it
                can&apos;t sign in. CoderHelm never links anyone by email: give each of them a one-time link. It is good for 72 hours, works only
                through {PROVIDER_NAME[required]} with exactly their own email, and the owners are emailed when one is made and when it is used.
              </p>
            )}
            <ListToolbar
              search={{ value: search, onChange: setSearch, placeholder: "Search by name or email" }}
              status={{ value: filter, onChange: setFilter, options: filterOptions, label: "Show members" }}
              summary={shown.length === people.length ? undefined : `Showing ${shown.length} of ${people.length}`}
              onClear={filter !== "all" || search ? () => { setFilter("all"); setSearch(""); } : undefined}
            />
            {shown.length === 0 ? (
              <ListEmpty title={emptyWords().title}>{emptyWords().body}</ListEmpty>
            ) : (
              <List label="Members" className="min-w-0">
                {shown.map((p) => {
                  const name = memberName(p);
                  const detail = memberDetail(p);
                  const claim = claims.find((c) => c.user_id === p.user_id && !c.used);
                  const lockedOut = !!required && !linkedTo(p, required) && p.role !== "owner";
                  return (
                    <ListRow
                      key={p.user_id}
                      testId="sign-in-member"
                      data={{ user: p.user_id }}
                      leading={<Avatar name={name.replace(/^@/, "")} email={p.email} url={p.avatar_url || undefined} />}
                      title={
                        <span data-testid="member-name">
                          {name}
                          {p.is_self && <span className="font-normal text-zinc-400"> (you)</span>}
                        </span>
                      }
                      titleText={name}
                      meta={[
                        detail ? <span key="d">{detail}</span> : null,
                        <span key="role" className="capitalize">{p.role || "member"}</span>,
                        <span key="seen">{p.last_active_at ? `Active ${shortDate(p.last_active_at)}` : "Not signed in yet"}</span>,
                      ]}
                      chips={
                        <>
                          <Chip tone={p.two_factor ? "success" : twoFactorRequired ? "attention" : "muted"}>
                            {p.two_factor ? "Two-factor on" : "No two-factor"}
                          </Chip>
                          {providers.map((pr) => (
                            <Chip key={pr} tone={linkedTo(p, pr) ? "success" : pr === required ? "attention" : "muted"}>
                              {linkedTo(p, pr) ? `${PROVIDER_NAME[pr]} linked` : `${PROVIDER_NAME[pr]} not linked`}
                            </Chip>
                          ))}
                        </>
                      }
                      actions={
                        lockedOut ? (
                          claim ? (
                            <span className="flex flex-wrap items-center gap-x-2 text-xs text-zinc-400" data-testid="claim-sent">
                              Link good until {claim.expires_at ? new Date(claim.expires_at).toLocaleString() : "soon"}
                              <button type="button" onClick={() => revokeClaim(p.user_id)} className={`${linkButton} !text-xs`} data-testid="revoke-claim">
                                Revoke
                              </button>
                            </span>
                          ) : (
                            <button type="button" onClick={() => makeClaim(p)} className={smallSecondaryButton} data-testid="make-claim">
                              Make a one-time link
                            </button>
                          )
                        ) : undefined
                      }
                      menu={[
                        ...(p.two_factor && !p.is_self ? [{ label: "Reset two-factor sign-in…", onSelect: () => setResetting(p) }] : []),
                        ...(lockedOut && claim ? [{ label: "Make a new one-time link", onSelect: () => makeClaim(p) }] : []),
                      ]}
                      menuLabel={`Actions for ${name}`}
                    />
                  );
                })}
              </List>
            )}
          </>
        )}
      </div>

      {claimUrl && (
        <Modal
          open
          onOpenChange={(o) => !o && setClaimUrl(null)}
          title={`One-time link for ${claimUrl.who}`}
          description="Send it to them yourself. It works once, for 72 hours, only when they sign in through your identity provider with exactly their own email. It isn't shown again."
          testId="claim-link-dialog"
          footer={
            <button type="button" onClick={() => setClaimUrl(null)} className={buttonClass("ghost")}>
              Done
            </button>
          }
        >
          <input readOnly value={claimUrl.url} aria-label="One-time link" onFocus={(e) => e.target.select()} className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100" data-testid="claim-url" />
        </Modal>
      )}

      {resetting && (
        <ResetDialog
          person={resetting}
          selfHosted={selfHosted}
          onClose={() => setResetting(null)}
          onDone={() => {
            toast(`Two-factor sign-in reset for ${memberName(resetting)}`);
            setResetting(null);
            load();
          }}
        />
      )}
    </Page>
  );
}

function ResetDialog({
  person,
  selfHosted,
  onClose,
  onDone,
}: {
  person: Person;
  selfHosted: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [how, setHow] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const enough = how.trim().length >= 10;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!enough) return;
    setBusy(true);
    setError("");
    try {
      await api.resetTwoFactor(person.user_id, how.trim());
      onDone();
    } catch (err) {
      setError(
        errorStatus(err) === 403
          ? "Only an owner can reset an admin's or owner's two-factor sign-in."
          : err instanceof Error
            ? err.message
            : "Couldn't reset it. Try again.",
      );
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Reset two-factor sign-in for ${memberName(person)}?`}
      description={
        selfHosted
          ? "Only after you've checked it's really them, for example on a video call. Their next sign-in asks them to set it up again. This goes in the log under Settings, Roles."
          : "Only after you've checked it's really them, for example on a video call. Their second factor is the same on every team they're on, so it's reset everywhere and they're signed out; they get an email saying so. This goes in the log under Settings, Roles."
      }
      onSubmit={submit}
      testId="reset-2fa-dialog"
      footer={
        <>
          <button type="button" onClick={onClose} className={buttonClass("ghost")}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !enough} className={buttonClass("danger")}>
            {busy ? "Resetting…" : "Reset"}
          </button>
        </>
      }
    >
      <Field
        as="textarea"
        id="reset-how"
        label="How did you check it's them?"
        help="At least 10 characters. Kept in the log."
        rows={3}
        value={how}
        error={error || undefined}
        onChange={(e) => setHow(e.target.value)}
      />
    </Modal>
  );
}
