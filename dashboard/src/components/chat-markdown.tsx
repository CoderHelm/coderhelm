"use client";

import { memo, useMemo, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { markdownCode } from "./markdown-code";
import { markdownLinkProps } from "@/lib/links";

interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
}

/**
 * A single newline is a line break, as in GitHub comments and support email:
 * people write tickets and notes line by line, not in markdown paragraphs.
 */
function remarkLineBreaks() {
  const walk = (node: MdNode) => {
    if (!node.children) return;
    const next: MdNode[] = [];
    for (const child of node.children) {
      if (child.type === "text" && child.value?.includes("\n")) {
        child.value.split(/\r?\n/).forEach((part, i) => {
          if (i > 0) next.push({ type: "break" });
          if (part) next.push({ type: "text", value: part });
        });
      } else {
        walk(child);
        next.push(child);
      }
    }
    node.children = next;
  };
  return (tree: MdNode) => walk(tree);
}

// Hoisted outside component to keep stable references
const REMARK_PLUGINS = [remarkGfm];
const REMARK_PLUGINS_BREAKS = [remarkGfm, remarkLineBreaks];

/** Body text no wider than a comfortable reading line; code and tables may use the full width. */
const MEASURE = "max-w-[80ch]";

/**
 * chat: messages and answers, bright text. reading: saved text people read at
 * length (instructions, guides), in the softer body colour.
 */
export type ChatMarkdownTone = "chat" | "reading";

function components(tone: ChatMarkdownTone): Partial<Components> {
  const body = tone === "reading" ? "text-fg-secondary" : "text-fg";
  const lead = "leading-relaxed";
  return {
    h1: ({ children }) => <h1 className={`text-base font-semibold text-fg mt-4 mb-1.5 first:mt-0 ${MEASURE}`}>{children}</h1>,
    h2: ({ children }) => <h2 className={`text-sm font-semibold text-fg mt-4 mb-1.5 first:mt-0 ${MEASURE}`}>{children}</h2>,
    h3: ({ children }) => <h3 className={`text-sm font-semibold text-fg mt-3 mb-1 first:mt-0 ${MEASURE}`}>{children}</h3>,
    p: ({ children }) => <p className={`text-sm ${body} mb-2 last:mb-0 ${lead} ${MEASURE}`}>{children}</p>,
    ul: ({ className, children }) =>
      className?.includes("contains-task-list") ? (
        <ul className={`text-sm ${body} mb-2 last:mb-0 space-y-1 ml-1 list-none ${MEASURE}`}>{children}</ul>
      ) : (
        <ul className={`list-disc pl-5 marker:text-fg-subtle text-sm ${body} mb-2 last:mb-0 space-y-1 ${MEASURE}`}>{children}</ul>
      ),
    ol: ({ children }) => <ol className={`list-decimal pl-5 marker:text-fg-subtle text-sm ${body} mb-2 last:mb-0 space-y-1 ${MEASURE}`}>{children}</ol>,
    li: ({ children }) => <li className={`${lead} [&>ul]:mt-1 [&>ol]:mt-1 [&>ul]:mb-0 [&>ol]:mb-0`}>{children}</li>,
    ...markdownCode,
    a: ({ href, children }) => <a href={href} {...markdownLinkProps(href)} className="text-accent hover:text-accent-strong underline underline-offset-2">{children}</a>,
    blockquote: ({ children }) => <blockquote className={`border-l-2 border-line-emphasis pl-3 text-sm text-fg-muted italic mb-2 last:mb-0 ${MEASURE}`}>{children}</blockquote>,
    table: ({ children }) => <div className="overflow-x-auto mb-2 last:mb-0 rounded-lg border border-line"><table className="text-sm text-fg-secondary border-collapse w-full">{children}</table></div>,
    thead: ({ children }) => <thead className="bg-hover">{children}</thead>,
    th: ({ children }) => <th className="text-left text-xs font-medium text-fg px-3 py-1.5">{children}</th>,
    td: ({ children }) => <td className="text-sm text-fg-secondary px-3 py-1.5 border-t border-line align-top [&:has(code)]:min-w-[14rem]">{children}</td>,
    hr: () => <hr className="border-line-strong my-3" />,
    strong: ({ children }) => <strong className="font-semibold text-fg">{children}</strong>,
    em: ({ children }) => <em className="italic text-fg-secondary">{children}</em>,
    input: ({ checked }) => <input type="checkbox" aria-label={checked ? "Done" : "Not done"} checked={!!checked} disabled readOnly className="mr-1.5 align-middle accent-good-solid" />,
  };
}

const COMPONENTS: Record<ChatMarkdownTone, Partial<Components>> = { chat: components("chat"), reading: components("reading") };

/**
 * Markdown as the app shows messages and answers. Raw HTML is never rendered
 * and unsafe link targets are dropped (react-markdown's defaults). `breaks`
 * turns single newlines into line breaks, for text people typed.
 */
export const ChatMarkdown = memo(function ChatMarkdown({
  children,
  breaks = false,
  tone = "chat",
  onCite,
  renderCite,
}: {
  children: string;
  breaks?: boolean;
  tone?: ChatMarkdownTone;
  /** Links to `#cite-<id>` become citation buttons that call this. */
  onCite?: (id: string) => void;
  /** Draws a citation instead of the numbered button (a chip with the source's name). */
  renderCite?: (id: string) => ReactNode;
}) {
  const parts = useMemo<Partial<Components>>(
    () =>
      onCite
        ? {
            ...COMPONENTS[tone],
            a: ({ href, children: label }) =>
              href?.startsWith("#cite-") && renderCite ? (
                renderCite(href.slice(6))
              ) : href?.startsWith("#cite-") ? (
                <button
                  type="button"
                  onClick={() => onCite(href.slice(6))}
                  aria-label={`Source ${String(label)}`}
                  data-testid="cite-marker"
                  className="mx-0.5 inline-flex h-4 min-w-4 -translate-y-1 items-center justify-center rounded bg-control px-1 align-baseline text-xs font-semibold text-fg-secondary hover:bg-control-hover hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-fg"
                >
                  {label}
                </button>
              ) : (
                <a href={href} {...markdownLinkProps(href)} className="text-accent hover:text-accent-strong underline underline-offset-2">
                  {label}
                </a>
              ),
          }
        : COMPONENTS[tone],
    [onCite, renderCite, tone],
  );
  return (
    <div className="chat-md overflow-hidden min-w-0 max-w-full">
      <ReactMarkdown remarkPlugins={breaks ? REMARK_PLUGINS_BREAKS : REMARK_PLUGINS} components={parts} skipHtml>
        {children}
      </ReactMarkdown>
    </div>
  );
});
