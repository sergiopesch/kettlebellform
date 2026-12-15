import { jointSample, movementRig } from "../movementRig";
import { lessons } from "../movements";
import { Line3, Mesh, SphereGeometry, TubeGeometry, Vector3 } from "three";
import { expect, it } from "vitest";
import { solveRig, type BindPose, type Rig } from "../athleteRig";
import { kettlebell } from "../athleteScene";
import { examples } from "../swingExample";

// Exercise the same constraints on the surface mesh and the anatomical atlas.
// The assets have different proportions and rest angles.
export function checkRigMotion(bind: BindPose) {
  checkLessonMotion(bind);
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

export function checkLessonMotion(bind: BindPose) {
  it.each(lessons)("eases acceleration into holds, reversals and the loop seam for $id", ({ id }) => {
    // For continuous acceleration, halving the interval reduces the third
    // difference to about 1/8. A jump in acceleration gave about 1/4.
    // Include the seam, without duplicating the first sample at t = 1.
    const frames = Array.from({ length: 400 }, (_, i) => movementRig(bind, id, i / 400));
    function peaks(samples: typeof frames) {
      const diff = (v: Vector3[]) => v.map((p, i) => v[(i + 1) % v.length].clone().sub(p));
      const change = (steps: Vector3[]) => Math.max(...diff(diff(steps)).map((v) => v.length()));
      let linear = 0,
        angular = 0;
      for (const key of Object.keys(samples[0]) as (keyof Rig)[]) {
        linear = Math.max(linear, change(diff(samples.map((r) => r[key].position))));
        const rotations = samples.map((r, i) => {
          // Small-angle rotation increment in world space. Choose the
          // shorter arc, independent of the sign of either quaternion.
          const next = samples[(i + 1) % samples.length][key].rotation;
          const q = next.clone().multiply(r[key].rotation.clone().invert());
          return new Vector3(q.x, q.y, q.z).multiplyScalar(q.w < 0 ? -2 : 2);
        });
        angular = Math.max(angular, change(rotations));
      }
      return { linear, angular };
    }
    const full = peaks(frames);
    const half = peaks(frames.filter((_, i) => i % 2 === 0));
    expect(full.linear).toBeLessThan(0.18 * half.linear);
    expect(full.angular).toBeLessThan(0.18 * half.angular);
  });

  it("does not count stance width as hip bend and samples the swing continuously", () => {
    const lesson = lessons[0];
    const at = (t: number) => movementRig(bind, lesson.id, t);
    expect(jointSample(lesson, at(0.57), 0.57).angle).toBe(0);
    expect(jointSample(lesson, at(0.2), 0.2).angle).toBe(85);
    const middle = at(0.362).handle.position;
    expect(middle.distanceTo(at(0.36).handle.position)).toBeGreaterThan(0.001);
    expect(middle.distanceTo(at(0.36).handle.position)).toBeLessThan(
      middle.distanceTo(at(0.37).handle.position)
    );
  });
  it("shows the row pull with a clear hand lift and an elbow behind the torso", () => {
    const start = movementRig(bind, "row", 0);
    const hold = movementRig(bind, "row", 0.49);
    const upperArm = bind.shoulderR.distanceTo(bind.elbowR);
    expect(hold.wristR.position.y - start.wristR.position.y).toBeGreaterThan(0.7 * upperArm);
    const torso = hold.hipR.position.clone().sub(hold.shoulderR.position);
    const arm = hold.elbowR.position.clone().sub(hold.shoulderR.position);
    expect(arm.z * torso.y - arm.y * torso.z).toBeGreaterThan(0);
  });

  it.each(lessons)("checks segment lengths and approximate bell clearance through $id", ({ id }) => {
    let max = 0,
      clearance = Infinity;
    const segment = new Line3(),
      nearest = new Vector3();
    for (let f = 0; f <= 100; f++) {
      const r = movementRig(bind, id, f / 100);
      const bell = new Vector3(0, -0.203, 0).applyQuaternion(r.handle.rotation).add(r.handle.position);
      for (const side of ["R", "L"] as const)
        for (const [a, b] of [
          ["hip", "knee"],
          ["knee", "ankle"],
          ["shoulder", "elbow"],
          ["elbow", "wrist"]
        ] as const) {
          const from = `${a}${side}` as const,
            to = `${b}${side}` as const;
          // Conservative centerline check using simplified limb radii.
          segment.set(r[from].position, r[to].position).closestPointToPoint(bell, true, nearest);
          clearance = Math.min(clearance, bell.distanceTo(nearest) - 0.115 - (a === "hip" ? 0.08 : 0.04));
          max = Math.max(
            max,
            Math.abs(bind[from].distanceTo(bind[to]) - r[from].position.distanceTo(r[to].position))
          );
        }
    }
    expect(clearance).toBeGreaterThan(0);
    expect(max).toBeLessThan(1e-6);
  });
}
