import { StrictMode } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalysisFrame } from "./types";

type LiveReadout = Pick<AnalysisFrame, "assessmentStatus" | "confidence" | "phase" | "landmarks" | "feedback" | "repCount">;

const controller = vi.hoisted(() => ({
  startCamera: vi.fn(),
  selectCamera: vi.fn(),
  refreshCameraOptions: vi.fn(),
  toggleCameraMirror: vi.fn(),
  startDemo: vi.fn(),
  togglePause: vi.fn(),
  endSession: vi.fn(),
  getReplays: vi.fn(),
  replayCount: 0,
  startCalibration: vi.fn(),
  resetCalibration: vi.fn(),
  analyzeClip: vi.fn(),
  cancelClipAnalysis: vi.fn(),
  clipBusy: false,
  liveGuidanceEpoch: 0,
  livePoseState: "tracked",
  mode: "ready",
  source: null as "camera" | "demo" | null,
  analysis: null as LiveReadout | null,
  cameraOptions: [] as Array<{ deviceId: string; label: string }>,
  activeCameraId: null as string | null,
  cameraOptics: null as null | {
    mirrored: boolean;
    mirroringKnown: boolean;
    width: number | null;
    height: number | null;
    aspectRatio: number | null;
    minimumZoomApplied: boolean;
  }
}));

const voicePack = vi.hoisted(() => ({
  create: vi.fn(),
  supports: vi.fn()
}));

vi.mock("./hooks/usePoseCoach", () => ({
  usePoseCoach: () => ({
    attachVideo: vi.fn(),
    attachOverlay: vi.fn(),
    modelStatus: "ready",
    modelError: "",
    modelDelegate: "GPU",
    cameraError: "",
    inferenceMs: null,
    calibration: null,
    isCalibrating: false,
    calibrationProgress: 0,
    calibrationMessage: "",
    ...controller
  })
}));

vi.mock("./lib/coachVoicePackClient", () => ({
  createCoachVoicePackClient: voicePack.create,
  supportsCoachVoicePack: voicePack.supports
}));

import App from "./App";
import { examples } from "./lib/swingExample";

describe("KB FORM setup experience", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    voicePack.create.mockReset();
    voicePack.supports.mockReset().mockReturnValue(false);
    controller.clipBusy = false;
    controller.replayCount = 0;
    controller.liveGuidanceEpoch = 0;
    controller.livePoseState = "tracked";
    controller.mode = "ready";
    controller.source = null;
    controller.analysis = null;
    controller.cameraOptions = [];
    controller.activeCameraId = null;
    controller.cameraOptics = null;
  });
  afterEach(() => {
    cleanup();
    window.history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
    Reflect.deleteProperty(window, "speechSynthesis");
  });

  it("presents the camera, preview, privacy, and safety paths", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "Set up your camera" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start camera" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Preview coaching" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Analyze a clip" })).toBeEnabled();
    const roomView = screen.getByRole("button", { name: /Room view/i });
    const selfieView = screen.getByRole("button", { name: /Selfie view/i });
    expect(roomView).toHaveAttribute("aria-pressed", "true");
    expect(roomView.querySelector(".selection-check")).toBeInTheDocument();
    expect(selfieView).toHaveAttribute("aria-pressed", "false");
    expect(selfieView.querySelector(".selection-check")).not.toBeInTheDocument();
    expect(screen.getByText(/Fill about 55–80% of the full frame/i)).toBeInTheDocument();
    expect(screen.queryByText(/2–3 m/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Voice framing coach/i })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /British male Maritime Command coach/i })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: /British female Maritime Command coach/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByText("Harbour")).toBeInTheDocument();
    expect(screen.getByText("Crown")).toBeInTheDocument();
    expect(screen.queryByText(/Brisk British leadership delivery/i)).not.toBeInTheDocument();
    expect(screen.getByText(/downloads fixed coach audio from this site/i)).toBeInTheDocument();
    expect(screen.getByText(/Original AI-generated voices/i)).toBeInTheDocument();
    expect(screen.getByText(/Technique awareness, not a safety verdict/i)).toBeInTheDocument();
  });

  it("lets a lifter replace a weight with a two-digit value starting below the minimum", async () => {
    const user = userEvent.setup();
    render(<App />);
    const input = screen.getByRole("spinbutton", { name: /Bell weight/ });
    await user.clear(input);
    await user.type(input, "24");
    await user.tab();
    expect(input).toHaveValue(24);
  });

  it("moves focus into the local clip workspace and restores it after closing", async () => {
    const user = userEvent.setup();
    render(<App />);

    const trigger = screen.getByRole("button", { name: "Analyze a clip" });
    await user.click(trigger);

    expect(await screen.findByRole("heading", { name: "Show us three clear swings" }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose a video" })).toHaveFocus();
    expect(screen.getByText(/never leaves this device/i)).toBeInTheDocument();
    expect(controller.startCamera).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Close clip analysis" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Analyze a clip" })).toHaveFocus());
  });

  it("disables settings while a clip analysis is running", () => {
    controller.clipBusy = true;
    render(<App />);

    expect(screen.getByRole("button", { name: "Open settings" })).toBeDisabled();
  });

  it("opens keyboard-addressable settings and exposes non-medical focus choices", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Open settings" }));
    const dialog = screen.getByRole("dialog", { name: "Coaching setup" });
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Technique" })).toHaveAttribute("aria-pressed", "true");
    expect(within(dialog).getByRole("button", { name: "Conditioning" })).toHaveAttribute("aria-pressed", "false");
    expect(within(dialog).queryByRole("button", { name: /rehab/i })).not.toBeInTheDocument();
    expect(within(dialog).getByText(/experimental cues require a side view/i)).toBeVisible();
    expect(within(dialog).queryByText(/validated mode/i)).not.toBeInTheDocument();
  });

  it("maps each provisional live observation to its own signal row and withholds unsupported cues", () => {
    controller.mode = "live";
    controller.source = "camera";
    const frame: LiveReadout = {
      assessmentStatus: "assessed",
      phase: "backswing",
      confidence: 0.91,
      landmarks: [],
      repCount: 2,
      feedback: [
        { id: "hinge-ratio", label: "Review the hinge", detail: "Inspect knee bend.", joint: "knees", severity: "watch", score: 0.5 }
      ]
    };
    controller.analysis = frame;
    const { rerender } = render(<App />);
    const section = within(screen.getByRole("region", { name: "This rep" }));
    const row = (label: string) => section.getByText(label).parentElement;
    expect(section.getByText("Provisional cues")).toBeVisible();
    expect(row("Hinge vs knees")).toHaveTextContent("Watch next rep");
    expect(row("Hand height")).toHaveTextContent("No cue this frame");
    expect(row("Finish posture")).toHaveTextContent("No cue this frame");

    controller.analysis = {
      ...frame,
      phase: "float",
      feedback: [
        { id: "arm-lift", label: "Check hand height", detail: "Review wrists.", joint: "shoulders", severity: "fix", score: 0.4 },
        { id: "spine-stack", label: "Review finish", detail: "Check angle.", joint: "spine", severity: "watch", score: 0.5 }
      ]
    };
    rerender(<App />);
    expect(row("Hinge vs knees")).toHaveTextContent("No cue this frame");
    expect(row("Hand height")).toHaveTextContent("Watch next rep");
    expect(row("Finish posture")).toHaveTextContent("Watch next rep");

    for (const override of [
      { assessmentStatus: "unassessed" }, { phase: "waiting" }, { confidence: 0.61 }, { confidence: Number.NaN }
    ] as const) {
      controller.analysis = { ...frame, ...override };
      rerender(<App />);
      expect(section.getByText("Not assessed")).toBeVisible();
      expect(section.queryByText("Watch next rep")).not.toBeInTheDocument();
      expect(screen.queryByText("Review the hinge")).not.toBeInTheDocument();
    }
  });

  it("routes preview coaching without requesting camera access", async () => {
    const user = userEvent.setup();
    render(<App />);

    const preview = screen.getByRole("button", { name: "Preview coaching" });
    expect(preview).toHaveAccessibleDescription("3D anatomy · No camera");
    await user.click(preview);
    expect(window.location.search).toBe("?view=anatomy");
    expect(controller.startDemo).toHaveBeenCalledOnce();
    expect(controller.startCamera).not.toHaveBeenCalled();
  });

  it("opens the linked example once and clears its URL when changing workspaces", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/?ref=guide&view=anatomy#main-content");
    const app = <StrictMode><App /></StrictMode>;
    const { rerender } = render(app);
    expect(controller.startDemo).toHaveBeenCalledOnce();
    expect(controller.startCamera).not.toHaveBeenCalled();
    controller.source = "demo";
    controller.mode = "demo";
    rerender(<StrictMode><App /></StrictMode>);
    await user.click(screen.getByRole("button", { name: "Live coach" }));
    expect(controller.endSession).toHaveBeenCalledOnce();
    expect(window.location.search).toBe("?ref=guide&view=coach");
    expect(window.location.hash).toBe("#main-content");
  });

  it("illustrates each setup tip and respects the overlay switch without opening the camera", async () => {
    const user = userEvent.setup();
    render(<App />);
    const next = screen.getByRole("button", { name: "Next setup tip" });
    const overlay = screen.getByRole("button", { name: "Overlay" });

    await user.click(next);
    expect(screen.getByText("Clear the space")).toBeVisible();
    expect(screen.getByText("Behind")).toBeVisible();
    await user.click(overlay);
    expect(screen.queryByText("Behind")).not.toBeInTheDocument();
    await user.click(next);
    expect(screen.getByText("Check the light")).toBeVisible();
    expect(screen.queryByText("Face the light")).not.toBeInTheDocument();
    await user.click(overlay);
    expect(screen.getByText("Face the light")).toBeVisible();
    await user.click(next);
    expect(screen.getByText("Stand side-on")).toBeVisible();
    expect(controller.startCamera).not.toHaveBeenCalled();
  });

  it("keeps camera and review choices when switching workspaces", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Selfie view" }));
    await user.selectOptions(screen.getByLabelText("Auto-review"), "5");
    await user.click(screen.getByRole("button", { name: "Analyze a clip" }));
    await user.click(await screen.findByRole("button", { name: "Close clip analysis" }));

    expect(screen.getByRole("button", { name: "Selfie view" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Auto-review")).toHaveValue("5");
    await user.click(screen.getByRole("button", { name: "Start camera" }));
    expect(controller.startCamera).toHaveBeenCalledWith("user");
  });

  it("starts the recommended room view and lets the user choose selfie view", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Start camera" }));
    expect(controller.startCamera).toHaveBeenLastCalledWith("environment");

    await user.click(screen.getByRole("button", { name: /Selfie view/i }));
    await user.click(screen.getByRole("button", { name: "Start camera" }));
    expect(controller.startCamera).toHaveBeenLastCalledWith("user");
  });

  it("uses an on-device English fallback only after explicit opt-in", async () => {
    const user = userEvent.setup();
    const speak = vi.fn();
    class Utterance {
      voice: SpeechSynthesisVoice | null = null;
      lang = "";
      rate = 1;
      pitch = 1;
      volume = 1;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    }
    const localVoice = {
      default: true,
      lang: "en-GB",
      localService: true,
      name: "System voice",
      voiceURI: "system"
    } as SpeechSynthesisVoice;
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        cancel: vi.fn(),
        speak,
        getVoices: () => [localVoice],
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }
    });
    vi.stubGlobal("SpeechSynthesisUtterance", Utterance);

    render(<App />);
    const toggle = screen.getByRole("button", { name: /Voice framing coach/i });
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);

    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(speak).toHaveBeenCalledOnce();
    expect((speak.mock.calls[0][0] as Utterance).text).toBe("Voice framing coach on.");
    expect((speak.mock.calls[0][0] as Utterance).voice).toBe(localVoice);
    expect(screen.queryByText(/no microphone or audio recording/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Device voice.*privacy may vary/i)).toBeInTheDocument();
  });

  it("keeps the voice toggle name stable while announcing branded-pack loading", async () => {
    const user = userEvent.setup();
    let finishActivation!: () => void;
    const activation = new Promise<void>((resolve) => {
      finishActivation = resolve;
    });
    const client = {
      activate: vi.fn(() => activation),
      speak: vi.fn().mockReturnValue(true),
      cancel: vi.fn(),
      deactivate: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined)
    };
    voicePack.supports.mockReturnValue(true);
    voicePack.create.mockReturnValue(client);

    render(<App />);
    const toggle = screen.getByRole("button", {
      name: "Voice framing coach"
    });

    expect(toggle).toHaveAttribute("aria-busy", "false");
    await user.click(toggle);

    expect(screen.getByRole("button", {
      name: "Voice framing coach"
    })).toBe(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(toggle).toHaveAttribute("aria-busy", "true");
    expect(toggle).toHaveAccessibleName("Voice framing coach");
    expect(screen.getByText("Preparing Crown…")).toBeInTheDocument();
    const loadingStatus = screen.getByText("Loading the British Maritime Command voice…");
    expect(loadingStatus).toBeVisible();
    expect(loadingStatus).toHaveAttribute("role", "status");

    finishActivation();
    await waitFor(() => expect(toggle).toHaveAttribute("aria-busy", "false"));
    expect(screen.getByText("Crown · verified pack")).toBeInTheDocument();
  });

  it("lets the user choose either AI command profile before enabling speech", async () => {
    const user = userEvent.setup();
    render(<App />);

    const male = screen.getByRole("button", { name: /British male Maritime Command coach/i });
    const female = screen.getByRole("button", { name: /British female Maritime Command coach/i });
    expect(female).toHaveAttribute("aria-pressed", "true");
    expect(female.querySelector(".selection-check")).toBeInTheDocument();
    expect(male.querySelector(".selection-check")).not.toBeInTheDocument();

    await user.click(male);

    expect(male).toHaveAttribute("aria-pressed", "true");
    expect(female).toHaveAttribute("aria-pressed", "false");
    expect(male.querySelector(".selection-check")).toBeInTheDocument();
    expect(female.querySelector(".selection-check")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Voice framing coach/i })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  it("renders a faithful full-frame live preview and an exact camera picker", async () => {
    const user = userEvent.setup();
    controller.mode = "live";
    controller.source = "camera";
    controller.cameraOptics = {
      mirrored: true,
      mirroringKnown: true,
      width: 720,
      height: 960,
      aspectRatio: 0.75,
      minimumZoomApplied: false
    };
    controller.activeCameraId = "front";
    controller.cameraOptions = [
      { deviceId: "front", label: "Front camera" },
      { deviceId: "wide", label: "Rear camera" }
    ];

    render(<App />);

    const video = screen.getByLabelText("Mirrored live camera feed");
    expect(video).toHaveClass("is-mirrored");
    const capture = video.closest(".capture-media");
    expect(capture).toHaveStyle({ aspectRatio: "0.75" });
    expect(screen.getByText("Step into view")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mirror camera preview" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await user.click(screen.getByRole("button", { name: "Mirror camera preview" }));
    expect(controller.toggleCameraMirror).toHaveBeenCalledOnce();
    await user.selectOptions(screen.getByRole("combobox", { name: "Camera" }), "wide");
    expect(controller.selectCamera).toHaveBeenCalledWith("wide");
    expect(screen.getByRole("combobox", { name: "Coach voice" })).toHaveValue("female-command");
    expect(screen.getByRole("button", { name: "Voice framing coach" })).toHaveTextContent(
      "Voice framing coach"
    );
    expect(screen.getByText(/Original AI-generated voices/i)).toBeInTheDocument();
  });
});

describe("live replay", () => {
  afterEach(cleanup);
  it("ends camera capture before manual review and clears the replay on exit", async () => {
    const user = userEvent.setup();
    controller.mode = "ready";
    controller.source = null;
    controller.endSession.mockClear();
    controller.getReplays.mockReturnValue([...examples, { ...examples[0], number: 3 }]);
    const { rerender } = render(<App />);

    controller.mode = "live";
    controller.source = "camera";
    controller.replayCount = 3;
    rerender(<App />);
    await user.click(screen.getByRole("button", { name: "End & review 3 reps" }));
    expect(controller.endSession).toHaveBeenCalledOnce();
    controller.mode = "ready";
    controller.source = null;
    controller.replayCount = 0;
    rerender(<App />);
    expect(await screen.findByRole("button", { name: "Rep 3" }, { timeout: 5000 })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Close & clear" }));
    expect(screen.queryByRole("button", { name: "Rep 3" })).not.toBeInTheDocument();
  });
});
