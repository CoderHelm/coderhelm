"use client";

// The person's own machine answer (lib/machine-status.ts) for the menu and
// the places a ticket's machine is picked: one read of /api/local-runs/me
// shared by every caller, at most every 30 seconds, read again when Your
// machine changes something (MACHINE_CHANGED). No machine, an older server
// or a read that fails: null, and nothing is shown.
//
// Only someone with a machine pays for the read on every page: once any read
// of /api/local-runs/me (Your machine, Give, Run on) finds a machine, this
// browser remembers it (HAS_MACHINE) and the menu reads it everywhere; a read
// that finds none forgets it.

import { useEffect, useState } from "react";
import { localApi, mainMachine } from "@/lib/local-runs";
import { fromVerdict, machineStatus, personStatus, type MachineStatus, type Verdict } from "@/lib/machine-status";
import type { Me } from "@/lib/local-runs";

export const MACHINE_CHANGED = "coderhelm:machine-changed";
const HAS_MACHINE = "coderhelm.has-machine";

function remembered(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(HAS_MACHINE) === "1";
  } catch {
    return false;
  }
}

function remember(mine: MyMachines) {
  try {
    if (Object.keys(mine.byDevice).length) window.localStorage.setItem(HAS_MACHINE, "1");
    else window.localStorage.removeItem(HAS_MACHINE);
  } catch {
    /* private mode: read on the pages that need it */
  }
}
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

function read(always: boolean): Promise<MyMachines> {
  if (cached && Date.now() - cached.at < FRESH_MS) return Promise.resolve(cached.mine);
  if (!always && !remembered()) return Promise.resolve(NONE);
  if (inflight) return inflight;
  inflight = localApi
    .me()
    .then(answersOf)
    .catch(() => NONE)
    .then((mine) => {
      cached = { at: Date.now(), mine };
      remember(mine);
      inflight = null;
      return mine;
    });
  return inflight;
}

/** Your machine read the answers (or changed them): every caller shows them; with none given, the next read goes to the server. */
export function machineChanged(me?: Me) {
  cached = me === undefined ? null : { at: Date.now(), mine: answersOf(me) };
  if (cached) remember(cached.mine);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(MACHINE_CHANGED));
}

/**
 * The bell read the inbox: its `verdict` is the person's answer, on every
 * page, with no read of its own. An inbox without one (an older server, or
 * no machine) changes nothing.
 */
export function inboxVerdict(v: Verdict | null | undefined) {
  if (!v) return;
  const mine: MyMachines = { person: fromVerdict(v), byDevice: cached?.mine.byDevice ?? {} };
  cached = { at: Date.now(), mine };
  try {
    window.localStorage.setItem(HAS_MACHINE, "1");
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event(MACHINE_CHANGED));
}

/** The person's answer; `always`: read it even before this browser has seen their machine (pages about where work runs). */
export function useMachineStatus(key?: unknown, always = false): MachineStatus | null {
  return useMyMachines(key, always).person;
}

export function useMyMachines(key?: unknown, always = false): MyMachines {
  const [mine, setMine] = useState<MyMachines>(cached?.mine ?? NONE);
  useEffect(() => {
    let live = true;
    const load = () => read(always).then((s) => live && setMine(s));
    void load();
    const onChange = () => void load();
    window.addEventListener(MACHINE_CHANGED, onChange);
    return () => {
      live = false;
      window.removeEventListener(MACHINE_CHANGED, onChange);
    };
  }, [key, always]);
  return mine;
}
