import { Matrix4, Quaternion, Vector3, MathUtils } from "three";
import { aim, solveRig, type BindPose, type Rig } from "./athleteRig";
import { swingSample } from "./swingExample";
import type { Movement, MovementId } from "./movements";

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const rad = Math.PI / 180;
const pitch = (a: number) => new Quaternion().setFromAxisAngle(X, a * rad);
const roll = (a: number) => new Quaternion().setFromAxisAngle(Z, a * rad);
const { lerp, smoothstep } = MathUtils;
const delta = (to: Vector3, from: Vector3) => to.clone().sub(from);
const along = (origin: Vector3, v: Vector3, q: Quaternion) => v.applyQuaternion(q).add(origin);
type Side = "L" | "R";

// Use the same length-preserving chain as the swing. Angles are directions
// in the side view, in degrees from vertical, rather than clinical ranges.
function stance(b: BindPose, shin: number, thigh: number, lean: number, width: number) {
  const step = (p: { x: number; y: number }, a: number) => ({
    x: p.x + Math.sin(a * rad),
    y: p.y - Math.cos(a * rad)
  });
  const ankle = { x: 0, y: 0 },
    knee = step(ankle, shin),
    hip = step(knee, -thigh),
    shoulder = step(hip, lean);
  const elbow = step(shoulder, 180),
    wrist = step(elbow, 180);
  return solveRig(
    b,
    { ankle, knee, hip, shoulder, ear: step(shoulder, lean + 4), elbow, wrist, toe: { x: 0.4, y: 0.1 } },
    1,
    width
  );
}

function arm(
  b: BindPose,
  r: Rig,
  s: Side,
  upper: number,
  lower: number,
  elbowX: number,
  wristX: number,
  twist = 0
) {
  const sign = s === "L" ? 1 : -1;
  const shoulder = r[`shoulder${s}`];
  const humerus = delta(b[`elbow${s}`], b[`shoulder${s}`]);
  const forearm = delta(b[`wrist${s}`], b[`elbow${s}`]);
  shoulder.rotation = aim(humerus, -upper * rad, sign * elbowX - shoulder.position.x);
  const elbow = along(shoulder.position, humerus, shoulder.rotation);
  const rotation = aim(forearm, -lower * rad, sign * wristX - elbow.x);
  r[`elbow${s}`] = { position: elbow, rotation };
  r[`wrist${s}`] = {
    position: along(elbow, forearm, rotation),
    rotation: pitch(-lower).multiply(roll(sign * twist))
  };
}
function palm(r: Rig, s: Side) {
  const w = r[`wrist${s}`];
  return along(w.position, new Vector3(0, -0.088, -0.027), w.rotation);
}
function grip(r: Rig, single = false) {
  r.handle = {
    position: single ? palm(r, "R") : palm(r, "R").lerp(palm(r, "L"), 0.5),
    rotation: new Quaternion()
  };
  return r;
}

function goblet(b: BindPose, r: Rig, lean: number) {
  for (const s of ["R", "L"] as const) arm(b, r, s, 20 - lean, 152 - lean, 0.205, 0.198, -90);
  grip(r);
  // The hands wrap around the horns below the transverse handle.
  r.handle.position.y += 0.06;
  return r;
}

// Solve the rear leg in the sagittal plane against a fixed, raised heel.
function split(b: BindPose, depth: number) {
  const lean = 8 + depth * 7;
  const r = stance(b, lerp(6, 24, depth), lerp(28, 74, depth), lean, 0.15);
  const hip = r.hipL.position,
    ankle = new Vector3(0.15, 0.202, -0.635);
  const upper = delta(b.kneeL, b.hipL),
    lower = delta(b.ankleL, b.kneeL);
  const dx = (ankle.x - hip.x) / (upper.length() + lower.length());
  const a = upper.length() * Math.sqrt(1 - dx * dx),
    c = lower.length() * Math.sqrt(1 - dx * dx);
  const d = Math.hypot(hip.y - ankle.y, hip.z - ankle.z);
  const theta = Math.atan2(hip.z - ankle.z, hip.y - ankle.y);
  const kneePitch = theta - Math.acos(MathUtils.clamp((a * a + d * d - c * c) / (2 * a * d), -1, 1));
  r.hipL.rotation = aim(upper, kneePitch, upper.length() * dx);
  const knee = along(hip, upper, r.hipL.rotation);
  r.kneeL = {
    position: knee,
    rotation: aim(lower, Math.atan2(knee.z - ankle.z, knee.y - ankle.y), ankle.x - knee.x)
  };
  r.ankleL = { position: ankle, rotation: pitch(62) };
  return goblet(b, r, lean);
}

function march(b: BindPose, t: number) {
  const r = stance(b, 0, 0, 0, 0.115);
  const lift = Math.sin(t * 2 * Math.PI) ** 3;
  const s = lift > 0 ? "L" : "R";
  const h = Math.abs(lift);
  // Move the pelvis over the supporting foot while the free thigh rises.
  const shift = -0.084 * lift;
  for (const name of ["hips", "head", "torso", "hipL", "hipR", "shoulderL", "shoulderR"] as const)
    r[name].position.x += shift;
  for (const leg of ["R", "L"] as const) {
    const top = r[`hip${leg}`],
      upper = delta(b[`knee${leg}`], b[`hip${leg}`]),
      lower = delta(b[`ankle${leg}`], b[`knee${leg}`]);
    const x = r[`ankle${leg}`].position.x;
    const across = (x - top.position.x) / (upper.length() + lower.length());
    const liftAngle = leg === s ? h : 0;
    top.rotation = aim(upper, -liftAngle * 1.39, across * upper.length());
    const knee = along(top.position, upper, top.rotation);
    const q = aim(lower, 0.11 * liftAngle, x - knee.x);
    r[`knee${leg}`] = { position: knee, rotation: q };
    r[`ankle${leg}`] = { position: along(knee, lower, q), rotation: pitch(12 * liftAngle) };
  }
  const offset = b.ankleR.y - r[s === "L" ? "ankleR" : "ankleL"].position.y;
  for (const joint of Object.values(r)) joint.position.y += offset;
  arm(b, r, "R", 0, 0, 0.255 - shift, 0.325 - shift);
  arm(b, r, "L", -lift * 18, 18 - lift * 20, 0.25 + shift, 0.3 + shift);
  return grip(r, true);
}

function hingeLift(b: BindPose, depth: number, romanian: boolean) {
  const r = romanian
    ? stance(b, 5, 6 + depth * 30, depth * 62, 0.19)
    : stance(b, depth * 19, depth * 51, depth * 62, 0.255);
  const back = romanian ? -12 : -6;
  for (const side of ["L", "R"] as const)
    arm(
      b,
      r,
      side,
      lerp(romanian ? 19 : 15, back, depth),
      lerp(romanian ? 21 : 17, back, depth),
      0.11,
      0.052
    );
  return grip(r);
}

const floorDepth = new WeakMap<BindPose, number>();
function parkDepth(b: BindPose) {
  const cached = floorDepth.get(b);
  if (cached) return cached;
  let low = 0.6,
    high = 1.2;
  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2;
    if (hingeLift(b, mid, false).handle.position.y > 0.3111) low = mid;
    else high = mid;
  }
  floorDepth.set(b, low);
  return low;
}

export function movementRig(b: BindPose, id: MovementId, t: number): Rig {
  const rise = (start: number, end: number) => smoothstep(t, start, end);
  const depth = rise(0.1, 0.46) - rise(0.56, 0.98);
  switch (id) {
    case "swing":
      return solveRig(b, swingSample(t).pose);
    case "squat": {
      const lean = depth * 24;
      return goblet(b, stance(b, depth * 32, depth * 72, lean, 0.22), lean);
    }
    case "split":
      return split(b, depth);
    case "march":
      return march(b, t);
    case "deadlift":
      return hingeLift(b, (1 - rise(0.1, 0.44) + rise(0.59, 0.99)) * parkDepth(b), false);
    case "rdl":
      return hingeLift(b, depth, true);
    case "curl": {
      const r = stance(b, 0, 0, 0, 0.16);
      for (const s of ["R", "L"] as const) arm(b, r, s, 17 + 3 * depth, 21 + 112 * depth, 0.135, 0.052);
      return grip(r);
    }
    case "row": {
      const r = stance(b, 8, 40, 54, 0.125);
      arm(b, r, "L", -19, -29, 0.205, 0.2);
      arm(b, r, "R", -82 * depth, 4 + 12 * depth, 0.29, 0.378);
      return grip(r, true);
    }
    case "press":
    case "push": {
      const dip = id === "push" ? rise(0, 0.22) - rise(0.22, 0.39) : 0;
      const extend = rise(id === "push" ? 0.3 : 0.12, 0.47) - rise(id === "push" ? 0.63 : 0.6, 0.98);
      const r = stance(b, 16 * dip, 19 * dip, 4 * dip, 0.18);
      arm(b, r, "L", 4, 8, 0.24, 0.29);
      arm(
        b,
        r,
        "R",
        lerp(42, 176, extend),
        lerp(172, 180, extend),
        0.235 + 0.104 * Math.sin(Math.PI * extend),
        lerp(0.17, 0.215, extend)
      );
      grip(r, true);
      // Keep the iron outside the forearm throughout the press, including
      // the lateral sweep of the elbow. The handle pivots in the palm.
      const downArm = delta(r.elbowR.position, r.handle.position).normalize();
      const outward = X.clone().negate().projectOnPlane(downArm).normalize();
      const up = downArm
        .clone()
        .multiplyScalar(-Math.cos(49 * rad))
        .addScaledVector(outward, -Math.sin(49 * rad));
      const bar = downArm.clone().cross(outward).normalize();
      r.handle.rotation.setFromRotationMatrix(new Matrix4().makeBasis(bar, up, bar.clone().cross(up)));
      return r;
    }
  }
}

export function jointSample(movement: Movement, rig: Rig, progress: number) {
  const id = movement.id;
  const arm = ["row", "press", "push", "curl"].includes(id);
  const squat = id === "squat" || id === "split";
  const side = id === "march" && progress < 0.5 ? "L" : "R";
  const joints: (keyof BindPose)[] = arm
    ? ["shoulderR", "elbowR", "wristR"]
    : squat
      ? ["hipR", "kneeR", "ankleR"]
      : [`shoulder${side}`, `hip${side}`, `knee${side}`];
  const [a, b, c] = joints.map((name) => rig[name].position);
  // Lateral stance width and shoulder breadth can add 20–30° even
  // standing tall. For legs, measure the sagittal projection of the
  // trunk/thigh/shin. The arm can press outside that plane, so use 3D.
  const proximal = a.clone().sub(b),
    distal = b.clone().sub(c);
  if (!arm) proximal.x = distal.x = 0;
  const angle = proximal.angleTo(distal);
  return {
    points: [a, b, c],
    angle: Math.round(MathUtils.radToDeg(angle)),
    joint: arm ? "Elbow" : squat ? "Knee" : "Hip"
  };
}
