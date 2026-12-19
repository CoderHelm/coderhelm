"use client";

import { focusRing } from "./ui";
import { moreWords } from "@/lib/notice-words";

/**
 * The one "N more" control: a real button that says what is hidden ("2 more
 * pull requests") and shows it in place, then "Show fewer". Anything that
 * folds part of a list uses it, so no "+2" is ever plain text a person
 * tries to click.
 */
export function MoreButton({
  hidden,
  noun,
  plural,
  open,
  onToggle,
  controls,
  className = "",
  testId,
}: {
  /** How many are folded away. */
  hidden: number;
  noun: string;
  plural?: string;
  open: boolean;
  onToggle: () => void;
  /** The id of the list it opens. */
  controls?: string;
  className?: string;
  testId?: string;
}) {
  if (hidden <= 0) return null;
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className={`inline-flex items-center rounded text-xs text-accent underline-offset-4 hover:underline max-md:min-h-11 ${focusRing} ${className}`}
      data-testid={testId}
    >
      {open ? "Show fewer" : moreWords(hidden, noun, plural)}
    </button>
  );
}
