"use client";

import { useEffect, useState } from "react";
import { Field, SettingsRow, Switch } from "@/components/settings";
import { useToast } from "@/components/toast";
import { buttonClass } from "@/components/ui";
import { takeoverApi, type TakeoverLimits, type TakeoverPolicy } from "@/lib/run-takeover";

type Times = Record<keyof TakeoverLimits, string>;
const texts = (l: TakeoverLimits): Times => ({ warn_min: String(l.warn_min), stop_min: String(l.stop_min), max_min: String(l.max_min) });

/** Whether people can take over cloud runs, and for how long. Only where this install can start the machines. */
export function TakeoverSettings({ edit }: { edit: boolean }) {
  const [saved, setSaved] = useState<TakeoverPolicy | null>(null);
  const [longest, setLongest] = useState<TakeoverLimits | null>(null);
  const [times, setTimes] = useState<Times | null>(null);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    takeoverApi
      .policy()
      .then((p) => {
        if (!p.possible) return;
        setSaved({ on: p.on, limits: p.limits });
        setLongest(p.longest);
        setTimes(texts(p.limits));
      })
      .catch(() => {});
  }, []);
  if (!saved || !longest || !times) return null;

  const save = async (next: TakeoverPolicy, done: string) => {
    setSaving(true);
    try {
      const p = await takeoverApi.savePolicy(next);
      setSaved(p);
      setTimes(texts(p.limits));
      toast(done, "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "That change wasn't saved.", "error");
    } finally {
      setSaving(false);
    }
  };
  const limits = { warn_min: Number(times.warn_min), stop_min: Number(times.stop_min), max_min: Number(times.max_min) };
  const fits =
    Object.values(limits).every((n) => Number.isInteger(n) && n > 0) &&
    limits.warn_min < limits.stop_min && limits.stop_min <= limits.max_min &&
    limits.warn_min <= longest.warn_min && limits.stop_min <= longest.stop_min && limits.max_min <= longest.max_min;
  const changed = JSON.stringify(times) !== JSON.stringify(texts(saved.limits));
  const field = (key: keyof TakeoverLimits, label: string) => (
    <Field label={label} help={`At most ${longest[key]} minutes.`} type="number" inputMode="numeric" min={1} max={longest[key]} disabled={!edit} value={times[key]} onChange={(e) => setTimes({ ...times, [key]: e.target.value })} unsaved={times[key] !== String(saved.limits[key])} />
  );

  return (
    <section aria-label="Taking over cloud runs" className="rounded-lg border border-line" data-testid="takeover-settings">
      <SettingsRow
        layout="toggle"
        label="People can take over cloud runs"
        help="A member can stop a cloud run and work on it in a terminal on its own machine, then give it back. Its time counts as build minutes. Turning this off saves and gives back every run a person has."
        control={({ labelId, helpId }) => (
          <Switch checked={saved.on} labelledBy={labelId} describedBy={helpId} disabled={!edit || saving} onChange={(on) => void save({ ...saved, on }, on ? "Members can take over cloud runs." : "Nobody can take over cloud runs now.")} />
        )}
      >
        {saved.on ? (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save({ on: true, limits }, "Times saved."); }}>
            <div className="grid gap-4 sm:grid-cols-3">
              {field("warn_min", "Warn after minutes without use")}
              {field("stop_min", "Save and give back after")}
              {field("max_min", "Longest takeover")}
            </div>
            {changed && !fits && <p role="alert" className="text-sm text-bad">The warning comes before giving back, and neither is longer than the longest takeover.</p>}
            {edit && changed && <button type="submit" disabled={!fits || saving} className={buttonClass("primary", "md")}>Save</button>}
          </form>
        ) : null}
      </SettingsRow>
    </section>
  );
}
