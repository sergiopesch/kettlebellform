import { Line3, Mesh, SphereGeometry, TubeGeometry, Vector3 } from "three";
import { expect, it } from "vitest";
import { solveRig, type BindPose } from "../athleteRig";
import { kettlebell } from "../athleteScene";
import { examples } from "../swingExample";

// Exercise the same constraints on the surface mesh and the anatomical atlas.
// The assets have different proportions and rest angles.
export function checkRigMotion(bind: BindPose) {
  it.each(examples)(
    "preserves planted feet, limb lengths and the side view in rep $number",
    ({ samples }) => {
      const first = solveRig(bind, samples[0].pose);
      for (const { pose, knee } of samples) {
        const rig = solveRig(bind, pose);
        for (const side of ["L", "R"] as const) {
          const ankle = `ankle${side}` as const;
          expect(rig[ankle]).toEqual(first[ankle]);
          for (const [a, b] of [
            ["hip", "knee"],
            ["knee", "ankle"],
            ["shoulder", "elbow"],
            ["elbow", "wrist"],
            ["hip", "shoulder"]
          ] as const) {
            const start = `${a}${side}` as const;
            const end = `${b}${side}` as const;
            const direction = rig[end].position.clone().sub(rig[start].position);
            const rotation = b === "shoulder" ? rig.torso.rotation : rig[start].rotation;
            const bone = bind[end].clone().sub(bind[start]).applyQuaternion(rotation);
            expect(bone.distanceTo(direction)).toBeLessThan(1e-6);
            const projected = Math.atan2(direction.z, direction.y);
            const source = Math.atan2(pose[b].x - pose[a].x, pose[a].y - pose[b].y);
            expect(Math.cos(projected - source)).toBeCloseTo(1, 12);
          }
          const hip = rig[`hip${side}`].position;
          const joint = rig[`knee${side}`].position;
          const thigh = hip.clone().sub(joint);
          const shin = joint.clone().sub(rig[ankle].position);
          if (knee === 0) expect(thigh.angleTo(shin)).toBeLessThan(1e-6);
          else expect(Math.abs((thigh.angleTo(shin) * 180) / Math.PI - knee)).toBeLessThan(2);
        }
      }
    }
  );

  it.each(examples)("holds both hands on the bar and clears the thighs in rep $number", ({ samples }) => {
    const bell = kettlebell();
    const handle = bell.children.find(
      (part) => part instanceof Mesh && part.geometry instanceof TubeGeometry
    ) as Mesh<TubeGeometry>;
    const { path, tubularSegments, radius } = handle.geometry.parameters;
    const bar = path.getSpacedPoints(tubularSegments);
    const closest = new Vector3();
    let clearance = Infinity;
    for (const { pose } of samples) {
      const rig = solveRig(bind, pose);
      for (const side of ["L", "R"] as const) {
        const wrist = rig[`wrist${side}`];
        const palm = new Vector3(0, -0.088, -0.027).applyQuaternion(wrist.rotation).add(wrist.position);
        const grip = new Vector3(side === "L" ? 0.052 : -0.052, 0, 0)
          .applyQuaternion(rig.handle.rotation)
          .add(rig.handle.position);
        expect(palm.distanceTo(grip)).toBeLessThan(1e-6);
        const thigh = new Line3(rig[`hip${side}`].position, rig[`knee${side}`].position);
        for (const p of bar) {
          const center = p.clone().applyQuaternion(rig.handle.rotation).add(rig.handle.position);
          const distance = thigh.closestPointToPoint(center, true, closest).distanceTo(center);
          clearance = Math.min(clearance, distance - radius);
        }
      }
    }
    // Reserve 9 cm for the tissue around each femur, even on the return.
    expect(clearance).toBeGreaterThan(0.09);
  });

  it.each(examples)(
    "moves the weight smoothly through the apex and loop seam in rep $number",
    ({ samples }) => {
      const weight = kettlebell().children.find(
        (part) => part instanceof Mesh && part.geometry instanceof SphereGeometry
      )!;
      const centers = samples.map(({ pose }) => {
        const { handle } = solveRig(bind, pose);
        return weight.position.clone().applyQuaternion(handle.rotation).add(handle.position);
      });
      expect(centers.pop()).toEqual(centers[0]);
      expect(centers[64].y).toBeGreaterThan(centers[63].y);
      expect(centers[64].y).toBeGreaterThan(centers[65].y);
      // Compare cyclic second differences at the examples' uniform sample
      // spacing. A sudden stop at the apex used to exceed half the peak.
      const delta = (v: Vector3[]) => v.map((p, i) => v[(i + 1) % v.length].clone().sub(p));
      const acceleration = delta(delta(centers));
      const peak = (v: Vector3[]) => Math.max(...v.map((p) => p.length()));
      expect(peak(delta(acceleration))).toBeLessThan(0.25 * peak(acceleration));
    }
  );
}
