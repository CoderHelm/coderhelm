"use client";

import { useEffect } from "react";
import { Problem } from "@/components/problem";
import { reportClientError } from "@/lib/client-errors";

// A page that crashed while drawing: a short, calm message with Try again,
// inside the app shell, instead of the framework's full error screen.
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => reportClientError("render", error, "route"), [error]);
  return (
    <div className="mx-auto max-w-xl px-4 py-12" data-testid="route-error">
      <Problem title="This page couldn't be drawn" onRetry={reset} details={error.message}>
        Nothing was changed. Try again, and if it keeps happening, reload the page.
      </Problem>
    </div>
  );
}
