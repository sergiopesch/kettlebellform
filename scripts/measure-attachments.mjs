// node scripts/measure-attachments.mjs > attachments.json
// The top of a mesh is a proxy for a pelvic attachment. Repeat the measurement
// at three widths to show how sensitive the result is to patch selection.
import { Vector3 } from "three";
import { loadStudy } from "./load-study.mjs";

const { atlas, lessons, createAtlas, movementRig } = await loadStudy();
const body = createAtlas(atlas, false);
const muscles = atlas.surfaces.find((s) => s.kind === "muscles");
const mesh = body.group.children.find((m) => m.geometry === muscles.geometry);
const names = [
  "Rectus femoris muscle",
  "Long head of biceps femoris",
  "Semitendinosus muscle",
  "Adductor magnus",
  "Adductor brevis",
  "Adductor longus"
];
const widths = [2, 5, 10];
const probes = names.flatMap((name) =>
  ["Left", "Right"].map((side) => {
    const label = name + " · " + side;
    const { vertices, firstVertex } = muscles.bounds.find((p) => atlas.names[p.id] === label);
    const points = Array.from({ length: vertices }, (_, j) => {
      const i = firstVertex + j;
      return { i, rest: new Vector3().fromArray(atlas.rest, i * 3) };
    });
    const top = Math.max(...points.map((p) => p.rest.y));
    // Keep the same material points, even when the model is inverted.
    const patches = widths.map((width) => ({
      width,
      points: points.filter((p) => p.rest.y >= top - width / 1000),
      distances: []
    }));
    return { name, side, patches };
  })
);
const point = new Vector3();
for (const lesson of lessons) {
  for (const t of [...lesson.frames, 0.713]) {
    const rig = movementRig(atlas.bind, lesson.id, t);
    body.update(rig, true, 0);
    body.group.updateMatrixWorld(true);
    const inverse = rig.hips.rotation.clone().invert();
    for (const { patches } of probes) {
      for (const { points, distances } of patches) {
        for (const { i, rest } of points) {
          mesh.getVertexPosition(i, point).sub(rig.hips.position).applyQuaternion(inverse).add(atlas.bind.hips);
          distances.push(1000 * point.distanceTo(rest));
        }
      }
    }
  }
}

function stats(values) {
  if (!values.length || !values.every(Number.isFinite)) throw new Error("Invalid attachment samples");
  values.sort((a, b) => a - b);
  const at = (q) => Number(values[Math.floor((values.length - 1) * q)].toFixed(3));
  return { samples: values.length, medianMm: at(0.5), p95Mm: at(0.95), maxMm: at(1) };
}

const results = names.map((name) => {
  const sides = probes.filter((p) => p.name === name);
  return {
    name,
    patches: widths.map((widthMm, i) => ({
      widthMm,
      both: stats(sides.flatMap((p) => p.patches[i].distances)),
      sides: sides.map(({ side, patches }) => ({
        side,
        vertices: patches[i].points.length,
        ...stats(patches[i].distances)
      }))
    }))
  };
});
console.log(JSON.stringify(results, null, 2));
