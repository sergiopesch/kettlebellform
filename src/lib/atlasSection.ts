import { Matrix3, Matrix4, Mesh, SkinnedMesh, Vector3, type BufferAttribute, type Group } from "three";
import type { AtlasPart, decodeAtlas } from "./atlas";
import { MuscleMesh } from "./explode";

export type SectionAxis = "x" | "y" | "z";
export type SectionContour = { points: Float32Array; closed: boolean };
export type SectionPart = AtlasPart & { id: number; contours: SectionContour[] };
type Atlas = ReturnType<typeof decodeAtlas>;
type Part = Atlas["surfaces"][number]["bounds"][number];
type Point = {
  u: number;
  v: number;
  links: Point[];
  ix: number;
  iy: number;
  bucket: number;
  next?: Point;
};

// Trace maximal chains from boundary and branch nodes before walking the
// remaining rings. Never invent a closing edge on an incomplete surface.
function trace(nodes: Point[], count: number, path: number[]) {
  const contours: SectionContour[] = [];
  function walk(start: Point) {
    while (start.links.length) {
      path.length = 0;
      let point = start;
      do {
        path.push(point.u, point.v);
        const next = point.links.pop()!;
        // Remove the reciprocal edge without allocating a splice result.
        const last = next.links.pop()!;
        if (last !== point) next.links[next.links.indexOf(point)] = last;
        point = next;
      } while (point !== start && point.links.length === 1);
      if (point !== start) path.push(point.u, point.v);
      contours.push({ points: new Float32Array(path), closed: point === start });
    }
  }
  for (let i = 0; i < count; i++) if (nodes[i].links.length !== 2) walk(nodes[i]);
  for (let i = 0; i < count; i++) walk(nodes[i]);
  return contours;
}

// Each crossing triangle contributes a segment. Snap only the *keys* to
// 1 µm to stitch duplicate seams far below the atlas' 62.5 µm resolution.
// Keep the interpolated positions and never join two named structures.
function createCutter() {
  // Reuse a small spatial hash and graph between structures. Collisions
  // share a bucket only, and still require an exact match on both keys.
  const bucketBits = 11;
  const buckets: (Point | undefined)[] = new Array(1 << bucketBits);
  const pool: Point[] = [];
  const path: number[] = [];
  return (
    part: Pick<Part, "start" | "count">,
    indices: Uint32Array | Uint16Array,
    normal: Float64Array,
    plane: number,
    u: Float64Array,
    v: Float64Array,
    du: number,
    dv: number
  ) => {
    let count = 0;
    function intersection(i: number, j: number) {
      const t = (plane - normal[i]) / (normal[j] - normal[i]);
      const x = u[i] + t * (u[j] - u[i]);
      const y = v[i] + t * (v[j] - v[i]);
      const ix = Math.round(x * 1e6),
        iy = Math.round(y * 1e6);
      const bucket = (Math.imul(ix, 0x9e3779b1) ^ Math.imul(iy, 0x85ebca6b)) >>> (32 - bucketBits);
      const first = buckets[bucket];
      for (let p = first; p; p = p.next) if (p.ix === ix && p.iy === iy) return p;
      const point = (pool[count++] ??= { u: 0, v: 0, links: [], ix: 0, iy: 0, bucket: 0, next: undefined });
      point.ix = ix;
      point.iy = iy;
      point.u = x + du;
      point.v = y + dv;
      point.bucket = bucket;
      point.next = first;
      buckets[bucket] = point;
      return point;
    }
    const end = part.start + part.count;
    for (let i = part.start; i < end; i += 3) {
      const a = indices[i],
        b = indices[i + 1],
        c = indices[i + 2];
      // Treat equality as one side consistently, including at vertices and
      // along shared edges. Fully coplanar triangles contribute no segments.
      const lowA = normal[a] < plane,
        lowB = normal[b] < plane,
        lowC = normal[c] < plane;
      if (lowA === lowB && lowB === lowC) continue;
      const p = lowA === lowB ? intersection(c, a) : intersection(a, b);
      const q = lowB === lowC ? intersection(c, a) : intersection(b, c);
      if (p === q || p.links.includes(q)) continue;
      p.links.push(q);
      q.links.push(p);
    }
    for (let i = 0; i < count; i++) buckets[pool[i].bucket] = undefined;
    return count ? trace(pool, count, path) : [];
  };
}

// Test one row of each bone transform against the rest bounds. A blended
// vertex is inside the union's enclosing interval, including the 50 mm
// allowance for bounded pose correctives. The spread translation is
// already subtracted from plane.
function intersects(part: Part, matrices: Matrix4[], axis: number, plane: number, allowance: number) {
  let above = false,
    below = false;
  const { min, max } = part.box;
  for (const joint of part.joints) {
    const m = matrices[joint].elements;
    const x = m[axis],
      y = m[axis + 4],
      z = m[axis + 8];
    const d = plane - m[axis + 12];
    const pad = allowance && allowance * Math.hypot(x, y, z);
    const lo = x * (x > 0 ? min.x : max.x) + y * (y > 0 ? min.y : max.y) + z * (z > 0 ? min.z : max.z);
    const hi = x * (x > 0 ? max.x : min.x) + y * (y > 0 ? max.y : min.y) + z * (z > 0 ? max.z : min.z);
    if (lo <= d + pad) below = true;
    if (hi >= d - pad) above = true;
    if (above && below) return true;
  }
  return false;
}

function surfaceSampler(
  atlas: Atlas,
  source: Atlas["surfaces"][number],
  group: Group,
  cut: ReturnType<typeof createCutter>
) {
  const { geometry, kind, bounds } = source;
  const mesh = group.children.find(
    (node): node is SkinnedMesh =>
      node instanceof SkinnedMesh && node.geometry.attributes.structure === geometry.attributes.structure
  )!;
  const { bones, boneInverses } = mesh.skeleton;
  const matrices = bones.map(() => new Matrix4());
  const transform = new Matrix4();
  const linear = new Matrix3();
  const shift = new Vector3();
  const { skinIndex, skinWeight, structure } = geometry.attributes;
  const position = mesh.geometry.attributes.position as BufferAttribute;
  const coords = Array.from({ length: 3 }, () => new Float64Array(position.count));
  const indices = geometry.index!.array as Uint32Array;
  const ready = new Uint8Array(atlas.names.length);
  let version = -1;

  // Identity bind and the same two normalized byte influences as the
  // atlas shader. Snapshot only candidate parts. Reuse all three axes for
  // subsequent cuts while panning or switching planes in a frozen pose.
  function skin({ firstVertex, vertices, id }: Part) {
    const p = position.array,
      joints = skinIndex.array,
      weights = skinWeight.array;
    const [xs, ys, zs] = coords;
    const end = firstVertex + vertices;
    for (let i = firstVertex; i < end; i++) {
      const x = p[3 * i],
        y = p[3 * i + 1],
        z = p[3 * i + 2];
      const a = matrices[joints[4 * i]].elements;
      let u = a[0] * x + a[4] * y + a[8] * z + a[12];
      let v = a[1] * x + a[5] * y + a[9] * z + a[13];
      let w = a[2] * x + a[6] * y + a[10] * z + a[14];
      const t = weights[4 * i + 1] / 255;
      if (t) {
        const b = matrices[joints[4 * i + 1]].elements;
        u += t * (b[0] * x + b[4] * y + b[8] * z + b[12] - u);
        v += t * (b[1] * x + b[5] * y + b[9] * z + b[13] - v);
        w += t * (b[2] * x + b[6] * y + b[10] * z + b[14] - w);
      }
      xs[i] = u;
      ys[i] = v;
      zs[i] = w;
    }
    ready[id] = 1;
  }

  return (axis: number, u: number, v: number, distance: number, output: SectionPart[]) => {
    if (!mesh.visible) return;
    let changed = version !== position.version;
    for (let i = 0; i < bones.length; i++) {
      transform.multiplyMatrices(bones[i].matrixWorld, boneInverses[i]);
      if (!matrices[i].equals(transform)) {
        matrices[i].copy(transform);
        changed = true;
      }
    }
    if (changed) {
      version = position.version;
      ready.fill(0);
    }
    // The dissection window remaps index ranges. Respect its visible IDs
    // and isolated selections, but always slice the full-resolution mesh.
    const { drawRange, index } = mesh.geometry;
    const visible = Number.isFinite(drawRange.count) ? new Set<number>() : null;
    if (visible)
      for (let i = drawRange.start; i < drawRange.start + drawRange.count; i += 3)
        visible.add(structure.getX(index!.getX(i)));

    linear.setFromMatrix4(mesh.matrixWorld);
    for (const part of bounds) {
      const { id } = part;
      if (visible && !visible.has(id)) continue;
      if (mesh instanceof MuscleMesh) mesh.offset(id, shift).applyMatrix3(linear);
      const plane = distance - shift.getComponent(axis);
      if (!intersects(part, matrices, axis, plane, atlas.affected.has(id) ? 0.05 : 0)) continue;
      if (!ready[id]) skin(part);
      const contours = cut(
        part,
        indices,
        coords[axis],
        plane,
        coords[u],
        coords[v],
        shift.getComponent(u),
        shift.getComponent(v)
      );
      if (contours.length) output.push({ id, name: atlas.names[id], kind, contours });
    }
  };
}

// Call after updating world matrices. Plane offsets and flat [u,v,...]
// coordinates are in scene metres: x→zy, y→xz, z→xy. Closed paths omit
// the repeated start point. Fill rings within each part using even-odd.
export function createSectionSampler(atlas: Atlas, group: Group) {
  const cut = createCutter();
  const surfaces = atlas.surfaces.map((surface) => surfaceSampler(atlas, surface, group, cut));
  const point = new Vector3();
  let extra: Float64Array[] = [];
  return (axis: SectionAxis, position: number): SectionPart[] => {
    const output: SectionPart[] = [];
    if (!group.visible || !Number.isFinite(position)) return output;
    const n = "xyz".indexOf(axis);
    if (n < 0) return output;
    const u = n === 0 ? 2 : 0,
      v = n === 1 ? 2 : 1;
    for (const sample of surfaces) sample(n, u, v, position, output);

    // The knee ligaments are added on demand, with coordinates already
    // deformed by their attachment rings. They share no packed indices.
    for (const mesh of group.children) {
      if (!mesh.visible || !(mesh instanceof Mesh) || mesh instanceof SkinnedMesh) continue;
      const i = atlas.supplemental.findIndex((part) => part.name === mesh.name);
      if (i === -1) continue;
      const { attributes, index } = mesh.geometry;
      const vertices = attributes.position;
      if (!extra.length || extra[0].length < vertices.count)
        extra = Array.from({ length: 3 }, () => new Float64Array(vertices.count));
      for (let j = 0; j < vertices.count; j++) {
        point.fromBufferAttribute(vertices, j).applyMatrix4(mesh.matrixWorld);
        extra[0][j] = point.x;
        extra[1][j] = point.y;
        extra[2][j] = point.z;
      }
      const contours = cut(
        { start: 0, count: index.count },
        index.array,
        extra[n],
        position,
        extra[u],
        extra[v],
        0,
        0
      );
      if (contours.length) output.push({ ...atlas.supplemental[i], id: atlas.names.length + i, contours });
    }
    return output;
  };
}
