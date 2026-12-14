import { pageBySlug } from "@/content/site";
import { pageToMarkdown, markdownResponse } from "@/lib/markdown";

export const dynamic = "force-static";

// The pricing page's Markdown twin.
export function GET() {
  return markdownResponse(pageToMarkdown(pageBySlug("pricing")!));
}
