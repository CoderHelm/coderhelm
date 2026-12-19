import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { darkTwin, remarkThemeImages } from '../lib/theme-images.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = path.join(ROOT, 'content/docs');
const PUBLIC = path.join(ROOT, 'public');

// Pictures that are the same in both themes, with why. An email is drawn by
// the mail client in the light colors every reader gets, whatever the docs'
// theme; it is not a picture of the dashboard.
const ONE_THEME = new Map([['/images/emails/', 'an email, always light in the reader\'s mail client']]);

function pages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return pages(p);
    return /\.mdx?$/.test(e.name) ? [p] : [];
  });
}

/** Every local picture a docs page shows, with the page it is on. */
function pictures() {
  const out = [];
  for (const file of pages(CONTENT)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/!\[[^\]]*\]\((\/images\/[^)\s]+)/g)) out.push({ page: path.relative(ROOT, file), url: m[1] });
  }
  return out;
}

test('every picture of the product on a docs page has a light and a dark file', () => {
  const missing = [];
  const pics = pictures();
  assert.ok(pics.length > 0, 'the docs show pictures');
  for (const { page, url } of pics) {
    if ([...ONE_THEME.keys()].some((prefix) => url.startsWith(prefix))) continue;
    if (url.endsWith('-dark.png')) {
      missing.push(`${page}: ${url} is the dark twin; show the light file and the page picks the theme`);
      continue;
    }
    if (!fs.existsSync(path.join(PUBLIC, url))) missing.push(`${page}: ${url} does not exist`);
    else if (!darkTwin(url, PUBLIC)) missing.push(`${page}: ${url} has no ${url.replace(/\.png$/, '-dark.png')}`);
  }
  assert.deepEqual(missing, [], `pictures without their twin:\n${missing.join('\n')}`);
});

test('the two pictures of a pair are the same size', async () => {
  const size = (file) => {
    const b = fs.readFileSync(file);
    assert.equal(b.toString('ascii', 12, 16), 'IHDR', `${file} is a PNG`);
    return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
  };
  const wrong = [];
  for (const { url } of pictures()) {
    const dark = darkTwin(url, PUBLIC);
    if (!dark) continue;
    const a = size(path.join(PUBLIC, url));
    const b = size(path.join(PUBLIC, dark));
    if (a !== b) wrong.push(`${url} is ${a}, ${dark} is ${b}`);
  }
  assert.deepEqual(wrong, []);
});

test('a picture with a twin becomes a ThemeImage of both; one without stays as it is', () => {
  const dir = fs.mkdtempSync(path.join(ROOT, 'node_modules', '.theme-images-'));
  try {
    fs.mkdirSync(path.join(dir, 'images'));
    fs.writeFileSync(path.join(dir, 'images/a.png'), '');
    fs.writeFileSync(path.join(dir, 'images/a-dark.png'), '');
    fs.writeFileSync(path.join(dir, 'images/b.png'), '');
    const tree = {
      type: 'root',
      children: [
        { type: 'paragraph', children: [{ type: 'image', url: '/images/a.png', alt: 'A' }] },
        { type: 'paragraph', children: [{ type: 'image', url: '/images/b.png', alt: 'B' }] },
      ],
    };
    remarkThemeImages({ publicDir: dir })(tree);
    const [a, b] = tree.children.map((p) => p.children[0]);
    assert.equal(a.type, 'mdxJsxTextElement');
    assert.equal(a.name, 'ThemeImage');
    assert.deepEqual(
      a.children.map((c) => [c.type, c.url, c.alt]),
      [
        ['image', '/images/a.png', 'A'],
        ['image', '/images/a-dark.png', 'A'],
      ],
    );
    assert.deepEqual(b, { type: 'image', url: '/images/b.png', alt: 'B' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
