"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type PrCareSettings } from "@/lib/api";
import { SettingsRow, SettingsSection, Switch } from "@/components/settings";
import { useToast } from "@/components/toast";
import { linkButton } from "@/components/ui";

/** The two settings, or null while loading and on an install that doesn't serve them yet. */
function useCareSettings(repo?: string) {
  const [s, setS] = useState<PrCareSettings | null>(null);
  useEffect(() => {
    let live = true;
    api.getPrCareSettings().then((v) => live && setS(v), () => live && setS(null));
    return () => {
      live = false;
    };
  }, [repo]);
  return [s, setS] as const;
}

/** Where to set it for all your own pull requests. Nothing on an install without it. */
export function KeepReadyAccountLink() {
  const [s] = useCareSettings();
  if (!s) return null;
  return (
    <>
      {" "}
      What CoderHelm does on your own pull requests is in{" "}
      <Link href="/settings/pull-requests" className={linkButton}>
        Your account
      </Link>
      .
    </>
  );
}

/** Whether one repository lets people ask for it (admins). Saves by itself. */
export function KeepReadyRepoSetting({ repo, readOnly = false }: { repo: string; readOnly?: boolean }) {
  const [s, setS] = useCareSettings(repo);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  if (!s) return null;
  const same = (r: string) => r.toLowerCase() === repo.toLowerCase();
  const save = async (allowed: boolean) => {
    setSaving(true);
    try {
      await api.setPrCareRepo(repo, allowed);
      const others = s.repos_off.filter((r) => !same(r));
      setS({ ...s, repos_off: allowed ? others : [...others, repo] });
      toast("Saved");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save. Nothing changed.", "error");
    } finally {
      setSaving(false);
    }
  };
  return (
    <SettingsSection id="keep-ready" title="Getting pull requests ready">
      <SettingsRow
        layout="toggle"
        testId="keep-ready-repo"
        label="Let people ask CoderHelm to get a pull request ready"
        help="Anyone who can push to the repo may ask. Off: it stops on this repo's pull requests, and nobody can start it. Saved at once."
        control={({ labelId, helpId, inputId }) => (
          <Switch
            id={inputId}
            checked={!s.repos_off.some(same)}
            disabled={saving || readOnly}
            labelledBy={labelId}
            describedBy={helpId}
            onChange={(allowed) => void save(allowed)}
          />
        )}
      />
    </SettingsSection>
  );
}
