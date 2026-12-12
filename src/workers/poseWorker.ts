/// <reference lib="webworker" />

import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import type {
  PoseWorkerErrorMessage,
  PoseWorkerFrameRequest,
  PoseWorkerReadyMessage,
  PoseWorkerRequest,
  PoseWorkerResultMessage
} from "./poseProtocol";

const TASKS_VERSION = "0.10.35";
const WASM_BASE = import.meta.env.DEV
  ? "/@kb-mediapipe"
  : `/vendor/mediapipe/${TASKS_VERSION}`;
const POSE_MODEL = "/models/pose_landmarker_full-float16-v1.task";
const MAX_SCENE_POSES = 2;

const workerScope = self as unknown as DedicatedWorkerGlobalScope;
let landmarker: PoseLandmarker | null = null;
let initialization: Promise<EngineDetails> | null = null;
let engineDetails: EngineDetails | null = null;
let lastEngineTimestamp = Number.NEGATIVE_INFINITY;
let activeChannel: PoseWorkerFrameRequest["channel"] | null = null;
let activeJobId: number | null = null;

type EngineDetails = {
  delegate: "GPU" | "CPU";
  version: string;
};

function postMessage(message: PoseWorkerReadyMessage | PoseWorkerResultMessage | PoseWorkerErrorMessage) {
  workerScope.postMessage(message);
}

// A software WebGL context can initialize successfully but take longer than
// the whole frame deadline to run inference. Inspect only the local renderer,
// never log it or include it in worker messages. Keep GPU-first on unknowns.
function softwareRenderer(): boolean {
  if (typeof OffscreenCanvas === "undefined") return false;
  try {
    const gl = new OffscreenCanvas(1, 1).getContext("webgl2");
    if (!gl) return true;
    try {
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      if (!info) return false;
      return /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render driver/i.test(
        gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
      );
    } finally {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    return false;
  }
}

async function createEngine(preferCpu: boolean): Promise<EngineDetails> {
  const create = async (delegate: "GPU" | "CPU") => {
    const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
    // MediaPipe clears ModuleFactory after initialization. A failed GPU setup
    // therefore needs a distinct module URL so the CPU retry executes the ESM
    // loader again instead of receiving the browser's cached module instance.
    // A URL fragment keeps GPU and CPU module identities distinct without
    // turning the public asset into a Vite source import during local dev.
    vision.wasmLoaderPath = `${WASM_BASE}/vision_wasm_module_internal.js#delegate=${delegate.toLowerCase()}`;
    vision.wasmBinaryPath = `${WASM_BASE}/vision_wasm_module_internal.wasm`;
    return PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: POSE_MODEL,
        delegate
      },
      runningMode: "VIDEO",
      numPoses: MAX_SCENE_POSES,
      minPoseDetectionConfidence: 0.66,
      minPosePresenceConfidence: 0.66,
      minTrackingConfidence: 0.68,
      outputSegmentationMasks: false
    });
  };

  if (preferCpu || softwareRenderer()) {
    landmarker = await create("CPU");
    return { delegate: "CPU", version: TASKS_VERSION };
  }

  let delegate: "GPU" | "CPU" = "GPU";
  try {
    landmarker = await create("GPU");
  } catch (gpuError) {
    delegate = "CPU";
    try {
      landmarker = await create("CPU");
    } catch (cpuError) {
      const gpuMessage = gpuError instanceof Error ? gpuError.message : "unknown GPU error";
      const cpuMessage = cpuError instanceof Error ? cpuError.message : "unknown CPU error";
      throw new Error(`Pose engine initialization failed. GPU: ${gpuMessage}. CPU: ${cpuMessage}.`, {
        cause: cpuError
      });
    }
  }

  return { delegate, version: TASKS_VERSION };
}

async function initialize(preferCpu = false): Promise<EngineDetails> {
  if (landmarker && engineDetails) {
    return engineDetails;
  }

  if (!initialization) {
    initialization = createEngine(preferCpu)
      .then((details) => {
        engineDetails = details;
        return details;
      })
      .catch((error: unknown) => {
        initialization = null;
        engineDetails = null;
        landmarker = null;
        throw error;
      });
  }

  return initialization;
}

async function configureForFrame(message: PoseWorkerFrameRequest): Promise<void> {
  if (!landmarker) {
    throw new Error("Pose model is not ready.");
  }

  if (message.channel === "clip") {
    if (activeChannel !== "clip") {
      // Clip frames are intentionally independent. IMAGE mode avoids carrying
      // MediaPipe's temporal tracking state across seeks, uploads, or jobs.
      await landmarker.setOptions({ runningMode: "IMAGE", numPoses: MAX_SCENE_POSES });
    }
  } else if (activeChannel !== "live") {
    await landmarker.setOptions({ runningMode: "VIDEO", numPoses: MAX_SCENE_POSES });
  } else if (activeJobId !== null && activeJobId !== message.jobId) {
    // Force a tracker reset when a new camera stream reuses this Worker.
    await landmarker.setOptions({ runningMode: "IMAGE", numPoses: MAX_SCENE_POSES });
    await landmarker.setOptions({ runningMode: "VIDEO", numPoses: MAX_SCENE_POSES });
  }

  activeChannel = message.channel;
  activeJobId = message.jobId;
}

function validateFrameEnvelope(message: PoseWorkerFrameRequest): void {
  if (!Number.isSafeInteger(message.jobId) || message.jobId < 0) {
    throw new Error("Pose frame jobId must be a non-negative safe integer.");
  }
  if (!Number.isSafeInteger(message.frameId) || message.frameId < 0) {
    throw new Error("Pose frame frameId must be a non-negative safe integer.");
  }
  if (!Number.isFinite(message.sourceTimestamp)) {
    throw new Error("Pose frame sourceTimestamp must be finite.");
  }
  if (!Number.isFinite(message.engineTimestamp)) {
    throw new Error("Pose frame engineTimestamp must be finite.");
  }
  if (message.engineTimestamp <= lastEngineTimestamp) {
    throw new Error("Pose frame engineTimestamp must increase globally across channels and jobs.");
  }

  lastEngineTimestamp = message.engineTimestamp;
}

workerScope.onmessage = async (event: MessageEvent<PoseWorkerRequest>) => {
  const message = event.data;

  if (message.type === "initialize") {
    try {
      const details = await initialize(message.preferCpu);
      postMessage({ type: "ready", ...details });
    } catch (error) {
      postMessage({
        type: "error",
        fatal: true,
        message: error instanceof Error ? error.message : "The pose model could not be initialized.",
        channel: null,
        jobId: null,
        frameId: null,
        engineTimestamp: null,
        sourceTimestamp: null
      });
    }
    return;
  }

  if (message.type === "close") {
    landmarker?.close();
    landmarker = null;
    engineDetails = null;
    initialization = null;
    activeChannel = null;
    activeJobId = null;
    workerScope.close();
    return;
  }

  const startedAt = performance.now();
  try {
    if (!landmarker) {
      throw new Error("Pose model is not ready.");
    }

    validateFrameEnvelope(message);
    await configureForFrame(message);
    const result = message.channel === "clip"
      ? landmarker.detect(message.frame)
      : landmarker.detectForVideo(message.frame, message.engineTimestamp);
    postMessage({
      type: "result",
      channel: message.channel,
      jobId: message.jobId,
      frameId: message.frameId,
      engineTimestamp: message.engineTimestamp,
      sourceTimestamp: message.sourceTimestamp,
      inferenceMs: performance.now() - startedAt,
      poseCount: result.landmarks.length,
      landmarks: result.landmarks[0] ?? null,
      worldLandmarks: result.worldLandmarks[0] ?? null
    });
  } catch (error) {
    postMessage({
      type: "error",
      fatal: false,
      message: error instanceof Error ? error.message : "This video frame could not be analyzed.",
      channel: message.channel,
      jobId: message.jobId,
      frameId: message.frameId,
      engineTimestamp: message.engineTimestamp,
      sourceTimestamp: message.sourceTimestamp
    });
  } finally {
    message.frame.close();
  }
};

export {};
