/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import {
  Bone,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Skeleton,
  SkinnedMesh,
  Vector3
} from "three";
import { beforeEach, expect, it } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { createSectionSampler, type SectionAxis } from "../atlasSection";
import { movementRig } from "../movementRig";
import { specimens } from "../studyFocus";

const file = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const atlas = decodeAtlas(Uint8Array.from(gunzipSync(file)).buffer);
const body = createAtlas(atlas, false);
const sample = createSectionSampler(atlas, body.group);
const glute = "Gluteus maximus muscle · Right";
const thigh = "Rectus femoris muscle · Right";
const muscle = atlas.surfaces.find((s) => s.kind === "muscles")!;
const mesh = body.group.children.find(
  (m): m is SkinnedMesh => m instanceof SkinnedMesh && m.geometry === muscle.geometry
)!;

beforeEach(() => {
  body.clear();
  body.separate(0);
  body.group.visible = true;
  body.group.rotation.set(0, 0, 0);
  body.group.position.set(0, 0, 0);
  body.update(movementRig(atlas.bind, "squat", 0.48), true, 0);
  body.group.updateMatrixWorld(true);
});

// Shape with known dimensions and duplicated seam vertices, using the
// same indexed two-weight layout and identity bind as the packed atlas.
function fixture(geometry: BufferGeometry) {
  const vertices = geometry.attributes.position.count;
  const weights = new Uint8Array(vertices * 4);
  for (let i = 0; i < vertices; i++) weights[i * 4] = 255;
  geometry.setAttribute("skinIndex", new BufferAttribute(new Uint8Array(vertices * 4), 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(weights, 4, true));
  geometry.setAttribute("structure", new BufferAttribute(new Uint16Array(vertices).fill(1), 1));
  geometry.computeBoundingBox();
  const group = new Group();
  const bone = new Bone();
  const mesh = new SkinnedMesh(geometry);
  group.add(bone, mesh);
  mesh.bind(new Skeleton([bone]));
  const bounds = [
    {
      id: 1,
      firstVertex: 0,
      vertices,
      start: 0,
      count: geometry.index!.count,
      box: geometry.boundingBox!,
      joints: [0]
    }
  ];
  return createSectionSampler(
    { ...atlas, names: ["", "Test"], surfaces: [{ geometry, bounds, kind: "bones" }] },
    group
  );
}

it("stitches an exact ring across split seams in each plane without changing axis signs", () => {
  const section = fixture(new BoxGeometry(2, 4, 6).translate(1, 2, 3));
  for (const [axis, distance, width, height] of [
    ["x", 1, 6, 4],
    ["y", 2, 2, 6],
    ["z", 3, 2, 4]
  ] as const) {
    const result = section(axis, distance);
    expect(result).toHaveLength(1);
    expect(result[0].contours).toHaveLength(1);
    const { points, closed } = result[0].contours[0];
    expect(closed).toBe(true);
    const u = points.filter((_, i) => i % 2 === 0);
    const v = points.filter((_, i) => i % 2 === 1);
    expect([Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)]).toEqual([0, width, 0, height]);
    let twiceArea = 0;
    for (let i = 0; i < u.length; i++) {
      const j = (i + 1) % u.length;
      twiceArea += u[i] * v[j] - u[j] * v[i];
    }
    expect(Math.abs(twiceArea)).toBe(2 * width * height);
  }
});

it("reuses a snapshot while panning, then refreshes a corrected position buffer", () => {
  const box = new BoxGeometry(2, 2, 2);
  const section = fixture(box);
  const attr = box.getAttribute("position") as BufferAttribute;
  const data = attr.array;
  let reads = 0;
  Object.defineProperty(attr, "array", {
    get() {
      reads++;
      return data;
    }
  });
  expect(section("y", 3)).toEqual([]);
  expect(reads).toBe(0);
  const previous = section("x", 0)[0].contours[0].points;
  const initialReads = reads;
  expect(initialReads).toBeGreaterThan(0);
  expect(section("y", 0.8)).toHaveLength(1);
  expect(section("z", 0.3)).toHaveLength(1);
  expect(reads).toBe(initialReads);
  for (let i = 0; i < attr.count; i++) data[3 * i + 1] *= 0.5;
  attr.needsUpdate = true;
  expect(section("y", 0.8)).toEqual([]);
  expect(reads).toBeGreaterThan(initialReads);
  expect(Math.max(...previous)).toBe(1);
});

it("keeps open cuts open and drops duplicate, tangent and coplanar triangles", () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, -1, 0, 0, 1, 1, 0, 1], 3)
  );
  geometry.setIndex([0, 1, 2, 2, 1, 0, 2, 3, 4, 0, 3, 3, 2, 1, 5]);
  const result = fixture(geometry)("x", 0);
  expect(result[0].contours).toHaveLength(1);
  const { points, closed } = result[0].contours[0];
  expect(closed).toBe(false);
  expect(Array.from(points).sort()).toEqual([0, 0, 0, 1]);
});

// Deliberately independent reference: skin every vertex using Three, then
// intersect all edges with no pruning or pose/visibility cache.
function reference(name: string, axis: SectionAxis, plane: number) {
  const part = muscle.bounds.find((p) => atlas.names[p.id] === name)!;
  const points = Array.from({ length: part.vertices }, (_, i) =>
    mesh.getVertexPosition(i + part.firstVertex, new Vector3()).applyMatrix4(mesh.matrixWorld)
  );
  const point = (i: number) => points[muscle.geometry.index!.getX(i) - part.firstVertex];
  const hits: number[][] = [];
  for (let i = part.start; i < part.start + part.count; i++) {
    const a = point(i),
      b = point(i % 3 === 2 ? i - 2 : i + 1);
    if (a[axis] < plane === b[axis] < plane) continue;
    const p = a.clone().lerp(b, (plane - a[axis]) / (b[axis] - a[axis]));
    hits.push([axis === "x" ? p.z : p.x, axis === "y" ? p.z : p.y]);
  }
  return hits;
}

it("matches posed edges after panning, pose changes, spread and parent transforms", () => {
  for (const phase of [0, 0.48]) {
    body.update(movementRig(atlas.bind, "squat", phase), true, 0);
    body.group.rotation.y = phase;
    body.group.position.set(0.12, -0.06, 0.35);
    body.group.updateMatrixWorld(true);
    for (const spread of [0, 0.8]) {
      body.separate(spread, "hips");
      const center = body.landmark(glute)!.applyMatrix4(mesh.matrixWorld);
      for (const axis of ["x", "y", "z"] as const) {
        const plane = center[axis] + 0.00037;
        const expected = reference(glute, axis, plane);
        expect(expected.length).toBeGreaterThan(3);
        const section = sample(axis, plane).find((p) => p.name === glute)!;
        expect(section.kind).toBe("muscles");
        const points = section.contours.flatMap((c) => Array.from(c.points));
        expect(points.length).toBeGreaterThan(6);
        const worst = expected.reduce((error, [u, v]) => {
          let nearest = Infinity;
          for (let i = 0; i < points.length; i += 2)
            nearest = Math.min(nearest, Math.hypot(points[i] - u, points[i + 1] - v));
          return Math.max(error, nearest);
        }, 0);
        expect(worst).toBeLessThan(0.000002);
      }
    }
  }
});

it("preserves tissue identity and honours isolation, filtered windows and layer visibility", () => {
  const height = body.landmark(thigh)!.y;
  const previous = sample("y", height);
  const names = () => sample("y", height).map((p) => p.name);
  expect(previous.some((part) => part.kind === "bones")).toBe(true);
  expect(previous.every((part) => atlas.names[part.id] === part.name)).toBe(true);
  body.select({ kind: "muscles", name: thigh, isolated: true, hideBones: true });
  expect(names()).toEqual([thigh]);
  body.select(null, { ...specimens.quads, pairOnly: true });
  expect(names().sort()).toEqual(specimens.quads.structures.map((s) => s.name).sort());
  body.clear();
  body.update(movementRig(atlas.bind, "squat", 0.48), false, 0);
  body.group.updateMatrixWorld(true);
  expect(sample("y", height).every((part) => part.kind === "bones")).toBe(true);
  expect(sample("y", 20)).toEqual([]);
  expect(sample("y", NaN)).toEqual([]);
  body.group.visible = false;
  expect(names()).toEqual([]);
});

it("samples the independently posed cruciates only after the knee meshes are requested", () => {
  for (const [i, { name }] of atlas.supplemental.entries()) {
    body.select({ name, kind: "bones", isolated: true });
    body.group.updateMatrixWorld(true);
    const center = body.landmark(name)!;
    const parts = sample("y", center.y);
    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({ name, kind: "bones", id: atlas.names.length + i });
    expect(parts[0].contours.some((c) => c.closed)).toBe(true);
    body.update(movementRig(atlas.bind, "squat", 0.48), true, 0);
    const side = name.endsWith("Left") ? "L" : "R";
    body.select(undefined, undefined, side);
    body.group.updateMatrixWorld(true);
    const contextual = sample("y", center.y);
    expect(contextual.some((p) => p.id === parts[0].id)).toBe(true);
    expect(contextual.some((p) => p.id < atlas.names.length)).toBe(true);
    expect(
      contextual.every((p) => p.id < atlas.names.length || p.name.endsWith(side === "L" ? "Left" : "Right"))
    ).toBe(true);
    body.select(null);
    body.group.updateMatrixWorld(true);
    expect(sample("y", center.y).some((p) => p.name === name)).toBe(false);
  }
});
