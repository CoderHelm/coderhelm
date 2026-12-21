"use client";

// Your machine, Settings, App proof: what UI proof of mobile and desktop
// apps needs on this Mac (Xcode and an iOS simulator, the Android emulator,
// Maestro, the EAS CLI), each as the runner found it, with what it is for
// and the command that installs what is missing. Read only: CoderHelm never
// installs these. Absent until the runner reports them.

import { Code, SettingsSection } from "@/components/settings";
import { Chip } from "@/components/list";
import type { AppProofCheck, Machine } from "@/lib/local-runs";

/** One line on what this Mac can prove, for the section's description. */
export function appProofLine(checks: AppProofCheck[], machineWord: string): string {
  const ok = (k: string) => checks.find((c) => c.key === k)?.ok ?? false;
  const can = [ok("ios") && ok("maestro") ? "iOS" : "", ok("android") && ok("maestro") ? "Android" : ""].filter(Boolean);
  if (can.length === 0) return `This ${machineWord} can't click through mobile apps yet. Electron apps work as they are. App tickets go to a Mac that can, when you have one.`;
  return `This ${machineWord} clicks through ${can.join(" and ")} apps on a new simulator or emulator, deleted afterwards. App tickets come here first.`;
}

export function AppProofSection({ machine, machineWord }: { machine: Machine; machineWord: string }) {
  const checks = machine.app_proof ?? [];
  if (checks.length === 0) return null;
  return (
    <SettingsSection id="app-proof" title="App proof" description={appProofLine(checks, machineWord)}>
      <ul className="divide-y divide-line" data-testid="app-proof-checks">
        {checks.map((c) => (
          <li key={c.key} className="min-w-0 px-4 py-3" data-testid="app-proof-check" data-ok={c.ok ? "yes" : "no"}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-fg">{c.name}</p>
              <Chip tone={c.ok ? "success" : c.key === "eas" ? "neutral" : "waiting"}>{c.ok ? "Ready" : c.key === "eas" ? "Optional" : "Missing"}</Chip>
            </div>
            <p className="mt-0.5 max-w-prose text-sm text-fg-muted [overflow-wrap:anywhere]">
              {c.ok ? `${c.detail}. ` : c.detail.startsWith("Missing: ") ? `${c.detail}. ` : ""}
              {c.for_what}.
            </p>
            {!c.ok && c.fix && (
              <p className="mt-1 text-sm text-fg-secondary">
                <Code>{c.fix}</Code>
              </p>
            )}
          </li>
        ))}
      </ul>
    </SettingsSection>
  );
}
