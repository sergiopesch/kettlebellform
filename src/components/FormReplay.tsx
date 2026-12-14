import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, RotateCcw, Target, ScanLine } from "lucide-react";
import type { Movement } from "../lib/movements";
import type { Effort, Observation } from "../lib/movementReview";

export type Clip = {
  url: string;
  extension: string;
  efforts: Effort[];
  frames: { time: number; pose: Observation | null }[];
  duration: number;
  videoOnly: boolean;
};

export function PoseTrace({ pose }: { pose: Observation | null }) {
  if (!pose) return null;
  return (
    <svg className="review-trace" aria-hidden="true">
      {pose.points.map(([x, y], i) => {
        const prev = pose.points[i - 1];
        return (
          <g key={i}>
            {prev && (
              <line x1={prev[0] * 100 + "%"} y1={prev[1] * 100 + "%"} x2={x * 100 + "%"} y2={y * 100 + "%"} />
            )}
            <circle cx={x * 100 + "%"} cy={y * 100 + "%"} r="4" />
          </g>
        );
      })}
    </svg>
  );
}

// A frame is useful only close to its capture time. Never bridge a tracking loss.
function nearest(frames: Clip["frames"], ms: number) {
  let best: Observation | null = null;
  let distance = 100;
  for (const frame of frames) {
    const d = Math.abs(frame.time - ms);
    if (d < distance) {
      best = frame.pose;
      distance = d;
    }
  }
  return best;
}

export function FormReplay({
  clip,
  movement,
  onRetake
}: {
  clip: Clip;
  movement: Movement;
  onRetake: () => void;
}) {
  const replay = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const [trace, setTrace] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [selected, setSelected] = useState(0);
  const [ratio, setRatio] = useState(16 / 9);
  const [decodable, setDecodable] = useState(true);
  const effort = clip.efforts[selected];
  const frames = clip.frames;
  useEffect(() => {
    const video = replay.current!;
    let id = 0;
    const update = () => {
      const ms = video.currentTime * 1000;
      setTime(ms);
      if (!video.paused) id = requestAnimationFrame(update);
    };
    const sync = () => {
      cancelAnimationFrame(id);
      update();
    };
    video.addEventListener("play", sync);
    video.addEventListener("seeked", sync);
    return () => {
      cancelAnimationFrame(id);
      video.removeEventListener("play", sync);
      video.removeEventListener("seeked", sync);
    };
  }, []);
  function seek(ms: number) {
    const video = replay.current!;
    video.pause();
    video.currentTime = ms / 1000;
    setTime(ms);
  }
  const metric =
    movement.id === "march"
      ? "step"
      : movement.id === "squat" || movement.id === "split"
        ? "knee"
        : movement.id === "swing" || movement.id === "rdl" || movement.id === "deadlift"
          ? "hip"
          : "elbow";
  const title = metric === "step" ? "Foot height difference" : metric + " bend";
  const current = nearest(frames, time);
  const signal = useMemo(
    () =>
      frames
        .map(({ pose, time }, i) => {
          if (!pose) return "";
          const prev = frames[i - 1];
          const command = prev?.pose && time - prev.time < 220 ? "L" : "M";
          const y = metric === "step" ? 30 - 25 * pose.step : 56 - pose[metric] * 0.29;
          return command + (1000 * time) / clip.duration + "," + y;
        })
        .join(" "),
    [frames, clip.duration, metric]
  );
  return (
    <>
      <div className="review-image" style={{ width: "min(100%, " + ratio * 38 + "dvh)" }}>
        <video
          aria-label="Recorded exercise"
          ref={replay}
          src={clip.url}
          controls
          muted
          playsInline
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoHeight) setRatio(v.videoWidth / v.videoHeight);
          }}
          onError={() => setDecodable(false)}
        />
        {trace && <PoseTrace pose={current} />}
      </div>
      {!decodable && (
        <p role="alert">This browser can’t replay this format. Save the clip to view it elsewhere.</p>
      )}
      {decodable && signal.trim() && (
        <div className="evidence">
          <div className="review-tools">
            <span>
              {title} {current && metric !== "step" ? "· " + Math.round(current[metric]) + "°" : ""}
            </span>
            <button aria-label="Pose overlay" aria-pressed={trace} onClick={() => setTrace(!trace)}>
              <ScanLine size={17} />
            </button>
            <button
              aria-label="Half-speed replay"
              aria-pressed={speed === 0.5}
              onClick={() => {
                const next = speed === 1 ? 0.5 : 1;
                setSpeed(next);
                replay.current!.playbackRate = next;
              }}
            >
              ½×
            </button>
          </div>
          <div className="review-signal">
            <svg viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true">
              {effort && (
                <rect
                  height="60"
                  x={(1000 * effort.start) / clip.duration}
                  width={(1000 * (effort.end - effort.start)) / clip.duration}
                  fill="#bafa5515"
                />
              )}
              <path
                fill="none"
                stroke="#c1fa55"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                d={signal}
              />
            </svg>
            <input
              aria-label="Seek recorded movement"
              type="range"
              value={Math.min(time, clip.duration)}
              min="0"
              max={clip.duration}
              step="1"
              onChange={(e) => seek(+e.target.value)}
            />
          </div>
        </div>
      )}
      {clip.efforts.length > 1 && (
        <nav className="rep-list" aria-label="Reviewed efforts">
          {clip.efforts.map((rep, i) => (
            <button
              key={rep.start}
              aria-pressed={i === selected}
              onClick={() => {
                setSelected(i);
                seek(rep.findings[0].time);
              }}
            >
              {movement.id === "march" ? "Pair" : "Rep"} {i + 1}
            </button>
          ))}
        </nav>
      )}
      {effort ? (
        <div className="practice-results">
          {effort.findings.map(({ cue, time: at, positive }) => (
            <button key={cue} disabled={!decodable} onClick={() => seek(at)}>
              {positive ? <Check /> : <Target />}
              <span>
                <strong>{positive ? "Keep" : "Try next"}</strong>
                {cue}
              </span>
              <time>{(at / 1000).toFixed(1)}s</time>
            </button>
          ))}
        </div>
      ) : (
        <p role="status">
          {clip.videoOnly
            ? "Video only. Motion tracking was unavailable."
            : "No clear movement to assess. Keep one person in frame and show a full rep from start to return."}
        </p>
      )}
      <footer>
        <button className="record-action" onClick={onRetake}>
          <RotateCcw /> Record again
        </button>
        <a download={"KB-FORM-" + movement.id + "." + clip.extension} href={clip.url}>
          <Download />
          Save clip
        </a>
      </footer>
      <p>2D estimates only. Load, pain and injury risk can’t be assessed.</p>
    </>
  );
}
