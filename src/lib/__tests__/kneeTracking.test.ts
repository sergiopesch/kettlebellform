/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { Ray, SkinnedMesh, Triangle, Vector3 } from "three";
import { expect, it } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { movementRig } from "../movementRig";
import { lessons, type MovementId } from "../movements";

const file = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const atlas = decodeAtlas(Uint8Array.from(gunzipSync(file)).buffer);
const body = createAtlas(atlas, false);
function pose(id: MovementId, time: number) {
  const rig = movementRig(atlas.bind, id, time);
  body.update(rig, true, 0);
  body.group.updateMatrixWorld();
  return rig;
}

function part(name: string) {
  const id = atlas.names.indexOf(name);
  for (const surface of atlas.surfaces) {
    const range = surface.bounds.find((p) => p.id === id);
    if (!range) continue;
    const mesh = body.group.children.find(
      (child): child is SkinnedMesh => child instanceof SkinnedMesh && child.geometry === surface.geometry
    )!;
    const rest = Array.from({ length: range.vertices }, (_, i) =>
      new Vector3().fromBufferAttribute(surface.geometry.attributes.position, range.firstVertex + i)
    );
    const at = (i: number) => mesh.getVertexPosition(range.firstVertex + i, new Vector3());
    return { rest, at, range, index: surface.geometry.index! };
  }
  throw Error("Missing atlas part " + name);
}

function lowest(points: Vector3[]) {
  return points.reduce((i, v, j) => (v.y < points[i].y ? j : i), 0);
}

it.each(["Left", "Right"] as const)("limits %s patellar excursion without displacing the foot", (side) => {
  const cap = part("Patella · " + side);
  // This mesh includes the distal tendon through the tibial tuberosity.
  // The chord between mesh landmarks is a regression proxy, not tissue strain.
  const tendon = part("Rectus femoris muscle · " + side);
  const apex = lowest(cap.rest);
  const insertion = lowest(tendon.rest);
  const rest = cap.rest[apex].distanceTo(tendon.rest[insertion]);
  const knee = side === "Left" ? "kneeL" : "kneeR";
  const ankle = side === "Left" ? "ankleL" : "ankleR";
  const shin = body.group.children[atlas.joints.indexOf(knee)];
  const shaft = atlas.bind[ankle].clone().sub(atlas.bind[knee]);
  for (const lesson of lessons) {
    for (const time of lesson.frames) {
      const rig = pose(lesson.id, time);
      const end = shaft.clone().applyQuaternion(shin.quaternion).add(shin.position);
      expect(end.distanceTo(rig[ankle].position)).toBeLessThan(1e-6);
      const chord = cap.at(apex).distanceTo(tendon.at(insertion));
      expect(Math.abs(chord - rest)).toBeLessThan(0.009);
    }
  }
});

it.each(["Left", "Right"] as const)("limits %s tibial penetration throughout squat descent", (side) => {
  const tibia = part("Tibia · " + side);
  const { rest, range, index } = part("Femur · " + side);
  const knee = side === "Left" ? "kneeL" : "kneeR";
  const hip = side === "Left" ? "hipL" : "hipR";
  const pivot = atlas.bind[knee];
  const condyles: Triangle[] = [];
  const point = (i: number) => rest[index.getX(i) - range.firstVertex];
  for (let i = range.start; i < range.start + range.count; i += 3) {
    const triangle = new Triangle(point(i), point(i + 1), point(i + 2));
    if (Math.min(triangle.a.y, triangle.b.y, triangle.c.y) < pivot.y + 0.08) condyles.push(triangle);
  }
  expect(condyles.length).toBeGreaterThan(0);
  // Cast downward in the femur's rest frame. For points inside the
  // distal femur (odd crossing count), measure nearest surface depth.
  const ray = new Ray(new Vector3(), new Vector3(0, -1, 0));
  const hit = new Vector3();
  let depth = 0;
  for (let i = 0; i <= 24; i++) {
    const rig = pose("squat", i * 0.02);
    const inv = rig[hip].rotation.clone().invert();
    tibia.rest.forEach((v, j) => {
      if (v.y < pivot.y - 0.06) return;
      const p = ray.origin.copy(tibia.at(j)).sub(rig[knee].position).applyQuaternion(inv).add(pivot);
      let count = 0;
      for (const { a, b, c } of condyles) {
        if (ray.intersectTriangle(a, b, c, false, hit)) count++;
      }
      if (count % 2 === 0) return;
      let distance = Infinity;
      for (const face of condyles)
        distance = Math.min(distance, face.closestPointToPoint(p, hit).distanceTo(p));
      depth = Math.max(distance, depth);
    });
  }
  expect(depth).toBeLessThan(0.0015);
});
