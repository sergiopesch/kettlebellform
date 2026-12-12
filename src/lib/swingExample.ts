import type { MotionSample, Phase, Point, Rep } from "./repReview";

const radians = Math.PI / 180;

function limb(start: Point, length: number, degrees: number) {
  return {
    x: start.x + Math.sin(degrees * radians) * length,
    y: start.y - Math.cos(degrees * radians) * length
  };
}

// Fraction of the excursion from the bottom of a swing. Quintic Hermite
// interpolation matches both velocity and acceleration across the reversals
// and the loop seam. The two strokes share the geometric mean of their
// half-cosine endpoint accelerations, except on entering or leaving a hold.
function excursion(elapsed: number, up: number, down: number) {
  const rising = elapsed <= up;
  if (!rising && elapsed <= 1 - down) return 1;
  const duration = rising ? up : down;
  const u = (rising ? elapsed : 1 - elapsed) / duration;
  const smooth = u ** 3 * (10 + u * (6 * u - 15));
  const acceleration = Math.PI ** 2 / (2 * up * down);
  const top = up + down < 1 ? 0 : -acceleration;
  return smooth + 0.5 * (duration * u * (1 - u)) ** 2 * ((1 - u) * acceleration + u * top);
}

// Two illustrative cycles with different timing and knee bend. Forward
// kinematics keep the feet planted and segment lengths fixed while scrubbing.
function example(number: number, duration: number, extraBend: number): Rep {
  const samples = Array.from({ length: 101 }, (_, index): MotionSample => {
    const t = index / 100;
    const elapsed = ((index + 80) % 100) / 100;
    // Stand by 48%, stay tall until 76%. The bell keeps moving as the
    // torso settles, turning at 64% without pausing in mid-air.
    const hinge = 1 - excursion(elapsed, 0.28, 0.44);
    const arm = -15 + 101 * excursion(elapsed, 0.44, 0.56);
    const shin = (9 + extraBend) * hinge;
    const thigh = 34 * hinge;
    const torso = 51 * hinge;
    const ankle = { x: 0, y: 0 };
    const knee = limb(ankle, 0.246, shin);
    const hip = limb(knee, 0.248, -thigh);
    const shoulder = limb(hip, 0.303, torso);
    const elbow = limb(shoulder, 0.174, 180 - arm + 3);
    const wrist = limb(elbow, 0.18, 180 - arm - 3);
    const phase: Phase = index < 21 ? "Backswing" : index < 48 ? "Drive" : index < 67 ? "Finish" : "Return";
    return {
      time: duration * t,
      hip: thigh + torso,
      knee: shin + thigh,
      phase,
      pose: {
        ankle,
        knee,
        hip,
        shoulder,
        elbow,
        wrist,
        ear: limb(shoulder, 0.123, torso + 5),
        toe: { x: 0.126, y: 0.038 }
      }
    };
  });
  return { number, samples };
}

export const examples = [example(1, 1800, 0), example(2, 2080, 13)];
