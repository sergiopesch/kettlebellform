/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { movementRig } from "../movementRig";
import { lessons, muscles, stepAt, type MovementId } from "../movements";
import { observe, reviewSet } from "../movementReview";
import { checkLessonMotion } from "./rigMotion";
import { POSE } from "../landmarks";

const compressed = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const atlas = decodeAtlas(Uint8Array.from(gunzipSync(compressed)).buffer);
const { bind } = atlas;
function project(id: MovementId, t: number, aspect = 16 / 9) {
  const rig = movementRig(bind, id, t);
  const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0 }));
  for (const [side, label] of [
    ["R", "right"],
    ["L", "left"]
  ] as const) {
    for (const joint of ["Shoulder", "Hip", "Knee", "Ankle", "Wrist", "Elbow"] as const) {
      const name = (joint.toLowerCase() + side) as keyof typeof bind;
      const { x, y, z } = rig[name].position;
      landmarks[POSE[`${label}${joint}`]] = {
        x: 0.5 + ((id === "march" ? x : z) * 0.4) / aspect,
        y: 0.95 - y * 0.4,
        z: 0,
        visibility: 1
      };
    }
  }
  return { landmarks, poseCount: 1, sourceTimestamp: t * 3000 };
}
const sample = (id: MovementId) =>
  Array.from({ length: 37 }, (_, i) => observe(id, project(id, i / 36), 1600, 900));

function firstFindings(...args: Parameters<typeof reviewSet>) {
  return reviewSet(...args)[0]?.findings ?? null;
}

describe("movement lab", () => {
  it("anchors every lesson label and restores the muscle surface after separation", () => {
    const model = createAtlas(atlas, false);
    model.update(movementRig(bind, "swing", 0.5), true, 0);
    model.group.updateMatrixWorld();
    for (const [, name] of Object.values(muscles)) {
      expect(model.landmark(name + " · Right"), name).toBeDefined();
    }
    const get = () => model.landmark(muscles.glutes[1] + " · Right")!;
    const initial = get();
    model.separate(1);
    expect(get().distanceTo(initial)).toBeGreaterThan(0.05);
    model.separate(0.5);
    expect(get().distanceTo(initial)).toBeGreaterThan(0.025);
    model.separate(0);
    expect(get().distanceTo(initial)).toBeLessThan(1e-7);
  });
  checkLessonMotion(bind);
  it.each(lessons)("places all $id studies inside their matching phase", (lesson) => {
    lesson.frames.forEach((time, i) => expect(stepAt(lesson, time)).toBe(lesson.steps[i]));
  });
  it.each(lessons)("recognizes two complete $id cycles at the recorded sample rate", ({ id, seconds }) => {
    const samples = Array.from({ length: Math.ceil(seconds * 24) + 1 }, (_, i) => {
      const time = i / 12;
      return observe(id, { ...project(id, (time / seconds) % 1), sourceTimestamp: time * 1000 }, 1600, 900);
    });
    const reps = reviewSet(id, samples);
    expect(reps).toHaveLength(2);
    for (const rep of reps)
      for (const finding of rep.findings) {
        expect(finding.time).toBeGreaterThanOrEqual(rep.start);
        expect(finding.time).toBeLessThanOrEqual(rep.end);
      }
  });
  it("follows the selected side without borrowing missing joints from the far arm", () => {
    const frame = project("curl", 0.5);
    frame.landmarks[POSE.rightWrist].visibility = 0;
    expect(observe("curl", frame, 16, 9, "right")).toBeNull();
    expect(observe("curl", frame, 16, 9, "left")?.points).toHaveLength(6);
  });
  it("retains the second effort when tracking fails during the first", () => {
    const s = sample("squat");
    s[18] = null;
    const reps = reviewSet("squat", s.concat(sample("squat").map((o) => ({ ...o!, time: o!.time + 3100 }))));
    expect(reps).toHaveLength(1);
    expect(reps[0].start).toBeGreaterThan(3000);
  });
  it.each(lessons)("checks the $id illustration from the requested camera angle", ({ id }) => {
    const checks = firstFindings(id, sample(id));
    expect(checks).toHaveLength(2);
    expect(checks!.filter((c) => !c.positive)).toEqual([]);
  });
  it("keeps the dip from a push press out of an adjacent strict press", () => {
    const mixed = sample("push").concat(sample("press").map((o) => ({ ...o!, time: o!.time + 3100 })));
    expect(reviewSet("press", mixed).map((rep) => rep.findings[0].positive)).toEqual([false, true]);
  });
  it("rejects a one-frame angle spike in a stationary set", () => {
    const s = sample("squat");
    const still = s.map((o, i) => ({ ...s[i === 16 ? 16 : 0]!, time: o!.time }));
    expect(reviewSet("squat", still)).toEqual([]);
  });
  it("distinguishes a dip before the press from a strict press", () => {
    expect(firstFindings("press", sample("push"))?.[0].positive).toBe(false);
    expect(firstFindings("push", sample("press"))?.[0].positive).toBe(false);
  });
  it("rejects uncertain joints, offscreen poses, wrong views and more than one person", () => {
    const f = project("squat", 0.5);
    expect(observe("squat", { ...f, poseCount: 2 }, 16, 9)).toBeNull();
    expect(observe("squat", project("march", 0.2), 16, 9)).toBeNull();
    expect(observe("march", f, 16, 9)).toBeNull();
    f.landmarks[POSE.rightKnee].x = NaN;
    expect(observe("squat", f, 16, 9)).toBeNull();
    const g = project("squat", 0.1);
    g.landmarks[POSE.rightShoulder].visibility = 0.15;
    expect(observe("squat", g, 16, 9)).toBeNull();
  });
  it("normalizes frame aspect before calculating joint angles", () => {
    const wide = observe("squat", project("squat", 0.47), 16, 9);
    const tall = observe("squat", project("squat", 0.47, 9 / 16), 9, 16);
    expect(wide!.knee).toBeCloseTo(tall!.knee, 5);
  });
  it("does not combine incomplete reps across dropouts or infer form from static footage", () => {
    const s = sample("squat");
    expect(firstFindings("squat", s.slice(0, 20))).toBeNull();
    expect(
      firstFindings(
        "squat",
        s.map((o) => ({ ...s[0]!, time: o!.time }))
      )
    ).toBeNull();
    expect(
      firstFindings(
        "squat",
        s.map((o, i) => (i === 18 ? null : o))
      )
    ).toBeNull();
    expect(
      firstFindings(
        "squat",
        s.map((o, i) => ({ ...o!, time: o!.time + (i > 17 ? 500 : 0) }))
      )
    ).toBeNull();
  });
});
