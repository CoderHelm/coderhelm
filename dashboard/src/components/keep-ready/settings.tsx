"use client";

import { useEffect, useState } from "react";
import { api, type PrCareSettings } from "@/lib/api";
import { SettingsRow, SettingsSection, Switch } from "@/components/settings";
import { useToast } from "@/components/toast";

/**
 * Getting pull requests ready to merge: a person's own switch (no `repo`), or
 * whether one repository allows it. Each switch saves by itself.
 */
export function KeepReadySettings({ repo, readOnly = false }: { repo?: string; readOnly?: boolean }) {
  const [s, setS] = useState<PrCareSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    let live = true;
    // An older install doesn't serve it: nothing to set.
    api.getPrCareSettings().then((v) => live && setS(v), () => live && setS(null));
    return () => {
      live = false;
    };
  }, [repo]);

  if (!s) return null;
  const save = async (work: () => Promise<PrCareSettings>) => {
    setSaving(true);
    try {
      setS(await work());
      toast("Saved");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save. Nothing changed.", "error");
    } finally {
      setSaving(false);
    }
  };

  if (!repo) {
    return (
      <SettingsSection id="keep-ready" title="Your pull requests" description="Yours alone. The rest of this page is for the whole team.">
        <SettingsRow
          layout="toggle"
          testId="keep-ready-mine"
          label="Get all my pull requests ready to merge"
          help={
            s.github_login
              ? `When ${s.github_login} opens or updates a pull request that isn't a draft, CoderHelm fixes its failing checks, answers review comments and resolves conflicts. It uses the team's tokens and never merges by itself.`
              : "Your account has no GitHub login yet. Sign in to CoderHelm with GitHub once, and this can be turned on."
          }
          control={({ labelId, helpId, inputId }) => (
            <Switch
              id={inputId}
              checked={s.mine}
              disabled={saving || !s.github_login}
              labelledBy={labelId}
              describedBy={helpId}
              onChange={(on) => void save(async () => ({ ...s, mine: (await api.setPrCareMine(on)).mine }))}
            />
          )}
        />
      </SettingsSection>
    );
  }
  const off = s.repos_off.some((r) => r.toLowerCase() === repo.toLowerCase());
  return (
    <SettingsSection id="keep-ready" title="Getting pull requests ready">
      <SettingsRow
        layout="toggle"
        testId="keep-ready-repo"
        label="Let people ask CoderHelm to get a pull request ready"
        help="A pull request's author, or someone who can push to it, may ask. Off: it stops on this repo's pull requests, and nobody can start it. Saved at once."
        control={({ labelId, helpId, inputId }) => (
          <Switch
            id={inputId}
            checked={!off}
            disabled={saving || readOnly}
            labelledBy={labelId}
            describedBy={helpId}
            onChange={(allowed) =>
              void save(async () => {
                await api.setPrCareRepo(repo, allowed);
                const others = s.repos_off.filter((r) => r.toLowerCase() !== repo.toLowerCase());
                return { ...s, repos_off: allowed ? others : [...others, repo] };
              })
            }
          />
        )}
      />
    </SettingsSection>
  );
}
