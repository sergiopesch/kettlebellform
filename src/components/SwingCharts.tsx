import { useMemo } from "react";
import type { MotionSample, Point, Rep } from "../lib/repReview";
import type { compareBend, phaseWindow } from "../lib/replayInsights";
import chartUrl from "../assets/swing-atlas.webp";

function coordinates(rep: Rep) {
  const { ankle } = rep.samples[0].pose;
  const points = rep.samples.flatMap((s) => Object.values(s.pose));
  const height = Math.max(...points.map((p) => ankle.y - p.y), 0.01);
  const width = Math.max(...points.map((p) => Math.abs(p.x - ankle.x)), 0.01);
  const scale = Math.min(305 / height, 270 / width);
  return (p: Point): Point => ({
    x: 330 + (p.x - ankle.x) * scale,
    y: 375 + (p.y - ankle.y) * scale
  });
}

export function PoseTrace({
  rep,
  sample,
  trail,
  other,
  ghost
}: {
  rep: Rep;
  sample: MotionSample;
  trail: boolean;
  other?: Rep;
  ghost?: MotionSample | null;
}) {
  const project = useMemo(() => coordinates(rep), [rep]);
  const compare = useMemo(() => other && coordinates(other), [other]);
  const wristPath = useMemo(
    () =>
      rep.samples
        .map(({ pose }) => {
          const { x, y } = project(pose.wrist);
          return `${x},${y}`;
        })
        .join(" "),
    [project, rep]
  );
  const line = (pose: MotionSample["pose"], point: ReturnType<typeof coordinates>, color: string) => {
    const { ear, shoulder, elbow, wrist, hip, knee, ankle, toe } = pose;
    return (
      <g fill="none" stroke={color} strokeWidth="3">
        {[
          [toe, ankle, knee, hip, shoulder, ear],
          [shoulder, elbow, wrist]
        ].map((path, i) => (
          <polyline
            key={i}
            points={path
              .map(point)
              .map((p) => p.x + "," + p.y)
              .join(" ")}
          />
        ))}
        {Object.values(pose)
          .map(point)
          .map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={4} fill="#191c1b" />
          ))}
      </g>
    );
  };
  return (
    <div className="lab-trace">
      <svg viewBox="0 0 660 430" role="img" aria-label="2D pose trace">
        {trail && (
          <polyline
            points={wristPath}
            fill="none"
            stroke="var(--accent)"
            strokeDasharray="1 7"
            strokeLinecap="round"
            strokeWidth="3"
          />
        )}
        {compare && ghost && line(ghost.pose, compare, "#8ac7ff")}
        {line(sample.pose, project, "var(--accent)")}
      </svg>
      <small>3D unavailable · Side-view joint trace</small>
      <a download="KB-FORM-study.webp" href={chartUrl}>
        Save 4K anatomy guide
      </a>
    </div>
  );
}

export function MotionChart({
  rep,
  sample,
  comparison,
  loop,
  select
}: {
  rep: Rep;
  sample: MotionSample;
  comparison?: ReturnType<typeof compareBend>;
  loop?: ReturnType<typeof phaseWindow>;
  select: (time: number) => void;
}) {
  const first = rep.samples[0].time;
  const last = rep.samples.at(-1)!.time;
  const x = (s: { time: number }) => (660 * (s.time - first)) / (last - first);
  const range = Math.max(
    100,
    ...[...rep.samples, ...(comparison?.matched ?? [])].map((s) => Math.max(s?.hip ?? 0, s?.knee ?? 0))
  );
  const y = (angle: number) => 100 - (Math.max(0, angle) * 85) / range;
  return (
    <div className="motion-chart">
      <svg viewBox="0 0 660 110" preserveAspectRatio="none" aria-hidden="true">
        {loop && (
          <rect
            x={x({ time: loop.start })}
            width={x({ time: loop.end }) - x({ time: loop.start })}
            height={110}
            fill="#c1fa5517"
          />
        )}
        {[10, 55, 100].map((y) => (
          <path key={y} stroke="#353839" strokeDasharray="4 5" d={`M0 ${y}H660`} />
        ))}
        {(["hip", "knee"] as const).map((metric) => (
          <g key={metric} stroke={metric === "hip" ? "var(--accent)" : "#8ac7ff"} strokeWidth="2.5">
            {comparison && (
              <path
                fill="none"
                strokeDasharray="5 5"
                opacity="0.7"
                d={comparison.matched
                  .map((item, i) =>
                    item
                      ? (comparison.matched[i - 1] ? "L" : "M") + x(rep.samples[i]) + "," + y(item[metric])
                      : ""
                  )
                  .join(" ")}
              />
            )}
            <polyline fill="none" points={rep.samples.map((s) => x(s) + "," + y(s[metric])).join(" ")} />
            <circle cx={x(sample)} cy={y(sample[metric])} r="4" fill="#101211" />
          </g>
        ))}
        <path d={`M${x(sample)} 0v110`} stroke="white" />
      </svg>
      <input
        aria-label="Scrub swing"
        type="range"
        min={first}
        max={last}
        step="any"
        value={sample.time}
        aria-valuetext={`${sample.phase}, ${Math.round(sample.time - first)} milliseconds`}
        onKeyDown={(event) => {
          const offset = { ArrowUp: 1, ArrowRight: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
          if (offset) {
            event.preventDefault();
            select(rep.samples[rep.samples.indexOf(sample) + offset]?.time ?? sample.time);
          }
        }}
        onChange={(event) => select(Number(event.target.value))}
      />
    </div>
  );
}
