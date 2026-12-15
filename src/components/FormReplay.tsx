import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Columns2, Download, Pause, Play, Repeat1, RotateCcw, Target, ScanLine } from "lucide-react";
import { study } from "./studyDisplay";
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

// Capture timestamps are monotonic. Locate the first sample at or after
// this playback time, including any missing observation.
function lowerBound(frames: Clip["frames"], ms: number) {
  let lo = 0,
    hi = frames.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (frames[mid].time < ms) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// A frame is useful only close to its capture time. Never bridge a tracking loss.
function nearest(frames: Clip["frames"], ms: number) {
  const i = lowerBound(frames, ms);
  const before = frames[i - 1],
    after = frames[i];
  const closest = before && (!after || ms - before.time <= after.time - ms) ? before : after;
  return closest && Math.abs(closest.time - ms) < 100 ? closest.pose : null;
}

function retryHint(clip: Clip, movement: Movement) {
  if (clip.videoOnly) return "Tracking wasn’t available. Keep this clip or try again.";
  if (!clip.frames.length) return "Wait for “Tracking motion” before starting your recording.";
  if (!clip.frames.some((frame) => frame.pose))
    return "Keep your whole body in view. Wait for the joint markers before recording.";
  return movement.id === "march"
    ? "Face the camera alone. Show both feet lifting in turn, then return to standing."
    : "Stand side-on and alone in frame. Include a full rep from start to return.";
}

// A manual reference stays independent of the video timeline. The poses are
// examples, so don't infer a phase match from the clip's elapsed time.
function PoseReference({ movement }: { movement: Movement }) {
  const [index, setIndex] = useState(0);
  const [, phase, cue] = movement.steps[index];
  return (
    <section className="pose-reference" aria-label="Example poses">
      <img src={study(movement.id, index)} alt={movement.title + " · " + phase} />
      <div aria-live="polite">
        <small>Example · {phase}</small>
        <p>{cue}</p>
      </div>
      <nav aria-label="Choose example phase">
        {movement.steps.map(([, name], i) => (
          <button key={name} aria-pressed={i === index} onClick={() => setIndex(i)}>
            {name}
          </button>
        ))}
      </nav>
    </section>
  );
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
  const [playing, setPlaying] = useState(false);
  const [compare, setCompare] = useState(false);
  const [trace, setTrace] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [selected, setSelected] = useState(0);
  const [loop, setLoop] = useState(false);
  const [ratio, setRatio] = useState(16 / 9);
  const [decodable, setDecodable] = useState(true);
  const effort = clip.efforts[selected];
  const frames = clip.frames;
  const unit = movement.id === "march" ? "Pair" : "Rep";
  useEffect(() => {
    const video = replay.current!;
    let id = 0;
    function update() {
      const ms = video.currentTime * 1000;
      if (loop && effort && !video.paused && ms >= effort.end) {
        video.currentTime = effort.start / 1000;
        setTime(effort.start);
        return;
      }
      setTime(ms);
      // Show the cues for the moving rep. Keep the current selection in a gap
      // or if the end of one return overlaps the lead-in of the next rep.
      if (!loop && effort && (ms < effort.start || ms > effort.end)) {
        const next = clip.efforts.findIndex((e) => ms >= e.start && ms <= e.end);
        if (next !== -1) setSelected(next);
      }
    }
    // Only update the graph and trace for a newly presented frame. This
    // avoids repainting at display rate (especially during slow motion).
    const byFrame = typeof video.requestVideoFrameCallback === "function";
    function tick() {
      update();
      if (!video.paused) {
        id = byFrame ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
      }
    }
    function cancel() {
      if (byFrame) video.cancelVideoFrameCallback(id);
      else cancelAnimationFrame(id);
    }
    const sync = () => {
      cancel();
      tick();
    };
    const onEnd = () => {
      if (loop && effort) {
        video.currentTime = effort.start / 1000;
        void video.play().catch(() => setLoop(false));
      }
    };
    video.addEventListener("play", sync);
    video.addEventListener("pause", sync);
    video.addEventListener("seeked", sync);
    video.addEventListener("ended", onEnd);
    if (!video.paused) sync();
    return () => {
      cancel();
      video.removeEventListener("play", sync);
      video.removeEventListener("pause", sync);
      video.removeEventListener("seeked", sync);
      video.removeEventListener("ended", onEnd);
    };
  }, [loop, effort, clip.efforts]);
  function seek(ms: number) {
    const video = replay.current!;
    video.pause();
    video.currentTime = ms / 1000;
    setTime(ms);
  }
  function scrub(ms: number) {
    if (effort && (ms < effort.start || ms > effort.end)) setLoop(false);
    seek(ms);
  }
  function toggleLoop() {
    setLoop(!loop);
    if (!loop && effort) {
      const video = replay.current!;
      video.currentTime = effort.start / 1000;
      void video.play().catch(() => setLoop(false));
    }
  }
  const metric =
    movement.id === "march"
      ? "step"
      : movement.id === "squat" || movement.id === "split"
        ? "knee"
        : movement.id === "swing" || movement.id === "rdl" || movement.id === "deadlift"
          ? "hip"
          : "elbow";
  const title = metric === "step" ? "Ankle heights" : metric + " bend";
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
        .join(" ")
        .trim(),
    [frames, clip.duration, metric]
  );
  return (
    <>
      <div className="replay-grid">
        <div className="replay-screen">
          <div className="review-image" style={{ width: "min(100%, " + ratio * 39 + "dvh)" }}>
            <video
              aria-label="Recorded exercise"
              ref={replay}
              src={clip.url}
              controls={!signal}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              muted
              playsInline
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoHeight) setRatio(v.videoWidth / v.videoHeight);
              }}
              onRateChange={(e) => setSpeed(e.currentTarget.playbackRate)}
              onError={() => setDecodable(false)}
            />
            {trace && decodable && <PoseTrace pose={current} />}
          </div>
          {!decodable ? (
            <p role="alert">This browser can’t replay this format. Save the clip to view it elsewhere.</p>
          ) : (
            <>
              <div className="review-tools">
                <span>
                  {signal ? title : "Replay"}{" "}
                  {current && metric !== "step" && <b>{Math.round(current[metric])}°</b>}
                </span>
                {signal && <time>{(time / 1000).toFixed(1)}s</time>}
                <button
                  aria-label={compare ? "Return to review" : "Compare with example"}
                  className="compare-example"
                  title={compare ? "Return to review" : "Compare with example"}
                  aria-expanded={compare}
                  onClick={() => {
                    if (!compare) replay.current?.pause();
                    setCompare(!compare);
                  }}
                >
                  <Columns2 size={16} />
                  {compare ? "Review" : "Compare"}
                </button>
                {signal && (
                  <button
                    aria-label="Pose overlay"
                    title="Pose overlay"
                    aria-pressed={trace}
                    onClick={() => setTrace(!trace)}
                  >
                    <ScanLine size={17} />
                  </button>
                )}
                <button
                  aria-label="Half-speed replay"
                  title="Half-speed replay"
                  aria-pressed={speed === 0.5}
                  onClick={() => {
                    replay.current!.playbackRate = speed === 0.5 ? 1 : 0.5;
                  }}
                >
                  ½×
                </button>
              </div>
              {signal && (
                <div className="replay-timeline">
                  <button
                    className="replay-toggle"
                    aria-label={playing ? "Pause clip" : "Play clip"}
                    onClick={() => {
                      const video = replay.current!;
                      if (video.paused)
                        void video.play().catch((error) => {
                          if (error.name !== "AbortError") setDecodable(false);
                        });
                      else video.pause();
                    }}
                  >
                    {playing ? (
                      <Pause size={17} fill="currentColor" />
                    ) : (
                      <Play size={17} fill="currentColor" />
                    )}
                  </button>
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
                        stroke="var(--accent)"
                        strokeWidth="2"
                        vectorEffect="non-scaling-stroke"
                        d={signal}
                      />
                    </svg>
                    {effort?.findings.map((cue) => (
                      <i
                        key={cue.cue}
                        aria-hidden="true"
                        style={{
                          left: (cue.time * 100) / clip.duration + "%",
                          background: cue.positive ? "var(--accent)" : "#ffba74"
                        }}
                      />
                    ))}
                    <input
                      aria-label="Seek recorded movement"
                      aria-valuetext={(time / 1000).toFixed(1) + " seconds"}
                      type="range"
                      value={Math.min(time, clip.duration)}
                      min="0"
                      max={clip.duration}
                      step="1"
                      onKeyDown={(e) => {
                        // Step between sampled instants. One millisecond steps
                        // would appear motionless on real camera recordings.
                        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                        e.preventDefault();
                        const forward = e.key === "ArrowRight";
                        const next =
                          frames[forward ? lowerBound(frames, time + 1) : lowerBound(frames, time - 1) - 1];
                        scrub(next?.time ?? (forward ? clip.duration : 0));
                      }}
                      onChange={(e) => scrub(+e.target.value)}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        <div className="review-analysis">
          {compare && decodable ? (
            <PoseReference movement={movement} />
          ) : effort ? (
            <>
              <div className="effort-header">
                <small>
                  {unit} {selected + 1} of {clip.efforts.length}
                </small>
                {decodable && (
                  <button
                    aria-label="Loop selected effort"
                    title="Replay this effort on repeat"
                    aria-pressed={loop}
                    onClick={toggleLoop}
                  >
                    <Repeat1 size={16} /> Loop
                  </button>
                )}
              </div>
              {clip.efforts.length > 1 && (
                <nav className="rep-list" aria-label="Reviewed efforts">
                  {clip.efforts.map((rep, i) => (
                    <button
                      key={rep.start}
                      aria-pressed={i === selected}
                      onClick={() => {
                        setSelected(i);
                        if (decodable) seek(rep.findings[0].time);
                      }}
                    >
                      {unit} {i + 1}
                    </button>
                  ))}
                </nav>
              )}
              <div className="practice-results">
                {effort.findings.map(({ cue, time: at, positive }) => (
                  <button
                    key={cue}
                    disabled={!decodable}
                    title={"Jump to " + (at / 1000).toFixed(1) + " seconds"}
                    onClick={() => seek(at)}
                    className={positive ? "kept" : "next"}
                  >
                    {positive ? <Check /> : <Target />}
                    <span>
                      <strong>{positive ? "Keep" : "Try next"}</strong>
                      {cue}
                    </span>
                    <time>{(at / 1000).toFixed(1)}s</time>
                  </button>
                ))}
              </div>
              <p className="capture-note">2D estimates only. Load, pain and injury risk can’t be assessed.</p>
            </>
          ) : (
            <div className="no-effort" role="status">
              <ScanLine />
              <h3>{clip.videoOnly ? "Video only" : "No clear movement to assess"}</h3>
              <p>{retryHint(clip, movement)}</p>
            </div>
          )}
        </div>
      </div>
      <footer>
        <button className="record-action" onClick={onRetake}>
          <RotateCcw /> Record again
        </button>
        <a download={"KB-FORM-" + movement.id + "." + clip.extension} href={clip.url}>
          <Download /> Save clip
        </a>
      </footer>
    </>
  );
}
