import { useLayoutEffect, useEffect, useRef, useState } from "react";
import { Camera, ChevronLeft, LockKeyhole, Timer, Square, X } from "lucide-react";
import type { Movement } from "../lib/movements";
import { observe, reviewSet, type Observation } from "../lib/movementReview";
import type { PoseWorkerResponse, PoseWorkerRequest } from "../workers/poseProtocol";
import { FormReplay, PoseTrace, type Clip } from "./FormReplay";
import { cover } from "./studyDisplay";
import "./Practice.css";

type Settings = { side: "left" | "right"; delay: boolean; rear: boolean };

function framingHint(movement: Movement) {
  switch (movement.id) {
    case "swing":
      return "Leave room for the bell in front and behind.";
    case "march":
      return "Face the camera. Keep both feet visible as you step.";
    case "press":
    case "push":
      return "Use the near arm. Leave room for the bell overhead.";
    case "row":
      return "Use the arm nearest the camera. Show the full pull.";
    case "split":
      return "Put the leg nearest the camera in front.";
    default:
      return "Keep hands and feet in view through the full rep.";
  }
}

type Props = { movement: Movement; onClose: () => void };
const limit = 20;
const release = (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop());

export default function Practice({ movement, onClose }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const [clip, setClip] = useState<Clip | null>(null);
  const [settings, setSettings] = useState<Settings>({ side: "right", delay: false, rear: false });

  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip.url);
    },
    [clip]
  );
  return (
    <dialog
      className="practice"
      data-review={!!clip}
      aria-labelledby="practice-title"
      ref={modal}
      onCancel={onClose}
    >
      <header>
        <div>
          <small>{clip ? "Form review" : "Record form"}</small>
          <h2 id="practice-title">{movement.title}</h2>
        </div>
        <button aria-label="Close recorder" onClick={onClose}>
          <X />
        </button>
      </header>
      {clip ? (
        <FormReplay movement={movement} clip={clip} onRetake={() => setClip(null)} />
      ) : (
        <Capture movement={movement} onClip={setClip} settings={settings} update={setSettings} />
      )}
    </dialog>
  );
}

type Status = "idle" | "opening" | "preview" | "countdown" | "recording" | "finishing";
function Capture({
  movement,
  onClip,
  settings,
  update
}: {
  movement: Movement;
  onClip: (clip: Clip) => void;
  settings: Settings;
  update: (value: Settings) => void;
}) {
  const { side, delay, rear } = settings;
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [pose, setPose] = useState<Observation | null>(null);
  const [ratio, setRatio] = useState(16 / 9);
  const [tracking, setTracking] = useState("");
  const control = useRef<{ start: () => void; stop: () => void; dispose: () => void } | null>(null);
  const march = movement.id === "march";
  const framing = march ? "Front view" : (side === "left" ? "Left" : "Right") + " side closest to camera";
  const back = () => {
    control.current?.dispose();
    setStatus("idle");
  };
  useEffect(() => {
    const hide = () => {
      if (document.hidden) control.current?.stop();
    };
    const leave = () => control.current?.stop();
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hide);
      control.current?.dispose();
    };
  }, []);
  async function enable() {
    const preview = video.current!;
    if (control.current) return;
    setPose(null);
    setTracking("");
    setStatus("opening");
    setError("");
    setSeconds(0);
    let stream: MediaStream | undefined, worker: Worker | undefined, recorder: MediaRecorder | undefined;
    let duration = 0,
      videoOnly = false;
    let disposed = false,
      busy = false,
      started: number | undefined,
      lastTime = -1,
      frameId = 0;
    let timer = 0,
      watchdog = 0,
      pump = 0,
      stale = 0,
      timeout = 0;
    const frames: Clip["frames"] = [],
      chunks: Blob[] = [];
    function releaseDevices() {
      window.clearInterval(watchdog);
      window.clearInterval(pump);
      window.clearTimeout(stale);
      window.clearInterval(timer);
      window.clearTimeout(timeout);
      worker?.terminate();
      worker = undefined;
      if (stream) release(stream);
      preview.srcObject = null;
    }
    function dispose() {
      disposed = true;
      if (recorder?.state === "recording") recorder.stop();
      releaseDevices();
      control.current = null;
    }
    function fail(reason: string) {
      if (disposed) return;
      dispose();
      setError(reason);
      setStatus("idle");
    }
    function stop() {
      if (disposed || recorder?.state === "inactive") return;
      if (!recorder) {
        fail("Camera paused. Enable it to try again.");
        return;
      }
      duration = performance.now() - started!;
      setStatus("finishing");
      recorder.stop();
      releaseDevices();
    }
    function unavailable() {
      if (disposed) return;
      window.clearInterval(pump);
      window.clearTimeout(stale);
      window.clearTimeout(timeout);
      worker?.terminate();
      worker = undefined;
      videoOnly = true;
      setPose(null);
      setTracking("Tracking unavailable · Video only");
    }
    async function sample() {
      if (!worker || busy || preview.readyState < 2 || preview.currentTime === lastTime) return;
      lastTime = preview.currentTime;
      window.clearTimeout(timeout);
      busy = true;
      timeout = window.setTimeout(unavailable, 4000);
      const now = performance.now(),
        origin = started;
      let frame: ImageBitmap | undefined;
      try {
        frame = await createImageBitmap(preview);
        if (!worker || origin !== started) {
          frame.close();
          busy = false;
          return;
        }
        worker.postMessage(
          {
            type: "frame",
            channel: "live",
            jobId: origin === undefined ? 1 : 2,
            frameId: ++frameId,
            frame,
            engineTimestamp: now,
            sourceTimestamp: origin === undefined ? 0 : now - origin
          } satisfies PoseWorkerRequest,
          [frame]
        );
      } catch {
        frame?.close();
        if (worker) unavailable();
      }
    }
    function track() {
      setTracking("Preparing tracking…");
      try {
        worker = new Worker(new URL("../workers/poseWorker.ts", import.meta.url), { type: "module" });
        worker.onerror = unavailable;
        worker.onmessage = ({ data }: MessageEvent<PoseWorkerResponse>) => {
          if (!worker) return;
          window.clearTimeout(timeout);
          if (data.type === "error") {
            unavailable();
            return;
          }
          if (data.type === "ready") {
            pump = window.setInterval(sample, 83);
            return;
          }
          busy = false;
          const o =
            performance.now() - data.engineTimestamp > 500
              ? null
              : observe(movement.id, data, preview.videoWidth, preview.videoHeight, side);
          setPose(o);
          if (data.jobId === 2) frames.push({ time: data.sourceTimestamp, pose: o });
          setTracking(o ? "Tracking motion" : data.poseCount > 1 ? "One person only" : "Check framing");
          window.clearTimeout(stale);
          stale = window.setTimeout(() => {
            if (worker) {
              setPose(null);
              setTracking("Check camera");
            }
          }, 500);
        };
        worker.postMessage({ type: "initialize", preferCpu: true } satisfies PoseWorkerRequest);
        timeout = window.setTimeout(unavailable, 15000);
      } catch {
        unavailable();
      }
    }
    function start() {
      if (!stream || disposed || recorder) return;
      try {
        const mimeType = ["video/webm;codecs=vp8", "video/mp4", "video/webm"].find((type) =>
          MediaRecorder.isTypeSupported(type)
        );
        recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        recorder.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        recorder.onerror = () => fail("Couldn’t record video. Try another browser.");
        recorder.onstop = () => {
          if (disposed) return;
          releaseDevices();
          if (!chunks.length) {
            fail("No video was captured. Please try again.");
            return;
          }
          const type = chunks[0].type || recorder!.mimeType;
          onClip({
            url: URL.createObjectURL(new Blob(chunks, { type })),
            extension: type.includes("mp4") ? "mp4" : "webm",
            efforts: videoOnly
              ? []
              : reviewSet(
                  movement.id,
                  frames.map((f) => f.pose)
                ),
            frames: videoOnly ? [] : frames,
            duration: Math.max(1, duration || performance.now() - started!),
            videoOnly
          });
        };
        recorder.start();
        started = performance.now();
        setStatus("recording");
        timer = window.setInterval(() => {
          const elapsed = Math.floor((performance.now() - started!) / 1000);
          setSeconds(elapsed);
          if (elapsed >= limit) stop();
        }, 200);
      } catch {
        fail("Recording is unavailable in this browser.");
      }
    }
    function prepare() {
      if (!delay) {
        start();
        return;
      }
      setStatus("countdown");
      setSeconds(5);
      const deadline = performance.now() + 5000;
      timer = window.setInterval(() => {
        const left = Math.ceil((deadline - performance.now()) / 1000);
        if (left > 0) {
          setSeconds(left);
          return;
        }
        window.clearInterval(timer);
        setSeconds(0);
        start();
      }, 100);
    }
    control.current = { start: prepare, stop, dispose };
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      fail("Camera recording needs HTTPS or localhost and a compatible browser.");
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: rear ? { exact: "environment" } : { ideal: "user" },
          width: { ideal: 960 },
          height: { ideal: 540 }
        }
      });
      if (disposed) {
        release(stream);
        return;
      }
      const trackSource = stream.getVideoTracks()[0];
      if (!trackSource || trackSource.readyState === "ended") {
        fail("No live camera found. Reconnect the camera and try again.");
        return;
      }
      trackSource.onended = stop;
      // A granted camera can stall without ever resolving play() or ending its track.
      // Stop the device even if the pose worker has already fallen back to video only.
      let lastPreview = -1;
      let lastProgress = performance.now();
      watchdog = window.setInterval(() => {
        if (preview.readyState >= 2 && lastPreview !== preview.currentTime) {
          lastProgress = performance.now();
          lastPreview = preview.currentTime;
        } else if (performance.now() - lastProgress > 8000) {
          if (recorder) stop();
          else fail("The camera stopped sending frames. Reconnect it and try again.");
        }
      }, 1000);
      preview.srcObject = stream;
      await preview.play();
      if (disposed) return;
      if (preview.videoHeight) setRatio(preview.videoWidth / preview.videoHeight);
      setStatus("preview");
      track();
    } catch (e) {
      if (e instanceof DOMException && e.name === "NotAllowedError") {
        fail("Camera access blocked. Allow camera access in this site’s settings and try again.");
      } else if (
        rear &&
        e instanceof DOMException &&
        ["OverconstrainedError", "NotFoundError"].includes(e.name)
      ) {
        fail("No rear camera found. Select Front and try again.");
      } else fail("Camera unavailable. Check permissions and close other camera apps.");
    }
  }
  const active = status === "recording";
  const setup = status === "idle" || status === "opening";
  const opening = status === "opening";
  return (
    <>
      {setup && (
        <>
          <div className="capture-guide">
            <div aria-hidden="true" className="capture-example">
              <img
                src={cover(movement)}
                alt=""
                width="164"
                height="164"
                style={{ transform: !march && side === "left" ? "scaleX(-1)" : undefined }}
              />
            </div>
            <div>
              <h3>{framing}</h3>
              <p>{framingHint(movement)}</p>
              {!march && (
                <div className="camera-options" role="group" aria-label="Working side">
                  {(["left", "right"] as const).map((s) => (
                    <button
                      key={s}
                      disabled={opening}
                      aria-pressed={s === side}
                      onClick={() => update({ ...settings, side: s })}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="camera-row">
            <div role="group" className="camera-options" aria-label="Camera">
              <Camera size={16} aria-hidden="true" />
              <button
                disabled={opening}
                aria-pressed={!rear}
                onClick={() => update({ ...settings, rear: false })}
              >
                Front
              </button>
              <button
                disabled={opening}
                aria-pressed={rear}
                onClick={() => update({ ...settings, rear: true })}
              >
                Rear
              </button>
            </div>
            <button
              className="camera-delay"
              disabled={opening}
              aria-pressed={delay}
              onClick={() => update({ ...settings, delay: !delay })}
            >
              <Timer size={17} /> 5s timer
            </button>
          </div>
        </>
      )}
      <div
        className="practice-live review-image"
        style={{ width: "min(100%, " + ratio * 49 + "dvh)" }}
        hidden={setup}
      >
        <video
          ref={video}
          muted
          playsInline
          aria-label="Live preview"
          onResize={(event) => {
            const v = event.currentTarget;
            if (v.videoHeight) setRatio(v.videoWidth / v.videoHeight);
          }}
        />
        <PoseTrace pose={pose} />
        {status === "countdown" && (
          <b className="countdown" role="timer">
            {seconds}
          </b>
        )}
        {active && (
          <>
            <strong>● REC {seconds}s</strong>
            <div
              className="capture-meter"
              aria-hidden="true"
              style={{ transform: "scaleX(" + seconds / limit + ")" }}
            />
          </>
        )}
      </div>
      {!setup && (
        <div className="camera-info">
          <span role="status" data-tracked={!!pose}>
            {tracking}
          </span>
          <span>{status === "countdown" ? "Get ready" : framing}</span>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        {setup ? (
          <>
            <button className="record-action" disabled={opening} onClick={enable}>
              <Camera /> {opening ? "Opening…" : "Enable camera"}
            </button>
            {opening ? (
              <button className="setup-back" onClick={back}>
                Cancel
              </button>
            ) : (
              <span>{limit}s max · No audio</span>
            )}
          </>
        ) : status === "countdown" ? (
          <button className="record-action" onClick={back}>
            Cancel
          </button>
        ) : active ? (
          <button className="record-action" onClick={() => control.current?.stop()}>
            <Square fill="currentColor" /> Stop recording
          </button>
        ) : (
          <>
            <button
              className="record-action"
              disabled={status !== "preview"}
              onClick={() => control.current?.start()}
            >
              {status === "preview" ? "Start recording" : "Finishing…"}
            </button>
            {status === "preview" && (
              <button className="setup-back" onClick={back}>
                <ChevronLeft /> Setup
              </button>
            )}
          </>
        )}
      </footer>
      <p className="capture-note">
        <LockKeyhole />
        On device only. Closing discards unsaved video.
      </p>
    </>
  );
}
