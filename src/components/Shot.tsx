import type { CSSProperties } from "react";
import type { ShotId } from "@/content/types";
import { SHOTS } from "@/content/shots";
import { fadeClass, ProductShot, SHOT_FRAME } from "./ProductShot";

// Every picture of the product is drawn at the same share of the width it was
// taken at, so the text in a small dialog and in a whole page comes out the
// same size, a little smaller than the page's own words. A picture is never
// wider than the page's column (1104px), and never taller than about one
// screen: past MAX_H (MAX_H_PHONE on phones) it is cut and fades out.
export const SHOT_SCALE = 0.75;
const COLUMN = 1104;
const MAX_H = 760;
const MAX_H_PHONE = 800;
const PHONE_W = 358;

export function shotWidth(id: ShotId): number {
  return Math.min(Math.round(SHOTS[id].css * SHOT_SCALE), COLUMN);
}

// Whether the picture is cut on wide screens, and on phones.
function cut(id: ShotId): { wide: boolean; phone: boolean } {
  const s = SHOTS[id];
  const w = shotWidth(id);
  const phoneImg = s.phone ?? s.desktop;
  return { wide: (s.desktop.height * w) / s.desktop.width > MAX_H, phone: (phoneImg.height * PHONE_W) / phoneImg.width > MAX_H_PHONE };
}

// Written out whole so Tailwind finds them (MAX_H_PHONE and MAX_H).
const CUT_PHONE = "max-sm:max-h-[800px] max-sm:[mask-image:linear-gradient(to_bottom,#000_calc(100%-48px),transparent)]";
const CUT_WIDE = "sm:max-h-[760px] sm:[mask-image:linear-gradient(to_bottom,#000_calc(100%-48px),transparent)]";

// A screenshot of the real dashboard. The light pictures made for the home
// page sit in the same frame there and here, at the same sizes; the dark ones
// keep the dashboard's own dark edge. Phones get the phone layout of the same
// page where there is one, so the text in the picture stays readable.
export function Shot({ id, caption }: { id: ShotId; caption: string }) {
  const s = SHOTS[id];
  const light = id.startsWith("home");
  const c = cut(id);
  const w = shotWidth(id);
  const style = { maxWidth: w } as CSSProperties;
  // The cut: a fixed height on each side of 640px, with a fade at the edge.
  const box = [c.phone ? CUT_PHONE : "", c.wide ? CUT_WIDE : "", "overflow-hidden"].join(" ");
  return (
    <figure className="mx-auto w-full min-w-0" style={style}>
      {light ? (
        <div className={SHOT_FRAME}>
          <div className={`${c.wide || c.phone ? box : ""} ${fadeClass(id) ?? ""}`}>
            <ProductShot id={id} sizes={`(min-width: ${w + 64}px) ${w}px, calc(100vw - 2rem)`} />
          </div>
        </div>
      ) : (
        <div className="screen overflow-hidden rounded-xl border border-line bg-panel">
          <div className={c.wide || c.phone ? box : ""}>
            <picture>
              {s.phone && <source media="(max-width: 639px)" srcSet={s.phone.src} width={s.phone.width} height={s.phone.height} />}
              <img src={s.desktop.src} width={s.desktop.width} height={s.desktop.height} alt={s.alt} loading="lazy" decoding="async" className="block h-auto w-full" />
            </picture>
          </div>
        </div>
      )}
      <figcaption className="mx-auto mt-4 max-w-2xl text-center text-[14px] leading-relaxed text-text-muted">{caption}</figcaption>
    </figure>
  );
}
