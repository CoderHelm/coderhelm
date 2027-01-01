"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Repo } from "@/lib/api";
import { CHAT_NAME, chatAppsApi, type ChatAppChannel, type ChatPlatform } from "@/lib/chat-apps";
import { Chip } from "../list";
import { Problem } from "../problem";
import { Select } from "../select";
import { Switch } from "../settings";
import { Skeleton } from "../skeleton";
import { useToast } from "../toast";

const ASK = "";

/** The channels CoderHelm is in: whether it listens there, and where work goes. */
export function ChatChannels({ platform }: { platform: ChatPlatform }) {
  const name = CHAT_NAME[platform];
  const { toast } = useToast();
  const [channels, setChannels] = useState<ChatAppChannel[] | null>(null);
  const [repos, setRepos] = useState<Pick<Repo, "name">[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState("");

  const load = useCallback(async () => {
    setFailed(null);
    try {
      const [list, r] = await Promise.all([chatAppsApi.channels(platform), api.listRepos().catch(() => ({ repos: [] as Repo[] }))]);
      setChannels(list.channels);
      setRepos(r.repos.filter((x) => x.enabled));
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "");
    }
  }, [platform]);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async (c: ChatAppChannel, next: Partial<ChatAppChannel>) => {
    const to = { ...c, ...next };
    const put = (v: ChatAppChannel) => setChannels((all) => all?.map((x) => (x.id === c.id ? v : x)) ?? null);
    put(to);
    setSaving(c.id);
    try {
      await chatAppsApi.setChannel(platform, c.id, to.on, to.repo);
    } catch (e) {
      put(c);
      toast(e instanceof Error ? e.message : "Couldn't save the channel.", "error");
    } finally {
      setSaving("");
    }
  };

  return (
    <div className="min-w-0 px-4 py-3" data-testid={`${platform}-channels`}>
      <p className="text-sm font-medium text-fg">Channels</p>
      <p className="mt-0.5 max-w-prose text-sm text-fg-muted">
        The channels CoderHelm was added to. Work goes to the repository chosen here unless someone names another one.
      </p>
      {failed !== null ? (
        <div className="mt-3">
          <Problem compact title={`Couldn't read the channels from ${name}`} onRetry={() => void load()}>
            {failed}
          </Problem>
        </div>
      ) : !channels ? (
        <Skeleton className="mt-3 h-24 w-full rounded-lg" />
      ) : channels.length === 0 ? (
        <p className="mt-3 text-sm text-fg-secondary" data-testid={`${platform}-no-channels`}>
          {platform === "slack" ? "None yet. In Slack, type /invite @CoderHelm in a channel." : "None yet. Add the app to a team in Teams."}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {channels.map((c) => (
            <li key={c.id} className="flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4" data-testid="chat-channel">
              <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-fg">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{platform === "slack" ? `#${c.name}` : c.name}</span>
                  {c.private && <Chip tone="muted">Private</Chip>}
                  {c.external && (
                    <Chip tone="waiting" title="People from another company are in this channel. They can never start or approve anything.">
                      Shared outside
                    </Chip>
                  )}
                </span>
                <Switch checked={c.on} disabled={saving === c.id} onChange={(on) => void save(c, { on })} label={`Listen in ${c.name}`} />
              </div>
              <div className="flex min-w-0 sm:w-72">
                <Select
                  className="w-full"
                  value={c.repo}
                  disabled={!c.on || saving === c.id}
                  aria-label={`Repository for ${c.name}`}
                  onChange={(repo) => void save(c, { repo })}
                  options={[{ value: ASK, label: "Picked from the task" }, ...repoOptions(repos, c.repo)]}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The saved repository stays in the list even when it is turned off now. */
function repoOptions(repos: Pick<Repo, "name">[], saved: string) {
  const names = repos.map((r) => r.name);
  if (saved && !names.includes(saved)) names.push(saved);
  return names.sort().map((n) => ({ value: n, label: n }));
}
