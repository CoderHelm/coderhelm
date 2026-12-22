"""Reads and writes pictures with the specs' mark (scripts/picture-stamp.mjs)."""
import hashlib
import io
import json
import struct
import sys
import zlib
from pathlib import Path

from PIL import Image

MARK = "coderhelm-picture "


def _chunks(png: bytes):
    at = 8
    while at < len(png):
        n = struct.unpack(">I", png[at : at + 4])[0]
        yield png[at + 4 : at + 8], png[at + 8 : at + 8 + n], png[at : at + 12 + n]
        at += 12 + n


def _hash(png: bytes) -> str:
    h = hashlib.sha256()
    for kind, data, _ in _chunks(png):
        if kind in (b"IHDR", b"PLTE", b"IDAT"):
            h.update(data)
    return h.hexdigest()[:32]


def read_picture(path: Path):
    """The picture and what its mark says; exits when it has none, or another picture's."""
    data = path.read_bytes()
    at = data.find(MARK.encode())
    mark = json.loads(data[at + len(MARK) : data.index(b"}", at) + 1]) if at >= 0 else None
    if not mark or mark.pop("data") != _hash(data):
        sys.exit(f"{path} was not saved by the picture specs: take it again with npm run pictures")
    return Image.open(io.BytesIO(data)).convert("RGB"), mark


def save_png(im: Image.Image, path: Path, mark: dict):
    """256 colors when that shows no difference worth seeing, with its mark."""
    buf = io.BytesIO()
    im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(buf, "PNG", optimize=True)
    png = buf.getvalue()
    body = b"tEXtComment\0" + (MARK + json.dumps({**mark, "data": _hash(png)}, separators=(",", ":"))).encode()
    chunk = struct.pack(">I", len(body) - 4) + body + struct.pack(">I", zlib.crc32(body))
    path.write_bytes(png[:33] + chunk + png[33:])


def exif(mark: dict) -> Image.Exif:
    """The mark as the image description of a WebP or AVIF."""
    e = Image.Exif()
    e[0x010E] = MARK + json.dumps(mark, separators=(",", ":"))
    return e
