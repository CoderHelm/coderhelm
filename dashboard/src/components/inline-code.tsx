/** Text from a ticket or a pull request: what it puts in backticks shows as code, never the backticks. */
export function InlineCode({ text }: { text: string }) {
  const parts = text.split(/`([^`\n]+)`/g);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <code key={i} className="rounded bg-control px-1 py-px font-mono text-code-inline text-fg">
            {p}
          </code>
        ) : (
          p
        ),
      )}
    </>
  );
}
