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
  type Pair = readonly [Offset, Offset];
  type Path = { center?: Offset; inward?: Pair; outward?: Pair; midway?: Pair };
  type Control = {
    from: number;
    index: number;
    t: number;
    offset: Vector3;
    center: Vector3;
    inward?: Vector3;
    outward?: Vector3;
    midway?: Vector3;
  };
  const controls: Control[] = [];
  const mm = ([x, y, z]: Offset) => new Vector3(sign * x, y, z).multiplyScalar(0.001);
  function path(from: number, a: Offset, b: Offset, options: Path = {}) {
    const center = mm(options.center ?? [0, 0, 0]);
    function frame(slot: 0 | 1, offset: Offset) {
      const index = pivot(`wrap${controls.length}${side}`, shoulder);
      controls.push({
        center,
        index,
        t: (slot + 1) / 3,
        from,
        offset: mm(offset),
        inward: options.inward && mm(options.inward[slot]),
        outward: options.outward && mm(options.outward[slot]),
        midway: options.midway && mm(options.midway[slot])
      });
      return index;
    }
    return [from, frame(0, a), frame(1, b), shoulderIndex];
  }

  // Thorax-space offsets in mm at one and two thirds of each muscle path.
  // The first pair describes overhead reach. The optional pairs respond
  // to adduction, abduction and mid-elevation. Values fit both sides of
  // this atlas against bone clearance, signed volume and edge stretch.
  // The endpoints stay on the original attachment transforms.
  const anterior = path(clavicle, [-0.5, 13, -30.5], [-15, 15, -29], {
    midway: [[-2, 4, 4.5], [-4, 3, 4.5]]
  });
  const middle = path(scapula, [-9.5, 7.5, -4.5], [-9.5, -1, -13], {
    inward: [[0, 0, 0], [2.5, 0, 1.5]],
    outward: [[0, 1.5, 0], [-4, 2, 0]],
    midway: [[0.5, 0, 0], [0, 1.5, 0.5]]
  });
  const posterior = path(scapula, [-6, 22, 3], [0, 15.5, -13], {
    center: [0, -55, -31],
    inward: [[0, 2, -4], [4.5, 3.5, 4]],
    outward: [[0, 0, 0], [-2.5, 2.5, 0]]
  });
  const external = path(scapula, [-6, 0, -2], [-5, -2, 0]);
  const internal = path(scapula, [4, 0, 1], [7, 1, 5], {
    inward: [[1, 0, 0], [1.5, 0, 0]],
    outward: [[0, 0, 1.5], [0, 0, 1]]
  });
  const biceps = path(scapula, [0, 0, 1], [-4, -1, -5]);

  // Broad sheets spanning the axilla rotate farther down the arm.
  // Each centre offset approximates the centroid of the blended
  // vertices relative to the shoulder in bind-space millimetres.
  const chest = path(torso, [0, 0, 0], [0, 0, 0], { center: [18, -32, 35] });
  const back = path(torso, [0, 0, 0], [0, 0, 0], { center: [14, -93, -16] });
  const inferior = path(scapula, [0, 0, 0], [0, 0, 0], { center: [15, -62, -17] });
  const scapular = path(scapula, [0, 0, 0], [0, 0, 0]);
  const triceps = path(scapula, [5, 20, 13], [3, 20, -14], { center: [0, -28, -28] });

  // Separate routes over the greater tubercle and from the coracoid.
  const superior = path(scapula, [0, 0, 1.5], [0, -2.5, -5], {
    inward: [[0, -2.5, 0], [0, 3, -1.5]],
    outward: [[0, 0, 0], [0, 3.5, 0]]
  });
  const shortHead = path(scapula, [2, 3, 2.5], [4, 3, -1.5], {
    inward: [[3.5, 0.5, 0], [6, 0.5, 5]],
    outward: [[0, -0.5, 0], [0.5, 0, 2]],
    midway: [[3.5, 0.5, 2], [8.5, -0.5, 3.5]]
  });

  function pathFor(name: string) {
    if (name.includes("deltoid")) {
      if (name.startsWith("Clavicular")) return anterior;
      return name.startsWith("Acromial") ? middle : posterior;
    }
    if (/Infraspinatus|Teres minor/.test(name)) return external;
    if (name.startsWith("Supraspinatus")) return superior;
    if (name.startsWith("Short head of biceps brachii")) return shortHead;
    if (name.startsWith("Subscapularis")) return internal;
    if (name.startsWith("Long head of biceps brachii")) return biceps;
    if (name.includes("pectoralis major")) return chest;
    if (name.startsWith("Latissimus")) return back;
    if (name.startsWith("Teres major")) return inferior;
    if (name.startsWith("Long head of triceps brachii")) return triceps;
    if (name.startsWith("Coracobrachialis")) return scapular;
  }

  function attach(
    name: string,
    start: number,
    end: number,
    p: Float32Array,
    ids: Uint8Array,
    weights: Uint8Array
  ) {
    const route = pathFor(name);
    if (!route) return;
    for (let i = start; i < end; i++) {
      const k = 4 * i,
        x = Math.abs(p[3 * i]),
        y = p[3 * i + 1],
        z = p[3 * i + 2];
      // Keep elbow and low trunk weights intact.
      if (y < 1.17) continue;
      // Preserve the original weights through the elbow correction region.
      const arc = route === shortHead && y < 1.28 ? biceps : route;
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
      // Spread rotation over the width of the rotator cuff, keeping
      // the transition linear to avoid an abrupt fold at the shaft.
      if (arc === external) w = MathUtils.clamp((x - 0.137) / 0.044, 0, 1);
      if (arc === internal) w = MathUtils.clamp((x - 0.131) / 0.052, 0, 1);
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
    // elbowX is the elbow relative to the shoulder, in thorax axes.
    // Both weights vanish at the atlas's 54.6 mm lateral bind offset.
    const inward = MathUtils.smoothstep(sign * elbowX, -0.035, 0.062);
    const outward = MathUtils.smoothstep(-sign * elbowX, 0.062, 0.12);
    // A smooth midrange bulge that vanishes at rest and full elevation.
    const midway = 4 * amplitude * (1 - amplitude);
    for (const control of controls) {
      const { index, from, t, offset, center } = control;
      const a = bones[from],
        out = bones[index];
      origin.copy(shoulder).sub(pivots[from]).applyQuaternion(a.quaternion).add(a.position);
      shift.copy(offset).multiplyScalar(amplitude);
      if (control.inward) shift.addScaledVector(control.inward, inward);
      if (control.outward) shift.addScaledVector(control.outward, outward);
      if (control.midway) shift.addScaledVector(control.midway, midway);
      out.position.copy(origin).lerp(reach.position, t).add(shift.applyQuaternion(trunk));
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
