"use client";

// The person's own machine answer (lib/machine-status.ts) for the menu and
// the places a ticket's machine is picked: one read of /api/local-runs/me
// shared by every caller, at most every 30 seconds, read again when Your
// machine changes something (MACHINE_CHANGED). No machine, an older server
// or a read that fails: null, and nothing is shown.

import { useEffect, useState } from "react";
import { localApi, mainMachine } from "@/lib/local-runs";
import { machineStatus, personStatus, type MachineStatus } from "@/lib/machine-status";
import type { Me } from "@/lib/local-runs";

export const MACHINE_CHANGED = "coderhelm:machine-changed";
const FRESH_MS = 30_000;

/** The person's answer and each of their machines' own. */
export interface MyMachines {
  person: MachineStatus | null;
  byDevice: Record<string, MachineStatus>;
}

const NONE: MyMachines = { person: null, byDevice: {} };

let cached: { at: number; mine: MyMachines } | null = null;
let inflight: Promise<MyMachines> | null = null;

/** The answers in one /api/local-runs/me read. */
export function answersOf(me: Me): MyMachines {
  const byDevice: Record<string, MachineStatus> = {};
  for (const m of me.machines) if (m.state !== "removed" && m.state !== "left") byDevice[m.device_id] = machineStatus(m, me);
  return { person: personStatus(me, mainMachine(me)), byDevice };
}

function read(): Promise<MyMachines> {
  if (cached && Date.now() - cached.at < FRESH_MS) return Promise.resolve(cached.mine);
  if (inflight) return inflight;
  inflight = localApi
    .me()
    .then(answersOf)
    .catch(() => NONE)
    .then((mine) => {
      cached = { at: Date.now(), mine };
      inflight = null;
      return mine;
    });
  return inflight;
}

/** Your machine read the answers (or changed them): every caller shows them; with none given, the next read goes to the server. */
export function machineChanged(me?: Me) {
  cached = me === undefined ? null : { at: Date.now(), mine: answersOf(me) };
  if (typeof window !== "undefined") window.dispatchEvent(new Event(MACHINE_CHANGED));
}

/** The person's answer. */
export function useMachineStatus(key?: unknown): MachineStatus | null {
  return useMyMachines(key).person;
}

export function useMyMachines(key?: unknown): MyMachines {
  const [mine, setMine] = useState<MyMachines>(cached?.mine ?? NONE);
  useEffect(() => {
    let live = true;
    const load = () => read().then((s) => live && setMine(s));
    void load();
    const onChange = () => void load();
    window.addEventListener(MACHINE_CHANGED, onChange);
    return () => {
      live = false;
      window.removeEventListener(MACHINE_CHANGED, onChange);
    };
  }, [key]);
  return mine;
}
