"""Turns the light 2x PNGs from dashboard/e2e/landing-shots-*.spec.ts into the
site's pictures in public/shots/home (src/content/shots.ts). `npm run pictures`
runs it. Only pictures the site shows are written; every one keeps the specs'
mark (picture_files.py), and one without it is refused.

usage: python3 -I dashboard/scripts/home-shots.py RAW_DIR public/shots/home [name ...]
Needs Pillow with WebP and AVIF. Prints each picture's size for shots.ts.
"""
import sys
from pathlib import Path

from PIL import Image

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from picture_files import exif, read_picture, save_png  # noqa: E402

raw, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)

SIDEBAR = 504  # px at 2x: the dashboard's left menu

# site name: (raw file, crop) where crop is None for the full window,
# "main" for the content area beside the menu, at 16:10, "phone" for a
# whole phone screen, kept at its own width (750 at 2x), or "app" for a
# picture the spec already framed (the top bar and the page from the menu's
# edge down to the end of a whole row, card or group): it keeps its own
# height and every edge, so nothing of the page is cut into. ("top", n) keeps
# only the first n pixels at 2x: the part of a long sheet the site talks about.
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
    "navigator-give": ("navigator-give.png", ("top", 1030)),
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
shown = (Path(__file__).resolve().parents[2] / "src/content/shots.ts").read_text()


def save(im, stem, mark):
    im.save(out / f"{stem}.webp", "WEBP", quality=82, method=6, exif=exif(mark))
    im.save(out / f"{stem}.avif", "AVIF", quality=60, speed=4, exif=exif(mark))


for name, (src, crop) in JOBS.items():
    if only and name not in only:
        continue
    # home("prs"), narrow("prs") and "/shots/home/phone-prs.png" in shots.ts.
    if not only and not any(w in shown for w in (f'home("{name}"', f'narrow("{name.removeprefix("narrow-")}"' if name.startswith("narrow-") else "\0", f"/shots/home/{name}.png")):
        continue
    p = raw / src
    if not p.exists():
        print(f"{name}: missing {src}")
        continue
    im, mark = read_picture(p)
    if crop == "phone":
        save(im, f"{name}-{im.width}", mark)
        save_png(im, out / f"{name}.png", mark)
        print(f"{name}: width {im.width} height {im.height}")
        continue
    if isinstance(crop, tuple) and crop[0] == "top":
        im = im.crop((0, 0, im.width, crop[1]))
    elif crop and crop != "app":
        top = crop[1] if isinstance(crop, tuple) else 0
        w = im.width - SIDEBAR
        h = min(im.height - top, round(w * 10 / 16))
        im = im.crop((SIDEBAR, top, im.width, top + h))
    # Phones only ever take the 1280 wide crop of the hero.
    for width in (1280,) if name == "hero-main" else (1280, 2400):
        r = im if im.width <= width else im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        save(r, f"{name}-{width}", mark)
    fb = im.resize((1280, round(im.height * 1280 / im.width)), Image.LANCZOS)
    save_png(fb, out / f"{name}.png", mark)
    print(f"{name}: width {fb.width} height {fb.height}")
