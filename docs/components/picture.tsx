import type { ComponentProps } from 'react';
import defaultMdxComponents from 'fumadocs-ui/mdx';

const Image = defaultMdxComponents.img;

/**
 * A picture in a page's text. Pictures are taken at 2x
 * (dashboard/e2e/picture-font.ts), so one is drawn at most half as wide as its
 * pixels: a phone screen or a card at its real size, sharp, and a whole page
 * at the column's width.
 */
export function Picture(props: ComponentProps<typeof Image>) {
  const src: unknown = props.src;
  const width = src && typeof src === 'object' && 'width' in src ? Number(src.width) : Number(props.width);
  return <Image {...props} style={width ? { ...props.style, maxWidth: `min(100%, ${width / 2}px)` } : props.style} />;
}
