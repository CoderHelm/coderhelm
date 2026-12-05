import { Children, isValidElement, type ComponentProps, type ReactNode } from 'react';
import defaultMdxComponents from 'fumadocs-ui/mdx';

/** Whether a heading's text holds a link of its own, like a changelog release heading. */
function holdsLink(children: ReactNode): boolean {
  return Children.toArray(children).some(
    (child) => isValidElement<{ href?: unknown }>(child) && typeof child.props.href === 'string',
  );
}

/**
 * h2 as the docs render it, except a heading whose text is a link (the
 * changelog's release headings link to the release on GitHub): the default
 * heading wraps its text in a link to its own anchor, and a link inside a
 * link is not valid HTML. That heading keeps its own link and gets a small
 * anchor link beside it.
 */
export function H2(props: ComponentProps<'h2'>) {
  if (!props.id || !holdsLink(props.children)) {
    const Default = defaultMdxComponents.h2;
    return <Default {...props} />;
  }
  const { children, className, ...rest } = props;
  return (
    <h2 {...rest} className={['group/heading flex scroll-m-28 flex-row flex-wrap items-center gap-1', className].filter(Boolean).join(' ')}>
      {children}
      <a
        href={`#${props.id}`}
        aria-label="Link to this release"
        className="not-prose text-fd-muted-foreground no-underline opacity-0 transition-opacity group-hover/heading:opacity-100 focus-visible:opacity-100"
      >
        #
      </a>
    </h2>
  );
}
