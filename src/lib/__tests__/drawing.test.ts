import { describe, expect, it, vi } from "vitest";
import type { AnalysisFrame } from "../../types";
import { drawPoseOverlay } from "../drawing";
import { POSE } from "../landmarks";

const video = { videoWidth: 1000, videoHeight: 500 } as HTMLVideoElement;
const off = { body: false, muscles: false, skeleton: false, trail: false };
const trail = { ...off, trail: true };

function surface() {
  const ctx = {
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    bezierCurveTo: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn()
  };
  const canvas = Object.assign(document.createElement("canvas"), { getContext: () => ctx });
  return { canvas, ctx };
}

function frame(x: number, overrides: Partial<AnalysisFrame> = {}): AnalysisFrame {
  const landmarks = Array.from({ length: 33 }, () => ({ x, y: 0.5, z: 0, visibility: 1 }));
  landmarks[POSE.rightWrist].y = 0.3;
  return {
    attemptStart: 0,
    phase: "drive",
    confidence: 0.8,
    assessmentStatus: "assessed",
    landmarks,
    wristTrail: [{ x: -0.8, y: 0.3, z: 1 }],
    ...overrides
  } as AnalysisFrame;
}

describe("drawPoseOverlay", () => {
  it("clears stale pixels when all layers are hidden", () => {
    const { canvas, ctx } = surface();
    drawPoseOverlay(canvas, video, frame(0.4), false, off);
    expect(ctx.clearRect).toHaveBeenCalledWith(0, 0, 1000, 500);
    expect(ctx.stroke).not.toHaveBeenCalled();
    expect(ctx.fill).not.toHaveBeenCalled();
  });

  it("scales clip samples and the two-hand midpoint in source coordinates before mirroring", () => {
    const { canvas, ctx } = surface();
    drawPoseOverlay(canvas, video, frame(0.4), true, trail, [{ x: 0.2, y: 0.6 }]);
    expect(ctx.translate).toHaveBeenCalledWith(1000, 0);
    expect(ctx.scale).toHaveBeenCalledWith(-1, 1);
    expect(ctx.lineTo).toHaveBeenCalledWith(200, 300);
    expect(ctx.arc.mock.calls[0].slice(0, 2)).toEqual([400, 200]);
  });

  it.each(["body", "muscles"] as const)("draws %s independently, along the visible limb", (layer) => {
    const { canvas, ctx } = surface();
    const pose = frame(0.4);
    pose.landmarks[POSE.rightWrist].y = 0.5;
    pose.landmarks[POSE.rightAnkle].y = 0.9;
    drawPoseOverlay(canvas, video, pose, false, { ...off, [layer]: true });
    expect(ctx.rotate).toHaveBeenCalledWith(Math.PI / 2);
    expect(ctx.bezierCurveTo).toHaveBeenCalled();
    expect(ctx.arc).not.toHaveBeenCalled();
  });

  it("uses live screen landmarks, breaks between attempts, and resets on tracking loss", () => {
    const { canvas, ctx } = surface();
    const first = frame(0.1);
    const next = frame(0.3);
    next.wristTrail.unshift(...first.wristTrail);
    drawPoseOverlay(canvas, video, first, false, trail);
    ctx.lineTo.mockClear();
    drawPoseOverlay(canvas, video, next, false, trail);
    expect(ctx.lineTo).toHaveBeenCalledWith(100, 200);
    expect(ctx.lineTo).not.toHaveBeenCalledWith(-800, 150);

    const newRep = frame(0.5, { attemptStart: 600 });
    newRep.wristTrail.unshift(...next.wristTrail);
    ctx.lineTo.mockClear();
    drawPoseOverlay(canvas, video, newRep, false, trail);
    expect(ctx.lineTo).not.toHaveBeenCalledWith(300, 200);

    drawPoseOverlay(canvas, video, null, false, trail);
    const resumed = frame(0.6, { attemptStart: 600 });
    resumed.wristTrail.unshift(...newRep.wristTrail);
    ctx.lineTo.mockClear();
    drawPoseOverlay(canvas, video, resumed, false, trail);
    expect(ctx.lineTo).not.toHaveBeenCalledWith(500, 200);
  });

  it("withholds region and trail graphics for unsupported frames", () => {
    const { canvas, ctx } = surface();
    const hidden = frame(0.4);
    hidden.landmarks[POSE.leftWrist].visibility = 0.1;
    const clipped = frame(0.4);
    clipped.landmarks[POSE.leftWrist].x = -0.1;
    drawPoseOverlay(canvas, video, hidden, false, trail);
    drawPoseOverlay(canvas, video, clipped, false, trail);
    for (const sample of [
      frame(0.4, { confidence: 0.61 }),
      frame(0.4, { phase: "waiting" }),
      frame(0.4, { assessmentStatus: "unassessed" })
    ]) {
      sample.landmarks[POSE.rightShoulder].y = 0.2;
      drawPoseOverlay(canvas, video, sample, false, { ...trail, muscles: true });
    }
    expect(ctx.stroke).not.toHaveBeenCalled();
  });

  it("never joins across a missing joint or draws a marker outside the video", () => {
    const { canvas, ctx } = surface();
    const pose = frame(0.2);
    pose.landmarks[POSE.rightElbow].x = Number.NaN;
    pose.landmarks[POSE.leftKnee].y = 1.3;
    drawPoseOverlay(canvas, video, pose, false, { ...off, skeleton: true });
    expect(ctx.arc.mock.calls.every(([x, y]) => x === 200 && y <= 500)).toBe(true);
    expect(ctx.lineTo).not.toHaveBeenCalledWith(200, 150);
  });
});
