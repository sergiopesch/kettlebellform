/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { Box3, SkinnedMesh, Vector3 } from "three";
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
    return { rest, at };
  }
  throw Error("Missing atlas part " + name);
}

it.each(["Left", "Right"] as const)(
  "keeps the %s kneecap rigid and in front of the condyles across all lifts",
  (side) => {
    const cap = part("Patella · " + side);
    const retinaculum = part("Medial patellar retinaculum · " + side);
    const edge = retinaculum.rest.findIndex((v) => v.z > 0.005);
    expect(edge).toBeGreaterThanOrEqual(0);
    const rest = cap.rest[0].distanceTo(retinaculum.rest[edge]);
    let distortion = 0;
    for (const lesson of lessons) {
      for (const time of lesson.frames) {
        const rig = pose(lesson.id, time);
        const knee = side === "Left" ? rig.kneeL : rig.kneeR;
        const points = cap.rest.map((_, i) => cap.at(i));
        const center = new Box3().setFromPoints(points).getCenter(new Vector3());
        // Bounds for this mesh in metres, not clinical thresholds.
        expect(center.distanceTo(knee.position)).toBeGreaterThan(0.032);
        expect(center.distanceTo(knee.position)).toBeLessThan(0.048);
        expect(points[0].distanceTo(retinaculum.at(edge))).toBeCloseTo(rest, 6);
        for (let i = 1; i < points.length; i++) {
          distortion = Math.max(
            distortion,
            Math.abs(points[0].distanceTo(points[i]) - cap.rest[0].distanceTo(cap.rest[i]))
          );
        }
      }
    }
    expect(distortion).toBeLessThan(1e-6);
  }
);

it("moves only the working scapula on a strict press and keeps its labrum and clavicle connected", () => {
  const blade = part("Scapula · Right");
  const collar = part("Clavicle · Right");
  const labrum = part("Glenoid labrum · Right");
  const other = part("Scapula · Left");
  const tip = blade.rest.reduce((i, v, j) => (v.y < blade.rest[i].y ? j : i), 0);
  // Pick the closest pair on the acromial end of the clavicle in bind space.
  let a = 0,
    b = 0,
    gap = Infinity;
  collar.rest.forEach((v, i) => {
    if (Math.abs(v.x) < 0.14) return;
    blade.rest.forEach((u, j) => {
      const distance = v.distanceToSquared(u);
      if (distance < gap) {
        gap = distance;
        a = i;
        b = j;
      }
    });
  });
  pose("press", 0);
  const start = blade.at(tip),
    still = other.at(0);
  const radius = labrum.rest[0].distanceTo(atlas.bind.shoulderR);
  for (let i = 0; i <= 20; i++) {
    const rig = pose("press", i / 40);
    expect(labrum.at(0).distanceTo(rig.shoulderR.position)).toBeCloseTo(radius, 6);
    expect(collar.at(a).distanceTo(blade.at(b))).toBeLessThan(0.007);
    expect(other.at(0).distanceTo(still)).toBeLessThan(1e-6);
  }
  expect(start.x - blade.at(tip).x).toBeGreaterThan(0.035);
});

it("distributes the long hamstrings' excursion across the thigh when hinging", () => {
  pose("swing", 0.19);
  for (const name of ["Long head of biceps femoris", "Semimembranosus muscle", "Semitendinosus muscle"]) {
    const muscle = part(name + " · Right");
    const near = (y: number) =>
      muscle.rest.reduce((i, v, j) => (Math.abs(v.y - y) < Math.abs(muscle.rest[i].y - y) ? j : i), 0);
    const a = near(0.63),
      b = near(0.7);
    const length = muscle.at(a).distanceTo(muscle.at(b));
    expect(length).toBeLessThan(1.8 * muscle.rest[a].distanceTo(muscle.rest[b]));
  }
});
