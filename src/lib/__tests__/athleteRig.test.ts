// @vitest-environment node
import { SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import athleteUrl from "../../assets/athlete.glb?url&inline";
import { facing, solveRig, type BindPose } from "../athleteRig";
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
