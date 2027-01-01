"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { chatAppsApi, type ChatAppKeys, type ChatPlatform, type SlackConnection, type TeamsConnection } from "@/lib/chat-apps";
import { CopyButton, CopyIconButton } from "../copy-button";
import { Disclosure } from "../disclosure";
import { Field, SecretInput } from "../field";
import { Code } from "../settings";
import { buttonClass, linkButton, monoInputClass, primaryButton, secondaryButton } from "../ui";

function Steps({ children }: { children: ReactNode }) {
  return <ol className="min-w-0 space-y-6">{children}</ol>;
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex min-w-0 gap-3">
      <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-xs font-medium text-fg-muted">
        {n}
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <h3 className="pt-0.5 font-medium text-fg">{title}</h3>
        <div className="mt-1 min-w-0 space-y-3 text-fg-muted">{children}</div>
      </div>
    </li>
  );
}

function Address({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-fg-muted">{label}</p>
      <p className="mt-0.5 flex min-w-0 items-center gap-2">
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <Code>{value}</Code>
        </span>
        <CopyIconButton text={value} />
      </p>
    </div>
  );
}

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={linkButton}>
      {children}
    </a>
  );
}

interface KeyField {
  key: keyof ChatAppKeys;
  label: string;
  helper: string;
  secret?: boolean;
}

function KeysForm({ platform, fields, start, label, onSaved }: { platform: ChatPlatform; fields: KeyField[]; start: Partial<ChatAppKeys>; label: string; onSaved: () => Promise<void> }) {
  const id = useId();
  const [v, setV] = useState<Partial<ChatAppKeys>>(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const full = fields.every((f) => v[f.key]?.trim());
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await chatAppsApi.saveKeys(platform, { app_id: "", client_secret: "", ...v });
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the keys.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="max-w-md space-y-4" data-testid={`${platform}-keys`}>
      {fields.map((f) => (
        <Field key={f.key} id={`${id}-${f.key}`} label={f.label} helper={f.helper}>
          {(ids) => {
            const props = { ...ids, value: v[f.key] ?? "", onChange: (e: { target: { value: string } }) => setV((o) => ({ ...o, [f.key]: e.target.value })) };
            return f.secret ? <SecretInput {...props} /> : <input {...props} type="text" autoComplete="off" spellCheck={false} className={monoInputClass} />;
          }}
        </Field>
      ))}
      {error && (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy || !full} className={primaryButton}>
        {busy ? "Checking…" : label}
      </button>
    </form>
  );
}

export function SlackSetup({ c, onSaved }: { c: SlackConnection; onSaved: () => Promise<void> }) {
  const own = <SlackOwnApp c={c} onSaved={onSaved} />;
  if (c.shared_app && c.source !== "own") {
    return (
      <div className="min-w-0 space-y-4 px-4 py-4" data-testid="slack-setup">
        <a href={c.install_url} className={primaryButton}>
          Add to Slack
        </a>
        <Disclosure summary="Use your own Slack app instead">{own}</Disclosure>
      </div>
    );
  }
  return (
    <div className="min-w-0 px-4 py-4" data-testid="slack-setup">
      {own}
    </div>
  );
}

function SlackOwnApp({ c, onSaved }: { c: SlackConnection; onSaved: () => Promise<void> }) {
  // Saved keys leave one thing to do: add the app.
  const saved = c.source === "own" && c.status !== null;
  const add = (
    <a href={c.install_url} className={primaryButton} data-testid="slack-add">
      Add to Slack
    </a>
  );
  const steps = (
    <Steps>
      <Step n={1} title="Create the app in Slack">
        <p>Slack opens with everything filled in. Choose your workspace, then Create.</p>
        <div className="flex flex-wrap items-center gap-2">
          <a href={c.create_app_url} target="_blank" rel="noreferrer" className={secondaryButton}>
            Create it in Slack
          </a>
          <CopyButton variant="link" label="Copy the manifest" text={() => JSON.stringify(c.manifest, null, 2)} />
        </div>
      </Step>
      <Step n={2} title="Copy its keys here">
        <p>They are on the app&apos;s Basic Information page. The two secrets are never shown again after you save.</p>
        <KeysForm
          platform="slack"
          start={{ app_id: c.source === "own" ? (c.app_id ?? "") : "" }}
          label="Save the keys"
          onSaved={onSaved}
          fields={[
            { key: "app_id", label: "App ID", helper: "Starts with A." },
            { key: "client_id", label: "Client ID", helper: "Two numbers with a dot between them." },
            { key: "client_secret", label: "Client secret", helper: "Press Show in Slack to copy it.", secret: true },
            { key: "signing_secret", label: "Signing secret", helper: "Proves that a message came from Slack.", secret: true },
          ]}
        />
      </Step>
    </Steps>
  );
  if (!saved) return steps;
  return (
    <div className="min-w-0 space-y-4">
      <p className="text-sm text-fg-muted">The keys are saved. Add the app to your workspace to finish.</p>
      {add}
      <Disclosure summary="Change the keys">{steps}</Disclosure>
    </div>
  );
}

const ENTRA = "https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade";
const AZURE_BOT = "https://portal.azure.com/#create/Microsoft.AzureBot";

export function TeamsSetup({ c, onSaved }: { c: TeamsConnection; onSaved: () => Promise<void> }) {
  return (
    <div className="min-w-0 px-4 py-4" data-testid="teams-setup">
      <Steps>
        <Step n={1} title="Register an app in Microsoft Entra">
          <p>
            Open <Out href={ENTRA}>App registrations</Out>, choose New registration and name it CoderHelm. Pick accounts in this organization only. Under Redirect URI choose Web and
            paste this address.
          </p>
          <Address label="Redirect URI" value={c.redirect_url} />
          <p>Then add a client secret under Certificates &amp; secrets and copy its Value.</p>
        </Step>
        <Step n={2} title="Create the bot in Azure">
          <p>
            Create an <Out href={AZURE_BOT}>Azure Bot</Out> with type Single Tenant and the app you just registered. In its Configuration, paste this address. Under Channels, add
            Microsoft Teams.
          </p>
          <Address label="Messaging endpoint" value={c.messages_url} />
        </Step>
        <Step n={3} title="Copy its keys here">
          <p>CoderHelm tries them with Microsoft before it saves them. The secret is never shown again.</p>
          <KeysForm
            platform="teams"
            start={{ app_id: c.app_id ?? "", tenant_id: c.tenant_id ?? "" }}
            label="Connect"
            onSaved={onSaved}
            fields={[
              { key: "app_id", label: "Application (client) ID", helper: "On the app registration's Overview page." },
              { key: "tenant_id", label: "Directory (tenant) ID", helper: "On the same page." },
              { key: "client_secret", label: "Client secret", helper: "The secret's Value, not its Secret ID.", secret: true },
            ]}
          />
        </Step>
      </Steps>
    </div>
  );
}

/** The last step in Teams: the package an admin uploads, and where it is now. */
export function TeamsPackage({ teams }: { teams: string[] }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid="teams-package">
      <div className="min-w-0 text-sm">
        <p className="font-medium text-fg">{teams.length ? "Added to teams" : "Add it to a team"}</p>
        <p className="mt-0.5 max-w-prose text-fg-muted [overflow-wrap:anywhere]">
          {teams.length ? teams.join(", ") : "Download the app, then in Teams choose Apps, Manage your apps, Upload an app, and add it to a team."}
        </p>
      </div>
      <a href={chatAppsApi.packageUrl()} download="coderhelm-teams.zip" className={`${buttonClass(teams.length ? "secondary" : "primary", "sm")} shrink-0 self-start sm:self-auto`}>
        Download the app
      </a>
    </div>
  );
}
