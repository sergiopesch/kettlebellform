import { MathUtils, Quaternion, Vector3, type Bone } from "three";

type Side = "L" | "R";
type Offset = readonly [number, number, number];
export type ShoulderControl = `wrap${number}${Side}`;

// The head, tubercles and shaft present different obstacles to tissue
// spanning the shoulder. Give each path two intermediate frames instead
// of blending the origin directly with a nearly opposite arm rotation.
// These are deformation controls, not additional anatomical joints.
export function shoulderWrap(
  side: Side,
  shoulder: Vector3,
  shoulderIndex: number,
  torso: number,
  scapula: number,
  clavicle: number,
  pivot: (name: ShoulderControl, center: Vector3) => number
) {
  const sign = side === "R" ? 1 : -1;
  const controls: { from: number; index: number; t: number; offset: Vector3; center: Vector3 }[] = [];
  function path(from: number, a: Offset, b: Offset, centerOffset: Offset = [0, 0, 0]) {
    const [cx, cy, cz] = centerOffset;
    const center = new Vector3(sign * cx, cy, cz).multiplyScalar(0.001);
    function frame(t: number, [x, y, z]: Offset) {
      const index = pivot(`wrap${controls.length}${side}`, shoulder);
      controls.push({ center, index, t, from, offset: new Vector3(sign * x, y, z).multiplyScalar(0.001) });
      return index;
    }
    return [from, frame(1 / 3, a), frame(2 / 3, b), shoulderIndex];
  }
  // Offsets in thorax coordinates (mm), mirrored from the right shoulder.
  // Calibrated against the packed atlas at elevated arm poses to reduce
  // intrusion into bone while preserving the individual muscle envelopes.
  const anterior = path(clavicle, [-2, 13, -28], [-15, 15, -27]);
  const middle = path(scapula, [-7, 9, -2], [-5, -6, -13]);
  const posterior = path(scapula, [-6, 22, -2], [-3, 13, -19], [0, -55, -31]);
  const external = path(scapula, [-5, 0, 1], [-4, -1, 2]);
  const internal = path(scapula, [4, 0, 1], [6, 1, 4]);
  const biceps = path(scapula, [0, 0, 1], [-4, -1, -5]);
  // Broad sheets spanning the axilla have a centre of rotation farther
  // down the arm. The last vector approximates their blended vertex
  // centroid relative to the shoulder, in bind-space millimetres.
  const chest = path(torso, [0, 0, 0], [0, 0, 0], [18, -32, 35]);
  const back = path(torso, [0, 0, 0], [0, 0, 0], [14, -93, -16]);
  const inferior = path(scapula, [0, 0, 0], [0, 0, 0], [15, -62, -17]);
  const scapular = path(scapula, [0, 0, 0], [0, 0, 0]);
  const triceps = path(scapula, [5, 20, 13], [3, 20, -14], [0, -28, -28]);

  function pathFor(name: string) {
    if (name.includes("deltoid")) {
      if (name.startsWith("Clavicular")) return anterior;
      return name.startsWith("Acromial") ? middle : posterior;
    }
    if (/Infraspinatus|Teres minor/.test(name)) return external;
    if (name.startsWith("Subscapularis")) return internal;
    if (name.includes("head of biceps brachii")) return biceps;
    if (name.includes("pectoralis major")) return chest;
    if (name.startsWith("Latissimus")) return back;
    if (name.startsWith("Teres major")) return inferior;
    if (name.startsWith("Long head of triceps brachii")) return triceps;
    if (/Supraspinatus|Coracobrachialis/.test(name)) return scapular;
  }

  function attach(
    name: string,
    start: number,
    end: number,
    p: Float32Array,
    ids: Uint8Array,
    weights: Uint8Array
  ) {
    const arc = pathFor(name);
    if (!arc) return;
    for (let i = start; i < end; i++) {
      const k = 4 * i,
        x = Math.abs(p[3 * i]),
        y = p[3 * i + 1],
        z = p[3 * i + 2];
      // Keep elbow and low trunk weights intact.
      if (y < 1.17) continue;
      let w =
        ids[k] === shoulderIndex ? weights[k] / 255 : ids[k + 1] === shoulderIndex ? weights[k + 1] / 255 : 0;
      // The anterior and lateral caps curve around the acromion. Width,
      // as well as height, governs how far a point follows the arm.
      if (arc === anterior)
        w = Math.max(w, 0.45 * MathUtils.smoothstep(x, 0.12, 0.18) * MathUtils.smoothstep(z, -0.051, 0));
      if (arc === middle) w = Math.max(w, 0.72 * MathUtils.smoothstep(x, 0.161, 0.221));
      if (arc === biceps && name.startsWith("Long")) w = Math.max(w, MathUtils.smoothstep(x, 0.15, 0.184));
      // Follow the oblique fibre directions from the scapula towards
      // the arm. A single linear ramp spreads extension along the belly
      // without multiplying steep horizontal and vertical gradients.
      if (arc === posterior) {
        const deep = MathUtils.clamp((1.376 - y + 0.88 * (x - 0.16) - 0.43 * (z + 0.065)) / 0.15, 0, 1);
        w = MathUtils.lerp(deep, w, MathUtils.smoothstep(z, -0.096, -0.045));
      }
      if (arc === triceps) {
        w = MathUtils.clamp((1.36 - y + 0.04 * (x - 0.16) - 0.33 * (z + 0.065)) / 0.097, 0, 1);
      }
      const pos = w * 3,
        lo = Math.min(2, Math.floor(pos));
      ids[k] = arc[lo];
      ids[k + 1] = arc[lo + 1];
      weights[k + 1] = Math.round(255 * (pos - lo));
      weights[k] = 255 - weights[k + 1];
    }
  }
  const axis = new Vector3(),
    relative = new Quaternion(),
    origin = new Vector3(),
    shift = new Vector3();
  function update(bones: Bone[], pivots: Vector3[], elevation: number, elbowX: number) {
    const reach = bones[shoulderIndex],
      trunk = bones[torso].quaternion;
    const amplitude = MathUtils.smoothstep(elevation, 18, 150);
    // As the elbow moves inward, slide the long head medially past the
    // lateral head. The two paths separate again as the arm rises.
    const clearance =
      0.008 * MathUtils.smoothstep(sign * elbowX, 0, 0.032) * (1 - MathUtils.smoothstep(elevation, 46, 84));
    for (const { index, from, t, offset, center } of controls) {
      const a = bones[from],
        out = bones[index];
      origin.copy(shoulder).sub(pivots[from]).applyQuaternion(a.quaternion).add(a.position);
      out.position
        .copy(origin)
        .lerp(reach.position, t)
        .addScaledVector(shift.copy(offset).applyQuaternion(trunk), amplitude);
      if (index === triceps[2] && clearance > 0) {
        out.position.add(shift.set(sign * clearance, 0, 0).applyQuaternion(trunk));
      }
      relative.copy(a.quaternion).invert().multiply(reach.quaternion);
      // The thorax-to-arm arc can cross 180° near lockout. Continue the
      // forward swing there instead of flipping to the opposite hemisphere.
      const branch = (elevation > 90 ? relative.x > 0 : relative.w < 0) ? -1 : 1;
      axis.set(relative.x, relative.y, relative.z).multiplyScalar(branch);
      const angle = 2 * Math.atan2(axis.length(), branch * relative.w);
      out.quaternion.setFromAxisAngle(axis.normalize(), angle * t).premultiply(a.quaternion);
      // Constrain the local centre to the linear path between its
      // endpoint transforms. Keep all surrounding points rotating around
      // this moving centre to avoid a protrusion at the armpit.
      if (center.lengthSq() === 0) continue;
      out.position
        .addScaledVector(shift.copy(center).applyQuaternion(a.quaternion), 1 - t)
        .addScaledVector(shift.copy(center).applyQuaternion(reach.quaternion), t)
        .sub(shift.copy(center).applyQuaternion(out.quaternion));
    }
  }
  return { attach, update };
}
