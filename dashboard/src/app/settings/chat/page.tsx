"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCan } from "@/hooks/use-can";
import { CHAT_NAME, chatAppsApi, chatOutcome, chatPlatform, type ChatApps, type ChatConnection, type ChatPlatform } from "@/lib/chat-apps";
import { timeAgo } from "@/lib/data-sources";
import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import { Callout } from "@/components/callout";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { StatusPill } from "@/components/status-pill";
import { useConfirm } from "@/components/confirm-dialog";
import { useToast } from "@/components/toast";
import { SettingsSection } from "@/components/settings";
import { ChatChannels } from "@/components/chat-apps/channels";
import { SlackSetup, TeamsPackage, TeamsSetup } from "@/components/chat-apps/setup";
import { smallDangerButton, smallPrimaryButton, smallSecondaryButton } from "@/components/ui";

// Settings, Slack and Teams: connecting CoderHelm to a chat so people can
// give it work there. Off until an admin connects it. The alert channels
// (Settings, Integrations) are their own thing and stay as they are.

export default function ChatSettingsGuarded() {
  return (
    <RoleGuard need="view_integrations">
      <ChatSettings />
    </RoleGuard>
  );
}

const FOR: Record<ChatPlatform, string> = {
  slack: "Mention CoderHelm in a channel with a task. It answers in that thread and keeps one message up to date.",
  teams: "Mention CoderHelm in a team's channel with a task. It answers in that thread and keeps one message up to date.",
};

function ChatSettings() {
  const params = useSearchParams();
  const [apps, setApps] = useState<ChatApps | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // One guide at a time: opening a chat's steps folds the other's.
  const [open, setOpen] = useState<ChatPlatform | null>(null);
  const outcome = chatOutcome(params.get("chat"), chatPlatform(params.get("app")));

  const load = useCallback(async () => {
    setFailed(null);
    try {
      setApps(await chatAppsApi.get());
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Page testId="chat-settings">
      <PageHeader title="Slack and Teams" lead="Let people give CoderHelm work from a channel, answer its questions, approve a plan and stop it, all in one thread." />
      <div className="mt-6 space-y-10">
        {outcome && (
          <Callout variant={outcome.ok ? "success" : "warning"} title={outcome.title} testId="chat-outcome">
            <p>{outcome.body}</p>
          </Callout>
        )}
        {failed !== null && (
          <Problem title="Couldn't load your chat connections" details={failed} onRetry={() => void load()}>
            Nothing was changed.
          </Problem>
        )}
        {!apps && failed === null && (
          <div className="space-y-4" aria-busy="true" aria-label="Loading the connections">
            <Skeleton className="h-40 w-full rounded-lg" />
            <Skeleton className="h-40 w-full rounded-lg" />
          </div>
        )}
        {apps && (["slack", "teams"] as const).map((p) => <Platform key={p} platform={p} apps={apps} started={open === p} onStart={() => setOpen(p)} onChange={load} />)}
      </div>
    </Page>
  );
}

function Platform({ platform, apps, started, onStart, onChange }: { platform: ChatPlatform; apps: ChatApps; started: boolean; onStart: () => void; onChange: () => Promise<void> }) {
  const { ready, can } = useCan();
  const c = apps[platform];
  const name = CHAT_NAME[platform];
  const edit = ready && can("integrations");
  const connected = c.status === "connected";
  // The steps stay folded until someone wants this chat; once begun they show.
  const setup = edit && !connected && (started || c.status !== null);
  return (
    <SettingsSection id={platform} title={name} description={FOR[platform]}>
      <Status platform={platform} c={c} edit={edit} onChange={onChange} onStart={started ? undefined : onStart} />
      {setup && (platform === "slack" ? <SlackSetup c={apps.slack} onSaved={onChange} /> : <TeamsSetup c={apps.teams} onSaved={onChange} />)}
      {connected && edit && platform === "teams" && <TeamsPackage teams={apps.teams.teams} />}
      {connected && <You platform={platform} linked={c.you.linked} onChange={onChange} />}
      {connected && edit && <ChatChannels platform={platform} />}
    </SettingsSection>
  );
}

const PILL = {
  connected: { tone: "success", label: "Connected" },
  setup: { tone: "warning", label: "Not finished" },
  removed: { tone: "error", label: "Access ended" },
} as const;

function Status({ platform, c, edit, onChange, onStart }: { platform: ChatPlatform; c: ChatConnection; edit: boolean; onChange: () => Promise<void>; onStart?: () => void }) {
  const name = CHAT_NAME[platform];
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const pill = c.status ? PILL[c.status] : ({ tone: "neutral", label: "Not connected" } as const);

  const disconnect = async () => {
    const yes = await confirm({
      title: `Disconnect ${name}?`,
      message:
        platform === "slack"
          ? "CoderHelm leaves the workspace and forgets its keys, its channels and who linked their account. Runs already started keep going."
          : "CoderHelm forgets the bot's keys, its channels and who linked their account. Runs already started keep going. Remove the app in Teams too.",
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (!yes) return;
    setBusy(true);
    try {
      await chatAppsApi.disconnect(platform);
      toast(`${name} disconnected`);
      await onChange();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't disconnect.", "error");
    } finally {
      setBusy(false);
    }
  };

  const who = [c.connected_by && `by ${c.connected_by}`, c.connected_at && timeAgo(c.connected_at)].filter(Boolean).join(", ");
  return (
    <div className="flex min-w-0 flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid={`${platform}-status`}>
      <div className="min-w-0 text-sm">
        <p className="flex flex-wrap items-center gap-2">
          <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
          {c.workspace && <span className="font-medium text-fg [overflow-wrap:anywhere]">{c.workspace}</span>}
        </p>
        {c.status === "connected" && who && <p className="mt-1 text-fg-muted [overflow-wrap:anywhere]">Connected {who}</p>}
        {c.status === "removed" && (
          <p className="mt-1 text-fg-muted">
            {platform === "slack" ? "The app was removed in Slack. Add it again to carry on." : "Microsoft no longer accepts the client secret. Save a new one to carry on."}
          </p>
        )}
        {!c.status && !edit && <p className="mt-1 text-fg-muted">Someone who manages integrations can connect it.</p>}
      </div>
      {edit && !c.status && onStart && (
        <button type="button" onClick={onStart} className={`${smallPrimaryButton} shrink-0 self-start sm:self-auto`}>
          Connect {name}
        </button>
      )}
      {edit && c.status && (
        <button type="button" onClick={() => void disconnect()} disabled={busy} className={`${smallDangerButton} shrink-0 self-start sm:self-auto`}>
          {c.status === "connected" ? "Disconnect" : "Remove"}
        </button>
      )}
    </div>
  );
}

/** The person's own account in that chat. */
function You({ platform, linked, onChange }: { platform: ChatPlatform; linked: boolean; onChange: () => Promise<void> }) {
  const name = CHAT_NAME[platform];
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const unlink = async () => {
    setBusy(true);
    try {
      await chatAppsApi.unlinkMe(platform);
      toast(`Your ${name} account is unlinked`);
      await onChange();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't unlink your account.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid={`${platform}-you`}>
      <div className="min-w-0 text-sm">
        <p className="font-medium text-fg">Your account</p>
        <p className="mt-0.5 text-fg-muted">
          {linked ? "Linked. What you ask for in a channel is started as you." : "Not linked. CoderHelm starts nothing for you there until it is."}
        </p>
      </div>
      {linked ? (
        <button type="button" onClick={() => void unlink()} disabled={busy} className={`${smallSecondaryButton} shrink-0 self-start sm:self-auto`}>
          Unlink
        </button>
      ) : (
        <a href={chatAppsApi.linkUrl(platform)} className={`${smallSecondaryButton} shrink-0 self-start sm:self-auto`}>
          Link my account
        </a>
      )}
    </div>
  );
}
