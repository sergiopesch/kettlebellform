import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject
} from "react";
import { home, studyFraming, type View } from "../lib/studyLink";

type Point = { x: number; y: number };
type Drag = {
  from: Point;
  view: View;
  span: number;
  pan: boolean;
  moved: boolean;
  latest: View;
};
const clipPitch = (value: number) => Math.max(-0.32, Math.min(1.12, value));
const clipPan = (value: number) => Math.max(-1.5, Math.min(1.5, value));
const clipZoom = (value: number, max: number, view: View) =>
  Math.max(
    0.75,
    Math.min(
      view.focus && "part" in view.focus ? max : Math.min(max, view.focus?.group === "cruciate" ? 18 : 8),
      value
    )
  );
const point = ({ clientX: x, clientY: y }: PointerEvent | WheelEvent) => ({ x, y });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// In an orthographic view, pixels map directly to metres in the camera plane.
// Keep the world point under the initial midpoint at the current midpoint,
// even when zoom is already clamped and the fingers are just panning.
function reframe(view: View, zoom: number, from: Point, to: Point, rect: DOMRect, overhead: boolean): View {
  const { width, height, left, top } = rect;
  if (!width || !height) return view;
  const framing = studyFraming(overhead, width, height);
  const x = left + width * framing.x;
  const y = top + height * framing.y;
  const before = framing.span / (height * view.zoom);
  const after = framing.span / (height * zoom);
  return {
    ...view,
    zoom,
    panX: clipPan((view.panX ?? 0) + (from.x - x) * before - (to.x - x) * after),
    panY: clipPan((view.panY ?? 0) + (y - from.y) * before - (y - to.y) * after)
  };
}

export function useOrbit(
  initial: View,
  maxZoom: number,
  overhead = false,
  canvas?: RefObject<HTMLCanvasElement | null>
) {
  const [view, setView] = useState(initial);
  const [dragging, setDragging] = useState(false);
  const touches = useRef(new Map<number, Point>());
  const start = useRef<Drag | null>(null);
  const zoom = (delta: number) =>
    setView((v) => ({ ...v, zoom: clipZoom(v.zoom + delta * Math.max(1, v.zoom / 1.6), maxZoom, v) }));

  useEffect(() => {
    const el = canvas?.current;
    if (!el) return;
    function wheel(e: WheelEvent) {
      if (!e.deltaY) return;
      e.preventDefault();
      if (start.current) return;
      const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rect.height : 1;
      // Trackpad pinches arrive as a sequence of small Ctrl-wheel events.
      const factor = Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.009 : 0.0018));
      const p = point(e);
      setView((v) => {
        const next = clipZoom(v.zoom * factor, maxZoom, v);
        return next === v.zoom ? v : reframe(v, next, p, p, rect, overhead);
      });
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [canvas, overhead, maxZoom]);

  function down(e: PointerEvent<HTMLCanvasElement>) {
    const active = touches.current;
    if ((e.button !== 0 && e.button !== 2) || active.size >= 2 || active.has(e.pointerId)) return;
    const base = start.current?.latest ?? view;
    active.set(e.pointerId, point(e));
    e.currentTarget.setPointerCapture(e.pointerId);
    const [a, b] = active.values();
    start.current = {
      from: b ? midpoint(a, b) : a,
      view: base,
      latest: base,
      span: b ? Math.max(1, distance(a, b)) : 0,
      pan: e.shiftKey || e.button === 2,
      moved: !!b
    };
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const d = start.current;
    if (!d || !touches.current.has(e.pointerId)) return;
    const p = point(e);
    touches.current.set(e.pointerId, p);
    if (!d.moved && distance(p, d.from) < 5) return;
    d.moved = true;
    setDragging(true);
    const [a, b] = touches.current.values();
    const rect = e.currentTarget.getBoundingClientRect();
    if (b || d.pan) {
      const next = b ? clipZoom((d.view.zoom * distance(a, b)) / d.span, maxZoom, d.view) : d.view.zoom;
      d.latest = reframe(d.view, next, d.from, b ? midpoint(a, b) : p, rect, overhead);
    } else {
      const sensitivity = Math.PI / Math.max(300, Math.min(640, rect.width, rect.height));
      d.latest = {
        ...d.view,
        yaw: d.view.yaw - (p.x - d.from.x) * sensitivity,
        pitch: clipPitch(d.view.pitch + (p.y - d.from.y) * sensitivity)
      };
    }
    setView(d.latest);
  }
  function end(e: PointerEvent<HTMLCanvasElement>) {
    const d = start.current;
    if (!d || !touches.current.delete(e.pointerId)) return false;
    const [p] = touches.current.values();
    // A pointer can lift before React commits the last move. Continue from
    // the last calculated view and never treat either finger as a tap.
    start.current = p ? { ...d, from: p, view: d.latest, moved: true, span: 0, pan: false } : null;
    if (!p) setDragging(false);
    return e.type === "pointerup" && !d.moved && !d.pan && distance(d.from, point(e)) < 5;
  }
  function key(e: KeyboardEvent<HTMLCanvasElement>, reset = () => setView(home)) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const step = Math.PI / 12;
    const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    const dy = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
    if (dx || dy) {
      if (e.shiftKey) {
        const rect = e.currentTarget.getBoundingClientRect();
        const shift = Math.min(rect.width, rect.height) / 12;
        const from = { x: 0, y: 0 };
        const to = { x: dx * shift, y: -dy * shift };
        setView((v) => reframe(v, v.zoom, from, to, rect, overhead));
      } else setView((v) => ({ ...v, yaw: v.yaw - dx * step, pitch: clipPitch(v.pitch + dy * step) }));
    } else if (e.key === "+" || e.key === "=") zoom(0.25);
    else if (e.key === "-") zoom(-0.25);
    else if (e.key === "Home") reset();
    else return;
    e.preventDefault();
  }
  function contextMenu(e: MouseEvent<HTMLCanvasElement>) {
    e.preventDefault();
  }
  return { view, setView, zoom, dragging, down, move, end, key, contextMenu };
}
