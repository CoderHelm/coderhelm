import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { FONTS, problem, readStamp, stampPng } from '../../dashboard/scripts/picture-stamp.mjs';

// Every picture of the dashboard in the docs and on coderhelm.com was taken by
// the picture specs, which draw it in the pictures' font at 2x and mark the
// file (dashboard/e2e/picture-font.ts). One without the mark was taken in the
// test server's font or another machine's, and is refused here.

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DOCS = path.join(REPO, 'docs/public/images');
const SITE = path.join(REPO, 'public/shots');
const FIX = 'Take them with `npm run pictures` in dashboard/ (scripts/pictures.mjs).';

const files = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.(png|webp|avif|jpe?g|gif)$/.test(f));

test('every committed picture was taken in the pictures\' font, at 2x', () => {
  const wrong = [];
  for (const dir of [DOCS, SITE]) {
    const all = files(dir);
    assert.ok(all.length > 0, `${dir} has pictures`);
    for (const f of all) {
      const why = problem(fs.readFileSync(path.join(dir, f)), { png: f.endsWith('.png') });
      if (why) wrong.push(`${path.relative(REPO, path.join(dir, f))} ${why}`);
    }
  }
  assert.deepEqual(wrong, [], `${wrong.join('\n')}\n${FIX}`);
});

test('every docs picture says which spec takes it, so it can be taken again', () => {
  const listed = JSON.parse(fs.readFileSync(path.join(REPO, 'dashboard/e2e/docs-pictures.json'), 'utf8'));
  const names = new Set(files(DOCS).map((f) => f.replace(/(-dark)?\.png$/, '')));
  assert.deepEqual([...names].filter((n) => !listed[n]), [], 'add them to dashboard/e2e/docs-pictures.json');
  assert.deepEqual(Object.keys(listed).filter((n) => !names.has(n)), [], 'listed, but not in docs/public/images');
  for (const [name, p] of Object.entries(listed)) assert.ok(fs.existsSync(path.join(REPO, `dashboard/e2e/${p.spec}.spec.ts`)), `${name}: no spec ${p.spec}`);
});

test('the check refuses a picture with no mark, another font, 1x, or a borrowed mark', () => {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const png = (gray) =>
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0])),
      chunk('IDAT', zlib.deflateSync(Buffer.from([0, gray]))),
      chunk('IEND', Buffer.alloc(0)),
    ]);
  const good = { ...FONTS, scale: 2 };
  const isPng = { png: true };
  assert.equal(problem(stampPng(png(1), good), isPng), null);
  assert.match(problem(png(1), isPng), /no mark/);
  assert.match(problem(stampPng(png(1), { ...good, sans: 'DejaVu Sans' }), isPng), /drawn in DejaVu Sans/);
  assert.match(problem(stampPng(png(1), { ...good, scale: 1 }), isPng), /1x/);
  // The mark of one picture on another: as if the file had been painted over.
  const marked = stampPng(png(1), good);
  const other = png(2);
  const mark = marked.subarray(33, marked.indexOf(Buffer.from('IDAT')) - 4);
  assert.match(problem(Buffer.concat([other.subarray(0, 33), mark, other.subarray(33)]), isPng), /another picture/);
  assert.equal(readStamp(stampPng(marked, { ...good, scale: 3 })).scale, 3, 'marked again, the new mark counts');
});
