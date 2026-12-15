import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Box,
  Camera,
  Check,
  ChevronDown,
  ChevronsRight,
  CircleAlert,
  Film,
  Gauge,
  Info,
  LockKeyhole,
  Pause,
  Play,
  Power,
  RotateCcw,
  ScanLine,
  Settings,
  ShieldCheck,
  Square,
  Timer,
  Volume2,
  VolumeX,
  X
} from "lucide-react";
import "./styles.css";
import { ErrorBoundary } from "./components/ErrorBoundary";
import framingExample from "./assets/demo-swing.webp";
import { usePoseCoach, type CameraFacingMode } from "./hooks/usePoseCoach";
import { useSpokenFramingCoach } from "./hooks/useSpokenFramingCoach";
import {
  COACH_VOICE_DISCLOSURE,
  COACH_VOICE_PROFILES,
  getCoachVoiceProfile,
  type VoiceProfileId
} from "./lib/coachVoiceProfiles";
import type { Rep } from "./lib/repReview";
import { MIN_FRAME_CONFIDENCE, singleWristPreview } from "./lib/swingAnalyzer";
import { getFramingCue } from "./lib/framingCoach";
import type {
  AnalysisFrame,
  AnatomyLayerId,
  AnatomyLayerState,
  CoachSettings
} from "./types";

const SwingLab = lazy(() => import("./components/SwingLab"));
const PoseScene = lazy(() =>
  import("./components/PoseScene").then((module) => ({ default: module.PoseScene }))
);

const VideoClipWorkspace = lazy(() => import("./components/VideoClipWorkspace"));

const VOICE_COACH_LABEL = "Voice framing coach";

const defaultSettings: CoachSettings = {
  heightCm: 178,
  bellKg: 16,
  experience: "trained",
  goal: "technique",
  sideView: true
};

const defaultAnatomyLayers: AnatomyLayerState = {
  body: true,
  muscles: false,
  skeleton: true,
  trail: false
};

const focusLabels: Record<CoachSettings["goal"], string> = {
  technique: "Technique",
  power: "Power",
  conditioning: "Conditioning"
};

const phaseLabels: Record<AnalysisFrame["phase"], string> = {
  waiting: "Waiting",
  backswing: "Backswing",
  drive: "Drive",
  float: "Float",
  lockout: "Finish"
};

function formatTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

// Routes identify workspaces only. Keep camera and clip contents in memory.
function setWorkspace(view: "coach" | "anatomy" | "clip") {
  const url = new URL(window.location.href);
  url.searchParams.set("view", view);
  window.history.replaceState(window.history.state, "", url);
}

export default function App() {
  const [settings, setSettings] = useState<CoachSettings>(defaultSettings);
  const [anatomyLayers, setAnatomyLayers] = useState<AnatomyLayerState>(defaultAnatomyLayers);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [movementOpen, setMovementOpen] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [reviewTarget, setReviewTarget] = useState(0);
  const [cameraFacingMode, setCameraFacingMode] = useState<CameraFacingMode>("environment");
  const [replays, setReplays] = useState<Rep[] | null>(null);
  const [initialView] = useState(() => new URLSearchParams(location.search).get("view"));
  const [clipOpen, setClipOpen] = useState(initialView === "clip");
  // A direct link to an example or the upload screen needs no pose engine.
  // Once requested, keep that engine warm across workspace changes.
  const [prepareModel, setPrepareModel] = useState(initialView !== "clip" && initialView !== "anatomy");
  const requestModel = useCallback(() => setPrepareModel(true), []);
  const previousSourceRef = useRef<"camera" | "demo" | null>(null);
  const clipTriggerRef = useRef<HTMLButtonElement | null>(null);
  const restoreClipFocusRef = useRef(false);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const closeClip = useCallback(() => {
    setWorkspace("coach");
    requestModel();
    restoreClipFocusRef.current = true;
    setClipOpen(false);
  }, [requestModel]);

  const coach = usePoseCoach(settings, anatomyLayers, {
    prepareModel,
    target: reviewTarget,
    onComplete: setReplays
  });
  const { getReplays, endSession, startDemo } = coach;
  const readInitialRoute = useRef(false);
  useLayoutEffect(() => {
    if (readInitialRoute.current) return;
    readInitialRoute.current = true;
    if (initialView === "anatomy") startDemo();
  }, [initialView, startDemo]);
  const finishReview = useCallback(() => {
    const reps = getReplays();
    if (reps.length) {
      setReplays(reps);
      endSession();
    }
  }, [endSession, getReplays]);
  const sessionActive =
    coach.mode === "requesting" || coach.mode === "live" || coach.mode === "demo" || coach.mode === "paused";
  const requestingCamera = coach.mode === "requesting";
  const paused = coach.mode === "paused";
  const demo = coach.source === "demo";
  const labOpen = demo || replays !== null;
  useEffect(() => {
    if (labOpen || requestingCamera) {
      document.getElementById("main-content")?.focus({ preventScroll: true });
      document.documentElement.scrollTop = 0;
    }
  }, [labOpen, requestingCamera]);

  useEffect(() => {
    document.title = "KB FORM · " + (clipOpen ? "Clip review" : labOpen ? "Swing lab" : "Live coach");
  }, [clipOpen, labOpen]);

  const showWorkspace = (view: "coach" | "clip") => {
    if (view === "coach") requestModel();
    setWorkspace(view);
    setClipOpen(view === "clip");
    if (demo) endSession();
    setReplays(null);
    document.documentElement.scrollTop = 0;
  };
  const showSetup = () => showWorkspace("coach");
  const showExample = () => {
    if (labOpen) return;
    setClipOpen(false);
    setWorkspace("anatomy");
    startDemo();
  };
  const liveGuidanceEvidenceValid = coach.source !== "camera" || coach.livePoseState === "tracked";
  const framingCue = useMemo(
    () =>
      getFramingCue(coach.analysis?.landmarks, {
        mirrored: coach.cameraOptics?.mirrored ?? false,
        aspectRatio: coach.cameraOptics?.aspectRatio,
        requireSideView: settings.sideView
      }),
    [
      coach.analysis?.landmarks,
      coach.cameraOptics?.aspectRatio,
      coach.cameraOptics?.mirrored,
      settings.sideView
    ]
  );
  const voiceCoach = useSpokenFramingCoach({
    cue: framingCue,
    sessionActive: coach.source !== null,
    guidanceEvidenceValid: liveGuidanceEvidenceValid,
    guidanceEvidenceEpoch: coach.liveGuidanceEpoch,
    motionActive: coach.source === "camera" && coach.analysis !== null && coach.analysis.phase !== "waiting",
    automatic:
      coach.source === "camera" && coach.mode === "live" && liveGuidanceEvidenceValid && !coach.isCalibrating
  });
  const disableVoiceCoach = voiceCoach.disable;

  useEffect(() => {
    if (coach.source !== previousSourceRef.current) {
      if (previousSourceRef.current && !coach.source) {
        disableVoiceCoach();
      }
      previousSourceRef.current = coach.source;
      setElapsedSeconds(0);
    }
  }, [coach.source, disableVoiceCoach]);

  useEffect(() => {
    if (!sessionActive || paused || demo) {
      return;
    }
    const timer = window.setInterval(() => setElapsedSeconds((value) => value + 1), 1_000);
    return () => window.clearInterval(timer);
  }, [paused, sessionActive, demo]);

  useEffect(() => {
    if (!clipOpen && restoreClipFocusRef.current) {
      restoreClipFocusRef.current = false;
      clipTriggerRef.current?.focus();
    }
  }, [clipOpen]);

  const modelLabel = useMemo(() => {
    if (coach.modelStatus === "loading") {
      return "Loading model";
    }
    if (coach.modelStatus === "error") {
      return "Model unavailable";
    }
    return coach.modelDelegate ? `Model ready · ${coach.modelDelegate}` : "Model ready";
  }, [coach.modelDelegate, coach.modelStatus]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to coaching workspace
      </a>

      <header className="app-header">
        <a className="brand" href="/" aria-label="KB Form workspace">
          <ChevronsRight className="brand-mark" aria-hidden="true" />
          <span>KB FORM</span>
        </a>

        {(!sessionActive || demo) && (
          <nav aria-label="Training modes" className="training-modes">
            <button
              type="button"
              aria-pressed={!clipOpen && !labOpen}
              disabled={coach.clipBusy}
              onClick={showSetup}
            >
              <Camera /> Live coach
            </button>
            <button
              ref={clipTriggerRef}
              type="button"
              aria-pressed={clipOpen}
              onClick={() => {
                if (!clipOpen) showWorkspace("clip");
              }}
            >
              <Film /> Analyze a clip
            </button>
            <button
              type="button"
              aria-pressed={labOpen}
              disabled={coach.clipBusy}
              onClick={showExample}
            >
              <Box aria-hidden="true" /> Swing lab
            </button>
          </nav>
        )}
        <div className="header-status" data-status={prepareModel ? coach.modelStatus : undefined} role="status" aria-live="polite">
          <span className="status-dot" aria-hidden="true" />
          <span>
            {labOpen
              ? demo
                ? "Example"
                : "Review"
              : coach.modelStatus === "error"
                ? modelLabel
                : coach.clipBusy
                  ? "Analyzing clip locally"
                  : clipOpen
                    ? "Clip workspace · local"
                    : sessionActive
                      ? requestingCamera
                        ? "Connecting camera"
                        : paused
                          ? "Coaching paused"
                          : "Live coaching"
                      : modelLabel}
          </span>
        </div>

        <div className="header-actions">
          {sessionActive && !demo ? (
            <>
              {!requestingCamera ? (
                <button
                  className="button button-quiet"
                  type="button"
                  onClick={coach.togglePause}
                  aria-label={paused ? "Resume coaching" : "Pause coaching"}
                >
                  {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
                  <span>{paused ? "Resume" : "Pause"}</span>
                </button>
              ) : null}
              <button
                className="button button-quiet"
                type="button"
                onClick={coach.endSession}
                aria-label={requestingCamera ? "Cancel camera setup" : "End session"}
              >
                <Square aria-hidden="true" />
                <span>{requestingCamera ? "Cancel" : "End session"}</span>
              </button>
            </>
          ) : null}
          <button
            className="button button-icon"
            type="button"
            aria-label="Open settings"
            aria-expanded={settingsOpen}
            disabled={coach.clipBusy}
            onClick={() => setSettingsOpen(true)}
          >
            <Settings aria-hidden="true" />
          </button>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        {clipOpen ? (
          <ErrorBoundary
            fallback={
              <div className="clip-load-fallback">
                <CircleAlert aria-hidden="true" />
                <strong>Clip workspace unavailable</strong>
                <span>Reload the page and try again. Camera coaching is still available.</span>
              </div>
            }
          >
            <Suspense
              fallback={
                <div className="clip-load-fallback" role="status">
                  <Film aria-hidden="true" />
                  <strong>Opening clip workspace…</strong>
                </div>
              }
            >
              <VideoClipWorkspace
                onClipReady={requestModel}
                modelStatus={coach.modelStatus}
                modelError={coach.modelError}
                analyzeClip={coach.analyzeClip}
                cancelClipAnalysis={coach.cancelClipAnalysis}
                onClose={closeClip}
              />
            </Suspense>
          </ErrorBoundary>
        ) : labOpen ? (
          <ErrorBoundary
            fallback={
              <button type="button" className="button button-secondary" onClick={showSetup}>
                Lab unavailable · Back to setup
              </button>
            }
          >
            <Suspense fallback={<p role="status">Loading swing lab…</p>}>
              <SwingLab reps={replays ?? undefined} onExit={showSetup} />
            </Suspense>
          </ErrorBoundary>
        ) : sessionActive ? (
          <LiveWorkspace
            coach={coach}
            voiceCoach={voiceCoach}
            attachVideo={coach.attachVideo}
            attachOverlay={coach.attachOverlay}
            onReview={finishReview}
            reviewTarget={reviewTarget}
            elapsedSeconds={elapsedSeconds}
            movementOpen={movementOpen}
            setMovementOpen={setMovementOpen}
            anatomyLayers={anatomyLayers}
            setAnatomyLayers={setAnatomyLayers}
          />
        ) : (
          <ReadyWorkspace
            onPreview={showExample}
            cameraFacingMode={cameraFacingMode}
            setCameraFacingMode={setCameraFacingMode}
            reviewTarget={reviewTarget}
            setReviewTarget={setReviewTarget}
            coach={coach}
            voiceCoach={voiceCoach}
            settings={settings}
            setSettings={setSettings}
          />
        )}
      </main>

      {settingsOpen ? (
        <SettingsDrawer
          settings={settings}
          setSettings={setSettings}
          calibration={coach.calibration}
          resetCalibration={coach.resetCalibration}
          onClose={closeSettings}
        />
      ) : null}
    </div>
  );
}

type CoachController = ReturnType<typeof usePoseCoach>;
type VoiceCoachController = ReturnType<typeof useSpokenFramingCoach>;

function ReadyWorkspace({
  onPreview,
  cameraFacingMode,
  setCameraFacingMode,
  reviewTarget,
  setReviewTarget,
  coach,
  voiceCoach,
  settings,
  setSettings
}: {
  onPreview: () => void;
  cameraFacingMode: CameraFacingMode;
  setCameraFacingMode: (mode: CameraFacingMode) => void;
  reviewTarget: number;
  setReviewTarget: (count: number) => void;
  coach: CoachController;
  voiceCoach: VoiceCoachController;
  settings: CoachSettings;
  setSettings: React.Dispatch<React.SetStateAction<CoachSettings>>;
}) {
  const controls = useRef<HTMLElement>(null);
  const [overlay, setOverlay] = useState(true);
  const [step, setStep] = useState(0);
  const tips = [
    [
      "Stand side-on",
      <>
        Keep your head, hands, bell and feet visible. <span>Fill about 55–80% of the full frame</span>.
      </>
    ],
    [
      "Clear the space",
      "Leave room for the bell in front and behind you. Keep other people out of the frame."
    ],
    [
      "Check the light",
      "Face a light source and avoid bright windows behind you. Set the camera on a steady surface."
    ]
  ];

  return (
    <div className="studio">
      <div className="studio-heading">
        <span className="eyebrow">Two-hand hip-hinge swing</span>
        <h1 id="setup-title">Set up your camera</h1>
        {coach.modelError || coach.cameraError ? (
          <div className="notice notice-error" role="alert">
            <CircleAlert aria-hidden="true" />
            <span>{coach.cameraError || coach.modelError}</span>
          </div>
        ) : null}
      </div>
      <div className="studio-grid">
        <section className="studio-guide" aria-labelledby="setup-title">
          <div className="viewfinder">
            <svg
              viewBox="0 0 900 600"
              role="img"
              aria-label="Side view of a kettlebell swing with head, hands and feet inside the frame"
            >
              <defs>
                <linearGradient id="edge-fade">
                  <stop stopColor="#0c0e10" />
                  <stop offset=".09" stopColor="#0c0e10" stopOpacity="0" />
                  <stop offset=".91" stopColor="#0c0e10" stopOpacity="0" />
                  <stop offset="1" stopColor="#0c0e10" />
                </linearGradient>
              </defs>
              <image width="900" height="600" href={framingExample} />
              <rect width="900" height="600" fill="url(#edge-fade)" />
              {overlay && step === 0 && (
                <g className="framing-guide">
                  <path
                    d="M 570 125 A 248 248 0 0 1 346 388"
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="2"
                    strokeDasharray="4 6"
                  />
                  <path
                    d="M 310 146 L 285 292 L 345 362 L 318 486 L 369 503 M 310 146 L 404 149 L 494 141"
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="3"
                    strokeLinejoin="round"
                  />
                  {[
                    [310, 146],
                    [285, 292],
                    [345, 362],
                    [318, 486],
                    [369, 503],
                    [404, 149],
                    [494, 141]
                  ].map(([x, y]) => (
                    <g key={x}>
                      <circle cx={x} cy={y} r="12" fill="var(--accent)" opacity=".2" />
                      <circle cx={x} cy={y} r="5.5" fill="var(--accent)" stroke="#151912" strokeWidth="2" />
                    </g>
                  ))}
                  <g fill="none" stroke="#fff" strokeWidth="1.3" opacity=".7">
                    <path d="M290 77H278l-27 27H84M365 488h181l34-34h130" />
                  </g>
                  <g fill="white" fontSize="16" fontWeight="600">
                    <text x="84" y="92">
                      Head in frame
                    </text>
                    <text x="580" y="441">
                      Feet and floor visible
                    </text>
                  </g>
                </g>
              )}
              {overlay && step === 1 && (
                <g className="framing-guide" fill="#fff" fontSize="17" fontWeight="600" textAnchor="middle">
                  <g stroke="var(--accent)" fill="none">
                    <path d="M86 175V466M802 175V466" strokeDasharray="4 6" strokeWidth="2" />
                    <path d="M108 300H232M124 284l-16 16 16 16M782 300H626M766 284l16 16-16 16" strokeWidth="4" />
                  </g>
                  <text x="170" y="265">Behind</text>
                  <text x="704" y="265">In front</text>
                </g>
              )}
              {overlay && step === 2 && (
                <g className="framing-guide">
                  <linearGradient id="front-light">
                    <stop stopColor="#fff5ca" stopOpacity="0" />
                    <stop offset="1" stopColor="#fff5ca" stopOpacity=".19" />
                  </linearGradient>
                  <path d="M290 12 794 170V272L290 485Z" fill="url(#front-light)" />
                  <path
                    d="M738 199 605 177m17-13-17 13 12 17M738 222 482 222m15-15-15 15 15 15M738 245 482 285m11-17-11 17 17 11"
                    stroke="var(--accent)"
                    fill="none"
                    strokeWidth="3"
                  />
                  <text x="704" y="321" textAnchor="middle" fill="#fff" fontSize="17" fontWeight="600">
                    Face the light
                  </text>
                </g>
              )}
            </svg>
            <span className="guide-label">
              <ScanLine aria-hidden="true" />
              Framing guide
            </span>
            <button
              className="overlay-switch"
              type="button"
              aria-pressed={overlay}
              onClick={() => setOverlay(!overlay)}
            >
              <Activity aria-hidden="true" /> Overlay
            </button>
            <button
              className="preview-action"
              type="button"
              aria-label="Preview coaching"
              aria-describedby="preview-detail"
              onClick={onPreview}
            >
              <Box aria-hidden="true" />
              <span>
                Preview coaching
                <small id="preview-detail">3D anatomy · No camera</small>
              </span>
              <ArrowRight aria-hidden="true" />
            </button>
          </div>
          <div className="studio-tip">
            <span>
              0{step + 1}
              <small> / 0{tips.length}</small>
            </span>
            <div aria-live="polite">
              <strong>{tips[step][0]}</strong>
              <p>{tips[step][1]}</p>
            </div>
            <div className="tip-buttons">
              <button
                type="button"
                aria-label="Previous setup tip"
                onClick={() => setStep((step + tips.length - 1) % tips.length)}
              >
                <ArrowLeft />
              </button>
              <button type="button" aria-label="Next setup tip" onClick={() => setStep((step + 1) % tips.length)}>
                <ArrowRight />
              </button>
            </div>
          </div>
        </section>
        <aside className="studio-controls" ref={controls} tabIndex={-1} aria-label="Camera and coaching settings">
          <SessionSetup settings={settings} setSettings={setSettings}>
            <label>
              <span>Auto-review</span>
              <select value={reviewTarget} onChange={(event) => setReviewTarget(Number(event.target.value))}>
                <option value="0">Off</option>
                {[3, 5, 8].map((count) => (
                  <option key={count} value={count}>
                    {count} reps
                  </option>
                ))}
              </select>
            </label>
          </SessionSetup>
          {reviewTarget > 0 && (
            <p className="target-detail">
              Camera stops and Swing lab opens after {reviewTarget} replayable reps in one continuous set.
              Losing tracking resets the count.
            </p>
          )}
          <fieldset className="camera-view-picker">
            <legend>Camera view</legend>
            {(["environment", "user"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={cameraFacingMode === mode}
                onClick={() => setCameraFacingMode(mode)}
              >
                {mode === "environment" ? <ScanLine aria-hidden="true" /> : <Camera aria-hidden="true" />}
                <strong>{mode === "environment" ? "Room view" : "Selfie view"}</strong>
                {cameraFacingMode === mode && <Check className="selection-check" aria-hidden="true" />}
              </button>
            ))}
          </fieldset>
          <VoiceCoachToggle voiceCoach={voiceCoach} compact={false} />
          {voiceCoach.speechStatus && (
            <p className="inline-status" role="status">
              {voiceCoach.speechStatus}
            </p>
          )}
        </aside>
        <div className="camera-action">
          <button
            type="button"
            className="camera-summary"
            aria-label="Adjust session setup"
            onClick={() => {
              controls.current?.focus({ preventScroll: true });
              controls.current?.scrollIntoView({ block: "start" });
            }}
          >
            <Settings aria-hidden="true" />
            <span>
              {cameraFacingMode === "environment" ? "Room view" : "Selfie view"}
              <small>{settings.bellKg} kg · {reviewTarget ? reviewTarget + " reps" : "Open set"}</small>
            </span>
          </button>
          <button
            className="button button-primary"
            type="button"
            onClick={() => coach.startCamera(cameraFacingMode)}
            aria-label="Start camera"
            disabled={coach.modelStatus !== "ready"}
          >
            <Camera aria-hidden="true" />
            {coach.modelStatus === "loading" ? "Loading model…" : "Start camera"}
            <ArrowRight aria-hidden="true" />
          </button>
        </div>
        <div className="privacy-line">
          <LockKeyhole aria-hidden="true" />
          <span>
            KB FORM never uploads microphone audio, camera frames, clips, or landmarks. Voice mode downloads
            fixed coach audio from this site.
          </span>
        </div>
      </div>
      <div className="studio-footer">
        <ShieldCheck aria-hidden="true" />
        <p>
          <strong>Technique awareness, not a safety verdict.</strong> Use two-hand, shoulder-height swings.
          Stop for pain, dizziness, unusual breathlessness, or loss of bell control.
        </p>
      </div>
    </div>
  );
}

function LiveWorkspace({
  coach,
  voiceCoach,
  attachVideo,
  attachOverlay,
  onReview,
  reviewTarget,
  elapsedSeconds,
  movementOpen,
  setMovementOpen,
  anatomyLayers,
  setAnatomyLayers
}: {
  coach: CoachController;
  voiceCoach: VoiceCoachController;
  attachVideo: CoachController["attachVideo"];
  attachOverlay: CoachController["attachOverlay"];
  onReview: () => void;
  reviewTarget: number;
  elapsedSeconds: number;
  movementOpen: boolean;
  setMovementOpen: React.Dispatch<React.SetStateAction<boolean>>;
  anatomyLayers: AnatomyLayerState;
  setAnatomyLayers: React.Dispatch<React.SetStateAction<AnatomyLayerState>>;
}) {
  const pose = coach.livePoseState === "tracked" && coach.analysis &&
    coach.analysis.confidence >= MIN_FRAME_CONFIDENCE && coach.analysis.confidence <= 1 ? coach.analysis : null;
  const preview = !pose && coach.livePoseState === "tracked" && coach.analysis
    ? singleWristPreview(coach.analysis) : null;
  const assessed = pose?.assessmentStatus === "assessed" && pose.phase !== "waiting" ? pose : null;
  const repCount = coach.analysis?.repCount ?? 0;
  const phase = phaseLabels[assessed?.phase ?? "waiting"];
  const cue = preview
    ? { title: "Show both wrists", detail: "Both hands must be visible for swing feedback." }
    : getCue(pose);
  const quality = getViewQuality(pose);
  const cameraOptions = coach.cameraOptions ?? [];
  const cameraAspectRatio = coach.cameraOptics?.aspectRatio;
  const captureStyle = cameraAspectRatio
    ? { aspectRatio: String(cameraAspectRatio) }
    : undefined;

  return (
    <div className="live-layout">
      <section className="capture-card" aria-label="Live camera analysis">
        <div className="capture-media" style={captureStyle}>
          <video
            ref={attachVideo}
            className={`camera-feed${coach.cameraOptics?.mirrored ? " is-mirrored" : ""}`}
            playsInline
            muted
            aria-label={coach.cameraOptics?.mirrored ? "Mirrored live camera feed" : "Live camera feed"}
          />
          <canvas ref={attachOverlay} className="pose-overlay" aria-label="Pose tracking overlay" />

          <div className="capture-topline">
            <div className="capture-stat">
              <span>{reviewTarget ? "Auto-review" : "Rep"}</span>
              <strong>{reviewTarget ? `${coach.replayCount} / ${reviewTarget}` : repCount}</strong>
            </div>
            <div className="phase-chip" data-active={!!assessed}>
              <span className="status-dot" aria-hidden="true" />
              {phase}
            </div>
          </div>

          <div className="capture-footer">
            <div>
              <Timer aria-hidden="true" />
              <span>{formatTime(elapsedSeconds)}</span>
            </div>
            <div>
              <LockKeyhole aria-hidden="true" />
              <span>Pose analysis on-device · not recorded</span>
            </div>
          </div>

          {coach.mode === "paused" ? (
            <div className="pause-overlay" role="status">
              <Pause aria-hidden="true" />
              <strong>Coaching paused</strong>
              <span>The camera stays on, but frames are not being analyzed.</span>
            </div>
          ) : null}

          {coach.mode === "requesting" ? (
            <div className="tracking-hint" role="status" aria-live="polite">
              <Camera aria-hidden="true" />
              <span>Allow camera access to begin on-device coaching.</span>
            </div>
          ) : coach.mode !== "paused" && !coach.isCalibrating ? (
            <div
              className="framing-guidance"
              data-tone={voiceCoach.stableCue.tone}
              data-cue={voiceCoach.stableCue.id}
              role="status"
              aria-live="polite"
            >
              {voiceCoach.stableCue.id === "move-left" ||
              voiceCoach.stableCue.id === "move-right" ||
              voiceCoach.stableCue.id === "step-back" ||
              voiceCoach.stableCue.id === "move-closer" ? (
                <ArrowRight aria-hidden="true" />
              ) : (
                <ScanLine aria-hidden="true" />
              )}
              <span>
                <strong>{voiceCoach.stableCue.label}</strong>
                <small>{voiceCoach.stableCue.detail}</small>
              </span>
            </div>
          ) : null}

          {coach.isCalibrating ? (
            <div className="calibration-overlay" role="status">
              <div>
                <Gauge aria-hidden="true" />
                <span>Stand tall and still</span>
              </div>
              <div
                className="progress-track"
                role="progressbar"
                aria-label="Upright reference progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(coach.calibrationProgress * 100)}
              >
                <span style={{ width: `${coach.calibrationProgress * 100}%` }} />
              </div>
            </div>
          ) : null}
        </div>

        {coach.modelError ? (
          <div className="notice notice-error" role="alert">
            <CircleAlert aria-hidden="true" />
            <span>{coach.modelError} End the session and reload before trying again.</span>
          </div>
        ) : null}

        {coach.mode !== "requesting" ? (
          <div className="capture-tools">
            <div className="capture-control-group">
              <button className="button button-secondary" type="button" onClick={coach.startCalibration} disabled={coach.mode !== "live" || coach.isCalibrating || coach.livePoseState !== "tracked"}>
                <Gauge aria-hidden="true" />
                <span>{coach.calibration ? "Refresh upright reference" : "Set upright reference"}</span>
              </button>
              {cameraOptions.length > 1 ? (
                <label className="camera-select">
                  <ScanLine aria-hidden="true" />
                  <span>Camera</span>
                  <select
                    value={coach.activeCameraId ?? ""}
                    onChange={(event) => coach.selectCamera(event.target.value)}
                    disabled={coach.mode !== "live"}
                  >
                    {!coach.activeCameraId ? <option value="">Current camera</option> : null}
                    {cameraOptions.map((camera) => (
                      <option key={camera.deviceId} value={camera.deviceId}>{camera.label}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              {cameraOptions.length > 0 ? (
                <button
                  className="button button-icon icon-only"
                  type="button"
                  aria-label="Refresh camera list"
                  onClick={coach.refreshCameraOptions}
                  disabled={coach.mode !== "live"}
                >
                  <RotateCcw aria-hidden="true" />
                </button>
              ) : null}
              {coach.cameraOptics ? (
                <button
                  className="button button-quiet"
                  type="button"
                  aria-label="Mirror camera preview"
                  aria-pressed={coach.cameraOptics.mirrored}
                  onClick={coach.toggleCameraMirror}
                  disabled={coach.mode !== "live"}
                  title={coach.cameraOptics.mirroringKnown
                    ? "Change how the preview is displayed."
                    : "This camera did not report its direction. Toggle this if left and right feel reversed."}
                >
                  <ScanLine aria-hidden="true" />
                  <span>Mirror preview</span>
                </button>
              ) : null}
              <VoiceCoachToggle voiceCoach={voiceCoach} compact />
              {voiceCoach.enabled ? (
                <button
                  className="button button-quiet"
                  type="button"
                  onClick={voiceCoach.repeat}
                  disabled={!voiceCoach.canRepeat}
                >
                  <Volume2 aria-hidden="true" />
                  <span>Repeat cue</span>
                </button>
              ) : null}
            </div>
            <div className="engine-readout" aria-label="Pose engine performance">
              <Activity aria-hidden="true" />
              <span>
                {coach.inferenceMs ? `${Math.round(coach.inferenceMs)} ms` : "Waiting for pose"}
                {" · Full frame"}
                {coach.cameraOptics?.minimumZoomApplied ? " · minimum zoom" : ""}
              </span>
            </div>
          </div>
        ) : null}

        {coach.calibrationMessage ? <p className="inline-status" role="status">{coach.calibrationMessage}</p> : null}
        {voiceCoach.speechStatus ? <p className="inline-status" role="status">{voiceCoach.speechStatus}</p> : null}
      </section>

      <aside className="coach-rail" aria-label="Coaching feedback">
        <section className="cue-card" aria-live="polite">
          <span className="eyebrow">Current cue</span>
          <h1>{cue.title}</h1>
          <p>{cue.detail}</p>
        </section>

        <section className="quality-card" aria-label="View quality">
          <div>
            <span className="eyebrow">View quality</span>
            <strong>{quality.label}</strong>
          </div>
          <div className="quality-meter" aria-hidden="true">
            <span style={{ width: `${quality.value * 100}%` }} />
          </div>
          <small>{quality.detail}</small>
        </section>

        <MovementToggle open={movementOpen} onClick={() => setMovementOpen((value) => !value)} />

        {movementOpen ? (
          <section className="movement-panel" aria-label="Illustrative 3D movement detail">
            <ErrorBoundary fallback={
              <div className="movement-empty">
                <CircleAlert aria-hidden="true" />
                <strong>3D view unavailable</strong>
                <span>Your live coaching still works without WebGL.</span>
              </div>
            }>
              <div className="scene-wrap">
                <Suspense fallback={<div className="movement-empty" role="status">Loading movement view…</div>}>
                  <PoseScene
                    analysis={pose ?? preview}
                    layers={anatomyLayers}
                    aspect={cameraAspectRatio ?? 16 / 9}
                  />
                </Suspense>
              </div>
            </ErrorBoundary>
            <LayerControls layers={anatomyLayers} setLayers={setAnatomyLayers} />
            <p className="movement-caption">{preview
              ? "One wrist is obscured. The model uses the visible hand for both sides. Assessment paused."
              : "A standard body follows your estimated side-view motion. Stance and depth are illustrative."}
              {anatomyLayers.muscles && " Green highlights the hips and hamstrings, blue the quads. Muscle use is not measured."}</p>
          </section>
        ) : null}

        <section className="signal-section" aria-labelledby="signals-title">
          <div className="section-heading">
            <h2 id="signals-title">This rep</h2>
            <span>{assessed ? "Provisional cues" : "Not assessed"}</span>
          </div>
          <div className="signal-list">
            <SignalRow label="Hinge vs knees" id="hinge-ratio" analysis={assessed} />
            <SignalRow label="Hand height" id="arm-lift" analysis={assessed} />
            <SignalRow label="Finish posture" id="spine-stack" analysis={assessed} />
          </div>
        </section>

        <section className="recent-section" aria-labelledby="recent-title">
          <div className="section-heading">
            <h2 id="recent-title">Recent reps</h2>
            <span>{repCount ? `${repCount} detected` : "Complete a full cycle"}</span>
          </div>
          {coach.replayCount > 0 ? (
            <button type="button" className="button button-secondary review-button" onClick={onReview}>
              <Activity aria-hidden="true" /> End &amp; review {coach.replayCount} {coach.replayCount === 1 ? "rep" : "reps"}
            </button>
          ) : <small>Complete a clear swing to unlock replay.</small>}
        </section>

        <div className="notice notice-safety compact">
          <Info aria-hidden="true" />
          <p>Pose estimates cannot measure pain, bracing, muscle use, spinal load, or injury risk. Stop if you feel pain or lose control.</p>
        </div>
      </aside>
    </div>
  );
}

function SessionSetup({
  children,
  settings,
  setSettings
}: {
  children?: React.ReactNode;
  settings: CoachSettings;
  setSettings: React.Dispatch<React.SetStateAction<CoachSettings>>;
}) {
  const [weightInput, setWeightInput] = useState<string | null>(null);
  const titleId = useId();
  return (
    <section className="session-setup" aria-labelledby={titleId}>
      <div className="section-heading">
        <h2 id={titleId}>Session setup</h2>
        <span>Adjust anytime</span>
      </div>
      <div className="setup-fields">
        <label>
          <span>Bell weight</span>
          <div className="number-field">
            <input
              type="number"
              min={4}
              max={64}
              inputMode="numeric"
              value={weightInput ?? settings.bellKg}
              onChange={(event) => {
                const raw = event.target.value;
                setWeightInput(raw);
                if (raw !== "") {
                  setSettings((current) => ({ ...current, bellKg: clampNumber(raw, 4, 64) }));
                }
              }}
              onBlur={() => setWeightInput(null)}
            />
            <span>kg</span>
          </div>
        </label>
        <label>
          <span>Experience</span>
          <select
            value={settings.experience}
            onChange={(event) => setSettings((current) => ({ ...current, experience: event.target.value as CoachSettings["experience"] }))}
          >
            <option value="new">New</option>
            <option value="trained">Trained</option>
            <option value="advanced">Advanced</option>
          </select>
        </label>
        {children}
      </div>
      <div className="focus-field">
        <span>Focus</span>
        <div className="segmented-control" role="group" aria-label="Coaching focus">
          {(Object.keys(focusLabels) as Array<CoachSettings["goal"]>).map((goal) => (
            <button
              type="button"
              key={goal}
              aria-pressed={settings.goal === goal}
              className={settings.goal === goal ? "selected" : ""}
              onClick={() => setSettings((current) => ({ ...current, goal }))}
            >
              {focusLabels[goal]}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function SettingsDrawer({
  settings,
  setSettings,
  calibration,
  resetCalibration,
  onClose
}: {
  settings: CoachSettings;
  setSettings: React.Dispatch<React.SetStateAction<CoachSettings>>;
  calibration: CoachController["calibration"];
  resetCalibration: () => void;
  onClose: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab" || !drawerRef.current) {
        return;
      }
      const focusable = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => !element.hasAttribute("hidden"));
      if (!focusable.length) {
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    closeButtonRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus();
    };
  }, [onClose]);

  return (
    <div className="drawer-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <aside ref={drawerRef} className="settings-drawer" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="drawer-heading">
          <div>
            <span className="eyebrow">Preferences</span>
            <h2 id="settings-title">Coaching setup</h2>
          </div>
          <button ref={closeButtonRef} className="button button-icon icon-only" type="button" aria-label="Close settings" onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </div>

        <SessionSetup settings={settings} setSettings={setSettings} />

        <section className="settings-section">
          <span className="eyebrow">Supported movement</span>
          <strong>Two-hand · shoulder-height · hip-hinge swing</strong>
          <p>These experimental cues require a side view of this swing. Other swing styles can give misleading results.</p>
        </section>

        <section className="settings-section">
          <span className="eyebrow">Upright reference</span>
          <strong>{calibration ? `${calibration.sampleCount} accepted samples` : "Using conservative defaults"}</strong>
          <p>{calibration ? "This reference resets if the subject or camera view changes or the session ends." : "Set a standing reference once the live camera is running."}</p>
          {calibration ? (
            <button className="button button-secondary" type="button" onClick={resetCalibration}>
              <RotateCcw aria-hidden="true" />
              <span>Clear reference</span>
            </button>
          ) : null}
        </section>

        <section className="settings-section">
          <span className="eyebrow">Voice framing</span>
          <strong>Two original Maritime Command voices · no microphone</strong>
          <p>
            After you opt in, KB FORM loads a small, versioned pack of fixed AI-generated phrases
            from this site. That branded path sends no cues to a runtime synthesis provider. If it
            fails, KB FORM uses a browser-reported local English voice when available, then visual
            cues. Local voice availability and OS/browser privacy behaviour vary.
          </p>
        </section>

        <div className="notice notice-safety compact">
          <ShieldCheck aria-hidden="true" />
          <p>KB FORM is a general-wellness technique aid. It does not diagnose, treat, prevent injury, or replace a qualified professional.</p>
        </div>
      </aside>
    </div>
  );
}

function VoiceCoachToggle({
  voiceCoach,
  compact
}: {
  voiceCoach: VoiceCoachController;
  compact: boolean;
}) {
  const activeProfile = getCoachVoiceProfile(voiceCoach.selectedProfile);
  const loading = voiceCoach.transport === "loading";
  const usingDeviceFallback =
    voiceCoach.enabled && voiceCoach.transport === "device";
  const detail = loading
    ? `Preparing ${activeProfile.characterName}…`
    : voiceCoach.availability === "loading"
      ? "Checking audio…"
      : voiceCoach.availability === "unavailable"
        ? "Visual cues only"
        : voiceCoach.enabled && voiceCoach.transport === "pack"
          ? `${activeProfile.characterName} · verified pack`
          : voiceCoach.enabled && voiceCoach.transport === "device"
            ? "Device voice · privacy may vary"
            : "Off · no microphone";

  return (
    <div className={`voice-coach-control${compact ? " is-compact" : ""}`}>
      {compact ? (
        <label className="voice-profile-select">
          <span>Coach voice</span>
          <select
            aria-label="Coach voice"
            value={voiceCoach.selectedProfile}
            disabled={loading || usingDeviceFallback}
            onChange={(event) => voiceCoach.selectProfile(event.target.value as VoiceProfileId)}
          >
            {COACH_VOICE_PROFILES.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.characterName} · {profile.descriptor}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="voice-coach-panel">
          <div className="voice-coach-header">
            <div className="voice-coach-identity">
              {voiceCoach.enabled ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
              <span>
                <strong>{VOICE_COACH_LABEL}</strong>
                <small>{detail}</small>
              </span>
            </div>
            <button
              className="voice-coach-power"
              type="button"
              aria-label={VOICE_COACH_LABEL}
              aria-pressed={voiceCoach.enabled}
              aria-busy={loading}
              disabled={voiceCoach.availability !== "ready" && !voiceCoach.enabled}
              onClick={voiceCoach.toggle}
            >
              <Power aria-hidden="true" />
            </button>
          </div>

          <fieldset className="voice-profile-picker">
            <legend className="visually-hidden">Choose a coach voice</legend>
            {COACH_VOICE_PROFILES.map((profile) => (
              <button
                key={profile.id}
                type="button"
                aria-label={profile.accessibleLabel}
                aria-pressed={voiceCoach.selectedProfile === profile.id}
                disabled={loading || usingDeviceFallback}
                onClick={() => voiceCoach.selectProfile(profile.id)}
              >
                <span>
                  <strong>{profile.characterName}</strong>
                  <small>{profile.descriptor}</small>
                </span>
                {voiceCoach.selectedProfile === profile.id ? (
                  <Check className="selection-check" aria-hidden="true" />
                ) : null}
              </button>
            ))}
          </fieldset>

          <p className="voice-ai-disclosure">{COACH_VOICE_DISCLOSURE}</p>
        </div>
      )}

      {compact ? (
        <>
          <button
            className="voice-coach-toggle is-compact"
            type="button"
            aria-label={VOICE_COACH_LABEL}
            aria-pressed={voiceCoach.enabled}
            aria-busy={loading}
            disabled={voiceCoach.availability !== "ready" && !voiceCoach.enabled}
            onClick={voiceCoach.toggle}
          >
            {voiceCoach.enabled ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
            <span>
              <strong>{VOICE_COACH_LABEL}</strong>
              <small>{detail}</small>
            </span>
          </button>
          <p className="voice-ai-disclosure is-compact">{COACH_VOICE_DISCLOSURE}</p>
        </>
      ) : null}
    </div>
  );
}

function SignalRow({ label, id, analysis }: { label: string; id: string; analysis: AnalysisFrame | null }) {
  // Joint labels position overlay markers. A cue ID identifies the observation.
  const watch = analysis?.feedback.some((item) => item.id === id && item.severity !== "good");
  return (
    <div className="signal-row" data-status={watch ? "watch" : "waiting"}>
      {watch ? <CircleAlert aria-hidden="true" /> : <span className="signal-placeholder" aria-hidden="true" />}
      <div>
        <strong>{label}</strong>
        <span>{watch ? "Watch next rep" : analysis ? "No cue this frame" : "Awaiting a clear rep"}</span>
      </div>
    </div>
  );
}

function MovementToggle({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button className="movement-toggle" type="button" onClick={onClick} aria-expanded={open}>
      <span>
        <Box aria-hidden="true" />
        3D movement detail
      </span>
      <ChevronDown aria-hidden="true" />
    </button>
  );
}

function LayerControls({
  layers,
  setLayers
}: {
  layers: AnatomyLayerState;
  setLayers: React.Dispatch<React.SetStateAction<AnatomyLayerState>>;
}) {
  const controls: Array<{ id: AnatomyLayerId; label: string }> = [
    { id: "body", label: "Body" },
    { id: "muscles", label: "Regions" },
    { id: "skeleton", label: "Skeleton" },
    { id: "trail", label: "Trail" }
  ];

  return (
    <div className="layer-controls" role="group" aria-label="3D movement layers">
      {controls.map((control) => (
        <button
          type="button"
          key={control.id}
          aria-pressed={layers[control.id]}
          className={layers[control.id] ? "selected" : ""}
          onClick={() => setLayers((current) => {
            const next = { ...current, [control.id]: !current[control.id] };
            if (control.id === "muscles" && next.muscles) next.body = true;
            if (!next.body) next.muscles = false;
            if (!next.body && !next.skeleton) {
              if (control.id === "body") next.skeleton = true;
              else next.body = true;
            }
            return next;
          })}
        >
          {control.label}
        </button>
      ))}
    </div>
  );
}

function getCue(analysis: AnalysisFrame | null): { title: string; detail: string } {
  if (!analysis) {
    return { title: "Find a clear side view", detail: "Keep your head, hands, bell, and feet visible before coaching begins." };
  }
  if (analysis.assessmentStatus !== "assessed" || analysis.phase === "waiting") {
    return { title: "Ready when you are", detail: "Keep the backswing, drive and finish in view." };
  }
  const feedback = analysis.feedback.find((item) => item.severity !== "good") ?? analysis.feedback[0];
  return feedback
    ? { title: feedback.label, detail: feedback.detail }
    : { title: "Rep observed", detail: "No high-confidence adjustment is available for this frame." };
}

function getViewQuality(analysis: AnalysisFrame | null): { label: string; value: number; detail: string } {
  const confidence = analysis?.confidence ?? 0;
  if (confidence >= 0.78) {
    return { label: "Good", value: confidence, detail: "Strong landmark and framing signal" };
  }
  if (confidence >= MIN_FRAME_CONFIDENCE) {
    return { label: "Fair", value: confidence, detail: "Keep the bell and both feet in frame" };
  }
  return { label: "Adjust view", value: confidence, detail: "Move side-on and show your full body" };
}

function clampNumber(raw: string, minimum: number, maximum: number): number {
  const value = Number(raw);
  return Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, value)) : minimum;
}
