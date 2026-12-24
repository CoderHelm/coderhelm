"use client";

import { useCallback, useEffect, useState } from "react";
import { List, ListError, ListSkeleton, Time } from "@/components/list";
import { buttonClass } from "@/components/ui";
import { cloudEnvApi, envSummary, type EnvVersion } from "@/lib/cloud-env";

/** Every list saved, newest first; any earlier one can be put back. */
export function EnvHistory({ repo, version, onRestore }: { repo: string; version: number; onRestore: (to: number) => void }) {
  const [versions, setVersions] = useState<EnvVersion[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    cloudEnvApi
      .history(repo)
      .then((r) => setVersions(r.versions))
      .catch(() => setFailed(true));
  }, [repo]);
  useEffect(load, [load, version]);

  if (failed) return <ListError title="Couldn't load the history" onRetry={load} />;
  if (!versions) return <ListSkeleton rows={2} label="Loading the history" />;
  return (
    <List label="History">
      {versions.map((v) => (
        <li key={v.version} className="flex min-w-0 items-center gap-3 px-4 py-3" data-testid="cloud-env-version">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-fg">
              Version {v.version}
              {v.version === version && <span className="font-normal text-fg-muted"> (now)</span>}
            </span>
            <span className="block text-xs text-fg-muted">
              {v.note ? `${v.note}, by ` : "Saved by "}
              {v.by} <Time iso={v.at} />
            </span>
            {!v.off && <span className="block truncate text-xs text-fg-secondary">{envSummary(v.env)}</span>}
          </span>
          {v.version !== version && (
            <button type="button" onClick={() => onRestore(v.version)} className={buttonClass("secondary", "sm")} aria-label={`Go back to version ${v.version}`}>
              Go back to this
            </button>
          )}
        </li>
      ))}
    </List>
  );
}
