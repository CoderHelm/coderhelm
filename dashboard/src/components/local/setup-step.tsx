"use client";

// Setup's step for local runs: "Run tickets on your machine", to do until a
// machine of the person's is connected, then done. Shown only while the
// team's local_runs flag is on and the team allows runs on machines.

import Link from "next/link";
import { CheckIcon, LaptopIcon } from "../icons";
import { buttonClass } from "../ui";
import { mainMachine } from "@/lib/local-runs";
import { Ico } from "./parts";
import { useLocalMe } from "./where-choice";

export function LocalSetupStep() {
  const me = useLocalMe();
  if (!me || !me.team.policy_on) return null;
  const m = mainMachine(me);
  return (
    <section aria-label="Your own machine" className="mt-6 min-w-0 overflow-hidden rounded-lg border border-line bg-surface" data-testid="setup-local-step" data-state={m ? "done" : "todo"}>
      <div className="flex min-w-0 flex-wrap items-center gap-4 px-4 py-3">
        {m ? (
          <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-good-solid text-fg-inverse"><Ico size="h-3 w-3"><CheckIcon /></Ico></span>
        ) : (
          <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line-emphasis text-fg-muted"><Ico size="h-3 w-3"><LaptopIcon /></Ico></span>
        )}
        <div className="min-w-0 flex-1 basis-60">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg">
            <span className="sr-only">{m ? "Done: " : "To do: "}</span>
            Run tickets on your machine
            {!m && <span className="rounded-sm border border-accent-line bg-accent-soft px-1.5 text-xs font-medium text-accent-strong">New</span>}
          </p>
          <p className="text-sm text-fg-muted">{m ? `${m.machine_name} runs your tickets.` : "Your own Claude, on your laptop. About 2 minutes."}</p>
        </div>
        <Link href="/machine" className={buttonClass(m ? "ghost" : "secondary", "sm")}>{m ? "Open" : "Set up"}</Link>
      </div>
    </section>
  );
}
