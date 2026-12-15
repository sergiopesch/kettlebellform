/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { Plane, SkinnedMesh } from "three";
import { it, expect } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { decodeMotion, motionView } from "../motionLod";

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
  const models = groups.map(
    (group) =>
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
  expect(ghostPosition).not.toBe(original);
  expect(() =>
    motion.draw(() => {
      expect(main.geometry).not.toBe(saved[0].geometry);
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
