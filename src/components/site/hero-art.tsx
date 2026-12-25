/**
 * Home hero illustration (LL-CR-2026-1225-001, D7/D10): map pins over a flowing mesh,
 * drawn in code in the LoopLeads palette and animated with CSS only (globals.css:
 * .hero-mesh, .hero-pin, .hero-glow; still under reduced motion). Decorative: it shows no
 * names, answers or numbers.
 */
const LINES = 34;
const mesh = Array.from({ length: LINES }, (_, i) => {
  const k = i / (LINES - 1);
  const x0 = 250 + k * 90;
  const c1 = [70 + k * 120, 120 + k * 30];
  const c2 = [360 - k * 150, 250 - k * 20];
  const x3 = 150 + k * 110;
  return `M${x0.toFixed(1)} -10 C${c1[0]!.toFixed(1)} ${c1[1]!.toFixed(1)} ${c2[0]!.toFixed(1)} ${c2[1]!.toFixed(1)} ${x3.toFixed(1)} 450`;
});

const PINS = [
  { x: 262, y: 48, s: 1.25, d: "0s" },
  { x: 150, y: 120, s: 0.9, d: "-1.2s" },
  { x: 300, y: 170, s: 1.05, d: "-2.4s" },
  { x: 205, y: 236, s: 0.8, d: "-3.1s" },
  { x: 318, y: 288, s: 0.95, d: "-0.6s" },
  { x: 176, y: 330, s: 1.15, d: "-4.2s" },
  { x: 262, y: 372, s: 0.85, d: "-1.8s" },
] as const;

const GLOWS = [
  { x: 120, y: 190, r: 46, d: "0s" },
  { x: 345, y: 120, r: 28, d: "-1.5s" },
  { x: 240, y: 420, r: 36, d: "-3s" },
] as const;

const PIN_PATH =
  "M0 -32C-8.8 -32 -16 -24.8 -16 -16c0 11.5 16 26 16 26s16 -14.5 16 -26c0 -8.8 -7.2 -16 -16 -16zm0 22a6 6 0 1 1 0 -12a6 6 0 0 1 0 12z";

export function HeroArt() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 400 440"
      className="h-auto w-full max-w-md"
      data-testid="hero-art"
    >
      <defs>
        <radialGradient id="pin-fill" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#f3a77a" />
          <stop offset="55%" stopColor="var(--color-orange-500)" />
          <stop offset="100%" stopColor="#8f4217" />
        </radialGradient>
        <radialGradient id="glow-fill">
          <stop
            offset="0%"
            stopColor="var(--color-orange-500)"
            stopOpacity="0.9"
          />
          <stop
            offset="100%"
            stopColor="var(--color-orange-500)"
            stopOpacity="0"
          />
        </radialGradient>
        <linearGradient id="mesh-stroke" x1="0" y1="0" x2="0" y2="1">
          <stop
            offset="0%"
            stopColor="var(--color-orange-500)"
            stopOpacity="0.15"
          />
          <stop
            offset="50%"
            stopColor="var(--color-orange-500)"
            stopOpacity="0.7"
          />
          <stop
            offset="100%"
            stopColor="var(--color-orange-500)"
            stopOpacity="0.15"
          />
        </linearGradient>
      </defs>
      {GLOWS.map((g) => (
        <circle
          key={`${g.x}-${g.y}`}
          className="hero-glow"
          cx={g.x}
          cy={g.y}
          r={g.r}
          fill="url(#glow-fill)"
          style={{ animationDelay: g.d }}
        />
      ))}
      <g
        className="hero-mesh"
        fill="none"
        stroke="url(#mesh-stroke)"
        strokeWidth="0.7"
      >
        {mesh.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      {PINS.map((p) => (
        <g
          key={`${p.x}-${p.y}`}
          transform={`translate(${p.x} ${p.y}) scale(${p.s})`}
        >
          <ellipse cx="0" cy="12" rx="9" ry="2.5" fill="#000" opacity="0.25" />
          <path
            className="hero-pin"
            d={PIN_PATH}
            fill="url(#pin-fill)"
            fillRule="evenodd"
            style={{ animationDelay: p.d }}
          />
        </g>
      ))}
    </svg>
  );
}
