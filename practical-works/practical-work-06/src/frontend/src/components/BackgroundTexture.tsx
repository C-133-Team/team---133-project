import { useMemo } from "react";

// Фоновая текстура: топографические контурные кольца (SVG, детерминированные)
// + лёгкий шум через feTurbulence. Тонкая, за всем контентом, без интерактивности.

const W = 1440;
const H = 900;

const NOISE_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E";

function ringPath(cx: number, cy: number, base: number, phase: number): string {
  const steps = 72;
  const step = (Math.PI * 2) / steps;
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const t = i * step;
    const r =
      base +
      Math.sin(3 * t + phase) * base * 0.16 +
      Math.sin(7 * t + phase * 1.7) * base * 0.07;
    const x = cx + Math.cos(t) * r;
    const y = cy + Math.sin(t) * r;
    d += (i === 0 ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1);
  }
  return d + "Z";
}

export function BackgroundTexture() {
  const contours = useMemo(() => {
    const paths: string[] = [];
    const centers = [
      { x: W * 0.2, y: H * 0.25, base: 48, phase: 0.6 },
      { x: W * 0.82, y: H * 0.8, base: 58, phase: 2.2 },
    ];
    for (const c of centers) {
      for (let i = 0; i < 11; i++) {
        paths.push(ringPath(c.x, c.y, c.base + i * 44, c.phase + i * 0.18));
      }
    }
    return paths;
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox={"0 0 " + W + " " + H}
        preserveAspectRatio="xMidYMid slice"
      >
        {contours.map((d, i) => (
          <path
            key={i}
            d={d}
            fill="none"
            stroke="rgba(255,255,255,0.035)"
            strokeWidth={1}
          />
        ))}
      </svg>
      <div
        className="absolute inset-0 opacity-[0.028] mix-blend-overlay"
        style={{ backgroundImage: 'url("' + NOISE_URI + '")' }}
      />
    </div>
  );
}
