import { Matrix4, Quaternion, Vector3, MathUtils } from "three";
import { aim, solveRig, type BindPose, type Rig } from "./athleteRig";
import { swingSample } from "./swingExample";
import type { Movement, MovementId } from "./movements";

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const rad = Math.PI / 180;
const pitch = (a: number) => new Quaternion().setFromAxisAngle(X, a * rad);
const yaw = (a: number) => new Quaternion().setFromAxisAngle(Y, a * rad);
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

function arm(b: BindPose, r: Rig, s: Side, upper: number, lower: number, elbowX: number, wristX: number) {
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
    rotation: pitch(-lower)
  };
}
// Grip-axis offset from the wrist, in metres, shared by the two models.
// See the curled finger chains in scripts/build-atlas.py.
const gripOffset = new Vector3(0, -0.088, -0.027);

function palm(r: Rig, s: Side) {
  const w = r[`wrist${s}`];
  return along(w.position, gripOffset.clone(), w.rotation);
}

function grip(r: Rig) {
  r.handle = {
    position: palm(r, "R").lerp(palm(r, "L"), 0.5),
    rotation: new Quaternion()
  };
  return r;
}

// The curled hand encloses a cylinder along its local X axis. Turn that
// axis with the handle, keeping the hand aligned to the forearm instead
// of rotating the knuckles through the iron.
function carry(r: Rig) {
  const forearm = delta(r.wristR.position, r.elbowR.position);
  const incline = Math.atan2(forearm.x, -forearm.y);
  const bar = yaw(-90);
  r.wristR.rotation = roll(incline / rad).multiply(bar);
  r.handle = { position: palm(r, "R"), rotation: bar };
  return r;
}

// Brace the free fist on the front of the thigh, just above the knee.
// Solve both projected arm lengths for this target on each model. The
// fixed grip extends beyond the wrist and sits behind the knuckle line.
function braceRow(b: BindPose, r: Rig) {
  const knee = r.kneeL.position;
  const thigh = delta(r.hipL.position, knee);
  const normal = new Vector3(0, -thigh.z, thigh.y).normalize();
  const target = knee.clone().addScaledVector(thigh, 0.25).addScaledVector(normal, 0.102);
  const shoulder = r.shoulderL.position;
  const elbowX = 0.238;
  const u = Math.sqrt(b.elbowL.distanceToSquared(b.shoulderL) - (elbowX - shoulder.x) ** 2);
  const lower = Math.sqrt(b.wristL.distanceToSquared(b.elbowL) - (elbowX - target.x) ** 2);
  const v = Math.hypot(lower - gripOffset.y, gripOffset.z);
  const reach = delta(target, shoulder);
  const d = Math.hypot(reach.y, reach.z);
  const a = Math.atan2(reach.z, -reach.y);
  const angle = (l: number, opposite: number) =>
    Math.acos(MathUtils.clamp((l * l + d * d - opposite * opposite) / (2 * l * d), -1, 1));
  arm(
    b,
    r,
    "L",
    (a - angle(u, v)) / rad,
    (a + angle(v, u) + Math.atan2(-gripOffset.z, lower - gripOffset.y)) / rad,
    elbowX,
    target.x
  );
}

function goblet(b: BindPose, r: Rig, lean: number) {
  const tilt = lean - 20;
  // Centre and tangent fitted to the section of each curved horn inside
  // the fingers. The tilted bell stays in the same frame as the chest.
  const hornWidth = 0.1125;
  const hornDrop = 0.0645;
  for (const s of ["R", "L"] as const) {
    const sign = s === "L" ? 1 : -1;
    const hand = pitch(tilt)
      .multiply(roll(-sign * 14))
      .multiply(pitch(-90))
      .multiply(yaw(sign * 90))
      .multiply(pitch(7));
    const reach = gripOffset.clone().applyQuaternion(hand);
    arm(b, r, s, 4 - lean, 133 - lean, 0.188, hornWidth - sign * reach.x);
    r[`wrist${s}`].rotation = hand;
  }
  grip(r);
  r.handle.rotation = pitch(tilt);
  r.handle.position.add(new Vector3(0, hornDrop, 0).applyQuaternion(r.handle.rotation));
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
  return carry(r);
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

// A cubic stroke stops with zero speed but nonzero acceleration. Blend
// the first and last part of the stroke into the neighbouring holds.
// Times are fractions of a rep. The quintic Hermite segment matches
// position, velocity and acceleration at both ends, even on a direct seek.
function release(elapsed: number, duration: number, run: number, pad: number, initialAcceleration = 0) {
  if (elapsed <= -pad) return 0;
  const x = run / duration;
  const span = run + pad;
  const scale = span / duration;
  // Cubic value and derivatives at the join, in the new segment's time.
  const end = x * x * (3 - 2 * x);
  const speed = scale * 6 * x * (1 - x);
  const acceleration = scale * scale * 6 * (1 - 2 * x);
  const u = (elapsed + pad) / span;
  const v = 1 - u;
  return (
    u ** 3 * (end * (1 + 3 * v + 6 * v * v) - speed * v * (1 + 3 * v) + 0.5 * acceleration * v * v) +
    0.5 * initialAcceleration * (u * span) ** 2 * v ** 3
  );
}

// Keep the original pace through the middle, including the illustrated
// poses. Borrow up to a few hundredths of a cycle from each hold.
function stroke(t: number, start: number, end: number, run = 0.034, lead = 0.01, tail = lead) {
  if (t < start + run) return release(t - start, end - start, run, lead);
  if (t > end - run) return 1 - release(end - t, end - start, run, tail);
  return smoothstep(t, start, end);
}

function legDrive(t: number) {
  // The push press reverses at the bottom of the dip without pausing.
  // Match the two strokes with the geometric mean of the magnitudes
  // of their cubic endpoint accelerations, 6 / duration².
  const dip = 0.22;
  const drive = 0.17;
  const shared = 6 / (dip * drive);
  if (t < 0.1) return release(t, dip, 0.1, 0);
  if (t <= 0.18) return smoothstep(t, 0, dip);
  if (t < dip) return 1 - release(dip - t, dip, 0.04, 0, shared);
  if (t < 0.26) return 1 - release(t - dip, drive, 0.04, 0, shared);
  return 1 - stroke(t, dip, 0.39, 0.04, 0.013);
}

// The cover is only 1% of a cycle past the start of the press. The
// lead solves release(.01, .17, .04, lead) = smoothstep(.31, .30, .47)
// so the paused cover and the moving example agree there too.
const pushLead = 0.00490086548113;

export function movementRig(b: BindPose, id: MovementId, t: number): Rig {
  const depth = stroke(t, 0.1, 0.46) - stroke(t, 0.56, 0.98);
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
      return hingeLift(b, (1 - stroke(t, 0.1, 0.44) + stroke(t, 0.59, 0.99)) * parkDepth(b), false);
    case "rdl":
      return hingeLift(b, depth, true);
    case "curl": {
      const r = stance(b, 0, 0, 0, 0.16);
      for (const s of ["R", "L"] as const) arm(b, r, s, 17 + 3 * depth, 21 + 112 * depth, 0.135, 0.052);
      return grip(r);
    }
    case "row": {
      const r = stance(b, 8, 40, 54, 0.125);
      braceRow(b, r);
      arm(b, r, "R", -82 * depth, 4 + 12 * depth, 0.29, 0.378);
      return carry(r);
    }
    case "press":
    case "push": {
      const dip = id === "push" ? legDrive(t) : 0;
      const extend =
        id === "push"
          ? stroke(t, 0.3, 0.47, 0.04, pushLead, 0.014) - stroke(t, 0.63, 0.98, 0.03)
          : stroke(t, 0.12, 0.47) - stroke(t, 0.6, 0.98);
      const r = stance(b, 16 * dip, 19 * dip, 4 * dip, 0.18);
      arm(b, r, "L", 4, 8, 0.24, 0.29);
      arm(
        b,
        r,
        "R",
        lerp(42, 176, extend),
        lerp(172, 180, extend),
        0.21 + 0.063 * Math.sin(Math.PI * extend),
        lerp(0.19, 0.205, extend) + 0.05 * Math.sin(Math.PI * extend)
      );
      // Both the grip and the bell pivot about the same bar axis. Set
      // their pitches independently in the forearm frame so the weight
      // stays outside the wrist as the elbow moves out and back in.
      const down = delta(r.elbowR.position, r.wristR.position).normalize();
      const outward = X.clone().negate().projectOnPlane(down).normalize();
      const bar = down.clone().cross(outward).normalize();
      const frame = new Matrix4().makeBasis(bar, down, outward);
      r.wristR.rotation.setFromRotationMatrix(frame).multiply(pitch(-16));
      r.handle = {
        position: palm(r, "R"),
        rotation: new Quaternion().setFromRotationMatrix(frame).multiply(pitch(-128))
      };
      return r;
    }
  }
}

export type JointFocus = { region: "shoulder" | "elbow" | "hip" | "knee"; side: Side };

export function jointSample(movement: Movement, rig: Rig, progress: number, focus?: JointFocus) {
  const id = movement.id;
  const side = focus?.side ?? (id === "march" && progress < 0.5 ? "L" : "R");
  const region =
    focus?.region ??
    (["row", "press", "push", "curl"].includes(id)
      ? "elbow"
      : id === "squat" || id === "split"
        ? "knee"
        : "hip");
  const shoulder = rig[`shoulder${side}`].position;
  const elbow = rig[`elbow${side}`].position;
  if (region === "shoulder") {
    // Upper arm elevation relative to the torso, across the shoulder complex.
    // Draw a parallel to the torso at the shoulder so trunk lean and shoulder
    // width don't create apparent elevation when the arm is at the side.
    const down = new Vector3(0, -0.25, 0).applyQuaternion(rig.torso.rotation);
    const angle = down.angleTo(delta(elbow, shoulder));
    return {
      points: [down.add(shoulder), shoulder, elbow],
      angle: Math.round(MathUtils.radToDeg(angle)),
      joint: "Arm"
    };
  }
  const hip = rig[`hip${side}`].position;
  const knee = rig[`knee${side}`].position;
  const [a, b, c] =
    region === "elbow"
      ? [shoulder, elbow, rig[`wrist${side}`].position]
      : region === "knee"
        ? [hip, knee, rig[`ankle${side}`].position]
        : [shoulder, hip, knee];
  // Lateral stance width and shoulder breadth can add 20–30° even
  // standing tall. For legs, measure the sagittal projection of the
  // trunk/thigh/shin. The arm can press outside that plane, so use 3D.
  const proximal = a.clone().sub(b),
    distal = b.clone().sub(c);
  if (region !== "elbow") proximal.x = distal.x = 0;
  const angle = proximal.angleTo(distal);
  return {
    points: [a, b, c],
    angle: Math.round(MathUtils.radToDeg(angle)),
    joint: region === "elbow" ? "Elbow" : region === "knee" ? "Knee" : "Hip"
  };
}
