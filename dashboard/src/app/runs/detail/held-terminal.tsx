"use client";

import "@xterm/xterm/css/xterm.css";
import type { Terminal } from "@xterm/xterm";
import { useEffect, useRef, useState } from "react";
import { terminalTheme } from "@/lib/terminal-theme";
import type { ScreenEvent } from "@/lib/run-terminal";

// The terminal of the machine a person holds. Everybody who watches the run
// sees it; only the holder types in it.

/** Keys a phone's keyboard doesn't have. */
const KEYS: { label: string; name: string; sends: string }[] = [
  { label: "Esc", name: "Escape", sends: "\x1b" },
  { label: "Tab", name: "Tab", sends: "\t" },
  { label: "Ctrl C", name: "Control C", sends: "\x03" },
  { label: "Up", name: "Up", sends: "\x1b[A" },
  { label: "Down", name: "Down", sends: "\x1b[B" },
];

export function HeldTerminal({
  yours,
  subscribe,
  onType,
  onSize,
}: {
  yours: boolean;
  /** Hands every event of the machine's screen, from its start, to the function given. */
  subscribe: (on: (e: ScreenEvent) => void) => () => void;
  onType: (text: string) => void;
  onSize: (cols: number, rows: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const [broken, setBroken] = useState(false);
  const send = useRef({ onType, onSize });
  send.current = { onType, onSize };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    let tidy = () => {};
    Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit"), document.fonts?.ready])
      .then(([x, f]) => {
        if (gone) return;
        const css = getComputedStyle(el);
        const t = new x.Terminal({
          disableStdin: !yours,
          cursorBlink: false,
          cursorInactiveStyle: yours ? "outline" : "none",
          scrollback: 10_000,
          screenReaderMode: true,
          macOptionIsMeta: true,
          fontFamily: css.fontFamily,
          fontSize: parseFloat(css.fontSize),
          lineHeight: 1.4,
          theme: { ...terminalTheme(el), cursor: getComputedStyle(el).getPropertyValue("--ch-fg-secondary").trim() },
        });
        const fit = new f.FitAddon();
        t.loadAddon(fit);
        t.open(el);
        const typed = t.onData((d) => send.current.onType(d));
        // Ctrl Shift M leaves the terminal: Tab belongs to the shell.
        t.attachCustomKeyEventHandler((e) => {
          if (e.type === "keydown" && e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "m") {
            document.querySelector<HTMLElement>("[data-after-terminal]")?.focus();
            return false;
          }
          return true;
        });
        let last = "";
        let timer: ReturnType<typeof setTimeout> | undefined;
        const sizeUp = () => {
          fit.fit();
          const now = `${t.cols}x${t.rows}`;
          if (!yours || now === last) return;
          last = now;
          clearTimeout(timer);
          timer = setTimeout(() => send.current.onSize(t.cols, t.rows), 200);
        };
        sizeUp();
        const sized = new ResizeObserver(sizeUp);
        sized.observe(el);
        const leave = subscribe((e) => {
          if (e.fresh) t.reset();
          t.write((e.again ? "\r\x1b[2K" : "") + e.text);
        });
        term.current = t;
        if (yours) t.focus();
        tidy = () => {
          leave();
          clearTimeout(timer);
          typed.dispose();
          sized.disconnect();
          t.dispose();
        };
      })
      .catch(() => { if (!gone) setBroken(true); });
    return () => {
      gone = true;
      term.current = null;
      tidy();
    };
  }, [yours, subscribe]);

  if (broken) return <p className="text-sm text-bad" role="alert">The terminal couldn&apos;t open. Reload the page: your work is still in the machine.</p>;
  return (
    <div className="space-y-2" data-testid="held-terminal">
      <div className="overflow-hidden rounded-lg border border-line bg-canvas p-3">
        <div ref={box} className="h-[60dvh] min-h-64 min-w-0 font-mono text-xs" data-testid="held-terminal-screen" />
      </div>
      {yours && (
        <div className="flex flex-wrap items-center gap-2 md:hidden" role="group" aria-label="Keys">
          {KEYS.map((k) => (
            <button key={k.name} type="button" aria-label={k.name} onClick={() => { onType(k.sends); term.current?.focus(); }} className="min-h-11 rounded-md border border-line-strong bg-control px-3 text-sm text-fg-secondary hover:bg-control-hover">
              {k.label}
            </button>
          ))}
        </div>
      )}
      <p className="text-sm text-fg-muted" tabIndex={-1} data-after-terminal>
        {yours ? "What you type is recorded as yours, except at a password prompt. Everyone on the team who can open this run sees this terminal. Control Shift M leaves it." : "You see it a few seconds behind."}
      </p>
    </div>
  );
}
