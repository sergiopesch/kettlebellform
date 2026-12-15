import { MathUtils, Quaternion, Vector3, type Bone } from "three";
import type { BindPose, Rig } from "./athleteRig";

type Side = "L" | "R";
export type KneeControl = `${"patella" | "popliteal" | "suprapatellar"}${Side}`;
type Blend = (vertex: number, a: number, b?: number, weight?: number) => void;
const ramp = MathUtils.smoothstep;

// This reduced joint is specific to the packed atlas. All lengths below
// are bind-space metres. The motion curves approximate an illustration,
// not an estimate of patellar tracking in a person on camera.
export function kneeTracking(
  side: Side,
  bind: BindPose,
  femur: number,
  shin: number,
  pivot: (name: KneeControl, center: Vector3) => number
) {
  const sign = side === "L" ? 1 : -1;
  const knee = bind[`knee${side}`];
  const shaft = knee.clone().sub(bind[`ankle${side}`]).normalize();
  const offset = new Vector3(0.004 * sign, -0.009, 0.043);
  const patella = pivot(`patella${side}`, knee.clone().add(offset));
  const front = pivot(`suprapatellar${side}`, knee);
  const back = pivot(`popliteal${side}`, knee);
  const correction = new Quaternion();

  function update(rig: Rig, bones: Bone[]) {
    const thigh = rig[`hip${side}`].rotation;
    const lower = rig[`knee${side}`];
    const tibia = bones[shin];

    // The demonstration lets the knees travel out over the feet during
    // flexion. Match the shank's bearing to that outward sweep instead
    // of forcing the tibial plateau through the medial femoral condyle.
    // Only twist around the knee–ankle line. Neither endpoint, planted
    // foot, the primary rig nor the angle readouts move as a result.
    correction.copy(thigh).invert().multiply(lower.rotation);
    const outward = -sign * (correction.w < 0 ? -correction.z : correction.z);
    const turn = sign * 0.4 * ramp(outward, 0, 0.128);
    tibia.quaternion.copy(lower.rotation).multiply(correction.setFromAxisAngle(shaft, turn));

    // The cap travels farther around the groove than it tilts. Coupling
    // both to one rotation over-stretches the patellar ligament. These
    // smooth fits use separate travel and rotation as in an OpenSim
    // patellofemoral joint, with coefficients fitted to this mesh.
    const cap = bones[patella];
    const bend = thigh.angleTo(tibia.quaternion);
    const flexed = ramp(bend, 0.22, 1.64);
    cap.quaternion.slerpQuaternions(thigh, tibia.quaternion, 0.5 + 0.3 * flexed);
    correction.slerpQuaternions(thigh, tibia.quaternion, 0.82 + 0.1 * flexed);
    // Centre the cap over the atlas groove as the tibia turns out.
    cap.position.copy(offset);
    cap.position.x -= sign * 0.006 * ramp(bend, 1.2, 1.86);
    cap.position.z -= 0.0105 * ramp(bend, 0.22, 1.45);
    cap.position.applyQuaternion(correction).add(lower.position);

    // Intermediate frames turn spanning fibres around the condyles.
    // A direct linear blend cuts across the arc during deep flexion.
    const excursion = ramp(bend, 0, 1.8);
    const posterior = bones[back];
    posterior.quaternion.slerpQuaternions(thigh, tibia.quaternion, 0.65);
    posterior.position
      .set(0, 0, -0.011 * excursion)
      .applyQuaternion(posterior.quaternion)
      .add(lower.position);
    const anterior = bones[front];
    anterior.quaternion.slerpQuaternions(thigh, cap.quaternion, 0.5);
    anterior.position
      .set(0, 0, -0.007 * excursion)
      .applyQuaternion(anterior.quaternion)
      .add(lower.position);
  }

  function attach(name: string, start: number, end: number, position: Float32Array, blend: Blend) {
    function span(i: number, distal: number, middle: number, t: number) {
      if (t < 0.5) blend(i, distal, middle, 2 * t);
      else blend(i, middle, femur, 2 * t - 1);
    }
    if (/^(Vastus |Rectus femoris)/.test(name)) {
      for (let i = start; i < end; i++) {
        const y = position[3 * i + 1];
        if (y < 0.437) blend(i, shin, patella, ramp(y, 0.38, 0.42));
        else if (y < 0.548) span(i, patella, front, MathUtils.clamp((y - 0.451) / 0.097, 0, 1));
      }
    } else if (/gastrocnemius|Plantaris|Popliteus/.test(name)) {
      const distal = name.startsWith("Lateral head") ? 0.371 : 0.391;
      for (let i = start; i < end; i++) {
        const y = position[3 * i + 1];
        if (y >= 0.3 && y < 0.498) span(i, shin, back, ramp(y, distal, 0.486));
      }
    } else if (/^(Long head of biceps femoris|Semimembranosus|Semitendinosus)/.test(name)) {
      for (let i = start; i < end; i++) {
        const y = position[3 * i + 1];
        if (y < 0.498) span(i, shin, back, ramp(y, 0.365, 0.498));
      }
    }
  }
  return { patella, update, attach };
}
