// Numerical checks on the deployed assets. No camera or human input.
import { readFile } from "node:fs/promises";
import { loadStudy } from "./load-study.mjs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Vector3 } from "three";

const degrees = (radians) => (radians * 180) / Math.PI;
function measure(solveRig, bind, samples) {
  const start = solveRig(bind, samples[0].pose);
  const errors = {
    sideHipDeg: 0,
    sideKneeDeg: 0,
    uprightKneeDeg: 0,
    knee3dVsSideDeg: 0,
    ankleTravelMm: 0,
    palmToBarMm: 0
  };
  function track(name, error) {
    if (!Number.isFinite(error)) throw new Error("Non-finite " + name);
    errors[name] = Math.max(errors[name], Math.abs(error));
  }
  for (const sample of samples) {
    const rig = solveRig(bind, sample.pose);
    for (const side of ["R", "L"]) {
      const joint = (name) => rig[name + side].position;
      const segment = (proximal, distal) => joint(proximal).clone().sub(joint(distal));
      const pitch = (v) => degrees(Math.atan2(v.z, v.y));
      const trunk = segment("shoulder", "hip");
      const thigh = segment("hip", "knee");
      const shin = segment("knee", "ankle");
      const bend = degrees(thigh.angleTo(shin));
      track("sideHipDeg", pitch(trunk) - pitch(thigh) - sample.hip);
      track("sideKneeDeg", pitch(shin) - pitch(thigh) - sample.knee);
      if (sample.knee === 0) track("uprightKneeDeg", bend);
      track("knee3dVsSideDeg", bend - sample.knee);
      track("ankleTravelMm", joint("ankle").distanceTo(start["ankle" + side].position) * 1000);
      const palm = new Vector3(0, -0.088, -0.027)
        .applyQuaternion(rig["wrist" + side].rotation)
        .add(joint("wrist"));
      const grip = new Vector3(side === "R" ? -0.052 : 0.052, 0, 0)
        .applyQuaternion(rig.handle.rotation)
        .add(rig.handle.position);
      track("palmToBarMm", palm.distanceTo(grip) * 1000);
    }
  }
  return Object.fromEntries(Object.entries(errors).map(([key, value]) => [key, Number(value.toFixed(6))]));
}

const { atlas, examples, solveRig } = await loadStudy();
const mesh = Uint8Array.from(await readFile("src/assets/athlete.glb"));
const gltf = await new GLTFLoader().parseAsync(mesh.buffer, "");
const athlete = Object.fromEntries(
  gltf.scene.getObjectByName("Athlete").skeleton.bones.map((b) => [b.name, b.position])
);
const rows = [];
for (const [model, bind] of [
  ["atlas", atlas.bind],
  ["athlete", athlete]
]) {
  for (const { number, samples } of examples) {
    rows.push({ model, rep: number, poses: samples.length, ...measure(solveRig, bind, samples) });
  }
}
console.log(
  "Maximum absolute deviations across both sides of the synthetic examples. These are geometry checks, not human tracking errors."
);
console.table(rows);
