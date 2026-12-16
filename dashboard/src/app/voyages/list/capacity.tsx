import { CloudIcon, LaptopIcon } from "@/components/icons";
import type { CapacityTile } from "@/lib/voyages";
import { GaugeIcon, PersonIcon } from "../parts";

/** "of 4" to 4. */
function ofCount(of?: string): number | null {
  const m = of?.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

function TileIcon({ kind }: { kind: string }) {
  const box = "inline-flex h-3.5 w-3.5 shrink-0 [&_svg]:h-full [&_svg]:w-full";
  if (kind === "machine") return <span aria-hidden="true" className={box}><LaptopIcon /></span>;
  if (kind === "people") return <PersonIcon size={13} />;
  if (kind === "tokens") return <GaugeIcon size={13} />;
  return <span aria-hidden="true" className={box}><CloudIcon /></span>;
}

/**
 * Who has room this week, across the top of the list: the cloud, each
 * laptop, people, and the tokens spent (model cost is tokens, never money).
 * Each runner shows its slots as small bars, used ones blue.
 */
export function CapacityStrip({ tiles }: { tiles: CapacityTile[] }) {
  if (!tiles.length) return null;
  return (
    <div
      data-testid="capacity"
      className="grid min-w-0 grid-cols-2 divide-line rounded-lg border border-line bg-surface max-sm:[&>*:nth-child(odd)]:border-r max-sm:[&>*:nth-child(n+3)]:border-t max-sm:[&>*]:border-line sm:grid-cols-5 sm:divide-x"
    >
      {tiles.map((t, i) => {
        const of = ofCount(t.of);
        const used = Number.parseInt(t.value, 10);
        const slots = of && Number.isFinite(used) ? Array.from({ length: Math.min(of, 12) }, (_, k) => k < used) : null;
        const last = i === tiles.length - 1 && tiles.length % 2 === 1;
        return (
          <div key={`${t.kind}:${t.label}`} className={`min-w-0 px-4 py-3 ${last ? "max-sm:col-span-2 max-sm:!border-r-0" : ""}`} data-testid="capacity-tile">
            <div className="flex min-w-0 items-center gap-1.5 text-xs text-fg-muted">
              <TileIcon kind={t.kind} />
              <span className="truncate">{t.label}</span>
            </div>
            <p className="mt-1 text-lg font-semibold text-fg-strong text-numeric">
              {t.value}
              {t.of && <span className="text-sm font-normal text-fg-muted"> {t.of}</span>}
            </p>
            {slots ? (
              <div aria-hidden="true" className="mt-1.5 flex gap-0.5">
                {slots.map((on, k) => (
                  <span key={k} className={`h-1.5 w-4 rounded-full ${on ? "bg-info-solid" : "bg-control-hover"}`} />
                ))}
              </div>
            ) : null}
            <p className={`${slots ? "mt-1.5" : "mt-2.5"} text-xs text-fg-muted`}>{t.text}</p>
          </div>
        );
      })}
    </div>
  );
}
