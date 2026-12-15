// node scripts/measure-visibility.mjs [--lift press] [--out DIR]
// Run from the checkout to measure. Optional --out writes PPM masks and
// view-by-view counts. Sample times and scale are fixed across builds.
// Counts are a visual audit of the model. A visible bone may be a perfectly
// normal landmark. This pass cannot diagnose penetration or anatomical error.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Vector3 } from "three";

// Centre crop of a 3840 x 2160 orthographic view spanning 1.28 x 0.72 m.
// Test only the near-side named bones inside a 120 mm sphere at the joint.
// Include occlusion by both sides of the body. Omit props, lighting and UI.
const scale = 2160 / 0.72;
const size = 2 * 0.12 * scale;
const yawDegrees = [-45, -90, -135];
const targets = {
  shoulder: ["Humerus", "Scapula", "Clavicle"],
  elbow: ["Humerus", "Ulna", "Radius"],
  hip: ["Femur", "Hip bone"],
  knee: ["Femur", "Patella", "Tibia"]
};
const samples = [
  ["press", 0, "shoulder"],
  ["press", 0.31, "shoulder"],
  ["press", 0.51, "shoulder"],
  ["push", 0.34, "shoulder"],
  ["push", 0.52, "shoulder"],
  ["row", 0.49, "shoulder"],
  ["swing", 0.61, "shoulder"],
  ["curl", 0.5, "elbow"],
  ["squat", 0.48, "elbow"],
  ["swing", 0.19, "hip"],
  ["deadlift", 0, "hip"],
  ["rdl", 0.48, "hip"],
  ["squat", 0.48, "hip"],
  ["squat", 0, "knee"],
  ["squat", 0.48, "knee"],
  ["split", 0.5, "knee"],
  ["march", 0.75, "knee"]
];

// Double-sided orthographic depth test. Screen coordinates put each integer
// sample at the centre of a pixel. Depth increases towards the observer.
export function rasterize(width, xyz, triangles, parts) {
  const depth = new Float64Array(width * width).fill(-Infinity);
  const ids = new Uint16Array(width * width);
  for (let i = 0; i < triangles.length; i += 3) {
    const a = 3 * triangles[i],
      b = 3 * triangles[i + 1],
      c = 3 * triangles[i + 2];
    const ax = xyz[a],
      bx = xyz[b],
      cx = xyz[c];
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx)));
    const x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx)));
    if (x0 > x1) continue;
    const ay = xyz[a + 1],
      by = xyz[b + 1],
      cy = xyz[c + 1];
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy)));
    const y1 = Math.min(width - 1, Math.floor(Math.max(ay, by, cy)));
    if (y0 > y1) continue;
    const ux = bx - ax,
      uy = by - ay,
      vx = cx - ax,
      vy = cy - ay;
    const det = ux * vy - uy * vx;
    if (!det) continue;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const u = ((x - ax) * vy - (y - ay) * vx) / det;
        const v = ((y - ay) * ux - (x - ax) * uy) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = (1 - u - v) * xyz[a + 2] + u * xyz[b + 2] + v * xyz[c + 2];
        const j = y * width + x;
        if (z > depth[j]) {
          depth[j] = z;
          ids[j] = parts[triangles[i]];
        }
      }
    }
  }
  return { width, depth, ids };
}

function pose(mesh) {
  const { attributes, index } = mesh.geometry;
  const p = new Vector3();
  const world = new Float64Array(3 * attributes.position.count);
  for (let i = 0; i < attributes.position.count; i++) {
    mesh
      .getVertexPosition(i, p)
      .applyMatrix4(mesh.matrixWorld)
      .toArray(world, i * 3);
  }
  if (!world.every(Number.isFinite)) throw Error("Invalid pose");
  return { world, triangles: index.array, parts: attributes.structure.array };
}

export function project({ world, triangles, parts }, centre, yaw) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  const xyz = new Float64Array(world.length);
  for (let i = 0; i < world.length; i += 3) {
    const x = world[i] - centre.x,
      z = world[i + 2] - centre.z;
    xyz[i] = (size - 1) / 2 + scale * (c * x - s * z);
    xyz[i + 1] = (size - 1) / 2 - scale * (world[i + 1] - centre.y);
    xyz[i + 2] = scale * (s * x + c * z);
  }
  return rasterize(size, xyz, triangles, parts);
}

export function measure(bones, muscle, targets, image) {
  const { width } = bones;
  const counts = targets.map(() => ({ exposed: 0, projected: 0 }));
  for (let i = 0; i < bones.ids.length; i++) {
    const id = bones.ids[i];
    const x = (i % width) - (width - 1) / 2,
      y = Math.floor(i / width) - (width - 1) / 2;
    const index = targets.indexOf(id);
    const target = index >= 0 && x * x + y * y + bones.depth[i] ** 2 <= (width / 2) ** 2;
    const visible = id && bones.depth[i] > muscle.depth[i];
    if (target) {
      counts[index].projected++;
      if (visible) counts[index].exposed++;
    }
    if (image) {
      // Magenta = first named bone, gold = comparison landmarks,
      // grey = other bone, blue = muscle, black = background.
      let colour = muscle.ids[i] ? 0x34517d : 0x000000;
      if (visible) colour = 0x8a909a;
      if (visible && target) colour = index === 0 ? 0xff4294 : 0xf6bb49;
      image.writeUIntBE(colour, 3 * i, 3);
    }
  }
  return counts;
}

async function main() {
  const {
    values: { out, lift: filter }
  } = parseArgs({ options: { out: { type: "string" }, lift: { type: "string" } } });
  if (filter !== undefined && !samples.some(([id]) => id === filter)) throw Error("Unknown lift: " + filter);
  if (out) await mkdir(out, { recursive: true });
  const { loadStudy } = await import("./load-study.mjs");
  const { atlas, createAtlas, movementRig } = await loadStudy();
  const model = createAtlas(atlas, false);
  const meshes = atlas.surfaces.map((s) => [
    s.kind,
    model.group.children.find((m) => m.geometry === s.geometry)
  ]);
  const rows = [],
    views = [];
  for (const [lift, time, joint] of samples) {
    if (filter && lift !== filter) continue;
    const rig = movementRig(atlas.bind, lift, time);
    model.update(rig, true, 0);
    model.group.updateMatrixWorld();
    const surfaces = Object.fromEntries(meshes.map(([kind, mesh]) => [kind, pose(mesh)]));
    const centre = rig[joint + "R"].position;
    const ids = targets[joint].map((name) => atlas.names.indexOf(name + " · Right"));
    if (ids.includes(-1)) throw Error("Missing structure in " + joint);
    const sums = targets[joint].map(() => ({ exposed: 0, projected: 0 }));
    for (const degrees of yawDegrees) {
      const yaw = (degrees * Math.PI) / 180;
      const image = out ? Buffer.alloc(size * size * 3) : null;
      const counts = measure(
        project(surfaces.bones, centre, yaw),
        project(surfaces.muscles, centre, yaw),
        ids,
        image
      );
      for (const [i, { exposed, projected }] of counts.entries()) {
        sums[i].exposed += exposed;
        sums[i].projected += projected;
        views.push({ lift, time, joint, yaw: degrees, bone: targets[joint][i], exposed, projected });
      }
      if (image) {
        const header = Buffer.from(`P6\n${size} ${size}\n255\n`);
        await writeFile(join(out, `${lift}-${time}-${joint}${degrees}.ppm`), Buffer.concat([header, image]));
      }
    }
    const [primary, ...rest] = targets[joint].map(
      (name, i) => name + " " + sums[i].exposed + "/" + sums[i].projected
    );
    rows.push({ lift, time, joint, primary, landmarks: rest.join(", ") });
  }
  if (out) await writeFile(join(out, "views.json"), JSON.stringify(views, null, 2) + "\n");
  console.log(
    "Right side. Exposed / projected bone pixels summed over 3 views. Visible landmarks alone do not establish penetration."
  );
  console.table(rows);
}

if (import.meta.main) await main();
