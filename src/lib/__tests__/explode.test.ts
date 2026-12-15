/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import {
  Raycaster,
  ShaderLib,
  Triangle,
  Vector3,
  type DataTexture,
  type Material,
  type WebGLRenderer
} from "three";
import { beforeEach, expect, it } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { MuscleMesh } from "../explode";
import { movementRig } from "../movementRig";
import { lessons } from "../movements";
import { specimens } from "../studyFocus";

const file = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const atlas = decodeAtlas(Uint8Array.from(gunzipSync(file)).buffer);
const body = createAtlas(atlas, false);
const mesh = body.group.children.find((node): node is MuscleMesh => node instanceof MuscleMesh)!;
const { bounds } = atlas.surfaces.find((s) => s.kind === "muscles")!;
const squat = movementRig(atlas.bind, "squat", 0.48);
const glute = "Gluteus maximus muscle · Right";

beforeEach(() => {
  body.clear();
  body.separate(0);
  body.group.rotation.set(0, 0, 0);
  body.update(squat, true, 0);
  body.group.updateMatrixWorld(true);
});

function displacement(name: string) {
  return body.landmark(name)!.sub(body.cameraLandmark(name)!);
}

it("translates each posed structure as a unit across all ten movements", () => {
  function span({ firstVertex, vertices }: (typeof bounds)[number]) {
    const first = mesh.getVertexPosition(firstVertex, new Vector3());
    const last = mesh.getVertexPosition(firstVertex + vertices - 1, new Vector3());
    return last.sub(first);
  }
  for (const lesson of lessons) {
    body.update(movementRig(atlas.bind, lesson.id, 0.48), true, 0);
    body.group.updateMatrixWorld(true);
    body.separate(0);
    const before = bounds.map(span);
    body.separate(1);
    const error = bounds.map((part, i) => before[i].distanceTo(span(part)));
    expect(Math.max(...error), lesson.id).toBeLessThan(1e-10);
  }
});

it("rotates separated tissue with its limb as the pose changes under a held slider", () => {
  body.separate(0.72, "legs");
  const thigh = "Rectus femoris muscle · Right";
  const local = displacement(thigh).applyQuaternion(squat.hipR.rotation.clone().invert());
  expect(local.length()).toBeGreaterThan(0.05);
  for (const time of [0, 0.24, 0.57, 0.82, 1]) {
    const rig = movementRig(atlas.bind, "squat", time);
    body.update(rig, true, 0);
    body.group.updateMatrixWorld(true);
    const expected = local.clone().applyQuaternion(rig.hipR.rotation);
    expect(displacement(thigh).distanceTo(expected)).toBeLessThan(1e-7);
  }
});

it("fans out superficial before deep groups and keeps the skeleton, face, grip and foot together", () => {
  const regions = [
    ["shoulders", "Acromial part of deltoid muscle", "Supraspinatus muscle"],
    ["arms", "Long head of biceps brachii", "Brachialis muscle"],
    ["torso", "External abdominal oblique muscle", "Transversus abdominis muscle"],
    ["hips", "Gluteus maximus muscle", "Gluteus minimus muscle"],
    ["legs", "Rectus femoris muscle", "Vastus intermedius muscle"]
  ] as const;
  for (const [area] of regions) {
    for (const step of [0.25, 0.65, 1]) {
      body.separate(step, area);
      for (const [region, outer, inner] of regions) {
        const superficial = displacement(outer + " · Right").length();
        const deep = displacement(inner + " · Right").length();
        if (area !== region) expect(superficial + deep).toBe(0);
        else {
          expect(deep).toBeGreaterThan(0);
          expect(superficial).toBeGreaterThan(deep);
          expect(displacement(outer + " · Left").length()).toBeCloseTo(superficial);
        }
      }
    }
  }
  body.separate(1);
  for (const name of ["Femur", "Temporalis muscle", "Lumbrical muscles of hand", "Plantar aponeurosis"])
    expect(displacement(name + " · Left").length()).toBe(0);
});

it("tracks the same native landmark through separation, dissection and hidden-layer motion", () => {
  const start = body.landmark(glute)!;
  body.separate(1, "hips");
  body.select(null, specimens.quads);
  expect(body.landmark(glute)).toBeUndefined();
  expect(body.cameraLandmark(glute)).toEqual(start);

  const standing = movementRig(atlas.bind, "squat", 0);
  body.clear();
  body.update(standing, false, 0, true);
  body.group.updateMatrixWorld(true);
  expect(body.landmark(glute)).toBeUndefined();
  const hidden = body.cameraLandmark(glute)!;
  expect(hidden.distanceTo(start)).toBeGreaterThan(0.1);
  body.separate(0);
  body.update(standing, true, 0);
  body.group.updateMatrixWorld(true);
  expect(body.landmark(glute)).toEqual(hidden);
});

it("keeps exploded labels and picks on the moving surface under parent transforms", () => {
  body.select({ kind: "muscles", isolated: true, hideBones: true, name: glute });
  body.group.rotation.y = 0.64;
  body.separate(1);
  body.group.updateMatrixWorld(true);
  expect(body.anchor()).toEqual(body.landmark(glute));
  const { start } = bounds.find((p) => atlas.names[p.id] === glute)!;
  const point = (i: number) =>
    mesh.getVertexPosition(mesh.geometry.index!.getX(i), new Vector3()).applyMatrix4(mesh.matrixWorld);
  const face = new Triangle(point(start), point(start + 1), point(start + 2));
  const normal = face.getNormal(new Vector3());
  const origin = face.getMidpoint(new Vector3()).addScaledVector(normal, 0.001);
  const ray = new Raycaster(origin, normal.negate(), 0, 0.002);
  expect(body.identify(ray)).toBe(glute);
  body.separate(0);
  expect(body.identify(ray)).toBe("");
});

it("shares post-skinning positions with shadows and keeps the comparison pose independent", () => {
  function texture(material: Material, template: "standard" | "depth" | "basic") {
    const shader = { ...ShaderLib[template], uniforms: {} } as Parameters<Material["onBeforeCompile"]>[0];
    material.onBeforeCompile(shader, {} as WebGLRenderer);
    expect(shader.vertexShader).toMatch(/#include <skinning_vertex>\s+transformed \+= explosionShift/);
    return shader.uniforms.exploded.value as DataTexture;
  }
  const primary = texture(mesh.material, "standard");
  expect(texture(mesh.customDepthMaterial!, "depth")).toBe(primary);
  const ghost = createAtlas(atlas, true);
  const mirror = ghost.group.children.find((node): node is MuscleMesh => node instanceof MuscleMesh)!;
  const other = texture(mirror.material, "basic");
  body.separate(1);
  const shift = new Vector3().fromArray(primary.image.data!, 4 * atlas.names.indexOf(glute));
  expect(shift.distanceTo(displacement(glute))).toBeLessThan(1e-9);
  expect(other.image.data!.every((v) => v === 0)).toBe(true);
});
