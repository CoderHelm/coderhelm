"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/client-errors";

// ui-lint-allow-file page-header: the shell itself failed, so no component or stylesheet can be trusted here
// ui-lint-allow-file raw-hex: same, plain inline colors
// ui-lint-allow-file type-ramp: same, plain inline size
// The last resort: the shell itself failed. Plain markup, no app styles.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => reportClientError("render", error, "shell"), [error]);
  return (
    <html lang="en">
      <body style={{ background: "#0b0d10", color: "#e6e8eb", fontFamily: "system-ui, sans-serif", padding: "3rem 1rem", textAlign: "center" }}>
        <h1 style={{ fontSize: "1.25rem" }}>CoderHelm couldn&rsquo;t draw this page</h1>
        <p style={{ opacity: 0.7 }}>Nothing was changed.</p>
        <button type="button" onClick={reset} style={{ marginTop: "1rem", padding: "0.5rem 1rem" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
