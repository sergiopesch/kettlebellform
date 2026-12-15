/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { Box3, Ray, SkinnedMesh, Triangle, Vector3 } from "three";
import { expect, it } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { movementRig } from "../movementRig";
import type { MovementId } from "../movements";

const file = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const atlas = decodeAtlas(Uint8Array.from(gunzipSync(file)).buffer);
const body = createAtlas(atlas, false);
const surface = atlas.surfaces.find((s) => s.kind === "muscles")!;
const mesh = body.group.children.find(
  (child): child is SkinnedMesh => child instanceof SkinnedMesh && child.geometry === surface.geometry
)!;
const { bones } = mesh.skeleton;
const { position } = mesh.geometry.attributes;
const indices = mesh.geometry.index!;
const deltoids = surface.bounds.filter((p) => atlas.names[p.id].endsWith("part of deltoid muscle · Right"));

function pose(id: MovementId, t: number) {
  const rig = movementRig(atlas.bind, id, t);
  atlas.skinning.update(rig, bones);
  body.group.updateMatrixWorld();
  return rig.shoulderR.position;
}

// Signed volume is sensitive to folds as well as shrinkage. Use the same
// triangulation and a shoulder-relative origin for both poses.
function cap(center: Vector3, bind = false) {
  const cross = new Vector3();
  let radius = Infinity;
  const volume = deltoids.map(({ start, count, firstVertex, vertices }) => {
    const points = Array.from({ length: vertices }, (_, j) => {
      const i = firstVertex + j;
      const v = bind
        ? new Vector3().fromBufferAttribute(position, i)
        : mesh.getVertexPosition(i, new Vector3());
      v.sub(center);
      radius = Math.min(radius, v.length());
      return v;
    });
    const at = (i: number) => points[indices.getX(i) - firstVertex];
    let sum = 0;
    for (let i = start; i < start + count; i += 3) {
      sum += at(i).dot(cross.crossVectors(at(i + 1), at(i + 2)));
    }
    return sum / 6;
  });
  return { radius, volume, total: volume.reduce((a, b) => a + b, 0) };
}

it("restores both shoulder girdles to their bind transforms after a press", () => {
  const rig = movementRig(atlas.bind, "press", 0.5);
  atlas.skinning.update(rig, bones);
  for (const joint of Object.keys(atlas.bind) as (keyof typeof atlas.bind)[]) {
    rig[joint].position = atlas.bind[joint].clone();
    rig[joint].rotation.identity();
  }
  atlas.skinning.update(rig, bones);
  bones.forEach((bone, i) => {
    if (!/^(wrap|scapula|clavicle)/.test(atlas.joints[i])) return;
    expect(bone.position.distanceTo(atlas.skinning.pivots[i])).toBeLessThan(1e-8);
    expect(Math.abs(bone.quaternion.w)).toBeCloseTo(1, 10);
  });
});

it("maintains deltoid coverage and volume from the rack through overhead elevation", () => {
  expect(deltoids).toHaveLength(3);
  const rest = cap(atlas.bind.shoulderR, true);
  for (const lift of ["press", "push", "swing", "row", "curl"] as const) {
    for (const t of [0, 0.25, 0.31, 0.4, 0.5, 0.61, 0.75]) {
      const posed = cap(pose(lift, t));
      // Regression bounds for this atlas only. The radius detects deep
      // collapse towards the pivot, not every possible bone intersection.
      expect(posed.radius).toBeGreaterThan(0.75 * rest.radius);
      expect(posed.total / rest.total).toBeGreaterThan(0.85);
      expect(posed.total / rest.total).toBeLessThan(1.25);
      posed.volume.forEach((volume, i) => {
        expect(volume / rest.volume[i]).toBeGreaterThan(0.72);
        expect(volume / rest.volume[i]).toBeLessThan(1.4);
      });
    }
  }
});

function embeddedVertices(target: string, sources: typeof deltoids, tolerance: number, minHeight = 0) {
  const id = atlas.names.indexOf(target);
  const bone = atlas.surfaces.find((s) => s.bounds.some((p) => p.id === id))!;
  const arm = body.group.children.find(
    (child): child is SkinnedMesh => child instanceof SkinnedMesh && child.geometry === bone.geometry
  )!;
  const { start, count } = bone.bounds.find((p) => p.id === id)!;
  const at = (i: number) => arm.getVertexPosition(bone.geometry.index!.getX(i), new Vector3());
  const triangles = Array.from({ length: count / 3 }, (_, n) => {
    const i = start + 3 * n;
    return new Triangle(at(i), at(i + 1), at(i + 2));
  });
  // Odd ray parity is a proxy on the simplified shells. Ignore shallow
  // contact because surfaces already meet around their attachments.
  const box = new Box3();
  for (const { a, b, c } of triangles) box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
  const ray = new Ray(new Vector3(), new Vector3(1, 0.17, 0.07).normalize());
  const hit = new Vector3();
  let embedded = 0;
  for (const { firstVertex, vertices } of sources) {
    for (let i = firstVertex; i < firstVertex + vertices; i++) {
      if (position.getY(i) < minHeight) continue;
      mesh.getVertexPosition(i, ray.origin);
      if (!box.containsPoint(ray.origin)) continue;
      let crossings = 0;
      for (const { a, b, c } of triangles) {
        // The ray has positive slope in all axes. Skip triangles entirely
        // below its origin, particularly the distal humeral shaft.
        if (ray.origin.y > Math.max(a.y, b.y, c.y)) continue;
        if (ray.intersectTriangle(a, b, c, false, hit)) crossings++;
      }
      if (crossings % 2 === 0) continue;
      if (triangles.every((t) => t.closestPointToPoint(ray.origin, hit).distanceTo(ray.origin) > tolerance)) {
        embedded++;
      }
    }
  }
  return embedded;
}

it("limits deltoid intrusion into the packed humerus at lockout", () => {
  pose("press", 0.5);
  const embedded = embeddedVertices("Humerus · Right", deltoids, 0.001);
  // Nine of 2,111 vertices already meet this criterion in bind space,
  // concentrated at the distal insertion. Direct skinning reached 273.
  expect(embedded).toBeLessThan(18);
});

it("keeps spanning muscle frames continuous through the half-turn at lockout", () => {
  const controls = bones.filter((_, i) => /^wrap\d+R$/.test(atlas.joints[i]));
  expect(controls.length).toBeGreaterThan(0);
  for (const lift of ["press", "push"] as const) {
    pose(lift, 0.3);
    const last = controls.map((bone) => bone.quaternion.clone());
    let step = 0;
    for (let i = 61; i <= 140; i++) {
      pose(lift, i / 200);
      controls.forEach(({ quaternion }, j) => {
        step = Math.max(step, quaternion.angleTo(last[j]));
        last[j].copy(quaternion);
      });
    }
    expect(step).toBeLessThan(0.08);
  }
});

it("keeps the long and lateral triceps heads separated as the elbow moves inward", () => {
  pose("deadlift", 0.51);
  for (const side of ["Left", "Right"]) {
    const heads = ["Long", "Lateral"].map((name) =>
      surface.bounds.find((p) => atlas.names[p.id] === name + " head of triceps brachii · " + side)!
    );
    const hits =
      embeddedVertices(atlas.names[heads[0].id], [heads[1]], 0.004) +
      embeddedVertices(atlas.names[heads[1].id], [heads[0]], 0.004);
    expect(hits).toBeLessThan(6);
  }
});

it("limits short-head biceps intrusion into the humerus as the arm moves inward", () => {
  const samples = [
    ["deadlift", 0.51],
    ["swing", 0.19],
    ["swing", 0.61],
    ["curl", 0.5]
  ] as const;
  for (const side of ["Left", "Right"]) {
    const shortHead = surface.bounds.find(
      (p) => atlas.names[p.id] === "Short head of biceps brachii · " + side
    )!;
    for (const [lift, t] of samples) {
      pose(lift, t);
      // Only test the proximal portion routed over the humeral head.
      expect(embeddedVertices("Humerus · " + side, [shortHead], 0.001, 1.28)).toBeLessThan(4);
    }
  }
});

it("limits rotator cuff penetration and edge stretch at lockout", () => {
  pose("press", 0.51);
  const cuff = surface.bounds.filter((p) =>
    /^(Supraspinatus|Infraspinatus|Subscapularis|Teres minor) muscle · Right$/.test(atlas.names[p.id])
  );
  expect(cuff).toHaveLength(4);
  expect(embeddedVertices("Humerus · Right", cuff, 0.004)).toBe(0);
  let peak = 0;
  const a = new Vector3(),
    b = new Vector3();
  for (const { start, count } of cuff) {
    for (let i = start; i < start + count; i += 3) {
      for (let j = 0; j < 3; j++) {
        const u = indices.getX(i + j),
          v = indices.getX(i + ((j + 1) % 3));
        const length = a.fromBufferAttribute(position, u).distanceTo(b.fromBufferAttribute(position, v));
        if (length < 0.001) continue;
        peak = Math.max(peak, mesh.getVertexPosition(u, a).distanceTo(mesh.getVertexPosition(v, b)) / length);
      }
    }
  }
  // The largest edge-length ratio on this simplified mesh was 4.63.
  expect(peak).toBeLessThan(3.6);
});
