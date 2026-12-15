import { BufferAttribute, DynamicDrawUsage, Quaternion, type BufferGeometry } from "three";
import type { BindPose, Rig } from "./athleteRig";

export type PoseField = {
  parent: keyof BindPose;
  child: keyof BindPose;
  targets: [number, number, number, number][];
  width: number;
  onset?: number;
  adaptive?: boolean;
  relativeIndices?: boolean;
  inverse: number[][];
  step: number;
  count: number;
};

type Range = { firstVertex: number; vertices: number; start: number; count: number; id: number };
type Field = PoseField & { indices: Uint32Array; deltas: Int8Array; scales?: Uint8Array; parts: Range[] };

// Pose-dependent offsets are applied in bind space. Picking, dissection, the
// comparison ghost, playback and Blender export all see the same geometry.
export function decodeFields(
  fields: PoseField[],
  bytes: (size: number) => Uint8Array,
  bind: BindPose,
  geometry: BufferGeometry,
  parts: Range[]
): Field[] {
  const labels = geometry.getAttribute("structure");
  const taken = new Set<number>();
  return fields.map((field) => {
    const { parent, child, count, targets, width, inverse, step } = field;
    const n = targets.length;
    if (
      !Object.hasOwn(bind, parent) ||
      !Object.hasOwn(bind, child) ||
      !Number.isSafeInteger(count) ||
      count <= 0 ||
      count > labels.count ||
      !(width > 0 && step > 0 && step <= 0.001) ||
      (field.onset !== undefined && !(Number.isFinite(field.onset) && field.onset > 0)) ||
      n === 0 ||
      inverse.length !== n ||
      inverse.some((row) => row.length !== n || !row.every(Number.isFinite)) ||
      targets.some(
        (q) => q.length !== 4 || !q.every(Number.isFinite) || Math.abs(Math.hypot(...q) - 1) > 0.00001
      )
    )
      throw new Error("Invalid pose field");
    const raw = bytes(count * 4);
    const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const indices = new Uint32Array(count);
    const ids = new Set<number>();
    for (let i = 0; i < count; i++) {
      const v = view.getUint32(4 * i, true) + (i && field.relativeIndices ? indices[i - 1] : 0);
      if (v >= labels.count || taken.has(v)) throw new Error("Invalid pose vertex");
      indices[i] = v;
      taken.add(v);
      ids.add(labels.getX(v));
    }
    // One byte per vertex controls its range over every pose and axis.
    // Apply it once after blending, without expanding every pose to floats.
    const scales = field.adaptive ? bytes(count) : undefined;
    if (scales?.some((v) => v === 0 || v > 8)) throw new Error("Invalid pose scale");
    const data = bytes(n * count * 3);
    const deltas = new Int8Array(data.buffer, data.byteOffset, data.length);
    return { ...field, indices, deltas, scales, parts: parts.filter((p) => ids.has(p.id)) };
  });
}

// A Gaussian radial basis on relative orientation. Squaring the dot product
// makes q and -q identical. A narrow, smooth fade at zero separates the
// exact bind pose from broader interpolation between muscle shapes.
// Legacy fields instead subtract an identity kernel at the full width.
function evaluator(field: Field) {
  const { parent, child, targets, inverse, width, indices, deltas, count, step } = field;
  const rotations = targets.map((q) => new Quaternion(...q));
  const { onset } = field;
  const rest = rotations.map((q) =>
    onset ? -Math.expm1((q.w * q.w - 1) / onset) : Math.exp((q.w * q.w - 1) / width)
  );
  const kernel = new Float64Array(targets.length);
  const weights = new Float64Array(targets.length);
  const previous = new Quaternion(0, 0, 0, 0),
    relative = new Quaternion();
  const basis = new Float32Array(3 * count);
  function reset(position: Float32Array) {
    for (let i = 0; i < count; i++) {
      const v = indices[i] * 3;
      for (let axis = 0; axis < 3; axis++) basis[i * 3 + axis] = position[v + axis];
    }
  }
  function apply(position: Float32Array, rig?: Rig) {
    if (rig) {
      relative.copy(rig[parent].rotation).invert().multiply(rig[child].rotation).normalize();
      if (Math.abs(previous.dot(relative)) >= 1 - 1e-13) return false;
      previous.copy(relative);
      const d = Math.min(0, relative.w ** 2 - 1);
      const origin = onset ? -Math.expm1(d / onset) : Math.exp(d / width);
      for (let i = 0; i < kernel.length; i++) {
        const dot = relative.dot(rotations[i]);
        const basisValue = Math.exp((dot * dot - 1) / width);
        kernel[i] = onset ? basisValue * origin * rest[i] : basisValue - origin * rest[i];
      }
      for (let i = 0; i < weights.length; i++) {
        let total = 0;
        for (let k = 0; k < kernel.length; k++) total += inverse[i][k] * kernel[k];
        weights[i] = total * step;
      }
    }
    const stride = 3 * count;
    for (let i = 0; i < count; i++) {
      const v = 3 * indices[i],
        local = 3 * i;
      let x = 0,
        y = 0,
        z = 0;
      for (let j = 0, k = local; j < weights.length; j++, k += stride) {
        x += deltas[k] * weights[j];
        y += deltas[k + 1] * weights[j];
        z += deltas[k + 2] * weights[j];
      }
      // Bound extrapolation for poses outside the lesson library.
      const scale = Math.min(field.scales?.[i] ?? 1, 0.05 / Math.sqrt(x * x + y * y + z * z));
      position[v] = basis[local] + x * scale;
      position[v + 1] = basis[local + 1] + y * scale;
      position[v + 2] = basis[local + 2] + z * scale;
    }
    return true;
  }
  return { apply, reset, parts: field.parts };
}

export function poseCorrectives(
  geometry: BufferGeometry,
  fields: Field[],
  rest: Float32Array,
  refreshNormals?: (part: Range) => void
) {
  const position = geometry.getAttribute("position") as BufferAttribute;
  position.setUsage(DynamicDrawUsage);
  const data = position.array as Float32Array;
  const normal = geometry.getAttribute("normal") as BufferAttribute;
  if (refreshNormals) normal.setUsage(DynamicDrawUsage);
  const solvers = fields.map(evaluator);
  for (const solver of solvers) solver.reset(rest);

  let fullUpload = false;
  position.onUpload(() => {
    fullUpload = false;
  });
  // Explode changes the basis by a translation per part. Restore the current
  // shape immediately, even if animation is paused. Normals are unchanged.
  function rebase() {
    fullUpload = true;
    for (const solver of solvers) {
      solver.reset(data);
      solver.apply(data);
    }
    position.clearUpdateRanges();
    position.needsUpdate = true;
  }
  function update(rig: Rig) {
    let changed = false;
    for (const solver of solvers) {
      if (!solver.apply(data, rig)) continue;
      changed = true;
      for (const part of solver.parts) refreshNormals?.(part);
    }
    if (!changed) return;
    // A surface may be updated repeatedly before WebGL draws it. Mark all
    // corrected ranges so a second update can't discard a pending upload.
    for (const attr of refreshNormals ? [position, normal] : [position]) {
      const full = attr === position && fullUpload;
      attr.clearUpdateRanges();
      if (!full)
        for (const solver of solvers)
          for (const part of solver.parts) attr.addUpdateRange(3 * part.firstVertex, 3 * part.vertices);
      attr.needsUpdate = true;
    }
  }
  return { update, rebase };
}
