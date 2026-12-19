import fs from 'node:fs';
import path from 'node:path';
import { replaceSource } from 'fumadocs-core/mdx-plugins/stringifier';

// Pictures of the product come in two themes, so a dark docs page never shows
// a light picture and a light page never shows a dark one. `/images/x.png` is
// the light picture and `/images/x-dark.png` its dark twin, at the same crop
// and size (dashboard/e2e/theme-shots.ts takes both).
//
// remarkThemeImages runs before fumadocs' remarkImage: each `![alt](/images/x.png)`
// that has a twin becomes <ThemeImage>light dark</ThemeImage>, and the
// component shows the one that matches the page's theme. A picture without a
// twin is left as it is. The page's Markdown (Copy page, llms.txt) keeps the
// picture as it was written. scripts/theme-images.test.mjs fails when a
// picture of the product has no twin.

export const PUBLIC_DIR = path.join(process.cwd(), 'public');

/** `/images/x-dark.png` for `/images/x.png` when that file exists, else null. */
export function darkTwin(url, publicDir = PUBLIC_DIR) {
  if (typeof url !== 'string' || !/^\/images\/.+\.png$/.test(url) || url.endsWith('-dark.png')) return null;
  const dark = url.replace(/\.png$/, '-dark.png');
  return fs.existsSync(path.join(publicDir, dark)) ? dark : null;
}

/** The remark plugin: pairs every docs picture that has a dark twin. */
export function remarkThemeImages({ publicDir = PUBLIC_DIR } = {}) {
  return (tree, file) => {
    const visit = (node) => {
      if (!Array.isArray(node.children)) return;
      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        const dark = child.type === 'image' ? darkTwin(child.url, publicDir) : null;
        if (!dark) {
          visit(child);
          continue;
        }
        const pair = {
          type: 'mdxJsxTextElement',
          name: 'ThemeImage',
          attributes: [],
          children: [child, { ...child, url: dark, position: undefined }],
          position: child.position,
        };
        node.children[i] = pair;
        const start = child.position?.start.offset;
        const end = child.position?.end.offset;
        if (file && start !== undefined && end !== undefined) replaceSource(file, pair, String(file).slice(start, end));
      }
    };
    visit(tree);
  };
}
