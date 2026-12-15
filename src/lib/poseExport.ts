import { Box3, Line, Matrix4, Mesh, Vector2, Vector3, Vector4 } from "three";
import type { Object3D, OrthographicCamera, Scene, WebGLRenderer } from "three";

import type { MotionSample } from "./repReview";
import type { AtlasSelection } from "./atlas";
import { anatomyLabel } from "./anatomyLabels";
import type { Dissection } from "./studyFocus";
import { anatomyNote } from "./anatomyNotes";

export type PoseCaption = {
  elapsed: number;
  example: boolean;
  selection?: AtlasSelection | null;
  closeUp: boolean;
  study?: Dissection;
} & (
  | { sample: MotionSample; lesson?: never }
  | {
      lesson: string;
      step: readonly [number, string, string];
      separated: boolean;
      separationLabel?: string;
      cut?: boolean;
      sample?: never;
    }
);

const width = 3840;
const height = 2160;
const aspect = width / height;
const credit =
  "KB FORM  ·  Anatomy adapted from Z-Anatomy (G. Kervyn) & BodyParts3D (DBCLS)  ·  CC BY-SA 4.0  ·  creativecommons.org/licenses/by-sa/4.0/";

// Fit the current skin deformation, bell, comparison and wrist path in camera
// space. Rest-pose bounding boxes don't follow the hands through the swing.
function fitPose(camera: OrthographicCamera, subjects: readonly Object3D[], closeUp = false) {
  const shot = camera.clone();
  shot.updateMatrixWorld();
  if (closeUp) {
    // Preserve the vertical field of view of the inspected structure. A
    // portrait phone preview can still export the full 16:9 study angle.
    const half = ((shot.top - shot.bottom) * aspect) / 2;
    shot.left = -half;
    shot.right = half;
    shot.updateProjectionMatrix();
    return shot;
  }
  const bounds = new Box3();
  const vertex = new Vector3();
  const transform = new Matrix4();
  for (const subject of subjects) {
    subject.traverseVisible((node) => {
      if (!(node instanceof Mesh || node instanceof Line)) return;
      const positions = node.geometry.getAttribute("position");
      if (!positions) return;
      transform.multiplyMatrices(shot.matrixWorldInverse, node.matrixWorld);
      // Isolation draws only the selected anatomical index range. Hidden
      // structures must not contribute their rest bounds to the framing.
      const { start, count } = node.geometry.drawRange;
      const index = node.geometry.index;
      const partial = index && Number.isFinite(count);
      const end = partial ? Math.min(index.count, start + count) : positions.count;
      for (let k = partial ? start : 0; k < end; k++) {
        const i = partial ? index.getX(k) : k;
        if (node instanceof Mesh) node.getVertexPosition(i, vertex);
        else vertex.fromBufferAttribute(positions, i);
        bounds.expandByPoint(vertex.applyMatrix4(transform));
      }
    });
  }
  const center = bounds.getCenter(new Vector3());
  const size = bounds.getSize(new Vector3());
  const span = Math.max(size.y, size.x / aspect) / 0.82;
  if (!Number.isFinite(span) || span <= 0) throw new Error("Wait for a visible pose before exporting.");
  shot.zoom = 1;
  shot.left = center.x - (span * aspect) / 2;
  shot.right = center.x + (span * aspect) / 2;
  shot.top = center.y + span * 0.47;
  shot.bottom = shot.top - span;
  return shot;
}

function paintStudio(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.scale(width, height);
  const background = ctx.createRadialGradient(0.5, 0.45, 0, 0.5, 0.45, 0.67);
  background.addColorStop(0, "#384143");
  background.addColorStop(0.47, "#202629");
  background.addColorStop(1, "#0b0e11");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1, 1);
  ctx.restore();
}

// Native-resolution tiles avoid allocating a single multisampled 4K WebGL
// buffer alongside the live model. Each pixel is rendered at its final size.
function renderTiles(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: OrthographicCamera,
  shot: OrthographicCamera,
  ctx: CanvasRenderingContext2D
) {
  const gl = renderer.getContext();
  if (gl.isContextLost()) throw new Error("The 3D view is unavailable. Reload and try again.");
  const viewportLimit = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
  const limit = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), renderer.capabilities.maxTextureSize);
  const divisions = [2, 4, 8].find(
    (n) => width / n <= Math.min(limit, viewportLimit[0]) && height / n <= Math.min(limit, viewportLimit[1])
  );
  if (!divisions) throw new Error("This graphics device cannot render a 4K image.");
  const w = width / divisions;
  const h = height / divisions;
  const size = renderer.getSize(new Vector2());
  const ratio = renderer.getPixelRatio();
  const viewport = renderer.getViewport(new Vector4());
  const scissor = renderer.getScissorTest();
  try {
    renderer.setDrawingBufferSize(w, h, 1);
    renderer.setScissorTest(false);
    if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) {
      throw new Error("Not enough graphics memory for a 4K image.");
    }
    for (let y = 0; y < height; y += h) {
      for (let x = 0; x < width; x += w) {
        shot.setViewOffset(width, height, x, y, w, h);
        renderer.render(scene, shot);
        if (gl.isContextLost()) throw new Error("3D rendering was interrupted.");
        ctx.drawImage(renderer.domElement, x, y);
      }
    }
  } finally {
    renderer.setDrawingBufferSize(size.x, size.y, ratio);
    renderer.setViewport(viewport);
    renderer.setScissorTest(scissor);
    if (!gl.isContextLost()) renderer.render(scene, camera);
  }
}

function captionStudy(ctx: CanvasRenderingContext2D, caption: PoseCaption) {
  const { sample, selection, elapsed, example } = caption;
  const lime = "#c1fa55";
  const grey = "#c5ced0";
  const white = "#f8f9fa";
  ctx.textAlign = "left";
  const shade = ctx.createLinearGradient(0, 0, 1180, 0);
  shade.addColorStop(0, "#07090bea");
  shade.addColorStop(0.67, "#07090ba8");
  shade.addColorStop(1, "#07090b00");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1180, height);
  function label(text: string, y: number, px: number, color = white, display = false) {
    ctx.font = display ? `700 ${px}px "Barlow Condensed", sans-serif` : `550 ${px}px Inter, sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(text, 112, y);
  }
  function paragraph(text: string, y: number, px: number, display = false) {
    let line = "";
    for (const word of text.split(" ")) {
      const full = (line + " " + word).trim();
      ctx.font = display ? `700 ${px}px "Barlow Condensed", sans-serif` : `550 ${px}px Inter, sans-serif`;
      if (line && ctx.measureText(full).width > 822) {
        label(line, y, px, display ? white : grey, display);
        y += Math.round(px * 1.2);
        line = word;
      } else line = full;
    }
    label(line, y, px, display ? white : grey, display);
    return y;
  }
  // The close-up can extend right to the edge behind the attribution.
  const footer = ctx.createLinearGradient(0, height - 175, 0, height);
  footer.addColorStop(0, "#07090b00");
  footer.addColorStop(0.52, "#07090be0");
  footer.addColorStop(1, "#07090bf5");
  ctx.fillStyle = footer;
  ctx.fillRect(0, height - 175, width, 175);
  label(caption.lesson ? "KB FORM    /    MOVEMENT LAB" : "KB FORM    /    SWING LAB", 157, 40, lime);
  label((sample ? sample.phase : caption.step[1]).toUpperCase(), 326, 123, white, true);
  label(
    (example ? "Example" : "Pose estimate") + "   ·   " + (elapsed / 1000).toFixed(2) + " s",
    422,
    46,
    grey
  );
  if (selection) {
    const note = anatomyNote(selection.name);
    label(selection.isolated ? "ISOLATED STRUCTURE" : "SELECTED STRUCTURE", 685, 34, lime);
    const [name, side] = anatomyLabel(selection.name).split(" · ");
    const y = paragraph(side ? side + " " + name[0].toLowerCase() + name.slice(1) : name, 792, 77, true);
    if (note) paragraph(note.action, y + 95, 43);
  }
  if (caption.study && !selection) {
    const { structures, title, explanation } = caption.study;
    label(title.toUpperCase(), 632, 36, lime);
    const end = paragraph(explanation, 737, 44);
    let y = end + 115;
    for (const [i, part] of structures.entries()) {
      const color = i === 0 ? lime : "#72d4ff";
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(125, y - 11, 12, 0, 2 * Math.PI);
      ctx.fill();
      const [anatomy, side] = anatomyLabel(part.name).split(" · ");
      ctx.font = "550 39px Inter, sans-serif";
      ctx.fillText((side ?? "") + " " + anatomy[0].toLowerCase() + anatomy.slice(1), 160, y, 836);
      y += 83;
    }
  }
  if (!sample) {
    label(
      caption.study?.pairOnly
        ? "ISOLATED PAIR"
        : caption.cut
          ? "MUSCLE & BONE"
          : caption.separated
            ? (caption.separationLabel ?? "EXPLODED VIEW")
            : "MOVEMENT STUDY",
      1440,
      36,
      lime
    );
    const y = paragraph(caption.lesson, 1540, 82, true);
    paragraph(caption.step[2], y + 100, 46);
    return;
  }
  label("HIP BEND", 1540, 36, lime);
  label(Math.round(sample.hip) + "°", 1670, 126, white, true);
  label("KNEE BEND", 1798, 36, "#8ac7ff");
  label(Math.round(sample.knee) + "°", 1928, 126, white, true);
  label(
    example ? "Illustrative angles · Side-view input" : "Estimated bend · Relative to upright",
    2010,
    34,
    grey
  );
}

/** Only the posed Three.js scene is rendered. No source images or DOM captures. */
export async function renderPosePng(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: OrthographicCamera,
  subjects: readonly Object3D[],
  caption?: PoseCaption
): Promise<Blob> {
  scene.updateMatrixWorld();
  const shot = fitPose(camera, subjects, caption?.closeUp);
  const image = document.createElement("canvas");
  image.width = width;
  image.height = height;
  try {
    const ctx = image.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("This browser cannot create a 4K image.");
    paintStudio(ctx);
    renderTiles(renderer, scene, camera, shot, ctx);
    if (caption) captionStudy(ctx, caption);
    ctx.font = "500 30px Inter, sans-serif";
    ctx.fillStyle = "#c0cbce";
    ctx.textAlign = "center";
    ctx.fillText(credit, width / 2, height - 48, width - 160);
    // The live canvas and camera are already restored while encoding runs.
    return await new Promise<Blob>((resolve, reject) => {
      image.toBlob((blob) => {
        if (blob?.size) resolve(blob);
        else reject(new Error("This browser could not encode the 4K PNG."));
      }, "image/png");
    });
  } finally {
    image.width = image.height = 0;
  }
}
