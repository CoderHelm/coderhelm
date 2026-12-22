"use client";

import "@xterm/xterm/css/xterm.css";
import type { SearchAddon } from "@xterm/addon-search";
import type { ITheme, Terminal } from "@xterm/xterm";
import { useCallback, useEffect, useRef, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { JumpToLatest } from "@/components/follow-scroll";
import { Problem } from "@/components/problem";
import { inputClass } from "@/components/ui";
import { drawPiece, plainText, useRunTerminal, type TerminalPiece } from "@/lib/run-terminal";

// The Terminal tab of a cloud run: every command it ran and what each
// printed, in one terminal, the same while it works and after. Read only.

/** The most lines kept on screen: more than the terminal the gateway keeps of a run. */
const LINES = 100_000;
/** How long the gateway keeps a terminal. */
const KEPT_MS = 30 * 24 * 60 * 60 * 1000;

/** As tall as what was printed, up to this share of the window; then it scrolls. */
const TALLEST = 0.6;
const FEWEST_ROWS = 12;

/** Text without its last newline, which is written with what comes next: a terminal keeps an empty row after it. */
const unended = (text: string) => text.replace(/\n$/, "");

/** The dashboard's own colors, read where they are written (tokens.css). */
function theme(el: HTMLElement): ITheme {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(`--ch-${name}`).trim();
  return {
    background: v("canvas"),
    foreground: v("fg-secondary"),
    cursor: v("canvas"),
    cursorAccent: v("canvas"),
    selectionBackground: v("line-emphasis"),
    black: v("control"),
    brightBlack: v("fg-muted"),
    white: v("fg-secondary"),
    brightWhite: v("fg-strong"),
    red: v("bad"),
    brightRed: v("bad-strong"),
    green: v("good"),
    brightGreen: v("good-strong"),
    yellow: v("warn"),
    brightYellow: v("warn-strong"),
    blue: v("accent"),
    brightBlue: v("accent-strong"),
    magenta: v("done"),
    brightMagenta: v("done-strong"),
    cyan: v("info"),
    brightCyan: v("info-strong"),
  };
}

export function RunLiveTerminal({ runId, live, endedAt }: { runId: string; live: boolean; endedAt?: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const search = useRef<SearchAddon | null>(null);
  /** Everything drawn so far, for copying and for output that comes before the terminal is ready. */
  const drawn = useRef("");
  const names = useRef(new Map<string, string>());
  const last = useRef("");
  const [empty, setEmpty] = useState(true);
  const [away, setAway] = useState(false);
  const [broken, setBroken] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState(true);

  const onPieces = useCallback((pieces: TerminalPiece[]) => {
    let text = "";
    for (const p of pieces) {
      text += drawPiece(p, names.current, last.current);
      if (p.kind !== "note") last.current = p.command;
    }
    if (!drawn.current) text = text.replace(/^\n+/, "");
    if (text) term.current?.write((drawn.current.endsWith("\n") ? "\n" : "") + unended(text));
    drawn.current += text;
    setEmpty(false);
  }, []);
  const { state, retry } = useRunTerminal(runId, live, onPieces);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    let tidy = () => {};
    Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit"), import("@xterm/addon-search"), document.fonts?.ready])
      .then(([x, f, s]) => {
        if (gone) return;
        const css = getComputedStyle(el);
        const t = new x.Terminal({
          convertEol: true,
          disableStdin: true,
          cursorStyle: "bar",
          cursorInactiveStyle: "none",
          scrollback: LINES,
          screenReaderMode: true,
          fontFamily: css.fontFamily,
          fontSize: parseFloat(css.fontSize),
          lineHeight: 1.4,
          theme: theme(el),
        });
        const fit = new f.FitAddon();
        const find = new s.SearchAddon();
        t.loadAddon(fit);
        t.loadAddon(find);
        t.open(el);
        // Read only: Tab moves on and the browser's own shortcuts work.
        t.attachCustomKeyEventHandler((e) => e.key.startsWith("Page") || e.key === "Home" || e.key === "End");
        const sizeUp = () => {
          const cols = fit.proposeDimensions()?.cols;
          const cell = (el.querySelector(".xterm-screen")?.clientHeight ?? 0) / t.rows;
          if (!cols || !cell) return;
          const most = Math.max(FEWEST_ROWS, Math.floor((window.innerHeight * TALLEST) / cell));
          const b = t.buffer.active;
          const rows = Math.min(most, b.baseY + b.cursorY + 1);
          if (cols !== t.cols || rows !== t.rows) t.resize(cols, rows);
        };
        sizeUp();
        const place = () => setAway(t.buffer.active.viewportY < t.buffer.active.baseY);
        t.onScroll(place);
        t.onWriteParsed(() => { sizeUp(); place(); });
        // xterm says nothing when a person scrolls it.
        const view = el.querySelector(".xterm-viewport");
        view?.addEventListener("scroll", place, { passive: true });
        const sized = new ResizeObserver(sizeUp);
        sized.observe(el);
        t.write(unended(drawn.current));
        term.current = t;
        search.current = find;
        tidy = () => {
          sized.disconnect();
          view?.removeEventListener("scroll", place);
          t.dispose();
        };
      })
      .catch(() => { if (!gone) setBroken(true); });
    return () => {
      gone = true;
      term.current = null;
      search.current = null;
      tidy();
    };
  }, []);

  const find = (q: string, back = false) => {
    if (!q) {
      search.current?.clearDecorations();
      term.current?.clearSelection();
      return setFound(true);
    }
    setFound((back ? search.current?.findPrevious(q) : search.current?.findNext(q)) ?? true);
  };

  const words =
    state === "live"
      ? "Live, a few seconds behind."
      : state === "reconnecting"
        ? "Connecting again. Nothing is lost."
        : state === "loading"
          ? "Loading…"
          : "What its commands printed, kept for 30 days.";

  return (
    <section aria-labelledby="run-terminal-heading" className="mt-6 min-w-0 space-y-3" data-testid="run-live-terminal" data-state={state}>
      <h2 id="run-terminal-heading" className="sr-only">Terminal</h2>
      {state === "signed-out" ? (
        <Problem title="Your session ended." compact>Sign in again to see the terminal.</Problem>
      ) : state === "failed" || broken ? (
        <Problem title="Couldn't load the terminal." compact onRetry={broken ? () => window.location.reload() : retry}>Check your connection and try again.</Problem>
      ) : null}
      <div className={`flex flex-wrap items-center gap-3 ${empty ? "hidden" : ""}`}>
        <p className="w-full min-w-0 text-sm text-fg-muted sm:w-auto sm:flex-1" role="status" data-testid="run-terminal-state">{words}</p>
        <input
          type="search"
          aria-label="Find in the terminal"
          placeholder="Find"
          value={query}
          onChange={(e) => { setQuery(e.target.value); find(e.target.value); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); find(query, e.shiftKey); } }}
          className={`${inputClass} min-w-0 flex-1 sm:w-56 sm:flex-none`}
        />
        <CopyButton text={() => plainText(drawn.current)} label="Copy all" />
        {!found && <p className="w-full text-sm text-fg-muted" role="status">Nothing in the terminal matches.</p>}
      </div>
      {empty && (state === "done" || state === "live") && (
        <p className="rounded-lg border border-line bg-surface px-4 py-6 text-sm text-fg-muted" data-testid="run-terminal-empty">
          {state === "live"
            ? "No command has run yet. Installs, checks and every other command will show here as they print."
            : endedAt && Date.now() - Date.parse(endedAt) > KEPT_MS
              ? "This run ended more than 30 days ago, so its terminal is no longer kept."
              : "No commands were recorded for this run."}
        </p>
      )}
      {/* Out of sight but as wide as it will be: the terminal wraps its lines to the width it has when they are written. */}
      <div className={empty ? "invisible h-0 overflow-hidden" : ""} aria-hidden={empty}>
        <div className="relative overflow-hidden rounded-lg border border-line bg-canvas p-3">
          <div ref={box} className="min-w-0 font-mono text-xs" data-testid="run-terminal-screen" />
          <JumpToLatest visible={away && !empty} onClick={() => term.current?.scrollToBottom()} className="bottom-4" />
        </div>
      </div>
    </section>
  );
}
