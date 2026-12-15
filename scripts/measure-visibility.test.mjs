// @vitest-environment node
import { expect, it } from "vitest";
import { OrthographicCamera, Vector3 } from "three";
import { measure, project, rasterize } from "./measure-visibility.mjs";

it("interpolates depth across opposing windings and clips triangles to the image", () => {
  const xyz = [-1, -1, 3, -1, 7, 3, 7, -1, 3, 0, 0, 0, 4, 0, 8, 0, 4, 0];
  for (const order of [
    [0, 1, 2, 3, 4, 5],
    [3, 4, 5, 0, 1, 2]
  ]) {
    const { ids, depth } = rasterize(5, xyz, order, [2, 2, 2, 500, 500, 500]);
    expect(ids[6]).toBe(2);
    expect(depth[6]).toBe(3);
    expect(ids[7]).toBe(500);
    expect(depth[7]).toBe(4);
    expect(ids[24]).toBe(0);
    expect(depth[24]).toBe(-Infinity);
  }
});

it("counts named landmarks separately, excluding off-sphere bones and occluded samples", () => {
  const bones = { width: 3, ids: [1, 1, 1, 2, 2, 1, 1, 1, 3], depth: [1, 0, 0, 1, 1, 0, 0, 0, 0] };
  const soft = { ids: new Uint16Array(9).fill(4), depth: [0, 1, 1, 0, 2, -1, -1, -1, -1] };
  // Pixel zero is inside the square crop, outside the 3D joint sphere.
  const mask = Buffer.alloc(3 * bones.ids.length);
  expect(measure(bones, soft, [1, 2], mask)).toEqual([
    { exposed: 3, projected: 5 },
    { exposed: 1, projected: 2 }
  ]);
  // Other bone, foreground muscle, comparison landmark and target bone.
  expect([0, 1, 3, 5].map((i) => mask.readUIntBE(i * 3, 3))).toEqual([
    0x8a909a, 0x34517d, 0xf6bb49, 0xff4294
  ]);
});

it.each([-45, -90, -135])("matches Three.js projection in a 4K centre crop at %i°", (deg) => {
  const yaw = (deg * Math.PI) / 180;
  const centre = new Vector3(-0.2, 1.37, 0.2);
  const camera = new OrthographicCamera(-0.64, 0.64, 0.36, -0.36, 0.1, 10);
  camera.position.set(Math.sin(yaw), 0, Math.cos(yaw)).add(centre);
  camera.lookAt(centre);
  camera.updateMatrixWorld();
  const point = centre.clone().add(new Vector3(-0.06, 0.03, 0.04));
  const ndc = point.clone().project(camera);
  const x = Math.floor((1 + ndc.x) * 1920) - 1560;
  const y = Math.floor((1 - ndc.y) * 1080) - 720;
  // Put a 2 mm patch facing the camera over the projected sample.
  const world = [
    [-1, -1],
    [1, -1],
    [0, 1.5]
  ].flatMap(([u, v]) =>
    new Vector3(u / 1000, v / 1000, 0).applyQuaternion(camera.quaternion).add(point).toArray()
  );
  const frame = project({ world, triangles: [0, 1, 2], parts: [421, 421, 421] }, centre, yaw);
  expect(frame.ids[y * frame.width + x]).toBe(421);
  expect(frame.depth[y * frame.width + x] / 3000).toBeCloseTo(
    point.clone().sub(centre).dot(camera.position.clone().sub(centre)),
    8
  );
});
