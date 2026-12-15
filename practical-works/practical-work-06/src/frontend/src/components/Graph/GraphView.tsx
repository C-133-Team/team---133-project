import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Eye,
  EyeOff,
  LocateFixed,
  RefreshCw,
  RotateCcw,
  Search,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { GraphData, GraphNode } from "../../api/types";
import { tempo } from "../../api/client";
import {
  createForceSimulation,
  nodeRadius,
  type ForceSimulation,
} from "../../lib/force";
import { errorText, openWithToast, useApp } from "../../state/store";
import { EmptyState } from "../ui/EmptyState";

const STORAGE_KEY = "tempo.graph.view";
const K_MIN = 0.3;
const K_MAX = 3.0;

interface Camera {
  x: number;
  y: number;
  k: number;
}

interface Pos {
  x: number;
  y: number;
}

interface PointerInfo {
  id: number;
  type: "pan" | "node" | "pinch";
  nodeId?: string;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
}

const clampK = (k: number): number => Math.min(K_MAX, Math.max(K_MIN, k));

function readStoredView(): {
  x?: number;
  y?: number;
  k?: number;
  pinned?: Record<string, { x: number; y: number }>;
} | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as {
      x?: number;
      y?: number;
      k?: number;
      pinned?: Record<string, { x: number; y: number }>;
    };
  } catch {
    return null;
  }
}

export function GraphView() {
  const { state, dispatch } = useApp();
  const [data, setData] = useState<GraphData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [positions, setPositions] = useState<Record<string, Pos>>({});
  const [filter, setFilter] = useState("");
  const [showIsolated, setShowIsolated] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [hoverPos, setHoverPos] = useState<Pos | null>(null);
  const [panning, setPanning] = useState(false);
  const [viewport, setViewport] = useState({ w: 960, h: 620 });

  const stored = useMemo(readStoredView, []);
  const [camera, setCamera] = useState<Camera>(() =>
    stored &&
    typeof stored.x === "number" &&
    typeof stored.y === "number" &&
    typeof stored.k === "number"
      ? { x: stored.x, y: stored.y, k: clampK(stored.k) }
      : { x: 0, y: 0, k: 1 },
  );

  const cameraRef = useRef(camera);
  useEffect(() => {
    cameraRef.current = camera;
  }, [camera]);

  const pinnedRef = useRef<Record<string, { x: number; y: number }>>(
    stored?.pinned ?? {},
  );

  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<ForceSimulation | null>(null);
  const loopRef = useRef<number | null>(null);
  const animRef = useRef<number | null>(null);
  const persistTimer = useRef<number | null>(null);
  const pointersRef = useRef(new Map<number, PointerInfo>());
  const pinchRef = useRef<{ d0: number; k0: number } | null>(null);
  const spaceRef = useRef(false);

  const query = filter.trim().toLowerCase();

  const load = useCallback(async () => {
    setError(null);
    try {
      const graph = await tempo.graph();
      setData(graph);
      setPositions({});
    } catch (err) {
      setError(errorText(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // ---------- persist (debounce 300 мс) ----------
  const persistViewSoon = () => {
    if (persistTimer.current != null) window.clearTimeout(persistTimer.current);
    persistTimer.current = window.setTimeout(() => {
      try {
        const cam = cameraRef.current;
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            x: cam.x,
            y: cam.y,
            k: cam.k,
            pinned: pinnedRef.current,
          }),
        );
      } catch {
        // приватный режим — игнорируем
      }
    }, 300);
  };

  useEffect(() => {
    persistViewSoon();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  // ---------- анимация камеры (ease-out, ~250 мс) ----------
  const animateCamera = (to: Camera, dur = 250) => {
    if (animRef.current != null) cancelAnimationFrame(animRef.current);
    const from = { ...cameraRef.current };
    const t0 = performance.now();
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = ease(t);
      setCamera({
        x: from.x + (to.x - from.x) * e,
        y: from.y + (to.y - from.y) * e,
        k: from.k + (to.k - from.k) * e,
      });
      if (t < 1) animRef.current = requestAnimationFrame(step);
      else animRef.current = null;
    };
    animRef.current = requestAnimationFrame(step);
  };

  // ---------- симуляция: rAF до alpha < 0.02 ----------
  const ensureLoop = () => {
    if (loopRef.current != null) return;
    const step = () => {
      const sim = simRef.current;
      if (!sim) {
        loopRef.current = null;
        return;
      }
      const alpha = sim.tick();
      setPositions(
        Object.fromEntries(sim.nodes.map((n) => [n.id, { x: n.x, y: n.y }])),
      );
      if (alpha >= 0.02) loopRef.current = requestAnimationFrame(step);
      else loopRef.current = null;
    };
    loopRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    if (!data) return;
    const sim = createForceSimulation(data.nodes, data.links, viewport.w, viewport.h);
    simRef.current = sim;
    for (const n of sim.nodes) {
      const p = pinnedRef.current[n.id];
      if (p) {
        n.fx = p.x;
        n.fy = p.y;
        n.x = p.x;
        n.y = p.y;
      }
    }
    setPositions(Object.fromEntries(sim.nodes.map((n) => [n.id, { x: n.x, y: n.y }])));
    ensureLoop();
    return () => {
      if (loopRef.current != null) cancelAnimationFrame(loopRef.current);
      loopRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // лёгкий рестарт симуляции при изменении фильтра/одиночных
  useEffect(() => {
    simRef.current?.restart(0.1);
    ensureLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, showIsolated]);

  // ---------- ResizeObserver ----------
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(50, rect.width);
      const h = Math.max(50, rect.height);
      setViewport({ w, h });
      simRef.current?.setSize(w, h);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---------- колесо: зум вокруг курсора (непассивный listener) ----------
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (animRef.current != null) {
        cancelAnimationFrame(animRef.current);
        animRef.current = null;
      }
      const rect = svg.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cam = cameraRef.current;
      const k2 = clampK(cam.k * Math.exp(-e.deltaY * 0.0015));
      const wx = (sx - cam.x) / cam.k;
      const wy = (sy - cam.y) / cam.k;
      setCamera({ k: k2, x: sx - wx * k2, y: sy - wy * k2 });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  // ---------- пробел = pan-режим ----------
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      e.preventDefault();
      spaceRef.current = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") spaceRef.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // ---------- геометрия ----------
  const degree = useMemo(() => {
    const m = new Map<string, number>();
    if (!data) return m;
    for (const n of data.nodes) m.set(n.id, 0);
    for (const l of data.links) {
      m.set(l.source, (m.get(l.source) ?? 0) + 1);
      m.set(l.target, (m.get(l.target) ?? 0) + 1);
    }
    return m;
  }, [data]);

  const visibleNodeIds = useMemo(() => {
    const set = new Set<string>();
    if (!data) return set;
    for (const n of data.nodes) {
      if (!showIsolated && (degree.get(n.id) ?? 0) === 0) continue;
      set.add(n.id);
    }
    return set;
  }, [data, showIsolated, degree]);

  const visibleLinkCount = useMemo(() => {
    if (!data) return 0;
    return data.links.filter(
      (l) => visibleNodeIds.has(l.source) && visibleNodeIds.has(l.target),
    ).length;
  }, [data, visibleNodeIds]);

  const neighborIds = useMemo(() => {
    if (!data || !hoverId) return null;
    const set = new Set<string>([hoverId]);
    for (const l of data.links) {
      if (l.source === hoverId) set.add(l.target);
      if (l.target === hoverId) set.add(l.source);
    }
    return set;
  }, [data, hoverId]);

  const hubId = useMemo(() => {
    if (!data) return null;
    const hub = data.nodes.find(
      (n) => n.title.trim().toLowerCase() === "tempo: обзор",
    );
    if (hub) return hub.id;
    let best: GraphNode | null = null;
    for (const n of data.nodes) {
      if (!best || n.weight > best.weight) best = n;
    }
    return best ? best.id : null;
  }, [data]);

  const selId = state.selected
    ? state.selected.kind + ":" + state.selected.id
    : null;

  const toWorld = (clientX: number, clientY: number): Pos => {
    const svg = svgRef.current;
    const cam = cameraRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return { x: (sx - cam.x) / cam.k, y: (sy - cam.y) / cam.k };
  };

  const centerCameraOn = (wx: number, wy: number, k: number) => {
    animateCamera({
      k,
      x: viewport.w / 2 - wx * k,
      y: viewport.h / 2 - wy * k,
    });
  };

  const zoomBy = (factor: number) => {
    const cam = cameraRef.current;
    const k2 = clampK(cam.k * factor);
    const cx = viewport.w / 2;
    const cy = viewport.h / 2;
    const wx = (cx - cam.x) / cam.k;
    const wy = (cy - cam.y) / cam.k;
    animateCamera({ k: k2, x: cx - wx * k2, y: cy - wy * k2 });
  };

  const resetView = () => {
    let cx = viewport.w / 2;
    let cy = viewport.h / 2;
    const hub = hubId ? positions[hubId] : undefined;
    if (hub) {
      cx = hub.x;
      cy = hub.y;
    } else {
      const pts = Object.values(positions);
      if (pts.length > 0) {
        cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
        cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      }
    }
    animateCamera({ k: 1, x: viewport.w / 2 - cx, y: viewport.h / 2 - cy });
  };

  const goToHub = () => {
    const hub = hubId ? positions[hubId] : undefined;
    if (!hub) {
      resetView();
      return;
    }
    centerCameraOn(hub.x, hub.y, Math.max(cameraRef.current.k, 1.2));
  };

  const handleFilterEnter = () => {
    if (!query || !data) return;
    const match = data.nodes.find((n) =>
      n.title.toLowerCase().includes(query),
    );
    if (!match) return;
    const parts = match.id.split(":");
    const kind = parts[0] === "note" ? "note" : "task";
    dispatch({ type: "select", selected: { kind, id: Number(parts[1]) } });
    const pos = positions[match.id];
    if (pos) centerCameraOn(pos.x, pos.y, Math.max(cameraRef.current.k, 1.4));
  };

  // ---------- pointer-жесты ----------
  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    const svg = svgRef.current;
    if (svg) {
      try {
        svg.setPointerCapture(e.pointerId);
      } catch {
        // игнорируем
      }
    }
    if (animRef.current != null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
    let nodeId: string | undefined;
    const target = e.target as Element;
    if (!spaceRef.current && typeof target.closest === "function") {
      nodeId =
        target.closest("[data-node-id]")?.getAttribute("data-node-id") ?? undefined;
    }
    pointersRef.current.set(e.pointerId, {
      id: e.pointerId,
      type: nodeId ? "node" : "pan",
      nodeId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    });
    if (pointersRef.current.size >= 2) {
      const pts = [...pointersRef.current.values()];
      pinchRef.current = {
        d0:
          Math.hypot(
            pts[0].lastX - pts[1].lastX,
            pts[0].lastY - pts[1].lastY,
          ) || 1,
        k0: cameraRef.current.k,
      };
      for (const p of pts) p.type = "pinch";
    }
    setPanning(true);
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = pointersRef.current.get(e.pointerId);
    if (!p) return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (pointersRef.current.size >= 2) {
      p.lastX = e.clientX;
      p.lastY = e.clientY;
      const pts = [...pointersRef.current.values()];
      const pc = pinchRef.current;
      if (pc && pts.length >= 2) {
        const d = Math.hypot(
          pts[0].lastX - pts[1].lastX,
          pts[0].lastY - pts[1].lastY,
        );
        const k2 = clampK(pc.k0 * (d / pc.d0));
        const mx = (pts[0].lastX + pts[1].lastX) / 2 - rect.left;
        const my = (pts[0].lastY + pts[1].lastY) / 2 - rect.top;
        const cam = cameraRef.current;
        const wx = (mx - cam.x) / cam.k;
        const wy = (my - cam.y) / cam.k;
        setCamera({ k: k2, x: mx - wx * k2, y: my - wy * k2 });
      }
      return;
    }
    if (!p.moved && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 4) {
      p.moved = true;
      if (p.type === "node") setHoverId(null);
    }
    if (!p.moved) return;
    if (p.type === "pan") {
      setCamera((c) => ({
        ...c,
        x: c.x + (e.clientX - p.lastX),
        y: c.y + (e.clientY - p.lastY),
      }));
    } else if (p.type === "node" && p.nodeId) {
      const w = toWorld(e.clientX, e.clientY);
      const nx = Math.max(10, Math.min(viewport.w - 10, w.x));
      const ny = Math.max(10, Math.min(viewport.h - 10, w.y));
      const n = simRef.current?.nodes.find((nd) => nd.id === p.nodeId);
      if (n) {
        n.fx = nx;
        n.fy = ny;
      }
      pinnedRef.current[p.nodeId] = { x: nx, y: ny };
      persistViewSoon();
      setPositions((prev) => ({ ...prev, [p.nodeId as string]: { x: nx, y: ny } }));
    }
    p.lastX = e.clientX;
    p.lastY = e.clientY;
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = pointersRef.current.get(e.pointerId);
    if (!p) return;
    if (p.type === "node" && p.nodeId && !p.moved) {
      const parts = p.nodeId.split(":");
      const kind = parts[0] === "note" ? "note" : "task";
      openWithToast(dispatch, kind, Number(parts[1]));
    }
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      pinchRef.current = null;
      setPanning(false);
    }
    try {
      svgRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // игнорируем
    }
  };

  const onNodeEnter = (n: GraphNode, e: React.PointerEvent<SVGGElement>) => {
    setHoverId(n.id);
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      setHoverPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
  };

  const hoverInfo = useMemo(() => {
    if (!hoverId || !data) return null;
    const n = data.nodes.find((x) => x.id === hoverId);
    if (!n) return null;
    const numId = Number(n.id.split(":")[1]);
    const done =
      n.kind === "task" &&
      !Number.isNaN(numId) &&
      state.tasks[numId]?.status === "done";
    return {
      title: n.title,
      kindLabel: n.kind === "note" ? "Заметка" : done ? "Выполнено" : "Задача",
    };
  }, [hoverId, data, state.tasks]);

  if (error) {
    return (
      <div className="flex h-full items-center justify-center">
        <EmptyState
          title="Не удалось загрузить граф"
          hint={error}
          action={{ label: "Повторить", onClick: () => void load() }}
        />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex h-full items-center justify-center">
        <EmptyState title="Загрузка графа…" />
      </div>
    );
  }
  if (data.nodes.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <EmptyState
          title="Граф пуст"
          hint="Создайте заметки и задачи — связи [[Название]] между ними появятся здесь."
        />
      </div>
    );
  }

  const links = data.links.filter(
    (l) => positions[l.source] && positions[l.target],
  );

  return (
    <div className="relative h-full min-h-0">
      <div
        ref={containerRef}
        className="relative h-full min-h-0 overflow-hidden rounded-card border border-line bg-ink-850/60"
      >
        <svg
          ref={svgRef}
          viewBox={"0 0 " + viewport.w + " " + viewport.h}
          preserveAspectRatio="none"
          className="h-full w-full touch-none select-none"
          style={{ cursor: panning ? "grabbing" : "grab" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <g transform={"translate(" + camera.x + " " + camera.y + ") scale(" + camera.k + ")"}>
            <g>
              {links.map((l) => {
                const a = positions[l.source];
                const b = positions[l.target];
                const hidden =
                  !visibleNodeIds.has(l.source) || !visibleNodeIds.has(l.target);
                const dim =
                  neighborIds &&
                  !(l.source === hoverId || l.target === hoverId);
                return (
                  <line
                    key={l.source + "→" + l.target}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    className={"g-link" + (dim ? " g-dim" : "")}
                    style={hidden ? { display: "none" } : undefined}
                  />
                );
              })}
            </g>
            <g>
              {data.nodes.map((n) => {
                const p = positions[n.id];
                if (!p) return null;
                const numId = Number(n.id.split(":")[1]);
                const isDone =
                  n.kind === "task" &&
                  !Number.isNaN(numId) &&
                  state.tasks[numId]?.status === "done";
                const hidden = !visibleNodeIds.has(n.id);
                const filterDim = query && !n.title.toLowerCase().includes(query);
                const cls = ["g-node", "g-node-" + n.kind];
                if (isDone) cls.push("g-node-done");
                if (n.id === hubId) cls.push("g-hub");
                if (n.id === selId) cls.push("g-selected");
                if (n.id === hoverId) cls.push("g-hover");
                if (neighborIds && !neighborIds.has(n.id)) cls.push("g-dim");
                if (filterDim) cls.push("g-filter-dim");
                return (
                  <g
                    key={n.id}
                    data-node-id={n.id}
                    className={cls.join(" ")}
                    transform={"translate(" + p.x + " " + p.y + ")"}
                    style={hidden ? { display: "none" } : undefined}
                    onPointerEnter={(e) => onNodeEnter(n, e)}
                    onPointerLeave={() => {
                      if (hoverId === n.id) setHoverId(null);
                    }}
                  >
                    <circle r={nodeRadius(n.weight)} />
                    <text className="g-label" y={nodeRadius(n.weight) + 13}>
                      {n.title}
                    </text>
                  </g>
                );
              })}
            </g>
          </g>
        </svg>
        <div className="absolute right-3 top-3 z-30 w-[268px] rounded-card border border-line bg-ink-850/90 p-3 shadow-soft backdrop-blur">
          <div className="flex items-center gap-2 rounded-input border border-line bg-ink-900/60 px-2.5 py-1.5 transition-colors duration-150 focus-within:border-sage-600">
            <Search size={13} className="shrink-0 text-fg-muted" aria-hidden="true" />
            <input
              value={filter}
              placeholder="Фильтр по названию…"
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleFilterEnter();
              }}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted"
            />
          </div>
          <div className="mt-2.5 flex items-center gap-1.5">
            <button className="panel-btn" onClick={() => zoomBy(1.4)} title="Приблизить" aria-label="Приблизить">
              <ZoomIn size={14} aria-hidden="true" />
            </button>
            <button className="panel-btn" onClick={() => zoomBy(1 / 1.4)} title="Отдалить" aria-label="Отдалить">
              <ZoomOut size={14} aria-hidden="true" />
            </button>
            <button className="panel-btn" onClick={resetView} title="Сброс вида" aria-label="Сброс вида">
              <RotateCcw size={14} aria-hidden="true" />
            </button>
            <button className="panel-btn" onClick={goToHub} title="К центру (Tempo)" aria-label="К центру">
              <LocateFixed size={14} aria-hidden="true" />
            </button>
            <span className="ml-auto text-xs tabular-nums text-fg-muted">
              {Math.round(camera.k * 100)}%
            </span>
            <button className="panel-btn" onClick={() => void load()} title="Обновить" aria-label="Обновить">
              <RefreshCw size={14} aria-hidden="true" />
            </button>
          </div>
          <button
            role="checkbox"
            aria-checked={showIsolated}
            onClick={() => setShowIsolated((v) => !v)}
            className="mt-2.5 flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-xs text-fg-soft transition-colors duration-150 hover:bg-white/[0.04]"
          >
            {showIsolated ? (
              <Eye size={13} className="text-sage-300" aria-hidden="true" />
            ) : (
              <EyeOff size={13} className="text-fg-muted" aria-hidden="true" />
            )}
            Показывать одиночные
          </button>
          <div className="mt-2 border-t border-line pt-2 text-xs text-fg-muted">
            {visibleNodeIds.size} узлов · {visibleLinkCount} связей
          </div>
          <div className="mt-2 space-y-1 text-xs text-fg-muted">
            <div className="flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full bg-sage-400" /> Заметка
            </div>
            <div className="flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full bg-sand" /> Задача
            </div>
            <div className="flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full bg-fg-muted" /> Выполнено
            </div>
            <div className="flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full border-2 border-sage-300 bg-ink-800" /> Хаб
            </div>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-fg-muted">
            Колесо — масштаб · Перетаскивание — сдвиг · Клик — открыть · Пробел+drag — сдвиг холста
          </p>
        </div>
        {hoverInfo && hoverPos && (
          <div
            className="pointer-events-none absolute z-40 rounded-md bg-ink-700 px-2.5 py-1.5 text-xs shadow-lift"
            style={{ left: hoverPos.x + 12, top: hoverPos.y + 12 }}
          >
            <div className="max-w-[220px] truncate font-medium text-fg">{hoverInfo.title}</div>
            <div className="text-fg-soft">{hoverInfo.kindLabel}</div>
          </div>
        )}
      </div>
    </div>
  );
}