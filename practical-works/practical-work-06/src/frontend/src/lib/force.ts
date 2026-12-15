// Force-layout для графа: отталкивание всех пар (с обрезанием дальних),
// пружины по рёбрам, гравитация к центру, демпфирование и стенки.
// Симуляция работает по alpha-затуханию: tick() уменьшает alpha, при
// alpha < 0.02 симуляция считается завершённой (idle). Закреплённые узлы
// (fx/fy) не двигаются — это «пины» перетащенных узлов.

export interface ForceNodeInput {
  id: string;
  weight: number;
}

export interface ForceLinkInput {
  source: string;
  target: string;
}

export interface ForceNode extends ForceNodeInput {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number | null;
  fy: number | null;
  radius: number;
}

export interface ForceSimulation {
  nodes: ForceNode[];
  links: ForceLinkInput[];
  width: number;
  height: number;
  alpha: number;
  alphaDecay: number;
  iteration: number;
  tick: () => number; // возвращает alpha после тика
  restart: (alpha?: number) => void; // лёгкий перезапуск
  setSize: (width: number, height: number) => void;
}

/** Радиус узла по весу (вес — число связей или объём контента). */
export function nodeRadius(weight: number): number {
  const w = Math.min(Math.max(weight, 0), 60);
  return 6 + w * 0.2;
}

export function createForceSimulation(
  nodeInputs: ForceNodeInput[],
  linkInputs: ForceLinkInput[],
  width: number,
  height: number,
): ForceSimulation {
  const byId = new Map<string, ForceNode>();
  for (const input of nodeInputs) {
    byId.set(input.id, {
      ...input,
      x: width / 2 + (Math.random() - 0.5) * width * 0.6,
      y: height / 2 + (Math.random() - 0.5) * height * 0.6,
      vx: 0,
      vy: 0,
      fx: null,
      fy: null,
      radius: nodeRadius(input.weight),
    });
  }
  const links = linkInputs.filter(
    (l) => byId.has(l.source) && byId.has(l.target),
  );
  const nodes = [...byId.values()];

  const cutoff = Math.max(width, height) * 0.45;
  const cutoff2 = cutoff * cutoff;
  const k = Math.sqrt((width * height) / Math.max(nodes.length, 1));
  const rest = Math.min(140, 60 + k * 0.6);

  const sim: ForceSimulation = {
    nodes,
    links,
    width,
    height,
    alpha: 1,
    alphaDecay: 0.012,
    iteration: 0,
    setSize: (w, h) => {
      sim.width = w;
      sim.height = h;
    },
    restart: (a) => {
      sim.alpha = Math.min(1, a ?? 0.1);
    },
    tick: () => {
      const alpha = sim.alpha;
      if (alpha < 0.02) return alpha;
      // 1) отталкивание всех пар (дальние пары отбрасываем)
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 > cutoff2 || d2 < 1e-6) continue;
          const d = Math.sqrt(d2);
          const f = ((k * k) / d) * 0.02 * alpha;
          const fx = (dx / d) * f;
          const fy = (dy / d) * f;
          a.vx -= fx;
          a.vy -= fy;
          b.vx += fx;
          b.vy += fy;
        }
      }
      // 2) пружины по рёбрам
      for (const l of links) {
        const a = byId.get(l.source);
        const b = byId.get(l.target);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.max(Math.sqrt(dx * dx + dy * dy), 1e-6);
        const f = ((d - rest) / d) * 0.04 * alpha;
        a.vx += dx * f;
        a.vy += dy * f;
        b.vx -= dx * f;
        b.vy -= dy * f;
      }
      // 3) гравитация к центру
      for (const n of nodes) {
        n.vx += (sim.width / 2 - n.x) * 0.004 * alpha;
        n.vy += (sim.height / 2 - n.y) * 0.004 * alpha;
      }
      // 4) интеграция, демпфирование, ограничение стенками
      for (const n of nodes) {
        if (n.fx != null) {
          n.x = n.fx;
          n.vx = 0;
        } else {
          n.vx = Math.max(-24, Math.min(24, n.vx));
          n.x = Math.max(n.radius, Math.min(sim.width - n.radius, n.x + n.vx));
        }
        if (n.fy != null) {
          n.y = n.fy;
          n.vy = 0;
        } else {
          n.vy = Math.max(-24, Math.min(24, n.vy));
          n.y = Math.max(n.radius, Math.min(sim.height - n.radius, n.y + n.vy));
        }
        n.vx *= 0.85;
        n.vy *= 0.85;
      }
      sim.alpha += (0 - sim.alpha) * sim.alphaDecay;
      sim.iteration += 1;
      return sim.alpha;
    },
  };

  return sim;
}