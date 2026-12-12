import { RepRecorder, matchPhase } from "../repReview";
import { describe, expect, it } from "vitest";
import type { Landmark, NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { CoachSettings, PoseFrame } from "../../types";
import { POSE } from "../landmarks";
import { createCalibrationProfile, singleWristPreview, SwingAnalyzer } from "../swingAnalyzer";

const settings: CoachSettings = {
  heightCm: 178,
  bellKg: 16,
  experience: "trained",
  goal: "technique",
  sideView: true
};

type FrameOptions = {
  hipAngle?: number;
  kneeAngle?: number;
  visibility?: number;
  wristVisibility?: number;
  wristY?: number;
  wristZ?: number;
};

function makeFrame(timestamp: number, options: FrameOptions = {}): PoseFrame {
  const hipAngle = options.hipAngle ?? 168;
  const kneeAngle = options.kneeAngle ?? 174;
  const visibility = options.visibility ?? 1;
  const wristVisibility = options.wristVisibility ?? visibility;
  const wristY = options.wristY ?? 0.65;
  const wristZ = options.wristZ ?? 0;
  const landmarks: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility
  }));
  const worldLandmarks: Landmark[] = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    visibility
  }));

  const setImage = (index: number, x: number, y: number, z = 0, pointVisibility = visibility) => {
    landmarks[index] = { x, y, z, visibility: pointVisibility };
  };
  const setWorld = (index: number, x: number, y: number, z = 0, pointVisibility = visibility) => {
    worldLandmarks[index] = { x, y, z, visibility: pointVisibility };
  };

  setImage(POSE.leftEar, 0.49, 0.1);
  setImage(POSE.rightEar, 0.51, 0.1);
  setImage(POSE.leftShoulder, 0.49, 0.25);
  setImage(POSE.rightShoulder, 0.51, 0.25);
  setImage(POSE.leftHip, 0.49, 0.55);
  setImage(POSE.rightHip, 0.51, 0.55);
  setImage(POSE.leftKnee, 0.49, 0.72);
  setImage(POSE.rightKnee, 0.51, 0.72);
  setImage(POSE.leftAnkle, 0.49, 0.9);
  setImage(POSE.rightAnkle, 0.51, 0.9);
  setImage(POSE.leftWrist, 0.49, wristY, 0, wristVisibility);
  setImage(POSE.rightWrist, 0.51, wristY, 0, wristVisibility);

  const hipRadians = (hipAngle * Math.PI) / 180;
  const shoulderOffsetX = Math.sin(hipRadians);
  const shoulderOffsetY = Math.cos(hipRadians);
  const kneeRadians = (kneeAngle * Math.PI) / 180;
  const ankleOffsetX = Math.sin(kneeRadians);
  const ankleOffsetY = -Math.cos(kneeRadians);

  setWorld(POSE.leftHip, -0.02, 0);
  setWorld(POSE.rightHip, 0.02, 0);
  setWorld(POSE.leftKnee, -0.02, 1);
  setWorld(POSE.rightKnee, 0.02, 1);
  setWorld(POSE.leftAnkle, -0.02 + ankleOffsetX, 1 + ankleOffsetY);
  setWorld(POSE.rightAnkle, 0.02 + ankleOffsetX, 1 + ankleOffsetY);
  setWorld(POSE.leftShoulder, -0.02 + shoulderOffsetX, shoulderOffsetY);
  setWorld(POSE.rightShoulder, 0.02 + shoulderOffsetX, shoulderOffsetY);
  setWorld(POSE.leftEar, -0.02 + shoulderOffsetX, shoulderOffsetY - 0.25);
  setWorld(POSE.rightEar, 0.02 + shoulderOffsetX, shoulderOffsetY - 0.25);
  setWorld(POSE.leftWrist, -0.02, wristY, wristZ, wristVisibility);
  setWorld(POSE.rightWrist, 0.02, wristY, wristZ, wristVisibility);

  return { timestamp, landmarks, worldLandmarks };
}

function makeCalibrationFrames(
  count: number,
  intervalMs: number,
  optionsAt: (index: number) => FrameOptions = () => ({})
): PoseFrame[] {
  return Array.from({ length: count }, (_, index) => makeFrame(index * intervalMs, optionsAt(index)));
}

function runValidRep(analyzer: SwingAnalyzer, startAt = 1000, finishWristY = 0.3, bellKg = settings.bellKg) {
  analyzer.update(makeFrame(startAt, { hipAngle: 168, kneeAngle: 174, wristY: 0.65 }), settings);
  analyzer.update(makeFrame(startAt + 100, { hipAngle: 150, kneeAngle: 160, wristY: 0.65 }), settings);
  const backswing = analyzer.update(
    makeFrame(startAt + 200, { hipAngle: 120, kneeAngle: 150, wristY: 0.65 }),
    settings
  );
  const drive = analyzer.update(
    makeFrame(startAt + 300, { hipAngle: 145, kneeAngle: 150, wristY: 0.5 }),
    settings
  );
  const top = analyzer.update(
    makeFrame(startAt + 400, { hipAngle: 168, kneeAngle: 174, wristY: finishWristY }),
    { ...settings, bellKg }
  );
  return { backswing, drive, top };
}

describe("createCalibrationProfile", () => {
  it("accepts enough stable upright samples spanning the minimum time", () => {
    const profile = createCalibrationProfile(makeCalibrationFrames(36, 50));

    expect(profile).not.toBeNull();
    expect(profile?.sampleCount).toBe(36);
    expect(profile?.uprightHipAngle).toBeCloseTo(168, 3);
    expect(profile?.uprightKneeAngle).toBeCloseTo(174, 3);
    expect(profile?.jitter).toBeLessThan(0.001);
  });

  it("rejects too few samples or an inadequate time span", () => {
    expect(createCalibrationProfile(makeCalibrationFrames(29, 100))).toBeNull();
    expect(createCalibrationProfile(makeCalibrationFrames(36, 20))).toBeNull();
  });

  it("rejects a stable but bent calibration posture", () => {
    const frames = makeCalibrationFrames(36, 50, () => ({ hipAngle: 120, kneeAngle: 174 }));

    expect(createCalibrationProfile(frames)).toBeNull();
  });

  it("rejects unstable upright samples", () => {
    const frames = makeCalibrationFrames(36, 50, (index) => ({
      hipAngle: index % 2 === 0 ? 152 : 178,
      kneeAngle: index % 2 === 0 ? 158 : 178
    }));

    expect(createCalibrationProfile(frames)).toBeNull();
  });

  it("rejects one obscured leg even when the mean visibility is high", () => {
    const frames = makeCalibrationFrames(36, 50);
    for (const frame of frames) frame.landmarks[POSE.rightKnee].visibility = 0.1;
    expect(createCalibrationProfile(frames)).toBeNull();
  });

  it("cannot average away opposite fluctuations in left and right hip angles", () => {
    const frames = makeCalibrationFrames(36, 50, (i) => ({ hipAngle: i % 2 ? 162 : 174 }));
    frames.forEach((frame, i) => {
      const right = makeFrame(frame.timestamp, { hipAngle: i % 2 ? 174 : 162 });
      frame.worldLandmarks[POSE.rightShoulder] = right.worldLandmarks[POSE.rightShoulder];
    });
    expect(createCalibrationProfile(frames)).toBeNull();
  });

  it("does not join two short calibration bursts across missing or reordered observations", () => {
    const frames = makeCalibrationFrames(48, 50);
    frames[20].timestamp = frames[19].timestamp;
    frames[20].landmarks[POSE.leftAnkle].visibility = 0;
    expect(createCalibrationProfile(frames)).toBeNull();
    const interrupted = makeCalibrationFrames(48, 50);
    for (const frame of interrupted.slice(20, 28)) frame.landmarks[POSE.leftAnkle].visibility = 0;
    expect(createCalibrationProfile(interrupted)).toBeNull();
  });

  it("applies the upright lean gate in image units", () => {
    const frames = makeCalibrationFrames(36, 50);
    for (const frame of frames) {
      frame.landmarks[POSE.leftShoulder].x += 0.08;
      frame.landmarks[POSE.rightShoulder].x += 0.08;
    }
    expect(createCalibrationProfile(frames, 16 / 9)).toBeNull();
    expect(createCalibrationProfile(frames, 9 / 16)?.uprightTorsoLean).toBeCloseTo(
      Math.atan2(0.08 * 9 / 16, 0.3) * 180 / Math.PI, 6
    );
  });
});

describe("SwingAnalyzer measurements", () => {
  it.each([9 / 16, 1, 4 / 3, 16 / 9])("preserves angles and view quality at aspect %f", (aspect) => {
    const frame = makeFrame(0, { hipAngle: 60, kneeAngle: 65 });
    // Same image-height displacements in four independently normalized frames.
    frame.landmarks[POSE.leftShoulder].x = 0.5 + (0.06 - 0.12) / aspect;
    frame.landmarks[POSE.rightShoulder].x = 0.5 + (0.06 + 0.12) / aspect;
    const { metrics } = new SwingAnalyzer().update(frame, settings, null, aspect);
    expect(metrics.torsoLean).toBeCloseTo(Math.atan2(0.06, 0.3) * 180 / Math.PI, 6);
    expect(metrics.cameraQuality).toBeCloseTo(0.72 * (1 - 0.1 / 0.28) + 0.28, 6);
    expect(metrics.hipFlexionDelta).toBeCloseTo(108, 6);
    expect(metrics.kneeFlexionDelta).toBeCloseTo(109, 6);
  });

  it("uses actual source time for high-rate hip angular changes", () => {
    const analyzer = new SwingAnalyzer();
    analyzer.update(makeFrame(0), settings);
    const sample = analyzer.update(makeFrame(8, { hipAngle: 166 }), settings);
    expect(sample.metrics.repVelocity).toBeCloseTo(250, 6);
    expect(sample.assessmentStatus).toBe("unassessed");
  });

  it("interrupts an ordered attempt when one indispensable measurement fails", () => {
    const corruptions: ((frame: PoseFrame) => void)[] = [
      (frame) => { frame.landmarks[POSE.leftWrist].visibility = 0.4; },
      (frame) => { frame.landmarks[POSE.rightEar].visibility = 0.01; },
      (frame) => { frame.landmarks[POSE.leftAnkle].y = 1.03; },
      (frame) => { frame.landmarks[POSE.rightHip].visibility = 2; },
      (frame) => { frame.landmarks[POSE.rightKnee].z = Number.NaN; },
      (frame) => { frame.worldLandmarks[POSE.leftKnee] = frame.worldLandmarks[POSE.leftHip]; },
      (frame) => {
        frame.worldLandmarks[POSE.leftEar] = frame.worldLandmarks[POSE.leftShoulder];
        frame.worldLandmarks[POSE.rightEar] = frame.worldLandmarks[POSE.rightShoulder];
      },
      (frame) => { frame.landmarks[POSE.leftAnkle].y = frame.landmarks[POSE.rightAnkle].y = 0.25; }
    ];
    for (const corrupt of corruptions) {
      const analyzer = new SwingAnalyzer();
      analyzer.update(makeFrame(0), settings);
      analyzer.update(makeFrame(100, { hipAngle: 120 }), settings);
      const drive = makeFrame(200, { hipAngle: 145 });
      corrupt(drive);
      const result = analyzer.update(drive, settings);
      expect(result).toMatchObject({
        phase: "waiting", assessmentStatus: "unassessed", confidence: 0, feedback: [], jointRisks: []
      });
      expect(Object.values(result.metrics).every(Number.isFinite)).toBe(true);
      expect(analyzer.update(makeFrame(300, { wristY: 0.3 }), settings).repCount).toBe(0);
    }
  });

  it("withholds technique cues when only marginal camera evidence is available", () => {
    const analyzer = new SwingAnalyzer();
    analyzer.update(makeFrame(0), settings);
    const frame = makeFrame(100, { hipAngle: 120, kneeAngle: 110 });
    frame.landmarks[POSE.leftShoulder].x = 0.35;
    frame.landmarks[POSE.rightShoulder].x = 0.65;
    expect(analyzer.update(frame, settings).feedback.map(({ id }) => id)).toEqual(["camera"]);
    const weaker = { ...frame, timestamp: 200 };
    for (const landmark of weaker.landmarks) landmark.visibility = 0.58;
    expect(analyzer.update(weaker, settings)).toMatchObject({ assessmentStatus: "unassessed", feedback: [] });
  });

  it.each([
    [POSE.leftWrist, POSE.rightWrist],
    [POSE.rightWrist, POSE.leftWrist]
  ])("keeps an obscured wrist (%i) out of the evidence even when the live model can show a grip", (weak, clear) => {
    const analyzer = new SwingAnalyzer();
    analyzer.update(makeFrame(0), settings);
    const pose = makeFrame(100, { hipAngle: 120 });
    pose.landmarks[weak].visibility = 0.25;
    const observed = analyzer.update(pose, settings);
    const preview = singleWristPreview(observed);
    expect(preview?.landmarks[weak]).toEqual(pose.landmarks[clear]);
    expect(observed.landmarks[weak].visibility).toBe(0.25);
    expect(preview).toMatchObject({ assessmentStatus: "unassessed", feedback: [], repCount: 0, confidence: 0 });
    const hidden = analyzer.update(makeFrame(200, { wristVisibility: 0.3 }), settings);
    expect(singleWristPreview(hidden)).toBeNull();
    const offscreen = makeFrame(300, { wristVisibility: 0.9 });
    offscreen.landmarks[weak].visibility = 0.2;
    offscreen.landmarks[weak].x = -0.1;
    expect(singleWristPreview(analyzer.update(offscreen, settings))).toBeNull();
  });
});

describe("SwingAnalyzer tracking continuity", () => {
  it("returns an unassessed waiting frame for motionless input", () => {
    const analyzer = new SwingAnalyzer();
    analyzer.update(makeFrame(1000), settings);
    const result = analyzer.update(makeFrame(1100), settings);

    expect(result.phase).toBe("waiting");
    expect(result.assessmentStatus).toBe("unassessed");
    expect(result.repCount).toBe(0);
    expect(result.score).toBe(0);
    expect(result.feedback).toEqual([]);
    expect(result.jointRisks).toEqual([]);
  });

  it("counts only an ordered backswing to drive to top sequence", () => {
    const analyzer = new SwingAnalyzer();
    const { backswing, drive, top } = runValidRep(analyzer);

    expect(backswing.phase).toBe("backswing");
    expect(drive.phase).toBe("drive");
    expect(top.phase).toBe("lockout");
    expect(backswing.assessmentStatus).toBe("assessed");
    expect(drive.assessmentStatus).toBe("assessed");
    expect(top.assessmentStatus).toBe("assessed");
    expect(top.repCount).toBe(1);
    expect(top.feedback.some((signal) => signal.id === "rep-complete")).toBe(true);
  });

  it.each([10, 15, 30, 60])("recognizes the same continuous example at %i frames per second", (fps) => {
    const analyzer = new SwingAnalyzer();
    let count = 0;
    for (let i = 0; i <= fps; i++) {
      const t = i / fps;
      const bend = Math.max(0, 1 - Math.abs(t - 0.4) / 0.4);
      const phase = analyzer.update(makeFrame(t * 1_000, {
        hipAngle: 168 - 72 * bend,
        kneeAngle: 174 - 30 * bend,
        wristY: 0.65 - 0.35 * Math.min(1, Math.max(0, (t - 0.4) / 0.4))
      }), settings);
      count = phase.repCount;
    }
    expect(count).toBe(1);
  });

  it("does not count a backswing that skips the drive phase", () => {
    const analyzer = new SwingAnalyzer();
    analyzer.update(makeFrame(1000), settings);
    analyzer.update(makeFrame(1100, { hipAngle: 150 }), settings);
    analyzer.update(makeFrame(1200, { hipAngle: 120 }), settings);
    const top = analyzer.update(makeFrame(1300, { hipAngle: 168, wristY: 0.3 }), settings);

    expect(top.repCount).toBe(0);
    expect(top.score).toBe(0);
    expect(top.feedback).toEqual([]);
  });

  it("does not treat high-frequency tracking jitter as a moving hinge or a drive", () => {
    const analyzer = new SwingAnalyzer();
    for (let i = 0; i < 12; i++) {
      const sample = analyzer.update(makeFrame(i * 16, { hipAngle: i % 2 ? 120 : 120.5 }), settings);
      expect(sample.phase).toBe("waiting");
    }
    analyzer.reset();
    analyzer.update(makeFrame(0), settings);
    analyzer.update(makeFrame(100, { hipAngle: 120 }), settings);
    const jitter = analyzer.update(makeFrame(116, { hipAngle: 120.5 }), settings);
    expect(jitter.phase).toBe("waiting");
    const skippedDrive = analyzer.update(makeFrame(216, { wristY: 0.3 }), settings);
    expect(skippedDrive.repCount).toBe(0);
  });

  it("keeps a finish attached only to its original contiguous attempt", () => {
    const analyzer = new SwingAnalyzer();
    const { top } = runValidRep(analyzer);
    const held = analyzer.update(makeFrame(1450, { wristY: 0.28 }), settings);
    expect(held.attemptStart).toBe(top.attemptStart);
    analyzer.update(makeFrame(1500, { hipAngle: 120 }), settings);
    const retry = analyzer.update(makeFrame(1600, { wristY: 0.3 }), settings);
    expect(retry).toMatchObject({
      assessmentStatus: "unassessed", phase: "waiting", repCount: 1, attemptStart: null, feedback: []
    });
  });

  it("does not use out-of-order evidence to seed a later attempt", () => {
    const analyzer = new SwingAnalyzer();
    analyzer.update(makeFrame(1000), settings);
    analyzer.update(makeFrame(900), settings);
    analyzer.update(makeFrame(980, { hipAngle: 120 }), settings);
    analyzer.update(makeFrame(1080, { hipAngle: 145 }), settings);
    const top = analyzer.update(makeFrame(1180, { wristY: 0.3 }), settings);
    expect(top.repCount).toBe(0);
    expect(top.feedback).toEqual([]);
  });

  it("clears an in-flight rep after a large frame gap", () => {
    const analyzer = new SwingAnalyzer();
    analyzer.update(makeFrame(1000), settings);
    analyzer.update(makeFrame(1100, { hipAngle: 150 }), settings);
    analyzer.update(makeFrame(1200, { hipAngle: 120 }), settings);
    analyzer.update(makeFrame(1700, { hipAngle: 145 }), settings);
    const top = analyzer.update(makeFrame(1800, { hipAngle: 168, wristY: 0.3 }), settings);

    expect(top.repCount).toBe(0);
  });

  it("clears an in-flight rep after low-confidence wrist input", () => {
    const analyzer = new SwingAnalyzer();
    analyzer.update(makeFrame(1000), settings);
    analyzer.update(makeFrame(1100, { hipAngle: 150 }), settings);
    const lost = analyzer.update(makeFrame(1200, { hipAngle: 120, wristVisibility: 0.1 }), settings);
    analyzer.update(makeFrame(1300, { hipAngle: 145 }), settings);
    const top = analyzer.update(makeFrame(1400, { hipAngle: 168, wristY: 0.3 }), settings);

    expect(lost.phase).toBe("waiting");
    expect(lost.score).toBe(0);
    expect(lost.feedback).toEqual([]);
    expect(lost.jointRisks).toEqual([]);
    expect(top.repCount).toBe(0);
  });

  it("fails closed when one required full-body landmark is not visible", () => {
    const analyzer = new SwingAnalyzer();
    const frame = makeFrame(1000, { hipAngle: 120, wristY: 0.65 });
    frame.landmarks[POSE.leftAnkle].visibility = 0.1;

    const result = analyzer.update(frame, settings);

    expect(result.assessmentStatus).toBe("unassessed");
    expect(result.phase).toBe("waiting");
    expect(result.score).toBe(0);
    expect(result.feedback).toEqual([]);
  });

  it("preserves completed session reps while resetting tracking after a gap", () => {
    const analyzer = new SwingAnalyzer();
    expect(runValidRep(analyzer).top.repCount).toBe(1);

    const afterGap = analyzer.update(makeFrame(2500), settings);

    expect(afterGap.repCount).toBe(1);
    expect(afterGap.phase).toBe("waiting");
    expect(afterGap.score).toBe(0);
  });

  it("returns a neutral frame rather than throwing for a truncated pose", () => {
    const analyzer = new SwingAnalyzer();
    const result = analyzer.update(
      { timestamp: 1000, landmarks: [], worldLandmarks: [] },
      settings
    );

    expect(result.phase).toBe("waiting");
    expect(result.score).toBe(0);
    expect(result.feedback).toEqual([]);
  });
});

describe("SwingAnalyzer assessment signals", () => {
  it("does not turn a unilateral knee estimate into a bilateral hinge correction", () => {
    const analyzer = new SwingAnalyzer();
    analyzer.update(makeFrame(0), settings);
    const frame = makeFrame(100, { hipAngle: 120, kneeAngle: 110 });
    frame.worldLandmarks[POSE.leftAnkle] = makeFrame(100, { kneeAngle: 160 }).worldLandmarks[POSE.leftAnkle];
    const backswing = analyzer.update(frame, settings);
    expect(backswing.metrics.hingeRatio).toBeLessThan(1.45);
    expect(backswing.feedback.some(({ id }) => id === "hinge-ratio")).toBe(false);
  });

  it("bases hand-height feedback on both wrists and leaves it independent of declared load", () => {
    const light = runValidRep(new SwingAnalyzer(), 1000, 0.19, 12).top;
    const heavy = runValidRep(new SwingAnalyzer(), 1000, 0.19, 32).top;
    expect(light.feedback).toContainEqual(expect.objectContaining({ id: "arm-lift", severity: "watch" }));
    expect(heavy.feedback).toEqual(light.feedback);
    const analyzer = new SwingAnalyzer();
    runValidRep(analyzer);
    const split = makeFrame(1500, { wristY: 0.1 });
    split.landmarks[POSE.rightWrist].y = 0.26;
    const result = analyzer.update(split, settings);
    expect(result.metrics.shoulderLift).toBeGreaterThan(0.055);
    expect(result.feedback.some(({ id }) => id === "arm-lift")).toBe(false);
  });

  it("deduplicates a joint risk and retains the highest feedback severity", () => {
    const analyzer = new SwingAnalyzer();
    analyzer.update(makeFrame(1000), settings);
    analyzer.update(makeFrame(1100, { hipAngle: 150, kneeAngle: 160 }), settings);
    const backswing = analyzer.update(
      makeFrame(1200, { hipAngle: 120, kneeAngle: 110 }),
      settings
    );
    const leftKneeRisks = backswing.jointRisks.filter(({ index }) => index === POSE.leftKnee);

    expect(backswing.feedback.some((signal) => signal.id === "hinge-ratio" && signal.severity === "fix")).toBe(true);
    expect(leftKneeRisks).toHaveLength(1);
    expect(leftKneeRisks[0].intensity).toBeCloseTo(0.86);
    expect(leftKneeRisks[0].color).toContain("255, 92, 92");
  });

  it("does not emit the removed depth or unreachable lockout feedback", () => {
    const analyzer = new SwingAnalyzer();
    const frames = Object.values(runValidRep(analyzer));
    const feedbackIds = frames.flatMap(({ feedback }) => feedback.map(({ id }) => id));

    expect(feedbackIds).not.toContain("hinge-depth");
    expect(feedbackIds).not.toContain("depth-path");
    expect(feedbackIds).not.toContain("finish-hips");
  });

  it("does not mistake a smooth range of motion for tracking roughness", () => {
    const analyzer = new SwingAnalyzer();
    analyzer.update(makeFrame(1000, { hipAngle: 168 }), settings);
    analyzer.update(makeFrame(1100, { hipAngle: 156 }), settings);
    const third = analyzer.update(makeFrame(1200, { hipAngle: 144 }), settings);

    expect(third.metrics.smoothness).toBeCloseTo(1, 5);
  });
});

describe("motion replay from analyzer evidence", () => {
  it("retains eight complete movements, matches phases and preserves source times", () => {
    const analyzer = new SwingAnalyzer();
    const recorder = new RepRecorder();
    for (let n = 1; n <= 10; n++) {
      const { backswing, drive, top } = runValidRep(analyzer, n * 1000);
      recorder.record(backswing, n * 1000 + 200, 1.5);
      recorder.record(drive, n * 1000 + 300, 1.5);
      expect(recorder.snapshot().at(-1)?.number).not.toBe(n);
      recorder.record(top, n * 1000 + 400, 1.5);
    }
    const reps = recorder.snapshot();
    expect(reps.map((rep) => rep.number)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    const sample = reps[0].samples[1];
    expect(sample).toMatchObject({ phase: "Drive", time: 3300 });
    expect(sample.pose.hip.x).toBeCloseTo(0.75);
    expect(matchPhase(sample, reps[0], reps[5])?.time).toBe(8300);
    expect(sample).not.toHaveProperty("landmarks");
  });

  it("does not invent a missing drive or combine different attempts", () => {
    const analyzer = new SwingAnalyzer();
    const recorder = new RepRecorder();
    const { backswing, drive, top } = runValidRep(analyzer);
    recorder.record(backswing, 1200, 1);
    recorder.record({ ...drive, confidence: 0.3 }, 1300, 1);
    recorder.record(top, 1400, 1);
    const retry = runValidRep(analyzer, 2000);
    recorder.record(retry.drive, 2300, 1);
    recorder.record(retry.top, 2400, 1);
    expect(recorder.snapshot()).toEqual([]);
  });

  it("breaks rep continuity on even a brief multi-person frame", () => {
    const analyzer = new SwingAnalyzer();
    runValidRep(analyzer);
    analyzer.update(makeFrame(2200), settings);
    analyzer.update(makeFrame(2300, { hipAngle: 120 }), settings);
    analyzer.interruptTracking();
    analyzer.update(makeFrame(2400, { hipAngle: 145 }), settings);
    const top = analyzer.update(makeFrame(2500, { hipAngle: 168, wristY: 0.3 }), settings);
    expect(top.repCount).toBe(1);
    expect(top.attemptStart).toBeNull();
  });
});
