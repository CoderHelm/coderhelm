"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { markdownCode, markdownCodeFor } from "./markdown-code";
import { Code } from "./settings/code";
import { ScrollFade } from "./scroll-fade";
import { markdownLinkProps } from "@/lib/links";

/** Body text no wider than a comfortable reading line; code and tables may use the full width. */
const MEASURE = "max-w-[80ch]";

export function Markdown({ children, codeLang }: { children: string; /** The language for fences that name none, e.g. from a finding's file. */ codeLang?: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h1: ({ children }) => <h1 className={`text-lg font-semibold text-fg mt-4 mb-2 first:mt-0 ${MEASURE}`}>{children}</h1>,
        h2: ({ children }) => <h2 className={`text-base font-semibold text-fg mt-4 mb-2 first:mt-0 ${MEASURE}`}>{children}</h2>,
        h3: ({ children }) => <h3 className={`text-sm font-semibold text-fg mt-3 mb-1 ${MEASURE}`}>{children}</h3>,
        h4: ({ children }) => <h4 className={`text-sm font-medium text-fg-secondary mt-2 mb-1 ${MEASURE}`}>{children}</h4>,
        p: ({ children }) => <p className={`text-sm text-fg-secondary mb-2 last:mb-0 leading-relaxed ${MEASURE}`}>{children}</p>,
        ul: ({ children }) => <ul className={`list-disc pl-5 marker:text-fg-subtle text-sm text-fg-secondary mb-2 last:mb-0 space-y-1 ${MEASURE}`}>{children}</ul>,
        ol: ({ children }) => <ol className={`list-decimal pl-5 marker:text-fg-subtle text-sm text-fg-secondary mb-2 last:mb-0 space-y-1 ${MEASURE}`}>{children}</ol>,
        li: ({ children }) => <li className="leading-relaxed [&>ul]:mt-1 [&>ol]:mt-1 [&>ul]:mb-0 [&>ol]:mb-0">{children}</li>,
        ...(codeLang ? markdownCodeFor(codeLang) : markdownCode),
        a: ({ href, children }) => <a href={href} {...markdownLinkProps(href)} className="text-accent hover:text-accent-strong underline underline-offset-2">{children}</a>,
        blockquote: ({ children }) => <blockquote className={`border-l-2 border-line-strong pl-3 text-sm text-fg-muted italic mb-2 ${MEASURE}`}>{children}</blockquote>,
        // A table wider than its card scrolls inside it, with a fade on the edge that has more, so a cut-off column reads as "scroll", not as clipped text.
        table: ({ children }) => (
          <ScrollFade axis="x" className="mb-2" fadeFrom="from-zinc-900">
            <table className="text-sm text-fg-secondary border-collapse w-full">{children}</table>
          </ScrollFade>
        ),
        thead: ({ children }) => <thead className="border-b border-line-strong">{children}</thead>,
        th: ({ children }) => <th className="text-left text-xs font-medium text-fg-secondary px-3 py-1.5">{children}</th>,
        td: ({ children }) => <td className="text-sm text-fg-secondary px-3 py-1.5 border-t border-line align-top [&:has(code)]:min-w-[14rem]">{children}</td>,
        hr: () => <hr className="border-line my-3" />,
        strong: ({ children }) => <strong className="font-semibold text-fg">{children}</strong>,
        em: ({ children }) => <em className="italic text-fg-secondary">{children}</em>,
        input: ({ checked, ...props }) => (
          <input {...props} checked={checked} disabled className="mr-1.5 accent-good-solid" type="checkbox" />
        ),
      }}
    >
      {children}
    </ReactMarkdown>
  );
}

const INLINE = ["p", "code", "strong", "em", "a", "del"];

/**
 * One line of markdown inside other text: a task, a title, a list item. Only
 * inline marks are drawn (`code`, **bold**, _italic_, links); anything else
 * shows as its text, so `src/app.tsx` reads as code, not as backticks.
 */
export function InlineMarkdown({ children }: { children: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      allowedElements={INLINE}
      unwrapDisallowed
      skipHtml
      components={{
        p: ({ children }) => <>{children}</>,
        code: ({ children }) => <Code>{children}</Code>,
        strong: ({ children }) => <strong className="font-semibold text-fg">{children}</strong>,
        a: ({ href, children }) => <a href={href} {...markdownLinkProps(href)} className="text-accent hover:text-accent-strong underline underline-offset-2">{children}</a>,
      }}
    >
      {children}
    </ReactMarkdown>
  );
}
