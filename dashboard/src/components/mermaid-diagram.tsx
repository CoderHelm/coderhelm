"use client";

import { CodeBlock } from "./code-block";
import { useEffect, useRef, useState } from "react";
import { CHART, TOKENS } from "@/lib/tokens";

interface Props {
  chart: string;
  className?: string;
}

export function MermaidDiagram({ chart, className = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    if (!chart || !ref.current) return;

    let cancelled = false;

    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;

        // Register AWS icon pack so architecture-beta diagrams render logos:aws-* icons
        const logosIcons = await import("@iconify-json/logos").then((m) => m.icons);
        mermaid.registerIconPacks([{ name: "logos", icons: logosIcons }]);

        mermaid.initialize({
          startOnLoad: false,
          theme: "dark",
          architecture: {
            padding: 56,
          },
          themeVariables: {
            background: TOKENS.canvas,
            primaryColor: TOKENS.control,
            primaryTextColor: TOKENS.fg,
            lineColor: TOKENS["line-emphasis"],
            edgeLabelBackground: TOKENS.raised,
            tertiaryColor: TOKENS.raised,
            fontSize: `${CHART.fontSize}px`,
          },
        });

        const id = `mermaid-${Math.random().toString(36).slice(2)}`;
        const { svg } = await mermaid.render(id, chart);

        if (!cancelled && ref.current) {
          ref.current.innerHTML = svg;
          // Make SVG responsive
          const svgEl = ref.current.querySelector("svg");
          if (svgEl) {
            svgEl.style.maxWidth = "100%";
            svgEl.style.maxHeight = "600px";
            svgEl.style.width = "auto";
            svgEl.style.height = "auto";
            svgEl.setAttribute("preserveAspectRatio", "xMidYMid meet");
            // Scale down architecture service labels to prevent overlap
            svgEl.querySelectorAll<SVGTextElement>(".architecture-service-label, .architecture-group-label").forEach((el) => {
              el.style.fontSize = "12px";
            });
          }
          setRendered(true);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Diagram render failed");
        }
      }
    })();

    return () => { cancelled = true; };
  }, [chart]);

  if (error) {
    return (
      <div className={`p-4 rounded-lg border border-bad-line bg-bad-soft ${className}`}>
        <p className="text-xs text-bad font-mono">{error}</p>
        <CodeBlock code={chart} lang="mermaid" label="Diagram source" className="mt-2" />
      </div>
    );
  }

  return (
    <div className={`relative ${className}`}>
      {!rendered && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-5 h-5 border-2 border-line-emphasis border-t-fg-secondary rounded-full animate-spin" />
        </div>
      )}
      <div ref={ref} className="w-full overflow-auto" />
    </div>
  );
}
