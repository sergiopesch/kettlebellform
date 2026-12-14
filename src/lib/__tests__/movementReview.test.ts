/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createAtlas, decodeAtlas } from "../atlas";
import { movementRig } from "../movementRig";
import { lessons, muscles, type MovementId } from "../movements";
import { observe, reviewMotion } from "../movementReview";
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
  it.each(lessons)("keeps segment lengths through $id", ({ id }) => {
    let max = 0;
    for (let f = 0; f <= 100; f++) {
      const r = movementRig(bind, id, f / 100);
      for (const side of ["R", "L"] as const)
        for (const [a, b] of [
          ["hip", "knee"],
          ["knee", "ankle"],
          ["shoulder", "elbow"],
          ["elbow", "wrist"]
        ] as const) {
          const from = `${a}${side}` as const,
            to = `${b}${side}` as const;
          max = Math.max(
            max,
            Math.abs(bind[from].distanceTo(bind[to]) - r[from].position.distanceTo(r[to].position))
          );
        }
    }
    expect(max).toBeLessThan(1e-6);
  });
  it.each(lessons)("checks the $id illustration from the requested camera angle", ({ id }) => {
    const checks = reviewMotion(id, sample(id));
    expect(checks).toHaveLength(2);
    expect(checks!.filter((c) => !c.positive)).toEqual([]);
  });
  it("distinguishes a dip before the press from a strict press", () => {
    expect(reviewMotion("press", sample("push"))?.[0].positive).toBe(false);
    expect(reviewMotion("push", sample("press"))?.[0].positive).toBe(false);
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
    expect(reviewMotion("squat", s.slice(0, 20))).toBeNull();
    expect(
      reviewMotion(
        "squat",
        s.map((o) => ({ ...s[0]!, time: o!.time }))
      )
    ).toBeNull();
    expect(
      reviewMotion(
        "squat",
        s.map((o, i) => (i === 18 ? null : o))
      )
    ).toBeNull();
    expect(
      reviewMotion(
        "squat",
        s.map((o, i) => ({ ...o!, time: o!.time + (i > 17 ? 500 : 0) }))
      )
    ).toBeNull();
  });
});
