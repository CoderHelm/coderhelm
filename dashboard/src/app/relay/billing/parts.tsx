"use client";

import type { ReactNode } from "react";
import { Page } from "@/components/page";
import { Skeleton } from "@/components/skeleton";

export function RelaySkeleton() {
  return (
    <Page>
      <div aria-busy="true" aria-label="Loading relay billing" data-testid="relay-loading" className="max-w-3xl space-y-6">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-4 w-96 max-w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    </Page>
  );
}

/** One fact about the install: a quiet name over its value. */
export function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-muted">{term}</dt>
      <dd className="mt-0.5 text-sm text-fg [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
