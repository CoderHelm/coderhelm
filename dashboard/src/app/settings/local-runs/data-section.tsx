"use client";

// Settings, Local runs, Data: what runs on people's machines may read. The
// team's data sources, infra tools and connections go through CoderHelm with
// the team's own connections; people's own dev databases stay on their
// machine. Every switch is on unless an admin turns it off; the page says who
// turned one off, and when.

import { useEffect, useState } from "react";
import { Ico } from "@/components/local/parts";
import { XIcon } from "@/components/icons";
import { SettingsRow, SettingsSection, Switch } from "@/components/settings";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import { api, type DataSource } from "@/lib/api";
import { OffMark } from "@/components/local/off-mark";
import { DATA_DEFAULTS, offRecord, type DataPolicy, type TurnedOff } from "@/lib/local-runs";

const KIND_WORD: Record<string, string> = {
  database: "Postgres",
  logs: "CloudWatch",
  rest: "REST API",
  api: "GraphQL",
  search: "OpenSearch",
};

/** What a local run may read through CoderHelm: databases, logs and REST APIs. */
const LOCAL_KINDS = new Set(["database", "logs", "rest"]);

function sourceWord(s: DataSource) {
  const kind = s.kind === "database" && s.aws?.engine === "redshift" ? "Redshift" : KIND_WORD[s.kind] ?? s.kind;
  return `${s.name} (${kind})`;
}

/** How a never entry reads: a plain word is "Hosts with prod in the name". */
export function neverWords(list: string[]) {
  if (!list.length) return "Nothing";
  const words = list.filter((e) => /^[a-z0-9_-]+$/i.test(e));
  const rest = list.filter((e) => !/^[a-z0-9_-]+$/i.test(e));
  const parts = [];
  if (words.length) parts.push(`Hosts with ${words.join(" or ")} in the name`);
  if (rest.length) parts.push(rest.join(", "));
  return parts.join("; ");
}

export function LocalDataSection({
  value,
  turnedOff,
  edit,
  dirty,
  onChange,
}: {
  value: DataPolicy | undefined;
  /** Who turned each capability off (the policy's `turned_off`). */
  turnedOff?: TurnedOff[];
  edit: boolean;
  dirty: boolean;
  onChange: (next: DataPolicy) => void;
}) {
  const d: DataPolicy = { ...DATA_DEFAULTS, ...(value ?? {}) };
  const set = (patch: Partial<DataPolicy>) => onChange({ ...d, ...patch });
  const [sources, setSources] = useState<DataSource[] | null>(null);
  useEffect(() => {
    api
      .listDataSources()
      .then((r) => setSources(r.sources))
      .catch(() => setSources(null));
  }, []);
  const usable = (sources ?? []).filter((s) => s.enabled && s.status === "ready" && LOCAL_KINDS.has(s.kind));
  const chosen = d.sources.length ? usable.filter((s) => d.sources.includes(s.id)) : usable;

  return (
    <SettingsSection id="data" title="Data" description="What runs on people's machines may read. Every switch is on unless an admin turns it off. Reads go through CoderHelm with the team's read-only connections, and no secret reaches a machine.">
      <SettingsRow
        layout="toggle"
        label="Team data sources in local runs"
        help="Local runs may query the connected sources through CoderHelm, read only, with the same limits as cloud runs. No password reaches a machine."
        unsaved={dirty}
        testId="data-team-sources"
        marks={<OffMark off={offRecord(turnedOff, "team_sources", d.team_sources)} testId="data-team-sources-off" />}
        control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={d.team_sources} disabled={!edit} onChange={(v) => set({ team_sources: v })} />}
      >
        <Facts
          rows={[
            [
              "Sources",
              sources === null
                ? "The sources connected under Data sources"
                : chosen.length
                  ? chosen.map(sourceWord).join(", ")
                  : "None connected yet. Connect one under Data sources.",
            ],
            ["Each answer", "50 rows by default, 200 at most; hidden columns stay hidden"],
            ["Who", "People whose role may use data sources"],
          ]}
        />
        {edit && usable.length > 1 && (
          <fieldset className="space-y-2" data-testid="data-source-picks">
            <legend className="text-xs text-fg-muted">Which sources. None ticked: all of them.</legend>
            {usable.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm text-fg">
                <input
                  type="checkbox"
                  checked={d.sources.includes(s.id)}
                  onChange={(e) => set({ sources: e.target.checked ? [...d.sources, s.id] : d.sources.filter((x) => x !== s.id) })}
                  className={`h-4 w-4 accent-accent-solid ${focusRing}`}
                />
                {sourceWord(s)}
              </label>
            ))}
          </fieldset>
        )}
        <p className="max-w-prose text-sm text-fg-secondary" data-testid="data-plan-note">
          Rows a run reads reach Anthropic through that person&rsquo;s own Claude plan, not your team&rsquo;s Claude account. On a personal plan with model training on, they can be kept for 5 years. To keep them on an organization plan, allow only organization plans under Claude accounts.
        </p>
      </SettingsRow>

      <SettingsRow
        layout="toggle"
        label="People's own dev databases"
        help="People may connect their own read-only dev database on their machine. Results stay there; CoderHelm gets counts and column names."
        unsaved={dirty}
        testId="data-own-databases"
        marks={<OffMark off={offRecord(turnedOff, "own_databases", d.own_databases)} testId="data-own-databases-off" />}
        control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={d.own_databases} disabled={!edit} onChange={(v) => set({ own_databases: v })} />}
      >
        {edit ? (
          <div className="space-y-4">
            <HostList label="Hosts allowed" help="A name, *.a.suffix, an address or a range like 10.20.0.0/16. Checked on the machine after the name is looked up." values={d.allowed_hosts} placeholder="*.dev.acme.internal" onChange={(v) => set({ allowed_hosts: v })} testId="data-allowed-hosts" />
            <HostList label="Never" help="A word any part of the name contains, *.a.suffix, an address or a range. Wins over the allowed list." values={d.never_hosts} placeholder="prod" onChange={(v) => set({ never_hosts: v })} testId="data-never-hosts" />
          </div>
        ) : (
          <Facts
            rows={[
              ["Hosts allowed", d.allowed_hosts.join(", ") || "None"],
              ["Never", neverWords(d.never_hosts)],
            ]}
          />
        )}
      </SettingsRow>

      <SettingsRow
        layout="toggle"
        label="Infra tools in local runs"
        help="Local runs may look up your AWS resources, infra findings, alerts and log findings through CoderHelm. Read only."
        unsaved={dirty}
        testId="data-infra"
        marks={<OffMark off={offRecord(turnedOff, "infra_tools", d.infra_tools)} testId="data-infra-off" />}
        control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={d.infra_tools} disabled={!edit} onChange={(v) => set({ infra_tools: v })} />}
      />

      <SettingsRow
        layout="toggle"
        label="Team connections in local runs"
        help="Local runs may use the read tools of your team's connections through CoderHelm, signed in as your team. Tools that change things stay in the cloud, and any approval is answered here in CoderHelm."
        unsaved={dirty}
        testId="data-team-tools"
        marks={<OffMark off={offRecord(turnedOff, "team_tools", d.team_tools)} testId="data-team-tools-off" />}
        control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={d.team_tools} disabled={!edit} onChange={(v) => set({ team_tools: v })} />}
      />
    </SettingsSection>
  );
}

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-fg-muted">{k}</dt>
          <dd className="min-w-0 text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function HostList({ label, help, values, placeholder, onChange, testId }: { label: string; help: string; values: string[]; placeholder: string; onChange: (v: string[]) => void; testId: string }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim().toLowerCase();
    if (!v || values.includes(v)) return;
    onChange([...values, v]);
    setDraft("");
  };
  return (
    <div className="space-y-2" data-testid={testId}>
      <p className="text-sm font-medium text-fg">{label}</p>
      <p className="max-w-prose text-xs text-fg-muted">{help}</p>
      <div className="flex flex-wrap gap-2">
        {values.length === 0 && <span className="text-sm text-fg-muted">None</span>}
        {values.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-raised py-0.5 pl-2.5 pr-1 font-mono text-sm text-fg">
            {v}
            <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className={`flex h-5 w-5 items-center justify-center rounded-full text-fg-muted hover:bg-hover hover:text-fg ${focusRing}`}>
              <Ico size="h-3 w-3"><XIcon /></Ico>
            </button>
          </span>
        ))}
      </div>
      <div className="flex max-w-md gap-2">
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
    </div>
  );
}
