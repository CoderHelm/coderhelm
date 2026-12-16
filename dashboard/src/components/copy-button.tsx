"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckIcon, CopyIcon } from "./icons";
import { buttonClass, linkButton } from "./ui";

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the selection-based copy below.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Copies text and says "Copied" for two seconds. If the browser refuses, it
 * says so in place instead of failing silently.
 */
export function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  variant = "button",
  className = "",
}: {
  /** The text, or a function called at click time (for values like the page URL). */
  text: string | (() => string);
  label?: ReactNode;
  copiedLabel?: ReactNode;
  variant?: "button" | "link";
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const onClick = async () => {
    const ok = await copyText(typeof text === "function" ? text() : text);
    setState(ok ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 2000 : 4000);
  };

  const base = variant === "link" ? `${linkButton} gap-1.5 text-left` : `${buttonClass("secondary", "sm")} gap-1.5`;
  return (
    <button type="button" onClick={onClick} className={`${base} ${className}`}>
      {variant === "button" && <span aria-hidden="true" className="scale-90">{state === "copied" ? <CheckIcon /> : <CopyIcon />}</span>}
      <span aria-live="polite">
        {state === "copied" ? copiedLabel : state === "failed" ? "Couldn't copy. Select the text and copy it." : label}
      </span>
    </button>
  );
}

/**
 * An icon-only copy button for a row in a list of commands: named for what it
 * copies ("Copy coderhelm runs"), a check and "Copied" for two seconds after.
 * The row can hide it until hover; it stays in the tab order, and shows
 * whenever it has focus, has just copied, or the screen has no hover.
 */
export function CopyIconButton({ text, className = "", idleClassName = "" }: { text: string; className?: string; /** Classes for the button while it rests, such as hiding it until its row is hovered. */ idleClassName?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const onClick = async () => {
    const ok = await copyText(text);
    setState(ok ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 2000 : 4000);
  };

  const shown = state === "idle" ? idleClassName : "";
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 ${className}`}>
      <span aria-live="polite" className={`text-xs ${state === "failed" ? "text-bad" : "text-fg-muted"}`}>
        {state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : ""}
      </span>
      <button
        type="button"
        onClick={onClick}
        aria-label={`Copy ${text}`}
        title={`Copy ${text}`}
        data-copied={state === "copied" ? "true" : undefined}
        className={`inline-flex h-7 w-7 items-center justify-center rounded-md text-fg-muted transition-[color,background-color,opacity] hover:bg-hover hover:text-fg focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-fg motion-reduce:transition-none ${shown}`}
      >
        <span aria-hidden="true" className="inline-flex h-3.5 w-3.5 items-center justify-center [&>svg]:h-full [&>svg]:w-full">
          {state === "copied" ? <CheckIcon /> : <CopyIcon />}
        </span>
      </button>
    </span>
  );
}
