/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { Box3, Ray, SkinnedMesh, Triangle, Vector3 } from "three";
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
      expect(shin.position.distanceTo(rig[knee].position)).toBeLessThan(0.0037);
      const chord = cap.at(apex).distanceTo(tendon.at(insertion));
      expect(Math.abs(chord - rest)).toBeLessThan(0.009);
    }
  }
});

type Part = ReturnType<typeof part>;

// Keep faces crossing the boundary of the study region. Reuse vertices
// within a face set so that neighbouring triangles can be recognized.
function patch(mesh: Part, inside: (v: Vector3) => boolean) {
  const { index, range, rest } = mesh;
  const points = rest.map((v) => v.clone());
  const point = (i: number) => points[index.getX(i) - range.firstVertex];
  const faces: Faces = [];
  for (let i = range.start; i < range.start + range.count; i += 3) {
    const a = point(i),
      b = point(i + 1),
      c = point(i + 2);
    if (!inside(a) && !inside(b) && !inside(c)) continue;
    const triangle = new Triangle(a, b, c);
    // Coincident vertices after packing can produce zero-area faces.
    if (triangle.getArea() === 0) continue;
    faces.push({ triangle, box: new Box3().setFromPoints([a, b, c]) });
  }
  expect(faces.length).toBeGreaterThan(0);
  return {
    faces,
    posed() {
      points.forEach((v, i) => v.copy(mesh.at(i)));
      for (const {
        triangle: { a, b, c },
        box
      } of faces)
        box.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
      return faces.sort((a, b) => a.box.min.x - b.box.min.x);
    }
  };
}

type Faces = Array<{ triangle: Triangle; box: Box3 }>;

// Check edges in both directions. A vertex-only test misses two
// triangles that cross with all six corners outside the other mesh.
function crossings(first: Faces, second = first) {
  const ray = new Ray(),
    hit = new Vector3();
  function edge(p: Vector3, q: Vector3, { a, b, c }: Triangle) {
    ray.origin.copy(p);
    ray.direction.subVectors(q, p).normalize();
    return ray.intersectTriangle(a, b, c, false, hit) && hit.distanceToSquared(p) < p.distanceToSquared(q);
  }
  function pierces({ a, b, c }: Triangle, t: Triangle) {
    return edge(a, b, t) || edge(b, c, t) || edge(c, a, t);
  }
  let pairs = 0;
  for (let i = 0; i < first.length; i++) {
    const { triangle: u, box } = first[i];
    for (let j = first === second ? i + 1 : 0; j < second.length; j++) {
      const { triangle: v, box: other } = second[j];
      if (other.min.x > box.max.x) break;
      if (!box.intersectsBox(other)) continue;
      if (first === second && [u.a, u.b, u.c].some((p) => p === v.a || p === v.b || p === v.c)) continue;
      if (pierces(u, v) || pierces(v, u)) pairs++;
    }
  }
  return pairs;
}

// Cast away from the shaft in bind coordinates. An odd crossing count
// puts the sampled point inside the bone. Distances are model metres.
function depth(point: Vector3, faces: Faces, direction: number) {
  const ray = new Ray(point, new Vector3(0, direction, 0)),
    hit = new Vector3();
  let count = 0;
  for (const {
    triangle: { a, b, c },
    box
  } of faces) {
    if (point.x < box.min.x || point.x > box.max.x || point.z < box.min.z || point.z > box.max.z) continue;
    if (ray.intersectTriangle(a, b, c, false, hit)) count++;
  }
  if (count % 2 === 0) return 0;
  let minimum = Infinity;
  for (const { triangle } of faces)
    minimum = Math.min(minimum, triangle.closestPointToPoint(point, hit).distanceTo(point));
  return minimum;
}

it.each(["Left", "Right"] as const)("keeps the %s tibia and patella clear of the femur", (side) => {
  const level = atlas.bind[side === "Left" ? "kneeL" : "kneeR"].y;
  const femur = patch(part("Femur · " + side), (v) => v.y < level + 0.08);
  const tibia = patch(part("Tibia · " + side), (v) => v.y > level - 0.06);
  const patella = patch(part("Patella · " + side), () => true);
  for (const lesson of lessons) {
    const times = new Set<number>(lesson.frames);
    if (lesson.id === "squat" || lesson.id === "split") for (let i = 0; i <= 25; i++) times.add(i * 0.02);
    for (const time of times) {
      pose(lesson.id, time);
      const thigh = femur.posed(),
        shin = tibia.posed(),
        cap = patella.posed();
      expect(
        crossings(thigh, shin) + crossings(thigh, cap) + crossings(shin, cap),
        lesson.id + " " + time
      ).toBe(0);
    }
  }
});

it.each(["Left", "Right"] as const)("limits %s meniscus intrusion and calf folding", (side) => {
  const knee = side === "Left" ? "kneeL" : "kneeR";
  const hip = side === "Left" ? "hipL" : "hipR";
  const pivot = atlas.bind[knee];
  const shin = body.group.children[atlas.joints.indexOf(knee)];
  const femur = patch(part("Femur · " + side), (v) => v.y < pivot.y + 0.12);
  const tibia = patch(part("Tibia · " + side), (v) => v.y > pivot.y - 0.12);
  const pads = ["Medial", "Lateral"].map((name) => part(name + " meniscus · " + side));
  const heads = ["Medial", "Lateral"].map((name) => part(name + " head of gastrocnemius · " + side));
  const near = (v: Vector3) => Math.abs(v.y - pivot.y) < 0.095;
  const calf = heads.map((mesh) => patch(mesh, near));
  for (const [id, t] of [
    ["squat", 0.32],
    ["squat", 0.48],
    ["split", 0.12],
    ["split", 0.5],
    ["march", 0.25],
    ["march", 0.75],
    ["deadlift", 0],
    ["row", 0],
    ["swing", 0.2],
    ["press", 0]
  ] as const) {
    const rig = pose(id, t);
    const upper = rig[hip].rotation.clone().invert(),
      lower = shin.quaternion.clone().invert();
    function penetration(mesh: Part) {
      let peak = 0;
      mesh.rest.forEach((v, i) => {
        if (!near(v)) return;
        const p = mesh.at(i);
        peak = Math.max(
          peak,
          depth(p.clone().sub(rig[knee].position).applyQuaternion(upper).add(pivot), femur.faces, -1),
          depth(p.sub(shin.position).applyQuaternion(lower).add(pivot), tibia.faces, 1)
        );
      });
      return peak;
    }
    // The source itself has shallow overlaps at muscle attachments.
    // These are regression tolerances, not clinical tissue limits.
    for (const pad of pads) expect(penetration(pad), id + " " + t).toBeLessThan(0.0012);
    for (const head of heads) expect(penetration(head), id + " " + t).toBeLessThan(0.003);
    for (const tissue of calf) expect(crossings(tissue.posed()), id + " " + t).toBeLessThan(45);
  }
});
