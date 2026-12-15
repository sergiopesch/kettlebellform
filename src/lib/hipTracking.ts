import { MathUtils, Vector3, type Bone } from "three";
import type { BindPose, Rig } from "./athleteRig";

type Side = "L" | "R";
export type HipControl = `${"hamstrings" | "posterior" | "medial" | "anterior"}${Side}`;
type Blend = (vertex: number, a: number, b?: number, weight?: number) => void;
const ramp = MathUtils.smoothstep;

// Muscle paths in atlas metres. Straight interpolation of the pelvis and
// thigh rotations sweeps the inner thigh through the posterior compartment
// in deep flexion. Instead translate the belly in the thigh's frame, blend
// back into the pelvic attachment, and leave distal knee weights intact.
export function hipTracking(
  side: Side,
  bind: BindPose,
  femur: number,
  pelvis: number,
  pivot: (name: HipControl, center: Vector3) => number
) {
  const sign = side === "L" ? 1 : -1;
  const ischium = new Vector3(sign * 0.054, 0.795, -0.047);
  const pubis = new Vector3(sign * 0.028, 0.822, 0.025);
  const ilium = new Vector3(sign * 0.107, 0.904, 0.011);
  const hamstrings = pivot(`hamstrings${side}`, ischium);
  const posterior = pivot(`posterior${side}`, ischium);
  const medial = pivot(`medial${side}`, pubis);
  const anterior = pivot(`anterior${side}`, ilium);
  const shift = new Vector3();
  const axis = new Vector3();

  function update(rig: Rig, bones: Bone[]) {
    const thigh = rig[`hip${side}`].rotation;
    const trunk = rig.hips;
    axis.set(0, 0, 1).applyQuaternion(trunk.rotation);
    const forward = shift.set(0, -1, 0).applyQuaternion(thigh).dot(axis);
    const flexion = ramp(forward, 0, 0.92);
    function move(index: number, anchor: Vector3, back: number) {
      const joint = bones[index];
      joint.position.copy(anchor).sub(bind.hips).applyQuaternion(trunk.rotation).add(trunk.position);
      joint.position.add(shift.set(0, 0, -back * flexion).applyQuaternion(thigh));
      joint.quaternion.copy(thigh);
    }
    move(hamstrings, ischium, 0);
    move(posterior, ischium, 0.037);
    move(medial, pubis, -0.022);
    move(anterior, ilium, 0);
  }

  function attach(name: string, start: number, end: number, position: Float32Array, blend: Blend) {
    const back = /^(Long head of biceps femoris|Semimembranosus|Semitendinosus)/.test(name);
    const inner = /^(Adductor (magnus|longus|brevis|minimus)|Gracilis muscle|Pectineus muscle)/.test(name);
    const front = name.startsWith("Rectus femoris muscle");
    if (!back && !inner && !front) return;
    for (let i = start; i < end; i++) {
      const y = position[3 * i + 1];
      if (back) {
        if (y >= 0.777) blend(i, hamstrings, pelvis, ramp(y, 0.777, 0.804));
        else if (y >= 0.691) blend(i, posterior, hamstrings, ramp(y, 0.691, 0.777));
        else if (y >= 0.498) blend(i, femur, posterior, ramp(y, 0.498, 0.691));
      } else if (inner) {
        const x = Math.abs(position[3 * i]);
        const t = y - 0.54 * (x - 0.055);
        if (t >= 0.744) blend(i, medial, pelvis, ramp(t, 0.744, 0.829));
        else if (t >= 0.56) blend(i, femur, medial, ramp(t, 0.56, 0.744));
      } else if (y >= 0.857) blend(i, anterior, pelvis, ramp(y, 0.857, 0.902));
      else if (y >= 0.61) blend(i, femur, anterior, ramp(y, 0.61, 0.857));
    }
  }
  return { update, attach };
}
