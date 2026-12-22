// A person holding a cloud run (GET /api/runs/:id/takeover and its moves):
// who has it, for how long, and what they type in its machine's terminal.

import { useCallback, useEffect, useRef, useState } from "react";
import { errorStatus, request } from "@/lib/api";

export interface Takeover {
  /** This install and this team have it on. */
  possible: boolean;
  may_take: boolean;
  /** The person looking may give it back: the holder, or an admin for them. */
  may_end: boolean;
  active: boolean;
  stage: "stopping" | "starting" | "held" | "saving" | "back";
  by: string;
  yours: boolean;
  since: number;
  ends_at: number;
  /** Set once it is close: saved and given back in this many seconds. */
  stops_in_secs: number | null;
  minutes: number;
  /** What the last save couldn't do. */
  problem: string;
  /** Its changes are kept as a patch to download. */
  patch: boolean;
  commit: string;
  files: number;
  branch: string;
  limits: TakeoverLimits;
}

export interface TakeoverLimits {
  warn_min: number;
  stop_min: number;
  max_min: number;
}

export interface TakeoverPolicy {
  on: boolean;
  limits: TakeoverLimits;
}

const at = (runId: string, path = "takeover") => `/api/runs/${encodeURIComponent(runId)}/${path}`;

export const takeoverApi = {
  get: (runId: string, signal?: AbortSignal) => request<Takeover>(at(runId), { signal }),
  take: (runId: string) => request<Takeover>(at(runId), { method: "POST" }),
  giveBack: (runId: string, note: string) => request<Takeover>(at(runId, "giveback"), { method: "POST", body: JSON.stringify({ note }) }),
  patch: (runId: string) => request<{ patch: string }>(at(runId, "takeover/patch")),
  type: (runId: string, body: { id: string; text?: string; size?: [number, number] }) =>
    request<void>(at(runId, "takeover/input"), { method: "POST", body: JSON.stringify(body) }),
  policy: () => request<TakeoverPolicy & { possible: boolean; longest: TakeoverLimits }>("/api/settings/cloud-takeover"),
  savePolicy: (p: TakeoverPolicy) => request<TakeoverPolicy>("/api/settings/cloud-takeover", { method: "PUT", body: JSON.stringify(p) }),
};

/** The run's hold, read again while it is held and when the run changes. */
export function useTakeover(runId: string, live: boolean) {
  const [hold, setHold] = useState<Takeover | null>(null);
  const [turn, setTurn] = useState(0);
  const active = !!hold?.active;
  useEffect(() => {
    const stop = new AbortController();
    const read = () => {
      if (document.hidden) return;
      // An install without it answers 404: nothing is shown.
      takeoverApi.get(runId, stop.signal).then(setHold).catch(() => {});
    };
    read();
    const timer = active ? setInterval(read, 5000) : undefined;
    document.addEventListener("visibilitychange", read);
    return () => {
      stop.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [runId, live, active, turn]);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  return { hold, setHold, reload };
}

/** The most sent in one call; the gateway takes 32 KB. */
const MOST_BYTES = 8 * 1024;

/**
 * Sends what a person types, in order and once: keys that come while a call
 * is on its way go together in the next one. A call that got no answer is
 * sent again with its id, which the machine types only once.
 */
export function useTyping(runId: string, onRefused: (message: string) => void) {
  const waiting = useRef("");
  const size = useRef<[number, number] | null>(null);
  const busy = useRef(false);
  const refused = useRef(onRefused);
  refused.current = onRefused;

  const send = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (waiting.current || size.current) {
        // Never half of a character that takes two units.
        let end = Math.min(MOST_BYTES, waiting.current.length);
        const last = waiting.current.charCodeAt(end - 1);
        if (end > 1 && end < waiting.current.length && last >= 0xd800 && last < 0xdc00) end -= 1;
        const body = { id: crypto.randomUUID(), text: waiting.current.slice(0, end), size: size.current ?? undefined };
        waiting.current = waiting.current.slice(end);
        size.current = null;
        for (let tries = 0; ; tries++) {
          try {
            await takeoverApi.type(runId, body);
            break;
          } catch (e) {
            const status = errorStatus(e) ?? 0;
            const over = status >= 400 && status < 500 && status !== 429;
            if (over || tries >= 4) {
              waiting.current = "";
              refused.current(over && e instanceof Error ? e.message : "What you typed didn't reach the machine. Check your connection.");
              break;
            }
            await new Promise((r) => setTimeout(r, 400 * 2 ** tries));
          }
        }
      }
    } finally {
      busy.current = false;
    }
  }, [runId]);

  const type = useCallback((text: string) => { waiting.current += text; void send(); }, [send]);
  const resize = useCallback((cols: number, rows: number) => { size.current = [cols, rows]; void send(); }, [send]);
  // Any call counts as use: the same size again changes nothing.
  const known = useRef<[number, number]>([100, 30]);
  const resizeTo = useCallback((cols: number, rows: number) => { known.current = [cols, rows]; resize(cols, rows); }, [resize]);
  const stay = useCallback(() => resize(...known.current), [resize]);
  return { type, resize: resizeTo, stay };
}
