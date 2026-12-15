/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { Line3, Mesh, SkinnedMesh, SphereGeometry, TubeGeometry, Vector3 } from "three";
import { expect, it } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { kettlebell } from "../athleteScene";
import { movementRig } from "../movementRig";
import { lessons } from "../movements";

const compressed = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const atlas = decodeAtlas(Uint8Array.from(gunzipSync(compressed)).buffer);
const body = createAtlas(atlas, false);
const bell = kettlebell();
const tube = bell.children.find(
  (p) => p instanceof Mesh && p.geometry instanceof TubeGeometry
) as Mesh<TubeGeometry>;
const ball = bell.children.find(
  (p) => p instanceof Mesh && p.geometry instanceof SphereGeometry
) as Mesh<SphereGeometry>;
const { path, radius, tubularSegments } = tube.geometry.parameters;
const bar = path.getSpacedPoints(tubularSegments);
const segments = bar.slice(1).map((end, i) => new Line3(bar[i], end));

// Check the structures at risk of intersections in the old poses: the
// gripped hands and the abdominal obliques behind the goblet squat.
const samples = atlas.surfaces.map(({ geometry, bounds }) => {
  const mesh = body.group.children.find(
    (child) => child instanceof SkinnedMesh && child.geometry === geometry
  ) as SkinnedMesh;
  const indices: number[] = [];
  for (const part of bounds) {
    if (
      !part.joints.some((j) => atlas.joints[j].startsWith("wrist")) &&
      !atlas.names[part.id].includes("abdominal oblique")
    )
      continue;
    for (let i = 0; i < part.vertices; i++) indices.push(part.firstVertex + i);
  }
  return { mesh, indices };
});

it.each(lessons)("keeps each loaded hand wrapped around the $id handle through the entire rep", ({ id }) => {
  const single = ["row", "march", "press", "push"].includes(id);
  const closest = new Vector3();
  let maxOffset = 0,
    maxDeviation = 0;
  for (let i = 0; i <= 100; i++) {
    const rig = movementRig(atlas.bind, id, i / 100);
    const inverse = rig.handle.rotation.clone().invert();
    for (const s of ["R", "L"] as const) {
      if (s === "L" && single) continue;
      const wrist = rig[`wrist${s}`];
      const forearm = rig[`elbow${s}`].position.clone().sub(wrist.position);
      const hand = new Vector3(0, 1, 0).applyQuaternion(wrist.rotation);
      maxDeviation = Math.max(maxDeviation, hand.angleTo(forearm));
      const center = new Vector3(0, -0.088, -0.027)
        .applyQuaternion(wrist.rotation)
        .add(wrist.position)
        .sub(rig.handle.position)
        .applyQuaternion(inverse);
      const distances = segments.map((segment) =>
        segment.closestPointToPoint(center, true, closest).distanceTo(center)
      );
      maxOffset = Math.max(maxOffset, Math.min(...distances));
    }
  }
  expect((maxDeviation * 180) / Math.PI).toBeLessThan(23);
  expect(maxOffset).toBeLessThan(0.003);
});

// A coincident grip centre alone can hide an iron bar crossing the fingers.
// Probe the skinned mesh in the bell's coordinate system at the two ends of
// the movement. This checks the samples, not continuous triangle contact.
it.each(["squat", "split", "row", "march", "press", "push"] as const)(
  "clears the posed tissue and bones of the $id grip",
  (id) => {
    const p = new Vector3(),
      nearest = new Vector3(),
      relative = new Vector3();
    let barGap = Infinity,
      ballGap = Infinity;
    for (const t of [0, 0.5]) {
      const rig = movementRig(atlas.bind, id, t);
      const inverse = rig.handle.rotation.clone().invert();
      body.update(rig, true, 0);
      body.group.updateMatrixWorld();
      for (const { mesh, indices } of samples) {
        for (const i of indices) {
          mesh.getVertexPosition(i, p).sub(rig.handle.position).applyQuaternion(inverse);
          if (Math.abs(p.x) > 0.15 || Math.abs(p.z) > 0.13 || p.y > 0.025 || p.y < -0.33) continue;
          const d = relative.copy(p).sub(ball.position).divide(ball.scale).length();
          ballGap = Math.min(ballGap, d - ball.geometry.parameters.radius);
          if (Math.abs(p.z) > 0.022 || p.y < -0.155) continue;
          for (const segment of segments) {
            const distance = segment.closestPointToPoint(p, true, nearest).distanceTo(p);
            barGap = Math.min(barGap, distance - radius);
          }
        }
      }
    }
    expect(barGap).toBeGreaterThan(-0.0005);
    expect(barGap).toBeLessThan(0.002);
    expect(ballGap).toBeGreaterThan(0);
  }
);

it("braces the free hand in front of the thigh throughout the row", () => {
  for (const time of [0, 0.28, 0.49, 0.78]) {
    const { wristL, kneeL, hipL } = movementRig(atlas.bind, "row", time);
    const thigh = new Line3(kneeL.position, hipL.position);
    const hand = new Vector3(0, -0.088, -0.027).applyQuaternion(wristL.rotation).add(wristL.position);
    const p = thigh.closestPointToPoint(hand, true, new Vector3());
    expect(hand.z).toBeGreaterThan(p.z);
    expect(hand.distanceTo(p)).toBeGreaterThan(0.09);
    expect(hand.distanceTo(p)).toBeLessThan(0.11);
  }
});
