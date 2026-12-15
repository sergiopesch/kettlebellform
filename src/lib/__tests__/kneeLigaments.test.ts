/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { Bone, Group, Mesh, Plane, Raycaster, Vector3 } from "three";
import { expect, it } from "vitest";
import data from "../../data/cruciates.json";
import { decodeAtlas } from "../atlas";
import { attachKneeLigaments, cruciateParts } from "../kneeLigaments";
import { movementRig } from "../movementRig";
import { lessons } from "../movements";

const archive = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const atlas = decodeAtlas(Uint8Array.from(gunzipSync(archive)).buffer);

function fixture() {
  const group = new Group();
  const bones = atlas.skinning.pivots.map((pivot) => {
    const bone = new Bone();
    bone.position.copy(pivot);
    return bone;
  });
  group.add(...bones);
  const view = attachKneeLigaments(atlas, group);
  return { view, group, bones };
}

it("places the anterior and posterior tibial footprints on opposite paths to the femoral condyles", () => {
  const { group, view } = fixture();
  for (const side of ["R", "L"] as const) {
    view.update(side);
    const pivot = atlas.bind[`knee${side}`];
    for (const prefix of ["Anterior", "Posterior"]) {
      const name = prefix + " cruciate ligament · " + (side === "L" ? "Left" : "Right");
      const mesh = group.getObjectByName(name) as Mesh;
      const position = mesh.geometry.attributes.position;
      function footprint(start: number) {
        const centre = new Vector3();
        for (let i = start; i < start + data.width; i++) {
          centre.add(new Vector3().fromBufferAttribute(position, i));
        }
        return centre.divideScalar(data.width).sub(pivot);
      }
      const tibia = footprint(0),
        femur = footprint(position.count - data.width);
      // +Z points forward, +X toward the subject's left. The ACL runs
      // forward on the tibia and attaches to the lateral femoral condyle.
      const sign = prefix === "Anterior" ? 1 : -1;
      expect(tibia.z * sign).toBeGreaterThan(0);
      expect(femur.x * sign * (side === "L" ? 1 : -1)).toBeGreaterThan(0);
      expect(femur.y).toBeGreaterThan(tibia.y);
    }
  }
  view.dispose();
});

it.each(["R", "L"] as const)(
  "keeps both %s attachments on the bones through all 40 teaching poses",
  (side) => {
    const { group, bones, view } = fixture();
    view.update(side);
    const meshes = group.children.filter((m): m is Mesh => m instanceof Mesh);
    expect(meshes).toHaveLength(2);
    const pairs = meshes.map(({ geometry }) => {
      expect(geometry.index!.count / 3).toBe(788);
      const position = geometry.attributes.position;
      expect(position.count).toBe(396);
      const rest = Array.from({ length: position.count }, (_, i) =>
        new Vector3().fromBufferAttribute(position, i)
      );
      return { position, rest };
    });

    const { width } = data;
    let footprintError = 0,
      shapeError = 0;
    const actual = new Vector3(),
      next = new Vector3();
    for (const { id, frames } of lessons) {
      for (const time of frames) {
        atlas.skinning.update(movementRig(atlas.bind, id, time), bones);
        view.update(side);
        for (const { rest, position } of pairs) {
          for (let i = 0; i < rest.length; i++) {
            actual.fromBufferAttribute(position, i);
            // The distance between two vertices of each transverse ring
            // must survive flexion, including mid-substance at the crossing.
            const j = (i + 1) % width === 0 ? i + 1 - width : i + 1;
            next.fromBufferAttribute(position, j);
            shapeError = Math.max(
              shapeError,
              Math.abs(actual.distanceTo(next) - rest[i].distanceTo(rest[j]))
            );
            if (i >= width && i < rest.length - width) continue;
            const joint = i < width ? (`knee${side}` as const) : (`hip${side}` as const);
            const bone = bones[atlas.joints.indexOf(joint)];
            const expected = rest[i]
              .clone()
              .sub(atlas.bind[joint])
              .applyQuaternion(bone.quaternion)
              .add(bone.position);
            footprintError = Math.max(footprintError, actual.distanceTo(expected));
          }
        }
      }
    }
    expect(footprintError).toBeLessThan(1e-6);
    expect(shapeError).toBeLessThan(1e-6);
    view.dispose();
  }
);

it("allocates only the requested side and picks only exposed, unclipped ligaments", () => {
  const { group, bones, view } = fixture();
  expect(group.children).toHaveLength(bones.length);
  for (const { name } of cruciateParts) {
    const side = name.endsWith("Left") ? "L" : "R";
    view.update(side, null, name);
    const anchor = view.landmark(name)!;
    const ray = new Raycaster(anchor.clone().add(new Vector3(0, 0, 0.1)), new Vector3(0, 0, -1));
    expect(view.identify(ray)).toBe(name);
    expect(view.identify(ray, 0.01)).toBe("");
    expect(group.children.filter((m) => m instanceof Mesh && m.visible).map((m) => m.name)).toEqual([name]);
    view.update(side, new Plane(new Vector3(0, 1, 0), -1));
    expect(view.identify(ray)).toBe("");
    view.update(undefined);
    expect(view.landmark(name)).toBeUndefined();
    expect(view.identify(ray)).toBe("");
  }
  view.dispose();
  expect(group.children).toHaveLength(bones.length);
});
