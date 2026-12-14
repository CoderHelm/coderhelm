"use client";

import type { ReactNode, RefObject } from "react";
import { SidePanel } from "./modal";

/**
 * One item's details beside the list it came from: the shared right-side
 * panel (<SidePanel>, 40rem from `sm:` up, the whole screen on a phone) with
 * focus starting on the close button, since there is nothing to type.
 *
 * A drawer opened without a Radix trigger (a row's own button) passes that
 * button as `returnFocusTo`, so closing it puts focus back on the row.
 */
export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  actions,
  footer,
  testId,
  returnFocusTo,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** A short line under the title. */
  description?: ReactNode;
  /** Small buttons beside the close button (Copy id). */
  actions?: ReactNode;
  footer?: ReactNode;
  testId?: string;
  /** Where focus goes on close when nothing else claims it (the row that opened it). */
  returnFocusTo?: RefObject<HTMLElement | null>;
  children?: ReactNode;
}) {
  return (
    <SidePanel
      size="lg"
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      actions={actions}
      footer={footer}
      testId={testId}
      returnFocus={returnFocusTo}
      focusBody={false}
    >
      {children}
    </SidePanel>
  );
}
