"use client";

// The mark beside a capability an admin turned off: who and when. Shown only
// while it is off; a capability nobody turned off is on.

import { offByWords, type TurnedOff } from "@/lib/local-runs";

export function OffMark({ off, testId }: { off: TurnedOff | undefined; testId?: string }) {
  if (!off) return null;
  return (
    <span className="rounded-sm border border-line-strong bg-control px-1.5 text-xs text-fg-secondary" data-testid={testId}>
      {offByWords(off).replace(/^Off, t/, "T")}
    </span>
  );
}
