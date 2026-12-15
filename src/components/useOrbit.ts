import { useRef, useState, type PointerEvent, type KeyboardEvent } from "react";
import type { View } from "../lib/studyLink";
import { home } from "../lib/studyLink";

const clipPitch = (value: number) => Math.max(-0.32, Math.min(1.12, value));
type Point = { x: number; y: number };
const point = ({ clientX: x, clientY: y }: PointerEvent) => ({ x, y });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function useOrbit(initial: View, maxZoom: number) {
  const [view, setView] = useState(initial);
  const [dragging, setDragging] = useState(false);
  const touches = useRef(new Map<number, Point>());
  const start = useRef<{ point: Point; view: View; span: number; moved: boolean } | null>(null);
  const clipZoom = (value: number) => Math.max(0.75, Math.min(maxZoom, value));
  const zoom = (delta: number) =>
    setView((v) => ({ ...v, zoom: clipZoom(v.zoom + delta * Math.max(1, v.zoom / 1.6)) }));
  function down(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 || touches.current.size >= 2) return;
    const p = point(e);
    touches.current.set(e.pointerId, p);
    e.currentTarget.setPointerCapture(e.pointerId);
    const [a, b] = touches.current.values();
    start.current = { point: p, view, span: b ? Math.max(1, distance(a, b)) : 0, moved: !!b };
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const d = start.current;
    if (!d || !touches.current.has(e.pointerId)) return;
    const p = point(e);
    touches.current.set(e.pointerId, p);
    const [a, b] = touches.current.values();
    if (!d.moved && distance(p, d.point) < 5) return;
    d.moved = true;
    setDragging(true);
    if (b) setView({ ...d.view, zoom: clipZoom((d.view.zoom * distance(a, b)) / d.span) });
    else
      setView({
        ...d.view,
        yaw: d.view.yaw - (p.x - d.point.x) * 0.012,
        pitch: clipPitch(d.view.pitch + (p.y - d.point.y) * 0.009)
      });
  }
  function end(e: PointerEvent<HTMLCanvasElement>) {
    if (!touches.current.delete(e.pointerId)) return false;
    const d = start.current;
    const [p] = touches.current.values();
    start.current = p ? { point: p, view, moved: true, span: 0 } : null;
    if (!p) setDragging(false);
    return !!d && !d.moved && distance(d.point, point(e)) < 5;
  }
  function key(e: KeyboardEvent<HTMLCanvasElement>) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const step = Math.PI / 12;
    switch (e.key) {
      case "ArrowRight":
      case "ArrowLeft":
        setView({ ...view, yaw: view.yaw + (e.key === "ArrowLeft" ? step : -step) });
        break;
      case "ArrowUp":
      case "ArrowDown":
        setView({ ...view, pitch: clipPitch(view.pitch + (e.key === "ArrowUp" ? step : -step)) });
        break;
      case "+":
      case "=":
        zoom(0.25);
        break;
      case "-":
        zoom(-0.25);
        break;
      case "Home":
        setView(home);
        break;
      default:
        return;
    }
    e.preventDefault();
  }
  return { view, setView, zoom, dragging, down, move, end, key };
}
