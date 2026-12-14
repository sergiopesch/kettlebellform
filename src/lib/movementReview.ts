import { POSE } from "./landmarks";
import type { MovementId } from "./movements";
import type { PoseWorkerResultMessage } from "../workers/poseProtocol";

type Pixel = { x: number; y: number };
const distance = (a: Pixel, b: Pixel) => Math.hypot(a.x - b.x, a.y - b.y);
const degrees = 180 / Math.PI;
function bend(a: Pixel, b: Pixel, c: Pixel) {
  const dot = (a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y);
  return 180 - Math.acos(Math.min(1, Math.max(-1, dot / (distance(a, b) * distance(c, b))))) * degrees;
}

// Image-plane angles only. Using normalized x/y directly distorts every non-square frame.
export function observe(
  id: MovementId,
  frame: Pick<PoseWorkerResultMessage, "landmarks" | "poseCount" | "sourceTimestamp">,
  width: number,
  height: number
) {
  const { landmarks: points, poseCount, sourceTimestamp: time } = frame;
  if (!points || poseCount !== 1 || !(width > 0 && height > 0) || !Number.isFinite(time)) return null;
  const pixel = (idx: number) => {
    const p = points[idx];
    return p && p.visibility >= 0.55 && p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99
      ? { x: p.x * width, y: p.y * height }
      : null;
  };
  const shoulder = pixel(POSE.rightShoulder),
    hip = pixel(POSE.rightHip),
    knee = pixel(POSE.rightKnee),
    ankle = pixel(POSE.rightAnkle);
  const left = pixel(POSE.leftShoulder),
    other = pixel(POSE.leftAnkle);
  if (!shoulder || !hip || !knee || !ankle) return null;
  const scale = distance(shoulder, hip);
  if (scale < 0.105 * height || Math.min(distance(hip, knee), distance(knee, ankle)) < 0.2 * scale)
    return null;
  const base = {
    time,
    lean: Math.atan2(Math.abs(shoulder.x - hip.x), hip.y - shoulder.y) * degrees,
    hip: bend(shoulder, hip, knee),
    knee: bend(hip, knee, ankle)
  };
  if (id === "march") {
    if (!left || !other || Math.abs(left.x - shoulder.x) < 0.42 * scale) return null;
    return {
      ...base,
      elbow: 0,
      reach: 0,
      step: (ankle.y - other.y) / scale,
      tilt: Math.asin(Math.abs(left.y - shoulder.y) / distance(left, shoulder)) * degrees
    };
  }
  if (left && Math.abs(left.x - shoulder.x) > 0.46 * scale) return null;
  const wrist = pixel(POSE.rightWrist),
    elbow = pixel(POSE.rightElbow);
  if (!wrist || !elbow || Math.min(distance(shoulder, elbow), distance(elbow, wrist)) < 0.12 * scale)
    return null;
  return {
    ...base,
    elbow: bend(shoulder, elbow, wrist),
    reach: (shoulder.y - wrist.y) / scale,
    step: 0,
    tilt: 0
  };
}
export type Observation = NonNullable<ReturnType<typeof observe>>;
type Signal = Exclude<keyof Observation, "time">;
export type Finding = { positive: boolean; cue: string; time: number };
const quantile = (frames: Observation[], key: Signal, q: number) => {
  const sorted = [...frames].sort((a, b) => a[key] - b[key]);
  return sorted[Math.round(q * (sorted.length - 1))];
};

// Use a single uninterrupted effort and require a return on both sides of a
// sustained excursion. Ignore isolated tracking spikes and pauses before setup.
function assess(id: MovementId, frames: Observation[]): Finding[] | null {
  if (frames.length < 9 || frames.at(-1)!.time - frames[0].time < 950) return null;
  const checks: Finding[] = [];
  function check(positive: boolean, at: Observation, yes: string, no: string) {
    checks.push({ positive, cue: positive ? yes : no, time: at.time });
  }
  // Bound tails to two samples so walking into frame and standing still
  // before one rep do not crowd out the actual movement.
  const tail = Math.min(0.1, 1 / (frames.length - 1));
  const sample = (key: Signal, q: number) => quantile(frames, key, q === 0.1 ? tail : 1 - tail);
  if (id === "march") {
    const left = sample("step", 0.9),
      right = sample("step", 0.1);
    if (left.step < 0.2 || right.step > -0.2 || Math.abs(left.time - right.time) < 350) return null;
    const tilt = sample("tilt", 0.9);
    check(true, right, "Both feet took turns lifting.", "");
    check(
      tilt.tilt < 11,
      tilt,
      "Shoulders stayed close to level.",
      "Try a smaller step and keep your shoulders level."
    );
    return checks;
  }
  const squat = id === "squat" || id === "split",
    press = id === "press" || id === "push",
    pull = id === "row" || id === "curl";
  const key = squat ? "knee" : press || id === "swing" ? "reach" : pull ? "elbow" : "hip";
  const range = sample(key, 0.9)[key] - sample(key, 0.1)[key];
  if (range < (press || id === "swing" ? 0.5 : 30)) return null;
  // The deadlift starts bent over the bell, so extension is its peak.
  const sign = id === "deadlift" ? -1 : 1;
  const value = (o: Observation) => sign * o[key];
  const low = value(sample(key, sign === 1 ? 0.1 : 0.9));
  const rest = (o: Observation) => value(o) < low + 0.35 * range;
  const high = (o: Observation) => value(o) > low + 0.72 * range;
  const start = frames.findIndex(rest);
  const top = frames.findIndex((o, i) => i > start && high(o) && frames[i + 1] && high(frames[i + 1]));
  if (top < 0) return null;
  const returned = frames.findIndex((o, i) => i > top && rest(o) && frames[i + 1] && rest(frames[i + 1]));
  if (returned < 0) return null;
  let first = top;
  while (first > start && !rest(frames[first])) first--;
  const cycle = frames.slice(Math.max(start, first - 2), returned + 2);
  if (cycle.length < 7 || cycle.at(-1)!.time - cycle[0].time < 550) return null;
  const peak = quantile(cycle.filter(high), key, 0.5);
  // Wait for the return to settle. A threshold crossing is often still mid-rise.
  const recovery = frames.slice(returned).filter((o) => o.time <= frames[returned].time + 500 && rest(o));
  const end = quantile(recovery, key, sign === 1 ? 0.2 : 0.8);
  const lean = quantile(cycle, "lean", 0.9);
  if (squat) {
    if (peak.knee < 45 || peak.hip < 25 || peak.reach < -0.85) return null;
    check(
      peak.lean < 48,
      peak,
      "Torso stayed relatively upright at depth.",
      "Keep the bell close and try a more upright descent."
    );
    check(
      end.knee < (id === "split" ? 45 : 22),
      end,
      "The working leg straightened on the way up.",
      "Complete the rise before starting another descent."
    );
  } else if (press) {
    if (peak.reach < 0.56) return null;
    const drive = frames.slice(start, frames.indexOf(peak)).filter((o) => o.time >= peak.time - 1500);
    if (drive.length < 3) return null;
    const dip = quantile(drive, "knee", 0.9);
    const still = quantile(cycle, "knee", 0.1);
    if (id === "press")
      check(
        dip.knee - still.knee < 15,
        dip,
        "Knees stayed steady on the press.",
        "Keep your legs quiet during the strict press."
      );
    else
      check(
        dip.knee - still.knee >= 15 && peak.knee < 22,
        dip,
        "A knee dip preceded a tall reach.",
        "Dip first, then extend through the legs before finishing overhead."
      );
    check(
      peak.elbow < 24,
      peak,
      "The elbow reached a long overhead position.",
      "Try a lighter load and reach tall within a comfortable range."
    );
  } else if (pull) {
    const steady = quantile(cycle, "lean", 0.1);
    if (id === "row" ? steady.lean < 22 : steady.lean > 25) return null;
    check(
      lean.lean - steady.lean < 16,
      lean,
      id === "row" ? "Your hinge stayed steady." : "Your torso stayed steady.",
      "Reduce the load and keep your torso still."
    );
    check(
      end.elbow < 28,
      end,
      "The arm lengthened on the return.",
      "Lower slowly toward a comfortable long-arm position."
    );
  } else if (id === "swing") {
    const backswing = frames.slice(start, top).filter((o) => o.time >= frames[top].time - 1600);
    if (backswing.length < 3) return null;
    const hinge = quantile(backswing, "hip", 0.9);
    if (peak.reach < -0.52 || hinge.hip < 35) return null;
    check(
      peak.lean < 18 && peak.knee < 20,
      peak,
      "You stood tall as the hands rose.",
      "Finish the hip drive as the hands rise."
    );
    check(
      hinge.hip > hinge.knee + 12,
      hinge,
      "The backswing showed a hip-led hinge.",
      "Send your hips back as the bell returns."
    );
  } else {
    const bottom = id === "deadlift" ? end : peak,
      top = id === "deadlift" ? peak : end;
    if (bottom.lean < 22 || bottom.reach > -0.6) return null;
    check(
      top.lean < 16 && top.knee < 22,
      top,
      "You returned to a tall stance.",
      "Finish tall with shoulders over hips."
    );
    if (id === "rdl")
      check(
        bottom.knee < 48 && bottom.knee < bottom.hip,
        bottom,
        "The hips bent more than the knees.",
        "Keep a soft knee bend as the hips travel back."
      );
    else
      check(
        bottom.elbow < 24,
        bottom,
        "Your arm stayed long near the floor.",
        "Keep your arms long as you lower the bell."
      );
  }
  return checks;
}

export function reviewMotion(id: MovementId, observations: (Observation | null)[]) {
  const runs: Observation[][] = [];
  let current: Observation[] = [];
  for (const o of observations) {
    const last = current.at(-1);
    if (!o || (last && (o.time - last.time > 450 || o.time <= last.time))) current = [];
    if (!o) continue;
    if (!current.length) runs.push(current);
    current.push(o);
  }
  for (const run of runs.sort((a, b) => b.length - a.length)) {
    const result = assess(id, run);
    if (result) return result;
  }
  return null;
}
