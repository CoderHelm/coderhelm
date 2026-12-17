"use client";

// "Notifications on this phone": on an iPhone or iPad in Safari, the step
// that adds CoderHelm to the Home Screen first (Web Push needs it, iOS 16.4
// and later); anywhere else, one button that asks the browser and turns
// them on. A notification never acts: a tap opens CoderHelm signed in.

import { useEffect, useState } from "react";
import { useToast } from "@/components/toast";
import { buttonClass } from "@/components/ui";
import { dismissedSteps, pushApi, pushState, PushError, turnOnPush, unblockSteps, type PushState } from "@/lib/push";

export function PhonePush({ onChanged }: { onChanged?: () => void }) {
  const { toast } = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    pushApi.key().then((k) => setAvailable(!!k.available)).catch(() => setAvailable(false));
    pushState().then(setState).catch(() => setState("unsupported"));
  }, []);

  if (!available || !state || state === "unsupported") return null;

  return (
    <section aria-labelledby="phone-push-h" className="rounded-lg border border-line bg-surface px-4 py-3" data-testid="phone-push">
      <h2 id="phone-push-h" className="text-sm font-medium text-fg-strong">Notifications on this phone</h2>
      {state === "add_to_home" && (
        <>
          <p className="mt-1 text-sm text-fg-secondary">An iPhone shows CoderHelm&rsquo;s notifications only from the Home Screen.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-fg-secondary" data-testid="add-to-home">
            <li>Tap Share in Safari&rsquo;s toolbar.</li>
            <li>Tap Add to Home Screen, then Add.</li>
            <li>Open CoderHelm from your Home Screen and come back here to turn notifications on.</li>
          </ol>
        </>
      )}
      {state === "blocked" && <p className="mt-1 text-sm text-fg-secondary">Notifications are off for CoderHelm in this browser. {unblockSteps()}</p>}
      {state === "on" && <p className="mt-1 text-sm text-fg-secondary">On. Choose which moments reach this phone in Settings, Notifications.</p>}
      {state === "off" && (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 basis-60 text-sm text-fg-secondary">Get a plan to read, a question or a waiting machine here. A tap opens CoderHelm.</p>
          <button
            type="button"
            className={buttonClass("primary", "sm")}
            disabled={busy}
            data-testid="phone-push-on"
            onClick={async () => {
              setBusy(true);
              try {
                const s = await turnOnPush();
                setState(s === "dismissed" ? "off" : s);
                if (s === "on") {
                  toast("Notifications are on for this phone", "success");
                  onChanged?.();
                } else if (s === "dismissed") toast(dismissedSteps(), "error");
                else if (s === "blocked") toast("The browser blocked notifications for CoderHelm. The steps to allow them are above.", "error");
              } catch (e) {
                toast(e instanceof PushError ? e.message : "Couldn't turn them on. Try again in a moment.", "error");
              } finally {
                setBusy(false);
              }
            }}
          >
            Turn on
          </button>
        </div>
      )}
    </section>
  );
}
