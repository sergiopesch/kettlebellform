import { MathUtils, Quaternion, Vector3, type Bone } from "three";
import type { BindPose, Rig } from "./athleteRig";

type Side = "L" | "R";
export type KneeControl =
  `${"patella" | "popliteal" | "suprapatellar" | "meniscusMedial" | "meniscusLateral" | "gastrocMedial" | "gastrocLateral" | "gastrocShank"}${Side}`;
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
  const shank = knee.clone().sub(bind[`ankle${side}`]);
  const shaft = shank.clone().normalize();
  const glideAxis = shaft.clone().cross(new Vector3(0.0035 * sign, 0, 0.001));
  const glideArc = glideAxis.length() / shank.length();
  glideAxis.normalize();
  const offset = new Vector3(0.004 * sign, -0.009, 0.043);
  const patella = pivot(`patella${side}`, knee.clone().add(offset));
  const front = pivot(`suprapatellar${side}`, knee);
  const back = pivot(`popliteal${side}`, knee);
  const medialCenter = new Vector3(-0.024 * sign, -0.025, 0);
  const lateralCenter = new Vector3(0.016 * sign, -0.021, 0.005);
  const medial = pivot(`meniscusMedial${side}`, knee.clone().add(medialCenter));
  const lateral = pivot(`meniscusLateral${side}`, knee.clone().add(lateralCenter));
  const medialAxis = new Vector3(0, 0, sign);
  const lateralAxis = new Vector3(-0.21, 0, -0.055 * sign);
  const lateralArc = lateralAxis.length();
  lateralAxis.normalize();
  const inner = pivot(`gastrocMedial${side}`, knee);
  const outer = pivot(`gastrocLateral${side}`, knee);
  const contour = pivot(`gastrocShank${side}`, knee);
  const correction = new Quaternion();
  const displacement = new Vector3();

  // Approximate the two independent tibia–meniscus joints in the Smith
  // 2019 OpenSim-JAM model. These bounded tracks are clearance fits to
  // the packed surfaces. They model neither pressure nor ligament forces.
  function trackMenisci(bones: Bone[], tibia: Bone, bend: number, sweep: number) {
    const innerPad = bones[medial];
    const flexion = ramp(bend, 0, 1.5);
    innerPad.position
      .set(
        -sign * (0.00225 * sweep + 0.00375 * flexion),
        0.00095 * ramp(bend, 0, 0.63) - 0.00165 * sweep - 0.00075 * flexion,
        -0.0009 * sweep - 0.00125 * flexion
      )
      .add(medialCenter)
      .applyQuaternion(tibia.quaternion)
      .add(tibia.position);
    innerPad.quaternion.setFromAxisAngle(medialAxis, 0.05 * sweep).premultiply(tibia.quaternion);

    // The lateral pad rolls posteriorly. When the knee tracks outward,
    // that excursion starts later, avoiding the rim of the tibial plateau.
    const outerPad = bones[lateral];
    const roll = ramp(bend, 0.2 + 0.92 * sweep, 1.45 + 0.45 * sweep);
    const straightAhead = roll * (1 - sweep);
    outerPad.position
      .set(
        sign * (0.002 * roll + 0.0045 * straightAhead),
        0.00165 * ramp(bend, 0, 0.6) - 0.0005 * roll - 0.0012 * straightAhead,
        -0.005 * roll - 0.004 * straightAhead
      )
      .add(lateralCenter)
      .applyQuaternion(tibia.quaternion)
      .add(tibia.position);
    outerPad.quaternion.setFromAxisAngle(lateralAxis, lateralArc * roll).premultiply(tibia.quaternion);
  }

  function update(rig: Rig, bones: Bone[]) {
    const thigh = rig[`hip${side}`].rotation;
    const lower = rig[`knee${side}`];
    const tibia = bones[shin];

    // The demonstration lets the knees travel out over the feet during
    // flexion. Match the shank's bearing to that outward sweep instead
    // of forcing the tibial plateau through the medial femoral condyle.
    // Axial rotation alone still clips the medial condyle. Couple it
    // to a small glide across the plateau by rotating the rigid tibia
    // around the planted ankle. The primary landmarks stay unchanged.
    correction.copy(thigh).invert().multiply(lower.rotation);
    const outward = -sign * (correction.w < 0 ? -correction.z : correction.z);
    const turn = sign * 0.4 * ramp(outward, 0, 0.128);
    const glide = glideArc * ramp(outward, 0.025, 0.14);
    tibia.quaternion
      .copy(lower.rotation)
      .multiply(correction.setFromAxisAngle(shaft, turn))
      .multiply(correction.setFromAxisAngle(glideAxis, glide));
    tibia.position.copy(shank).applyQuaternion(tibia.quaternion).add(rig[`ankle${side}`].position);
    const bend = thigh.angleTo(tibia.quaternion);
    trackMenisci(bones, tibia, bend, ramp(outward, 0, 0.13));

    // The cap travels farther around the groove than it tilts. Coupling
    // both to one rotation over-stretches the patellar ligament. These
    // smooth fits use separate travel and rotation as in an OpenSim
    // patellofemoral joint, with coefficients fitted to this mesh.
    const cap = bones[patella];
    const flexed = ramp(bend, 0.22, 1.64);
    cap.quaternion.slerpQuaternions(thigh, tibia.quaternion, 0.5 + 0.3 * flexed);
    correction.slerpQuaternions(thigh, tibia.quaternion, 0.82 + 0.1 * flexed);
    // Centre the cap over the atlas groove as the tibia turns out.
    cap.position.copy(offset);
    cap.position.x -= sign * 0.006 * ramp(bend, 1.2, 1.86);
    cap.position.z -= 0.0105 * ramp(bend, 0.34, 1.45);
    cap.position.applyQuaternion(correction).add(lower.position);

    // Intermediate frames turn spanning fibres around the condyles.
    // A direct linear blend cuts across the arc during deep flexion.
    const excursion = ramp(bend, 0, 1.8);
    // The gastrocnemius heads approach different condyles. Keep the
    // medial belly off the posterior tibial rim even near extension,
    // where the source geometry already crosses that rim.
    const support = bones[contour];
    support.quaternion.copy(tibia.quaternion);
    support.position.set(0, -0.0008, -0.0078).applyQuaternion(tibia.quaternion).add(tibia.position);
    const medialHead = bones[inner];
    const lateralHead = bones[outer];
    displacement.subVectors(tibia.position, lower.position);
    medialHead.quaternion.slerpQuaternions(thigh, tibia.quaternion, 0.69);
    medialHead.position
      .set(0.004 * sign, -0.006, -0.012)
      .multiplyScalar(excursion)
      .applyQuaternion(medialHead.quaternion)
      .add(lower.position)
      .addScaledVector(displacement, 0.31);
    lateralHead.quaternion.slerpQuaternions(thigh, tibia.quaternion, 0.57);
    lateralHead.position
      .set(0.002 * sign, 0.004, -0.009)
      .multiplyScalar(excursion)
      .applyQuaternion(lateralHead.quaternion)
      .add(lower.position)
      .addScaledVector(displacement, 0.43);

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
    } else if (name.includes("meniscus")) {
      const pad = name.startsWith("Medial") ? medial : lateral;
      for (let i = start; i < end; i++) blend(i, pad);
    } else if (name.includes("gastrocnemius")) {
      // An oblique transition follows the sloping attachment. A horizontal
      // cut at one height folds the rear fibres into the belly in a squat.
      const inside = name.startsWith("Medial");
      const middle = inside ? inner : outer;
      for (let i = start; i < end; i++) {
        const y = position[3 * i + 1] - knee.y;
        const z = MathUtils.clamp(position[3 * i + 2] - knee.z + 0.02, -0.045, 0.02);
        const startY = inside ? -0.041 + 0.88 * z : -0.063;
        const endY = (inside ? 0.042 : 0.048) - 0.8 * z;
        if (y < startY) {
          if (inside && y > -0.13) blend(i, shin, contour, ramp(y, -0.13, startY));
          else if (y > -0.145) blend(i, shin);
          continue;
        }
        const progress = MathUtils.clamp((y - startY) / (endY - startY), 0, 1);
        const weight = 0.5 * (progress + ramp(progress, 0, 1));
        if (weight < 0.43) blend(i, inside ? contour : shin, middle, weight / 0.43);
        else blend(i, middle, femur, (weight - 0.43) / 0.57);
      }
    } else if (/Plantaris|Popliteus/.test(name)) {
      const distal = 0.391;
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
