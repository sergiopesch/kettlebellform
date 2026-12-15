// node scripts/measure-explosion.mjs
// Compare the length of each unique indexed muscle edge before and after
// full separation in exactly the same pose. This measures distortion from
// the exploded view, independently of rig motion and corrective shapes.
import { Vector3 } from "three";
import { loadStudy } from "./load-study.mjs";

const { atlas, createAtlas, lessons, movementRig } = await loadStudy();
const body = createAtlas(atlas, false);
const { geometry } = atlas.surfaces.find((s) => s.kind === "muscles");
const mesh = body.group.children.find((child) => child.geometry === geometry);
const count = geometry.attributes.position.count;
const edges = new Set();
const index = geometry.index;
for (let i = 0; i < index.count; i++) {
  const a = index.getX(i);
  const b = index.getX(i % 3 === 2 ? i - 2 : i + 1);
  edges.add(Math.min(a, b) * count + Math.max(a, b));
}

const points = Array.from({ length: count }, () => new Vector3());
function measure(amount, lengths) {
  body.separate(amount);
  for (let i = 0; i < count; i++) mesh.getVertexPosition(i, points[i]);
  let j = 0;
  for (const edge of edges) {
    const a = points[Math.floor(edge / count)];
    const b = points[edge % count];
    lengths[j++] = a.distanceTo(b) * 1000;
  }
}

const initial = new Float64Array(edges.size);
const spread = new Float64Array(edges.size);
let poses = 0,
  overOneMm = 0,
  overHundredthMm = 0,
  maxChangeMm = 0;
for (const { id, frames } of lessons) {
  for (const time of frames) {
    body.update(movementRig(atlas.bind, id, time), true, 0);
    body.group.updateMatrixWorld(true);
    measure(0, initial);
    measure(1, spread);
    poses++;
    for (let i = 0; i < edges.size; i++) {
      const delta = Math.abs(spread[i] - initial[i]);
      if (!Number.isFinite(delta)) throw new Error(`Non-finite edge for ${id} at ${time}`);
      if (delta > 1) overOneMm++;
      if (delta > 0.01) overHundredthMm++;
      maxChangeMm = Math.max(maxChangeMm, delta);
    }
  }
}

// CPU cost of the spread control alone. Excludes WebGL uploads and drawing.
const times = [];
for (let i = 0; i < 500; i++) {
  const start = performance.now();
  body.separate(i / 499);
  times.push(performance.now() - start);
}
times.sort((a, b) => a - b);
console.log({
  poses,
  edgesPerPose: edges.size,
  comparisons: poses * edges.size,
  overOneMm,
  overHundredthMm,
  maxChangeMm,
  separateMedianMs: times[250],
  separateP95Ms: times[475]
});
