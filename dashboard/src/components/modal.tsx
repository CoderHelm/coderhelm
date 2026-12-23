"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { createContext, isValidElement, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { dangerButton, focusRing, secondaryButton } from "./ui";

/**
 * The element a popover inside a modal portals into. A popover portaled to
 * <body> would sit outside the modal: the modal's scroll lock would swallow
 * its wheel events and its outside-click check would close the modal. Inside
 * the modal's own box it is still `position: fixed`, so the modal's scrolling
 * body never clips it.
 */
const ModalLayer = createContext<HTMLElement | null>(null);
export function useModalLayer(): HTMLElement | null {
  return useContext(ModalLayer);
}

const FooterSlot = createContext<HTMLElement | null>(null);

/**
 * Closes the dialog or panel it is called in, through the unsaved-changes
 * guard: a Cancel button in a form calls this instead of `onOpenChange(false)`,
 * so a form with changes asks before it throws them away. Outside a dialog it
 * returns null.
 */
const CloseContext = createContext<(() => void) | null>(null);
export function useModalClose(): (() => void) | null {
  return useContext(CloseContext);
}

/** The Cancel button of a form in a dialog or panel: closes it through the unsaved-changes guard. */
export function ModalCancel({
  children = "Cancel",
  className = secondaryButton,
  disabled,
  testId,
}: {
  children?: ReactNode;
  className?: string;
  disabled?: boolean;
  testId?: string;
}) {
  const close = useModalClose();
  return (
    <button type="button" className={className} disabled={disabled} data-testid={testId} onClick={() => close?.()}>
      {children}
    </button>
  );
}

/**
 * The dialog's button row, from inside a form component rendered in the
 * body: it is drawn in the pinned footer. A submit button there sits outside
 * the <form> element, so give the form an id and the button `form={id}`.
 */
export function ModalFooter({ children }: { children: ReactNode }) {
  const slot = useContext(FooterSlot);
  if (!slot) return <div className={`mt-4 ${modalActions}`}>{children}</div>;
  return createPortal(<div className={modalActions}>{children}</div>, slot);
}

/** The button row every dialog ends with: Cancel first, the main action last (on top on a phone). */
export const modalActions = "flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end";

/** The `footer` as the button row: a footer that brings its own box keeps it, bare buttons get the row. */
const footerRow = (footer: ReactNode) => (isValidElement(footer) && footer.type !== "div" ? <div className={modalActions}>{footer}</div> : footer);

/**
 * The right-side panel: the one place a long or form-heavy create or edit
 * flow, and an item's details, open. A full-height panel on the right from
 * `sm:` up (34rem by default, `size="lg"` 40rem, `size="xl"` 44rem and 68rem
 * from `xl:`), the whole screen on a phone. The title row and the footer stay
 * put, so Cancel and the main button are always on screen; only the body
 * scrolls. Pass `dirty` and closing it with changes asks first.
 *
 * Short questions (a yes/no, one or two fields) stay a small centred <Modal>.
 */
export function SidePanel({
  size = "md",
  ...props
}: Omit<Parameters<typeof Modal>[0], "side" | "wide" | "sheet"> & { size?: "md" | "lg" | "xl" }) {
  return <Modal {...props} side={size} />;
}

/**
 * The one dialog. Radix supplies the focus trap, Escape, the scroll lock on
 * the page behind (with the scrollbar gap kept, so nothing shifts),
 * `aria-modal` and the return of focus to the button that opened it.
 *
 * Layout: the title row and the `footer` stay put; only the body scrolls, so
 * the main button is always on screen however long the form is. From `sm:`
   * up it is a centred card no taller than the screen less a margin (or, with
   * `side`, a full-height panel on the right); on a phone it fills the screen
   * with the footer above the home indicator, or, with `sheet`, rises from the
   * bottom only as tall as its content (a short question that would look lost
   * on a whole screen).
 *
 * Pass `onSubmit` and the body and footer become one <form>: Enter submits,
 * and a `type="submit"` button in the footer submits it.
 */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  returnFocus,
  wide = false,
  sheet = false,
  side = false,
  dirty = false,
  actions,
  focusBody = true,
  footer,
  onSubmit,
  testId,
  role,
  initialFocus,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Room for a longer form (a list of checkboxes): wider from `sm:` up. `"xl"` widens it again
   * from `lg:` up, for a body with two columns (a picker beside what is picked). `"md"` is a little
   * wider than the default, for options with a line of help each. */
  wide?: boolean | "md" | "xl";
  /** A short form: on a phone a bottom sheet as tall as its content instead of the whole screen, and
   * no rules between the title, the body and the buttons (nothing long enough to scroll under them). */
  sheet?: boolean;
  /** A full-height panel on the right instead of a centred card (a phone still gets the whole
   * screen): use <SidePanel>, which sets it. `true` and `"md"` are 34rem wide, `"lg"` 40rem,
   * `"xl"` 44rem and 68rem from `xl:`. */
  side?: boolean | "md" | "lg" | "xl";
  /** The form has changes: Escape, the close button, a click outside and `useModalClose()` ask
   * "Discard your changes?" in the footer before closing. */
  dirty?: boolean;
  /** Small buttons beside the close button (Copy id). */
  actions?: ReactNode;
  /** False: focus starts on the close button rather than the body's first control (a details
   * panel with nothing to type). */
  focusBody?: boolean;
  /** Where focus goes on close when the dialog was not opened by a Radix trigger (e.g. from the address). */
  returnFocus?: React.RefObject<HTMLElement | null>;
  /** The button row: plain buttons are laid out with `modalActions`. Always visible. */
  footer?: ReactNode;
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  testId?: string;
  /** `alertdialog` for a yes/no question. */
  role?: "dialog" | "alertdialog";
  /** Selector of the element to focus on open (default: the body's first field). */
  initialFocus?: string;
  children?: ReactNode;
}) {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  // Asking "Discard your changes?" before closing a dirty form.
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!open || !dirty) setAsking(false);
  }, [open, dirty]);
  const keepRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (asking) keepRef.current?.focus();
  }, [asking]);
  const change = (next: boolean) => {
    if (!next && dirty) {
      setAsking(true);
      return;
    }
    onOpenChange(next);
  };
  const requestClose = () => change(false);
  const box = useRef<HTMLDivElement | null>(null);
  // The element that had focus when the dialog opened. Radix gives focus back
  // to it on close, but not when the page unmounts the whole dialog with the
  // close (`{editing && <Editor />}`); then focus would fall to <body>.
  const opener = useRef<HTMLElement | null>(null);
  if (open && !opener.current && typeof document !== "undefined") {
    const a = document.activeElement;
    opener.current = a instanceof HTMLElement && a !== document.body ? a : null;
  }
  useEffect(() => {
    if (!open) return;
    const ref = opener;
    const el = returnFocus?.current ?? ref.current;
    return () => {
      ref.current = null;
      window.setTimeout(() => {
        const a = document.activeElement;
        if (el?.isConnected && (!a || a === document.body)) el.focus();
      }, 0);
    };
  }, [open, returnFocus]);
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  // A sheet draws no rule above its buttons, unless the body is taller than
  // the screen and scrolls under them: then the rule shows where it is cut.
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    if (!sheet || !bodyEl) return;
    const measure = () => setOverflows(bodyEl.scrollHeight > bodyEl.clientHeight + 1);
    const ro = new ResizeObserver(measure);
    ro.observe(bodyEl);
    for (const c of Array.from(bodyEl.children)) ro.observe(c);
    measure();
    return () => ro.disconnect();
  }, [sheet, bodyEl]);
  // A dialog with nothing in its body (a yes/no question: the title, the
  // description and the buttons) draws no body at all: no empty padded band
  // between two rules. The title row then drops its rule (below), so at most
  // one rule sits above the buttons, and the footer keeps its place at the
  // bottom of a full-screen dialog on a phone (`mt-auto`).
  const body = (
    <div
      ref={setBodyEl}
      data-modal-body
      {...(side ? { "data-drawer-body": "" } : {})}
      className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 empty:hidden ${side ? "py-5" : "py-4"}`}
    >
      {children}
    </div>
  );
  // One pinned footer: the `footer` prop, or whatever a <ModalFooter> in the
  // body portals in. Hidden while empty.
  const foot = (
    <div
      ref={setSlot}
      data-modal-footer
      className={`mt-auto shrink-0 bg-raised px-5 empty:hidden ${sheet ? `border-t pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 ${overflows ? "border-line" : "border-transparent"}` : "border-t border-line pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3"}`}
    >
      {asking ? null : footerRow(footer)}
    </div>
  );
  // The guard's question takes the footer's place, so it is where the
  // buttons were and nothing below it can be missed.
  const guard = asking ? (
    <div
      data-modal-guard
      role="alert"
      className="mt-auto shrink-0 border-t border-line bg-raised px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-fg">Discard your changes?</p>
        <div className={modalActions}>
          <button ref={keepRef} type="button" className={secondaryButton} onClick={() => setAsking(false)}>
            Keep editing
          </button>
          <button
            type="button"
            className={dangerButton}
            onClick={() => {
              setAsking(false);
              onOpenChange(false);
            }}
          >
            Discard
          </button>
        </div>
      </div>
    </div>
  ) : null;
  return (
    <Dialog.Root open={open} onOpenChange={change}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-scrim" />
        <Dialog.Content
          ref={(el) => {
            box.current = el;
            setLayer(el);
          }}
          {...(role ? { role } : {})}
          {...(testId ? { "data-testid": testId } : {})}
          data-modal
          {...(side ? { "data-drawer": "", "data-side-panel": "" } : {})}
          {...(description ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={(e) => {
            // The named element, else the first field of the body, else
            // Radix's default (the first focusable: the close button).
            if (!focusBody && !initialFocus) return;
            const el = initialFocus
              ? box.current?.querySelector<HTMLElement>(initialFocus)
              : box.current?.querySelector<HTMLElement>(
                  "[data-modal-body] :is(input:not([type=hidden]), select, textarea, button, [tabindex='0']):not(:disabled)",
                );
            if (!el) return;
            e.preventDefault();
            el.focus();
          }}
          onCloseAutoFocus={(e) => {
            if (!returnFocus?.current) return;
            e.preventDefault();
            returnFocus.current.focus();
          }}
          className={`fixed z-[61] flex flex-col overflow-hidden bg-raised shadow-dialog ${sheet ? "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-xl border-t border-line" : "inset-0 h-[100dvh]"} ${
            side
              ? `sm:inset-y-0 sm:left-auto sm:right-0 sm:h-[100dvh] sm:max-h-none sm:rounded-none sm:border-0 sm:border-l sm:border-line ${
                  side === "xl" ? "sm:w-[min(44rem,100vw)] xl:w-[min(68rem,100vw)]" : side === "lg" ? "sm:w-[min(40rem,100vw)]" : "sm:w-[min(34rem,100vw)]"
                }`
              : `sm:inset-x-4 sm:bottom-auto sm:top-[8dvh] sm:mx-auto sm:h-auto sm:max-h-[84dvh] sm:rounded-xl sm:border sm:border-line ${wide === "xl" ? "sm:max-w-2xl lg:max-w-4xl" : wide === "md" ? "sm:max-w-lg" : wide ? "sm:max-w-2xl" : "sm:max-w-md"}`
          }`}
        >
          <div
            data-modal-head
            className={`flex shrink-0 items-start justify-between gap-3 px-5 ${sheet ? "pb-1 pt-5 [&:has(+[data-modal-body]:empty)]:pb-3" : "border-b border-line pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-4 [&:has(+[data-modal-body]:empty)]:border-b-0 [&:has(+[data-modal-body]:empty)]:pb-4"}`}
          >
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-base font-semibold text-fg [overflow-wrap:anywhere]">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-1 text-sm text-fg-muted">{description}</Dialog.Description>}
            </div>
            <div className="-mt-1 flex shrink-0 items-center gap-1">
            {actions}
            <Dialog.Close
              aria-label="Close"
              className={`-mr-1 inline-flex h-8 w-8 max-md:h-11 max-md:w-11 shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-control hover:text-fg ${focusRing}`}
            >
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="6" y1="6" x2="18" y2="18" />
                <line x1="18" y1="6" x2="6" y2="18" />
              </svg>
            </Dialog.Close>
            </div>
          </div>
          <CloseContext.Provider value={requestClose}>
          <ModalLayer.Provider value={layer}>
          <FooterSlot.Provider value={slot}>
            {onSubmit ? (
              <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
                {body}
                <div className={asking ? "hidden" : "contents"}>{foot}</div>
                {guard}
              </form>
            ) : (
              <>
                {body}
                <div className={asking ? "hidden" : "contents"}>{foot}</div>
                {guard}
              </>
            )}
          </FooterSlot.Provider>
          </ModalLayer.Provider>
          </CloseContext.Provider>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
