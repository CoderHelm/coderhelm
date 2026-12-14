import type { ShotId } from "@/content/types";
import { SHOTS } from "@/content/shots";
import { ProductShot, SHOT_FRAME } from "./ProductShot";

// A screenshot of the real dashboard. The light pictures made for the home
// page sit in the same frame there and here, at the same sizes; the dark ones
// keep the dashboard's own dark edge. Phones get the phone layout of the same
// page where there is one, so the text in the picture stays readable.
export function Shot({ id, caption }: { id: ShotId; caption: string }) {
  const s = SHOTS[id];
  const light = id.startsWith("home");
  return (
    <figure className="mx-auto w-full min-w-0 max-w-4xl">
      {light ? (
        <div className={SHOT_FRAME}>
          <div className={s.fade ? (s.phone ? "sm:[mask-image:linear-gradient(to_bottom,#000_calc(100%-48px),transparent)]" : "[mask-image:linear-gradient(to_bottom,#000_calc(100%-48px),transparent)]") : undefined}>
            <ProductShot id={id} sizes="(min-width: 960px) 896px, calc(100vw - 2rem)" />
          </div>
        </div>
      ) : (
        <div className="screen overflow-hidden rounded-xl border border-line bg-panel">
          <picture>
            {s.phone && <source media="(max-width: 639px)" srcSet={s.phone.src} width={s.phone.width} height={s.phone.height} />}
            <img src={s.desktop.src} width={s.desktop.width} height={s.desktop.height} alt={s.alt} loading="lazy" decoding="async" className="block h-auto w-full" />
          </picture>
        </div>
      )}
      <figcaption className="mx-auto mt-4 max-w-2xl text-center text-[14px] leading-relaxed text-text-muted">{caption}</figcaption>
    </figure>
  );
}
