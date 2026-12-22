"""Makes the pictures of coderhelm.com's feature pages (public/shots/*.webp,
named in src/content/shots.ts) from the 2x PNGs `npm run pictures` takes. Every
one keeps the specs' mark (picture_files.py), and one without it is refused.

usage: python3 -I dashboard/scripts/site-shots.py RAW_DIR public/shots
Prints each picture's size for shots.ts.
"""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from picture_files import exif, read_picture  # noqa: E402

raw, out = Path(sys.argv[1]), Path(sys.argv[2])

LANDING, SITE = "LANDING_SHOTS_DIR", "SITE_SHOTS_DIR"

# site name: (folder, raw file, crop). The crop is left, top, right, bottom in
# CSS pixels; None keeps the whole picture.
JOBS = {
    "chat": (SITE, "chat-steps-1440.png", (440, 132, 1224, 752)),
    "chat-phone": (SITE, "chat-steps-390.png", None),
    "knowledge": (LANDING, "knowledge.png", None),
    "knowledge-phone": (LANDING, "knowledge-phone.png", None),
    "setup": (SITE, "setup-failing-1440.png", (228, 0, 1436, 926)),
    "setup-phone": (SITE, "setup-failing-390.png", (0, 0, 390, 700)),
    "kb-base": (LANDING, "kb-base.png", None),
    "kb-base-phone": (LANDING, "kb-base-phone.png", None),
    "kb-usage": (LANDING, "kb-usage.png", None),
    "kb-usage-phone": (LANDING, "kb-usage-phone.png", None),
    "setup-results": (LANDING, "setup-results.png", None),
    "setup-results-phone": (LANDING, "setup-results-phone.png", None),
    "infra": (LANDING, "infra.png", None),
    "infra-phone": (LANDING, "infra-phone.png", None),
}

missing = 0
for name, (folder, src, crop) in JOBS.items():
    p = raw / folder / src
    if not p.exists():
        print(f"{name}: not taken ({p})")
        missing += 1
        continue
    im, mark = read_picture(p)
    if crop:
        left, top, right, bottom = (round(n * mark["scale"]) for n in crop)
        im = im.crop((left, top, min(right, im.width), min(bottom, im.height)))
    im.save(out / f"{name}.webp", "WEBP", quality=84, method=6, exif=exif(mark))
    print(f"{name}: width {im.width} height {im.height}")
sys.exit(1 if missing else 0)
