import { muscleGroups, jointStudies } from "../lib/studyFocus";

export const regionPins = {
  arms: muscleGroups.arm.structures,
  torso: muscleGroups.abdomen.structures,
  legs: muscleGroups.quads.structures,
  hips: muscleGroups.glutes.structures,
  shoulders: [jointStudies.cap.structures[0], muscleGroups.cuff.structures[0]]
};

type Projection = { x: number; y: number };

// Place callouts around the figure and keep the layer rail clear.
export function positionCallout(
  el: HTMLLabelElement,
  point: Projection,
  origin: Projection,
  left: boolean,
  width: number,
  height: number
) {
  const x = (point.x * width) / 100;
  const y = (point.y * height) / 100;
  const sideways = width >= 550 && width > height * 1.7 && height < 455;
  const stacked = sideways && width < 740;
  el.classList.toggle("stacked", stacked);
  const rail = sideways ? 186 : width <= 610 ? 62 : width <= 900 ? 80 : 105;
  el.hidden = x < 0 || x > width - rail || y < 0 || y > height;
  if (el.hidden) return;

  const margin = width > 850 ? 0.27 * width : width > 610 ? 0.22 * width : Math.min(0.205 * width + 6, 110);
  const endX = sideways
    ? left || stacked
      ? 145
      : width - rail - 116
    : left
      ? margin
      : width - rail - margin;
  const rise = Math.min(46, 0.065 * height);
  const endY = stacked
    ? height - (left ? 61 : 93)
    : Math.max(
        sideways ? 112 : width <= 610 ? 130 : 0.22 * height,
        Math.min(height - 66, y + (left ? rise : -rise))
      );
  const sx = (origin.x * width) / 100;
  const sy = (origin.y * height) / 100;
  const svg = el.querySelector("svg")!;
  const [leader, path] = svg.querySelectorAll("line");
  const [from, to] = svg.querySelectorAll("circle");
  for (const line of [leader, path]) {
    line.setAttribute("x1", String(x));
    line.setAttribute("y1", String(y));
  }
  leader.setAttribute("x2", String(endX));
  leader.setAttribute("y2", String(endY));
  path.setAttribute("x2", String(sx));
  path.setAttribute("y2", String(sy));
  from.setAttribute("cx", String(sx));
  from.setAttribute("cy", String(sy));
  svg.querySelector("g")!.style.display = Math.hypot(sx - x, sy - y) > 11 ? "" : "none";
  to.setAttribute("cx", String(x));
  to.setAttribute("cy", String(y));
  el.style.setProperty("--end-x", endX + "px");
  el.style.setProperty("--end-y", endY + "px");
}
