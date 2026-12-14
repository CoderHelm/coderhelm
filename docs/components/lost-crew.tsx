import s from "./lost-crew.module.css";

// The little crew of the 404 page: three pixel people out looking for the
// page that is not there. One sweeps the ground with a magnifying glass, one
// stands by the empty outline where the page should be, and one sits on the
// 404 signpost swinging their legs. Drawn as SVG, every color a brand token
// (the docs' dark values, the accent, and the site's warn and bad). The motion
// is CSS only and stops under prefers-reduced-motion (lost-crew.module.css).
// The same crew as the site's (src/components/LostCrew.tsx), on the docs'
// dark tokens in both themes, like a code block.

// The docs' dark tokens: card, secondary, border, muted foreground, foreground.
const INK = { surface: "#121212", raised: "#161618", line: "#232326", muted: "#a1a1aa", secondary: "#a1a1aa", paper: "#fafafa" };
const EYE = { white: "#fafafa", pupil: "#18181b" };

type Palette = { hair: string; face: string; body: string; feet: string };
// Blue: the accent and its dark-mode text value. Amber and red: warn and bad.
const BLUE: Palette = { hair: "#1d4ed8", face: "#9dbcff", body: "#3b82f6", feet: INK.secondary };
const AMBER: Palette = { hair: "#a16207", face: INK.paper, body: "#fbbf24", feet: INK.secondary };
const RED: Palette = { hair: "#b91c1c", face: INK.paper, body: "#f87171", feet: INK.secondary };

// 8 by 8 sprites, one character a pixel: 0 hair, 1 face, E eye white,
// F pupil, B and 2 body, 3 feet, anything else empty.
const HEAD_FRONT = ["..0110..", ".011110.", ".1EFFE1.", ".1FEFF1.", "..1111.."];
const HEAD_BLINK = ["..0110..", ".011110.", ".111111.", ".1F11F1.", "..1111.."];
const HEAD_SIDE = ["..0110..", ".011110.", ".11FFE1.", ".11FEF1.", "..1111.."];
const BODY = [".2BBBB2.", ".2B22B2."];
const STEP_A = ["..3...3."];
const STEP_B = ["...3.3.."];
const STAND = ["..3..3.."];
const DANGLE_A = ["..3..3..", "..3..3.."];
const DANGLE_B = [".3....3.", "..3..3.."];

function color(ch: string, p: Palette): string | null {
  switch (ch) {
    case "0": return p.hair;
    case "1": return p.face;
    case "E": return EYE.white;
    case "F": return EYE.pupil;
    case "B":
    case "2": return p.body;
    case "3": return p.feet;
    default: return null;
  }
}

// One rect per run of same-colored pixels in a row.
function Pixels({ rows, p, x = 0, y = 0 }: { rows: string[]; p: Palette; x?: number; y?: number }) {
  const rects: React.ReactNode[] = [];
  rows.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      const fill = color(row[c], p);
      let end = c + 1;
      while (end < row.length && row[end] === row[c]) end++;
      if (fill) rects.push(<rect key={`${r}-${c}`} x={x + c} y={y + r} width={end - c} height={1} fill={fill} />);
      c = end;
    }
  });
  return <>{rects}</>;
}

// A shape from a pixel map in one color: # is a pixel.
function Glyph({ rows, x, y, fill }: { rows: string[]; x: number; y: number; fill: string }) {
  return (
    <>
      {rows.flatMap((row, r) =>
        [...row].map((ch, c) => (ch === "#" ? <rect key={`${r}-${c}`} x={x + c} y={y + r} width={1} height={1} fill={fill} /> : null)),
      )}
    </>
  );
}

const DIGIT: Record<string, string[]> = {
  "4": ["#.#", "#.#", "###", "..#", "..#"],
  "0": ["###", "#.#", "#.#", "#.#", "###"],
};
const QUESTION = ["###", "..#", ".##", "...", ".#."];
const STARS: [number, number, number][] = [
  [13, 27, 0], [24, 36, 1.4], [38, 25, 0.6], [52, 33, 2.1], [61, 24, 1], [84, 29, 0.3], [111, 26, 1.8], [44, 44, 2.6], [112, 44, 1.2], [9, 47, 2.2],
];
const MOON = ["..##..", ".##...", "##....", "##....", ".##...", "..##.."];
const GROUND = 60;

export function LostCrew({ caption }: { caption?: React.ReactNode }) {
  return (
    <figure className="relative overflow-hidden rounded-2xl border border-fd-border" style={{ background: INK.surface }}>
      <svg
        viewBox="6 20 110 52"
        className="block h-auto w-full"
        shapeRendering="crispEdges"
        role="img"
        aria-label="Three little pixel people looking for the missing page: one sweeps the ground with a magnifying glass, one stands by an empty page outline, and one sits on a signpost that reads 404."
      >
        {/* Sky, stars and the ground. */}
        <rect width="128" height="72" fill={INK.surface} />
        {STARS.map(([x, y, d]) => (
          <rect key={`${x}-${y}`} className={s.star} style={{ animationDelay: `${d}s` }} x={x} y={y} width="1" height="1" fill={INK.muted} />
        ))}
        <Glyph rows={MOON} x={72} y={25} fill={INK.secondary} />
        <rect y={GROUND} width="128" height={72 - GROUND} fill={INK.raised} />
        <rect y={GROUND} width="128" height="1" fill={INK.line} />
        {[10, 40, 58, 86, 113].map((x) => (
          <rect key={x} x={x} y={GROUND - 1} width="1" height="1" fill={INK.line} />
        ))}

        {/* Where the page should be: an empty outline, its edge still moving. */}
        <g>
          <path
            className={s.outline}
            d="M14.5 41.5h10l4 4v13.5h-14z M24.5 41.5v4h4"
            fill="none"
            stroke={INK.muted}
            strokeWidth="1"
            strokeDasharray="2 1.5"
            shapeRendering="geometricPrecision"
          />
          <Glyph rows={QUESTION} x={20} y={48} fill={INK.muted} />
        </g>

        {/* The one by the page, looking one way and then the other. */}
        <g transform={`translate(32 ${GROUND - 8})`}>
          <g className={s.look}>
            <Pixels rows={[...HEAD_SIDE, ...BODY, ...STAND]} p={AMBER} />
          </g>
          <g className={s.ask}>
            <rect x="2" y="-9" width="7" height="7" fill={INK.paper} />
            <rect x="1" y="-8" width="9" height="5" fill={INK.paper} />
            <rect x="2" y="-2" width="1" height="1" fill={INK.paper} />
            <Glyph rows={QUESTION} x={4} y={-8} fill={INK.surface} />
          </g>
        </g>

        {/* The searcher, sweeping the ground with a magnifying glass. */}
        <g transform={`translate(46 ${GROUND - 8})`}>
          <g className={s.walk}>
            <g className={s.turn}>
              {/* Mirror of the glass, so the turn keeps the walker in place. */}
              <rect x="-4" y="0" width="16" height="8" fill="transparent" />
              <Pixels rows={[...HEAD_SIDE, ...BODY]} p={BLUE} />
              <g className={s.stepA}>
                <Pixels rows={STEP_A} p={BLUE} y={7} />
              </g>
              <g className={s.stepB}>
                <Pixels rows={STEP_B} p={BLUE} y={7} />
              </g>
              <g className={s.sweep}>
                <rect x="8" y="2" width="2" height="1" fill={INK.secondary} />
                <rect x="7" y="3" width="1" height="2" fill={INK.secondary} />
                <rect x="10" y="3" width="1" height="2" fill={INK.secondary} />
                <rect x="8" y="5" width="2" height="1" fill={INK.secondary} />
                <rect x="8" y="3" width="2" height="2" fill="#9dbcff" opacity="0.45" />
                <rect x="7" y="6" width="1" height="1" fill={INK.secondary} />
              </g>
            </g>
          </g>
        </g>

        {/* The signpost, with the third one sitting on top. */}
        <rect x="99" y="44" width="2" height={GROUND - 44} fill={INK.muted} />
        <rect x="91" y="35" width="18" height="10" fill={INK.paper} />
        <rect x="91" y="44" width="18" height="1" fill={INK.secondary} />
        {["4", "0", "4"].map((d, i) => (
          <Glyph key={i} rows={DIGIT[d]} x={94 + i * 4} y={38} fill={INK.surface} />
        ))}
        <g transform="translate(96 28)">
          <g className={s.open}>
            <Pixels rows={[...HEAD_FRONT, ...BODY]} p={RED} />
          </g>
          <g className={s.blink}>
            <Pixels rows={[...HEAD_BLINK, ...BODY]} p={RED} />
          </g>
          <g className={s.swingA}>
            <Pixels rows={DANGLE_A} p={RED} y={7} />
          </g>
          <g className={s.swingB}>
            <Pixels rows={DANGLE_B} p={RED} y={7} />
          </g>
        </g>
      </svg>
      {caption && (
        <figcaption className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-4 px-4 pb-2.5 font-mono text-[12px] sm:px-5 sm:pb-4" style={{ color: INK.muted }}>
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
