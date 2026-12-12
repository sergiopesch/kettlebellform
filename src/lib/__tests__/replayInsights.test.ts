import { describe, expect, it } from "vitest";
import { matchPhase, type MotionSample, type Phase } from "../repReview";
import { compareBend, phaseWindow } from "../replayInsights";
import { examples } from "../swingExample";

function sample(time: number, hip: number, phase: Phase = "Drive"): MotionSample {
  return {
    time, hip, phase, knee: hip / 2,
    pose: { ...examples[0].samples[0].pose, wrist: { x: hip / 100, y: 1 - hip / 100 } }
  };
}

describe("comparison time alignment", () => {
  const first = { number: 1, samples: [sample(1000, 80), sample(1060, 62), sample(1200, 20)] };
  const second = { number: 2, samples: [sample(3100, 80), sample(3220, 56), sample(3400, 20)] };

  it("avoids false bend differences from timing and unequal sampling intervals", () => {
    const { matched, largest } = compareBend(first, second);
    expect(largest).toBeUndefined();
    expect(compareBend(second, first).largest).toBeUndefined();
    expect(matched[1]).toMatchObject({ time: 3190, phase: "Drive", hip: 62, knee: 31, interpolated: true });
    expect(matched[1]?.pose.wrist.x).toBeCloseTo(0.62);
    expect(matched[1]?.pose.wrist.y).toBeCloseTo(0.38);
    expect(matched[0]).toBe(second.samples[0]);
    expect(matched[2]).toBe(second.samples[2]);
    // Switching to a different recorded rep must still seek an actual frame.
    expect(matchPhase(first.samples[1], first, second)).toBe(second.samples[1]);
  });

  it("anchors a measured difference to an original source frame", () => {
    const source = { number: 1, samples: [first.samples[0], sample(1060, 66), first.samples[2]] };
    const { largest } = compareBend(source, second);
    expect(largest?.sample).toBe(source.samples[1]);
    expect(largest).toMatchObject({ metric: "hip", degrees: 4 });
  });

  it("does not advertise a jump between identical whole-degree readouts", () => {
    const a = { number: 1, samples: [sample(0, 39.6)] };
    const b = { number: 2, samples: [sample(200, 40.4)] };
    expect(compareBend(a, b).largest).toBeUndefined();
  });

  it("never stretches one instant of a phase across a measured interval", () => {
    const one = { number: 3, samples: [sample(7200, 45)] };
    expect(compareBend(first, one)).toEqual({ matched: [null, null, null], largest: undefined });
    expect(compareBend(one, first).matched).toEqual([null]);
    expect(matchPhase(first.samples[0], first, one)).toBe(one.samples[0]);
    expect(compareBend(one, one).matched[0]).toBe(one.samples[0]);
  });

  it.each([
    [sample(0, 70), sample(0, 50)],
    [sample(0, 70), sample(351, 50)],
    [sample(0, 70), sample(80, 5, "Finish"), sample(140, 50)]
  ])("skips timing breaks and limits loops to the contiguous phase", (...samples) => {
    const broken = { number: 2, samples };
    expect(compareBend(first, broken).largest).toBeUndefined();
    expect(compareBend(first, broken).matched).toEqual([null, null, null]);
    expect(phaseWindow(broken, samples[0])).toEqual({ start: 0, end: 0 });
  });
});
