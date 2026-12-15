/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { Mesh, Scene, SkinnedMesh, Vector3, type Plane } from "three";
import { expect, it } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { movementRig } from "../movementRig";
import { createSectionScene } from "../sectionScene";
import { initialSection, origin } from "../sectionStudy";

const file = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const atlas = decodeAtlas(Uint8Array.from(gunzipSync(file)).buffer);

function setup() {
  const body = createAtlas(atlas, false);
  const scene = new Scene();
  scene.add(body.group);
  const section = createSectionScene(scene, atlas, body);
  function pose(at: number) {
    const rig = movementRig(atlas.bind, "squat", at);
    body.update(rig, true, 0);
    body.select(null, undefined, "L");
    body.group.updateMatrixWorld(true);
    return rig;
  }
  return { body, section, pose, scene };
}

it("clips skeleton, muscle and ligaments on the labelled side of the same posed plane", () => {
  const { body, section, pose, scene } = setup();
  const rig = pose(0.48);
  const targets = body.group.children.filter(
    (m): m is Mesh => m instanceof Mesh && (m instanceof SkinnedMesh || m.name.endsWith("ligament · Left"))
  );
  expect(targets).toHaveLength(atlas.surfaces.length + 2);
  for (const axis of ["y", "x", "z"] as const) {
    for (const cut of ["near", "far", "none"] as const) {
      section.update(rig, { ...initialSection("squat"), site: "knee", side: "L", axis, cut });
      const { cursor, parts } = section.get()!;
      expect(parts.length).toBeGreaterThan(0);
      for (const m of targets) {
        if (Array.isArray(m.material)) throw new Error("Expected one material per tissue");
        const plane: Plane | undefined = m.material.clippingPlanes?.[0];
        if (cut === "none") {
          expect(plane).toBeUndefined();
        } else {
          const point = new Vector3().copy(cursor);
          expect(plane!.distanceToPoint(point)).toBeCloseTo(0);
          point[axis] += 0.01;
          expect(plane!.distanceToPoint(point)).toBeCloseTo(cut === "near" ? 0.01 : -0.01);
        }
      }
    }
  }
  section.hide();
  expect(section.get()).toBeUndefined();
  expect(scene.getObjectByName("Section plane")!.visible).toBe(false);
  section.dispose();
  expect(scene.getObjectByName("Section plane")).toBeUndefined();
  body.dispose();
});

it("follows a material point while the map filters tissues and the plane moves", () => {
  const { body, section, pose } = setup();
  const track = "Vastus lateralis muscle · Left";
  let start;
  for (const at of [0, 0.48]) {
    const rig = pose(at);
    section.update(rig, {
      ...initialSection("squat"),
      track,
      offset: { ...origin, y: 12 },
      tissue: "muscles"
    });
    const { parts, anchor, cursor } = section.get()!;
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.every((part) => part.kind === "muscles")).toBe(true);
    expect(anchor).toEqual(body.landmark(track));
    expect(cursor.y - anchor.y).toBeCloseTo(0.012);
    if (start) expect(start.distanceTo(anchor)).toBeGreaterThan(0.05);
    start = new Vector3().copy(anchor);
  }
  section.dispose();
  body.dispose();
});
