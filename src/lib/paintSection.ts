import { mapSpace, planes, type SectionFrame } from "./sectionStudy";
import { sectionColor } from "./sectionPalette";
import type { SectionPart } from "./atlasSection";

const lime = "#c1fa55";
type Shape = { part: SectionPart; fill: Path2D; stroke: Path2D };
export type SectionMap = ReturnType<typeof paintSection>;

// Reuse the exact same projected paths for picking, preview and 4K redraw.
// Never fill an incomplete contour. Even-odd fill keeps nested lumens open.
export function paintSection(canvas: HTMLCanvasElement, frame: SectionFrame, density = 1) {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const { width: w, height: h } = canvas;
  const size = Math.min(w, h);
  const px = Math.max(0.9 * density, size / 360);
  const { settings } = frame;
  const { color, edges } = planes[settings.axis];
  const { sx, sy, x, y, pixels, pick } = mapSpace(frame, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#0b1114";
  ctx.fillRect(0, 0, w, h);
  const grid = pixels * (pixels / size > 5 ? 0.01 : 0.05);
  ctx.beginPath();
  for (let i = sx(frame.anchor[planes[settings.axis].u]) % grid; i < w; i += grid) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i, h);
  }
  for (let j = sy(frame.anchor[planes[settings.axis].v]) % grid; j < h; j += grid) {
    ctx.moveTo(0, j);
    ctx.lineTo(w, j);
  }
  ctx.strokeStyle = "#a1bbc115";
  ctx.lineWidth = 0.65 * px;
  ctx.stroke();
  const paths: Shape[] = [];
  // A bounding box can overlap the crop even when all its segments miss
  // the map (e.g. two ends of the same muscle on either side of a knee).
  function crosses(a: number, b: number, c: number, d: number) {
    if (Math.max(a, c) < 0 || Math.min(a, c) > w || Math.max(b, d) < 0 || Math.min(b, d) > h) return false;
    if (a === c || b === d) return true;
    const x0 = -a / (c - a),
      x1 = (w - a) / (c - a),
      y0 = -b / (d - b),
      y1 = (h - b) / (d - b);
    return Math.max(0, Math.min(x0, x1), Math.min(y0, y1)) <= Math.min(1, Math.max(x0, x1), Math.max(y0, y1));
  }
  const rank = (a: SectionPart) => (a.name === settings.selected ? 2 : a.kind === "bones" ? 1 : 0);
  for (const part of [...frame.parts].sort((a, b) => rank(a) - rank(b))) {
    const fill = new Path2D(),
      stroke = new Path2D();
    let l = Infinity,
      t = Infinity,
      r = -Infinity,
      b = -Infinity;
    let visible = false;
    for (const { points, closed } of part.contours) {
      let lastX = closed ? sx(points[points.length - 2]) : sx(points[0]);
      let lastY = closed ? sy(points[points.length - 1]) : sy(points[1]);
      const path = new Path2D();
      for (let i = 0; i < points.length; i += 2) {
        const u = sx(points[i]),
          v = sy(points[i + 1]);
        if (!visible) visible = crosses(lastX, lastY, u, v);
        lastX = u;
        lastY = v;
        if (!i) path.moveTo(u, v);
        else path.lineTo(u, v);
        l = Math.min(l, u);
        t = Math.min(t, v);
        r = Math.max(r, u);
        b = Math.max(b, v);
      }
      if (closed) {
        path.closePath();
        fill.addPath(path);
      }
      stroke.addPath(path);
    }
    if (r < 0 || l > w || b < 0 || t > h) continue;
    if (!visible && !ctx.isPointInPath(fill, w / 2, h / 2, "evenodd")) continue;
    paths.push({ part, fill, stroke });
    const active = part.name === settings.selected;
    const base = active ? lime : sectionColor(part);
    const shade = ctx.createLinearGradient(l, t, r, b);
    shade.addColorStop(0, base);
    shade.addColorStop(0.6, base + "f4");
    shade.addColorStop(1, base + "b0");
    ctx.fillStyle = shade;
    ctx.fill(fill, "evenodd");
    ctx.lineJoin = "round";
    ctx.lineWidth = (active ? 3.2 : 1.55) * px;
    ctx.strokeStyle = "#101315ed";
    ctx.stroke(stroke);
    ctx.strokeStyle = active ? "#efffc1" : part.kind === "bones" ? "#fff6e3" : "#ffb39e";
    ctx.lineWidth = (active ? 1.65 : 0.58) * px;
    ctx.stroke(stroke);
  }
  // Mark the shared 3D point. Leave its centre clear to read small structures.
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, y - 8 * px);
  ctx.moveTo(x, y + 8 * px);
  ctx.lineTo(x, h);
  ctx.moveTo(0, y);
  ctx.lineTo(x - 8 * px, y);
  ctx.moveTo(x + 8 * px, y);
  ctx.lineTo(w, y);
  ctx.setLineDash([4 * px, 4 * px]);
  ctx.lineWidth = px;
  ctx.strokeStyle = "#eef7fba3";
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(x, y, 6 * px, 0, Math.PI * 2);
  ctx.strokeStyle = "#050809cc";
  ctx.lineWidth = 3 * px;
  ctx.stroke();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 1.3 * px;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold " + 13 * px + "px Inter, sans-serif";
  // Keep the marker discs clear of the ruler and zoom buttons in short
  // landscape maps. Geometry stays in model space at every pixel ratio.
  const sideY = Math.min(h / 2, Math.max(15 * px, h - 62 * px));
  for (const [i, [a, b]] of [
    [15 * px, sideY],
    [w - 15 * px, sideY],
    [w / 2, 15 * px],
    [w / 2, h - 15 * px]
  ].entries()) {
    ctx.fillStyle = "#0b1114ef";
    ctx.beginPath();
    ctx.arc(a, b, 11 * px, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(edges[i], a, b);
  }
  const step = [100, 50, 25, 10, 5].find((mm) => (mm * pixels) / 1000 < size * 0.22) ?? 5;
  const bar = (step * pixels) / 1000;
  ctx.fillStyle = "#0b1114dc";
  ctx.fillRect(8 * px, h - 41 * px, Math.max(bar + 16 * px, 62 * px), 35 * px);
  ctx.fillStyle = "#e4eeee";
  ctx.fillRect(16 * px, h - 15 * px, bar, 1.4 * px);
  for (const a of [16 * px, 16 * px + bar]) ctx.fillRect(a, h - 19 * px, 1.4 * px, 6 * px);
  ctx.textAlign = "left";
  ctx.font = "550 " + 11 * px + "px Inter, sans-serif";
  ctx.fillText(step + " mm", 16 * px, h - 28 * px);
  if (!paths.length) {
    ctx.fillStyle = "#12191df5";
    ctx.fillRect(0, h / 2 - 26 * px, w, 52 * px);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.font = "550 " + 14 * px + "px Inter, sans-serif";
    ctx.fillText("No contour here · reset or move the plane", w / 2, h / 2, w - 26 * px);
  }
  return {
    parts: paths.map((path) => path.part),
    pick,
    hits(u: number, v: number) {
      ctx.lineWidth = 8 * px;
      const hits: SectionPart[] = [];
      for (let i = paths.length - 1; i >= 0; i--) {
        const path = paths[i];
        if (ctx.isPointInPath(path.fill, u, v, "evenodd") || ctx.isPointInStroke(path.stroke, u, v))
          hits.push(path.part);
      }
      // Repeated taps cycle overlapping structures in a stable order,
      // independent of which one was drawn last as the active selection.
      return hits.sort((a, b) => a.id - b.id);
    }
  };
}
