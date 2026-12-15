import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { Landmark, NormalizedLandmark } from "@mediapipe/tasks-vision";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnatomyLayerState, CoachSettings } from "../../types";
import type { PoseWorkerFrameRequest, PoseWorkerResponse } from "../../workers/poseProtocol";
import { usePoseCoach, type ClipAnalysisOptions } from "../usePoseCoach";

const settings: CoachSettings = {
  heightCm: 178,
  bellKg: 16,
  experience: "trained",
  goal: "technique",
  sideView: true
};

const layers: AnatomyLayerState = {
  body: true,
  muscles: false,
  skeleton: true,
  trail: false
};

type SentMessage = {
  message: { type: string } | PoseWorkerFrameRequest;
  transfer?: Transferable[];
};

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

class WorkerStub {
  static instances: WorkerStub[] = [];

  onmessage: ((event: MessageEvent<PoseWorkerResponse>) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: SentMessage[] = [];
  terminate = vi.fn();
  throwOnNextFrame: Error | null = null;

  constructor() {
    WorkerStub.instances.push(this);
  }

  postMessage(message: { type: string } | PoseWorkerFrameRequest, transfer?: Transferable[]) {
    if (message.type === "frame" && this.throwOnNextFrame) {
      const error = this.throwOnNextFrame;
      this.throwOnNextFrame = null;
      throw error;
    }
    this.sent.push({ message, transfer });
  }

  emitReady(delegate: "GPU" | "CPU" = "GPU") {
    this.onmessage?.(
      new MessageEvent("message", {
        data: { type: "ready", delegate, version: "test" } satisfies PoseWorkerResponse
      })
    );
  }

  emitResult(
    request: PoseWorkerFrameRequest,
    result: {
      poseCount?: number;
      landmarks?: NormalizedLandmark[] | null;
      worldLandmarks?: Landmark[] | null;
    } = {}
  ) {
    this.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "result",
          channel: request.channel,
          jobId: request.jobId,
          frameId: request.frameId,
          engineTimestamp: request.engineTimestamp,
          sourceTimestamp: request.sourceTimestamp,
          inferenceMs: 4,
          poseCount: result.poseCount ?? 0,
          landmarks: result.landmarks ?? null,
          worldLandmarks: result.worldLandmarks ?? null
        } satisfies PoseWorkerResponse
      })
    );
  }

  get frameRequests(): PoseWorkerFrameRequest[] {
    return this.sent
      .map((entry) => entry.message)
      .filter((message): message is PoseWorkerFrameRequest => message.type === "frame");
  }
}

let nextVideoFrameHandle = 1;
let pendingVideoFrames = new Map<number, VideoFrameRequestCallback>();
let requestVideoFrameCallbackMock: ReturnType<typeof vi.fn>;
let cancelVideoFrameCallbackMock: ReturnType<typeof vi.fn>;
let createImageBitmapMock: ReturnType<typeof vi.fn>;
let createdBitmapCloseMocks: Array<ReturnType<typeof vi.fn>>;
let originalMediaDevices: PropertyDescriptor | undefined;

function makeVideo({ width = 1920, height = 1080, duration = 10, currentTime = 0 } = {}): HTMLVideoElement {
  const video = document.createElement("video");
  Object.defineProperties(video, {
    videoWidth: { configurable: true, value: width },
    videoHeight: { configurable: true, value: height },
    duration: { configurable: true, value: duration },
    ended: { configurable: true, value: false }
  });
  video.currentTime = currentTime;
  video.playbackRate = 1;
  return video;
}

function options(
  video: HTMLVideoElement,
  overrides: Partial<Omit<ClipAnalysisOptions, "video">> = {}
): ClipAnalysisOptions {
  return {
    video,
    startTime: 0,
    endTime: 4,
    crop: { x: 0.25, y: 0.1, width: 0.5, height: 0.8 },
    output: { width: 640, height: 576 },
    onProgress: vi.fn(),
    ...overrides
  };
}

function makeFinitePose(): {
  landmarks: NormalizedLandmark[];
  worldLandmarks: Landmark[];
} {
  const landmarks: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1
  }));
  const worldLandmarks: Landmark[] = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    visibility: 1
  }));

  // A deliberately wide shoulder-to-height ratio makes sideView observable:
  // sideView=true produces cameraQuality 0.28; false produces 1.
  landmarks[7] = { x: 0.49, y: 0.1, z: 0, visibility: 1 };
  landmarks[8] = { x: 0.51, y: 0.1, z: 0, visibility: 1 };
  landmarks[11] = { x: 0.25, y: 0.25, z: 0, visibility: 1 };
  landmarks[12] = { x: 0.75, y: 0.25, z: 0, visibility: 1 };
  landmarks[23] = { x: 0.49, y: 0.55, z: 0, visibility: 1 };
  landmarks[24] = { x: 0.51, y: 0.55, z: 0, visibility: 1 };
  landmarks[27] = { x: 0.49, y: 0.9, z: 0, visibility: 1 };
  landmarks[28] = { x: 0.51, y: 0.9, z: 0, visibility: 1 };

  // Non-collapsed legs and torso let these fixtures exercise the view gate.
  for (const [left, y] of [[7, -1.25], [11, -1], [23, 0], [25, 1], [27, 2]]) {
    worldLandmarks[left] = { x: -0.02, y, z: 0, visibility: 1 };
    worldLandmarks[left + 1] = { x: 0.02, y, z: 0, visibility: 1 };
  }

  return { landmarks, worldLandmarks };
}

function makeLivePose(centerX = 0.5): {
  landmarks: NormalizedLandmark[];
  worldLandmarks: Landmark[];
} {
  const pose = makeFinitePose();
  for (const landmark of pose.landmarks) {
    landmark.x = centerX;
  }
  pose.landmarks[7].x = centerX - 0.01;
  pose.landmarks[8].x = centerX + 0.01;
  pose.landmarks[11].x = centerX - 0.04;
  pose.landmarks[12].x = centerX + 0.04;
  pose.landmarks[23].x = centerX - 0.02;
  pose.landmarks[24].x = centerX + 0.02;
  pose.landmarks[27].x = centerX - 0.02;
  pose.landmarks[28].x = centerX + 0.02;
  return pose;
}

function makeCalibratableLivePose(centerX = 0.5, hipAngle = 168): {
  landmarks: NormalizedLandmark[];
  worldLandmarks: Landmark[];
} {
  const pose = makeLivePose(centerX);
  const hipRadians = (hipAngle * Math.PI) / 180;
  const kneeRadians = (174 * Math.PI) / 180;
  const shoulderOffsetX = Math.sin(hipRadians);
  const shoulderOffsetY = Math.cos(hipRadians);
  const ankleOffsetX = Math.sin(kneeRadians);
  const ankleOffsetY = -Math.cos(kneeRadians);
  const setWorld = (index: number, x: number, y: number) => {
    pose.worldLandmarks[index] = { x, y, z: 0, visibility: 1 };
  };

  setWorld(23, -0.02, 0);
  setWorld(24, 0.02, 0);
  setWorld(25, -0.02, 1);
  setWorld(26, 0.02, 1);
  setWorld(27, -0.02 + ankleOffsetX, 1 + ankleOffsetY);
  setWorld(28, 0.02 + ankleOffsetX, 1 + ankleOffsetY);
  setWorld(11, -0.02 + shoulderOffsetX, shoulderOffsetY);
  setWorld(12, 0.02 + shoulderOffsetX, shoulderOffsetY);
  return pose;
}

function latestWorker(): WorkerStub {
  const worker = WorkerStub.instances.at(-1);
  if (!worker) {
    throw new Error("Expected the pose hook to create a Worker.");
  }
  return worker;
}

type CoachHook = { result: { current: ReturnType<typeof usePoseCoach> } };

async function makeModelReady(
  result: CoachHook,
  delegate: "GPU" | "CPU" = "GPU"
) {
  await act(async () => latestWorker().emitReady(delegate));
  await waitFor(() => expect(result.result.current.modelStatus).toBe("ready"));
}

async function fireNextVideoFrame(mediaTimeSeconds: number) {
  const next = pendingVideoFrames.entries().next().value as
    | [number, VideoFrameRequestCallback]
    | undefined;
  if (!next) {
    throw new Error("Expected a pending video-frame callback.");
  }
  const [handle, callback] = next;
  pendingVideoFrames.delete(handle);
  await act(async () => {
    callback(500, { mediaTime: mediaTimeSeconds } as VideoFrameCallbackMetadata);
    await Promise.resolve();
  });
}

async function endVideo(video: HTMLVideoElement) {
  video.currentTime = video.duration;
  Object.defineProperty(video, "ended", { configurable: true, value: true });
  await act(async () => {
    video.dispatchEvent(new Event("ended"));
    await Promise.resolve();
  });
}

async function failVideoDecode(video: HTMLVideoElement) {
  Object.defineProperty(video, "error", {
    configurable: true,
    value: {
      code: 3,
      message: "The media resource could not be decoded."
    } satisfies Pick<MediaError, "code" | "message">
  });
  await act(async () => {
    video.dispatchEvent(new Event("error"));
    await Promise.resolve();
  });
}

async function emitResult(
  worker: WorkerStub,
  request: PoseWorkerFrameRequest,
  result: Parameters<WorkerStub["emitResult"]>[1] = {}
) {
  await act(async () => {
    worker.emitResult(request, result);
    await Promise.resolve();
  });
}

async function flushMicrotasks(iterations = 8) {
  await act(async () => {
    for (let index = 0; index < iterations; index += 1) {
      await Promise.resolve();
    }
  });
}

async function startLiveSession(hook: CoachHook) {
  const liveVideo = makeVideo();
  Object.defineProperty(liveVideo, "readyState", {
    configurable: true,
    value: HTMLMediaElement.HAVE_CURRENT_DATA
  });
  const track = {
    onended: null,
    stop: vi.fn(),
    getSettings: vi.fn(() => ({ facingMode: "environment" }))
  } as unknown as MediaStreamTrack;
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track]
  } as unknown as MediaStream;
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => stream) }
  });

  act(() => hook.result.current.attachVideo(liveVideo));
  await act(async () => hook.result.current.startCamera());
  expect(hook.result.current.mode).toBe("live");
  if ("requestVideoFrameCallback" in liveVideo) expect(pendingVideoFrames).toHaveLength(1);
  return { liveVideo, track };
}

async function emitNextLiveResult(
  worker: WorkerStub,
  mediaTimeSeconds: number,
  result: Parameters<WorkerStub["emitResult"]>[1]
) {
  const requestIndex = worker.frameRequests.length;
  await fireNextVideoFrame(mediaTimeSeconds);
  await waitFor(() => expect(worker.frameRequests).toHaveLength(requestIndex + 1));
  await emitResult(worker, worker.frameRequests[requestIndex], result);
  await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
}

async function acquireLiveSubject(
  hook: CoachHook,
  worker: WorkerStub,
  centerX = 0.5,
  firstTimestamp = 0.1
) {
  await emitNextLiveResult(worker, firstTimestamp, { poseCount: 1, ...makeLivePose(centerX) });
  await emitNextLiveResult(worker, firstTimestamp + 0.1, {
    poseCount: 1,
    ...makeLivePose(centerX + 0.003)
  });
  await emitNextLiveResult(worker, firstTimestamp + 0.2, {
    poseCount: 1,
    ...makeLivePose(centerX + 0.006)
  });
  await waitFor(() => expect(hook.result.current.livePoseState).toBe("tracked"));
}

async function saveLiveCalibration(
  hook: CoachHook,
  worker: WorkerStub,
  centerX = 0.5,
  firstTimestamp = 0.35
) {
  act(() => hook.result.current.startCalibration());
  for (let index = 0; index < 48; index += 1) {
    await emitNextLiveResult(worker, firstTimestamp + index * 0.05, {
      poseCount: 1,
      ...makeCalibratableLivePose(centerX)
    });
  }
  await waitFor(() => expect(hook.result.current.calibration).not.toBeNull());
}

describe("usePoseCoach clip analysis protocol", () => {
  beforeEach(() => {
    originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
    WorkerStub.instances = [];
    pendingVideoFrames = new Map();
    nextVideoFrameHandle = 1;
    createdBitmapCloseMocks = [];

    requestVideoFrameCallbackMock = vi.fn((callback: VideoFrameRequestCallback) => {
      const handle = nextVideoFrameHandle;
      nextVideoFrameHandle += 1;
      pendingVideoFrames.set(handle, callback);
      return handle;
    });
    cancelVideoFrameCallbackMock = vi.fn((handle: number) => {
      pendingVideoFrames.delete(handle);
    });
    Object.defineProperties(HTMLVideoElement.prototype, {
      requestVideoFrameCallback: {
        configurable: true,
        value: requestVideoFrameCallbackMock
      },
      cancelVideoFrameCallback: {
        configurable: true,
        value: cancelVideoFrameCallbackMock
      }
    });

    createImageBitmapMock = vi.fn(async () => {
      const close = vi.fn();
      createdBitmapCloseMocks.push(close);
      return { close } as unknown as ImageBitmap;
    });
    vi.stubGlobal("Worker", WorkerStub);
    vi.stubGlobal("createImageBitmap", createImageBitmapMock);
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    vi.spyOn(performance, "now").mockReturnValue(100);
  });

  afterEach(() => {
    cleanup();
    if (originalMediaDevices) {
      Object.defineProperty(navigator, "mediaDevices", originalMediaDevices);
    } else {
      Reflect.deleteProperty(navigator, "mediaDevices");
    }
    delete (HTMLVideoElement.prototype as Partial<HTMLVideoElement>).requestVideoFrameCallback;
    delete (HTMLVideoElement.prototype as Partial<HTMLVideoElement>).cancelVideoFrameCallback;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps examples available if browser policy prevents local analysis", () => {
    vi.stubGlobal("Worker", class {
      constructor() {
        throw new DOMException("Blocked by policy", "SecurityError");
      }
    });
    const hook = renderHook(() => usePoseCoach(settings, layers));
    expect(hook.result.current.modelStatus).toBe("error");
    expect(hook.result.current.modelError).toContain("on-device analysis");
    act(() => hook.result.current.startDemo());
    expect(hook.result.current.mode).toBe("demo");
  });

  it("defers the model in example mode and starts one worker on demand", async () => {
    const hook = renderHook(
      (prepareModel) => usePoseCoach(settings, layers, { target: 0, onComplete: vi.fn(), prepareModel }),
      { initialProps: false }
    );
    act(() => hook.result.current.startDemo());
    expect(WorkerStub.instances).toHaveLength(0);
    await expect(hook.result.current.analyzeClip(options(makeVideo()))).rejects.toThrow(/not ready/);
    act(() => hook.result.current.endSession());
    hook.rerender(true);
    await makeModelReady(hook);
    hook.rerender(true);
    expect(WorkerStub.instances).toHaveLength(1);
    expect(latestWorker().sent.filter(({ message }) => message.type === "initialize")).toHaveLength(1);
    hook.unmount();
    expect(latestWorker().terminate).toHaveBeenCalledOnce();
  });

  it("rejects clip analysis while the model is not ready", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));

    await expect(hook.result.current.analyzeClip(options(makeVideo()))).rejects.toThrow(
      "The on-device pose model is not ready yet."
    );
    expect(createImageBitmapMock).not.toHaveBeenCalled();
    expect(latestWorker().frameRequests).toHaveLength(0);
  });

  it("rejects undersized windows and caller-supplied oversized inference dimensions", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const video = makeVideo();

    await expect(
      hook.result.current.analyzeClip(options(video, { endTime: 1 }))
    ).rejects.toThrow(/4 to 10 seconds/i);
    await expect(
      hook.result.current.analyzeClip(options(video, { output: { width: 6_400, height: 5_760 } }))
    ).rejects.toThrow(/unsafe output dimensions/i);
    expect(createImageBitmapMock).not.toHaveBeenCalled();
  });

  it("emits cropped, downscaled clip envelopes with monotonic engine and media timestamps", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo();
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(video));
    });
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(1));

    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));
    const first = worker.frameRequests[0];

    expect(createImageBitmapMock).toHaveBeenNthCalledWith(
      1,
      video,
      480,
      108,
      960,
      864,
      { resizeWidth: 640, resizeHeight: 576, resizeQuality: "medium" }
    );
    expect(first).toMatchObject({
      type: "frame",
      channel: "clip",
      jobId: 1,
      frameId: 0,
      sourceTimestamp: 100
    });
    expect(Number.isFinite(first.engineTimestamp)).toBe(true);
    expect(worker.sent.find((entry) => entry.message === first)?.transfer).toEqual([first.frame]);

    await emitResult(worker, first);
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(2));
    await fireNextVideoFrame(0.2);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(2));
    const second = worker.frameRequests[1];

    expect(second).toMatchObject({
      type: "frame",
      channel: "clip",
      jobId: 1,
      frameId: 1,
      sourceTimestamp: 200
    });
    expect(second.engineTimestamp).toBeGreaterThan(first.engineTimestamp);
    expect(second.sourceTimestamp).toBeGreaterThan(first.sourceTimestamp);

    await emitResult(worker, second);
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(3));
    await fireNextVideoFrame(4);
    await expect(analysisPromise).resolves.toMatchObject({ processedFrames: 2, expectedFrames: 60 });
  });

  it("keeps one frame in flight and schedules no pending queue", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(makeVideo()));
    });
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(1));
    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));

    await Promise.resolve();
    expect(worker.frameRequests).toHaveLength(1);
    expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(1);
    expect(pendingVideoFrames).toHaveLength(0);

    await emitResult(worker, worker.frameRequests[0]);
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(2));
    expect(pendingVideoFrames).toHaveLength(1);

    await fireNextVideoFrame(4);
    await expect(analysisPromise).resolves.toMatchObject({ processedFrames: 1 });
  });

  it("pauses source time while Worker backpressure keeps only one frame in flight", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo();
    const play = vi.mocked(HTMLMediaElement.prototype.play);
    const pause = vi.mocked(HTMLMediaElement.prototype.pause);
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(video));
    });
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(1));
    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).toHaveBeenCalledTimes(1);

    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));
    expect(pause).toHaveBeenCalledTimes(2);
    expect(play).toHaveBeenCalledTimes(1);
    expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(1);

    await emitResult(worker, worker.frameRequests[0]);
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(2));
    expect(play).toHaveBeenCalledTimes(2);
    expect(pause).toHaveBeenCalledTimes(2);

    await fireNextVideoFrame(4);
    await expect(analysisPromise).resolves.toMatchObject({ processedFrames: 1 });
    expect(play).toHaveBeenCalledTimes(2);
    expect(pause).toHaveBeenCalledTimes(3);
  });

  it("does not accept a currentTime jump as proof that the selected endpoint decoded", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo({ duration: 4 });
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;
    let outcome: "pending" | "resolved" | "rejected" = "pending";

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(video));
      void analysisPromise.then(
        () => {
          outcome = "resolved";
        },
        () => {
          outcome = "rejected";
        }
      );
    });
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));

    await fireNextVideoFrame(1.8);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));
    video.currentTime = video.duration;
    await emitResult(worker, worker.frameRequests[0]);
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));

    expect(outcome).toBe("pending");

    await endVideo(video);

    await expect(analysisPromise).rejects.toThrow(/ended before.*window|damaged|incomplete/i);
    expect(outcome).toBe("rejected");
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it("rejects a currentTime endpoint jump in the animation-frame fallback", async () => {
    delete (HTMLVideoElement.prototype as Partial<HTMLVideoElement>).requestVideoFrameCallback;
    let pendingAnimationFrame: FrameRequestCallback | null = null;
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        pendingAnimationFrame = callback;
        return 1;
      })
    );
    const fireAnimationFrame = async () => {
      const callback = pendingAnimationFrame;
      if (!callback) {
        throw new Error("Expected a pending animation-frame callback.");
      }
      pendingAnimationFrame = null;
      await act(async () => {
        callback(500);
        await Promise.resolve();
      });
    };

    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo({ duration: 4 });
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(video));
    });
    const rejection = expect(analysisPromise).rejects.toThrow(/skipped too far|damaged|interrupted/i);
    await waitFor(() => expect(pendingAnimationFrame).not.toBeNull());

    video.currentTime = 0.1;
    await fireAnimationFrame();
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));
    await emitResult(worker, worker.frameRequests[0]);
    await waitFor(() => expect(pendingAnimationFrame).not.toBeNull());

    video.currentTime = video.duration;
    await fireAnimationFrame();

    await rejection;
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it("finishes the animation-frame fallback from a recent processed frame", async () => {
    delete (HTMLVideoElement.prototype as Partial<HTMLVideoElement>).requestVideoFrameCallback;
    let pendingAnimationFrame: FrameRequestCallback | null = null;
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        pendingAnimationFrame = callback;
        return 1;
      })
    );
    const fireAnimationFrame = async () => {
      const callback = pendingAnimationFrame;
      if (!callback) {
        throw new Error("Expected a pending animation-frame callback.");
      }
      pendingAnimationFrame = null;
      await act(async () => {
        callback(500);
        await Promise.resolve();
      });
    };

    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo({ duration: 4 });
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(video));
    });
    await waitFor(() => expect(pendingAnimationFrame).not.toBeNull());

    video.currentTime = 3.8;
    await fireAnimationFrame();
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));
    await emitResult(worker, worker.frameRequests[0]);
    await waitFor(() => expect(pendingAnimationFrame).not.toBeNull());

    video.currentTime = video.duration;
    await fireAnimationFrame();

    await expect(analysisPromise).resolves.toMatchObject({ processedFrames: 1 });
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it("rejects an endpoint callback when no frame was processed", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(makeVideo({ duration: 4 })));
    });
    const rejection = expect(analysisPromise).rejects.toThrow(/no decodable video frames/i);
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await fireNextVideoFrame(4);

    await rejection;
    expect(hook.result.current.clipBusy).toBe(false);
  });

  it("finishes when media ends after its final decoded frame falls just before endTime", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo({ duration: 4 });
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(video));
    });
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));

    // Real containers can report a duration a few milliseconds beyond the last
    // decoded frame. The Wikimedia VP8 fixture has this exact shape.
    await fireNextVideoFrame(3.916);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));
    await emitResult(worker, worker.frameRequests[0]);
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));

    await endVideo(video);

    await expect(analysisPromise).resolves.toMatchObject({
      processedFrames: 1,
      expectedFrames: 60
    });
    expect(pendingVideoFrames).toHaveLength(0);
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it("drains the final transferred frame before settling an ended event", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo({ duration: 4 });
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;
    let outcome: "pending" | "resolved" | "rejected" = "pending";

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(video));
      void analysisPromise.then(
        () => {
          outcome = "resolved";
        },
        () => {
          outcome = "rejected";
        }
      );
    });
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await fireNextVideoFrame(3.916);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));

    await endVideo(video);
    await flushMicrotasks();

    expect(outcome).toBe("pending");
    expect(hook.result.current.clipBusy).toBe(true);
    expect(worker.terminate).not.toHaveBeenCalled();

    await emitResult(worker, worker.frameRequests[0]);

    await expect(analysisPromise).resolves.toMatchObject({ processedFrames: 1 });
    expect(outcome).toBe("resolved");
    expect(hook.result.current.clipBusy).toBe(false);
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it("rejects a truncated source using the last presented frame even when Chrome reports duration at ended", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo({ duration: 4 });
    let truncatedRun!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      truncatedRun = hook.result.current.analyzeClip(options(video));
    });
    const truncatedOutcome = truncatedRun.then(
      () => null,
      (error: unknown) => error
    );
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));

    await fireNextVideoFrame(1.8);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));
    await emitResult(worker, worker.frameRequests[0]);
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));

    // Chrome can snap currentTime to the declared duration for a truncated
    // fast-start MP4. The last presented frame remains the reliable endpoint.
    await endVideo(video);

    await expect(truncatedOutcome).resolves.toMatchObject({
      message: expect.stringMatching(/ended before.*window|damaged|incomplete/i)
    });
    expect(hook.result.current.clipBusy).toBe(false);
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(WorkerStub.instances).toHaveLength(1);
    expect(pendingVideoFrames).toHaveLength(0);

    video.currentTime = 0;
    Object.defineProperty(video, "ended", { configurable: true, value: false });
    let recoveredRun!: ReturnType<typeof hook.result.current.analyzeClip>;
    act(() => {
      recoveredRun = hook.result.current.analyzeClip(options(video));
    });
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await fireNextVideoFrame(3.916);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(2));
    await emitResult(worker, worker.frameRequests[1]);
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await endVideo(video);

    await expect(recoveredRun).resolves.toMatchObject({ processedFrames: 1 });
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(WorkerStub.instances).toHaveLength(1);
  });

  it("does not mistake slow Worker inference for a decoder stall", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo({ duration: 4 });
    vi.useFakeTimers();
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;
    let outcome: "pending" | "resolved" | "rejected" = "pending";

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(video));
      void analysisPromise.then(
        () => {
          outcome = "resolved";
        },
        () => {
          outcome = "rejected";
        }
      );
    });
    await flushMicrotasks();
    await fireNextVideoFrame(0.1);
    await flushMicrotasks();
    expect(worker.frameRequests).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_100);
    });

    expect(outcome).toBe("pending");
    expect(hook.result.current.clipBusy).toBe(true);
    expect(worker.terminate).not.toHaveBeenCalled();

    await emitResult(worker, worker.frameRequests[0]);
    await flushMicrotasks();
    await fireNextVideoFrame(4);

    await expect(analysisPromise).resolves.toMatchObject({ processedFrames: 1 });
    expect(outcome).toBe("resolved");
  });

  it("times out only while awaiting a decoded frame and lets a retry succeed", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo({ duration: 4 });
    vi.useFakeTimers();
    let firstRun!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      firstRun = hook.result.current.analyzeClip(options(video));
    });
    const firstOutcome = firstRun.then(
      () => null,
      (error: unknown) => error
    );
    await flushMicrotasks();
    expect(pendingVideoFrames).toHaveLength(1);
    await fireNextVideoFrame(0.1);
    await flushMicrotasks();
    expect(worker.frameRequests).toHaveLength(1);
    await emitResult(worker, worker.frameRequests[0]);
    await flushMicrotasks();
    expect(pendingVideoFrames).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_100);
    });

    await expect(firstOutcome).resolves.toMatchObject({
      message: expect.stringMatching(/decod|producing frames|stalled/i)
    });
    expect(hook.result.current.clipBusy).toBe(false);
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(WorkerStub.instances).toHaveLength(1);
    expect(pendingVideoFrames).toHaveLength(0);

    let recoveredRun!: ReturnType<typeof hook.result.current.analyzeClip>;
    act(() => {
      recoveredRun = hook.result.current.analyzeClip(options(video));
    });
    await flushMicrotasks();
    await fireNextVideoFrame(0.1);
    await flushMicrotasks();
    expect(worker.frameRequests).toHaveLength(2);

    await emitResult(worker, worker.frameRequests[1]);
    await flushMicrotasks();
    await fireNextVideoFrame(4);

    await expect(recoveredRun).resolves.toMatchObject({ processedFrames: 1 });
    expect(hook.result.current.clipBusy).toBe(false);
  });

  it("reports an in-play media decode failure as a codec-specific video error", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo({ duration: 4 });
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(video));
    });
    const outcome = analysisPromise.then(
      () => null,
      (error: unknown) => error
    );
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));

    await failVideoDecode(video);

    await expect(outcome).resolves.toMatchObject({
      message: expect.stringMatching(/codec|corrupt|decod|unsupported/i)
    });
    expect(hook.result.current.clipBusy).toBe(false);
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(pendingVideoFrames).toHaveLength(0);
  });

  it("closes an untransferred bitmap after postMessage throws and cleanly runs another job", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo();
    worker.throwOnNextFrame = new Error("Frame transfer failed.");
    let failedRun!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      failedRun = hook.result.current.analyzeClip(options(video));
    });
    const failedExpectation = expect(failedRun).rejects.toThrow("Frame transfer failed.");
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(1));
    await fireNextVideoFrame(0.1);
    await failedExpectation;

    expect(createdBitmapCloseMocks[0]).toHaveBeenCalledOnce();
    expect(worker.frameRequests).toHaveLength(0);
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(video.playbackRate).toBe(1);
    await waitFor(() => expect(hook.result.current.clipBusy).toBe(false));
    expect(pendingVideoFrames).toHaveLength(0);

    let recoveredRun!: ReturnType<typeof hook.result.current.analyzeClip>;
    act(() => {
      recoveredRun = hook.result.current.analyzeClip(options(video));
    });
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(2));
    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));
    expect(worker.frameRequests[0].jobId).toBe(2);
    await emitResult(worker, worker.frameRequests[0]);
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(3));
    await fireNextVideoFrame(4);
    await expect(recoveredRun).resolves.toMatchObject({ processedFrames: 1 });
    expect(WorkerStub.instances).toHaveLength(1);
  });

  it("retains a timed-out extraction lease until settlement, then accepts a clean retry", async () => {
    const firstBitmap = deferred<ImageBitmap>();
    const firstClose = vi.fn();
    const laterClose = vi.fn();
    createImageBitmapMock
      .mockReset()
      .mockImplementationOnce(() => firstBitmap.promise)
      .mockResolvedValue({ close: laterClose } as unknown as ImageBitmap);

    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo();
    vi.useFakeTimers();

    let firstRun!: ReturnType<typeof hook.result.current.analyzeClip>;
    act(() => {
      firstRun = hook.result.current.analyzeClip(options(video));
    });
    const firstOutcome = firstRun.then(
      () => null,
      (error: unknown) => error
    );
    await flushMicrotasks();
    await fireNextVideoFrame(0.1);
    expect(createImageBitmapMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_100);
    });
    expect(hook.result.current.clipBusy).toBe(true);
    expect(worker.terminate).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    await expect(firstOutcome).resolves.toMatchObject({
      message: expect.stringMatching(/extracting.*frame.*too long/i)
    });
    expect(worker.terminate).not.toHaveBeenCalled();

    await expect(hook.result.current.analyzeClip(options(video))).rejects.toThrow(
      /previous.*frame extraction.*still/i
    );
    expect(createImageBitmapMock).toHaveBeenCalledTimes(1);
    expect(worker.frameRequests).toHaveLength(0);

    firstBitmap.resolve({ close: firstClose } as unknown as ImageBitmap);
    await flushMicrotasks();
    expect(firstClose).toHaveBeenCalledOnce();
    expect(worker.frameRequests).toHaveLength(0);

    let secondRun!: ReturnType<typeof hook.result.current.analyzeClip>;
    act(() => {
      secondRun = hook.result.current.analyzeClip(options(video));
    });
    await flushMicrotasks();
    expect(pendingVideoFrames).toHaveLength(1);
    await fireNextVideoFrame(0.1);
    await flushMicrotasks();
    expect(createImageBitmapMock).toHaveBeenCalledTimes(2);
    expect(worker.frameRequests).toHaveLength(1);
    await emitResult(worker, worker.frameRequests[0]);
    await flushMicrotasks();
    expect(pendingVideoFrames).toHaveLength(1);
    await fireNextVideoFrame(4);
    await expect(secondRun).resolves.toMatchObject({ processedFrames: 1 });
  });

  it("retains a cancelled extraction lease and closes its stale bitmap before recovery", async () => {
    const firstBitmap = deferred<ImageBitmap>();
    const firstClose = vi.fn();
    createImageBitmapMock
      .mockReset()
      .mockImplementationOnce(() => firstBitmap.promise)
      .mockResolvedValue({ close: vi.fn() } as unknown as ImageBitmap);

    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const video = makeVideo();
    let cancelledRun!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      cancelledRun = hook.result.current.analyzeClip(options(video));
    });
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await fireNextVideoFrame(0.1);
    expect(createImageBitmapMock).toHaveBeenCalledOnce();

    act(() => hook.result.current.cancelClipAnalysis());
    await expect(cancelledRun).rejects.toMatchObject({ name: "AbortError" });
    await expect(hook.result.current.analyzeClip(options(video))).rejects.toThrow(
      /previous.*frame extraction.*still/i
    );
    expect(createImageBitmapMock).toHaveBeenCalledOnce();

    firstBitmap.resolve({ close: firstClose } as unknown as ImageBitmap);
    await flushMicrotasks();
    expect(firstClose).toHaveBeenCalledOnce();
    expect(worker.frameRequests).toHaveLength(0);

    let recoveredRun!: ReturnType<typeof hook.result.current.analyzeClip>;
    act(() => {
      recoveredRun = hook.result.current.analyzeClip(options(video));
    });
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));
    await emitResult(worker, worker.frameRequests[0]);
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await fireNextVideoFrame(4);
    await expect(recoveredRun).resolves.toMatchObject({ processedFrames: 1 });
  });

  it("replaces a silent Worker after the processing timeout and accepts a new job", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const firstWorker = latestWorker();
    const video = makeVideo();
    vi.useFakeTimers();

    let firstRun!: ReturnType<typeof hook.result.current.analyzeClip>;
    act(() => {
      firstRun = hook.result.current.analyzeClip(options(video));
    });
    const firstOutcome = firstRun.then(
      () => null,
      (error: unknown) => error
    );
    await flushMicrotasks();
    await fireNextVideoFrame(0.1);
    expect(firstWorker.frameRequests).toHaveLength(1);
    const staleRequest = firstWorker.frameRequests[0];
    const staleHandler = firstWorker.onmessage;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_100);
    });
    expect(hook.result.current.clipBusy).toBe(true);
    expect(firstWorker.terminate).not.toHaveBeenCalled();
    expect(WorkerStub.instances).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    expect(hook.result.current.clipBusy).toBe(true);
    expect(firstWorker.terminate).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await expect(firstOutcome).resolves.toMatchObject({
      message: expect.stringMatching(/pose engine.*stopped responding/i)
    });
    expect(firstWorker.terminate).toHaveBeenCalledOnce();
    expect(WorkerStub.instances).toHaveLength(2);
    expect(hook.result.current.modelStatus).toBe("loading");
    await expect(hook.result.current.analyzeClip(options(video))).rejects.toThrow(
      "The on-device pose model is not ready yet."
    );

    const replacementWorker = latestWorker();
    expect(replacementWorker.sent[0].message).toEqual({ type: "initialize", preferCpu: true });
    await act(async () => replacementWorker.emitReady("CPU"));
    expect(hook.result.current.modelStatus).toBe("ready");

    let secondRun!: ReturnType<typeof hook.result.current.analyzeClip>;
    act(() => {
      secondRun = hook.result.current.analyzeClip(options(video));
    });
    await flushMicrotasks();
    await fireNextVideoFrame(0.1);
    await flushMicrotasks();
    expect(replacementWorker.frameRequests).toHaveLength(1);

    await act(async () => {
      staleHandler?.(
        new MessageEvent("message", {
          data: {
            type: "result",
            channel: staleRequest.channel,
            jobId: staleRequest.jobId,
            frameId: staleRequest.frameId,
            engineTimestamp: staleRequest.engineTimestamp,
            sourceTimestamp: staleRequest.sourceTimestamp,
            inferenceMs: 4,
            poseCount: 0,
            landmarks: null,
            worldLandmarks: null
          } satisfies PoseWorkerResponse
        })
      );
      await Promise.resolve();
    });
    expect(replacementWorker.frameRequests).toHaveLength(1);
    expect(pendingVideoFrames).toHaveLength(0);

    await emitResult(replacementWorker, replacementWorker.frameRequests[0]);
    await flushMicrotasks();
    await fireNextVideoFrame(4);
    await expect(secondRun).resolves.toMatchObject({ processedFrames: 1 });
  });

  it("terminates a failed current Worker once and leaves the model fail-closed", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const workerErrorHandler = worker.onerror;
    const video = makeVideo();
    let run!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      run = hook.result.current.analyzeClip(options(video));
    });
    const outcome = run.then(
      () => null,
      (error: unknown) => error
    );
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(1));
    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));

    await act(async () => {
      workerErrorHandler?.();
      await Promise.resolve();
    });

    await expect(outcome).resolves.toMatchObject({ name: "AbortError" });
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(WorkerStub.instances).toHaveLength(1);
    expect(hook.result.current.modelStatus).toBe("error");
    expect(hook.result.current.modelDelegate).toBeNull();
    expect(hook.result.current.clipBusy).toBe(false);
    expect(hook.result.current.modelError).toMatch(/background pose engine stopped/i);
    await expect(hook.result.current.analyzeClip(options(video))).rejects.toThrow(
      "The on-device pose model is not ready yet."
    );

    await act(async () => {
      workerErrorHandler?.();
      await Promise.resolve();
    });
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(WorkerStub.instances).toHaveLength(1);
    expect(hook.result.current.modelStatus).toBe("error");
  });

  it("uses the captured settings and the cropped bitmap aspect for clip measurements", async () => {
    const hook = renderHook(
      ({ coachSettings }: { coachSettings: CoachSettings }) => usePoseCoach(coachSettings, layers),
      { initialProps: { coachSettings: { ...settings, sideView: true } } }
    );
    await makeModelReady(hook);
    const worker = latestWorker();
    const pose = makeFinitePose();
    pose.landmarks[11].x = 0.30;
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(makeVideo()));
    });
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(1));
    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));

    act(() => hook.rerender({ coachSettings: { ...settings, sideView: false } }));
    await emitResult(worker, worker.frameRequests[0], { poseCount: 1, ...pose });
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(2));
    await fireNextVideoFrame(4);
    const run = await analysisPromise;

    expect(run.supportedFrames).toBe(1);
    expect(run.samples).toHaveLength(1);
    expect(run.samples[0].analysis.metrics.cameraQuality).toBeCloseTo(0.28);
    expect(run.samples[0].analysis.metrics.torsoLean).toBeCloseTo(
      Math.atan2(0.025 * 640 / 576, 0.30) * 180 / Math.PI, 6
    );
  });

  it("counts a frame as supported only when exactly one person is detected", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const pose = makeFinitePose();
    let analysisPromise!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      analysisPromise = hook.result.current.analyzeClip(options(makeVideo()));
    });
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(1));
    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));
    await emitResult(worker, worker.frameRequests[0], { poseCount: 2, ...pose });

    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(2));
    await fireNextVideoFrame(0.2);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(2));
    await emitResult(worker, worker.frameRequests[1], { poseCount: 1, ...pose });

    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(3));
    await fireNextVideoFrame(4);
    await expect(analysisPromise).resolves.toMatchObject({
      processedFrames: 2,
      supportedFrames: 1,
      samples: [{ sourceTimestamp: 200 }]
    });
  });

  it("reuses the Worker when cancellation happens before a frame is submitted", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    let run!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      run = hook.result.current.analyzeClip(options(makeVideo()));
    });
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(1));

    act(() => hook.result.current.cancelClipAnalysis());

    await expect(run).rejects.toMatchObject({ name: "AbortError" });
    expect(WorkerStub.instances).toHaveLength(1);
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(pendingVideoFrames).toHaveLength(0);
  });

  it("replaces a Worker when cancellation abandons a transferred frame", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const firstWorker = latestWorker();
    const video = makeVideo();
    let firstRun!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      firstRun = hook.result.current.analyzeClip(options(video));
    });
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(1));
    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(firstWorker.frameRequests).toHaveLength(1));
    const cancelledRequest = firstWorker.frameRequests[0];

    act(() => hook.result.current.cancelClipAnalysis());
    await expect(firstRun).rejects.toMatchObject({ name: "AbortError" });
    expect(firstWorker.terminate).toHaveBeenCalledOnce();
    expect(WorkerStub.instances).toHaveLength(2);
    expect(hook.result.current.modelStatus).toBe("loading");

    // The detached Worker cannot release or write through a stale result.
    firstWorker.emitResult(cancelledRequest);
    const replacementWorker = latestWorker();
    await act(async () => replacementWorker.emitReady());
    await waitFor(() => expect(hook.result.current.modelStatus).toBe("ready"));

    let secondRun!: ReturnType<typeof hook.result.current.analyzeClip>;
    act(() => {
      secondRun = hook.result.current.analyzeClip(options(video));
    });
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(2));
    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(replacementWorker.frameRequests).toHaveLength(1));
    const secondRequest = replacementWorker.frameRequests[0];

    expect(secondRequest.jobId).toBeGreaterThan(cancelledRequest.jobId);
    await emitResult(replacementWorker, secondRequest);
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(3));
    await fireNextVideoFrame(4);
    await expect(secondRun).resolves.toMatchObject({ processedFrames: 1 });
    expect(replacementWorker.terminate).not.toHaveBeenCalled();
  });

  it("closes a pending live bitmap abandoned before effect cleanup and reuses the Worker", async () => {
    const pendingBitmap = deferred<ImageBitmap>();
    const abandonedClose = vi.fn();
    createImageBitmapMock
      .mockReset()
      .mockImplementationOnce(() => pendingBitmap.promise)
      .mockResolvedValue({ close: vi.fn() } as unknown as ImageBitmap);

    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const liveVideo = makeVideo();
    Object.defineProperty(liveVideo, "readyState", {
      configurable: true,
      value: HTMLMediaElement.HAVE_CURRENT_DATA
    });
    const track = {
      onended: null,
      stop: vi.fn()
    } as unknown as MediaStreamTrack;
    const stream = {
      getTracks: () => [track],
      getVideoTracks: () => [track]
    } as unknown as MediaStream;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => stream) }
    });

    act(() => hook.result.current.attachVideo(liveVideo));
    await act(async () => hook.result.current.startCamera());
    await waitFor(() => expect(hook.result.current.mode).toBe("live"));
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await fireNextVideoFrame(0.1);
    expect(createImageBitmapMock).toHaveBeenCalledTimes(1);
    expect(worker.frameRequests).toHaveLength(0);

    await act(async () => {
      hook.result.current.endSession();
      pendingBitmap.resolve({ close: abandonedClose } as unknown as ImageBitmap);
      await Promise.resolve();
      await Promise.resolve();
    });
    await flushMicrotasks();

    expect(abandonedClose).toHaveBeenCalledOnce();
    expect(worker.frameRequests).toHaveLength(0);
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(hook.result.current.mode).toBe("ready");
    expect(hook.result.current.modelStatus).toBe("ready");

    let clipRun!: ReturnType<typeof hook.result.current.analyzeClip>;
    act(() => {
      clipRun = hook.result.current.analyzeClip(options(makeVideo()));
    });
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(worker.frameRequests).toHaveLength(1));
    await emitResult(worker, worker.frameRequests[0]);
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await fireNextVideoFrame(4);
    await expect(clipRun).resolves.toMatchObject({ processedFrames: 1 });
  });

  it("invalidates guidance after a wall-clock gap and rejects the late result before reacquisition", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    await startLiveSession(hook);
    await acquireLiveSubject(hook, worker);
    act(() => hook.result.current.startCalibration());
    vi.useFakeTimers();
    await fireNextVideoFrame(0.4);
    await emitResult(worker, worker.frameRequests[3], { poseCount: 1, ...makeLivePose() });
    await fireNextVideoFrame(0.5);
    const lateFrame = worker.frameRequests[4];
    const epoch = hook.result.current.liveGuidanceEpoch;
    expect(hook.result.current.analysis).not.toBeNull();
    act(() => { vi.advanceTimersByTime(501); });
    expect(hook.result.current.analysis).toBeNull();
    expect(hook.result.current.livePoseState).toBe("searching");
    expect(hook.result.current.liveGuidanceEpoch).toBe(epoch + 1);
    expect(hook.result.current.isCalibrating).toBe(false);
    await emitResult(worker, lateFrame, { poseCount: 1, ...makeLivePose() });
    expect(hook.result.current.livePoseState).toBe("searching");

    for (const time of [0.6, 0.7, 0.8]) {
      expect(hook.result.current.analysis).toBeNull();
      await fireNextVideoFrame(time);
      await emitResult(worker, worker.frameRequests.at(-1)!, { poseCount: 1, ...makeLivePose() });
    }
    expect(hook.result.current.livePoseState).toBe("tracked");
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it("stops a silent live worker, releases the camera and starts a CPU worker without user intervention", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    vi.useFakeTimers();
    const { track, liveVideo } = await startLiveSession(hook);
    await fireNextVideoFrame(0.1);
    act(() => { vi.advanceTimersByTime(7_900); });
    await fireNextVideoFrame(8);
    expect(worker.frameRequests).toHaveLength(1);
    expect(track.stop).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(100); });
    expect(hook.result.current.mode).toBe("ready");
    expect(hook.result.current.cameraError).toMatch(/stopped responding/i);
    expect(track.stop).toHaveBeenCalledOnce();
    expect(liveVideo.srcObject).toBeNull();
    expect(pendingVideoFrames).toHaveLength(0);
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(latestWorker().sent[0].message).toMatchObject({ type: "initialize", preferCpu: true });
    await act(async () => latestWorker().emitReady("CPU"));
    expect(hook.result.current.modelStatus).toBe("ready");
    expect(hook.result.current.mode).toBe("ready");
  });

  it("releases a stalled feed that never delivers its first frame without restarting the worker", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    vi.useFakeTimers();
    const { track } = await startLiveSession(hook);
    act(() => { vi.advanceTimersByTime(8_001); });
    expect(track.stop).toHaveBeenCalledOnce();
    expect(hook.result.current.mode).toBe("ready");
    expect(hook.result.current.cameraError).toMatch(/feed stopped/i);
    expect(latestWorker().terminate).not.toHaveBeenCalled();
    expect(pendingVideoFrames).toHaveLength(0);
  });

  it("stops on pagehide even when coaching is paused and leaves the demo alone", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    vi.useFakeTimers();
    const { track } = await startLiveSession(hook);
    act(() => hook.result.current.togglePause());
    act(() => { vi.advanceTimersByTime(9_000); });
    expect(hook.result.current.mode).toBe("paused");
    expect(track.stop).not.toHaveBeenCalled();
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    expect(track.stop).toHaveBeenCalledOnce();
    expect(hook.result.current.mode).toBe("ready");
    act(() => hook.result.current.startDemo());
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    expect(hook.result.current.mode).toBe("demo");
    expect(hook.result.current.cameraError).toBe("");
  });

  it.each(["ended", "error", "worker failure"])("stops capture on %s", async (event) => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const { track, liveVideo } = await startLiveSession(hook);
    await fireNextVideoFrame(0.1);
    act(() => {
      if (event === "worker failure") latestWorker().onerror?.();
      else liveVideo.dispatchEvent(new Event(event));
    });
    expect(hook.result.current.mode).toBe("ready");
    expect(hook.result.current.modelError || hook.result.current.cameraError).toBeTruthy();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(liveVideo.srcObject).toBeNull();
    expect(pendingVideoFrames).toHaveLength(0);
    if (event === "worker failure") expect(hook.result.current.modelStatus).toBe("error");
  });

  it("never reprocesses a frozen camera frame on display refresh", async () => {
    delete (HTMLVideoElement.prototype as Partial<HTMLVideoElement>).requestVideoFrameCallback;
    let refresh!: FrameRequestCallback;
    vi.stubGlobal("requestAnimationFrame", vi.fn((next: FrameRequestCallback) => {
      refresh = next;
      return 1;
    }));
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const { liveVideo } = await startLiveSession(hook);
    await act(async () => refresh(100));
    await emitResult(worker, worker.frameRequests[0]);
    await act(async () => refresh(200));
    expect(createImageBitmapMock).toHaveBeenCalledOnce();
    liveVideo.currentTime = 0.25;
    await act(async () => refresh(300));
    expect(worker.frameRequests.map((frame) => frame.sourceTimestamp)).toEqual([0, 250]);
  });

  it("bounds portrait camera transfers and falls back to native extraction when resizing fails", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const { liveVideo } = await startLiveSession(hook);
    Object.defineProperties(liveVideo, {
      videoWidth: { configurable: true, value: 1080 },
      videoHeight: { configurable: true, value: 1920 }
    });
    createImageBitmapMock.mockRejectedValueOnce(new DOMException("No resize", "NotSupportedError"));
    await fireNextVideoFrame(0.1);
    expect(createImageBitmapMock).toHaveBeenCalledWith(liveVideo, {
      resizeWidth: 540, resizeHeight: 960, resizeQuality: "medium"
    });
    expect(worker.frameRequests).toHaveLength(0);
    await fireNextVideoFrame(0.2);
    expect(createImageBitmapMock).toHaveBeenLastCalledWith(liveVideo);
    expect(worker.frameRequests).toHaveLength(1);
    expect(hook.result.current.mode).toBe("live");
  });

  it("preserves live backpressure and recovers a silent live frame when the session ends", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const firstWorker = latestWorker();
    let cancelledRun!: ReturnType<typeof hook.result.current.analyzeClip>;

    act(() => {
      cancelledRun = hook.result.current.analyzeClip(options(makeVideo()));
    });
    const cancelledOutcome = cancelledRun.then(
      () => null,
      (error: unknown) => error
    );
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(1));
    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(firstWorker.frameRequests).toHaveLength(1));
    act(() => hook.result.current.cancelClipAnalysis());
    await expect(cancelledOutcome).resolves.toMatchObject({ name: "AbortError" });

    const replacementWorker = latestWorker();
    await act(async () => replacementWorker.emitReady());
    await waitFor(() => expect(hook.result.current.modelStatus).toBe("ready"));

    const liveVideo = makeVideo();
    Object.defineProperty(liveVideo, "readyState", {
      configurable: true,
      value: HTMLMediaElement.HAVE_CURRENT_DATA
    });
    const track = {
      onended: null,
      stop: vi.fn()
    } as unknown as MediaStreamTrack;
    const stream = {
      getTracks: () => [track],
      getVideoTracks: () => [track]
    } as unknown as MediaStream;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => stream) }
    });

    act(() => hook.result.current.attachVideo(liveVideo));
    await act(async () => hook.result.current.startCamera());
    await waitFor(() => expect(hook.result.current.mode).toBe("live"));
    await waitFor(() => expect(requestVideoFrameCallbackMock).toHaveBeenCalledTimes(2));

    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(replacementWorker.frameRequests).toHaveLength(1));
    await fireNextVideoFrame(0.2);
    expect(replacementWorker.frameRequests).toHaveLength(1);

    act(() => hook.result.current.endSession());
    expect(track.stop).toHaveBeenCalledOnce();
    expect(replacementWorker.terminate).toHaveBeenCalledOnce();
    expect(WorkerStub.instances).toHaveLength(3);
    expect(hook.result.current.mode).toBe("ready");
    expect(hook.result.current.modelStatus).toBe("loading");

    const recoveredWorker = latestWorker();
    await act(async () => recoveredWorker.emitReady());
    await waitFor(() => expect(hook.result.current.modelStatus).toBe("ready"));

    let recoveredRun!: ReturnType<typeof hook.result.current.analyzeClip>;
    act(() => {
      recoveredRun = hook.result.current.analyzeClip(options(makeVideo()));
    });
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await fireNextVideoFrame(0.1);
    await waitFor(() => expect(recoveredWorker.frameRequests).toHaveLength(1));
    await emitResult(recoveredWorker, recoveredWorker.frameRequests[0]);
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await fireNextVideoFrame(4);
    await expect(recoveredRun).resolves.toMatchObject({ processedFrames: 1 });

  });

  it("accepts smooth one-person live coaching only after bounded reacquisition", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    await startLiveSession(hook);

    expect(hook.result.current.livePoseState).toBe("searching");
    await emitNextLiveResult(worker, 0.1, { poseCount: 1, ...makeLivePose(0.5) });
    expect(hook.result.current.livePoseState).toBe("reacquiring");
    expect(hook.result.current.analysis).toBeNull();
    await emitNextLiveResult(worker, 0.2, { poseCount: 1, ...makeLivePose(0.503) });
    expect(hook.result.current.analysis).toBeNull();
    await emitNextLiveResult(worker, 0.3, { poseCount: 1, ...makeLivePose(0.506) });

    await waitFor(() => expect(hook.result.current.livePoseState).toBe("tracked"));
    expect(hook.result.current.analysis).not.toBeNull();

    await emitNextLiveResult(worker, 0.4, { poseCount: 1, ...makeLivePose(0.51) });
    expect(hook.result.current.livePoseState).toBe("tracked");
    expect(hook.result.current.analysis?.landmarks[11].x).toBeCloseTo(0.47);
  });

  it("rejects zero and multiple live poses and resets active calibration and guidance evidence", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    await startLiveSession(hook);
    await acquireLiveSubject(hook, worker);

    act(() => hook.result.current.startCalibration());
    await emitNextLiveResult(worker, 0.4, { poseCount: 1, ...makeLivePose(0.508) });
    expect(hook.result.current.isCalibrating).toBe(true);
    expect(hook.result.current.calibrationProgress).toBeGreaterThan(0);

    await emitNextLiveResult(worker, 0.5, { poseCount: 2, ...makeLivePose(0.51) });
    expect(hook.result.current.livePoseState).toBe("ambiguous");
    expect(hook.result.current.analysis).toBeNull();
    expect(hook.result.current.isCalibrating).toBe(false);
    expect(hook.result.current.calibrationProgress).toBe(0);
    expect(hook.result.current.calibrationMessage).toMatch(/only one person/i);

    await emitNextLiveResult(worker, 0.6, { poseCount: 0 });
    expect(hook.result.current.livePoseState).toBe("searching");
    expect(hook.result.current.analysis).toBeNull();
  });

  it("rejects a subject discontinuity, clears retained history, and reacquires the new subject", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    await startLiveSession(hook);
    await acquireLiveSubject(hook, worker, 0.32);
    expect(hook.result.current.analysis).not.toBeNull();

    await emitNextLiveResult(worker, 0.4, { poseCount: 1, ...makeLivePose(0.72) });
    expect(hook.result.current.livePoseState).toBe("reacquiring");
    expect(hook.result.current.analysis).toBeNull();
    expect(hook.result.current.calibrationMessage).toMatch(/tracking restarted/i);

    await emitNextLiveResult(worker, 0.5, { poseCount: 1, ...makeLivePose(0.718) });
    expect(hook.result.current.analysis).toBeNull();
    await emitNextLiveResult(worker, 0.6, { poseCount: 1, ...makeLivePose(0.716) });

    await waitFor(() => expect(hook.result.current.livePoseState).toBe("tracked"));
    expect(hook.result.current.analysis?.landmarks[11].x).toBeCloseTo(0.676);
  });

  it("retains identity across a lost pose so a different returning subject cannot inherit state", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    await startLiveSession(hook);
    await acquireLiveSubject(hook, worker, 0.32);

    act(() => hook.result.current.startCalibration());
    await emitNextLiveResult(worker, 0.35, { poseCount: 1, ...makeLivePose(0.326) });
    expect(hook.result.current.isCalibrating).toBe(true);
    expect(hook.result.current.calibrationProgress).toBeGreaterThan(0);

    await emitNextLiveResult(worker, 0.4, { poseCount: 0 });
    expect(hook.result.current.livePoseState).toBe("searching");
    expect(hook.result.current.analysis).toBeNull();
    expect(hook.result.current.isCalibrating).toBe(false);

    await emitNextLiveResult(worker, 0.45, { poseCount: 1, ...makeLivePose(0.72) });
    expect(hook.result.current.livePoseState).toBe("reacquiring");
    expect(hook.result.current.analysis).toBeNull();
    expect(hook.result.current.calibration).toBeNull();
    expect(hook.result.current.calibrationMessage).toMatch(/tracking restarted/i);

    await emitNextLiveResult(worker, 0.55, { poseCount: 1, ...makeLivePose(0.718) });
    await emitNextLiveResult(worker, 0.65, { poseCount: 1, ...makeLivePose(0.716) });
    await waitFor(() => expect(hook.result.current.livePoseState).toBe("tracked"));
    expect(hook.result.current.analysis?.landmarks[11].x).toBeCloseTo(0.676);
  });

  it("retains identity across an invalid signature before rejecting a different subject", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    await startLiveSession(hook);
    await acquireLiveSubject(hook, worker, 0.32);

    const lowVisibilityPose = makeLivePose(0.326);
    for (const index of [11, 12, 23, 24]) {
      lowVisibilityPose.landmarks[index].visibility = 0.1;
    }
    await emitNextLiveResult(worker, 0.4, {
      poseCount: 1,
      ...lowVisibilityPose
    });
    expect(hook.result.current.livePoseState).toBe("searching");
    expect(hook.result.current.analysis).toBeNull();

    await emitNextLiveResult(worker, 0.45, { poseCount: 1, ...makeLivePose(0.72) });
    expect(hook.result.current.livePoseState).toBe("reacquiring");
    expect(hook.result.current.analysis).toBeNull();
    expect(hook.result.current.calibrationMessage).toMatch(/tracking restarted/i);
  });

  it("keeps a saved reference only across a short same-subject pause", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    await startLiveSession(hook);
    await acquireLiveSubject(hook, worker, 0.32);
    await saveLiveCalibration(hook, worker, 0.326);

    expect(hook.result.current.calibration?.sampleCount).toBe(48);
    act(() => hook.result.current.togglePause());
    expect(hook.result.current.mode).toBe("paused");
    expect(hook.result.current.calibration).not.toBeNull();

    act(() => hook.result.current.togglePause());
    await waitFor(() => expect(hook.result.current.mode).toBe("live"));
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await emitNextLiveResult(worker, 2.75, { poseCount: 1, ...makeCalibratableLivePose(0.326) });
    await emitNextLiveResult(worker, 2.8, { poseCount: 1, ...makeCalibratableLivePose(0.329) });
    await emitNextLiveResult(worker, 2.85, { poseCount: 1, ...makeCalibratableLivePose(0.332) });
    await waitFor(() => expect(hook.result.current.livePoseState).toBe("tracked"));
    expect(hook.result.current.calibration).not.toBeNull();

    act(() => hook.result.current.togglePause());
    act(() => hook.result.current.togglePause());
    await waitFor(() => expect(pendingVideoFrames).toHaveLength(1));
    await emitNextLiveResult(worker, 2.9, { poseCount: 1, ...makeCalibratableLivePose(0.72) });

    expect(hook.result.current.livePoseState).toBe("reacquiring");
    expect(hook.result.current.analysis).toBeNull();
    expect(hook.result.current.calibration).toBeNull();
    expect(hook.result.current.calibrationMessage).toMatch(/tracking restarted/i);
  });

  it("uses the live frame aspect for calibration and drops queued evidence after rotation", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const { liveVideo } = await startLiveSession(hook);
    await acquireLiveSubject(hook, worker);
    act(() => hook.result.current.startCalibration());
    for (let index = 0; index < 48; index++) {
      const pose = makeCalibratableLivePose();
      pose.landmarks[11].x += 0.04;
      pose.landmarks[12].x += 0.04;
      await emitNextLiveResult(worker, 0.4 + index * 0.05, { poseCount: 1, ...pose });
    }
    const expected = Math.atan2(0.04 * 16 / 9, 0.30) * 180 / Math.PI;
    expect(hook.result.current.calibration?.uprightTorsoLean).toBeCloseTo(expected, 6);
    expect(hook.result.current.analysis?.metrics.torsoLean).toBeCloseTo(expected, 6);
    await fireNextVideoFrame(2.8);
    const stale = worker.frameRequests.at(-1)!;
    Object.defineProperties(liveVideo, {
      videoWidth: { configurable: true, value: 1080 },
      videoHeight: { configurable: true, value: 1920 }
    });
    act(() => { liveVideo.dispatchEvent(new Event("resize")); });
    expect(hook.result.current.cameraOptics?.aspectRatio).toBeCloseTo(9 / 16);
    expect(hook.result.current.calibration).toBeNull();
    await emitResult(worker, stale, { poseCount: 1, ...makeLivePose() });
    expect(hook.result.current.analysis).toBeNull();
    expect(hook.result.current.livePoseState).toBe("searching");
    await acquireLiveSubject(hook, worker, 0.5, 2.9);
    expect(hook.result.current.calibration).toBeNull();
  });

  it("keeps calibration motion out of rep counts and automatic review", async () => {
    const onComplete = vi.fn();
    const hook = renderHook(() => usePoseCoach(settings, layers, { target: 1, onComplete }));
    await makeModelReady(hook);
    const worker = latestWorker();
    await startLiveSession(hook);
    await acquireLiveSubject(hook, worker);
    act(() => hook.result.current.startCalibration());
    for (const [index, angle] of [168, 120, 145, 168].entries()) {
      const pose = makeCalibratableLivePose(0.5, angle);
      pose.landmarks[15].y = pose.landmarks[16].y = index === 3 ? 0.3 : 0.65;
      await emitNextLiveResult(worker, 0.4 + index * 0.1, { poseCount: 1, ...pose });
      expect(hook.result.current.analysis?.assessmentStatus).toBe("unassessed");
    }
    expect(hook.result.current.analysis?.repCount).toBe(0);
    expect(hook.result.current.isCalibrating).toBe(true);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("starts a fresh attempt if the coaching thresholds change mid-swing", async () => {
    const hook = renderHook((input) => usePoseCoach(input, layers), { initialProps: settings });
    await makeModelReady(hook);
    const worker = latestWorker();
    await startLiveSession(hook);
    await acquireLiveSubject(hook, worker);
    for (const [index, angle] of [168, 120, 145].entries()) {
      const pose = makeCalibratableLivePose(0.5, angle);
      await emitNextLiveResult(worker, 0.4 + index * 0.12, { poseCount: 1, ...pose });
    }
    expect(hook.result.current.analysis?.phase).toBe("drive");
    act(() => hook.rerender({ ...settings, experience: "advanced" }));
    const top = makeCalibratableLivePose();
    top.landmarks[15].y = top.landmarks[16].y = 0.3;
    await emitNextLiveResult(worker, 0.8, { poseCount: 1, ...top });
    expect(hook.result.current.analysis?.repCount).toBe(0);
    expect(hook.result.current.analysis?.assessmentStatus).toBe("unassessed");
  });

  it("discards a saved reference when the camera session ends", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const { track } = await startLiveSession(hook);
    await acquireLiveSubject(hook, worker, 0.32);
    await saveLiveCalibration(hook, worker, 0.326);

    expect(hook.result.current.calibration?.sampleCount).toBe(48);
    act(() => hook.result.current.endSession());

    expect(track.stop).toHaveBeenCalledOnce();
    expect(hook.result.current.mode).toBe("ready");
    expect(hook.result.current.livePoseState).toBe("searching");
    expect(hook.result.current.calibration).toBeNull();
    expect(hook.result.current.analysis).toBeNull();
  });

  it("discards a saved reference before switching cameras", async () => {
    const hook = renderHook(() => usePoseCoach(settings, layers));
    await makeModelReady(hook);
    const worker = latestWorker();
    const { track } = await startLiveSession(hook);
    await acquireLiveSubject(hook, worker, 0.32);
    await saveLiveCalibration(hook, worker, 0.326);

    expect(hook.result.current.calibration?.sampleCount).toBe(48);
    await act(async () => {
      hook.result.current.selectCamera("camera-2");
      await Promise.resolve();
    });

    expect(track.stop).toHaveBeenCalledOnce();
    expect(hook.result.current.calibration).toBeNull();
    expect(hook.result.current.analysis).toBeNull();
    expect(hook.result.current.livePoseState).toBe("searching");
  });

  it("releases the camera and hands off only completed traces at the auto-review target", async () => {
    const onComplete = vi.fn();
    const hook = renderHook(() => usePoseCoach(settings, layers, { target: 3, onComplete }));
    await makeModelReady(hook);
    const worker = latestWorker();
    const { track } = await startLiveSession(hook);
    await acquireLiveSubject(hook, worker);
    for (let rep = 0; rep < 3; rep++) {
      for (const [index, angle] of [168, 168, 168, 168, 150, 120, 145, 168].entries()) {
        const pose = makeCalibratableLivePose(0.5, angle);
        pose.landmarks[15].y = pose.landmarks[16].y = index === 7 ? 0.3 : 0.65;
        await fireNextVideoFrame(0.4 + rep * 0.8 + index * 0.1);
        expect(track.stop).not.toHaveBeenCalled();
        await emitResult(worker, worker.frameRequests.at(-1)!, { poseCount: 1, ...pose });
      }
    }
    expect(onComplete).toHaveBeenCalledOnce();
    expect(onComplete).toHaveBeenCalledWith([1,2,3].map(number => expect.objectContaining({ number })));
    expect(track.stop).toHaveBeenCalledOnce();
    expect(hook.result.current.mode).toBe("ready");
    expect(hook.result.current.getReplays()).toEqual([]);
  });
});
