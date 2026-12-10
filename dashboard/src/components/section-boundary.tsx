"use client";

import { Component, type ReactNode } from "react";
import { reportClientError } from "@/lib/client-errors";

/**
 * One part of a page that fails alone: a render error inside it shows a small
 * line with Retry in its place, and the rest of the page stays. The error is
 * reported with the part's name.
 */
export class SectionBoundary extends Component<{ name: string; children: ReactNode }, { failed: boolean; attempt: number }> {
  state = { failed: false, attempt: 0 };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    reportClientError("render", error, this.props.name);
  }

  render() {
    if (!this.state.failed) return <div key={this.state.attempt} className="contents">{this.props.children}</div>;
    return (
      <div role="alert" data-testid="section-failed" data-section-name={this.props.name} className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg-secondary">
        Couldn&rsquo;t load this part
        <span aria-hidden="true"> · </span>
        <button type="button" onClick={() => this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }))} className="text-accent underline underline-offset-4 hover:no-underline" data-testid="section-retry">
          Retry
        </button>
      </div>
    );
  }
}
