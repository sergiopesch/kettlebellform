import { useState } from "react";
import { ChevronDown, DraftingCompass } from "lucide-react";
import { dot2, length2, sub2, toDegrees } from "../lib/geometry";
import type { MotionSample, Point } from "../lib/repReview";
import "./AngleStudy.css";

type Props = { sample: MotionSample; example: boolean };

function bend(proximal: Point, pivot: Point, distal: Point) {
  const a = sub2(pivot, proximal);
  const b = sub2(distal, pivot);
  const length = Math.min(length2(a), length2(b));
  if (length < 1e-6) return null;
  // The incoming segment continues through the joint. In downward-positive
  // image coordinates the sign of this turn is also the SVG sweep direction.
  const turn = Math.atan2(a.x * b.y - a.y * b.x, dot2(a, b));
  const radius = length * 0.42;
  function along(vector: Point, distance: number) {
    const t = distance / length2(vector);
    return { x: pivot.x + vector.x * t, y: pivot.y + vector.y * t };
  }
  return {
    pivot,
    radius,
    turn,
    from: along(a, radius),
    to: along(b, radius),
    extension: along(a, radius * 1.4),
    value: Math.round(Math.abs(toDegrees(turn))) + "°"
  };
}

function Diagram({ sample, example }: Props) {
  const { pose } = sample;
  const points = Object.values(pose);
  const hip = bend(pose.shoulder, pose.hip, pose.knee);
  const knee = bend(pose.hip, pose.knee, pose.ankle);
  if (!hip || !knee || points.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y))) {
    return <p>Missing or overlapping landmarks prevent a 2D measurement in this frame.</p>;
  }

  // Replay points already share image-height units on both axes. Fit the
  // entire trace and both arcs using one scale so the angles remain true.
  const range = (axis: keyof Point) => {
    const values = points.map((p) => p[axis]);
    for (const joint of [hip, knee]) {
      values.push(joint.extension[axis], joint.pivot[axis] - joint.radius, joint.pivot[axis] + joint.radius);
    }
    const min = Math.min(...values);
    const max = Math.max(...values);
    return { mid: (max + min) / 2, span: max - min };
  };
  const x = range("x"),
    y = range("y");
  const scale = Math.min(140 / x.span, 170 / y.span);
  const px = (p: Point) => 80 + (p.x - x.mid) * scale;
  const py = (p: Point) => 95 + (p.y - y.mid) * scale;
  const xy = (p: Point) => px(p) + "," + py(p);
  const joints = { Hip: hip, Knee: knee };
  const description = "Side view in 2D. Hip bend " + hip.value + ", knee bend " + knee.value + ".";
  return (
    <>
      <div className="angle-plot">
        <svg viewBox="0 0 160 190" role="img" aria-label={description}>
          <g fill="none" strokeWidth="2" strokeLinejoin="round" stroke="#919da1">
            <polyline points={[pose.ear, pose.shoulder, pose.elbow, pose.wrist].map(xy).join(" ")} />
            <line x1={px(pose.ankle)} y1={py(pose.ankle)} x2={px(pose.toe)} y2={py(pose.toe)} />
            <polyline
              stroke="#f7fafa"
              strokeWidth="3"
              points={[pose.shoulder, pose.hip, pose.knee, pose.ankle].map(xy).join(" ")}
            />
          </g>
          {Object.entries(pose).map(([name, p]) => (
            <circle
              key={name}
              cx={px(p)}
              cy={py(p)}
              r={name === "ear" ? 5 : 2.6}
              stroke="#d4dbdc"
              fill="#11161a"
              strokeWidth="1.3"
            />
          ))}
          {Object.entries(joints).map(([name, joint]) => {
            const radius = joint.radius * scale;
            const sweep = joint.turn > 0 ? 1 : 0;
            const arc = `M${xy(joint.from)} A${radius},${radius} 0 0 ${sweep} ${xy(joint.to)}`;
            return (
              <g key={name} data-joint={name} stroke="currentColor" fill="none">
                <path
                  d={"M" + xy(joint.pivot) + " L" + xy(joint.extension)}
                  strokeDasharray="3 2"
                  strokeWidth="1.8"
                />
                {joint.turn !== 0 && (
                  <>
                    <path
                      d={arc + " L" + xy(joint.pivot) + " Z"}
                      fill="currentColor"
                      stroke="none"
                      opacity=".2"
                    />
                    <path d={arc} strokeWidth="2.5" />
                  </>
                )}
                <circle cx={px(joint.pivot)} cy={py(joint.pivot)} r="4.4" strokeWidth="2.5" fill="#101519" />
              </g>
            );
          })}
        </svg>
        <div className="angle-measures">
          {Object.entries(joints).map(([name, joint]) => (
            <div key={name} data-joint={name}>
              <span>{name} · 2D</span>
              <strong>{joint.value}</strong>
              {!example && <small>Replay {Math.round(name === "Hip" ? sample.hip : sample.knee)}°</small>}
            </div>
          ))}
        </div>
      </div>
      <p>Straight is 0°. Each arc shows the turn from the dashed extension of the segment above the joint.</p>
      <p>
        {example
          ? "In this simulated side view, hip bend uses the shoulder, hip and knee. A change in back position can also affect this angle."
          : "This trace uses midpoints between left and right landmarks. Replay averages the two sides’ estimated 3D angles and compares them with an upright reference. The readings can differ."}
      </p>
    </>
  );
}

export function AngleStudy(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <details className="angle-study" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <DraftingCompass size={17} aria-hidden="true" />
        How angles are measured
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      {open && <Diagram {...props} />}
    </details>
  );
}
