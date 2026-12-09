import { expect, test } from "@playwright/test";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatMarkdown } from "../src/components/chat-markdown";
import { Markdown } from "../src/components/markdown";
import { markdownLinkProps } from "../src/lib/links";

// A link written in a chat answer or a document: this dashboard's own pages
// open in place, every other address in a new tab that can't reach back.

const text = "See [the run](/runs/detail?id=01ABC), [the PR](https://github.com/acme/web/pull/4) and [a protocol-relative one](//evil.example/x).";

function anchors(html: string) {
  return [...html.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)].map((m) => ({ label: m[2], attrs: m[1] }));
}

for (const [name, render] of [
  ["chat answers", () => renderToStaticMarkup(<ChatMarkdown>{text}</ChatMarkdown>)],
  ["documents", () => renderToStaticMarkup(<Markdown>{text}</Markdown>)],
] as const) {
  test(`${name}: a dashboard page opens in place, anything else in a new tab`, () => {
    const a = anchors(render());
    const run = a.find((x) => x.label === "the run")!;
    expect(run.attrs).toContain('href="/runs/detail?id=01ABC"');
    expect(run.attrs).not.toContain("target=");
    for (const label of ["the PR", "a protocol-relative one"]) {
      const x = a.find((y) => y.label === label)!;
      expect(x.attrs).toContain('target="_blank"');
      expect(x.attrs).toContain('rel="noopener noreferrer"');
    }
  });
}

test("markdownLinkProps: only a path on this dashboard stays in place", () => {
  expect(markdownLinkProps("/prs?pr=a")).toEqual({});
  expect(markdownLinkProps("//x.example")).toEqual({ target: "_blank", rel: "noopener noreferrer" });
  expect(markdownLinkProps("https://github.com/a/b")).toEqual({ target: "_blank", rel: "noopener noreferrer" });
  expect(markdownLinkProps(undefined)).toEqual({ target: "_blank", rel: "noopener noreferrer" });
});
