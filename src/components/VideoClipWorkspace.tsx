import {
  CircleAlert,
  CircleCheck,
  ChevronLeft,
  ChevronRight,
  Crop,
  Eye,
  EyeOff,
  Film,
  Info,
  LockKeyhole,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  ScanLine,
  Scaling,
  Trash2,
  Upload,
  X
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  ClipAnalysisOptions,
  ClipAnalysisProgress,
  ClipAnalysisRunResult,
  ModelStatus
} from "../hooks/usePoseCoach";
import { CLIP_SUMMARY_THRESHOLDS, buildClipAnalysisSummary } from "../lib/clipAnalysis";
import { drawPoseOverlay } from "../lib/drawing";
import { midpoint2, type Vec2 } from "../lib/geometry";
import {
  VIDEO_CLIP_LIMITS,
  clampCropRect,
  clampTrimRange,
  getCropPixels,
  getInferenceDimensions,
  getVideoMediaErrorMessage,
  mapAnalysisToSource,
  validateVideoFile,
  validateVideoMetadata,
  type NormalizedCropRect
} from "../lib/videoClip";
import type { AnatomyLayerState } from "../types";
import { POSE } from "../lib/landmarks";
import { MAX_TRACKING_GAP_MS } from "../lib/swingAnalyzer";
import { ErrorBoundary } from "./ErrorBoundary";
import { RepRecorder } from "../lib/repReview";
import { KettlebellSwingLoader } from "./KettlebellSwingLoader";
import "./ClipWorkspace.css";

const SwingLab = lazy(() => import("./SwingLab"));

type VideoClipWorkspaceProps = {
  onClipReady?: () => void;
  modelStatus: ModelStatus;
  modelError: string;
  analyzeClip: (options: ClipAnalysisOptions) => Promise<ClipAnalysisRunResult>;
  cancelClipAnalysis: () => void;
  onClose: () => void;
};

type ClipSource = {
  url: string;
  name: string;
  size: number;
  duration: number | null;
  width: number | null;
  height: number | null;
};

type WorkspaceStage = "editing" | "analyzing" | "result";
type DragState = {
  pointerId: number;
  mode: "move" | "resize";
  startClientX: number;
  startClientY: number;
  initialCrop: NormalizedCropRect;
};

const INITIAL_CROP: NormalizedCropRect = { x: 0.14, y: 0.04, width: 0.72, height: 0.92 };
const EMPTY_PROGRESS: ClipAnalysisProgress = {
  stage: "preparing",
  progress: 0,
  processedFrames: 0,
  expectedFrames: 0
};
const RESULT_LAYERS: AnatomyLayerState = {
  body: false,
  muscles: false,
  skeleton: true,
  trail: true
};
const METADATA_TIMEOUT_MS = 8_000;

function formatClipTime(seconds: number, digits = 1): string {
  const scale = 10 ** digits;
  const time = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds * scale)) : 0;
  const minutes = Math.floor(time / (60 * scale));
  const remainder = (time % (60 * scale)) / scale;
  return `${String(minutes).padStart(2, "0")}:${remainder.toFixed(digits).padStart(3 + digits, "0")}`;
}

function buildReview(run: ClipAnalysisRunResult, sourceCrop: NormalizedCropRect, aspect: number) {
  const summary = buildClipAnalysisSummary(
    run.samples.map(({ analysis, sourceTimestamp }) => ({ ...analysis, sourceTimestamp })),
    run.processedFrames
  );
  const recorder = new RepRecorder();
  if (summary.status === "assessed") {
    for (const sample of run.samples) {
      recorder.record(sample.analysis, sample.sourceTimestamp, aspect);
    }
  }
  const reps = recorder.snapshot();
  // Keep only frames reachable from a completed trace or a recurring cue.
  const times = new Map(reps.flatMap((rep) => rep.samples.map((sample) => [sample.time, rep.number] as const)));
  for (const signal of summary.signals) {
    for (const item of signal.evidence ?? []) times.set(item.sourceTimestamp, item.rep);
  }
  // Build trails in source order. A skipped or unreliable observation breaks
  // the trail even if both adjacent frames were kept for replay.
  let path: Vec2[] = [];
  const frames = run.samples.flatMap(({ sourceTimestamp, analysis }, i) => {
    const rep = times.get(sourceTimestamp);
    if (rep === undefined) {
      path = [];
      return [];
    }
    const previous = run.samples[i - 1];
    if (!previous || previous.analysis.attemptStart !== analysis.attemptStart ||
        sourceTimestamp - previous.sourceTimestamp > MAX_TRACKING_GAP_MS) path = [];
    const mapped = mapAnalysisToSource(analysis, sourceCrop);
    const visible = [POSE.leftWrist, POSE.rightWrist].every((index) => {
      const point = analysis.landmarks[index];
      return point?.visibility >= 0.3 && point.visibility <= 1 &&
        point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
    });
    if (visible && analysis.assessmentStatus === "assessed" && analysis.phase !== "waiting" &&
        analysis.confidence >= CLIP_SUMMARY_THRESHOLDS.minimumFrameConfidence) {
      path = [...path, midpoint2(mapped.landmarks[POSE.leftWrist], mapped.landmarks[POSE.rightWrist])];
    } else {
      path = [];
    }
    return [{ sourceTimestamp, analysis: mapped, path, rep }];
  });
  return { summary, reps, frames };
}

type ClipReview = ReturnType<typeof buildReview>;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 MB";
  }
  return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export default function VideoClipWorkspace({
  onClipReady,
  modelStatus,
  modelError,
  analyzeClip,
  cancelClipAnalysis,
  onClose
}: VideoClipWorkspaceProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const uploadButtonRef = useRef<HTMLButtonElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const loaderRef = useRef<HTMLDivElement | null>(null);
  const editorHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const resultHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const runId = useRef(0);
  const playId = useRef(0);
  const [draggingFile, setDraggingFile] = useState(false);
  const [position, setPosition] = useState(0);
  const [clip, setClip] = useState<ClipSource | null>(null);
  const [stage, setStage] = useState<WorkspaceStage>("editing");
  const [trim, setTrim] = useState({ start: 0, end: 10 });
  const [crop, setCrop] = useState<NormalizedCropRect>(INITIAL_CROP);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState<"selection" | "source" | null>(null);
  const [progress, setProgress] = useState<ClipAnalysisProgress>(EMPTY_PROGRESS);
  const [review, setReview] = useState<ClipReview | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [overlay, setOverlay] = useState(true);
  const frame = review?.frames[frameIndex];

  const pausePlayback = useCallback(() => {
    playId.current++;
    videoRef.current?.pause();
    setPlaying(null);
  }, []);

  const seekTo = useCallback((time: number) => {
    pausePlayback();
    if (videoRef.current) videoRef.current.currentTime = time;
    setPosition(time);
  }, [pausePlayback]);

  const disposeVideo = useCallback(() => {
    runId.current++;
    playId.current++;
    dragRef.current = null;
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      cancelClipAnalysis();
      disposeVideo();
    },
    [cancelClipAnalysis, disposeVideo]
  );

  useLayoutEffect(() => {
    if (!clip) {
      uploadButtonRef.current?.focus();
    }
  }, [clip]);

  useEffect(() => {
    if (stage === "editing" && clip?.duration) editorHeadingRef.current?.focus();
    if (stage === "analyzing") loaderRef.current?.focus();
    if (stage === "result" && review) {
      resultHeadingRef.current?.focus();
    }
  }, [clip?.duration, review, stage]);

  const resetResult = useCallback(() => {
    setStage("editing");
    setReview(null);
    setFrameIndex(0);
    setOverlay(true);
    setProgress(EMPTY_PROGRESS);
  }, []);

  const cancelAnalysis = useCallback(() => {
    runId.current++;
    cancelClipAnalysis();
    pausePlayback();
    setPosition(videoRef.current?.currentTime ?? 0);
    resetResult();
  }, [cancelClipAnalysis, pausePlayback, resetResult]);

  const releaseClip = useCallback((message: string) => {
    cancelClipAnalysis();
    disposeVideo();
    setClip(null);
    setPosition(0);
    setPlaying(null);
    setError(message);
    resetResult();
  }, [cancelClipAnalysis, disposeVideo, resetResult]);

  useEffect(() => {
    if (!clip || clip.duration !== null) {
      return;
    }
    const pendingUrl = clip.url;
    const timeout = window.setTimeout(() => {
      if (objectUrlRef.current === pendingUrl) {
        releaseClip(
          "Reading this video's metadata took too long. It may be damaged or use an unsupported codec."
        );
      }
    }, METADATA_TIMEOUT_MS);
    return () => window.clearTimeout(timeout);
  }, [clip, releaseClip]);

  const chooseFile = useCallback((file: File | undefined) => {
    if (!file) {
      return;
    }
    const validationError = validateVideoFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    disposeVideo();
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setClip({ url, name: file.name.slice(0, 140), size: file.size, duration: null, width: null, height: null });
    setError("");
    setTrim({ start: 0, end: 10 });
    setCrop(INITIAL_CROP);
    setPosition(0);
    setPlaying(null);
    resetResult();
  }, [disposeVideo, resetResult]);

  const onMetadataLoaded = useCallback(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    const metadataError = validateVideoMetadata({
      duration: video.duration,
      width: video.videoWidth,
      height: video.videoHeight
    });
    if (metadataError) {
      releaseClip(metadataError);
      return;
    }
    onClipReady?.();
    const nextTrim = clampTrimRange(0, Math.min(VIDEO_CLIP_LIMITS.maxSelectionSeconds, video.duration), video.duration);
    setTrim(nextTrim);
    setClip((current) => current ? {
      ...current,
      duration: video.duration,
      width: video.videoWidth,
      height: video.videoHeight
    } : current);
  }, [onClipReady, releaseClip]);

  const onVideoError = useCallback(() => {
    const message = getVideoMediaErrorMessage(videoRef.current?.error ?? null);
    if (stage === "analyzing") {
      cancelAnalysis();
      setError(message);
      return;
    }
    releaseClip(message);
  }, [cancelAnalysis, releaseClip, stage]);

  const updateWindow = (edge: "start" | "end", value: number) => {
    if (!clip?.duration) return;
    const next = clampTrimRange(
      edge === "start" ? value : trim.start,
      edge === "end" ? value : trim.end,
      clip.duration,
      edge
    );
    setTrim(next);
    seekTo(next[edge]);
  };

  const adjustCropScale = useCallback((factor: number) => {
    setCrop((current) => {
      const nextWidth = current.width * factor;
      const nextHeight = current.height * factor;
      return clampCropRect({
        x: current.x + (current.width - nextWidth) / 2,
        y: current.y + (current.height - nextHeight) / 2,
        width: nextWidth,
        height: nextHeight
      });
    });
  }, []);

  const beginCropDrag = useCallback((event: React.PointerEvent<HTMLElement>, mode: DragState["mode"]) => {
    if (stage !== "editing") {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      mode,
      startClientX: event.clientX,
      startClientY: event.clientY,
      initialCrop: crop
    };
  }, [crop, stage]);

  const moveCropDrag = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    const stageElement = stageRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !stageElement) {
      return;
    }
    const bounds = stageElement.getBoundingClientRect();
    const deltaX = (event.clientX - drag.startClientX) / Math.max(1, bounds.width);
    const deltaY = (event.clientY - drag.startClientY) / Math.max(1, bounds.height);
    const next = drag.mode === "move"
      ? { ...drag.initialCrop, x: drag.initialCrop.x + deltaX, y: drag.initialCrop.y + deltaY }
      : {
          ...drag.initialCrop,
          width: drag.initialCrop.width + deltaX,
          height: drag.initialCrop.height + deltaY
        };
    setCrop(clampCropRect(next));
  }, []);

  const endCropDrag = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) {
      return;
    }
    dragRef.current = null;
  }, []);

  const moveCropWithKeyboard = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      return;
    }
    event.preventDefault();
    const step = event.shiftKey ? 0.03 : 0.01;
    setCrop((current) => clampCropRect({
      ...current,
      x: current.x + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0),
      y: current.y + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0)
    }));
  }, []);

  const resizeCropWithKeyboard = useCallback((event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? 0.03 : 0.01;
    setCrop((current) => clampCropRect({
      ...current,
      width: current.width + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0),
      height: current.height + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0)
    }));
  }, []);

  const togglePlayback = async (mode: "selection" | "source") => {
    const video = videoRef.current;
    if (!video || !clip?.duration) return;
    if (playing === mode) {
      pausePlayback();
      return;
    }
    const request = ++playId.current;
    if (mode === "selection") video.currentTime = trim.start;
    else if (video.currentTime >= clip.duration - 0.05) video.currentTime = 0;
    video.playbackRate = 1;
    video.muted = true;
    setPlaying(mode);
    setError("");
    try {
      await video.play();
    } catch {
      if (playId.current !== request) return;
      setPlaying(null);
      setError("This browser could not play the video. Try H.264 MP4 or VP8/VP9 WebM.");
    }
  };

  // timeupdate may be hundreds of milliseconds apart. Stop near the selected
  // boundary on foreground displays as well as when animation is throttled.
  useEffect(() => {
    const video = videoRef.current;
    if (playing !== "selection" || !video) return;
    const active = playId.current;
    let handle: number;
    const checkEnd = () => {
      if (active !== playId.current) return;
      if (video.currentTime >= trim.end) seekTo(trim.start);
      else handle = requestAnimationFrame(checkEnd);
    };
    handle = requestAnimationFrame(checkEnd);
    return () => cancelAnimationFrame(handle);
  }, [playing, seekTo, trim.end, trim.start]);

  const analyzeSelection = async () => {
    const video = videoRef.current;
    if (!video || !clip?.duration || !clip.width || !clip.height) return;
    dragRef.current = null;
    const sourceCrop = getCropPixels(crop, clip.width, clip.height);
    const output = getInferenceDimensions(sourceCrop.width, sourceCrop.height);
    const request = ++runId.current;
    pausePlayback();
    setError("");
    setProgress(EMPTY_PROGRESS);
    setStage("analyzing");
    try {
      const run = await analyzeClip({
        video,
        startTime: trim.start,
        endTime: trim.end,
        crop,
        output,
        onProgress: (next) => {
          if (request === runId.current) setProgress(next);
        }
      });
      if (request !== runId.current) return;
      // Match the integer pixel edges actually sampled by createImageBitmap.
      const next = buildReview(run, {
        x: sourceCrop.x / clip.width,
        y: sourceCrop.y / clip.height,
        width: sourceCrop.width / clip.width,
        height: sourceCrop.height / clip.height
      }, output.width / output.height);
      const firstCue = next.summary.signals[0]?.evidence?.[0];
      const index = Math.max(0, next.frames.findIndex((item) => item.sourceTimestamp === firstCue?.sourceTimestamp));
      seekTo(next.frames[index] ? next.frames[index].sourceTimestamp / 1000 : trim.start);
      setReview(next);
      setFrameIndex(index);
      setStage("result");
    } catch (analysisError) {
      if (request !== runId.current) return;
      setPosition(video.currentTime);
      setStage("editing");
      if (!isAbortError(analysisError)) {
        setError(analysisError instanceof Error ? analysisError.message : "This clip could not be analyzed.");
      }
    }
  };

  const showFrame = (time: number, scroll = true) => {
    if (!review) return;
    const index = review.frames.findIndex((item) => item.sourceTimestamp === time);
    if (index === -1) return;
    seekTo(time / 1000);
    setFrameIndex(index);
    if (scroll) {
      stageRef.current?.focus({ preventScroll: true });
      stageRef.current?.scrollIntoView?.({ block: "center" });
    }
  };

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !frame || !review || !overlay) return;
    const clear = () => canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    const draw = () => {
      if (video.seeking || Math.abs(video.currentTime - frame.sourceTimestamp / 1000) > 0.01) {
        clear();
        return;
      }
      drawPoseOverlay(canvas, video, frame.analysis, false, RESULT_LAYERS, frame.path);
    };
    const animationFrame = requestAnimationFrame(draw);
    video.addEventListener("seeking", clear);
    video.addEventListener("seeked", draw);
    return () => {
      cancelAnimationFrame(animationFrame);
      video.removeEventListener("seeking", clear);
      video.removeEventListener("seeked", draw);
      clear();
    };
  }, [frame, overlay, review]);

  const trimDuration = trim.end - trim.start;
  const selectionStyle = useMemo(() => {
    const duration = clip?.duration ?? 1;
    return {
      left: `${(trim.start / duration) * 100}%`,
      width: `${(trimDuration / duration) * 100}%`
    };
  }, [clip?.duration, trim.start, trimDuration]);

  if (!clip) {
    return (
      <div className="clip-empty-layout">
        <section
          className={`clip-drop-card${draggingFile ? " is-dragging" : ""}`}
          aria-labelledby="clip-upload-title"
          onDragOver={(event) => {
            event.preventDefault();
            setDraggingFile(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDraggingFile(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDraggingFile(false);
            const files = event.dataTransfer.files;
            if (files.length !== 1) setError("Drop one MP4, WebM, or MOV video at a time.");
            else chooseFile(files[0]);
          }}
        >
          <button className="clip-close button button-icon icon-only" type="button" onClick={onClose} aria-label="Close clip analysis">
            <X aria-hidden="true" />
          </button>
          <span className="clip-upload-icon" aria-hidden="true"><Upload /></span>
          <span className="eyebrow">On-device video review</span>
          <h1 id="clip-upload-title">Show us three clear swings</h1>
          <p>Choose a short video, then select the clearest 4–10 seconds and frame just the movement you want analyzed.</p>
          <input
            ref={inputRef}
            hidden
            aria-label="Video file"
            type="file"
            accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
            onChange={(event) => {
              chooseFile(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
          <button ref={uploadButtonRef} className="button button-primary" type="button" onClick={() => inputRef.current?.click()}>
            <Film aria-hidden="true" />
            <span>Choose a video</span>
          </button>
          <span className="clip-drop-hint">{draggingFile ? "Release to open this video" : "or drag a video here"}</span>
          <div className="clip-format-line">
            <span>MP4 · WebM · MOV</span>
            <span>Up to {VIDEO_CLIP_LIMITS.maxSourceDurationSeconds}s · {Math.round(VIDEO_CLIP_LIMITS.maxFileBytes / (1024 * 1024))} MB</span>
          </div>
          <div className="privacy-line clip-privacy-line">
            <LockKeyhole aria-hidden="true" />
            <span>Your video never leaves this device. KB FORM does not upload, store, or transcode it.</span>
          </div>
          {error ? <div className="notice notice-error" role="alert"><CircleAlert aria-hidden="true" /><span>{error}</span></div> : null}
        </section>
        <aside className="clip-guide-rail" aria-labelledby="clip-guide-title">
          <span className="eyebrow">For a useful review</span>
          <h2 id="clip-guide-title">Capture a clean side view</h2>
          <ol className="prep-list">
            <ClipGuideItem number="01" title="Show your whole body" detail="Keep your head, hands, kettlebell, feet, and floor visible." />
            <ClipGuideItem number="02" title="Stay side-on" detail="Use steady light and avoid people crossing behind you." />
            <ClipGuideItem number="03" title="Include three full cycles" detail="Each needs a visible backswing, hip drive, float, and return before pointers can appear." />
          </ol>
          <div className="notice notice-safety compact">
            <Info aria-hidden="true" />
            <p>Clip pointers are a general-wellness technique aid, not a diagnosis or safety clearance.</p>
          </div>
        </aside>
      </div>
    );
  }

  const metadataReady = clip.duration !== null && clip.width !== null && clip.height !== null;
  const editorTitle = stage === "analyzing"
    ? "Reading your swing"
    : stage === "editing"
      ? "Select 4–10 seconds"
      : review?.summary.status === "assessed" ? "Pointers from this clip" : "Selected footage";

  return (
    <div className="clip-workspace-layout">
      <section className={`clip-editor-card${stage === "analyzing" ? " is-analyzing" : ""}`} aria-labelledby="clip-editor-title">
        <div className="clip-editor-heading">
          <div>
            <span className="eyebrow">{stage === "result" ? "Clip review" : stage === "analyzing" ? "On-device analysis" : "Choose the clearest swings"}</span>
            <h1 id="clip-editor-title" ref={editorHeadingRef} tabIndex={-1}>{editorTitle}</h1>
          </div>
          {stage !== "analyzing" && (
            <button className="button button-icon icon-only" type="button" onClick={onClose} aria-label="Close clip analysis"><X aria-hidden="true" /></button>
          )}
        </div>

        <div
          ref={stageRef}
          className={`clip-video-stage${metadataReady ? " has-metadata" : ""}`}
          tabIndex={frame ? -1 : undefined}
          role={frame ? "group" : undefined}
          aria-label={frame ? `Rep ${frame.rep}, ${frame.analysis.phase} at ${formatClipTime(frame.sourceTimestamp / 1000, 3)}` : undefined}
          style={metadataReady ? {
            aspectRatio: `${clip.width} / ${clip.height}`,
            maxWidth: `calc(var(--clip-stage-height) * ${clip.width! / clip.height!})`
          } : undefined}
        >
          <video
            ref={videoRef}
            className="clip-video"
            src={clip.url}
            disablePictureInPicture
            disableRemotePlayback
            preload="metadata"
            playsInline
            muted
            aria-label="Selected source video"
            onLoadedMetadata={onMetadataLoaded}
            onError={onVideoError}
            onTimeUpdate={(event) => {
              if (stage !== "editing") return;
              const time = event.currentTarget.currentTime;
              if (playing === "selection" && time >= trim.end) seekTo(trim.start);
              else setPosition(time);
            }}
            onPause={(event) => {
              if (event.currentTarget.paused) setPlaying(null);
            }}
          />
          {metadataReady && stage === "editing" ? (
            <>
              <div className="clip-crop-shade" aria-hidden="true" />
              <div
                className="clip-crop-selection"
                style={{
                  left: `${crop.x * 100}%`,
                  top: `${crop.y * 100}%`,
                  width: `${crop.width * 100}%`,
                  height: `${crop.height * 100}%`
                }}
                role="group"
                aria-label="Analysis frame. Use arrow keys to move it; hold Shift for larger steps."
                tabIndex={0}
                onKeyDown={moveCropWithKeyboard}
                onPointerDown={(event) => beginCropDrag(event, "move")}
                onPointerMove={moveCropDrag}
                onPointerUp={endCropDrag}
                onPointerCancel={endCropDrag}
              >
                <span className="clip-crop-label"><ScanLine aria-hidden="true" /> Analysis frame</span>
                <button
                  className="clip-resize-handle"
                  type="button"
                  aria-label="Resize analysis frame. Arrow Left and Up shrink; Arrow Right and Down expand. Hold Shift for larger steps."
                  aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
                  onKeyDown={resizeCropWithKeyboard}
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    beginCropDrag(event, "resize");
                  }}
                  onPointerMove={moveCropDrag}
                  onPointerUp={endCropDrag}
                  onPointerCancel={endCropDrag}
                >
                  <Scaling aria-hidden="true" />
                </button>
              </div>
            </>
          ) : null}
          {frame && overlay ? <canvas ref={canvasRef} className="clip-pose-overlay" aria-label="Pose evidence overlay" /> : null}
          {!metadataReady ? <div className="clip-reading" role="status"><Film aria-hidden="true" /><span>Reading clip metadata…</span></div> : null}
        </div>

        {stage === "analyzing" ? (
          <div className="clip-analysis-overlay" ref={loaderRef} tabIndex={-1} aria-label="Analyzing clip" role="group">
            <KettlebellSwingLoader
              stage={progress.stage}
              progress={progress.progress}
              processedFrames={progress.processedFrames}
              totalFrames={progress.expectedFrames}
              onCancel={cancelAnalysis}
            />
          </div>
        ) : null}

        {stage === "editing" && metadataReady ? (
          <div className="clip-timeline-panel">
            <div className="clip-timeline-heading">
              <span>Source · {formatClipTime(position)} / {formatClipTime(clip.duration!)}</span>
              <strong>{trimDuration.toFixed(1)}s selected</strong>
            </div>
            <div className="clip-timeline-track">
              <span className="clip-timeline-selection" style={selectionStyle} />
              <span className="clip-playhead" style={{ left: `${(position / clip.duration!) * 100}%` }} />
              <input
                type="range"
                aria-label="Scrub source video"
                aria-valuetext={formatClipTime(position)}
                min={0}
                max={clip.duration!}
                step={0.1}
                value={position}
                onChange={(event) => seekTo(Number(event.target.value))}
              />
            </div>
            <div className="clip-range-fields">
              {(["start", "end"] as const).map((edge) => (
                <div key={edge}>
                  <label htmlFor={`clip-${edge}`}>
                    {edge === "start" ? "Start" : "End"} <strong>{formatClipTime(trim[edge])}</strong>
                  </label>
                  <button
                    type="button"
                    aria-label={`Set ${edge} at playhead`}
                    onClick={() => updateWindow(edge, position)}
                  >Set here</button>
                  <input
                    id={`clip-${edge}`}
                    type="range"
                    aria-valuetext={formatClipTime(trim[edge])}
                    min={0}
                    max={clip.duration!}
                    step={0.1}
                    value={trim[edge]}
                    onChange={(event) => updateWindow(edge, Number(event.target.value))}
                  />
                </div>
              ))}
            </div>
            <div className="clip-editor-actions">
              <button className="button button-secondary" type="button" onClick={() => togglePlayback("source")}>
                {playing === "source" ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                <span>{playing === "source" ? "Pause source" : "Play full source"}</span>
              </button>
              <button className="button button-secondary" type="button" onClick={() => togglePlayback("selection")}>
                {playing === "selection" ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                <span>{playing === "selection" ? "Pause preview" : "Preview selection"}</span>
              </button>
              <button className="button button-primary" type="button" disabled={modelStatus !== "ready"} onClick={analyzeSelection}>
                <ScanLine aria-hidden="true" />
                <span>{modelStatus === "loading" ? "Preparing analysis…" : `Analyze selected ${trimDuration.toFixed(1)}s`}</span>
              </button>
            </div>
          </div>
        ) : null}

        {review && frame && (
          <div className="clip-inspector" role="group" aria-label="Inspect recorded frames">
            <div role="status">
              <strong>{formatClipTime(frame.sourceTimestamp / 1000, 3)}</strong>
              <span>Rep {frame.rep} · {frame.analysis.phase}</span>
            </div>
            <button
              className="button button-icon icon-only" type="button"
              aria-label="Previous analyzed frame" disabled={frameIndex === 0}
              onClick={() => showFrame(review.frames[frameIndex - 1].sourceTimestamp, false)}
            ><ChevronLeft aria-hidden="true" /></button>
            <button
              className="button button-icon icon-only" type="button"
              aria-label="Next analyzed frame" disabled={frameIndex === review.frames.length - 1}
              onClick={() => showFrame(review.frames[frameIndex + 1].sourceTimestamp, false)}
            ><ChevronRight aria-hidden="true" /></button>
            <button
              className="button button-quiet" type="button" aria-pressed={overlay}
              aria-label="Pose overlay" onClick={() => setOverlay(!overlay)}
            >
              {overlay ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
              <span>Overlay</span>
            </button>
          </div>
        )}
        {error || modelError ? <div className="notice notice-error clip-error" role="alert"><CircleAlert aria-hidden="true" /><span>{error || modelError}</span></div> : null}
      </section>

      <aside className="clip-editor-rail" aria-label={stage === "result" ? "Clip pointers" : stage === "analyzing" ? "Clip analysis status" : "Clip selection controls"}>
        {stage === "analyzing" ? (
          <>
            <span className="eyebrow">Selected evidence</span>
            <h2 className="clip-analysis-window">{formatClipTime(trim.start)}–{formatClipTime(trim.end)}</h2>
            <dl className="clip-facts">
              <div><dt>Window</dt><dd>{trimDuration.toFixed(1)} seconds</dd></div>
              <div><dt>Frame</dt><dd>{Math.round(crop.width * 100)}% × {Math.round(crop.height * 100)}%</dd></div>
              <div><dt>Processing</dt><dd>One frame at a time</dd></div>
            </dl>
            <div className="notice clip-local-notice">
              <LockKeyhole aria-hidden="true" />
              <p><strong>Local by design</strong>No frames, landmarks, filenames, or pointers are sent to a server.</p>
            </div>
          </>
        ) : stage === "result" && review ? (
          <ClipResultPanel
            result={review.summary}
            headingRef={resultHeadingRef}
            onTryAgain={() => { seekTo(trim.start); resetResult(); }}
            onShowFrame={showFrame}
            selectedTime={frame?.sourceTimestamp}
          />
        ) : (
          <>
            <div className="rail-heading">
              <span className="eyebrow">Analysis setup</span>
              <h2>Frame the full movement</h2>
            </div>
            <p className="clip-rail-copy">Drag the frame to move it or pull the corner to resize. Keep your head, hands, bell and feet in view for three full swings.</p>
            <div className="clip-frame-controls" role="group" aria-label="Analysis frame size">
              <button className="button button-secondary" type="button" onClick={() => adjustCropScale(0.88)}><Crop aria-hidden="true" /><span>Frame tighter</span></button>
              <button className="button button-secondary" type="button" onClick={() => adjustCropScale(1.14)}><Maximize2 aria-hidden="true" /><span>Frame wider</span></button>
              <button className="button button-quiet" type="button" onClick={() => setCrop(INITIAL_CROP)}><RotateCcw aria-hidden="true" /><span>Reset frame</span></button>
              <button className="button button-quiet" type="button" onClick={() => setCrop({ x: 0, y: 0, width: 1, height: 1 })}><ScanLine aria-hidden="true" /><span>Full frame</span></button>
            </div>
            <dl className="clip-facts">
              <div><dt>Source</dt><dd title={clip.name}>{clip.name}</dd></div>
              <div><dt>File</dt><dd>{formatBytes(clip.size)}</dd></div>
              {metadataReady ? <div><dt>Video</dt><dd>{clip.width} × {clip.height} · {formatClipTime(clip.duration!)}</dd></div> : null}
              {metadataReady && <div><dt>Selection</dt><dd>{formatClipTime(trim.start)} – {formatClipTime(trim.end)}</dd></div>}
            </dl>
            <div className="notice clip-local-notice">
              <LockKeyhole aria-hidden="true" />
              <p><strong>Your clip stays here</strong>Analysis happens in this browser. Nothing is uploaded, stored, or added to your camera roll.</p>
            </div>
            <button className="button button-quiet clip-remove" type="button" onClick={() => releaseClip("")}><Trash2 aria-hidden="true" /><span>Choose another video</span></button>
          </>
        )}
      </aside>
      {review && review.reps.length > 0 && (
        <ErrorBoundary fallback={<p role="status">Swing lab unavailable. You can still review the video above.</p>}>
          <Suspense fallback={<p role="status">Opening swing lab…</p>}>
            <SwingLab reps={review.reps} onShowFrame={showFrame} />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}

function ClipGuideItem({ number, title, detail }: { number: string; title: string; detail: string }) {
  return (
    <li>
      <span>{number}</span>
      <div><strong>{title}</strong><p>{detail}</p></div>
      <CircleCheck aria-hidden="true" />
    </li>
  );
}

function ClipResultPanel({
  result,
  headingRef,
  onTryAgain,
  onShowFrame,
  selectedTime
}: {
  result: ClipReview["summary"];
  selectedTime?: number;
  onShowFrame: (time: number) => void;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onTryAgain: () => void;
}) {
  const assessed = result.status === "assessed";
  return (
    <>
      <section className="clip-result-cue" aria-live="polite">
        <span className="eyebrow">{assessed ? "Current cue" : "View quality"}</span>
        <h2 ref={headingRef} tabIndex={-1}>{result.primaryCue?.title ?? "Unable to assess reliably"}</h2>
        <p>{result.primaryCue?.detail ?? result.reason}</p>
      </section>
      <dl className="clip-result-summary" aria-label="Clip analysis summary">
        <div><dt>Reps observed</dt><dd>{result.repCount}</dd></div>
        {assessed
          ? <div><dt>Pose confidence</dt><dd>{Math.round(result.averageConfidence * 100)}%</dd></div>
          : <div><dt>Frames used</dt><dd>{result.supportedFrames}</dd></div>}
        <div><dt>Frames checked</dt><dd>{result.analyzedFrames}</dd></div>
      </dl>
      {assessed && result.signals.some((signal) => signal.evidence) && (
        <section className="signal-section" aria-labelledby="clip-signals-title">
          <h3 id="clip-signals-title">See the cue in your video</h3>
          {result.signals.map((signal, index) => signal.evidence && (
            <div className="clip-evidence" key={signal.label}>
              {index > 0 && <><strong>{signal.label}</strong><p>{signal.detail}</p></>}
              <div role="group" aria-label={signal.label}>
                {signal.evidence.map(({ rep, sourceTimestamp }) => {
                  const time = formatClipTime(sourceTimestamp / 1000, 3);
                  return (
                    <button
                      key={rep}
                      type="button"
                      aria-label={`Inspect rep ${rep} at ${time} for ${signal.label}`}
                      aria-pressed={selectedTime === sourceTimestamp}
                      onClick={() => onShowFrame(sourceTimestamp)}
                    >
                      Rep {rep} <span>{time}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}
      {!assessed && (
        <div className="notice clip-local-notice">
          <ScanLine aria-hidden="true" />
          <p><strong>Try another window</strong>Preview three complete swings from the side. Widen the frame if hands or feet leave the box, and keep other people outside it.</p>
        </div>
      )}
      <section className="clip-cannot-assess">
        <span className="eyebrow">What we could not assess</span>
            <p>Pain, bracing, breathing, grip security, muscle activation, spinal load, injury risk, and kettlebell identity are not verified from this clip. Keep other people outside the analysis frame.</p>
      </section>
      <button className="button button-primary clip-retry" type="button" onClick={onTryAgain}><RotateCcw aria-hidden="true" /><span>Adjust selection</span></button>
    </>
  );
}
