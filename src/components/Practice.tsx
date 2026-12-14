import { useLayoutEffect, useEffect, useRef, useState } from "react";
import { Camera, Check, Download, RotateCcw, Square, Target, X } from "lucide-react";
import type { Movement } from "../lib/movements";
import { observe, reviewMotion, type Finding, type Observation } from "../lib/movementReview";
import type { PoseWorkerResponse, PoseWorkerRequest } from "../workers/poseProtocol";
import "./Practice.css";

type Clip = { url: string; extension: string; findings: Finding[] | null };
type Props = { movement: Movement; onClose: () => void };
const limit = 20;
const release = (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop());

export default function Practice({ movement, onClose }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const [clip, setClip] = useState<Clip | null>(null);
  const replay = useRef<HTMLVideoElement>(null);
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
    <dialog className="practice" aria-labelledby="practice-title" ref={modal} onCancel={onClose}>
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
        <>
          <video aria-label="Recorded exercise" ref={replay} src={clip.url} controls muted playsInline />
          {clip.findings ? (
            <div className="practice-results">
              {clip.findings.map(({ cue, time, positive }) => (
                <button
                  key={cue}
                  onClick={() => {
                    const v = replay.current!;
                    v.pause();
                    v.currentTime = time / 1000;
                  }}
                >
                  {positive ? <Check /> : <Target />}
                  <span>
                    <strong>{positive ? "Keep" : "Try next"}</strong>
                    {cue}
                  </span>
                  <time>{(time / 1000).toFixed(1)}s</time>
                </button>
              ))}
            </div>
          ) : (
            <p role="status">
              No clear movement to assess. Keep one person in frame and show a full rep from start to return.
            </p>
          )}
          <footer>
            <button className="record-action" onClick={() => setClip(null)}>
              <RotateCcw /> Record again
            </button>
            <a download={"KB-FORM-" + movement.id + "." + clip.extension} href={clip.url}>
              <Download />
              Save clip
            </a>
          </footer>
          <p>2D estimates only. Load, pain and injury risk can’t be assessed.</p>
        </>
      ) : (
        <Capture movement={movement} onClip={setClip} />
      )}
    </dialog>
  );
}

type Status = "idle" | "opening" | "preview" | "recording" | "finishing";
function Capture({ movement, onClip }: { movement: Movement; onClip: (clip: Clip) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [tracking, setTracking] = useState("");
  const control = useRef<{ start: () => void; stop: () => void; dispose: () => void } | null>(null);
  const framing =
    movement.id === "march" ? "Face the camera. Show both feet." : "Side view. Right side closest to camera.";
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
    setStatus("opening");
    setError("");
    setSeconds(0);
    let stream: MediaStream | undefined, worker: Worker | undefined, recorder: MediaRecorder | undefined;
    let disposed = false,
      busy = false,
      started: number | undefined,
      lastTime = -1,
      frameId = 0;
    let timer = 0,
      pump = 0,
      timeout = 0;
    const frames: (Observation | null)[] = [],
      chunks: Blob[] = [];
    function releaseDevices() {
      window.clearInterval(pump);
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
      setStatus("finishing");
      recorder.stop();
      releaseDevices();
    }
    function unavailable() {
      if (disposed || !worker) return;
      window.clearInterval(pump);
      window.clearTimeout(timeout);
      worker.terminate();
      worker = undefined;
      setTracking("Tracking unavailable · Video only");
    }
    async function sample() {
      if (!worker || busy || preview.readyState < 2 || preview.currentTime === lastTime) return;
      lastTime = preview.currentTime;
      window.clearTimeout(timeout);
      busy = true;
      const now = performance.now(),
        origin = started;
      try {
        const frame = await createImageBitmap(preview);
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
        timeout = window.setTimeout(unavailable, 4000);
      } catch {
        unavailable();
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
          const o = observe(movement.id, data, preview.videoWidth, preview.videoHeight);
          if (data.jobId === 2) frames.push(o);
          setTracking(o ? "Tracking motion" : data.poseCount > 1 ? "One person only" : "Check framing");
          timeout = window.setTimeout(() => {
            if (worker) setTracking("Check camera");
          }, 800);
        };
        worker.postMessage({ type: "initialize", preferCpu: true } satisfies PoseWorkerRequest);
        timeout = window.setTimeout(unavailable, 15000);
      } catch {
        worker?.terminate();
        worker = undefined;
        setTracking("Tracking unavailable · Video only");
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
            findings: reviewMotion(movement.id, frames)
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
    control.current = { start, stop, dispose };
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      fail("Camera recording needs HTTPS or localhost and a compatible browser.");
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: "user", width: { ideal: 960 }, height: { ideal: 540 } }
      });
      if (disposed) {
        release(stream);
        return;
      }
      stream.getVideoTracks()[0].onended = stop;
      preview.srcObject = stream;
      await preview.play();
      if (disposed) return;
      setStatus("preview");
      track();
    } catch {
      fail("Camera unavailable. Check permissions and close other camera apps.");
    }
  }
  const active = status === "recording";
  return (
    <>
      <p>{framing} Keep your whole body in view. Show one full rep.</p>
      <div className="practice-live" hidden={status === "idle" || status === "opening"}>
        <video ref={video} muted playsInline aria-label="Live preview" />
        <span>{tracking}</span>
        {active && <strong>● REC {seconds}s</strong>}
      </div>
      {error && <p role="alert">{error}</p>}
      <footer>
        {status === "idle" || status === "opening" ? (
          <button className="record-action" disabled={status === "opening"} onClick={enable}>
            <Camera />
            {status === "opening" ? "Opening…" : "Enable camera"}
          </button>
        ) : active ? (
          <button className="record-action" onClick={() => control.current?.stop()}>
            <Square fill="currentColor" />
            Stop recording
          </button>
        ) : (
          <button
            className="record-action"
            disabled={status !== "preview"}
            onClick={() => control.current?.start()}
          >
            {status === "preview" ? "Start recording" : "Finishing…"}
          </button>
        )}
        <span>{limit}s max · No audio</span>
      </footer>
      <p>Processed on this device. Closing discards unsaved video.</p>
    </>
  );
}
