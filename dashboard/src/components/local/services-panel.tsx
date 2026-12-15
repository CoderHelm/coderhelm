"use client";

// The run page's "Local services" panel: what the round's services were,
// as the runner started them on the person's machine. Docker belongs to the
// runner, never to Claude: it checks the repo's compose file first, publishes
// ports on the machine only, and removes everything with its volumes when the
// round ends. Shown from the runner's own summary, never from Claude's words.

import type { ServiceUse, ServicesUsed } from "@/lib/local-runs";
import { servicesSource as sourceWords } from "@/lib/local-run-view";
import { Pill } from "./parts";

function statePill(s: ServiceUse) {
  switch (s.state) {
    case "healthy":
      return <Pill tone="success" label="Healthy" />;
    case "running":
      return <Pill tone="success" label="Running" />;
    case "starting":
      return <Pill tone="live" label="Starting" />;
    case "unhealthy":
      return <Pill tone="danger" label="Unhealthy" icon="warn" />;
    case "removed":
      return <Pill tone="muted" label="Removed" />;
    default:
      return <Pill tone="muted" label={s.state ? s.state[0].toUpperCase() + s.state.slice(1) : "Stopped"} />;
  }
}

function memory(s: ServiceUse) {
  const mb = s.memory_mb || s.peak_memory_mb;
  if (!mb) return "";
  return mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${mb} MB`;
}


export function ServicesPanel({ used, machine }: { used: ServicesUsed; machine: string }) {
  const l = used.limits;
  const limit = l ? `Limit ${l.cpus} CPU${l.cpus === 1 ? "" : "s"}, ${l.memory_gb} GB, ${l.disk_gb} GB disk` : "";
  const refused = used.state === "refused" || used.state === "unavailable";
  return (
    <section className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" aria-labelledby="svc-h" data-testid="local-services" data-state={used.state}>
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="svc-h" className="text-sm font-semibold text-fg">Local services</h2>
          {used.engine && <span className="min-w-0 text-xs text-fg-muted">{used.engine} on {machine}</span>}
        </div>
        {limit && !refused && <span className="text-xs text-fg-muted">{limit}</span>}
      </div>
      {refused ? (
        <p className="px-4 py-3 text-sm text-fg-secondary" data-testid="local-services-note">
          {used.note || "The services didn't start."} The round went on without them; tests that need them are noted as not run here.
        </p>
      ) : (
        <>
          {used.services.length > 0 && (
            <div className="min-w-0 overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-fg-muted">
                    <th scope="col" className="px-4 py-2 font-normal">Service</th>
                    <th scope="col" className="px-4 py-2 font-normal">Image</th>
                    <th scope="col" className="px-4 py-2 font-normal">State</th>
                    <th scope="col" className="px-4 py-2 font-normal">Port</th>
                    <th scope="col" className="px-4 py-2 font-normal">Memory</th>
                  </tr>
                </thead>
                <tbody>
                  {used.services.map((s) => (
                    <tr key={s.name} className="border-b border-line last:border-b-0" data-testid="local-service-row">
                      <td className="px-4 py-2.5 font-mono text-xs text-fg">{s.name}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-fg-secondary">
                        {s.image}
                        {s.emulated && <span className="block font-sans text-xs text-fg-muted">Runs under emulation</span>}
                      </td>
                      <td className="px-4 py-2.5">{statePill(s)}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-fg-secondary">{s.port || ""}</td>
                      <td className="px-4 py-2.5 text-xs tabular-nums text-fg-secondary">{memory(s)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="border-t border-line px-4 py-3 text-xs text-fg-muted" data-testid="local-services-note">
            Started by the runner from {sourceWords(used)}, checked first: no host folders, no privileged mode, ports on this {/mac/i.test(machine) ? "Mac" : "machine"} only.
            {used.note ? ` ${used.note}` : ""}
            <br />
            Stopped and removed with their volumes when the round ends.
          </p>
        </>
      )}
    </section>
  );
}
