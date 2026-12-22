// The words for where a run runs, on its row in every list. The place is the
// server's (`RunPlace`, read from the run's record); this only says it, to
// the person looking. No place sent means nothing is decided or known, and
// then nothing is said: "Cloud" is never a guess.

import type { Executor, Os } from "./local-runs";

/** Where a run runs, as a list's row gets it. */
export interface RunPlace {
  /** The step it is on while it works; where its code was written once it is over. */
  place: Executor;
  /** `checking`: CoderHelm checks what a machine wrote. */
  step: "planning" | "coding" | "checking" | "done" | (string & {});
  /** The machine is the viewer's own. */
  mine?: boolean;
  person_name?: string;
  /** The machine's own name, sent to its person and admins only. */
  machine_name?: string;
  machine_os?: Os | null;
  /** It waits for that machine, which is off. */
  waits?: boolean;
  moved_from?: Executor | null;
}

/** What runs now, by place (`GET /api/runs`, first page). */
export interface RunningNow {
  mine: number;
  local: number;
  cloud: number;
  waiting: number;
  waiting_mine: number;
  /** Every machine of the team is a Mac. */
  macs: boolean;
  /** Every machine of the viewer's own is a Mac. */
  my_macs: boolean;
}

export interface PlaceWords {
  place: Executor;
  /** "Your Mac", "Dana's Mac", "Cloud", "Waiting for your Mac". */
  label: string;
  /** The hover, and what a screen reader says: "Its code was written on your Mac (Dana's MacBook)". */
  title: string;
}

/** A Mac is called a Mac; any other machine by its kind. */
export function machineWord(os?: Os | null): string {
  if (os === "macos") return "Mac";
  if (os === "linux") return "Linux machine";
  if (os === "wsl") return "Windows machine";
  return "machine";
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function placeWords(p: RunPlace | null | undefined): PlaceWords | null {
  if (!p || (p.place !== "local" && p.place !== "cloud")) return null;
  const word = machineWord(p.machine_os);
  const first = (p.person_name ?? "").trim().split(/\s+/)[0];
  const whose = p.mine ? `your ${word}` : first ? `${first}'s ${word}` : `a ${word}`;
  const named = p.machine_name ? `${whose} (${p.machine_name})` : whose;

  if (p.place === "cloud") {
    const cloud = "CoderHelm's cloud";
    if (p.step === "checking") return { place: "cloud", label: "Cloud", title: `Written on ${named}, now being checked in ${cloud}` };
    if (p.moved_from === "local") return { place: "cloud", label: "Cloud", title: `Started on ${named}, then moved to ${cloud}` };
    const title = p.step === "planning" ? `Being planned in ${cloud}` : p.step === "done" ? `Ran in ${cloud}` : `Runs in ${cloud}`;
    return { place: "cloud", label: "Cloud", title };
  }
  const moved = p.moved_from === "cloud" ? ". It started in CoderHelm's cloud" : "";
  if (p.waits) return { place: "local", label: `Waiting for ${whose}`, title: `Waiting for ${named}, which is off or offline${moved}` };
  const title = p.step === "planning" ? `Being planned on ${named}` : p.step === "done" ? `Its code was written on ${named}` : `Runs on ${named}`;
  return { place: "local", label: cap(whose), title: `${title}${moved}` };
}

/** One part of the line that says what runs now; each opens those runs. */
export interface RunningPart {
  key: "local" | "cloud" | "waiting";
  /** The place filter it sets. */
  where: Executor;
  text: string;
}

/** "2 on your Mac", "3 on Macs (2 on yours)", "1 in the cloud", "1 waiting for your Mac". */
export function runningParts(r: RunningNow | null | undefined): RunningPart[] {
  if (!r) return [];
  const one = r.macs ? "Mac" : "machine";
  const yours = r.my_macs ? "Mac" : "machine";
  const out: RunningPart[] = [];
  if (r.local > 0) {
    const text = r.mine === r.local ? `${r.local} on your ${yours}` : `${r.local} on ${one}s${r.mine > 0 ? ` (${r.mine} on yours)` : ""}`;
    out.push({ key: "local", where: "local", text });
  }
  if (r.cloud > 0) out.push({ key: "cloud", where: "cloud", text: `${r.cloud} in the cloud` });
  if (r.waiting > 0) out.push({ key: "waiting", where: "local", text: `${r.waiting} waiting for ${r.waiting_mine === r.waiting ? `your ${yours}` : `a ${one}`}` });
  return out;
}

/** The place filter's value from the address; anything else is no filter. */
export function whereValue(v: string): Executor | "" {
  return v === "local" || v === "cloud" ? v : "";
}
