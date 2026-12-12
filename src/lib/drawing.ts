import type { AnalysisFrame, AnatomyLayerState } from "../types";
import { CLIP_SUMMARY_THRESHOLDS } from "./clipAnalysis";
import { midpoint2, type Vec2, type Vec3 } from "./geometry";
import { POSE } from "./landmarks";

type Point = Vec2 | undefined;
type Context = CanvasRenderingContext2D;

const defaultLayers: AnatomyLayerState = {
  body: true,
  muscles: true,
  skeleton: true,
  trail: true
};

const lime = "#c1fa55";
const white = "#f7fbf5";
const ink = "#101410";
const turn = Math.PI * 2;
const trailLength = 28;

const liveTrails = new WeakMap<
  HTMLCanvasElement,
  {
    last: Vec3;
    attempt: AnalysisFrame["attemptStart"];
    path: Vec2[];
  }
>();

function inFrame(point: Vec2): boolean {
  return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
}

/** Clip paths contain normalized source-video positions, oldest first. */
export function drawPoseOverlay(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  analysis: AnalysisFrame | null,
  mirror: boolean,
  layers: AnatomyLayerState = defaultLayers,
  clipPath?: readonly Vec2[]
): void {
  const width = video.videoWidth || canvas.clientWidth;
  const height = video.videoHeight || canvas.clientHeight;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    liveTrails.delete(canvas);
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  const unit = Math.max(0.65, Math.min(width, height) / 600);

  if (!analysis) {
    liveTrails.delete(canvas);
    drawFramingGuide(ctx, width, height, unit);
    return;
  }

  const supported =
    analysis.assessmentStatus === "assessed" &&
    analysis.phase !== "waiting" &&
    Number.isFinite(analysis.confidence) &&
    analysis.confidence <= 1 &&
    analysis.confidence >= CLIP_SUMMARY_THRESHOLDS.minimumFrameConfidence;
  const points = analysis.landmarks.map((point) =>
    point.visibility >= 0.3 && point.visibility <= 1 && inFrame(point)
      ? { x: point.x * width, y: point.y * height }
      : undefined
  );
  const left = getSide(points, 0);
  const right = getSide(points, 1);
  // MediaPipe's z axis points away from the camera. Use the torso rather
  // than a moving arm to choose the foreground side.
  const leftInFront =
    analysis.landmarks[POSE.leftShoulder]?.z + analysis.landmarks[POSE.leftHip]?.z <
    analysis.landmarks[POSE.rightShoulder]?.z + analysis.landmarks[POSE.rightHip]?.z;
  const near = leftInFront ? left : right;
  const far = leftInFront ? right : left;

  ctx.save();
  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (layers.body || (layers.muscles && supported)) {
    drawContours(ctx, near, unit, layers.body, layers.muscles && supported);
  }
  if (layers.skeleton) {
    drawSkeleton(ctx, far, unit, false, supported);
    drawSkeleton(ctx, near, unit, true, supported);
  }

  if (layers.trail && supported && left.wrist && right.wrist) {
    const wrist = midpoint2(analysis.landmarks[POSE.leftWrist], analysis.landmarks[POSE.rightWrist]);
    const path = clipPath ?? recordTrail(canvas, analysis, wrist);
    drawTrail(ctx, path, wrist, width, height, unit);
  } else {
    liveTrails.delete(canvas);
  }
  ctx.restore();
}

// MediaPipe landmark pairs are ordered left then right.
function getSide(points: Point[], offset: 0 | 1) {
  return {
    ear: points[POSE.leftEar + offset],
    shoulder: points[POSE.leftShoulder + offset],
    elbow: points[POSE.leftElbow + offset],
    wrist: points[POSE.leftWrist + offset],
    hip: points[POSE.leftHip + offset],
    knee: points[POSE.leftKnee + offset],
    ankle: points[POSE.leftAnkle + offset],
    heel: points[POSE.leftHeel + offset],
    toe: points[POSE.leftFootIndex + offset]
  };
}
type Side = ReturnType<typeof getSide>;

function drawFramingGuide(ctx: Context, width: number, height: number, unit: number): void {
  ctx.save();
  ctx.beginPath();
  for (const dx of [-1, 1]) {
    for (const dy of [-1, 1]) {
      const x = width * (0.5 - dx * 0.43);
      const y = height * (0.5 - dy * 0.44);
      ctx.moveTo(x + dx * 26 * unit, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + dy * 26 * unit);
    }
  }
  ctx.lineWidth = 2 * unit;
  ctx.strokeStyle = "rgba(255,255,255,0.68)";
  ctx.stroke();
  ctx.restore();
}

function drawSkeleton(ctx: Context, side: Side, unit: number, front: boolean, supported: boolean) {
  const { ear, shoulder, elbow, wrist, hip, knee, ankle, heel, toe } = side;
  const color = front && supported ? lime : white;
  ctx.save();
  ctx.globalAlpha = front ? 1 : 0.54;
  ctx.beginPath();
  for (const chain of [
    [ear, shoulder, hip, knee, ankle, heel, toe],
    [shoulder, elbow, wrist]
  ]) {
    let previous: Point;
    for (const point of chain) {
      if (point && previous) {
        ctx.moveTo(previous.x, previous.y);
        ctx.lineTo(point.x, point.y);
      }
      previous = point;
    }
  }
  ctx.strokeStyle = "rgba(10,14,10,0.58)";
  ctx.lineWidth = (front ? 4.2 : 3) * unit;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = (front ? 2.3 : 1.5) * unit;
  ctx.stroke();

  ctx.beginPath();
  for (const point of [ear, shoulder, elbow, wrist, hip, knee, ankle, toe]) {
    if (!point) continue;
    const radius = unit * (point === ear || point === toe ? 2.2 : front ? 4.5 : 3);
    ctx.moveTo(point.x + radius, point.y);
    ctx.arc(point.x, point.y, radius, 0, turn);
  }
  ctx.fillStyle = front ? ink : white;
  ctx.fill();
  ctx.lineWidth = (front ? 2 : 1) * unit;
  ctx.strokeStyle = front ? color : ink;
  ctx.stroke();
  ctx.restore();
}

function drawContours(ctx: Context, side: Side, unit: number, body: boolean, regions: boolean) {
  const { shoulder, elbow, wrist, hip, knee, ankle } = side;
  // Coordinates are local to the tracked segment. Widths are illustrative
  // proportions, independent of any feedback score or inferred activation.
  function segment(start: Point, end: Point, thickness: number, taper: number) {
    if (!start || !end) return;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (length < 15 * unit) return;
    const radius = length * thickness;
    const tip = radius * taper;
    ctx.save();
    ctx.translate(start.x, start.y);
    ctx.rotate(Math.atan2(dy, dx));
    if (body) {
      ctx.beginPath();
      for (const sign of [-1, 1]) {
        ctx.moveTo(0, sign * radius * 0.85);
        ctx.bezierCurveTo(length * 0.25, sign * radius * 1.25, length * 0.72, sign * tip, length, sign * tip * 0.9);
      }
      ctx.strokeStyle = "rgba(244,250,240,0.5)";
      ctx.lineWidth = unit;
      ctx.stroke();
    }
    if (regions) {
      ctx.beginPath();
      for (const band of [-0.8, -0.45, 0.45, 0.8]) {
        const y = band * radius;
        ctx.moveTo(length * 0.04, y * 0.42);
        ctx.bezierCurveTo(length * 0.2, y * 1.36, length * 0.54, y, length * 0.96, y * taper * 0.3);
      }
      ctx.lineWidth = 1.3 * unit;
      ctx.strokeStyle = "rgba(193,250,85,0.72)";
      ctx.stroke();
    }
    ctx.restore();
  }

  segment(shoulder, hip, 0.21, 0.75);
  segment(hip, knee, 0.185, 0.57);
  segment(knee, ankle, 0.105, 0.54);
  segment(shoulder, elbow, 0.14, 0.7);
  segment(elbow, wrist, 0.105, 0.55);
}

function recordTrail(canvas: HTMLCanvasElement, analysis: AnalysisFrame, wrist: Vec2): Vec2[] {
  // World-space metres cannot be projected onto the video without camera
  // intrinsics. Use the analyzer's shared samples only to verify continuity.
  const last = analysis.wristTrail.at(-1);
  const previous = liveTrails.get(canvas);
  if (!last) {
    liveTrails.delete(canvas);
    return [];
  }
  if (previous?.last === last) return previous.path;
  const path =
    previous && previous.last === analysis.wristTrail.at(-2) && previous.attempt === analysis.attemptStart
      ? previous.path
      : [];
  path.push(wrist);
  if (path.length > trailLength) path.shift();
  liveTrails.set(canvas, { last, attempt: analysis.attemptStart, path });
  return path;
}

function drawTrail(ctx: Context, path: readonly Vec2[], wrist: Vec2, width: number, height: number, unit: number) {
  ctx.save();
  const latest = path.at(-1);
  const end = latest?.x === wrist.x && latest.y === wrist.y ? path.length - 1 : path.length;
  let count = 0;
  ctx.beginPath();
  ctx.moveTo(wrist.x * width, wrist.y * height);
  while (count < Math.min(end, trailLength)) {
    const point = path[end - 1 - count];
    if (!inFrame(point)) break;
    ctx.lineTo(point.x * width, point.y * height);
    count++;
  }
  ctx.lineWidth = 4 * unit;
  ctx.strokeStyle = "rgba(10,14,10,0.36)";
  ctx.stroke();
  ctx.strokeStyle = lime;
  let previous = wrist;
  for (let i = 0; i < count; i++) {
    const point = path[end - 1 - i];
    const age = i / count;
    ctx.globalAlpha = 0.95 - 0.8 * age;
    ctx.beginPath();
    ctx.moveTo(previous.x * width, previous.y * height);
    ctx.lineTo(point.x * width, point.y * height);
    ctx.lineWidth = (3.2 - 2.2 * age) * unit;
    ctx.stroke();
    previous = point;
  }
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(wrist.x * width, wrist.y * height, 11 * unit, 0, turn);
  ctx.lineWidth = 3.5 * unit;
  ctx.strokeStyle = "rgba(10,14,10,0.66)";
  ctx.stroke();
  ctx.lineWidth = 1.8 * unit;
  ctx.strokeStyle = white;
  ctx.stroke();
  ctx.restore();
}
