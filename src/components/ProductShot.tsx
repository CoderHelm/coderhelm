import type { ShotId } from "@/content/types";
import { SHOTS } from "@/content/shots";

// The one frame every light picture of the product sits in, on the home page
// and the product pages alike: a quiet border, the site's radius and a soft
// shadow. The picture fills it, so it is the picture's only surface.
export const SHOT_FRAME = "overflow-hidden rounded-xl border border-line bg-panel shadow-[0_1px_2px_rgba(24,24,27,0.04),0_24px_48px_-24px_rgba(24,24,27,0.18)]";

// A light screenshot of the dashboard for the home page: AVIF, then WebP, at
// two widths each, with the PNG as the fallback. The width and height keep
// its space while it loads. The first picture on the page loads at once; the
// rest wait until they are near the screen.
export function ProductShot({ id, sizes, priority = false, className = "" }: { id: ShotId; sizes: string; priority?: boolean; className?: string }) {
  const s = SHOTS[id];
  const img = s.desktop;
  const base = img.src.replace(/\.png$/, "");
  const set = (ext: string) => (s.only ? `${base}-${s.only}.${ext} ${s.only}w` : `${base}-1280.${ext} 1280w, ${base}-2400.${ext} ${s.large ?? 2400}w`);
  // Phones get a crop without the dashboard's menu, or the page as a phone
  // shows it, so the words stay readable.
  const phoneBase = s.phone?.src.replace(/\.png$/, "");
  const phoneSet = (ext: string) => `${phoneBase}-${s.phone?.width}.${ext} ${s.phone?.width}w`;
  return (
    <picture className={className}>
      {s.phone && (
        <>
          <source media="(max-width: 639px)" type="image/avif" srcSet={phoneSet("avif")} sizes={sizes} width={s.phone.width} height={s.phone.height} />
          <source media="(max-width: 639px)" type="image/webp" srcSet={phoneSet("webp")} sizes={sizes} width={s.phone.width} height={s.phone.height} />
        </>
      )}
      <source type="image/avif" srcSet={set("avif")} sizes={sizes} />
      <source type="image/webp" srcSet={set("webp")} sizes={sizes} />
      <img
        src={img.src}
        width={img.width}
        height={img.height}
        alt={s.alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        className="block h-auto w-full"
      />
    </picture>
  );
}
