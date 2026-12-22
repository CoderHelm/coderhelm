"""Puts the pictures the specs took into docs/public/images, light and dark.

usage: python3 -I dashboard/scripts/docs-shots.py RAW_DIR docs/public/images name ...
(npm run pictures calls it.) e2e/docs-pictures.json says where each comes from.
A picture without the specs' mark (e2e/picture-font.ts) is refused.
"""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from picture_files import read_picture, save_png  # noqa: E402

raw, out, names = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3:]
listed = json.loads((Path(__file__).resolve().parent.parent / "e2e/docs-pictures.json").read_text())
bad = 0
for name in names:
    p = listed[name]
    for theme in ("",) if p.get("one_theme") else ("", "-dark"):
        src = raw / p["env"] / f"{p['raw']}{theme}.png"
        if not src.exists():
            print(f"{name}{theme}: {src} was not taken")
            bad += 1
            continue
        im, mark = read_picture(src)
        dest = out / f"{name}{theme}.png"
        dest.parent.mkdir(parents=True, exist_ok=True)
        save_png(im, dest, mark)
        print(f"{name}{theme}: {im.width}x{im.height}")
sys.exit(1 if bad else 0)
