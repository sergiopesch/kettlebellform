import type { AnalysisFrame } from "../types";
import { MAX_TRACKING_GAP_MS, MIN_FRAME_CONFIDENCE } from "./swingAnalyzer";
import { POSE } from "./landmarks";

export type Point = { x: number; y: number };
export type Phase = "Backswing" | "Drive" | "Finish" | "Return";
export type MotionSample = {
  time: number;
  phase: Phase;
  hip: number;
  knee: number;
  pose: Record<"ankle" | "knee" | "hip" | "shoulder" | "elbow" | "wrist" | "ear" | "toe", Point>;
};
export type Rep = { number: number; samples: MotionSample[] };

export function projectPose(frame: AnalysisFrame, aspect: number): MotionSample["pose"] {
  // Paired joint midpoints, in image-height units to preserve proportions.
  const pair = (a: number, b: number) => ({
    x: ((frame.landmarks[a].x + frame.landmarks[b].x) * aspect) / 2,
    y: (frame.landmarks[a].y + frame.landmarks[b].y) / 2
  });
  return {
    ankle: pair(POSE.leftAnkle, POSE.rightAnkle),
    knee: pair(POSE.leftKnee, POSE.rightKnee),
    hip: pair(POSE.leftHip, POSE.rightHip),
    shoulder: pair(POSE.leftShoulder, POSE.rightShoulder),
    elbow: pair(POSE.leftElbow, POSE.rightElbow),
    wrist: pair(POSE.leftWrist, POSE.rightWrist),
    ear: pair(POSE.leftEar, POSE.rightEar),
    toe: pair(POSE.leftFootIndex, POSE.rightFootIndex)
  };
}

type Observation = Pick<AnalysisFrame, "assessmentStatus" | "attemptStart" | "repCount" | "confidence"> & {
  phase?: AnalysisFrame["phase"];
};

// The counter changes on the first finish. Require the same attempt to own
// the earlier samples, even when a retry has the same counter as its predecessor.
// Clips retain all observations. Live replay stores only compact pose samples.
export class RepSequence<T> {
  private pending?: { start: number; number: number; phase: Phase; samples: T[] };
  private time = -Infinity;

  constructor(private readonly minInterval = 0) {}

  push(frame: Observation, time: number, collect: (phase: Phase) => T | null) {
    const { attemptStart, repCount } = frame;
    if (
      attemptStart == null || !Number.isFinite(attemptStart) || attemptStart < 0 ||
      !Number.isFinite(time) || time < attemptStart || time <= this.time ||
      !Number.isSafeInteger(repCount) || repCount < 0 ||
      frame.assessmentStatus !== "assessed" ||
      !Number.isFinite(frame.confidence) || frame.confidence < MIN_FRAME_CONFIDENCE ||
      !frame.phase || frame.phase === "waiting"
    ) return null;

    const phase = frame.phase === "backswing" ? "Backswing" : frame.phase === "drive" ? "Drive" : "Finish";
    const number = phase === "Finish" ? repCount : repCount + 1;
    if (attemptStart !== this.pending?.start || number !== this.pending.number) {
      this.pending = undefined;
      if (phase !== "Backswing" || attemptStart <= this.time) return null;
    } else {
      const previous = this.pending.phase;
      const advances = (previous === "Backswing" && phase === "Drive") ||
        (previous === "Drive" && phase === "Finish");
      if (time - this.time > MAX_TRACKING_GAP_MS || (phase !== previous && !advances)) {
        this.pending = undefined;
        return null;
      }
      if (!advances && time - this.time < this.minInterval) return null;
    }
    const sample = collect(phase);
    if (sample === null) return null;
    const samples = this.pending?.samples ?? [];
    samples.push(sample);
    this.pending = { start: attemptStart, number, phase, samples };
    this.time = time;
    return phase === "Finish" ? { number, samples: samples.slice() } : null;
  }
}

// One attempt plus the last eight complete traces. No pixels, face mesh,
// world landmarks, or analysis objects are held in the live buffer.
export class RepRecorder {
  private sequence = new RepSequence<MotionSample>(40);
  private completed: Rep[] = [];

  snapshot() {
    return this.completed;
  }

  record(frame: AnalysisFrame, time: number, aspect: number) {
    const rep = this.sequence.push(frame, time, (phase) => {
      if (!Number.isFinite(aspect) || aspect <= 0 || frame.landmarks.length < 33) return null;
      const { hipFlexionDelta: hip, kneeFlexionDelta: knee } = frame.metrics;
      const pose = projectPose(frame, aspect);
      if (!Number.isFinite(hip) || !Number.isFinite(knee) ||
          !Object.values(pose).every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))) return null;
      return { time, phase, hip, knee, pose };
    });
    if (rep) this.completed = [...this.completed.filter((item) => item.number !== rep.number).slice(-7), rep];
  }
}

export function nearestSample(samples: MotionSample[], time: number) {
  return samples.reduce((best, sample) =>
    Math.abs(sample.time - time) < Math.abs(best.time - time) ? sample : best
  );
}

export function consecutive(a: MotionSample, b: MotionSample) {
  const elapsed = b.time - a.time;
  return a.phase === b.phase && elapsed > 0 && elapsed <= MAX_TRACKING_GAP_MS;
}

// A phase split by a gap, a duplicate frame or another phase cannot be
// compared as if it were one continuous movement.
function phaseSegments(rep: Rep) {
  const segments = new Map<Phase, MotionSample[] | null>();
  for (const [index, sample] of rep.samples.entries()) {
    const segment = segments.get(sample.phase);
    if (!Number.isFinite(sample.time) || (segment && !consecutive(rep.samples[index - 1], sample))) {
      segments.set(sample.phase, null);
    } else if (segment === undefined) {
      segments.set(sample.phase, [sample]);
    } else {
      segment?.push(sample);
    }
  }
  return segments;
}

export type PhaseAlignment = { samples: MotionSample[]; time: number; comparable: boolean };

export function alignPhases(rep: Rep, other: Rep) {
  const source = phaseSegments(rep);
  const target = phaseSegments(other);
  return (sample: MotionSample): PhaseAlignment | null => {
    const from = source.get(sample.phase);
    const to = target.get(sample.phase);
    if (!from || !to) return null;
    const span = from.at(-1)!.time - from[0].time;
    const progress = span ? (sample.time - from[0].time) / span : 0;
    if (!Number.isFinite(progress) || progress < 0 || progress > 1) return null;
    return {
      samples: to,
      time: to[0].time + progress * (to.at(-1)!.time - to[0].time),
      // A single captured instant has no measured phase duration.
      comparable: (from.length === 1) === (to.length === 1)
    };
  };
}

// Changing reps always selects a real sample suitable for seeking the source.
export function matchPhase(sample: MotionSample, rep: Rep, other: Rep) {
  const match = alignPhases(rep, other)(sample);
  return match ? nearestSample(match.samples, match.time) : null;
}
