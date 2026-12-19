"""Turns the light 2x PNGs from dashboard/e2e/landing-shots-*.spec.ts into the
home page's pictures in public/shots/home (src/content/shots.ts).

usage: python3 -I dashboard/scripts/home-shots.py RAW_DIR public/shots/home [name ...]
Needs Pillow with WebP and AVIF. Prints each picture's size for shots.ts.
"""
import sys
from pathlib import Path
from PIL import Image

raw, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)

SIDEBAR = 504  # px at 2x: the dashboard's left menu

# site name: (raw file, crop) where crop is None for the full window,
# "main" for the content area beside the menu, at 16:10, "phone" for a
# whole phone screen, kept at its own width (750 at 2x), or "app" for a
# picture the spec already framed (the top bar and the page from the menu's
# edge down to the end of a whole row, card or group): it keeps its own
# height and every edge, so nothing of the page is cut into.
JOBS = {
    "hero": ("run.png", None),
    "hero-main": ("run.png", "main"),  # the hero on phones, without the menu
    "run": ("run-activity.png", "main"),
    "review-session": ("review-session.png", "app"),
    "review-steps": ("review-steps.png", "app"),
    "review-overview": ("review-overview.png", "app"),
    "alert": ("alert.png", "main"),
    "alert-card": ("alert-card.png", "app"),
    "release": ("release.png", "main"),
    "chat": ("chat.png", ("main", 270)),
    "app-map": ("app-map.png", None),
    "prs": ("prs.png", "app"),
    "prs-overview": ("prs-overview.png", "app"),
    "foryou": ("foryou.png", "app"),
    "navigator": ("navigator-board.png", "app"),
    "navigator-order": ("navigator-order.png", "app"),
    "navigator-give": ("navigator-give.png", "app"),
    "navigator-mine": ("navigator-mine.png", "app"),
    "prs-aging": ("prs-aging.png", "app"),
    "prs-kept": ("prs-kept.png", "app"),
    "strategies": ("strategies.png", "app"),
    "voyage": ("voyage.png", "app"),
    "voyages-empty": ("voyages-empty.png", "app"),
    "voyage-breakdown": ("voyage-breakdown.png", "app"),
    "voyage-people": ("voyage-people.png", "app"),
    "voyage-give": ("voyage-give.png", "app"),
    "learning": ("learning.png", "app"),
    "token-limits": ("token-limits.png", "app"),
    "token-prices": ("token-prices.png", "app"),
    "local-run": ("local-run.png", "app"),
    "local-machine": ("local-machine.png", "app"),
    "local-install": ("local-install.png", "app"),
    "team-rules": ("team-rules.png", "app"),
    "mcp-consent": ("mcp-consent.png", "app"),
    "where-work-runs": ("where-work-runs.png", "app"),
    "phone-navigator": ("phone-navigator.png", "phone"),
    "phone-token-limits": ("phone-token-limits.png", "phone"),
    "phone-token-prices": ("phone-token-prices.png", "phone"),
    "phone-prs": ("phone-prs.png", "phone"),
    "phone-prs-aging": ("phone-prs-aging.png", "phone"),
    # The home page's desktop pictures as a phone draws them, served at
    # narrow widths (LANDING_PHONE=1, landing-shots-kit.ts).
    "narrow-run": ("narrow-run-activity.png", "phone"),
    "narrow-review-session": ("narrow-review-session.png", "phone"),
    "narrow-review-steps": ("narrow-review-steps.png", "phone"),
    "narrow-review-overview": ("narrow-review-overview.png", "phone"),
    "narrow-alert": ("narrow-alert.png", "phone"),
    "narrow-mcp-consent": ("narrow-mcp-consent.png", "phone"),
    "narrow-team-rules": ("narrow-team-rules.png", "phone"),
    "narrow-release": ("narrow-release.png", "phone"),
    "narrow-chat": ("narrow-chat.png", "phone"),
    "narrow-app-map": ("narrow-app-map.png", "phone"),
    "narrow-prs": ("narrow-prs.png", "phone"),
    "narrow-foryou": ("narrow-foryou.png", "phone"),
    "narrow-navigator": ("narrow-navigator-board.png", "phone"),
    "narrow-learning": ("narrow-learning.png", "phone"),
    "narrow-local-run": ("narrow-local-run.png", "phone"),
    "narrow-local-machine": ("narrow-local-machine.png", "phone"),
    "narrow-local-install": ("narrow-local-install.png", "phone"),
    "narrow-voyage": ("narrow-voyage.png", "phone"),
    "phone-prs-kept": ("phone-prs-kept.png", "phone"),
    "phone-prs-overview": ("phone-prs-overview.png", "phone"),
    "phone-merge": ("phone-merge.png", "phone"),
}

only = set(sys.argv[3:])
for name, (src, crop) in JOBS.items():
    if only and name not in only:
        continue
    p = raw / src
    if not p.exists():
        print(f"{name}: missing {src}")
        continue
    im = Image.open(p).convert("RGB")
    if crop == "phone":
        im.save(out / f"{name}-{im.width}.webp", "WEBP", quality=82, method=6)
        im.save(out / f"{name}-{im.width}.avif", "AVIF", quality=60, speed=4)
        im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(out / f"{name}.png", optimize=True)
        print(f"{name}: width {im.width} height {im.height}")
        continue
    if crop and crop != "app":
        top = crop[1] if isinstance(crop, tuple) else 0
        w = im.width - SIDEBAR
        h = min(im.height - top, round(w * 10 / 16))
        im = im.crop((SIDEBAR, top, im.width, top + h))
    # Phones only ever take the 1280 wide crop of the hero.
    for width in (1280,) if name == "hero-main" else (1280, 2400):
        r = im if im.width <= width else im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        r.save(out / f"{name}-{width}.webp", "WEBP", quality=82, method=6)
        r.save(out / f"{name}-{width}.avif", "AVIF", quality=60, speed=4)
    fb = im.resize((1280, round(im.height * 1280 / im.width)), Image.LANCZOS)
    fb.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(out / f"{name}.png", optimize=True)
    print(f"{name}: width {fb.width} height {fb.height}")
