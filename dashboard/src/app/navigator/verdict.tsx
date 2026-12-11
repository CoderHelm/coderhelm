"use client";

// Will the sprint's tickets be done: one plain headline, how sure that is as a
// count of past sprints, a chart of tickets done day by day (this sprint so far
// and how past sprints went on from here), the ticket most likely to slip, and
// the counts worth opening, small and only when there is something to open.
// How it is worked out sits behind one disclosure.

import { cardClass } from "@/components/page";
import { focusRing } from "@/components/ui";
import type { CourseData } from "@/lib/navigator";
import { doneKnown, latePatternOf, sprintDays, sureOf, verdictOf, type Filter, type Show } from "@/lib/navigator-plan";

type Curve = NonNullable<CourseData["forecast"]["curve"]>;

/** The words of each count, after its number: "2 stuck". */
const COUNT_WORDS: Record<Show, string> = {
  stuck: "stuck",
  late: "likely late",
  noplan: "with no plan yet",
  coderhelm: "with CoderHelm",
  added: "added after the start",
};

export function Verdict({
  data,
  filters,
  show,
  onShow,
  onOpen,
}: {
  data: CourseData;
  filters: Filter[];
  show: string;
  onShow: (s: Show) => void;
  /** Opens one ticket. */
  onOpen?: (el: HTMLElement | null, key: string) => void;
}) {
  const v = verdictOf(data);
  const f = data.forecast;
  const scrum = data.board.kind === "scrum";
  const days = scrum ? sprintDays(data) : null;
  const sure = v.state === "risk" || v.state === "ok" ? sureOf(data) : null;
  const late = v.state === "risk" || v.state === "ok" ? latePatternOf(data) : null;
  const curve = scrum && f.curve && f.curve.days.length > 1 && doneKnown(f) ? f.curve : null;
  // Only counts there is something behind: a zero or an unknown is left out.
  const counts = filters.filter((x) => x.keys && x.keys.size > 0);
  const slip = v.state === "risk" ? f.at_risk[0] : undefined;
  const slipItem = slip ? data.items.find((i) => i.key === slip.key) : undefined;
  const mine = data.view === "mine";
  const progress = scrum && doneKnown(f) && v.state !== "ended" ? `${f.done} of ${f.total} done${days ? ` · ${days.left} of ${days.total} working days left` : ""}` : null;

  return (
    <section
      aria-label={scrum ? "Is the sprint on track" : "Flow"}
      data-testid="navigator-forecast"
      data-state={v.state}
      className={`${cardClass} grid gap-x-10 gap-y-5 sm:p-5 ${curve ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : ""}`}
    >
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">
        {progress && (
          <p className="text-xs text-fg-muted text-numeric" data-testid="navigator-progress">
            {progress}
          </p>
        )}
        <h2 className={`text-lg font-semibold text-fg-strong text-pretty ${progress ? "mt-1" : ""}`} data-testid="navigator-headline">
          {v.say}
        </h2>
        {sure && (
          <p className="mt-1 text-sm text-fg-secondary text-pretty" data-testid="navigator-sure">
            {sure}
          </p>
        )}
        {v.why && (
          <p className="mt-1 text-sm text-fg-muted text-pretty [overflow-wrap:anywhere]" data-testid="navigator-basis">
            {v.why}
          </p>
        )}
        {late && (
          <p className="mt-3 text-sm text-fg-secondary text-pretty" data-testid="navigator-late-pattern">
            {late}
          </p>
        )}
      </div>
      {curve && (
        <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1" data-testid="navigator-chart-wrap">
          <PaceChart curve={curve} total={f.total} mine={mine} endsAt={data.sprint?.end} />
        </div>
      )}
      <div className="min-w-0 lg:col-start-1 lg:row-start-2">
        {slip && (
          <div className="text-sm" data-testid="navigator-help">
            <p className="text-xs text-fg-muted">Most likely to slip</p>
            <button
              type="button"
              data-key={slip.key}
              onClick={(e) => (onOpen ? onOpen(e.currentTarget, slip.key) : onShow("late"))}
              className={`group mt-1 block rounded text-left text-fg ${focusRing}`}
            >
              <span className="font-medium text-fg-strong underline decoration-line-strong underline-offset-4 group-hover:decoration-fg">{slip.key}</span>
              {slipItem ? <span className="[overflow-wrap:anywhere] group-hover:underline group-hover:underline-offset-4"> {slipItem.title}</span> : null}
              <span aria-hidden="true" className="ml-1 text-fg-muted group-hover:text-fg">&#x203a;</span>
            </button>
            <p className="mt-0.5 text-fg-muted">{slip.reason}</p>
          </div>
        )}
        {counts.length > 0 && (
          <ul className={`${slip ? "mt-4" : ""} flex flex-wrap gap-x-4 gap-y-2 text-sm`} data-testid="navigator-facts">
            {counts.map((x) => (
              <li key={x.key}>
                <button
                  type="button"
                  aria-pressed={show === x.key}
                  onClick={() => onShow(x.key)}
                  data-testid="navigator-fact"
                  data-fact={x.key}
                  className={`rounded text-fg-secondary underline decoration-line-strong underline-offset-4 hover:text-fg aria-pressed:text-fg aria-pressed:decoration-fg ${focusRing}`}
                >
                  <span className="font-medium text-fg text-numeric">{x.keys!.size}</span> {x.key === "late" && x.keys!.size > 1 ? "likely late" : COUNT_WORDS[x.key]}
                </button>
              </li>
            ))}
          </ul>
        )}
        {scrum && v.state !== "early" && v.state !== "ended" && <Method data={data} mine={mine} />}
      </div>
    </section>
  );
}

const day = (s: number) => new Date(s * 1000).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const shortDay = (s: number) => new Date(s * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * Tickets done by working day: this sprint so far as a solid line, and from
 * today the average of how past sprints went on (dashed) inside the band from
 * the fewest to the most any of them finished. The dotted line on top is the
 * sprint's tickets. Weekends are left out.
 */
export function PaceChart({ curve, total, mine, endsAt }: { curve: Curve; total: number; mine: boolean; endsAt?: string | null }) {
  const n = curve.days.length;
  const today = Math.min(curve.today, n - 1);
  const proj = curve.likely && curve.low && curve.high && curve.likely.length === n - today ? { likely: curve.likely, low: curve.low, high: curve.high } : null;
  const top = Math.max(total, ...(proj?.high ?? []), ...curve.done, 1);
  // x: day boundaries 0..n (the end of day d is d + 1, the last one the sprint's end); now is the middle of today.
  const X = (b: number) => (b / n) * 100;
  const Y = (v: number) => 96 - (v / top) * 84;
  const now = today + 0.5;
  const doneNow = curve.done[today] ?? curve.done[curve.done.length - 1] ?? 0;
  const donePts = [[0, 0], ...curve.done.slice(0, today).map((v, d) => [d + 1, v]), [now, doneNow]];
  const line = (pts: number[][]) => pts.map(([b, v]) => `${X(b).toFixed(2)},${Y(v).toFixed(2)}`).join(" ");
  const likelyPts = proj ? [[now, doneNow], ...proj.likely.map((v, j) => [today + j + 1, v])] : [];
  const band = proj
    ? [[now, doneNow], ...proj.high.map((v, j) => [today + j + 1, v]), ...proj.low.map((v, j) => [today + j + 1, v]).reverse()]
    : [];
  const whose = mine ? "Your past sprints" : "The team\u2019s past sprints";
  const end = proj ? proj.likely[proj.likely.length - 1] : null;
  const label = `Tickets done by working day: ${doneNow} of ${total} by today${proj ? `; past sprints went on to about ${end} by the end (${proj.low[proj.low.length - 1]} to ${proj.high[proj.high.length - 1]})` : ""}.`;
  // The axis ends where the sprint does: its own end date when it is known.
  const endMs = endsAt ? Date.parse(endsAt) : NaN;
  const endText = Number.isFinite(endMs) ? new Date(endMs).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : shortDay(curve.days[n - 1]);
  // A label under today, and the first day and the end when they don't crowd it.
  const ticks = [
    { b: 0, text: shortDay(curve.days[0]), id: "first" },
    { b: now, text: "Today", id: "today" },
    { b: n, text: endText, id: "last" },
  ].filter((t) => t.id === "today" || Math.abs(X(t.b) - X(now)) > 16);
  /** A dot on a line, with its value beside it, placed in the plot's own percentages. */
  const Dot = ({ b, v, id, side }: { b: number; v: number; id: string; side: "above" | "left" }) => (
    <span className="pointer-events-none absolute" style={{ left: `${X(b)}%`, top: `${Y(v)}%` }} data-testid={id}>
      <span aria-hidden="true" className="absolute -left-1 -top-1 h-2 w-2 rounded-full bg-chart-1 ring-2 ring-surface" />
      <span className={`absolute whitespace-nowrap text-xs font-medium text-fg-strong text-numeric ${side === "above" ? "-top-6 -translate-x-1/2" : "-top-6 right-1.5"}`}>{v}</span>
    </span>
  );
  return (
    <figure className="m-0" data-testid="navigator-chart">
      <p className="text-xs text-fg-muted">Tickets done, by working day</p>
      <div className="relative mr-4 mt-3 h-36">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={label} className="absolute inset-0 h-full w-full overflow-visible">
          <line x1={0} x2={100} y1={Y(total)} y2={Y(total)} className="stroke-fg-subtle" strokeWidth={1} strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
          <line x1={0} x2={100} y1={96} y2={96} className="stroke-line-strong" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          {proj && <line x1={X(now)} x2={X(now)} y1={4} y2={96} className="stroke-line-strong" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
          {proj && <polygon points={line(band)} className="fill-chart-1" fillOpacity={0.3} data-testid="navigator-chart-band" />}
          {proj && <polyline points={line(likelyPts)} fill="none" className="stroke-chart-1" strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" data-testid="navigator-chart-likely" />}
          <polyline points={line(donePts)} fill="none" className="stroke-chart-1" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" data-testid="navigator-chart-done" />
          {curve.days.map((s, d) => {
            const v = d < today ? curve.done[d] : d === today ? doneNow : null;
            const j = d - today;
            const tip = v != null && d <= today ? `${day(s)}: ${v} done` : proj ? `${day(s)}: about ${proj.likely[j]} done (${proj.low[j]} to ${proj.high[j]})` : day(s);
            return (
              <rect key={s} x={X(d)} y={0} width={100 / n} height={100} fill="transparent">
                <title>{tip}</title>
              </rect>
            );
          })}
        </svg>
        {/* The sprint's tickets, named at the end of their line. */}
        <span className="absolute -right-4 -translate-y-1/2 text-xs text-fg-muted text-numeric" style={{ top: `${Y(total)}%` }} data-testid="navigator-chart-total">
          {total}
        </span>
        <Dot b={now} v={doneNow} id="navigator-chart-now" side="above" />
        {proj && end != null && <Dot b={n} v={end} id="navigator-chart-end" side="left" />}
      </div>
      <div className="relative mr-4 mt-1 h-4 text-xs text-fg-muted" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t.id} className={`absolute top-0 whitespace-nowrap ${t.id === "today" ? "text-fg-secondary" : ""}`} style={{ left: `${X(t.b)}%`, transform: t.id === "first" ? "none" : t.id === "last" ? "translateX(-100%)" : "translateX(-50%)" }} data-testid={`navigator-chart-tick-${t.id}`}>
            {t.text}
          </span>
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted" data-testid="navigator-chart-legend">
        <li className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-0.5 w-4 rounded-full bg-chart-1" />
          Done so far
        </li>
        {proj && (
          <li className="inline-flex items-center gap-1.5">
            <svg aria-hidden="true" viewBox="0 0 16 8" className="h-2 w-4">
              <line x1={0} x2={16} y1={4} y2={4} className="stroke-chart-1" strokeWidth={2} strokeDasharray="4 2" />
            </svg>
            {whose} from here
          </li>
        )}
        {proj && (
          <li className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-4 rounded-sm bg-chart-1/30" />
            Range of {mine ? "your" : "the team\u2019s"} past sprints
          </li>
        )}
        <li className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" viewBox="0 0 16 8" className="h-2 w-4">
            <line x1={0} x2={16} y1={4} y2={4} className="stroke-fg-subtle" strokeWidth={1} strokeDasharray="2 3" />
          </svg>
          Tickets in the sprint
        </li>
      </ul>
    </figure>
  );
}

/** How the forecast is worked out, behind one disclosure, with the sprints it is read from. */
function Method({ data, mine }: { data: CourseData; mine: boolean }) {
  const f = data.forecast;
  const p = f.pace;
  const past = p?.past ?? null;
  const open = p?.open ?? f.total - (f.done ?? 0);
  const done = f.done ?? 0;
  const whose = mine && p?.source !== "team_share" ? "your" : "the team’s";
  const from =
    p?.source === "own_pull_requests"
      ? `Your merged pull requests in your last ${past?.length ?? p?.sprints} sprints about as long as this one. Tickets that joined a sprint later are counted too.`
      : p?.source === "own_jira"
        ? `Your finished tickets in Jira, in your last ${past?.length ?? p?.sprints} sprints about as long as this one.`
        : p?.source === "team"
          ? `The team’s finished tickets in its last ${past?.length ?? p?.sprints} sprints about as long as this one.`
          : null;
  const curve = f.curve;
  const proj = curve?.likely && curve.low && curve.high ? curve : null;
  return (
    <details className="group mt-4 text-sm first:mt-0 text-fg-secondary" data-testid="navigator-method">
      <summary className={`inline-flex cursor-pointer list-none items-center gap-1 rounded text-fg-muted hover:text-fg ${focusRing}`}>
        <span aria-hidden="true" className="inline-block transition-transform group-open:rotate-90 motion-reduce:transition-none">
          &#x203a;
        </span>
        How this is worked out
      </summary>
      <div className="mt-3 max-w-xl space-y-3">
        {past && past.length > 0 && from ? (
          <>
            <p>
              {from} For each one: how many more were finished after the point this sprint is at now. No sprint counts for more than the {open} still open.
            </p>
            <table className="w-full text-left text-sm" data-testid="navigator-past">
              <thead className="text-xs text-fg-muted">
                <tr>
                  <th scope="col" className="py-1 pr-4 font-medium">Sprint</th>
                  <th scope="col" className="py-1 pr-4 text-right font-medium">Finished from here</th>
                  <th scope="col" className="py-1 text-right font-medium">Counts as</th>
                </tr>
              </thead>
              <tbody>
                {past.map((s, i) => (
                  <tr key={i} className="border-t border-line">
                    <td className="py-1.5 pr-4 [overflow-wrap:anywhere]">{s.name}</td>
                    <td className="py-1.5 pr-4 text-right text-numeric">{s.more}</td>
                    <td className="py-1.5 text-right text-numeric">{Math.min(s.more, open)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Likely is the {done} done plus their average{f.likely_done != null ? `: ${f.likely_done}` : ""}.
              {p?.at_least ? ` Very likely is what all but the fewest reached: ${p.at_least.done}.` : ""}
              {proj ? " The band on the chart runs from the fewest to the most of them, day by day." : ""}
            </p>
            {p?.halves && p.halves.all > 0 && (
              <p data-testid="navigator-halves">
                {p.halves.second} of the {p.halves.all} tickets {whose === "your" ? "you" : "the team"} finished in those sprints were finished in their second half.
              </p>
            )}
          </>
        ) : (
          f.basis && <p data-testid="navigator-basis-full">{f.basis}</p>
        )}
      </div>
    </details>
  );
}
