"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorStatus, type PrCareSettings } from "@/lib/api";
import { apiBase } from "@/lib/runtime-config";
import { githubLinkHref } from "@/lib/foryou";
import { useToast } from "@/components/toast";
import { Skeleton } from "@/components/skeleton";
import { Problem } from "@/components/problem";
import { Page, PageHeader } from "@/components/page";
import { SettingsRow, SettingsSection, Switch } from "@/components/settings";
import { linkButton } from "@/components/ui";

/** What CoderHelm does by itself on the pull requests you open. Yours alone; it saves the moment it is flipped. */
export default function YourPullRequestsPage() {
  const [s, setS] = useState<PrCareSettings | null>(null);
  const [failed, setFailed] = useState<"" | "old" | "error">("");
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const load = useCallback(() => {
    setFailed("");
    api.getPrCareSettings().then(setS, (e) => setFailed(errorStatus(e) === 404 ? "old" : "error"));
  }, []);
  useEffect(load, [load]);

  const save = async (on: boolean) => {
    if (!s) return;
    setSaving(true);
    try {
      const { mine } = await api.setPrCareMine(on);
      setS({ ...s, mine });
      toast("Saved");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't save. Nothing changed.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page>
      <div className="mb-6">
        <PageHeader title="Pull requests" lead="What CoderHelm does by itself on the pull requests you open. Yours alone." />
      </div>
      <div className="max-w-3xl">
        {failed === "old" && <p className="text-sm text-fg-muted">This install doesn&apos;t have this yet. It comes with its next update.</p>}
        {failed === "error" && (
          <Problem title="Couldn't load this setting" onRetry={load}>
            Nothing has changed. Check your connection and try again.
          </Problem>
        )}
        {!s && !failed && <Skeleton className="h-28 w-full rounded-lg" />}
        {s && (
          <SettingsSection id="keep-ready" title="Ready to merge">
            <SettingsRow
              layout="toggle"
              testId="keep-ready-mine"
              label="Get all my pull requests ready to merge"
              help={
                s.github_login ? (
                  "When you open or update a pull request that isn't a draft, CoderHelm fixes its failing checks, answers review comments and resolves conflicts. It uses your team's tokens and never merges by itself."
                ) : (
                  <>
                    Link your GitHub account to turn this on.{" "}
                    <a href={githubLinkHref(apiBase())} className={linkButton}>
                      Link GitHub
                    </a>
                  </>
                )
              }
              control={({ labelId, helpId, inputId }) => (
                <Switch
                  id={inputId}
                  checked={s.mine}
                  disabled={saving || !s.github_login}
                  labelledBy={labelId}
                  describedBy={helpId}
                  onChange={(on) => void save(on)}
                />
              )}
            />
          </SettingsSection>
        )}
      </div>
    </Page>
  );
}
