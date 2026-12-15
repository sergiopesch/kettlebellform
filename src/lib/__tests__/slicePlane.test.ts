// @vitest-environment node
import { expect, it, vi } from "vitest";
import * as T from "three";
import { sectionColor } from "../sectionPalette";
import { createSlicePlane, type SlicePlaneConfig } from "../slicePlane";

const slice = {
  axis: "y",
  center: { x: 0.1, y: 0.8, z: -0.25 },
  width: 1,
  height: 1.8,
  color: "#89ceff",
  cut: false,
  parts: [
    {
      name: "Femur",
      kind: "bones",
      id: 1,
      contours: [{ points: new Float32Array([0.05, 0.1, 0.12, 0.15, 0.1, 0.18]), closed: true }]
    },
    {
      name: "Sartorius",
      kind: "muscles",
      id: 2,
      contours: [{ points: new Float32Array([0.11, 0.1, 0.15, 0.13, 0.13, 0.17]), closed: false }]
    }
  ]
} satisfies SlicePlaneConfig;

function setup() {
  const scene = new T.Scene();
  const plane = createSlicePlane(scene);
  const group = scene.children[0];
  const surface = group.children[0] as T.Mesh;
  const [hidden, lit] = group.children.slice(1) as T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>[];
  const cap = group.children[3] as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
  return { scene, plane, group, surface, hidden, lit, cap };
}

it.each(["x", "y", "z"] as const)("places %s sections in the sampler's native metre coordinates", (axis) => {
  const { plane, group, surface, lit } = setup();
  const { center, width, height } = slice;
  plane.update({ ...slice, axis });
  expect(group.position.toArray()).toEqual([center.x, center.y, center.z]);
  expect(surface.scale.toArray()).toEqual([width, height, 1]);
  // The first closed edge runs from the last point back to the first.
  const edge = lit.geometry.attributes.ends;
  const point = lit.localToWorld(new T.Vector3(edge.getZ(4), edge.getW(4), 0));
  const expected = {
    x: new T.Vector3(center.x, 0.1, 0.05),
    y: new T.Vector3(0.05, center.y, 0.1),
    z: new T.Vector3(0.05, 0.1, center.z)
  };
  expect(point.distanceTo(expected[axis])).toBeLessThan(1e-6);
  plane.dispose();
});

it("batches frame, open lines, closed rings, highlight and cursor in draw order", () => {
  const { plane, lit, hidden } = setup();
  plane.update(slice);
  expect(lit.geometry.instanceCount).toBe(4 + 3 + 2 + 4);
  expect(hidden.geometry).toBe(lit.geometry);
  expect(hidden.material.depthFunc).toBe(T.GreaterDepth);
  expect(lit.material.depthTest).toBe(true);
  expect(lit.material.depthWrite).toBe(false);
  const styles = lit.geometry.attributes.style;
  expect(styles.getX(4)).toBe(2);
  expect(styles.getX(8)).toBe(1);
  plane.update({ ...slice, selected: "Femur", cut: true });
  expect(hidden.visible).toBe(false);
  expect(lit.geometry.attributes.style).toBe(styles);
  expect(styles.getX(4)).toBe(1);
  expect(styles.getX(8)).toBe(3);
  plane.update({ ...slice, parts: [] });
  expect(lit.geometry.instanceCount).toBe(8);
  plane.dispose();
});

it("hides between uses, reuses existing buffers and releases GPU resources on growth and disposal", () => {
  const { plane, scene, group, lit, surface, hidden, cap } = setup();
  expect(group.visible).toBe(false);
  plane.update({ ...slice, parts: [] });
  const dispose = vi.spyOn(lit.geometry, "dispose");
  plane.update(slice);
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(group.visible).toBe(true);
  plane.update();
  expect(group.visible).toBe(false);
  const cleanup = [surface.geometry, lit.material, hidden.material, cap.geometry, cap.material].map(
    (resource) => vi.spyOn(resource, "dispose")
  );
  plane.dispose();
  expect(scene.children).toHaveLength(0);
  expect(dispose).toHaveBeenCalledTimes(2);
  for (const fn of cleanup) expect(fn).toHaveBeenCalledOnce();
});

it("places a tracked cursor independently from the anatomical plane center", () => {
  const { plane, lit } = setup();
  const cursor = { x: 0.21, y: 0.8, z: -0.12 };
  const last = () => lit.geometry.instanceCount - 1;
  plane.update(slice);
  const ends = lit.geometry.attributes.ends;
  expect(ends.getX(last())).toBe(0);
  expect(ends.getY(last())).toBe(0);
  plane.update({ ...slice, cursor });
  const projected = lit.localToWorld(new T.Vector3(ends.getX(last()), ends.getY(last()), 0));
  expect(projected.distanceTo(new T.Vector3().copy(cursor))).toBeLessThan(1e-6);
  plane.dispose();
});

it("caps closed contours using map colors and leaves incomplete sections hollow", () => {
  const { plane, cap } = setup();
  const [bone, muscle] = slice.parts;
  plane.update(slice);
  expect(cap.visible).toBe(false);
  plane.update({ ...slice, cut: true });
  expect(cap.visible).toBe(true);
  expect(cap.geometry.drawRange.count).toBe(3);
  const color = () => new T.Color().fromBufferAttribute(cap.geometry.attributes.color, 0).getHexString();
  expect(color()).toBe(sectionColor(bone).slice(1));
  plane.update({ ...slice, selected: bone.name, cut: true });
  expect(color()).toBe("b4ee48");
  plane.update({ ...slice, cut: true, parts: [muscle] });
  expect(cap.visible).toBe(false);
  plane.dispose();
});

it("preserves holes, nested islands and separate regions regardless of ring winding or order", () => {
  const { plane, cap } = setup();
  const box = (a: number, b: number) => ({
    points: new Float32Array([a, a, b, a, b, b, a, b]),
    closed: true
  });
  const contours = [box(0.2, 0.3), box(0.1, 0.4), box(0.6, 0.7), box(0, 0.5)];
  plane.update({ ...slice, cut: true, parts: [{ ...slice.parts[0], contours }] });
  const { index, attributes, drawRange } = cap.geometry;
  const vertex = (i: number) => new T.Vector3().fromBufferAttribute(attributes.position, index!.getX(i));
  let area = 0;
  for (let i = 0; i < drawRange.count; i += 3) {
    area += new T.Triangle(vertex(i), vertex(i + 1), vertex(i + 2)).getArea();
  }
  expect(area).toBeCloseTo(0.25 - 0.09 + 0.01 + 0.01, 6);
  plane.dispose();
});
