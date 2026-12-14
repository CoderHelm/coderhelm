"use client";

/**
 * A payment that didn't go through, right above the button that tried it:
 * our words for the reason (lib/billing-copy.ts, never Stripe's text), what
 * happened to the money, and the next step as buttons. It takes focus when
 * it appears, so a screen reader hears it and the keyboard is next to the
 * fix; the form behind it keeps everything that was typed.
 */

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { AlertCircleIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui";
import {
  DECLINE_ACTION_LABEL,
  DECLINES,
  fill,
  type DeclineAction,
  type DeclineKey,
} from "@/lib/billing-copy";

export interface PaymentProblem {
  /** A decline key, or free text for a refusal of ours (total changed, VAT). */
  key?: DeclineKey;
  title?: string;
  body?: string;
  values?: Record<string, string>;
  /** Changes each time, so the same decline twice is announced twice. */
  at: number;
}

export const PaymentAlert = forwardRef<
  HTMLDivElement,
  {
    problem: PaymentProblem;
    onAction?: (a: DeclineAction) => void;
    /** Buttons this place can't offer (no billing history in a dialog). */
    without?: DeclineAction[];
  }
>(function PaymentAlert({ problem, onAction, without = [] }, ref) {
  const box = useRef<HTMLDivElement | null>(null);
  useImperativeHandle(ref, () => box.current as HTMLDivElement);
  useEffect(() => {
    box.current?.focus();
  }, [problem.at]);
  const copy = problem.key ? DECLINES[problem.key] : null;
  const title = fill(problem.title ?? copy?.title ?? "", problem.values ?? {});
  const body = fill(problem.body ?? copy?.body ?? "", problem.values ?? {});
  const actions = ((copy?.actions ?? []) as readonly DeclineAction[]).filter(
    (a) => !without.includes(a),
  );
  return (
    <div
      ref={box}
      role="alert"
      tabIndex={-1}
      data-testid="payment-alert"
      data-key={problem.key ?? ""}
      className="flex min-w-0 gap-3 rounded-lg border border-bad-line bg-bad-soft px-4 py-3 text-sm text-fg outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
    >
      <span className="mt-0.5 shrink-0 text-bad" aria-hidden="true">
        <AlertCircleIcon />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold text-fg-strong">{title}</p>
        {body && <p className="text-fg-secondary">{body}</p>}
        {actions.length > 0 && onAction && (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {actions.map((a, i) => (
              <button
                key={a}
                type="button"
                className={buttonClass(i === 0 ? "secondary" : "ghost", "sm")}
                onClick={() => onAction(a)}
              >
                {DECLINE_ACTION_LABEL[a]}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
