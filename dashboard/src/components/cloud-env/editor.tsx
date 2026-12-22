"use client";

// The list a person edits. Rows keep what was typed as typed; `toEnv` turns
// them into what is saved.

import type { ReactNode } from "react";
import { Field } from "@/components/settings/field";
import { Select } from "@/components/select";
import { buttonClass, inputClass, monoInputClass } from "@/components/ui";
import { SectionHeading, cardClass } from "@/components/page";
import { SERVICE_NAMES, SIZES, languages, type CloudEnv, type EnvService, type EnvSize, type EnvStep, type ServiceKind } from "@/lib/cloud-env";

export interface Draft {
  tools: { name: string; version: string }[];
  packages: string;
  services: EnvService[];
  steps: EnvStep[];
  env: { name: string; value: string }[];
  size: EnvSize | "";
  checks: string[];
}

export const toDraft = (e: CloudEnv): Draft => ({
  tools: Object.entries(e.tools).map(([name, version]) => ({ name, version })),
  packages: e.packages.join(" "),
  services: e.services,
  steps: e.steps,
  env: Object.entries(e.env).map(([name, value]) => ({ name, value })),
  size: e.size ?? "",
  checks: e.checks,
});

export const toEnv = (d: Draft): CloudEnv => ({
  tools: Object.fromEntries(d.tools.filter((t) => t.version.trim()).map((t) => [t.name, t.version.trim()])),
  packages: d.packages.split(/[\s,]+/).filter(Boolean),
  services: d.services,
  steps: d.steps.filter((s) => s.name.trim() || s.run.trim()).map((s) => ({ ...s, name: s.name.trim(), dir: s.dir.trim() })),
  env: Object.fromEntries(d.env.filter((v) => v.name.trim()).map((v) => [v.name.trim(), v.value])),
  size: d.size || null,
  checks: d.checks.filter((c) => c.trim()),
});

const at = <T,>(list: T[], i: number, change: Partial<T>) => list.map((x, j) => (j === i ? { ...x, ...change } : x));
const without = <T,>(list: T[], i: number) => list.filter((_, j) => j !== i);

function Part({ title, help, children, onAdd, add, first }: { title: string; help: string; children?: ReactNode; onAdd?: () => void; add?: string; first?: boolean }) {
  return (
    <div className={first ? "" : "border-t border-line pt-4"}>
      <SectionHeading level={3}>{title}</SectionHeading>
      <p className="mt-0.5 max-w-prose text-xs text-fg-muted">{help}</p>
      <div className="mt-3 space-y-3">
        {children}
        {onAdd && (
          <button type="button" onClick={onAdd} className={buttonClass("secondary", "sm")}>
            {add}
          </button>
        )}
      </div>
    </div>
  );
}

function Remove({ what, onClick }: { what: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Remove ${what}`} className={`${buttonClass("ghost", "sm")} max-sm:justify-self-end`}>
      Remove
    </button>
  );
}

const plain = { autoComplete: "off", spellCheck: false } as const;

export function EnvEditor({ draft, onChange, secrets }: { draft: Draft; onChange: (d: Draft) => void; secrets: string[] }) {
  const set = (change: Partial<Draft>) => onChange({ ...draft, ...change });
  const freeLanguage = languages.find((l) => !draft.tools.some((t) => t.name === l.value));
  const freeService = (Object.keys(SERVICE_NAMES) as ServiceKind[]).find((k) => !draft.services.some((s) => s.kind === k));
  return (
    <div className={`${cardClass} space-y-4`} data-testid="cloud-env-editor">
      <Part
        first
        title="Language versions"
        help="Leave out what the usual machine already has."
        add="Add a language"
        onAdd={freeLanguage ? () => set({ tools: [...draft.tools, { name: freeLanguage.value, version: "" }] }) : undefined}
      >
        {draft.tools.map((t, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Language"
              className="w-28 sm:w-36"
              value={t.name}
              onChange={(name) => set({ tools: at(draft.tools, i, { name }) })}
              options={languages.filter((l) => l.value === t.name || !draft.tools.some((x) => x.name === l.value))}
            />
            <input {...plain} aria-label={`${t.name} version`} className={`${inputClass} max-w-20 sm:max-w-36`} placeholder="22" value={t.version} onChange={(e) => set({ tools: at(draft.tools, i, { version: e.target.value }) })} />
            <Remove what={t.name} onClick={() => set({ tools: without(draft.tools, i) })} />
          </div>
        ))}
      </Part>

      <Part
        title="Services"
        help="Each runs beside every command, on this machine only. Its data is the data your setup steps left in it."
        add="Add a service"
        onAdd={freeService ? () => set({ services: [...draft.services, { kind: freeService, version: "", user: "", password: "", database: "", host: "", port: 0 }] }) : undefined}
      >
        {draft.services.map((s, i) => (
          <div key={i} className="rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Select
                aria-label="Service"
                className="w-36"
                value={s.kind}
                onChange={(kind) => set({ services: at(draft.services, i, { kind, version: "" }) })}
                options={(Object.keys(SERVICE_NAMES) as ServiceKind[]).filter((k) => k === s.kind || !draft.services.some((x) => x.kind === k)).map((value) => ({ value, label: SERVICE_NAMES[value] }))}
              />
              <Remove what={SERVICE_NAMES[s.kind]} onClick={() => set({ services: without(draft.services, i) })} />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {s.kind === "postgres" && <Field {...plain} label="Version" placeholder="16" value={s.version} onChange={(e) => set({ services: at(draft.services, i, { version: e.target.value }) })} />}
              {s.kind !== "redis" && (
                <>
                  <Field {...plain} label="Database" value={s.database} onChange={(e) => set({ services: at(draft.services, i, { database: e.target.value }) })} />
                  <Field {...plain} label="User" value={s.user} onChange={(e) => set({ services: at(draft.services, i, { user: e.target.value }) })} />
                  <Field {...plain} label="Password" help="For this throwaway database only." value={s.password} onChange={(e) => set({ services: at(draft.services, i, { password: e.target.value }) })} />
                </>
              )}
              <Field {...plain} label="Host name" help="When your settings don't say localhost." placeholder="localhost" value={s.host} onChange={(e) => set({ services: at(draft.services, i, { host: e.target.value }) })} />
            </div>
          </div>
        ))}
      </Part>

      <Part title="System packages" help="Ubuntu package names, separated by spaces.">
        <input {...plain} aria-label="System packages" className={monoInputClass} placeholder="libpq-dev imagemagick" value={draft.packages} onChange={(e) => set({ packages: e.target.value })} />
      </Part>

      <Part
        title="Setup steps"
        help="Run once, in order, on your default branch. What they leave behind is kept for every run."
        add="Add a step"
        onAdd={() => set({ steps: [...draft.steps, { name: "", run: "", dir: "", secrets: [] }] })}
      >
        {draft.steps.map((s, i) => (
          <div key={i} className="space-y-3 rounded-lg border border-line p-3" data-testid="cloud-env-step">
            <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <Field {...plain} label="Name" placeholder="Install packages" value={s.name} onChange={(e) => set({ steps: at(draft.steps, i, { name: e.target.value }) })} />
              <Field {...plain} label="Folder" placeholder="The repository's root" mono value={s.dir} onChange={(e) => set({ steps: at(draft.steps, i, { dir: e.target.value }) })} />
              <Remove what={s.name || `step ${i + 1}`} onClick={() => set({ steps: without(draft.steps, i) })} />
            </div>
            <Field {...plain} as="textarea" label="Command" mono rows={Math.min(8, s.run.split("\n").length + 1)} value={s.run} onChange={(e) => set({ steps: at(draft.steps, i, { run: e.target.value }) })} />
            {secrets.length > 0 && (
              <fieldset>
                <legend className="text-sm text-fg-secondary">Secrets this step gets</legend>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                  {secrets.map((n) => (
                    <label key={n} className="flex min-h-8 items-center gap-2 text-sm text-fg">
                      <input
                        type="checkbox"
                        checked={s.secrets.includes(n)}
                        onChange={(e) => set({ steps: at(draft.steps, i, { secrets: e.target.checked ? [...s.secrets, n] : s.secrets.filter((x) => x !== n) }) })}
                      />
                      <span className="font-mono text-xs">{n}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </div>
        ))}
      </Part>

      <Part title="Values" help="Plain settings every command sees, like NODE_ENV. Keep tokens and keys under Secrets." add="Add a value" onAdd={() => set({ env: [...draft.env, { name: "", value: "" }] })}>
        {draft.env.map((v, i) => (
          <div key={i} className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input {...plain} aria-label="Name" className={monoInputClass} placeholder="NODE_ENV" value={v.name} onChange={(e) => set({ env: at(draft.env, i, { name: e.target.value }) })} />
            <input {...plain} aria-label={`Value of ${v.name || "this setting"}`} className={monoInputClass} placeholder="test" value={v.value} onChange={(e) => set({ env: at(draft.env, i, { value: e.target.value }) })} />
            <Remove what={v.name || "this value"} onClick={() => set({ env: without(draft.env, i) })} />
          </div>
        ))}
      </Part>

      <Part title="Checks" help="Commands that show it works. CoderHelm runs them once on your default branch after each build." add="Add a check" onAdd={() => set({ checks: [...draft.checks, ""] })}>
        {draft.checks.map((c, i) => (
          <div key={i} className="flex items-start gap-2">
            <textarea {...plain} aria-label={`Check ${i + 1}`} className={monoInputClass} rows={Math.min(6, c.split("\n").length)} placeholder="npm test" value={c} onChange={(e) => set({ checks: draft.checks.map((x, j) => (j === i ? e.target.value : x)) })} />
            <Remove what={`check ${i + 1}`} onClick={() => set({ checks: without(draft.checks, i) })} />
          </div>
        ))}
      </Part>

      <Part title="Machine size" help="A larger one costs more for every minute it runs.">
        <Select
          aria-label="Machine size"
          className="w-full sm:w-72"
          value={draft.size}
          onChange={(size) => set({ size })}
          options={[{ value: "" as const, label: "The usual one (medium)" }, ...SIZES]}
        />
      </Part>
    </div>
  );
}
