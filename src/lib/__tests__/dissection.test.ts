/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { Raycaster, SkinnedMesh, Vector3 } from "three";
import { expect, it } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { cruciateParts, isCruciate } from "../kneeLigaments";
import { decodeMotion, motionView } from "../motionLod";
import { jointSample, movementRig } from "../movementRig";
import { lessons } from "../movements";
import { dissectionAt, jointStudies, specimenKey, specimens, specimenYaw } from "../studyFocus";

async function unpack(path: string) {
  return Uint8Array.from(gunzipSync(await readFile(new URL(path, import.meta.url)))).buffer;
}
const atlas = decodeAtlas(await unpack("../../assets/atlas.bin"));
const body = createAtlas(atlas, false);
const muscles = atlas.surfaces.find((s) => s.kind === "muscles")!;
const surface = body.group.children.find(
  (node) => node instanceof SkinnedMesh && node.geometry === muscles.geometry
) as SkinnedMesh;
const squat = lessons[1];
function pose() {
  body.update(movementRig(atlas.bind, squat.id, 0.48), true, 0);
  body.group.updateMatrixWorld();
}

it("shows exactly the named muscle meshes with two anchored labels across all groups and phases", () => {
  const phases = lessons.flatMap((lesson) => lesson.frames.map((_, i) => dissectionAt(lesson, i, "phase")));
  expect(phases).toHaveLength(40);
  expect(Object.keys(specimens)).toHaveLength(21);
  for (const specimen of [...phases, ...Object.values(specimens)]) {
    pose();
    body.select(null, specimen);
    const visible = new Set<number>();
    for (const name of specimen.visible) {
      // The four ligament meshes sit outside the packed muscle/bone index.
      if (isCruciate(name)) {
        expect(atlas.supplemental).toContainEqual({ name, kind: "bones" });
        expect(atlas.names).not.toContain(name);
        continue;
      }
      const id = atlas.names.indexOf(name);
      expect(id, name).toBeGreaterThan(0);
      if (muscles.bounds.some((p) => p.id === id)) visible.add(id);
    }
    for (const { name } of specimen.structures)
      expect(body.landmark(name)?.toArray().every(Number.isFinite), name).toBe(true);
    expect(surface.visible).toBe(visible.size > 0);
    const { index, drawRange, attributes } = surface.geometry;
    const actual = new Set<number>();
    for (let i = 0; i < drawRange.count; i++) actual.add(attributes.structure.getX(index!.getX(i)));
    expect(actual).toEqual(visible);
    expect(drawRange.count).toBe(muscles.bounds.reduce((n, p) => n + (visible.has(p.id) ? p.count : 0), 0));
  }
  pose();
  body.select(null);
  expect(surface.geometry).toBe(muscles.geometry);
  expect(surface.geometry.drawRange.count).toBe(Infinity);
});

it("keeps a filtered selection through asynchronous playback setup and restores all tissues afterwards", async () => {
  pose();
  body.select(null, specimens.quads);
  const filtered = surface.geometry;
  expect(filtered.index!.count).toBeLessThan(muscles.geometry.index!.count / 4);
  const indices = decodeMotion(atlas, await unpack("../../assets/motion.bin"));
  const playback = motionView(atlas, indices, [body.group]);
  playback.draw(() => expect(surface.geometry).toBe(filtered), 0, true);
  expect(body.landmark("Infraspinatus muscle · Right")).toBeUndefined();
  body.select(null);
  playback.draw(() => expect(surface.geometry).not.toBe(filtered), 0);
  expect(surface.geometry).toBe(muscles.geometry);
  const name = "Infraspinatus muscle · Right";
  const rest = body.landmark(name)!;
  body.separate(0.9);
  expect(body.landmark(name)!.distanceTo(rest)).toBeGreaterThan(0.01);
  body.separate(0);
  expect(body.landmark(name)!.distanceTo(rest)).toBeLessThan(1e-6);
  playback.dispose();
});

it("isolates either cuff muscle, with optional bony context, and follows a moving landmark", () => {
  const part = { kind: "muscles" as const, isolated: true, name: "Infraspinatus muscle · Right" };
  pose();
  body.select(part);
  const initial = body.anchor()!;
  expect(body.landmark("Scapula · Right")).toBeDefined();
  body.update(movementRig(atlas.bind, "press", 0.51), true, 0);
  body.select({ ...part, hideBones: true });
  expect(body.landmark("Scapula · Right")).toBeUndefined();
  expect(body.anchor()!.distanceTo(initial)).toBeGreaterThan(0.05);
  expect(surface.geometry.drawRange.count).toBe(
    muscles.bounds.find((p) => atlas.names[p.id] === part.name)?.count
  );
  expect(body.zoomFor("Patella · Left")).toBeGreaterThan(body.zoomFor("Femur · Left"));
  expect(specimenYaw(part.name)).toBeLessThan(-Math.PI / 2);
  expect(specimenYaw("Subscapularis muscle · Left")).toBeLessThan(Math.PI / 2);
  expect(specimenYaw("Infraspinatus muscle · Left")).toBe(-specimenYaw(part.name));
  expect(specimenKey("constructor")).toBe("phase");
  expect(specimenKey("cuff")).toBe("cuff");
});

it("isolates muscle, bone and mixed pairs without losing the moving midpoint or the full mesh", () => {
  const bones = atlas.surfaces.find((s) => s.kind === "bones")!;
  const skeleton = body.group.children.find(
    (node) => node instanceof SkinnedMesh && node.geometry === bones.geometry
  ) as SkinnedMesh;
  for (const pair of [
    specimens.rotators,
    dissectionAt(squat, 2, "phase"),
    dissectionAt(lessons[0], 2, "phase")
  ]) {
    const focus = { ...pair, pairOnly: true };
    const names = pair.structures.map((s) => s.name);
    for (const time of [0, 0.48, 0.94]) {
      body.update(movementRig(atlas.bind, "squat", time), true, 0);
      body.select(null, focus);
      const anchor = body.anchor()!;
      const midpoint = body.landmark(names[0])!.lerp(body.landmark(names[1])!, 0.5);
      expect(anchor.distanceTo(midpoint)).toBeLessThan(1e-8);
      expect(body.landmark("Scapula · Left")).toBeUndefined();
      expect(skeleton.geometry.index!.count).toBeLessThan(bones.geometry.index!.count / 4);
      const ids = new Set<string>();
      for (const { geometry, visible } of [skeleton, surface]) {
        if (!visible) continue;
        const { index, drawRange, attributes } = geometry;
        expect(drawRange.count).toBeLessThanOrEqual(index!.count);
        for (let i = 0; i < drawRange.count; i += 3)
          ids.add(atlas.names[attributes.structure.getX(index!.getX(i))]);
      }
      expect(ids).toEqual(new Set(names));
    }
    pose();
    body.select(null, pair);
    expect(body.landmark("Scapula · Left")).toBeDefined();
    expect(skeleton.geometry).toBe(bones.geometry);
  }
  body.clear();
  expect(surface.geometry).toBe(muscles.geometry);
});

it("tracks the selected joint on either side without drawing the opposite limb", () => {
  for (const key of Object.keys(jointStudies) as (keyof typeof jointStudies)[]) {
    for (const side of ["Left", "Right"] as const) {
      const study = dissectionAt(squat, 1, key, side, true);
      expect(study.visible.every((name) => name.endsWith(" · " + side))).toBe(true);
      for (const t of [0, 0.48, 0.79]) {
        const rig = movementRig(atlas.bind, "squat", t);
        body.update(rig, true, 0);
        body.select(null, study);
        const suffix = side === "Left" ? "L" : "R";
        const region = study.joint!.region;
        const center = rig[`${region}${suffix}`].position.clone();
        if (region === "hip") center.lerp(rig[`knee${suffix}`].position, 0.25);
        if (region === "shoulder") center.lerp(rig[`elbow${suffix}`].position, 0.17);
        // The rigid shank glides up to 3.64 mm about the planted ankle.
        // The camera follows that surface, not just the primary pose line.
        const bound = region === "knee" ? 0.004 : region === "hip" ? 0.001 : 1e-6;
        expect(body.anchor()!.distanceTo(center), key).toBeLessThan(bound);
        for (const part of study.structures) {
          expect(body.landmark(part.name), part.name).toBeDefined();
          const other = part.name.replace(side, side === "Left" ? "Right" : "Left");
          expect(body.landmark(other)).toBeUndefined();
        }
      }
    }
  }
  body.clear();
});

it.each(["Left", "Right"] as const)("can pick both %s ligaments through the default study view", (side) => {
  const study = dissectionAt(squat, 1, "cruciate", side, true);
  const { pitch, yaw } = study.joint!.view;
  const eye = new Vector3().setFromSphericalCoords(1, Math.PI / 2 - pitch, side === "Left" ? -yaw : yaw);
  const right = new Vector3(0, 1, 0).cross(eye).normalize();
  const up = eye.clone().cross(right);
  const ray = new Raycaster();
  ray.ray.direction.copy(eye).negate();
  for (const time of [0, squat.cover]) {
    body.update(movementRig(atlas.bind, squat.id, time), true, 0);
    body.select(null, study);
    const center = body.anchor()!;
    const unseen = new Set(study.structures.map((part) => part.name));
    // Cast through the middle 30 mm of the orthographic view. Each
    // ligament must be reachable without picking through the menisci.
    for (let x = -3; x <= 3 && unseen.size; x++) {
      for (let y = -3; y <= 3 && unseen.size; y++) {
        ray.ray.origin
          .copy(center)
          .addScaledVector(eye, 5)
          .addScaledVector(right, x * 0.005)
          .addScaledVector(up, y * 0.005);
        unseen.delete(body.identify(ray));
      }
    }
    expect([...unseen], "squat at " + time).toEqual([]);
  }
  body.clear();
});

it("keeps searched ligaments on the selected knee with or without surrounding tissue", () => {
  const rig = movementRig(atlas.bind, "squat", 0.48);
  for (const part of cruciateParts) {
    const left = part.name.endsWith(" · Left");
    const side = left ? "Left" : "Right";
    const center = rig[left ? "kneeL" : "kneeR"].position;
    for (const isolated of [false, true]) {
      body.update(rig, true, 0);
      body.select({ ...part, isolated });
      expect(body.anchor()!.distanceTo(center), part.name).toBeLessThan(0.035);
      expect(body.landmark(part.name)!.distanceTo(center), part.name).toBeLessThan(0.035);
      expect(body.landmark("Femur · " + side)).toBeUndefined();
      expect(!!body.landmark("Tibia · " + side)).toBe(!isolated);
      expect(body.landmark(left ? "Tibia · Right" : "Tibia · Left")).toBeUndefined();
      for (const { name } of cruciateParts) {
        const visible = name === part.name || (!isolated && name.endsWith(side));
        expect(!!body.landmark(name), name).toBe(visible);
      }
    }
  }
  body.clear();
  for (const { name } of cruciateParts) expect(body.landmark(name)).toBeUndefined();
});

it("measures the selected side throughout a march and the upper arm relative to the torso", () => {
  const march = lessons.find((lesson) => lesson.id === "march")!;
  const left = dissectionAt(march, 1, "inner", "Left", true).joint!;
  const right = dissectionAt(march, 1, "inner", "Right", true).joint!;
  const raisingLeft = movementRig(atlas.bind, "march", 0.25);
  const raisingRight = movementRig(atlas.bind, "march", 0.75);
  const lift = jointSample(march, raisingLeft, 0.25, left);
  expect(lift.points[1]).toBe(raisingLeft.hipL.position);
  expect(lift.angle).toBeGreaterThan(jointSample(march, raisingLeft, 0.25, right).angle + 30);
  expect(jointSample(march, raisingRight, 0.75, right).angle).toBeCloseTo(lift.angle, 0);
  expect(jointSample(march, raisingRight, 0.75, left).angle).toBeLessThan(20);

  const press = lessons.find((lesson) => lesson.id === "press")!;
  const raised = movementRig(atlas.bind, "press", 0.51);
  const shoulder = dissectionAt(press, 2, "cap", "Right", true).joint!;
  const arm = jointSample(press, raised, 0.51, shoulder);
  expect(arm.joint).toBe("Arm");
  expect(arm.angle).toBeGreaterThan(150);
  expect(jointSample(press, raised, 0.51).joint).toBe("Elbow");
  const hinge = movementRig(atlas.bind, "rdl", 0.48);
  const point = hinge.shoulderR.position.clone();
  // A hanging upper arm parallel to a tilted trunk gives zero elevation.
  const down = point.clone().set(0, -0.3, 0).applyQuaternion(hinge.torso.rotation);
  hinge.elbowR.position.copy(point).add(down);
  expect(jointSample(lessons[6], hinge, 0.48, shoulder).angle).toBe(0);
  expect(hinge.shoulderR.position).toEqual(point);
});
