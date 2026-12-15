/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { SkinnedMesh } from "three";
import { expect, it } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { decodeMotion, motionView } from "../motionLod";
import { movementRig } from "../movementRig";
import { lessons } from "../movements";
import { dissectionAt, specimenKey, specimens, specimenYaw } from "../studyFocus";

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
  expect(Object.keys(specimens)).toHaveLength(12);
  for (const specimen of [...phases, ...Object.values(specimens)]) {
    pose();
    body.select(null, specimen);
    const visible = new Set<number>();
    for (const name of specimen.visible) {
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
