/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { Plane, ShaderMaterial, SkinnedMesh, type DataTexture } from "three";
import { it, expect } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { decodeMotion, motionView, slowPlayback } from "../motionLod";
import { movementRig } from "../movementRig";
import { lessons } from "../movements";
import { dissectionAt } from "../studyFocus";

async function unpack(name: string) {
  const compressed = await readFile(new URL("../../assets/" + name + ".bin", import.meta.url));
  return Uint8Array.from(gunzipSync(compressed)).buffer;
}
const [source, data] = await Promise.all([unpack("atlas"), unpack("motion")]);
const atlas = decodeAtlas(source);
const headerSize = new DataView(data).getUint32(0, true);
const indices = decodeMotion(atlas, data);

it("tracks the shipped atlas, its credits and every structure at reduced triangle count", () => {
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, headerSize)));
  const original = JSON.parse(
    new TextDecoder().decode(new Uint8Array(source, 4, new DataView(source).getUint32(0, true)))
  );
  expect(header.source).toBe(createHash("sha256").update(new Uint8Array(source)).digest("hex"));
  expect(header.license).toBe(original.license);
  expect(header.credits).toEqual(original.credits);
  for (const [i, { geometry, bounds }] of atlas.surfaces.entries()) {
    const triangles = indices[i];
    expect(triangles.length).toBeLessThan(geometry.index!.count / 5);
    const labels = geometry.getAttribute("structure");
    const parts = new Set<number>();
    for (let j = 0; j < triangles.length; j += 3) {
      const part = labels.getX(triangles[j]);
      if (part !== labels.getX(triangles[j + 1]) || part !== labels.getX(triangles[j + 2]))
        throw new Error("Topology crosses an anatomical structure");
      parts.add(part);
    }
    expect([...parts]).toEqual(bounds.map((p) => p.id));
  }
});

it("rejects truncated or out-of-part indices", () => {
  expect(() => decodeMotion(atlas, data.slice(0, -2))).toThrow(/invalid/i);
  const corrupt = data.slice(0);
  new DataView(corrupt).setUint16(4 + headerSize + (headerSize % 2) + 2, 65535, true);
  expect(() => decodeMotion(atlas, corrupt)).toThrow(/structure index/i);
});

it("keeps the posed atlas, cutaway and comparison aligned and restores full detail even after a render error", () => {
  const primary = createAtlas(atlas, false);
  const ghost = createAtlas(atlas, true);
  const plane = new Plane();
  primary.reveal(plane);
  const groups = [primary.group, ghost.group];
  const motion = motionView(atlas, indices, groups);
  const models = groups.map((group) =>
    group.children.find(
      (node): node is SkinnedMesh =>
        node instanceof SkinnedMesh &&
        node.geometry.getAttribute("structure") ===
          atlas.surfaces.find((s) => s.kind === "muscles")!.geometry.getAttribute("structure")
    )!
  );
  const [main, compare] = models;
  const saved = models.map((m) => ({ geometry: m.geometry, material: m.material }));
  const original = main.geometry.getAttribute("position");
  const ghostPosition = compare.geometry.getAttribute("position");
  // Compare references directly. A negated object matcher may deeply
  // diff two identical multi-megabyte position buffers for its hints.
  expect(ghostPosition === original, "comparison owns a separate position buffer").toBe(false);
  expect(() =>
    motion.draw(() => {
      expect(main.geometry === saved[0].geometry, "playback swaps the geometry").toBe(false);
      expect(main.geometry.getAttribute("position")).toBe(original);
      expect(main.geometry.index).toBe(compare.geometry.index);
      expect(compare.geometry.getAttribute("position")).toBe(ghostPosition);
      expect(compare.material).toBe(saved[1].material);
      expect(Array.isArray(main.material) || main.material.clippingPlanes).toEqual([plane]);
      throw new Error("interrupted paint");
    }, 0)
  ).toThrow("interrupted paint");
  for (const [i, m] of models.entries()) {
    expect(m.geometry).toBe(saved[i].geometry);
    expect(m.material).toBe(saved[i].material);
  }
  motion.dispose();
});

it("uses no more than the two normalized influences evaluated by the tissue shaders", () => {
  for (const { geometry } of atlas.surfaces) {
    const weights = geometry.getAttribute("skinWeight");
    expect(weights.normalized).toBe(true);
    for (let i = 0; i < weights.count; i++) {
      const sum = weights.getX(i) + weights.getY(i);
      if (Math.abs(sum - 1) > 1e-6 || weights.getZ(i) !== 0 || weights.getW(i) !== 0)
        throw new Error("Extra or missing influence at vertex " + i);
    }
  }
});

it("keeps hidden bones out of local dissection during playback and when returning to full detail", () => {
  const body = createAtlas(atlas, false);
  const squat = lessons.find(({ id }) => id === "squat")!;
  const meshes = body.group.children.filter((m): m is SkinnedMesh => m instanceof SkinnedMesh);
  body.update(movementRig(atlas.bind, squat.id, 0.48), true, 0);
  body.select(null, dissectionAt(squat, 2, "patella", "Left", true));
  const playback = motionView(atlas, indices, [body.group]);
  try {
    for (const key of ["patella", "menisci", "inner"] as const) {
      body.select(null, dissectionAt(squat, 2, key, "Left", true));
      const views = meshes.map(({ geometry }) => geometry);
      expect(views.every(({ drawRange }) => Number.isFinite(drawRange.count))).toBe(true);
      playback.draw(
        () => {
          for (const [i, m] of meshes.entries()) expect(m.geometry).toBe(views[i]);
        },
        0,
        true
      );
      for (const [i, m] of meshes.entries()) expect(m.geometry).toBe(views[i]);
    }
  } finally {
    body.clear();
    playback.dispose();
  }
});

it("follows the live muscle displacement texture through a rep and resets at zero spread", () => {
  const body = createAtlas(atlas, false);
  const surface = atlas.surfaces.find((s) => s.kind === "muscles")!;
  const muscle = body.group.children.find(
    (node): node is SkinnedMesh => node instanceof SkinnedMesh && node.geometry === surface.geometry
  )!;
  const playback = motionView(atlas, indices, [body.group]);
  const read = () => {
    let texture: DataTexture | undefined;
    playback.draw(() => {
      if (!(muscle.material instanceof ShaderMaterial)) throw new Error("Missing playback material");
      texture = muscle.material.uniforms.exploded.value;
    }, 0);
    if (!texture) throw new Error("Missing displacement texture");
    return texture;
  };
  try {
    body.separate(0.8);
    body.update(movementRig(atlas.bind, "squat", 0), true, 0);
    const texture = read();
    const offsets = texture.image.data;
    if (!offsets) throw new Error("Missing displacement data");
    const before = offsets.slice();
    expect(before.some((v) => v !== 0)).toBe(true);
    body.update(movementRig(atlas.bind, "squat", 0.48), true, 0);
    expect(read()).toBe(texture);
    expect(offsets.some((v, i) => before[i] !== v)).toBe(true);
    body.separate(0);
    expect(read()).toBe(texture);
    expect(offsets.every((v) => v === 0)).toBe(true);
  } finally {
    body.separate(0);
    playback.dispose();
  }
});

it("reserves automatic simplification for sustained slow playback", () => {
  const slow = slowPlayback();
  let now = 0;
  const frame = (ms: number) => slow((now += ms), true);
  expect(frame(16)).toBe(false);
  expect(frame(470)).toBe(false);
  for (let i = 0; i < 20; i++) expect(frame(34)).toBe(false);
  for (let i = 0; i < 5; i++) expect(frame(60)).toBe(false);
  expect(slow(now, false)).toBe(false);
  expect(frame(1500)).toBe(false);
  for (let i = 0; i < 5; i++) expect(frame(60)).toBe(false);
  expect(frame(60)).toBe(true);
});
