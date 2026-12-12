import { pageBySlug } from "@/content/site";
import { PRICING_LIVE } from "@/content/flags";
import { pageToMarkdown, markdownResponse } from "@/lib/markdown";

export const dynamic = "force-static";

// The pricing page's Markdown twin; empty until pricing is live (flags.ts).
export function GET() {
  const page = pageBySlug("pricing");
  if (!PRICING_LIVE || !page) return new Response("Not found\n", { status: 404 });
  return markdownResponse(pageToMarkdown(page));
}
