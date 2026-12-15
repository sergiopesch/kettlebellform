// node scripts/measure-continuity.mjs [--lift push] [--steps 120] [--json]
// Sample the runtime geometry, including corrective shapes, independently of
// how they were fitted. These maxima flag frames to inspect. A fast, smooth
// movement can also have a large second difference. `change` is twice the
// distance from a point to the midpoint of its two neighbours in time.
// At a smooth point, doubling --steps should roughly quarter this value.
import { parseArgs } from "node:util";
import { Vector3 } from "three";
import { loadStudy } from "./load-study.mjs";

const { values } = parseArgs({
  options: { lift: { type: "string" }, steps: { type: "string" }, json: { type: "boolean" } }
});
const steps = Number(values.steps ?? 120);
if (!Number.isSafeInteger(steps) || steps < 3) throw new Error("--steps requires an integer of at least 3");
const { atlas, createAtlas, lessons, movementRig } = await loadStudy();
const lifts = lessons.filter(({ id }) => !values.lift || values.lift === id);
if (!lifts.length) throw new Error("Unknown lift " + values.lift);
const radiusMm = 80;
const body = createAtlas(atlas, false);
const meshes = body.group.children.filter((mesh) => mesh.isSkinnedMesh);

// Select material points once in the bind pose. A moving spatial cut would
// bring different vertices into the measurement on consecutive frames.
function region(joint, parent) {
  const points = [],
    edges = [];
  const p = new Vector3();
  for (const mesh of meshes) {
    const { attributes, index } = mesh.geometry;
    const local = new Map();
    for (let i = 0; i < attributes.position.count; i++) {
      p.fromBufferAttribute(attributes.position, i);
      if (p.distanceTo(atlas.bind[joint]) > radiusMm / 1000) continue;
      const point = {
        mesh,
        i,
        name: atlas.names[attributes.structure.getX(i)],
        position: new Vector3(),
        start: new Vector3(),
        step: new Vector3(),
        firstStep: new Vector3()
      };
      local.set(i, point);
      points.push(point);
    }
    // Each edge with both ends inside the sphere contributes once.
    const seen = new Set();
    for (let i = 0; i < index.count; i++) {
      const a = index.getX(i),
        b = index.getX(i % 3 === 2 ? i - 2 : i + 1);
      if (!local.has(a) || !local.has(b)) continue;
      const key = Math.min(a, b) * attributes.position.count + Math.max(a, b);
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ a: local.get(a), b: local.get(b), length: 0 });
    }
  }
  if (!edges.length) throw new Error("No geometry at " + joint);
  const delta = new Vector3();
  function sample(rig, frame, peaks) {
    // Remove translation and rotation of the proximal segment. The remaining
    // displacement includes both articulation and soft-tissue deformation.
    const inverse = rig[parent].rotation.clone().invert();
    for (const v of points) {
      v.mesh.getVertexPosition(v.i, p).sub(rig[joint].position).applyQuaternion(inverse);
      if (!frame) v.start.copy(p);
      else {
        delta.subVectors(p, v.position);
        record(peaks.step, delta.length(), frame, v);
        if (frame === 1) v.firstStep.copy(delta);
        else record(peaks.change, delta.distanceTo(v.step), frame - 1, v);
        v.step.copy(delta);
        if (frame === steps) {
          record(peaks.change, v.firstStep.distanceTo(delta), 0, v);
          record(peaks.closure, p.distanceTo(v.start), frame, v);
        }
      }
      v.position.copy(p);
    }
    // Edge length is invariant to rigid motion, including distal rotation.
    for (const edge of edges) {
      const length = edge.a.position.distanceTo(edge.b.position);
      if (frame) record(peaks.edge, Math.abs(length - edge.length), frame, edge.a, edge.b);
      edge.length = length;
    }
  }
  return { joint, sample, vertices: points.length, edges: edges.length };
}

// Step and edge frames identify the end of an interval. The second
// difference is labelled at its centre, wrapping at the loop seam.
function record(peak, metres, frame, a, b) {
  if (!Number.isFinite(metres)) throw new Error("Non-finite geometry at " + a.name);
  if (metres * 1000 <= peak.mm) return;
  peak.mm = metres * 1000;
  peak.frame = frame;
  peak.structure = a.name;
  peak.vertices = b ? [a.i, b.i] : [a.i];
}

const regions = {};
for (const side of ["L", "R"]) {
  const parents = { shoulder: "torso", elbow: "shoulder" + side, hip: "hips", knee: "hip" + side };
  for (const [joint, parent] of Object.entries(parents))
    (regions[joint] ??= []).push(region(joint + side, parent));
}

const rows = [];
for (const { id: lift } of lifts) {
  const results = Object.keys(regions).map((joint) => ({
    lift,
    joint,
    step: emptyPeak(),
    change: emptyPeak(),
    edge: emptyPeak(),
    closure: emptyPeak()
  }));
  for (let frame = 0; frame <= steps; frame++) {
    const rig = movementRig(atlas.bind, lift, frame / steps);
    body.update(rig, true, 0);
    body.group.updateMatrixWorld(true);
    for (const row of results) for (const probe of regions[row.joint]) probe.sample(rig, frame, row);
  }
  rows.push(...results);
}

function emptyPeak() {
  return { mm: 0, frame: null, structure: null, vertices: [] };
}

if (values.json) console.log(JSON.stringify({ steps, radiusMm, regions, rows }, null, 2));
else {
  console.log(`Bilateral maxima in mm within ${radiusMm} mm of each joint, ${steps} steps per cycle.`);
  console.log("Step = local displacement. Change = difference of consecutive step vectors at frame.");
  console.log("Edge = absolute change of edge length per step. Closure = start to end drift.");
  const mm = (peak) => Number(peak.mm.toFixed(5));
  console.table(
    rows.map(({ lift, joint, step, change, edge, closure }) => ({
      lift,
      joint,
      step: mm(step),
      change: mm(change),
      edge: mm(edge),
      closure: mm(closure),
      frame: mm(change) ? change.frame : "-",
      peakChangeAt: mm(change) ? change.structure : "-"
    }))
  );
}
