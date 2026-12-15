import { anatomyLabel } from "./anatomyLabels";
import { encodePng, height, width } from "./studyImage";

type SectionCaption = {
  title: string;
  phase: string;
  seconds: number;
  target: string;
  plane: string;
  color: string;
  selected?: string;
  count: number;
  draw: (canvas: HTMLCanvasElement) => void | { parts: { name: string }[] };
};

const side = 1720;
const left = 152;
const right = width - left - side;
const top = 232;
const lime = "#c1fa55";
const white = "#f5f7f5";
const muted = "#bdc7c9";

function captions(ctx: CanvasRenderingContext2D, data: SectionCaption) {
  function heading(text: string, x: number) {
    // A tracked structure can have a longer name than an exercise or region.
    const name = text.toUpperCase();
    ctx.font = '700 106px "Barlow Condensed", sans-serif';
    const scale = Math.min(1, side / ctx.measureText(name).width);
    if (scale < 1) ctx.font = `700 ${Math.floor(106 * scale)}px "Barlow Condensed", sans-serif`;
    ctx.fillStyle = white;
    ctx.fillText(name, x, 194, side);
  }

  ctx.textAlign = "left";
  ctx.font = "650 38px Inter, sans-serif";
  ctx.fillStyle = lime;
  ctx.fillText("KB FORM    /    MOVEMENT LAB", left, 80);
  ctx.fillStyle = data.color;
  ctx.fillText(`MODEL SECTION    /    ${data.plane.toUpperCase()}`, right, 80);
  heading(data.title, left);
  heading(anatomyLabel(data.target), right);

  ctx.font = "550 46px Inter, sans-serif";
  ctx.fillText(data.phase, left, 2032);
  ctx.fillStyle = muted;
  ctx.textAlign = "right";
  ctx.fillText(`${data.seconds.toFixed(2)} s`, left + side, 2032);
  const count = `${data.count} ${data.count === 1 ? "structure" : "structures"}`;
  if (data.selected) {
    ctx.fillText(count, right + side, 2032);
    ctx.textAlign = "left";
    ctx.fillStyle = lime;
    ctx.fillText(anatomyLabel(data.selected), right, 2032, side - ctx.measureText(count).width - 60);
  } else {
    ctx.textAlign = "left";
    ctx.fillText(count, right, 2032);
  }
}

/**
 * Compose in place on the uncaptioned 4K surface from renderPosePng. Its
 * square fit keeps even wide poses inside the central 2160×2160 pixels.
 */
export async function sectionExport(source: HTMLCanvasElement, data: SectionCaption): Promise<Blob> {
  const panel = document.createElement("canvas");
  panel.width = panel.height = side;
  const ctx = source.getContext("2d");
  const tile = panel.getContext("2d");
  try {
    if (!ctx || !tile) throw new Error("This browser cannot create a 4K image.");
    tile.imageSmoothingQuality = "high";
    tile.drawImage(source, (width - height) / 2, 0, height, height, 0, 0, side, side);
    ctx.fillStyle = "#0d1011";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(panel, left, top);

    // Reuse the panel for a native-resolution map, never the live preview.
    tile.clearRect(0, 0, side, side);
    const map = data.draw(panel);
    ctx.drawImage(panel, right, top);
    // The plane can also intersect the opposite limb outside the map crop.
    const visible = map?.parts;
    captions(
      ctx,
      visible
        ? {
            ...data,
            count: visible.length,
            selected: visible.some((part) => part.name === data.selected) ? data.selected : undefined
          }
        : data
    );
  } finally {
    panel.width = panel.height = 0;
  }
  return encodePng(source, ctx);
}
