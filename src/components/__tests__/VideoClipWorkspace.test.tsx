import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClipAnalysisOptions, ClipAnalysisRunResult } from "../../hooks/usePoseCoach";
import * as drawing from "../../lib/drawing";
import { SwingAnalyzer } from "../../lib/swingAnalyzer";
import { VIDEO_CLIP_LIMITS } from "../../lib/videoClip";
import VideoClipWorkspace from "../VideoClipWorkspace";

type AnalyzeClip = (options: ClipAnalysisOptions) => Promise<ClipAnalysisRunResult>;

function createProps(
  analyzeClip: AnalyzeClip = vi.fn<AnalyzeClip>(
    () => new Promise<ClipAnalysisRunResult>(() => undefined)
  )
) {
  return {
    modelStatus: "ready" as const,
    modelError: "",
    analyzeClip,
    cancelClipAnalysis: vi.fn(),
    onClose: vi.fn()
  };
}

function chooseFile(container: HTMLElement, file: File): void {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) {
    throw new Error("Video file input was not rendered.");
  }
  fireEvent.change(input, { target: { files: [file] } });
}

function loadMetadata(video: HTMLVideoElement, duration = 25, width = 1920, height = 1080): void {
  Object.defineProperties(video, {
    duration: { configurable: true, value: duration },
    videoWidth: { configurable: true, value: width },
    videoHeight: { configurable: true, value: height }
  });
  fireEvent.loadedMetadata(video);
}

function setMediaError(video: HTMLVideoElement, code: number): void {
  Object.defineProperty(video, "error", {
    configurable: true,
    value: { code } satisfies Pick<MediaError, "code">
  });
}

describe("VideoClipWorkspace", () => {
  let createObjectUrl: ReturnType<typeof vi.spyOn>;
  let revokeObjectUrl: ReturnType<typeof vi.spyOn>;
  let nextObjectUrl: number;

  beforeEach(() => {
    nextObjectUrl = 0;
    createObjectUrl = vi.spyOn(URL, "createObjectURL").mockImplementation(
      () => `blob:kb-form-${++nextObjectUrl}`
    );
    revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("presents a private local upload path with explicit formats and limits", () => {
    const { container } = render(<VideoClipWorkspace {...createProps()} />);

    expect(screen.getByRole("heading", { name: "Show us three clear swings" })).toBeInTheDocument();
    const uploadButton = screen.getByRole("button", { name: "Choose a video" });
    expect(uploadButton).toBeEnabled();
    expect(uploadButton).toHaveFocus();
    expect(screen.getByText(/select the clearest 4–10 seconds/i)).toBeInTheDocument();
    expect(screen.getByText(/never leaves this device/i)).toBeInTheDocument();
    expect(screen.getByText(/does not upload, store, or transcode/i)).toBeInTheDocument();
    expect(screen.getByText("MP4 · WebM · MOV")).toBeInTheDocument();
    expect(screen.getByText(
      `Up to ${VIDEO_CLIP_LIMITS.maxSourceDurationSeconds}s · ${Math.round(VIDEO_CLIP_LIMITS.maxFileBytes / (1024 * 1024))} MB`
    )).toBeInTheDocument();

    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).toHaveAttribute(
      "accept",
      "video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
    );
  });

  it.each([
    {
      name: "oversized file",
      makeFile: () => {
        const file = new File(["video"], "swing.mp4", { type: "video/mp4" });
        Object.defineProperty(file, "size", {
          configurable: true,
          value: VIDEO_CLIP_LIMITS.maxFileBytes + 1
        });
        return file;
      },
      message: /smaller than 200 MB/i
    },
    {
      name: "unsupported file",
      makeFile: () => new File(["not video"], "swing.txt", { type: "text/plain" }),
      message: /choose an MP4, WebM, or MOV video/i
    }
  ])("rejects an $name before creating an object URL", ({ makeFile, message }) => {
    const { container } = render(<VideoClipWorkspace {...createProps()} />);

    chooseFile(container, makeFile());

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(createObjectUrl).not.toHaveBeenCalled();
    expect(revokeObjectUrl).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Show us three clear swings" })).toBeInTheDocument();
  });

  it("creates a local object URL and enables a ten-second selection after metadata loads", async () => {
    const { container } = render(<VideoClipWorkspace {...createProps()} />);
    const file = new File(["video"], "side-view.mp4", { type: "video/mp4" });

    chooseFile(container, file);

    expect(createObjectUrl).toHaveBeenCalledOnce();
    expect(createObjectUrl).toHaveBeenCalledWith(file);
    expect(screen.getByText("Reading clip metadata…")).toBeInTheDocument();

    const video = screen.getByLabelText("Selected source video") as HTMLVideoElement;
    loadMetadata(video, 25, 1920, 1080);

    await waitFor(() => expect(screen.getByText("10.0s selected")).toBeInTheDocument());
    expect(screen.getByRole("slider", { name: /^Start/i })).toHaveValue("0");
    expect(screen.getByRole("slider", { name: /^End/i })).toHaveValue("10");
    expect(screen.getByRole("button", { name: "Analyze selected 10.0s" })).toBeEnabled();
    expect(screen.getByText("1920 × 1080 · 00:25.0")).toBeInTheDocument();
  });

  it("requests the model only after valid video metadata is available", () => {
    const onClipReady = vi.fn();
    const { container } = render(<VideoClipWorkspace {...createProps()} onClipReady={onClipReady} />);
    chooseFile(container, new File(["clip"], "short.mp4"));
    loadMetadata(screen.getByLabelText("Selected source video") as HTMLVideoElement, 1);
    expect(onClipReady).not.toHaveBeenCalled();
    chooseFile(container, new File(["clip"], "long.mp4"));
    expect(onClipReady).not.toHaveBeenCalled();
    loadMetadata(screen.getByLabelText("Selected source video") as HTMLVideoElement, 25);
    expect(onClipReady).toHaveBeenCalledOnce();
  });

  it("uses the same file checks when dropping a single video", () => {
    render(<VideoClipWorkspace {...createProps()} />);
    const target = screen.getByRole("region", { name: "Show us three clear swings" });
    const file = new File(["clip"], "swings.webm", { type: "video/webm" });
    fireEvent.dragOver(target);
    expect(screen.getByText("Release to open this video")).toBeVisible();
    fireEvent.drop(target, { dataTransfer: { files: [file, file] } });
    expect(screen.getByRole("alert")).toHaveTextContent("Drop one");
    fireEvent.drop(target, { dataTransfer: { files: [new File(["x"], "notes.txt")] } });
    expect(screen.getByRole("alert")).toHaveTextContent(/choose an MP4/i);
    expect(createObjectUrl).not.toHaveBeenCalled();
    fireEvent.drop(target, { dataTransfer: { files: [file] } });
    expect(createObjectUrl).toHaveBeenCalledExactlyOnceWith(file);
    expect(screen.getByLabelText("Selected source video")).toHaveAttribute("src", "blob:kb-form-1");
  });

  it("revokes a source and restores the uploader when metadata remains pending", async () => {
    vi.useFakeTimers();
    const props = createProps();
    const { container } = render(<VideoClipWorkspace {...props} />);

    chooseFile(container, new File(["video"], "metadata-stall.mp4", { type: "video/mp4" }));

    expect(screen.getByText("Reading clip metadata…")).toBeInTheDocument();
    expect(createObjectUrl).toHaveReturnedWith("blob:kb-form-1");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(7_999);
    });
    expect(screen.getByText("Reading clip metadata…")).toBeInTheDocument();
    expect(revokeObjectUrl).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2);
    });

    expect(revokeObjectUrl).toHaveBeenCalledOnce();
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:kb-form-1");
    expect(props.cancelClipAnalysis).toHaveBeenCalledOnce();
    expect(screen.getByRole("heading", { name: "Show us three clear swings" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Reading this video's metadata took too long. It may be damaged or use an unsupported codec."
    );
  });

  it("rejects an unsupported native source during metadata loading with explicit codec guidance", () => {
    const props = createProps();
    const { container } = render(<VideoClipWorkspace {...props} />);
    chooseFile(container, new File(["video"], "unsupported.mov", { type: "video/quicktime" }));
    const video = screen.getByLabelText("Selected source video") as HTMLVideoElement;
    setMediaError(video, 4);

    fireEvent.error(video);

    expect(props.cancelClipAnalysis).toHaveBeenCalledOnce();
    expect(revokeObjectUrl).toHaveBeenCalledOnce();
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:kb-form-1");
    expect(screen.getByRole("heading", { name: "Show us three clear swings" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This browser does not support the video's container or codec. Try H.264 MP4 or VP8/VP9 WebM."
    );
  });

  it("keeps every edited trim window between four and ten seconds", async () => {
    const { container } = render(<VideoClipWorkspace {...createProps()} />);
    chooseFile(container, new File(["video"], "long-swing.webm", { type: "video/webm" }));
    loadMetadata(screen.getByLabelText("Selected source video") as HTMLVideoElement, 30);

    const start = screen.getByRole("slider", { name: /^Start/i });
    const end = screen.getByRole("slider", { name: /^End/i });

    fireEvent.change(end, { target: { value: "30" } });
    await waitFor(() => expect(screen.getByText("10.0s selected")).toBeInTheDocument());
    expect(start).toHaveValue("20");
    expect(end).toHaveValue("30");

    fireEvent.change(start, { target: { value: "29.5" } });
    await waitFor(() => expect(screen.getByText("4.0s selected")).toBeInTheDocument());
    expect(start).toHaveValue("26");
    expect(end).toHaveValue("30");
  });

  it("seeks when adjusting a boundary and previews only the selected part", () => {
    const { container } = render(<VideoClipWorkspace {...createProps()} />);
    chooseFile(container, new File(["clip"], "swings.mp4"));
    const video = screen.getByLabelText("Selected source video") as HTMLVideoElement;
    loadMetadata(video, 59.98);
    expect(screen.getByText(/1920 × 1080 · 01:00.0/)).toBeVisible();
    const playhead = screen.getByRole("slider", { name: "Scrub source video" });
    fireEvent.change(playhead, { target: { value: "33.2" } });
    expect(video.currentTime).toBeCloseTo(33.2);
    fireEvent.click(screen.getByRole("button", { name: "Set end at playhead" }));
    fireEvent.change(screen.getByRole("slider", { name: /^Start/ }), { target: { value: "26.8" } });
    expect(video.currentTime).toBeCloseTo(26.8);
    expect(screen.getByText("6.4s selected")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Preview selection" }));
    expect(screen.getByRole("button", { name: "Pause preview" })).toBeEnabled();
    video.currentTime = 33.3;
    fireEvent.timeUpdate(video);
    expect(video.currentTime).toBeCloseTo(26.8);
    expect(playhead).toHaveValue("26.8");
    expect(screen.getByRole("button", { name: "Preview selection" })).toBeEnabled();
  });

  it("ignores a rejected play request after a source is removed", async () => {
    let rejectPlay!: (error: DOMException) => void;
    vi.mocked(HTMLMediaElement.prototype.play).mockReturnValueOnce(new Promise<void>((_, reject) => { rejectPlay = reject; }));
    const { container } = render(<VideoClipWorkspace {...createProps()} />);
    chooseFile(container, new File(["clip"], "swings.mp4"));
    loadMetadata(screen.getByLabelText("Selected source video") as HTMLVideoElement);
    fireEvent.click(screen.getByRole("button", { name: "Play full source" }));
    fireEvent.click(screen.getByRole("button", { name: "Choose another video" }));
    await act(async () => rejectPlay(new DOMException("Interrupted", "AbortError")));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("moves and resizes the analysis crop with distinct keyboard controls", async () => {
    const { container } = render(<VideoClipWorkspace {...createProps()} />);
    chooseFile(container, new File(["video"], "keyboard-crop.mp4", { type: "video/mp4" }));
    loadMetadata(screen.getByLabelText("Selected source video") as HTMLVideoElement, 12);

    const crop = screen.getByRole("group", { name: /^Analysis frame\./i });
    const resize = screen.getByRole("button", { name: /^Resize analysis frame\./i });
    expect(resize).toHaveAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight ArrowUp ArrowDown");

    crop.focus();
    fireEvent.keyDown(crop, { key: "ArrowRight" });
    await waitFor(() => expect(Number.parseFloat(crop.style.left)).toBeCloseTo(15));

    resize.focus();
    fireEvent.keyDown(resize, { key: "ArrowLeft" });
    await waitFor(() => {
      expect(Number.parseFloat(crop.style.width)).toBeCloseTo(71);
      expect(Number.parseFloat(crop.style.left)).toBeCloseTo(15);
    });
    fireEvent.keyDown(resize, { key: "ArrowUp", shiftKey: true });
    await waitFor(() => expect(Number.parseFloat(crop.style.height)).toBeCloseTo(89));
  });

  it("starts analysis with the bounded window, crop, and inference size, then exposes branded progress and cancellation", async () => {
    const user = userEvent.setup();
    const analyzeClip = vi.fn<AnalyzeClip>(
      () => new Promise<ClipAnalysisRunResult>(() => undefined)
    );
    const props = createProps(analyzeClip);
    const { container } = render(<VideoClipWorkspace {...props} />);
    chooseFile(container, new File(["video"], "swing.mov", { type: "video/quicktime" }));
    const video = screen.getByLabelText("Selected source video") as HTMLVideoElement;
    loadMetadata(video, 18, 1920, 1080);

    await user.click(screen.getByRole("button", { name: "Analyze selected 10.0s" }));

    expect(analyzeClip).toHaveBeenCalledOnce();
    expect(analyzeClip).toHaveBeenCalledWith({
      video,
      startTime: 0,
      endTime: 10,
      crop: { x: 0.14, y: 0.04, width: 0.72, height: 0.92 },
      output: { width: 640, height: 460 },
      onProgress: expect.any(Function)
    });
    const progressbar = screen.getByRole("progressbar", { name: "Swing analysis progress" });
    expect(progressbar).toHaveValue(0);
    expect(container.querySelector(".kettlebell-swing-loader__mark")).toBeInTheDocument();
    expect(screen.getByText("Your clip stays on this device")).toBeInTheDocument();

    const options = analyzeClip.mock.calls[0]![0];
    act(() => {
      options.onProgress({
        stage: "checking",
        progress: 0.64,
        processedFrames: 24,
        expectedFrames: 40
      });
    });
    expect(progressbar).toHaveValue(64);
    expect(screen.getByText("Analyzing frame 24 of 40")).toBeInTheDocument();
    expect(screen.getAllByText("Checking visible signals").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Cancel analysis" }));
    expect(props.cancelClipAnalysis).toHaveBeenCalledOnce();
  });

  it("preserves the editable clip and cancels once when native decoding fails during analysis", async () => {
    const user = userEvent.setup();
    const props = createProps();
    const { container } = render(<VideoClipWorkspace {...props} />);
    chooseFile(container, new File(["video"], "damaged-swing.mp4", { type: "video/mp4" }));
    const video = screen.getByLabelText("Selected source video") as HTMLVideoElement;
    loadMetadata(video, 10);

    await user.click(screen.getByRole("button", { name: "Analyze selected 10.0s" }));
    expect(screen.getByRole("heading", { level: 1, name: "Reading your swing" })).toBeInTheDocument();

    setMediaError(video, 3);
    fireEvent.error(video);

    expect(props.cancelClipAnalysis).toHaveBeenCalledOnce();
    expect(revokeObjectUrl).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1, name: "Select 4–10 seconds" })).toBeInTheDocument();
    expect(screen.getByLabelText("Selected source video")).toBe(video);
    expect(screen.getByRole("button", { name: "Analyze selected 10.0s" })).toBeEnabled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This video appears damaged or uses a codec this browser cannot decode."
    );
  });

  it("ignores late results and progress after a cancelled run has been replaced", async () => {
    let finish!: (run: ClipAnalysisRunResult) => void;
    const analyze = vi.fn<AnalyzeClip>(() => new Promise<ClipAnalysisRunResult>(() => undefined))
      .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const { container } = render(<VideoClipWorkspace {...createProps(analyze)} />);
    chooseFile(container, new File(["clip"], "swings.mp4"));
    loadMetadata(screen.getByLabelText("Selected source video") as HTMLVideoElement);
    fireEvent.click(screen.getByRole("button", { name: "Analyze selected 10.0s" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel analysis" }));
    fireEvent.click(screen.getByRole("button", { name: "Analyze selected 10.0s" }));
    await act(async () => {
      analyze.mock.calls[0][0].onProgress({ stage: "checking", progress: 0.8, processedFrames: 12, expectedFrames: 15 });
      finish({ samples: [], processedFrames: 15, supportedFrames: 0, expectedFrames: 15 });
    });
    expect(screen.getByRole("progressbar")).toHaveValue(0);
    expect(screen.queryByRole("heading", { name: "Unable to assess reliably" })).not.toBeInTheDocument();
  });

  it("links a supported replay sample to the source video and clears it on edit", async () => {
    const user = userEvent.setup();
    const landmarks = Array.from({length: 33}, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
    const frame = new SwingAnalyzer().update(
      { timestamp: 100, landmarks, worldLandmarks: landmarks },
      { bellKg: 16, heightCm: 175, sideView: true, experience: "trained", goal: "technique" }
    );
    const samples = [0, 1, 2].flatMap(repCount => {
      const attemptStart = (repCount + 1) * 1000;
      return (["backswing", "drive", "lockout", "float"] as const).map((phase, index) => ({
        sourceTimestamp: attemptStart + index * 100,
        analysis: { ...frame, attemptStart, phase, assessmentStatus: "assessed" as const,
          confidence: 0.9, repCount: index < 2 ? repCount : repCount + 1 }
      }));
    });
    const { container } = render(<VideoClipWorkspace {...createProps(async () => ({
      samples, processedFrames: 15, supportedFrames: 12, expectedFrames: 15
    }))} />);
    const scroll = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    chooseFile(container, new File(["video"], "three-swings.mp4", { type: "video/mp4" }));
    const video = screen.getByLabelText("Selected source video") as HTMLVideoElement;
    video.parentElement!.scrollIntoView = scroll;
    loadMetadata(video, 10);
    await user.click(screen.getByRole("button", { name: "Analyze selected 10.0s" }));
    await user.click(await screen.findByRole("button", { name: "Rep 2" }, { timeout: 5000 }));
    await user.click(screen.getByRole("button", { name: "Drive" }));
    await user.click(screen.getByRole("button", { name: /Show in video/ }));
    expect(video.currentTime).toBeCloseTo(2.1);
    expect(scroll).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("button", { name: "Adjust selection" }));
    expect(screen.queryByRole("slider", { name: "Scrub swing" })).not.toBeInTheDocument();
  });

  it("opens exact source evidence, steps through the recording and draws only after seeking", async () => {
    const draw = vi.spyOn(drawing, "drawPoseOverlay").mockImplementation(() => undefined);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const landmarks = Array.from({ length: 33 }, () => ({ x: 0.25, y: 0.75, z: 0, visibility: 1 }));
    const initial = new SwingAnalyzer().update(
      { timestamp: 100, landmarks, worldLandmarks: landmarks },
      { bellKg: 16, heightCm: 175, sideView: true, experience: "trained", goal: "technique" }
    );
    const cue = { id: "hinge", label: "Hinge", detail: "Push hips back", severity: "watch" as const, score: 0.6 };
    const samples = [0, 1, 2].flatMap((repCount) => {
      const attemptStart = 22_000 + repCount * 1_000;
      return (["backswing", "drive", "lockout", "float"] as const).map((phase, index) => ({
        sourceTimestamp: attemptStart + index * 85,
        analysis: { ...initial, attemptStart, phase, assessmentStatus: "assessed" as const,
          feedback: index === 1 && repCount !== 1 ? [cue] : [],
          confidence: 0.9, repCount: index < 2 ? repCount : repCount + 1 }
      }));
    });
    const { container } = render(<VideoClipWorkspace {...createProps(async () => ({
      samples, processedFrames: 12, supportedFrames: 12, expectedFrames: 12
    }))} />);
    chooseFile(container, new File(["video"], "swings.mp4"));
    const video = screen.getByLabelText("Selected source video") as HTMLVideoElement;
    loadMetadata(video, 30, 1000, 500);
    fireEvent.change(screen.getByRole("slider", { name: /^End/ }), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Analyze selected 10.0s" }));
    const cueLink = await screen.findByRole("button", { name: /Inspect rep 3 .* for Hinge/ });
    expect(video.currentTime).toBeCloseTo(22.085, 4);
    expect(screen.queryByRole("button", { name: /Inspect rep 2/ })).not.toBeInTheDocument();
    fireEvent.click(cueLink);
    expect(video.currentTime).toBeCloseTo(24.085, 4);
    expect(cueLink).toHaveAttribute("aria-pressed", "true");
    expect(draw).not.toHaveBeenCalled();
    fireEvent.seeked(video);
    expect(draw).toHaveBeenCalledOnce();
    const path = draw.mock.calls[0][5]!;
    expect(path).toHaveLength(2);
    expect(path[0].x).toBeCloseTo(0.32);
    expect(path[0].y).toBeCloseTo(0.73);
    fireEvent.click(screen.getByRole("button", { name: "Previous analyzed frame" }));
    expect(video.currentTime).toBe(24);
    fireEvent.click(screen.getByRole("button", { name: "Next analyzed frame" }));
    expect(video.currentTime).toBeCloseTo(24.085, 4);
    fireEvent.click(screen.getByRole("button", { name: "Pose overlay" }));
    expect(screen.queryByLabelText("Pose evidence overlay")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Adjust selection" }));
    expect(video.currentTime).toBe(20);
    expect(screen.queryByRole("button", { name: /Inspect rep/ })).not.toBeInTheDocument();
  });

  it("moves focus to the result cue when analysis completes", async () => {
    const user = userEvent.setup();
    const analyzeClip = vi.fn<AnalyzeClip>(async () => ({
      samples: [],
      processedFrames: 60,
      supportedFrames: 0,
      expectedFrames: 60
    }));
    const { container } = render(<VideoClipWorkspace {...createProps(analyzeClip)} />);
    chooseFile(container, new File(["video"], "three-swings.mp4", { type: "video/mp4" }));
    loadMetadata(screen.getByLabelText("Selected source video") as HTMLVideoElement, 10);

    await user.click(screen.getByRole("button", { name: "Analyze selected 10.0s" }));

    const resultHeading = await screen.findByRole("heading", { name: "Unable to assess reliably" });
    expect(resultHeading).toHaveFocus();
  });

  it("revokes each object URL when choosing another clip and on unmount", async () => {
    const user = userEvent.setup();
    const props = createProps();
    const { container, unmount } = render(<VideoClipWorkspace {...props} />);

    chooseFile(container, new File(["one"], "first.mp4", { type: "video/mp4" }));
    expect(createObjectUrl).toHaveReturnedWith("blob:kb-form-1");
    await user.click(screen.getByRole("button", { name: "Choose another video" }));
    expect(props.cancelClipAnalysis).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:kb-form-1");

    chooseFile(container, new File(["two"], "second.webm", { type: "video/webm" }));
    expect(createObjectUrl).toHaveReturnedWith("blob:kb-form-2");
    unmount();

    expect(props.cancelClipAnalysis).toHaveBeenCalledTimes(2);
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:kb-form-2");
    expect(revokeObjectUrl).toHaveBeenCalledTimes(2);
  });
});
