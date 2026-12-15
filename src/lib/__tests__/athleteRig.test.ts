// @vitest-environment node
import { MathUtils, SkinnedMesh, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import athleteUrl from "../../assets/athlete.glb?url&inline";
import { aim, facing, solveRig, type BindPose } from "../athleteRig";
import { compareBend, phaseWindow } from "../replayInsights";
import { examples } from "../swingExample";
import { checkRigMotion } from "./rigMotion";

// Exercise the same joints and scale the renderer gets from the shipped asset.
const asset = await fetch(athleteUrl);
const model = await new GLTFLoader().parseAsync(await asset.arrayBuffer(), "");
const athlete = model.scene.getObjectByName("Athlete");
if (!(athlete instanceof SkinnedMesh)) throw new Error("Missing skinned athlete");
const bind = Object.fromEntries(athlete.skeleton.bones.map((bone) => [bone.name, bone.position])) as BindPose;

describe("athlete rig", () => {
  checkRigMotion(bind);

  it("tolerates a foreshortened foot at the hinge and finish", () => {
    for (const index of [20, 64]) {
      const pose = structuredClone(examples[0].samples[index].pose);
      pose.toe.x = pose.ankle.x - 0.001;
      expect(facing(pose)).toBe(1);
      for (const point of Object.values(pose)) point.x *= -1;
      expect(facing(pose)).toBe(-1);
    }
  });

  it("uses the visible arm direction when elbow and wrist coincide", () => {
    const pose = structuredClone(examples[0].samples[64].pose);
    pose.wrist = { ...pose.elbow };
    const rig = solveRig(bind, pose);
    const upper = rig.shoulderL.position.clone().sub(rig.elbowL.position);
    const lower = rig.elbowL.position.clone().sub(rig.wristL.position);
    expect(upper.angleTo(lower)).toBeLessThan(1e-6);
  });

  it.each([
    { name: "reversed", pitches: [-0.25, 0.25, -0.35, -1, 1], knee: 0, elbow: 0 },
    { name: "folded", pitches: [1, -1.7, 1.4, 0.5, 0.5 - Math.PI], knee: 140, elbow: 140 },
    { name: "overhead", pitches: [0, 0, 1.4, -2.5, -2.8], knee: 0, elbow: MathUtils.radToDeg(0.3) }
  ])(
    "projects $name landmarks onto the display rig without altering the recording",
    ({ pitches, knee, elbow }) => {
      const pose = structuredClone(examples[0].samples[0].pose);
      const step = (from: typeof pose.hip, angle: number) => ({
        x: from.x + Math.sin(angle),
        y: from.y - Math.cos(angle)
      });
      pose.knee = step(pose.ankle, pitches[0]);
      pose.hip = step(pose.knee, pitches[1]);
      pose.shoulder = step(pose.hip, pitches[2]);
      pose.elbow = step(pose.shoulder, pitches[3] + Math.PI);
      pose.wrist = step(pose.elbow, pitches[4] + Math.PI);
      const original = structuredClone(pose);
      const rig = solveRig(bind, pose);
      expect(pose).toEqual(original);
      const pitch = (a: keyof BindPose, b: keyof BindPose) => {
        const v = rig[b].position.clone().sub(rig[a].position);
        expect(v.length()).toBeCloseTo(bind[b].distanceTo(bind[a]), 8);
        return Math.atan2(v.z, v.y);
      };
      const thigh = pitch("kneeL", "hipL");
      const trunk = pitch("hipL", "shoulderL");
      const arm = pitch("elbowL", "shoulderL");
      expect(MathUtils.radToDeg(pitch("ankleL", "kneeL") - thigh)).toBeCloseTo(knee, 6);
      expect(MathUtils.radToDeg(arm - pitch("wristL", "elbowL"))).toBeCloseTo(elbow, 6);
      expect(trunk - thigh).toBeLessThanOrEqual(MathUtils.degToRad(140) + 1e-8);
      expect(trunk - arm).toBeLessThanOrEqual(Math.PI + 1e-8);
      expect(trunk - arm).toBeGreaterThanOrEqual(-Math.PI / 3 - 1e-8);
    }
  );

  it("saturates an unreachable lateral target while preserving the segment length", () => {
    for (const x of [-1, 1]) {
      const limb = new Vector3(0, -0.3, 0);
      limb.applyQuaternion(aim(limb, 0.6, x));
      expect(limb.x).toBeCloseTo(0.3 * x, 8);
      expect(limb.length()).toBeCloseTo(0.3, 8);
    }
    expect(aim(new Vector3(), 0, 0).length()).toBe(1);
  });

  it("maps mirrored side views to the same orientation throughout the swing", () => {
    for (const { pose } of examples[0].samples) {
      const mirrored = structuredClone(pose);
      for (const point of Object.values(mirrored)) point.x = 1 - point.x;
      expect(facing(mirrored)).toBe(-facing(pose));
      const expected = solveRig(bind, pose);
      const actual = solveRig(bind, mirrored);
      for (const name of ["head", "hips", "kneeL", "wristR", "handle"] as const) {
        expect(actual[name].position.distanceTo(expected[name].position)).toBeLessThan(1e-6);
        expect(actual[name].rotation.angleTo(expected[name].rotation)).toBeLessThan(1e-6);
      }
    }
  });

  it("keeps finite positions and unit rotations when projected joints coincide", () => {
    const pose = structuredClone(examples[0].samples[0].pose);
    for (const point of Object.values(pose)) point.x = point.y = 0.5;
    for (const { position, rotation } of Object.values(solveRig(bind, pose))) {
      expect(position.toArray().every(Number.isFinite)).toBe(true);
      expect(rotation.length()).toBeCloseTo(1, 6);
    }
  });
});

describe("replay insights", () => {
  const [first, second] = examples;

  it("locates the 13° knee difference at the bottom of both differently timed examples", () => {
    const { matched, largest } = compareBend(first, second);
    const bottom = first.samples.findIndex((sample) => sample.hip === 85);
    expect(largest?.metric).toBe("knee");
    expect(largest?.degrees).toBeCloseTo(13);
    expect(largest?.sample).toBe(first.samples[bottom]);
    expect(largest?.sample.time).toBe(360);
    expect(matched[bottom]?.time).toBe(416);
  });

  it("leaves missing phases unmatched and ignores sub-degree rounding noise", () => {
    const samples = first.samples
      .filter((sample) => sample.phase !== "Drive")
      .map((sample) => ({ ...sample, knee: sample.knee + 0.1 }));
    const { matched, largest } = compareBend(first, { number: 2, samples });
    expect(largest).toBeUndefined();
    expect(matched.map((sample) => sample?.time ?? null)).toEqual(
      first.samples.map((sample) => (sample.phase === "Drive" ? null : sample.time))
    );
  });

  it("uses the first and last source timestamps in the phase, including a lone finish", () => {
    const rep = {
      number: 1,
      samples: first.samples.filter((sample) => sample.time <= 864)
    };
    expect(phaseWindow(rep, rep.samples[30])).toEqual({ start: 378, end: 846 });
    expect(phaseWindow(rep, rep.samples.at(-1)!)).toEqual({ start: 864, end: 864 });
  });
});
