/** "Open github.com", "Open the AWS console": where the link goes, in words. */
export function linkLabel(url: string): string {
  try {
    const host = new URL(url).hostname;
    // The console itself or a region of it (us-east-1.console.aws.amazon.com),
    // never a host that only ends in the same letters.
    if (host === "console.aws.amazon.com" || host.endsWith(".console.aws.amazon.com")) return "Open the AWS console";
    if (host === "github.com") return "Open on GitHub";
    if (host === "console.anthropic.com") return "Open the Anthropic console";
    return `Open ${host.replace(/^www\./, "")}`;
  } catch {
    return "Open";
  }
}
