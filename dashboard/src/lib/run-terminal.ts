// A cloud run's terminal: what its commands print, a few seconds behind while
// it works and kept 30 days after. The gateway keeps it in pieces
// (GET /api/runs/:id/terminal), oldest first, and streams new ones
// (POST /api/runs/terminal/stream) while the run works.

import { useEffect, useRef, useState } from "react";
import { errorStatus, request } from "@/lib/api";
import { streamBase } from "@/lib/runtime-config";
import { streamPost } from "@/lib/stream-client";

export interface TerminalPiece {
  id: string;
  /** A command began, printed, or ended; or a note about the terminal itself. */
  kind: "start" | "out" | "end" | "note" | "typed";
  /** The command it belongs to: two can run at once. */
  command: string;
  text: string;
  exit?: number | null;
}

/** What the machine of a person who has the run printed. */
export interface ScreenEvent {
  hold: string;
  text: string;
  /** Where the line being written starts: a new stream goes on from there. */
  at: number;
  /** From the start of the screen: clear it first. */
  fresh: boolean;
  /** The last line comes again: clear that line first. */
  again: boolean;
}

interface Held {
  onScreen: (e: ScreenEvent) => void;
  /** Someone took the run over, or gave it back. */
  onHold: () => void;
}

interface TerminalPage {
  pieces: TerminalPiece[];
  cursor: string;
  more: boolean;
  working: boolean;
}

export const getRunTerminal = (runId: string, after: string) =>
  request<TerminalPage>(`/api/runs/${encodeURIComponent(runId)}/terminal${after ? `?after=${encodeURIComponent(after)}` : ""}`);

const ESC = "\x1b[";
/** The muted grey of the page: a terminal's own dim is too faint to read. */
const dim = (s: string) => `${ESC}90m${s}${ESC}0m`;

/** What a piece draws, given the command whose output is above it. */
export function drawPiece(p: TerminalPiece, names: Map<string, string>, last: string): string {
  if (p.kind === "note") return `${dim(p.text)}\n`;
  if (p.kind === "start") {
    names.set(p.command, p.text);
    // A check script names each of its own steps as it runs them.
    return p.text ? `\n${ESC}1m$ ${p.text}${ESC}0m\n` : "\n";
  }
  // Two commands at once: say whose output this is when it changes.
  const name = names.get(p.command);
  const back = last && last !== p.command && name ? `${dim(`(${name})`)}\n` : "";
  if (p.kind === "out") return back + p.text;
  // What a person who had the run entered: `command` is who.
  if (p.kind === "typed") return p.text.split("\n").map((l) => `${dim(`${p.command} typed:`)} ${l}\n`).join("");
  // A kind from a newer server than this page.
  if (p.kind !== "end") return "";
  const failed = typeof p.exit === "number" && p.exit !== 0;
  const line = failed ? `${ESC}31mFailed with exit code ${p.exit}.${ESC}0m` : p.text ? dim(p.text) : p.exit === 0 ? dim("Done.") : dim("Ended.");
  return `${back}${line}${failed && p.text ? ` ${dim(p.text)}` : ""}\n`;
}

/** The terminal as plain text, for copying. */
export function plainText(drawn: string): string {
  return drawn.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/[^\n]*\r(?!\n)/g, "").trim();
}

/** Reads one stream until it ends: "end", "again", "refused", or "lost" when the connection dropped. */
async function readStream(runId: string, after: string, onPieces: (p: TerminalPiece[], cursor: string) => void, held: { place: { hold: string; at: number }; on: Held }, signal: AbortSignal): Promise<string> {
  const { token } = await request<{ token: string }>("/api/runs/terminal/token", { method: "POST", signal });
  const post = await streamPost(token, { run_id: runId, after, hold: held.place.hold || undefined, screen_at: held.place.at });
  const res = await fetch(`${streamBase()}/api/runs/terminal/stream`, { method: "POST", headers: post.headers, body: post.body, signal });
  if (res.status === 401) return "refused";
  if (!res.ok || !res.body) return "lost";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  // The server says something every 15 seconds: longer than that three times over is a dead connection.
  let idle: ReturnType<typeof setTimeout> | undefined;
  const alive = () => {
    clearTimeout(idle);
    idle = setTimeout(() => void reader.cancel().catch(() => {}), 45_000);
  };
  try {
    alive();
    while (true) {
      const { done, value } = await reader.read();
      if (done) return "lost";
      alive();
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        const lines = block.split("\n");
        const type = lines.find((l) => l.startsWith("event: "))?.slice(7).trim();
        const data = lines.find((l) => l.startsWith("data: "))?.slice(6);
        if (type === "pieces" && data) {
          const page = JSON.parse(data) as { pieces: TerminalPiece[]; cursor: string };
          onPieces(page.pieces, page.cursor);
        } else if (type === "screen" && data) {
          const e = JSON.parse(data) as ScreenEvent;
          held.place = { hold: e.hold, at: e.at };
          held.on.onScreen(e);
        } else if (type === "hold") {
          held.on.onHold();
        } else if (type === "end" || type === "again" || type === "refused") {
          // Anything else is from a newer server than this page.
          return type;
        }
      }
    }
  } finally {
    clearTimeout(idle);
    void reader.cancel().catch(() => {});
  }
}

export type TerminalState =
  | "loading"
  /** New output is arriving as it is printed. */
  | "live"
  /** The connection dropped; it connects again from the last piece. */
  | "reconnecting"
  /** Everything is here and nothing more will come. */
  | "done"
  | "signed-out"
  | "failed";

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
  });

/**
 * Follows a run's terminal: reads what is kept, then streams while the run
 * works, connecting again from the last piece whenever the stream ends or
 * drops. A hidden tab holds no stream; it catches up when it is looked at.
 * Each piece reaches `onPieces` once.
 */
export function useRunTerminal(runId: string, live: boolean, onPieces: (p: TerminalPiece[]) => void, on: Held) {
  const [state, setState] = useState<TerminalState>("loading");
  const [attempt, setAttempt] = useState(0);
  const cursor = useRef("");
  const seen = useRef(new Set<string>());
  const take = useRef(onPieces);
  take.current = onPieces;
  // One object for the page's life: where its copy of the machine's screen is.
  const held = useRef({ place: { hold: "", at: 0 }, on });
  held.current.on = on;

  useEffect(() => {
    let stop = new AbortController();
    const add = (pieces: TerminalPiece[], at: string) => {
      cursor.current = at;
      const fresh = pieces.filter((p) => !seen.current.has(p.id));
      fresh.forEach((p) => seen.current.add(p.id));
      if (fresh.length) take.current(fresh);
    };
    const run = async (signal: AbortSignal) => {
      let failures = 0;
      while (!signal.aborted) {
        try {
          const page = await getRunTerminal(runId, cursor.current);
          if (signal.aborted) return;
          add(page.pieces, page.cursor);
          if (page.more) continue;
          if (!page.working) return setState("done");
          // Three streams that failed at once: read it page by page instead.
          if (failures < 3) {
            setState("live");
            const how = await readStream(runId, cursor.current, (p, at) => { failures = 0; add(p, at); }, held.current, signal);
            if (signal.aborted) return;
            if (how === "refused") return setState("signed-out");
            if (how === "lost") {
              failures += 1;
              setState("reconnecting");
              await wait(1000 * failures, signal);
            }
          } else {
            setState("live");
            await wait(5000, signal);
          }
        } catch (e) {
          if (signal.aborted) return;
          if (errorStatus(e) === 401) return setState("signed-out");
          // An install that keeps no terminals yet has nothing to show.
          if (errorStatus(e) === 404 || errorStatus(e) === 405) return setState("done");
          failures += 1;
          if (failures > 6) return setState("failed");
          if (failures > 1 || seen.current.size) setState("reconnecting");
          await wait(Math.min(1000 * 2 ** failures, 20_000), signal);
        }
      }
    };
    const start = () => {
      stop.abort();
      if (document.hidden) return;
      stop = new AbortController();
      void run(stop.signal);
    };
    start();
    document.addEventListener("visibilitychange", start);
    window.addEventListener("online", start);
    return () => {
      stop.abort();
      document.removeEventListener("visibilitychange", start);
      window.removeEventListener("online", start);
    };
    // `live`: a run that starts working again has a terminal that grows again.
  }, [runId, live, attempt]);

  return { state, retry: () => { setState("loading"); setAttempt((n) => n + 1); } };
}
