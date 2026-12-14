// One of the site's pixel crew (src/components/LostCrew.tsx at the repo root):
// the searcher with the magnifying glass, standing still. A quiet mark for the
// 404 page, drawn in the dashboard's tokens. It blinks now and then; under
// prefers-reduced-motion it holds still (globals.css, .ch-pixel-*).

// 8 by 8, one character a pixel: 0 hair, 1 face, E eye white, F pupil,
// B and 2 body, 3 feet, anything else empty.
const OPEN = ["..0110..", ".011110.", ".11FFE1.", ".11FEF1.", "..1111..", ".2BBBB2.", ".2B22B2.", "..3..3.."];
const SHUT = ["..0110..", ".011110.", ".111111.", ".11F1F1.", "..1111.."];

const FILL: Record<string, string> = {
  "0": "var(--ch-accent-emphasis)",
  "1": "var(--ch-accent)",
  E: "var(--ch-fg-strong)",
  F: "var(--ch-canvas)",
  B: "var(--ch-accent-solid)",
  "2": "var(--ch-accent-solid)",
  "3": "var(--ch-fg-muted)",
};

/** One rect per run of same-colored pixels in a row. */
function Pixels({ rows }: { rows: string[] }) {
  const rects: React.ReactNode[] = [];
  rows.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      let end = c + 1;
      while (end < row.length && row[end] === row[c]) end++;
      const fill = FILL[row[c]];
      if (fill) rects.push(<rect key={`${r}-${c}`} x={c} y={r} width={end - c} height={1} fill={fill} />);
      c = end;
    }
  });
  return <>{rects}</>;
}

export function PixelPerson({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 12 8"
      width="48"
      height="32"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`block ${className}`.trim()}
      data-testid="pixel-person"
    >
      <Pixels rows={OPEN} />
      <g className="ch-pixel-blink">
        <Pixels rows={SHUT} />
      </g>
      {/* The magnifying glass, held out in front. */}
      <g fill="var(--ch-fg-secondary)">
        <rect x="8" y="2" width="2" height="1" />
        <rect x="7" y="3" width="1" height="2" />
        <rect x="10" y="3" width="1" height="2" />
        <rect x="8" y="5" width="2" height="1" />
        <rect x="7" y="6" width="1" height="1" />
      </g>
      <rect x="8" y="3" width="2" height="2" fill="var(--ch-accent)" opacity="0.45" />
    </svg>
  );
}
