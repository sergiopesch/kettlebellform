import { MathUtils, Quaternion, Vector3 } from "three";
import type { MotionSample, Point } from "./repReview";

type Pose = MotionSample["pose"];
type Side = "L" | "R";
type Joint =
  | "hips"
  | "torso"
  | "head"
  | `${"hip" | "knee" | "ankle" | "shoulder" | "elbow" | "wrist"}${Side}`;
export type BindPose = Record<Joint, Vector3>;
type Transform = { position: Vector3; rotation: Quaternion };
export type Rig = Record<Joint, Transform> & { handle: Transform };

const xAxis = new Vector3(1, 0, 0);
const yAxis = new Vector3(0, 1, 0);
const zAxis = new Vector3(0, 0, 1);
// Metres and radians in the illustrative rig. Both assets grip the same bar.
const swingStance = 0.31;
const toeOut = 0.36;
const halfGrip = 0.052;
const pitch = (angle: number) => new Quaternion().setFromAxisAngle(xAxis, angle);
const roll = (angle: number) => new Quaternion().setFromAxisAngle(zAxis, angle);
const difference = (a: Vector3, b: Vector3) => a.clone().sub(b);
const offset = (origin: Vector3, vector: Vector3, rotation: Quaternion) =>
  vector.applyQuaternion(rotation).add(origin);

// First remove the abduction in the rest pose, then tilt in the sagittal
// plane. This keeps the elbow and knee axes stable through vertical.
export function aim(rest: Vector3, angle: number, lateral: number) {
  const length = rest.length();
  if (!length) return new Quaternion();
  const vertical = Math.hypot(rest.y, rest.z);
  const neutral = pitch(Math.atan2(rest.z, -rest.y));
  const sweep = Math.asin(MathUtils.clamp(lateral / length, -1, 1)) - Math.atan2(rest.x, vertical);
  return pitch(angle).multiply(roll(sweep)).multiply(neutral);
}

export function facing(pose: Pose) {
  const direction = pose.toe.x - pose.ankle.x;
  const shin = Math.hypot(pose.ankle.y - pose.knee.y, pose.ankle.x - pose.knee.x);
  // A foreshortened foot can reverse sign with a few pixels of noise. Prefer
  // the knee relative to the hip in a hinge, then the hands at the finish.
  if (Math.abs(direction) > shin * 0.05) return Math.sign(direction);
  const knee = pose.knee.x - pose.hip.x;
  return Math.sign(Math.abs(knee) > shin * 0.05 ? knee : pose.wrist.x - pose.shoulder.x) || 1;
}

// At extension the knee must lie on the hip-to-ankle line. As the leg bends,
// the triangle's altitude gives the knee's excursion from that line. Project
// part of it outward along the planted foot's heading. Only the lateral
// coordinate is inferred here, leaving the observed side-view pitches intact.
function kneeWidth(hip: number, thigh: number, shin: number, flexion: number, halfStance: number) {
  const straight = hip + ((halfStance - hip) * thigh) / (shin + thigh);
  const chord = Math.hypot(thigh + shin * Math.cos(flexion), shin * Math.sin(flexion));
  return straight + (Math.sin(toeOut) * shin * thigh * Math.sin(flexion)) / chord;
}

// Independent segment limits can still fold a noisy chain back through
// itself. Split the excess equally, the least-squares change to the two
// observed pitches. Leave 40 degrees of opening at a full fold. These are
// display constraints for this symmetric swing model, not assessment limits.
const maxBend = MathUtils.degToRad(140);
function hinge(a: number, b: number) {
  const bend = a - b;
  const excess = (bend - MathUtils.clamp(bend, 0, maxBend)) / 2;
  return [a - excess, b + excess] as const;
}

// The camera only supplies 2D segment directions. Preserve the rig's bone
// lengths and foot contacts. Width, grip and depth are illustrative.
export function solveRig(bind: BindPose, pose: Pose, forward = facing(pose), halfStance = swingStance): Rig {
  function angle(a: Point, b: Point, min: number, max: number, fallback = 0) {
    const dx = (b.x - a.x) * forward,
      dy = a.y - b.y;
    if (!(Math.hypot(dx, dy) > 1e-5)) return fallback;
    return MathUtils.clamp(Math.atan2(dx, dy), min, max);
  }
  const [shin, thigh] = hinge(angle(pose.ankle, pose.knee, -0.25, 1), angle(pose.knee, pose.hip, -1.75, 0.25));
  const lean = MathUtils.clamp(angle(pose.hip, pose.shoulder, -0.35, 1.5), thigh - 0.35, thigh + maxBend);
  const reach = angle(pose.wrist, pose.shoulder, -2.65, 1.45);
  const upperPitch = angle(pose.elbow, pose.shoulder, -2.65, 1.45, reach);
  const [upperArm, lowerArm] = hinge(upperPitch, angle(pose.wrist, pose.elbow, -2.9, 1.5, upperPitch));
  // Carry the forearm with the shoulder adjustment to preserve the hinge.
  const arm = MathUtils.clamp(upperArm, lean - Math.PI, lean + Math.PI / 3);
  const forearm = lowerArm + (arm - upperArm);
  const neck = angle(pose.shoulder, pose.ear, lean - 0.45, lean + 0.45, lean);
  const rig = {} as Rig;
  for (const side of ["L", "R"] as const) {
    const sign = side === "L" ? 1 : -1;
    const ankle = bind[`ankle${side}`].clone();
    ankle.x = halfStance * sign;
    ankle.z = 0;
    const lower = difference(bind[`ankle${side}`], bind[`knee${side}`]);
    const upper = difference(bind[`knee${side}`], bind[`hip${side}`]);
    const width = kneeWidth(Math.abs(bind[`hip${side}`].x), upper.length(), lower.length(), shin - thigh, halfStance);
    const kneeRotation = aim(lower, shin, ankle.x - width * sign);
    const knee = offset(ankle, lower.negate(), kneeRotation);
    const hipRotation = aim(upper, thigh, knee.x - bind[`hip${side}`].x);
    const hip = offset(knee, upper.negate(), hipRotation);
    rig[`ankle${side}`] = {
      position: ankle,
      rotation: new Quaternion().setFromAxisAngle(yAxis, sign * toeOut)
    };
    rig[`knee${side}`] = { position: knee, rotation: kneeRotation };
    rig[`hip${side}`] = { position: hip, rotation: hipRotation };
  }
  // Only one trunk direction is observed. Rotate the trunk as a unit and
  // cancel its rest pitch, which differs between the atlas and surface rig.
  const axis = difference(bind.shoulderL, bind.hipL);
  const trunk = pitch(lean - Math.atan2(axis.z, axis.y));
  const hips = offset(rig.hipL.position, difference(bind.hips, bind.hipL), trunk);
  const torso = offset(hips, difference(bind.torso, bind.hips), trunk);
  const head = offset(torso, difference(bind.head, bind.torso), trunk);
  rig.hips = { position: hips, rotation: trunk };
  rig.torso = { position: torso, rotation: trunk };
  rig.head = { position: head, rotation: pitch(neck - 0.14) };

  for (const side of ["L", "R"] as const) {
    const sign = side === "L" ? 1 : -1;
    const shoulder = offset(torso, difference(bind[`shoulder${side}`], bind.torso), trunk);
    const upper = difference(bind[`elbow${side}`], bind[`shoulder${side}`]);
    const lower = difference(bind[`wrist${side}`], bind[`elbow${side}`]);
    const sweep = sign * halfGrip - shoulder.x;
    const shoulderRotation = aim(upper, arm, (sweep * upper.length()) / (upper.length() + lower.length()));
    const elbow = offset(shoulder, upper, shoulderRotation);
    const elbowRotation = aim(lower, forearm, sign * halfGrip - elbow.x);
    const wrist = offset(elbow, lower, elbowRotation);
    rig[`shoulder${side}`] = { position: shoulder, rotation: shoulderRotation };
    rig[`elbow${side}`] = { position: elbow, rotation: elbowRotation };
    rig[`wrist${side}`] = { position: wrist, rotation: pitch(forearm) };
  }
  const center = rig.wristL.position.clone().lerp(rig.wristR.position, 0.5);
  rig.handle = {
    position: offset(center, new Vector3(0, -0.088, -0.027), pitch(forearm)),
    // The example bell can swing about its transverse bar without flexing
    // the wrists. Approximate that extra travel by 21° at the deepest hinge.
    rotation: pitch(forearm + 0.42 * lean)
  };
  return rig;
}
