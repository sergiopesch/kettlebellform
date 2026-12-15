// Feed scripts/measure-contact.py the actual Three.js vertices, including any
// pre-skin changes. Keep the audit independent of the corrective solver.
import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { loadStudy } from "./load-study.mjs";

const { atlas, createAtlas, lessons, movementRig } = await loadStudy();
const body = createAtlas(atlas, false);
const meshes = body.group.children.filter((mesh) => mesh.isSkinnedMesh);
const parts = JSON.parse(readFileSync(0, "utf8")).map((name) => {
  const id = atlas.names.indexOf(name);
  for (const { geometry, bounds } of atlas.surfaces) {
    const part = bounds.find((b) => b.id === id);
    if (!part) continue;
    const mesh = meshes.find((item) => item.geometry === geometry);
    const { start, count, firstVertex, vertices } = part;
    const faces = Array.from(geometry.index.array.subarray(start, start + count), (i) => i - firstVertex);
    return { mesh, firstVertex, vertices, faces };
  }
  throw new Error("Missing contact probe " + name);
});
const [lift] = process.argv.slice(2);
const selected = lift ? lessons.filter(({ id }) => id === lift) : lessons;
if (!selected.length) throw new Error("Unknown lift " + lift);
const poses = selected.flatMap(({ id, frames }) => [
  ...frames.map((t) => ({ id, t, sample: "illustrated" })),
  // An additional time between illustrated frames, outside the fitted keys.
  { id, t: 0.713, sample: "intermediate" }
]);
console.log(JSON.stringify({ poses, parts: parts.map(({ vertices, faces }) => ({ vertices, faces })) }));
const positions = new Float64Array(3 * parts.reduce((n, p) => n + p.vertices, 0));
const point = new Vector3();
function capture() {
  body.group.updateMatrixWorld(true);
  let offset = 0;
  for (const { mesh, firstVertex, vertices } of parts) {
    for (let i = 0; i < vertices; i++) {
      mesh
        .getVertexPosition(firstVertex + i, point)
        .multiplyScalar(1000)
        .toArray(positions, offset);
      offset += 3;
    }
  }
  process.stdout.write(Buffer.from(positions.buffer).toString("base64") + "\n");
}

capture();
for (const { id, t } of poses) {
  body.update(movementRig(atlas.bind, id, t), true, 0);
  capture();
}
