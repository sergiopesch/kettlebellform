/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import {
  Box3,
  BufferGeometry,
  MeshStandardMaterial,
  Plane,
  Raycaster,
  SkinnedMesh,
  Triangle,
  Vector3
} from "three";
import { describe, expect, it } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { solveRig } from "../athleteRig";
import { examples } from "../swingExample";
import { checkRigMotion } from "./rigMotion";

const compressed = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const data = Uint8Array.from(gunzipSync(compressed));
const atlas = decodeAtlas(data.buffer);
const bones = atlas.surfaces.find((surface) => surface.kind === "bones")!.geometry;
const muscles = atlas.surfaces.find((surface) => surface.kind === "muscles")!.geometry;

describe("packed musculoskeletal atlas", () => {
  checkRigMotion(atlas.bind);

  it("retains both model credits and the share-alike license in the delivered data", () => {
    const length = new DataView(data.buffer).getUint32(0, true);
    const header = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + length)));
    expect(header.credits).toEqual(
      expect.arrayContaining([
        "BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan",
        "Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0"
      ])
    );
    expect(header.license).toBe("https://creativecommons.org/licenses/by-sa/4.0/");
  });

  it("rejects truncated and trailing geometry streams", () => {
    expect(() => decodeAtlas(data.buffer.slice(0, -1))).toThrow();
    const extra = new Uint8Array(data.byteLength + 1);
    extra.set(data);
    expect(() => decodeAtlas(extra.buffer)).toThrow(/unexpected atlas data/i);
  });

  it("decodes both word layouts to byte-identical surfaces and pose fields", () => {
    const end = 4 + new DataView(data.buffer).getUint32(0, true);
    const header = JSON.parse(new TextDecoder().decode(data.subarray(4, end)));
    const split = header.wordLayout === "split";
    const body = data.slice(end);
    let offset = 0;
    function transpose(count: number) {
      const stream = body.slice(offset, offset + count * 2);
      for (let i = 0; i < count; i++) {
        body[offset + (split ? 2 * i : i)] = stream[split ? i : 2 * i];
        body[offset + (split ? 2 * i + 1 : count + i)] = stream[split ? count + i : 2 * i + 1];
      }
      offset += count * 2;
    }
    for (const { vertices, triangles } of header.surfaces) {
      transpose(3 * vertices);
      transpose(2 * vertices);
      offset += 6 * vertices;
      transpose(3 * triangles);
    }
    header.wordLayout = split ? undefined : "split";
    const manifest = new TextEncoder().encode(JSON.stringify(header));
    const copy = new Uint8Array(4 + manifest.length + body.length);
    new DataView(copy.buffer).setUint32(0, manifest.length, true);
    copy.set(manifest, 4);
    copy.set(body, 4 + manifest.length);
    const other = decodeAtlas(copy.buffer);
    const bytes = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    function same(a: ArrayBufferView, b: ArrayBufferView) {
      expect(Buffer.compare(bytes(a), bytes(b))).toBe(0);
    }
    for (const [i, { geometry }] of atlas.surfaces.entries()) {
      const twin = other.surfaces[i].geometry;
      same(geometry.index!.array, twin.index!.array);
      for (const [name, attribute] of Object.entries(geometry.attributes))
        same(attribute.array, twin.getAttribute(name).array);
    }
    for (const [i, field] of atlas.fields.entries()) {
      same(field.indices, other.fields[i].indices);
      same(field.deltas, other.fields[i].deltas);
      if (field.scales) same(field.scales, other.fields[i].scales!);
    }
  });

  it("isolates only the selected structure, follows it during playback and preserves the other rep", () => {
    const primary = createAtlas(atlas, false);
    const ghost = createAtlas(atlas, true);
    const rig = solveRig(atlas.bind, examples[0].samples[20].pose);
    primary.update(rig, true, 0);
    ghost.update(rig, true, 0);
    const name = "Gluteus maximus muscle · Right";
    const part = atlas.catalog.find((item) => item.name === name)!;
    const range = atlas.surfaces
      .find((s) => s.kind === "muscles")!
      .bounds.find((item) => item.id === atlas.names.indexOf(name))!;
    const comparison = ghost.group.children.find(
      (mesh): mesh is SkinnedMesh =>
        mesh instanceof SkinnedMesh &&
        mesh.geometry.getAttribute("structure") === muscles.getAttribute("structure")
    )!;
    const selection = { ...part, isolated: true };
    try {
      primary.select(selection);
      expect(muscles.drawRange).toEqual({ start: range.start, count: range.count });
      expect(comparison.geometry.drawRange.count).toBe(Infinity);
      const hinge = primary.anchor()!;
      primary.update(solveRig(atlas.bind, examples[0].samples[56].pose), true, 0);
      primary.select(selection);
      expect(hinge.distanceTo(primary.anchor()!)).toBeGreaterThan(0.05);
      primary.select(null);
      expect(primary.anchor()).toBeUndefined();
      expect(muscles.drawRange).toEqual({ start: 0, count: Infinity });
    } finally {
      primary.clear();
    }
  });

  it("keeps triangles inside a single named structure on both surfaces", () => {
    const seen = new Set<number>();
    for (const { geometry, bounds } of atlas.surfaces) {
      const position = geometry.getAttribute("position");
      const ids = geometry.getAttribute("structure");
      const indices = geometry.index!.array;
      expect(indices.length % 3).toBe(0);
      expect(indices.every((v) => v < position.count)).toBe(true);
      expect(bounds.reduce((total, part) => total + part.count, 0)).toBe(indices.length);
      expect(bounds.every((part) => !part.box.isEmpty() && part.joints.length > 0)).toBe(true);
      for (let i = 0; i < indices.length; i += 3) {
        const id = ids.getX(indices[i]);
        if (!atlas.names[id] || id !== ids.getX(indices[i + 1]) || id !== ids.getX(indices[i + 2])) {
          throw new Error(`Invalid structure on triangle ${i / 3}`);
        }
        seen.add(id);
      }
    }
    expect(atlas.names[0]).toBe("");
    expect(seen.size).toBe(atlas.names.length - 1);
  });

  it.each(atlas.surfaces)(
    "decodes aligned, finite attributes and normalized weights for $kind",
    ({ geometry }) => {
      const count = geometry.getAttribute("position").count;
      for (const [name, size] of Object.entries({
        position: 3,
        normal: 3,
        uv: 2,
        structure: 1,
        tissue: 3,
        skinIndex: 4,
        skinWeight: 4
      })) {
        const attribute = geometry.getAttribute(name);
        expect(attribute.count).toBe(count);
        expect(attribute.itemSize).toBe(size);
        expect(attribute.array.every(Number.isFinite)).toBe(true);
      }
      expect(geometry.getAttribute("skinIndex").array.every((id) => id < atlas.joints.length)).toBe(true);
      const weights = geometry.getAttribute("skinWeight");
      for (let i = 0; i < count; i++) {
        const sum = weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i);
        if (Math.abs(sum - 1) > 1e-6) throw new Error(`Unnormalized skin weights at vertex ${i}`);
      }
      geometry.computeBoundingBox();
      const size = geometry.boundingBox!.getSize(new Vector3());
      expect(size.y).toBeGreaterThan(1.5);
      expect(size.y).toBeLessThan(2);
      expect(size.x).toBeGreaterThan(size.z);
    }
  );

  it.each(atlas.surfaces)("matches Three's area-weighted normals on $kind", ({ geometry }) => {
    const reference = new BufferGeometry();
    reference.setAttribute("position", geometry.getAttribute("position"));
    reference.setIndex(geometry.index);
    reference.computeVertexNormals();
    const expected = reference.getAttribute("normal").array;
    const actual = geometry.getAttribute("normal").array;
    let max = 0;
    for (let i = 0; i < actual.length; i++) max = Math.max(max, Math.abs(actual[i] - expected[i]));
    expect(max).toBeLessThan(1e-6);
  });

  it("maps the hinge, core and shoulder guides to both sides of the correct muscles", () => {
    const structure = muscles.getAttribute("structure");
    const tissue = muscles.getAttribute("tissue");
    const regions = new Map<string, number>();
    for (let i = 0; i < structure.count; i++) {
      regions.set(atlas.names[structure.getX(i)], tissue.getY(i));
    }
    for (const side of ["Left", "Right"]) {
      expect(regions.get("Gluteus maximus muscle · " + side)).toBe(1);
      expect(regions.get("Rectus femoris muscle · " + side)).toBe(2);
      expect(regions.get("Rectus abdominis muscle · " + side)).toBe(3);
      expect(regions.get("Multifidus lumborum muscle · " + side)).toBe(4);
      expect(regions.get("Acromial part of deltoid muscle · " + side)).toBe(5);
      expect(regions.get("Latissimus dorsi muscle · " + side)).toBe(6);
    }
  });

  it("keeps the upper arm and thigh aligned to their joint centres after the grip adjustment", () => {
    const structure = bones.getAttribute("structure");
    const position = bones.getAttribute("position");
    for (const side of ["L", "R"] as const) {
      const label = side === "L" ? "Left" : "Right";
      for (const [name, start, end] of [
        ["Humerus", `shoulder${side}`, `elbow${side}`],
        ["Femur", `hip${side}`, `knee${side}`]
      ] as const) {
        const id = atlas.names.indexOf(name + " · " + label);
        const box = new Box3();
        const point = new Vector3();
        for (let i = 0; i < position.count; i++) {
          if (structure.getX(i) === id) box.expandByPoint(point.fromBufferAttribute(position, i));
        }
        expect(box.distanceToPoint(atlas.bind[start])).toBeLessThan(0.015);
        expect(box.distanceToPoint(atlas.bind[end])).toBeLessThan(0.015);
      }
    }
  });

  it("picks the posed left femur and follows its label through the swing", () => {
    const model = createAtlas(atlas, false);
    const meshes = model.group.children.filter((node): node is SkinnedMesh => node instanceof SkinnedMesh);
    const boneLayer = meshes.find((mesh) => mesh.geometry === bones)!;
    const muscleLayer = meshes.find((mesh) => mesh.geometry === muscles)!;
    expect(boneLayer.skeleton).toBe(muscleLayer.skeleton);
    expect(muscleLayer.material).toBeInstanceOf(MeshStandardMaterial);
    const bottom = examples[0].samples.reduce((a, b) => (a.hip > b.hip ? a : b));
    const rig = solveRig(atlas.bind, bottom.pose);
    model.update(rig, false, 0);
    model.group.updateMatrixWorld();
    expect(boneLayer.visible).toBe(true);
    expect(muscleLayer.visible).toBe(false);
    // Aim at a triangle on the deformed shaft. The hip-to-knee line can
    // miss the curved femur even when the underlying rig is correct.
    const index = bones.index!.array;
    const labels = bones.getAttribute("structure");
    const y = (atlas.bind.hipL.y + atlas.bind.kneeL.y) / 2;
    const start = index.findIndex(
      (v, i) =>
        i % 3 === 0 &&
        atlas.names[labels.getX(v)] === "Femur · Left" &&
        Math.abs(bones.getAttribute("position").getY(v) - y) < 0.03
    );
    expect(start).toBeGreaterThanOrEqual(0);
    const vertex = (i: number) => boneLayer.getVertexPosition(index[start + i], new Vector3());
    const triangle = new Triangle(vertex(0), vertex(1), vertex(2));
    const normal = triangle.getNormal(new Vector3());
    const origin = triangle.getMidpoint(new Vector3()).addScaledVector(normal, 0.01);
    const ray = new Raycaster(origin, normal.negate());
    ray.far = 0.001;
    expect(model.identify(ray)).toBe("");
    ray.far = Infinity;
    expect(model.identify(ray)).toBe("Femur · Left");
    expect(bones.drawRange).toEqual({ start: 0, count: Infinity });
    const anchor = model.anchor()!;
    const top = examples[0].samples.find((sample) => sample.phase === "Finish")!;
    model.update(solveRig(atlas.bind, top.pose), true, 1);
    expect(muscleLayer.visible).toBe(true);
    expect(model.anchor()!.distanceTo(anchor)).toBeGreaterThan(0.02);
    model.clear();
    expect(model.anchor()).toBeUndefined();

    // Move outside the thigh. Peeling back the overlying muscle should
    // change what this same ray selects and be completely reversible.
    model.update(rig, true, 0);
    ray.ray.origin.addScaledVector(ray.ray.direction, -0.16);
    const surface = model.identify(ray);
    expect(surface).toBeTruthy();
    expect(surface).not.toBe("Femur · Left");
    model.reveal(new Plane(new Vector3(1, 0, 0), -2));
    expect(model.identify(ray)).toBe("Femur · Left");
    model.reveal(null);
    expect(model.identify(ray)).toBe(surface);
  });
});
