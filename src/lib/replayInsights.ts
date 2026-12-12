import { alignPhases, consecutive, type MotionSample, type PhaseAlignment, type Rep } from "./repReview";

type Gap = { sample: MotionSample; metric: "hip" | "knee"; degrees: number };
type ComparisonSample = MotionSample & { interpolated?: true };

// Only the comparison trace can be interpolated. Keep its pose and bend
// estimates at the same instant, without manufacturing source video frames.
function comparisonAt(match: PhaseAlignment | null): ComparisonSample | null {
  if (!match?.comparable) return null;
  const { samples, time } = match;
  // Preserve exact matches despite floating-point rounding during rescaling.
  const epsilon = 8 * Number.EPSILON * Math.max(1, Math.abs(time));
  const index = samples.findIndex((sample) => sample.time >= time - epsilon);
  const right = samples[index];
  if (!right) return null;
  if (Math.abs(right.time - time) <= epsilon) return right;
  if (!index) return null;
  const left = samples[index - 1];
  const fraction = (time - left.time) / (right.time - left.time);
  const mix = (a: number, b: number) => a + (b - a) * fraction;
  const pose = { ...left.pose };
  for (const joint of Object.keys(pose) as (keyof MotionSample["pose"])[]) {
    const a = left.pose[joint];
    const b = right.pose[joint];
    pose[joint] = { x: mix(a.x, b.x), y: mix(a.y, b.y) };
  }
  return {
    time, phase: left.phase, pose, interpolated: true,
    hip: mix(left.hip, right.hip),
    knee: mix(left.knee, right.knee)
  };
}

export function compareBend(rep: Rep, other: Rep) {
  const align = alignPhases(rep, other);
  const matched = rep.samples.map((sample) => comparisonAt(align(sample)));
  let largest: Gap | undefined;
  for (const [i, sample] of rep.samples.entries()) {
    const target = matched[i];
    if (!target) continue;
    for (const metric of ["hip", "knee"] as const) {
      const degrees = Math.abs(sample[metric] - target[metric]);
      // A jump should reveal a visible difference on the whole-degree readouts.
      if (!Number.isFinite(degrees) || degrees < 0.5 ||
          Math.round(sample[metric]) === Math.round(target[metric])) continue;
      if (!largest || degrees > largest.degrees) {
        largest = { sample, metric, degrees };
      }
    }
  }
  return { matched, largest };
}

export function phaseWindow(rep: Rep, sample: MotionSample) {
  let start = rep.samples.findIndex((item) => item.time === sample.time && item.phase === sample.phase);
  if (start < 0) return { start: sample.time, end: sample.time };
  let end = start;
  while (start > 0 && consecutive(rep.samples[start - 1], rep.samples[start])) start--;
  while (end + 1 < rep.samples.length && consecutive(rep.samples[end], rep.samples[end + 1])) end++;
  return { start: rep.samples[start].time, end: rep.samples[end].time };
}
