// Stream the posed meshes in millimetres, without a browser or a renderer.
// node scripts/measure-knee.mjs | python3 scripts/measure-knee.py
import { once } from "node:events";
import { parseArgs } from "node:util";
import { Vector3 } from "three";
import { loadStudy } from "./load-study.mjs";

const { values } = parseArgs({ options: { steps: { type: "string" } } });
const steps = Number(values.steps ?? 100);
if (!Number.isSafeInteger(steps) || steps < 1) throw new Error("--steps requires a positive integer");
const { atlas, createAtlas, movementRig, lessons } = await loadStudy();
const body = createAtlas(atlas, false);
const bones = ["Femur", "Tibia", "Patella"];
const pads = ["Medial meniscus", "Lateral meniscus"];
const calf = ["Medial head of gastrocnemius", "Lateral head of gastrocnemius"];
const skins = {};
const topology = {};
const point = new Vector3();

for (const side of ["Left", "Right"]) {
  const knee = atlas.bind[side === "Left" ? "kneeL" : "kneeR"];
  skins[side] = {};
  topology[side] = {};
  for (const name of [...bones, ...pads, ...calf]) {
    const id = atlas.names.indexOf(name + " · " + side);
    const surface = atlas.surfaces.find((s) => s.bounds.some((p) => p.id === id));
    const mesh = body.group.children.find((c) => c.isSkinnedMesh && c.geometry === surface.geometry);
    const { start, count, firstVertex, vertices } = surface.bounds.find((p) => p.id === id);
    const index = mesh.geometry.index.array.subarray(start, start + count);
    topology[side][name] = {
      faces: Array.from(index, (i) => i - firstVertex),
      height: Array.from(
        { length: vertices },
        (_, i) => 1000 * (mesh.geometry.attributes.position.getY(firstVertex + i) - knee.y)
      )
    };
    skins[side][name] = () => {
      const xyz = new Array(vertices * 3);
      for (let i = 0; i < vertices; i++)
        mesh
          .getVertexPosition(firstVertex + i, point)
          .multiplyScalar(1000)
          .toArray(xyz, i * 3);
      return xyz;
    };
  }
}

async function emit(record) {
  if (!process.stdout.write(JSON.stringify(record) + "\n")) await once(process.stdout, "drain");
}
async function sample(lift, time, muscles) {
  body.update(movementRig(atlas.bind, lift, time), true, 0);
  body.group.updateMatrixWorld();
  const names = muscles ? [...bones, ...calf] : [...bones, ...pads];
  for (const [side, parts] of Object.entries(skins)) {
    const points = Object.fromEntries(names.map((name) => [name, parts[name]()]));
    await emit({ lift, time, side, muscles, points });
  }
}

await emit({ topology, bones, pads, calf });
for (const { id } of lessons) for (let i = 0; i <= steps; i++) await sample(id, i / steps, false);

// Keep the more expensive calf audit identical even in a short smoke run.
for (const [lift, time] of [
  ["squat", 0.48],
  ["split", 0.5],
  ["march", 0.25],
  ["march", 0.75],
  ["squat", 0.32],
  ["row", 0],
  ["swing", 0.2],
  ["deadlift", 0],
  ["press", 0]
])
  await sample(lift, time, true);
