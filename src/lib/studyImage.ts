export const width = 3840;
export const height = 2160;

const credit =
  "KB FORM  ·  Anatomy adapted from Z-Anatomy (G. Kervyn) & BodyParts3D (DBCLS)  ·  CC BY-SA 4.0  ·  creativecommons.org/licenses/by-sa/4.0/";

/** Finish the same 4K print surface for both the pose and section views. */
export function encodePng(image: HTMLCanvasElement, ctx: CanvasRenderingContext2D): Promise<Blob> {
  ctx.font = "500 30px Inter, sans-serif";
  ctx.fillStyle = "#c0cbce";
  ctx.textAlign = "center";
  ctx.fillText(credit, width / 2, height - 48, width - 160);
  return new Promise((resolve, reject) => {
    image.toBlob((blob) => {
      if (blob?.size) resolve(blob);
      else reject(new Error("This browser could not encode the 4K PNG."));
    }, "image/png");
  });
}
