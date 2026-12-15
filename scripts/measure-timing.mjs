// Compare the illustrated lifts in two checkouts by running this same
// script from each checkout. Derivatives are finite differences at the
// requested simulation rate. They are sensitive to the sampling interval
// and do not measure browser frame rates or a person's movement.
import { parseArgs } from "node:util";
import { loadStudy } from "./load-study.mjs";

const { values } = parseArgs({ options: { hz: { type: "string", default: "60" } } });
const hz = Number(values.hz);
if (!Number.isSafeInteger(hz) || hz < 10 || hz > 2000) throw new Error("Use --hz 10 to 2000");
const { atlas, lessons, movementRig } = await loadStudy();

function peak(vectors) {
  return Number(Math.max(...vectors.map((v) => v.length())).toFixed(3));
}

const rows = lessons.map(({ id, seconds }) => {
  // Close the last interval with frame zero. All samples are equally
  // spaced, including when the requested frequency doesn't divide the rep.
  const frames = Math.round(hz * seconds);
  const derivative = (samples) =>
    samples.map((v, i) =>
      samples[(i + 1) % frames]
        .clone()
        .sub(v)
        .multiplyScalar(frames / seconds)
    );
  const path = Array.from(
    { length: frames },
    (_, i) => movementRig(atlas.bind, id, i / frames).handle.position
  );
  const velocity = derivative(path);
  const acceleration = derivative(velocity);
  const jerk = derivative(acceleration);
  return {
    lift: id,
    frames,
    "speed (m/s)": peak(velocity),
    "acceleration (m/s²)": peak(acceleration),
    "jerk (m/s³)": peak(jerk)
  };
});
console.log(`Peak handle motion, one full rep at nominal speed, target ${hz} Hz`);
console.table(rows);
