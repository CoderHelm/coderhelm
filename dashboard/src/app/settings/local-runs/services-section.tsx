"use client";

// Settings, Local runs, Docker: whether people may let the runner start their
// repo's services for tests, from which registries, within which bounds, and
// whether a CI reproduction runs in the job's own container. Docker belongs to
// the runner, never to Claude: the runner checks each compose file from the
// server's copy first and refuses anything on the "Never allowed" list. On
// unless an admin turns it off.

import { useState } from "react";
import { XIcon } from "@/components/icons";
import { Ico } from "@/components/local/parts";
import { Select } from "@/components/select";
import { SettingsRow, SettingsSection, Switch } from "@/components/settings";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import { OffMark } from "@/components/local/off-mark";
import { ENGINE_WORD, SERVICES_DEFAULTS, offRecord, registryWord, type Engine, type ServicesPolicy, type TurnedOff } from "@/lib/local-runs";

/** What the runner refuses in any compose file, whatever the settings. */
export const NEVER_ALLOWED = "Host folders, privileged mode, host network, the Docker socket, added capabilities, devices, and any setting CoderHelm doesn't know";

const ENGINES: Engine[] = ["docker_desktop", "colima", "orbstack", "podman", "docker_engine"];

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 border-l-2 border-line pl-4 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-fg-muted">{k}</dt>
          <dd className="min-w-0 text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const pattern = /^[a-z0-9][a-z0-9._:/-]*(\/?\*)?$/i;

function Registries({ values, onChange }: { values: string[]; onChange: (v: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const [bad, setBad] = useState(false);
  const add = () => {
    const v = draft.trim().toLowerCase();
    if (!v || values.includes(v)) return;
    if (!pattern.test(v) || v.includes("://")) {
      setBad(true);
      return;
    }
    onChange([...values, v]);
    setDraft("");
    setBad(false);
  };
  return (
    <div className="space-y-2" data-testid="services-registries">
      <p className="text-sm font-medium text-fg">Registries</p>
      <p className="max-w-prose text-xs text-fg-muted">Images come only from these. Written as docker.io/library/* (Docker Hub official images) or ghcr.io/acme/*.</p>
      <div className="flex flex-wrap gap-2">
        {values.length === 0 && <span className="text-sm text-fg-muted">None: no image can be pulled</span>}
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
          aria-label="Add a registry"
          aria-invalid={bad || undefined}
          value={draft}
          placeholder="ghcr.io/acme/*"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          className={`${inputClass} min-w-0 flex-1 font-mono`}
        />
        <button type="button" onClick={add} className={buttonClass("secondary", "md")}>Add</button>
      </div>
      {bad && <p className="text-xs text-bad">Write a registry and path, like ghcr.io/acme/*.</p>}
    </div>
  );
}

const nums = (from: number, to: number, step = 1) => {
  const out: string[] = [];
  for (let n = from; n <= to; n += step) out.push(String(n));
  return out;
};

export function LocalServicesSection({
  value,
  edit,
  dirty,
  onChange,
  turnedOff,
}: {
  value: ServicesPolicy | undefined;
  edit: boolean;
  dirty: boolean;
  onChange: (next: ServicesPolicy) => void;
  /** Who turned each capability off (the policy's `turned_off`). */
  turnedOff?: TurnedOff[];
}) {
  const v: ServicesPolicy = { ...SERVICES_DEFAULTS, ...(value ?? {}) };
  const set = (patch: Partial<ServicesPolicy>) => onChange({ ...v, ...patch });
  const most = `${v.max_cpus} CPUs, ${v.max_memory_gb} GB memory, ${v.max_disk_gb} GB disk, ${v.max_minutes} minutes`;
  return (
    <SettingsSection id="docker" title="Docker">
      <SettingsRow
        layout="toggle"
        label="Local services with Docker"
        help="People may let the runner start their repo's compose services for tests."
        unsaved={dirty}
        testId="services-on"
        marks={<OffMark off={offRecord(turnedOff, "services", v.on)} testId="services-on-off" />}
        control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={v.on} disabled={!edit} onChange={(on) => set({ on })} />}
      >
        <Facts
          rows={[
            ["Registries", v.registries.map(registryWord).join(", ") || "None"],
            ["Most per round", most],
            ["Never allowed", NEVER_ALLOWED],
          ]}
        />
        {edit && v.on && (
          <div className="space-y-4" data-testid="services-edit">
            <Registries values={v.registries} onChange={(registries) => set({ registries })} />
            <div className="space-y-2">
              <p className="text-sm font-medium text-fg">Most per round</p>
              <div className="flex flex-wrap gap-2">
                <Select aria-label="CPUs" value={String(v.max_cpus)} onChange={(n) => set({ max_cpus: Number(n) })} options={nums(1, 16).map((n) => ({ value: n, label: `${n} CPU${n === "1" ? "" : "s"}` }))} />
                <Select aria-label="Memory" value={String(v.max_memory_gb)} onChange={(n) => set({ max_memory_gb: Number(n) })} options={nums(1, 32).map((n) => ({ value: n, label: `${n} GB memory` }))} />
                <Select aria-label="Disk" value={String(v.max_disk_gb)} onChange={(n) => set({ max_disk_gb: Number(n) })} options={["5", "10", "20", "30", "50", "100"].map((n) => ({ value: n, label: `${n} GB disk` }))} />
                <Select aria-label="Minutes" value={String(v.max_minutes)} onChange={(n) => set({ max_minutes: Number(n) })} options={["5", "10", "15", "30", "45", "60", "90", "120"].map((n) => ({ value: n, label: `${n} minutes` }))} />
              </div>
            </div>
            <fieldset className="space-y-2" data-testid="services-engines">
              <legend className="text-sm font-medium text-fg">Engines people may use</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {ENGINES.map((e) => (
                  <label key={e} className="flex items-center gap-2 text-sm text-fg">
                    <input
                      type="checkbox"
                      checked={v.engines.includes(e)}
                      onChange={(ev) => set({ engines: ev.target.checked ? [...v.engines, e] : v.engines.filter((x) => x !== e) })}
                      className={`h-4 w-4 accent-accent-solid ${focusRing}`}
                    />
                    {ENGINE_WORD[e]}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        )}
      </SettingsRow>
      <SettingsRow
        layout="toggle"
        label="Build images from the repo's Dockerfiles"
        help="Builds run any code in the repo's Dockerfile. Off keeps services to pulled images."
        unsaved={dirty}
        testId="services-builds"
        marks={<OffMark off={offRecord(turnedOff, "service_builds", v.builds)} testId="services-builds-off" />}
        control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={v.builds} disabled={!edit || !v.on} onChange={(builds) => set({ builds })} />}
      />
      <SettingsRow
        layout="toggle"
        label="Only engines that can't see people's files"
        help="A Colima profile that mounts only the runner's folder, or Docker Desktop with Enhanced Container Isolation. Other engines share the person's home folder with containers."
        unsaved={dirty}
        testId="services-isolated"
        control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={v.require_isolated_engine} disabled={!edit || !v.on} onChange={(require_isolated_engine) => set({ require_isolated_engine })} />}
      />
    </SettingsSection>
  );
}

/** "Run job steps in the job's own container" (under CI on machines): a CI reproduction runs the failing step in the image the workflow pins. Needs local services on. */
export function JobContainerRow({ value, edit, dirty, onChange, turnedOff }: { value: ServicesPolicy | undefined; edit: boolean; dirty: boolean; onChange: (next: ServicesPolicy) => void; turnedOff?: TurnedOff[] }) {
  const v: ServicesPolicy = { ...SERVICES_DEFAULTS, ...(value ?? {}) };
  return (
    <SettingsRow
      layout="toggle"
      label="Run job steps in the job's own container"
      help="Needs Docker on the machine. Images pinned by the workflow only."
      unsaved={dirty}
      testId="services-job-container"
      marks={<OffMark off={offRecord(turnedOff, "job_container", v.job_container)} testId="services-job-container-off" />}
      control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={v.job_container} disabled={!edit || !v.on} onChange={(job_container) => onChange({ ...v, job_container })} />}
    />
  );
}
