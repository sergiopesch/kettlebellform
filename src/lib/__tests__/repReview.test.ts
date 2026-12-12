import { describe, expect, it } from "vitest";
import type { AnalysisFrame } from "../../types";
import { POSE } from "../landmarks";
import { projectPose, RepRecorder } from "../repReview";
import { SwingAnalyzer } from "../swingAnalyzer";

const landmarks = Array.from({ length: 33 }, () => ({ x: 0.4, y: 0.6, z: 0, visibility: 1 }));
const initial = new SwingAnalyzer().update(
  { timestamp: 100, landmarks, worldLandmarks: landmarks },
  { bellKg: 16, heightCm: 175, sideView: true, experience: "trained", goal: "technique" }
);
const backswing: AnalysisFrame = {
  ...initial, assessmentStatus: "assessed", confidence: 0.88, attemptStart: 1000, phase: "backswing"
};
const drive: AnalysisFrame = { ...backswing, phase: "drive" };
const finish: AnalysisFrame = { ...drive, phase: "lockout", repCount: 1 };

describe("recorded pose evidence", () => {
  it("maps paired landmarks to height units without changing the source points", () => {
    const pose = structuredClone(backswing);
    pose.landmarks[POSE.leftWrist].x = 0.2;
    pose.landmarks[POSE.rightWrist].x = 0.6;
    pose.landmarks[POSE.rightWrist].y = 0.2;
    expect(projectPose(pose, 2).wrist).toEqual({ x: 0.8, y: 0.4 });
    expect(projectPose(pose, 0.5).wrist).toEqual({ x: 0.2, y: 0.4 });
    expect(pose.landmarks[POSE.leftWrist].x).toBe(0.2);
  });

  it("preserves close phase changes, drops duplicate frames and snapshots without mutation", () => {
    const recorder = new RepRecorder();
    recorder.record(backswing, 1000, 1);
    recorder.record(backswing, 1010, 1);
    recorder.record(drive, 1030, 1);
    recorder.record(finish, 1030, 1);
    expect(recorder.snapshot()).toEqual([]);
    recorder.record(finish, 1210, 1);
    const previous = recorder.snapshot();
    recorder.record(finish, 1280, 1);
    expect(previous[0].samples.map(({ time }) => time)).toEqual([1000, 1030, 1210]);
    expect(recorder.snapshot()[0].samples.map(({ time }) => time)).toEqual([1000, 1030, 1210, 1280]);
  });

  it.each([
    { ...drive, attemptStart: 1090 },
    { ...drive, repCount: 4 },
    { ...drive, confidence: Infinity },
    { ...drive, landmarks: landmarks.slice(0, 20) },
    { ...drive, metrics: { ...drive.metrics, hipFlexionDelta: NaN } }
  ])("rejects mismatched attempts, counters and non-projectable drives", (middle) => {
    const recorder = new RepRecorder();
    recorder.record(backswing, 1000, 1);
    recorder.record(middle, 1100, 1);
    recorder.record(finish, 1200, 1);
    expect(recorder.snapshot()).toEqual([]);
  });

  it("does not join an earlier drive to a second backswing or a stale finish", () => {
    const recorder = new RepRecorder();
    recorder.record(backswing, 1000, 1);
    recorder.record(drive, 1100, 1);
    recorder.record(backswing, 1200, 1);
    recorder.record(finish, 1300, 1);
    expect(recorder.snapshot()).toEqual([]);
    recorder.record({ ...backswing, attemptStart: 2000 }, 2000, 1);
    recorder.record({ ...drive, attemptStart: 2000 }, 2100, 1);
    recorder.record({ ...finish, attemptStart: 2000 }, 2451, 1);
    expect(recorder.snapshot()).toEqual([]);
  });
});
