/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { SkinnedMesh, Vector3, type Group, type BufferAttribute } from "three";
import { expect, it } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { movementRig } from "../movementRig";
import { lessons } from "../movements";

const file = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const stream = Uint8Array.from(gunzipSync(file));
const atlas = decodeAtlas(stream.buffer);
const surface = atlas.surfaces.find((s) => s.kind === "muscles")!;
const primary = createAtlas(atlas, false);
const ghost = createAtlas(atlas, true);
const { position } = surface.geometry.attributes;
function muscle(group: Group) {
  return group.children.find(
    (child): child is SkinnedMesh =>
      child instanceof SkinnedMesh &&
      child.geometry.attributes.structure === surface.geometry.attributes.structure
  )!;
}
const mesh = muscle(primary.group);
const squat = movementRig(atlas.bind, "squat", 0.48);
const curl = movementRig(atlas.bind, "curl", 0.5);

function volume(name: string, rest: boolean) {
  const { start, count, firstVertex, vertices } = surface.bounds.find((p) => atlas.names[p.id] === name)!;
  const points = Array.from({ length: vertices }, (_, i) =>
    rest
      ? new Vector3().fromArray(atlas.rest!, 3 * (firstVertex + i))
      : mesh.getVertexPosition(firstVertex + i, new Vector3())
  );
  const centroid = points.reduce((a, p) => a.add(p), new Vector3()).divideScalar(vertices);
  for (const p of points) p.sub(centroid);
  const point = (i: number) => points[surface.geometry.index!.getX(i) - firstVertex];
  const cross = new Vector3();
  let sum = 0;
  for (let i = start; i < start + count; i += 3)
    sum += point(i).dot(cross.crossVectors(point(i + 1), point(i + 2)));
  return sum / 6;
}

it("limits collapse of the short hip muscles and upper forearm on both sides", () => {
  primary.update(squat, true, 0);
  primary.group.updateMatrixWorld();
  for (const side of ["Left", "Right"]) {
    for (const name of [
      "Tensor fasciae latae",
      "Adductor brevis",
      "Adductor minimus",
      "Brachioradialis muscle",
      "Long head of biceps femoris"
    ]) {
      const label = name + " · " + side;
      const ratio = volume(label, false) / volume(label, true);
      expect(ratio, label).toBeGreaterThan(0.72);
      expect(ratio, label).toBeLessThan(1.2);
    }
  }
});

it("keeps comparison, scrubbing and exploded geometry independent, with no accumulated drift", () => {
  primary.update(squat, true, 0);
  const p = position.array.slice();
  expect(p.some((v, i) => Math.abs(v - atlas.rest![i]) > 0.01)).toBe(true);
  ghost.update(curl, true, 0);
  const compare = muscle(ghost.group).geometry.attributes.position.array;
  expect(compare.some((v, i) => Math.abs(v - p[i]) > 0.005)).toBe(true);
  const saved = compare.slice();
  primary.separate(0.8);
  expect(position.array.some((v, i) => Math.abs(v - p[i]) > 0.05)).toBe(true);
  primary.update(curl, true, 0);
  primary.separate(0);
  expect(position.array.every((v, i) => v === saved[i])).toBe(true);
  primary.update(squat, true, 0);
  expect(position.array.every((v, i) => v === p[i])).toBe(true);
  expect(compare.every((v, i) => v === saved[i])).toBe(true);
  const version = (position as BufferAttribute).version;
  primary.update(squat, true, 1);
  expect((position as BufferAttribute).version).toBe(version);
});

it("keeps a bounded continuous field around every illustrated pose, including between controls", () => {
  expect(atlas.fields.map((f) => f.child).sort()).toEqual(["elbowL", "elbowR", "hipL", "hipR"]);
  for (const lesson of lessons)
    for (const t of [...lesson.frames, 0.713]) {
      primary.update(movementRig(atlas.bind, lesson.id, t), true, 0);
      const sample = position.array.slice();
      primary.update(movementRig(atlas.bind, lesson.id, t + 0.0001), true, 0);
      let delta = 0;
      for (const { indices } of atlas.fields)
        for (const i of indices) {
          for (let k = 3 * i; k < 3 * i + 3; k++)
            delta = Math.max(delta, Math.abs(position.array[k] - sample[k]));
        }
      expect(delta, lesson.id + " at " + t).toBeLessThan(0.0002);
    }
});

it("rejects a correction addressing an out-of-range vertex", () => {
  const corrupt = stream.slice();
  const view = new DataView(corrupt.buffer);
  const size = view.getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(corrupt.subarray(4, 4 + size)));
  view.setUint32(4 + size + header.correctives.offset, position.count, true);
  expect(() => decodeAtlas(corrupt.buffer)).toThrow(/pose vertex/);
});

it("returns exactly to bind space and treats opposite quaternion signs as the same orientation", () => {
  const rig = movementRig(atlas.bind, "deadlift", 0);
  primary.update(rig, true, 0);
  const peak = position.array.slice();
  for (const { parent, child } of atlas.fields) rig[child].rotation.copy(rig[parent].rotation);
  primary.update(rig, true, 0);
  expect(position.array.every((value, i) => value === atlas.rest![i])).toBe(true);
  const equivalent = movementRig(atlas.bind, "deadlift", 0);
  for (const { child } of atlas.fields) {
    const q = equivalent[child].rotation;
    q.set(-q.x, -q.y, -q.z, -q.w);
  }
  primary.update(equivalent, true, 0);
  expect(position.array.every((value, i) => value === peak[i])).toBe(true);
});
