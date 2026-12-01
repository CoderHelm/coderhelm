"use client";

// Who may join a self-hosted install: invites (made in Members and roles)
// and the email domains from the install's setup, which can be removed here.
// It sits on the Members tab, next to who is in; the overview says it in one
// line.

import Link from "next/link";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { SettingsSection } from "@/components/settings";
import { api, type SignInSettings } from "@/lib/api";
import { buttonClass, linkButton } from "@/components/ui";

/** "Only people an admin invites, and anyone at example.org." */
export function whoMayJoinWords(domains: string[]): string {
  if (domains.length === 0) return "Only people an admin invites.";
  return `People an admin invites, and anyone with an email at ${domains.join(", ")}.`;
}

export function WhoMayJoin({ data, setData }: { data: SignInSettings; setData: (d: SignInSettings) => void }) {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const domains = data.domains ?? [];

  const saveDomains = async (next: string[]) => {
    setSaving(true);
    setError("");
    try {
      const r = await api.updateSignInSettings({ domains: next });
      setData({ ...data, domains: r.domains });
      toast(r.domains.length ? "Allowed domains saved" : "Only people you invite can join now");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const removeDomain = async (d: string) => {
    const ok = await confirm({
      title: `Stop letting people at ${d} join?`,
      message: "People already in the organization stay. New people at this domain will need an invite.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (ok) saveDomains(domains.filter((x) => x !== d));
  };

  return (
    <SettingsSection
      id="who-may-join"
      title="Who may join"
      description="Nobody can sign up on their own. An admin invites each person in Members and roles, and they get an email with the link to set up their account."
    >
      <div className="space-y-4 px-4 py-4">
        <p className="text-sm text-zinc-300">
          {data.pending_invites ? `${data.pending_invites} ${data.pending_invites === 1 ? "invite is" : "invites are"} waiting. ` : ""}
          <Link href="/settings/team" className={linkButton}>
            Invite people in Members and roles
          </Link>
        </p>
        {domains.length > 0 && (
          <div>
            <h3 className="text-sm font-medium text-zinc-200">Email domains from your install&apos;s setup</h3>
            <p className="mt-1 text-sm text-zinc-400">People with an email at these domains can also join. Remove one to make joining invite-only for it.</p>
            <ul className="mt-2 flex flex-wrap gap-2" data-testid="domains">
              {domains.map((d) => (
                <li key={d} className="flex min-w-0 items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/60 py-0.5 pl-3 pr-1 text-sm text-zinc-200">
                  <span className="[overflow-wrap:anywhere]">{d}</span>
                  <button type="button" onClick={() => removeDomain(d)} disabled={saving} aria-label={`Remove ${d}`} className={buttonClass("ghost", "sm")}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            {error && (
              <p className="mt-2 text-sm text-red-400" role="alert">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
