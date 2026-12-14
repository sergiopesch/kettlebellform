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
  height: number,
  side: "right" | "left" = "right"
) {
  const { landmarks: points, poseCount, sourceTimestamp: time } = frame;
  if (!points || poseCount !== 1 || !(width > 0 && height > 0) || !Number.isFinite(time)) return null;
  const pixel = (idx: number) => {
    const p = points[idx];
    return p && p.visibility >= 0.55 && p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99
      ? { x: p.x * width, y: p.y * height }
      : null;
  };
  const near = id === "march" ? "right" : side;
  const shoulder = pixel(POSE[`${near}Shoulder`]),
    hip = pixel(POSE[`${near}Hip`]),
    knee = pixel(POSE[`${near}Knee`]),
    ankle = pixel(POSE[`${near}Ankle`]);
  const far = pixel(near === "right" ? POSE.leftShoulder : POSE.rightShoulder);
  const trace = (...joints: Pixel[]) => joints.map((p) => [p.x / width, p.y / height] as const);
  if (!shoulder || !hip || !knee || !ankle) return null;
  const scale = distance(shoulder, hip);
  if (
    scale < 0.105 * height ||
    distance(knee, ankle) < 0.2 * scale ||
    distance(hip, knee) < (id === "march" ? 0.04 : 0.2) * scale
  )
    return null;
  const base = {
    time,
    lean: Math.atan2(Math.abs(shoulder.x - hip.x), hip.y - shoulder.y) * degrees,
    hip: bend(shoulder, hip, knee),
    knee: bend(hip, knee, ankle)
  };
  if (id === "march") {
    const other = pixel(POSE.leftAnkle),
      leftKnee = pixel(POSE.leftKnee),
      leftHip = pixel(POSE.leftHip);
    if (!far || !other || !leftKnee || !leftHip || Math.abs(far.x - shoulder.x) < 0.42 * scale) return null;
    return {
      ...base,
      elbow: 0,
      reach: 0,
      points: trace(ankle, knee, hip, shoulder, far, leftHip, leftKnee, other),
      step: (ankle.y - other.y) / scale,
      tilt: Math.asin(Math.abs(far.y - shoulder.y) / distance(far, shoulder)) * degrees
    };
  }
  if (far && Math.abs(far.x - shoulder.x) > 0.46 * scale) return null;
  const wrist = pixel(POSE[`${near}Wrist`]),
    elbow = pixel(POSE[`${near}Elbow`]);
  if (!wrist || !elbow || Math.min(distance(shoulder, elbow), distance(elbow, wrist)) < 0.12 * scale)
    return null;
  return {
    ...base,
    points: trace(ankle, knee, hip, shoulder, elbow, wrist),
    elbow: bend(shoulder, elbow, wrist),
    reach: (shoulder.y - wrist.y) / scale,
    step: 0,
    tilt: 0
  };
}
export type Observation = NonNullable<ReturnType<typeof observe>>;
type Signal = Exclude<keyof Observation, "time" | "points">;
export type Finding = { positive: boolean; cue: string; time: number };
const quantile = (frames: Observation[], key: Signal, q: number) => {
  const sorted = [...frames].sort((a, b) => a[key] - b[key]);
  return sorted[Math.round(q * (sorted.length - 1))];
};

export type Effort = { start: number; end: number; findings: Finding[] };

function assess(
  id: MovementId,
  cycle: Observation[],
  peak: Observation,
  end: Observation,
  drive: Observation[]
): Finding[] | null {
  const checks: Finding[] = [];
  function check(positive: boolean, at: Observation, yes: string, no: string) {
    checks.push({ positive, cue: positive ? yes : no, time: at.time });
  }
  const lean = quantile(cycle, "lean", 0.9);
  const squat = id === "squat" || id === "split",
    press = id === "press" || id === "push",
    pull = id === "row" || id === "curl";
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
    drive = drive.filter((o) => o.time >= peak.time - 1500);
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
    const backswing = drive.filter((o) => o.time >= peak.time - 1600);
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

// Two consecutive samples at each end filter single-frame spikes. Never
// carry evidence across a gap, or use another repetition's dip or hinge.
function sustained(frames: Observation[], from: number, predicate: (o: Observation) => boolean) {
  for (let i = from; i < frames.length - 1; i++) {
    if (predicate(frames[i]) && predicate(frames[i + 1])) return i;
  }
  return -1;
}

function marchPairs(frames: Observation[]) {
  const pairs: Effort[] = [];
  const rest = (o: Observation) => Math.abs(o.step) < 0.14;
  let from = frames.findIndex(rest);
  while (from >= 0) {
    const first = sustained(frames, from, (o) => Math.abs(o.step) > 0.2);
    if (first < 0) break;
    const other = sustained(frames, first + 2, (o) => o.step * Math.sign(frames[first].step) < -0.2);
    if (other < 0) break;
    const end = frames.findIndex((o, i) => i > other + 1 && rest(o));
    if (end < 0) break;
    const pair = frames.slice(from, end + 1);
    if (
      frames[other].time - frames[first].time >= 350 &&
      pair.length >= 9 &&
      frames[end].time - frames[from].time >= 950
    ) {
      const tilt = quantile(pair, "tilt", 0.9);
      const level = tilt.tilt < 11;
      pairs.push({
        start: frames[from].time,
        end: frames[end].time,
        findings: [
          { positive: true, cue: "Both feet took turns lifting.", time: frames[other].time },
          {
            positive: level,
            cue: level
              ? "Shoulders stayed close to level."
              : "Try a smaller step and keep your shoulders level.",
            time: tilt.time
          }
        ]
      });
    }
    from = end;
  }
  return pairs;
}

function efforts(id: MovementId, frames: Observation[]): Effort[] {
  if (frames.length < 9 || frames.at(-1)!.time - frames[0].time < 950) return [];
  if (id === "march") return marchPairs(frames);
  const key =
    id === "squat" || id === "split"
      ? "knee"
      : id === "push" || id === "press" || id === "swing"
        ? "reach"
        : id === "curl" || id === "row"
          ? "elbow"
          : "hip";
  const sign = id === "deadlift" ? -1 : 1;
  const value = (o: Observation) => sign * o[key];
  const ordered = frames.map(value).sort((a, b) => a - b);
  const low = ordered[1],
    range = ordered.at(-2)! - low;
  if (range < (key === "reach" ? 0.5 : 30)) return [];
  const rest = (o: Observation) => value(o) < low + 0.35 * range;
  const high = (o: Observation) => value(o) > low + 0.72 * range;
  const reps: Effort[] = [];
  let start = sustained(frames, 0, rest);
  while (start >= 0) {
    const top = sustained(frames, start + 2, high);
    if (top < 0) break;
    const returned = sustained(frames, top + 2, rest);
    if (returned < 0) break;
    let first = top;
    while (first > start && !rest(frames[first])) first--;
    // Include the lead-in for ballistic lifts, but skip time waiting in the rack.
    const lead = id === "swing" || id === "push" || id === "press" ? 1250 : 300;
    let begin = first;
    while (begin > start && frames[first].time - frames[begin - 1].time <= lead) begin--;
    let last = returned + 1;
    while (
      last + 1 < frames.length &&
      frames[last + 1].time - frames[returned].time <= 500 &&
      rest(frames[last + 1])
    )
      last++;
    const cycle = frames.slice(begin, last + 1);
    if (
      cycle.length >= 9 &&
      frames[last].time - frames[begin].time >= 950 &&
      frames[returned].time - frames[first].time >= 350
    ) {
      const peak = quantile(frames.slice(top, returned).filter(high), key, 0.5);
      const end = quantile(frames.slice(returned, last + 1), key, sign === 1 ? 0.2 : 0.8);
      const findings = assess(id, cycle, peak, end, frames.slice(begin, frames.indexOf(peak)));
      if (findings) reps.push({ start: frames[begin].time, end: frames[last].time, findings });
    }
    start = returned;
  }
  return reps;
}

export function reviewSet(id: MovementId, observations: (Observation | null)[]) {
  const reps: Effort[] = [];
  let current: Observation[] = [];
  for (const o of observations) {
    const last = current.at(-1);
    if (!o || (last && (o.time - last.time > 450 || o.time <= last.time))) {
      reps.push(...efforts(id, current));
      current = [];
    }
    if (o) current.push(o);
  }
  return reps.concat(efforts(id, current));
}
