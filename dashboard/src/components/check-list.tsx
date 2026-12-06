import { CheckIcon, XIcon } from "./icons";

export type CheckState = "pending" | "running" | "passed" | "failed";

export interface CheckItem {
  id: string;
  label: string;
  state: CheckState;
  detail?: string;
  /** Shown only for a failed check: the one thing to do next. */
  fix?: string;
}

const STATE_WORD: Record<CheckState, string> = {
  pending: "Waiting",
  running: "Checking…",
  passed: "Passed",
  failed: "Failed",
};

/** Named checks, each with its own state, a detail line and, when failed, what to do. */
export function CheckList({ items, label = "Checks" }: { items: CheckItem[]; label?: string }) {
  return (
    <ul aria-label={label} className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item.id} data-state={item.state} className="flex items-start gap-3">
          <CheckDot state={item.state} />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-fg">
              {item.label}
              <span
                className={`ml-2 text-xs font-medium ${
                  item.state === "passed" ? "text-good" : item.state === "failed" ? "text-bad" : "text-fg-subtle"
                }`}
              >
                {STATE_WORD[item.state]}
              </span>
            </p>
            {item.detail && <p className="text-fg-muted">{item.detail}</p>}
            {item.state === "failed" && item.fix && (
              <p role="alert" className="mt-1 text-bad-strong">
                <span className="font-semibold text-fg">What to do: </span>
                {item.fix}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function CheckDot({ state }: { state: CheckState }) {
  const base = "mt-0.5 w-6 h-6 shrink-0 rounded-full border flex items-center justify-center";
  if (state === "passed") {
    return <span aria-hidden="true" className={`${base} bg-good-solid border-good-solid text-fg-inverse`}><span className="scale-75"><CheckIcon /></span></span>;
  }
  if (state === "failed") {
    return <span aria-hidden="true" className={`${base} bg-bad-solid border-bad-solid text-fg-inverse`}><span className="scale-75"><XIcon /></span></span>;
  }
  if (state === "running") {
    return <span aria-hidden="true" className={`${base} border-line-emphasis border-t-fg animate-spin motion-reduce:animate-none`} />;
  }
  return <span aria-hidden="true" className={`${base} border-line-emphasis`} />;
}
