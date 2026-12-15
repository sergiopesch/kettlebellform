import type { Movement } from "../lib/movements";

const covers = import.meta.glob<string>("../assets/moves/*.webp", { eager: true, import: "default" });
const studies = import.meta.glob<string>("../assets/phases/*.webp", { eager: true, import: "default" });
export const study = (id: string, i: number) => studies["../assets/phases/" + id + "-" + i + ".webp"];
export const cover = (lesson: Movement) => covers["../assets/moves/" + lesson.id + ".webp"];
export const pad = (value: number) => String(value).padStart(2, "0");

// This chart uses the same joint and bind pose as the 3D guide. Update just
// the playhead and readout on each tick, keeping the full curve cached.
export function paintBend(
  el: HTMLButtonElement,
  series: readonly number[],
  time: number,
  joint: string,
  angle: number
) {
  const value = el.querySelector("b")!;
  if (el.dataset.joint !== joint) {
    el.dataset.joint = joint;
    const label = joint === "Arm" ? "Arm lift" : joint + " bend";
    el.querySelector("span")!.textContent = label;
    el.title = joint === "Arm" ? "Upper arm elevation relative to the torso" : label + " from straight";
  }
  const degrees = angle + "°";
  if (value.textContent !== degrees) value.textContent = degrees;
  const description = el.title + ", " + degrees;
  if (el.getAttribute("aria-description") !== description) el.setAttribute("aria-description", description);
  const chart = el.querySelector("svg")!;
  const max = Math.max(15, ...series);
  const y = (v: number) => 39 - (32 * v) / max;
  if (lastSeries.get(el) !== series) {
    const points = series.map((v, i) => 2 + 1.46 * i + "," + y(v).toFixed(2)).join(" ");
    chart.querySelector("polyline")!.setAttribute("points", points);
    chart.querySelector("polygon")!.setAttribute("points", "2,44 " + points + " 148,44");
    lastSeries.set(el, series);
  }
  const cx = String(2 + 146 * time);
  const circle = chart.querySelector("circle")!;
  circle.setAttribute("cx", cx);
  circle.setAttribute("cy", String(y(angle)));
  chart.querySelector("line")!.setAttribute("x1", cx);
  chart.querySelector("line")!.setAttribute("x2", cx);
}
const lastSeries = new WeakMap<HTMLButtonElement, readonly number[]>();
