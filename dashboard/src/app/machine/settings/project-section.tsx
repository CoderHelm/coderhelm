"use client";

// "How this repo runs on your machine": per repo, the person's own clone,
// the gitignored local files brought along (names only), the setup
// command, the checks, the working folder, the shell and a free port.
// Everything comes pre-filled from what the runner found; the person
// confirms or edits, then saves. Until they save, runs use CoderHelm's
// own copy as before. Checks and the setup command are saved into the
// machine's allowed commands, the one list every command passes, and run
// only when the team's list allows them too.

import { useEffect, useMemo, useState } from "react";
import { Callout } from "@/components/callout";
import { Select } from "@/components/select";
import { SettingsRow, Switch } from "@/components/settings";
import { Code } from "@/components/settings/code";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import type { AllowableCommand, Machine, PersonSettings } from "@/lib/local-runs";
import { current, isOn, kindWord, shellLine, size, teamAllows, withCommand, type ProjectFound, type RepoProject } from "@/lib/projects";

export function ProjectSection({
  machine,
  settings: s,
  allowable,
  repos,
  saving,
  onSave,
}: {
  machine: Machine;
  settings: PersonSettings;
  allowable: AllowableCommand[];
  repos: string[];
  saving: boolean;
  onSave: (next: PersonSettings, what: string) => void;
}) {
  const [repo, setRepo] = useState<string>(() => s.repos.find((r) => repos.includes(r)) ?? repos[0] ?? "");
  const found: ProjectFound | undefined = machine.projects?.repos.find((r) => r.repo.toLowerCase() === repo.toLowerCase());
  const saved: RepoProject | undefined = s.projects?.[machine.device_id]?.[repo];
  const base = useMemo(() => current(found, saved), [found, saved]);
  const [draft, setDraft] = useState<RepoProject>(base);
  useEffect(() => setDraft(base), [base]);
  const mine = s.allowed_commands?.[machine.device_id] ?? [];
  const [checks, setChecks] = useState<string[]>([]);
  const detectedChecks = found?.checks ?? [];
  const detectedKey = JSON.stringify(detectedChecks);
  const mineKey = JSON.stringify(mine);
  const checksBase = useMemo(
    () => (saved?.confirmed ? detectedChecks.filter((c) => isOn(mine, repo, c)) : detectedChecks),
    // The lists are compared by value: a fresh array with the same commands is no change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saved?.confirmed, repo, detectedKey, mineKey],
  );
  useEffect(() => setChecks(checksBase), [checksBase]);
  const verb = machine.os === "macos" ? "Mac" : "machine";
  const confirmed = !!saved?.confirmed;
  const changed = !confirmed || JSON.stringify(draft) !== JSON.stringify(base) || JSON.stringify(checks) !== JSON.stringify(checksBase);
  const patch = (p: Partial<RepoProject>) => setDraft((d) => ({ ...d, ...p }));

  const save = () => {
    let allowed = mine;
    for (const c of detectedChecks) allowed = withCommand(allowed, repo, c, checks.includes(c), found?.from?.includes("package.json") ? "Found in package.json" : "Found in the repo");
    if (draft.setup) allowed = withCommand(allowed, repo, draft.setup, true, "This repo's setup");
    const next: PersonSettings = {
      ...s,
      projects: { ...(s.projects ?? {}), [machine.device_id]: { ...(s.projects?.[machine.device_id] ?? {}), [repo]: { ...draft, confirmed: true } } },
      allowed_commands: { ...(s.allowed_commands ?? {}), [machine.device_id]: allowed },
    };
    onSave(next, `How ${repo} runs`);
  };

  const clones = found?.clones ?? [];
  const chosenClone = clones.find((c) => c.path === draft.clone);
  const cloneValue = draft.copy === "own_copy" || !draft.clone ? "__own" : draft.clone;
  const files = found?.files ?? [];
  const setupAllowed = !draft.setup || teamAllows(draft.setup, allowable, repo);

  return (
    <section id="project" aria-labelledby="project-heading" className="min-w-0 scroll-mt-6" data-testid="project-section">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="project-heading" className="text-sm font-semibold text-fg">How this repo runs on your {verb}</h2>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">Found by the runner from your own clone. Check it and save; until then runs use CoderHelm&rsquo;s own copy.</p>
        </div>
        {repos.length > 0 && (
          <div className="w-56 max-w-full">
            <Select aria-label="Repo" className="w-full" value={repo} onChange={(v) => setRepo(v)} options={repos.map((r) => ({ value: r, label: r }))} />
          </div>
        )}
      </div>

      <div className="mt-3 min-w-0 divide-y divide-line rounded-lg border border-line bg-surface">
        {!repo ? (
          <p className="px-4 py-4 text-sm text-fg-muted">Pick a repo for this {verb} first, under Repos.</p>
        ) : !found ? (
          <p className="px-4 py-4 text-sm text-fg-muted" data-testid="project-waiting">The runner looks for your clone of {repo} the next time it checks in, within 10 minutes. Only names are sent, never a file&rsquo;s contents.</p>
        ) : (
          <>
            {!confirmed && (
              <div className="px-4 py-4">
                <Callout variant="info" title={clones.length ? "Found on this " + verb + ". Check it and save." : `No clone of ${repo} found here`} live={false} testId="project-unconfirmed">
                  <p className="text-fg-secondary">
                    {clones.length
                      ? "Nothing is used until you save. Your branch, changes and files stay as they are; runs work in a new copy."
                      : `If it lives somewhere else, run coderhelm project scan in your terminal, or coderhelm project link ${repo} <folder>. Runs use CoderHelm's own copy meanwhile.`}
                  </p>
                </Callout>
              </div>
            )}

            <SettingsRow
              layout="stacked"
              label="Works in"
              help={cloneValue === "__own" ? "A fresh clone CoderHelm keeps, at the base branch. Nothing of yours is used." : "A new git worktree of your clone, at origin's base branch. It shares your clone's git objects, LFS files and settings; your branch and uncommitted changes are never touched."}
              testId="project-clone"
              control={(ids) => (
                <Select
                  id={ids.inputId}
                  aria-labelledby={ids.labelId}
                  className="w-full max-w-md"
                  value={cloneValue}
                  onChange={(v) => (v === "__own" ? patch({ copy: "own_copy" }) : patch({ copy: "your_clone", clone: v }))}
                  options={[
                    ...clones.filter((c) => !c.gone).map((c) => ({ value: c.path, label: `${c.path}${c.branch ? ` · on ${c.branch}` : ""}${c.uncommitted ? ` · ${c.uncommitted} uncommitted` : ""}` })),
                    { value: "__own", label: "CoderHelm's own copy" },
                  ]}
                />
              )}
            >
              {chosenClone?.protected && cloneValue !== "__own" && (
                <Callout variant="warning" title="macOS asks first" live={false} testId="project-protected">
                  <p className="text-fg-secondary">This clone is in a folder macOS guards. The first run asks to let CoderHelm read it; allow it, or the run uses CoderHelm&rsquo;s own copy.</p>
                </Callout>
              )}
              {clones.some((c) => c.gone) && <p className="text-xs text-fg-muted">{clones.filter((c) => c.gone).map((c) => c.path).join(", ")}: not there any more, or another repo now.</p>}
            </SettingsRow>

            <SettingsRow
              layout="stacked"
              label="Local files brought along"
              help="Copied from your clone into the run's copy. They never leave this machine and are never uploaded. Claude can't read them; the app's own commands can."
              testId="project-files"
              control={() => null}
            >
              {files.length === 0 ? (
                <p className="text-sm text-fg-muted">No gitignored local files found in your clone.</p>
              ) : (
                <ul className="space-y-2">
                  {files.map((f) => {
                    const on = !!draft.files?.includes(f.path);
                    return (
                      <li key={f.path}>
                        <label className={`flex items-start gap-3 text-sm ${f.too_big ? "text-fg-muted" : "text-fg"}`}>
                          <input
                            type="checkbox"
                            className={`mt-0.5 h-4 w-4 accent-accent-solid ${focusRing}`}
                            checked={on && !f.too_big}
                            disabled={f.too_big || saving || cloneValue === "__own" && !draft.clone}
                            onChange={(e) => patch({ files: e.target.checked ? [...(draft.files ?? []), f.path] : (draft.files ?? []).filter((x) => x !== f.path) })}
                          />
                          <span className="min-w-0">
                            <Code className="[overflow-wrap:anywhere]">{f.path}</Code>
                            <span className="ml-2 text-xs text-fg-muted">{kindWord(f.kind)} · {size(f.bytes)}{f.too_big ? " · too big to bring" : ""}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </SettingsRow>

            <SettingsRow
              layout="stacked"
              label="Setup"
              help="Runs once in the run's copy before Claude starts, as you, with your shell. Leave it empty for none."
              testId="project-setup"
              control={(ids) => (
                <input
                  id={ids.inputId}
                  aria-labelledby={ids.labelId}
                  className={`${inputClass} w-full max-w-md`}
                  value={draft.setup ?? ""}
                  placeholder={found.setup[0] ?? "pnpm install"}
                  maxLength={200}
                  onChange={(e) => patch({ setup: e.target.value })}
                />
              )}
            >
              {found.setup.some((c) => c !== draft.setup) && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-fg-muted">Also found:</span>
                  {found.setup.filter((c) => c !== draft.setup).map((c) => (
                    <button key={c} type="button" onClick={() => patch({ setup: c })} className={buttonClass("secondary", "sm")}>{c}</button>
                  ))}
                </div>
              )}
              {!setupAllowed && <p className="text-xs text-warn" data-testid="project-setup-team">Your team hasn&rsquo;t allowed this command yet, so setup won&rsquo;t run until an admin adds it in Settings, Local runs.</p>}
            </SettingsRow>

            <SettingsRow
              layout="stacked"
              label="Checks"
              help="Tests and lint the run uses to check its work, through the runner. Saved to your allowed commands for this machine."
              testId="project-checks"
              control={() => null}
            >
              {detectedChecks.length === 0 ? (
                <p className="text-sm text-fg-muted">No test or lint commands found in the repo.</p>
              ) : (
                <ul className="space-y-2">
                  {detectedChecks.map((c) => {
                    const ok = teamAllows(c, allowable, repo);
                    return (
                      <li key={c}>
                        <label className="flex items-start gap-3 text-sm text-fg">
                          <input type="checkbox" className={`mt-0.5 h-4 w-4 accent-accent-solid ${focusRing}`} checked={checks.includes(c)} disabled={saving} onChange={(e) => setChecks(e.target.checked ? [...checks, c] : checks.filter((x) => x !== c))} />
                          <span className="min-w-0">
                            <Code>{c}</Code>
                            {(c.startsWith("git hook run") || !ok) && (
                              <span className="ml-2 text-xs text-fg-muted">
                                {[c.startsWith("git hook run") ? `your ${found.hooks} hooks, in the sandbox` : "", !ok ? "waiting for your team to allow it" : ""].filter(Boolean).join(" · ")}
                              </span>
                            )}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </SettingsRow>

            {found.workdirs.length > 0 && (
              <SettingsRow
                layout="stacked"
                label="Working folder"
                help="In a monorepo, the package runs work in. Checks run from there; setup runs at the root."
                testId="project-workdir"
                control={(ids) => (
                  <Select id={ids.inputId} aria-labelledby={ids.labelId} className="w-full max-w-md" value={draft.workdir || "__root"} onChange={(v) => patch({ workdir: v === "__root" ? "" : v })} options={[{ value: "__root", label: "The repo's root" }, ...found.workdirs.map((w) => ({ value: w, label: w }))]} />
                )}
              />
            )}

            <SettingsRow
              layout="toggle"
              label="Use my login shell"
              help={`${found.shell.ok === false && draft.shell !== "runner" ? "" : `${shellLine(found.shell, draft.shell)}. `}Only PATH and your version managers' folders are used, never other variables.`}
              testId="project-shell"
              control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={draft.shell !== "runner"} disabled={saving} onChange={(v) => patch({ shell: v ? "login" : "runner" })} />}
            >
              {found.shell.ok === false && found.shell.note && <p className="text-xs text-warn" data-testid="project-shell-note">{found.shell.note} Runs use the runner&rsquo;s PATH until it answers.</p>}
            </SettingsRow>

            <SettingsRow
              layout="toggle"
              label={`Give each run its own port in ${draft.port_var || found.port_var || "PORT"}`}
              help={
                found.ports.length
                  ? `This repo uses ${found.ports.map((p) => `${p.port} (${p.from}${p.in_use ? ", in use now" : ""})`).join(", ")}. Runs check against services already running here on localhost; their own server gets a free port so it never meets yours.`
                  : "Runs check against services already running here on localhost. A server a run starts gets a free port, so it never meets yours."
              }
              testId="project-port"
              control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={!!draft.port_var} disabled={saving} onChange={(v) => patch({ port_var: v ? found.port_var || "PORT" : "" })} />}
            />

            {(found.encrypted || (found.case_clashes ?? 0) > 0 || chosenClone?.submodules || chosenClone?.lfs) && (
              <div className="px-4 py-4 text-sm text-fg-secondary" data-testid="project-notes">
                <ul className="list-disc space-y-1 pl-5">
                  {chosenClone?.submodules && <li>Submodules are fetched by the runner with your own git access, before Claude starts.</li>}
                  {chosenClone?.lfs && <li>Git LFS files come from your clone, or are fetched with your git access.</li>}
                  {found.encrypted === "sops" && <li>sops files stay encrypted. Claude never gets your keys.</li>}
                  {found.encrypted && found.encrypted !== "sops" && <li>{found.encrypted} files open only in a worktree of your clone, where your key already is.</li>}
                  {(found.case_clashes ?? 0) > 0 && <li>{found.case_clashes} file names differ only by case; a {verb} keeps one of each pair.</li>}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <p className="text-xs text-fg-muted" data-testid="project-disk">
                {machine.projects?.copies ?? 0} run cop{(machine.projects?.copies ?? 0) === 1 ? "y" : "ies"} here, {machine.projects?.disk_mb ?? 0} MB with CoderHelm&rsquo;s own clones. Old copies go after a day, or now with coderhelm project clean.
              </p>
              <button type="button" className={buttonClass("primary", "sm")} disabled={saving || !changed} onClick={save} data-testid="project-save">
                {confirmed ? "Save changes" : "Save"}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
