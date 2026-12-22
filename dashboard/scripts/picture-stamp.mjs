// The mark a picture of the dashboard carries once the picture specs took it
// with the right font at 2x (e2e/picture-font.ts writes it, home-shots.py and
// docs-shots.py carry it over, docs/scripts/pictures.test.mjs refuses a
// committed picture without it).
//
// It is a line of plain text inside the file (a PNG tEXt chunk, or the EXIF
// description of a WebP or AVIF): `coderhelm-picture {json}`. In a PNG,
// `data` is the hash of the picture's own bytes, so a mark copied onto
// another picture doesn't count.
import crypto from "node:crypto";
import zlib from "node:zlib";

export const MARK = "coderhelm-picture ";
/** The fonts pictures are drawn in. Change them here and retake every picture. */
export const FONTS = { sans: "Inter 5.3.2 at 97.5%", mono: "Geist Mono 5.3.1" };
export const MIN_SCALE = 2;

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Every chunk of a PNG: [{ type, data, start, end }]. */
export function chunks(png) {
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG");
  const out = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    out.push({ type: png.toString("latin1", at + 4, at + 8), data: png.subarray(at + 8, at + 8 + length), start: at, end: at + 12 + length });
    at += 12 + length;
  }
  return out;
}

/** The hash of what the picture shows: its header, palette and pixels. */
export function dataHash(png) {
  const h = crypto.createHash("sha256");
  for (const c of chunks(png)) if (["IHDR", "PLTE", "IDAT"].includes(c.type)) h.update(c.data);
  return h.digest("hex").slice(0, 32);
}

/** The PNG with its mark, any earlier one replaced. */
export function stampPng(png, facts) {
  const text = MARK + JSON.stringify({ ...facts, data: dataHash(png) });
  const body = Buffer.concat([Buffer.from("tEXt", "latin1"), Buffer.from(`Comment\0${text}`, "latin1")]);
  const chunk = Buffer.alloc(body.length + 8);
  chunk.writeUInt32BE(body.length - 4, 0);
  body.copy(chunk, 4);
  chunk.writeUInt32BE(zlib.crc32(body), body.length + 4);
  const parts = [SIGNATURE];
  for (const c of chunks(png)) {
    if (c.type === "tEXt" && c.data.includes(MARK)) continue;
    parts.push(png.subarray(c.start, c.end));
    if (c.type === "IHDR") parts.push(chunk);
  }
  return Buffer.concat(parts);
}

/** What a file's mark says, or null. */
export function readStamp(file) {
  const at = file.indexOf(MARK, 0, "latin1");
  if (at < 0) return null;
  const from = at + MARK.length;
  const end = file.indexOf("}", from, "latin1");
  try {
    return JSON.parse(file.toString("latin1", from, end + 1));
  } catch {
    return null;
  }
}

/** Why a committed picture can't stay, or null when it can. */
export function problem(file, { png }) {
  const s = readStamp(file);
  if (!s) return "was not taken by the picture specs (no mark)";
  if (s.sans !== FONTS.sans || s.mono !== FONTS.mono) return `was drawn in ${s.sans} and ${s.mono}, not ${FONTS.sans} and ${FONTS.mono}`;
  if (!(s.scale >= MIN_SCALE)) return `was taken at ${s.scale}x, not ${MIN_SCALE}x`;
  if (png && s.data !== dataHash(file)) return "was changed after it was taken (its mark belongs to another picture)";
  return null;
}
