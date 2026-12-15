"use client";

// Settings, Local runs, "People's own setup": whether people may let runs
// use parts of their own Claude setup, which kinds, which MCP servers, and
// which company-network hosts. Off until an admin turns it on. Only tools
// marked read only are ever offered; hooks, credentials and shell profiles
// never are.

import { useState } from "react";
import { XIcon } from "@/components/icons";
import { Ico } from "@/components/local/parts";
import { SettingsRow, SettingsSection, Switch } from "@/components/settings";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import { hostPatternOk, serverNameOk, SETUP_POLICY_DEFAULT, type SetupKind, type SetupPolicy } from "@/lib/own-setup";

const KINDS: { value: SetupKind; label: string }[] = [
  { value: "skills", label: "Skills" },
  { value: "agents", label: "Helper agents" },
  { value: "mcp", label: "MCP tools, read only" },
  { value: "claude_md", label: "Their CLAUDE.md" },
  { value: "toolchains", label: "Toolchain installs (mise)" },
  { value: "memory", label: "Auto memory, read only" },
];

export function OwnSetupAdmin({ value, edit, dirty, onChange }: { value: SetupPolicy | undefined; edit: boolean; dirty: boolean; onChange: (v: SetupPolicy) => void }) {
  const p = { ...SETUP_POLICY_DEFAULT, ...(value ?? {}) };
  return (
    <SettingsSection id="own-setup" title="People's own setup">
      <SettingsRow
        layout="toggle"
        label="People may use parts of their own Claude setup"
        help="Skills, helper agents and read-only MCP tools they pick, per repo. Hooks, credentials and shell profiles never."
        unsaved={dirty}
        testId="admin-own-setup"
        control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={p.on} disabled={!edit} onChange={(v) => onChange({ ...p, on: v })} />}
      >
        {p.on ? (
          <div className="space-y-4">
            <fieldset className="min-w-0">
              <legend className="text-xs font-medium text-fg-muted">What people may pick</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {KINDS.map((k) => (
                  <label key={k.value} className="flex items-center gap-2 text-sm text-fg">
                    <input
                      type="checkbox"
                      disabled={!edit}
                      checked={p.kinds.includes(k.value)}
                      onChange={(e) => onChange({ ...p, kinds: e.target.checked ? [...new Set([...p.kinds, k.value])] : p.kinds.filter((x) => x !== k.value) })}
                      className={`h-4 w-4 accent-accent-solid ${focusRing}`}
                    />
                    {k.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <Words
              label="MCP servers"
              help="Only tools marked read only, and only servers on this list."
              values={p.mcp_servers}
              placeholder="postgres-dev"
              empty="None: people can't use their own MCP servers."
              ok={serverNameOk}
              bad="Use the server's name as Claude Code shows it: letters, digits, - and _."
              edit={edit}
              testId="admin-own-mcp"
              onChange={(v) => onChange({ ...p, mcp_servers: v })}
            />
            <Words
              label="Private hosts"
              help="Hosts on your company network a person may let runs reach. People can't add their own."
              values={p.private_hosts}
              placeholder="*.dev.acme.internal"
              empty="None: runs reach only package registries and GitHub."
              ok={hostPatternOk}
              bad="A host name, or *. and a domain, as *.dev.acme.internal."
              edit={edit}
              testId="admin-own-hosts"
              onChange={(v) => onChange({ ...p, private_hosts: v })}
            />
          </div>
        ) : null}
      </SettingsRow>
    </SettingsSection>
  );
}

function Words({ label, help, values, placeholder, empty, ok, bad, edit, testId, onChange }: { label: string; help: string; values: string[]; placeholder: string; empty: string; ok: (v: string) => boolean; bad: string; edit: boolean; testId: string; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState("");
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    if (!ok(v)) {
      setProblem(bad);
      return;
    }
    if (!values.includes(v)) onChange([...values, v]);
    setDraft("");
    setProblem("");
  };
  return (
    <div className="min-w-0" data-testid={testId}>
      <p className="text-xs font-medium text-fg-muted">{label}</p>
      <p className="text-xs text-fg-muted">{help}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {values.length === 0 && <span className="text-sm text-fg-muted">{empty}</span>}
        {values.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-raised py-0.5 pl-2.5 pr-1 font-mono text-sm text-fg">
            {v}
            {edit && (
              <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className={`flex h-5 w-5 items-center justify-center rounded-full text-fg-muted hover:bg-hover hover:text-fg ${focusRing}`}>
                <Ico size="h-3 w-3"><XIcon /></Ico>
              </button>
            )}
          </span>
        ))}
      </div>
      {edit && (
        <div className="mt-2 flex max-w-md gap-2">
          <input
            aria-label={`Add to ${label}`}
            value={draft}
            placeholder={placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            className={`${inputClass} font-mono`}
          />
          <button type="button" onClick={add} className={`${buttonClass("secondary", "sm")} shrink-0 whitespace-nowrap`}>
            Add
          </button>
        </div>
      )}
      {problem && <p className="mt-1 text-xs text-bad" role="alert">{problem}</p>}
    </div>
  );
}
