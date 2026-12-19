import { Children, type ReactNode } from 'react';

/**
 * A picture of the product in the page's theme: the light picture on a light
 * page, its dark twin on a dark one (lib/theme-images.mjs pairs them).
 */
export function ThemeImage({ children }: { children?: ReactNode }) {
  const [light, dark] = Children.toArray(children);
  return (
    <>
      <span className="ch-theme-image" data-theme-image="light">
        {light}
      </span>
      <span className="ch-theme-image" data-theme-image="dark">
        {dark}
      </span>
    </>
  );
}
