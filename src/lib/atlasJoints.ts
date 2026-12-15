import { MathUtils, Vector3, type Bone } from "three";
import type { BindPose, Rig } from "./athleteRig";

type Side = "L" | "R";
type Joint = keyof BindPose | `${"scapula" | "clavicle" | "patella" | "hamstrings"}${Side}`;
const down = new Vector3(0, -1, 0);
const ramp = MathUtils.smoothstep;

// These secondary transforms are driven entirely by the demonstration rig.
// The landmarks are in the packed atlas's bind coordinates (metres). They
// do not add any observations to camera-based assessment.
export function atlasJoints(bind: BindPose, primary: (keyof BindPose)[]) {
  const joints: Joint[] = [...primary];
  const pivots = primary.map((name) => bind[name]);

  function articulation(side: Side) {
    const sign = side === "L" ? 1 : -1;
    const shoulder = bind[`shoulder${side}`];
    const knee = bind[`knee${side}`];
    const medial = new Vector3(sign * 0.016, 1.391, 0.036);
    const lateral = new Vector3(sign * 0.152, 1.407, -0.036);
    const clavicleAxis = lateral.clone().sub(medial).normalize();
    const scapulaAxis = new Vector3(-0.67, 0, sign * 0.742).normalize();
    const kneecap = knee.clone().add(new Vector3(0.004 * sign, -0.009, 0.043));
    const pivot = (joint: Joint, center: Vector3) => {
      pivots.push(center);
      return joints.push(joint) - 1;
    };
    const origin = new Vector3(sign * 0.054, 0.795, -0.047);
    const hamstrings = pivot(`hamstrings${side}`, origin);
    const pelvis = primary.indexOf("hips");
    const patella = pivot(`patella${side}`, kneecap);
    const scapula = pivot(`scapula${side}`, shoulder);
    const clavicle = pivot(`clavicle${side}`, medial);
    const femur = primary.indexOf(`hip${side}`);
    const shin = primary.indexOf(`knee${side}`);
    const torso = primary.indexOf("torso");
    const neck = primary.indexOf("head");

    function update(rig: Rig, bones: Bone[]) {
      const thigh = rig[`hip${side}`].rotation;
      const lower = rig[`knee${side}`];
      // A matrix blend flattens the kneecap into the joint in a deep
      // squat. Instead, move it as one rigid body around the condyles.
      // Shorten the radius slightly over the distal articular surface.
      const cap = bones[patella];
      const bend = thigh.angleTo(lower.rotation);
      cap.quaternion.slerpQuaternions(thigh, lower.rotation, 0.54);
      cap.position.copy(kneecap).sub(knee);
      cap.position.z -= 0.008 * ramp(bend, 0, Math.PI / 2);
      cap.position.applyQuaternion(cap.quaternion).add(lower.position);

      // The long hamstrings span the pelvis and leg. Carry their common
      // proximal anchor with the ischial tuberosity but align the belly
      // with the femur to avoid folding it through the thigh during a hinge.
      const posterior = bones[hamstrings];
      posterior.position
        .copy(origin)
        .sub(bind.hips)
        .applyQuaternion(rig.hips.rotation)
        .add(rig.hips.position);
      posterior.quaternion.copy(thigh);

      const upper = rig[`shoulder${side}`];
      const trunk = rig.torso.rotation;
      const arm = rig[`elbow${side}`].position.clone().sub(upper.position);
      arm.applyQuaternion(trunk.clone().invert());
      // A backward pull, such as the end of a row, is not elevation.
      arm.z = Math.max(0, arm.z);
      const elevation = arm.angleTo(down);
      // Approximate upward rotation after the initial setting phase.
      // Keep the glenoid concentric with the fixed shoulder centre. This
      // constrained example does not model independent shoulder elevation.
      const angle = MathUtils.clamp((elevation - 0.38) * 0.22, 0, 0.62);
      const blade = bones[scapula];
      blade.position.copy(upper.position);
      blade.quaternion.setFromAxisAngle(scapulaAxis, angle).premultiply(trunk);
      // The clavicle follows the acromion about its sternal end, preserving
      // its full length instead of stretching the bone between two anchors.
      const collar = bones[clavicle];
      collar.position.copy(medial).sub(bind.torso).applyQuaternion(trunk).add(rig.torso.position);
      const end = lateral.clone().sub(shoulder).applyQuaternion(blade.quaternion).add(upper.position);
      const axis = clavicleAxis.clone().applyQuaternion(trunk);
      collar.quaternion.setFromUnitVectors(axis, end.sub(collar.position).normalize()).multiply(trunk);
    }

    // Preserve the two-influence layout shared by the full mesh, reduced
    // motion mesh, CPU ray picker and Blender export.
    function attach(
      name: string,
      start: number,
      end: number,
      position: Float32Array,
      ids: Uint8Array,
      weights: Uint8Array
    ) {
      function blend(i: number, a: number, b = a, t = 0) {
        const k = 4 * i;
        ids[k] = a;
        ids[k + 1] = b;
        weights[k + 1] = Math.round(255 * t);
        weights[k] = 255 - weights[k + 1];
      }
      const bone = name.startsWith("Patella.")
        ? patella
        : name.startsWith("Clavicle.")
          ? clavicle
          : /^(Scapula\.|Glenoid labrum)/.test(name)
            ? scapula
            : undefined;
      if (bone !== undefined) {
        for (let i = start; i < end; i++) blend(i, bone);
      } else if (/^(Vastus |Rectus femoris)/.test(name)) {
        // Follow the patella over the joint. Keep the distal tendon at the
        // tibial tuberosity and the proximal quadriceps weights unchanged.
        for (let i = start; i < end; i++) {
          const y = position[3 * i + 1];
          if (y < 0.437) blend(i, shin, patella, ramp(y, 0.38, 0.42));
          else if (y < 0.523) blend(i, patella, femur, ramp(y, 0.455, 0.523));
        }
      } else if (/^(Long head of biceps femoris|Semimembranosus|Semitendinosus)/.test(name)) {
        // Spread the excursion over the belly. Preserve the original knee
        // weights distally and let the final attachment rotate with pelvis.
        for (let i = start; i < end; i++) {
          const y = position[3 * i + 1];
          if (y >= 0.766) blend(i, hamstrings, pelvis, ramp(y, 0.766, 0.805));
          else if (y >= 0.498) blend(i, femur, hamstrings, ramp(y, 0.498, 0.766));
        }
      } else if (name.includes("patellar retinaculum")) {
        for (let i = start; i < end; i++) blend(i, femur, patella, ramp(position[3 * i + 2], -0.038, 0.005));
      } else if (
        /spinatus|Subscapularis|Teres (minor|major)|deltoid|Coracobrachialis|head of biceps brachii|Long head of triceps brachii/.test(
          name
        )
      ) {
        const origin = name.startsWith("Clavicular") ? clavicle : scapula;
        for (let k = start * 4; k < end * 4; k += 4) {
          if (ids[k] === torso) ids[k] = origin;
          if (ids[k + 1] === torso) ids[k + 1] = origin;
        }
      } else if (
        /^(Serratus anterior|Rhomboid|Pectoralis minor|Levator scapulae)|part of trapezius/.test(name)
      ) {
        for (let i = start; i < end; i++) {
          const x = Math.abs(position[3 * i]);
          const y = position[3 * i + 1];
          const z = position[3 * i + 2];
          const t = name.startsWith("Serratus")
            ? ramp(-z, 0.036, 0.1) * ramp(y, 1.18, 1.25)
            : name.startsWith("Rhomboid")
              ? ramp(x, 0.012, 0.068)
              : name.startsWith("Pectoralis")
                ? ramp(y, 1.31, 1.39)
                : name.startsWith("Levator")
                  ? ramp(x, 0.045, 0.076)
                  : ramp(x, 0.035, 0.116) * ramp(y, 1.26, 1.37);
          // Separate the two attachment bands to avoid a discontinuity
          // where the proximal and distal weights meet the trunk.
          if (name.startsWith("Levator") || name.startsWith("Ascending")) {
            const cervical = ramp(y, 1.445, 1.545);
            if (cervical > 0) blend(i, torso, neck, cervical);
            else blend(i, torso, scapula, t * (1 - ramp(y, 1.398, 1.445)));
          } else blend(i, torso, scapula, t);
        }
      }
    }
    return { update, attach };
  }
  const left = articulation("L"),
    right = articulation("R");
  return {
    joints,
    pivots,
    attach(
      name: string,
      start: number,
      end: number,
      position: Float32Array,
      ids: Uint8Array,
      weights: Uint8Array
    ) {
      if (name.endsWith(".l")) left.attach(name, start, end, position, ids, weights);
      if (name.endsWith(".r")) right.attach(name, start, end, position, ids, weights);
    },
    update(rig: Rig, bones: Bone[]) {
      primary.forEach((name, i) => {
        bones[i].position.copy(rig[name].position);
        bones[i].quaternion.copy(rig[name].rotation);
      });
      left.update(rig, bones);
      right.update(rig, bones);
    }
  };
}
