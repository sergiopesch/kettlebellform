import { afterEach, describe, expect, it, vi } from "vitest";
import { BoxGeometry, Mesh, OrthographicCamera, Scene, Vector2, Vector4, type WebGLRenderer } from "three";
import { renderPosePng, type PoseCaption } from "../poseExport";
import { examples } from "../swingExample";

function setup(maxSize = 4096) {
  const camera = new OrthographicCamera(-1, 1, 1, -1);
  camera.position.z = 5;
  camera.zoom = 1.8;
  camera.updateProjectionMatrix();
  const scene = new Scene();
  const pose = new Mesh(new BoxGeometry(1, 2, 0.2));
  pose.position.set(1, 1, 0);
  const hidden = new Mesh(new BoxGeometry(30, 40, 50));
  hidden.visible = false;
  scene.add(pose, hidden);

  const gl = {
    MAX_RENDERBUFFER_SIZE: 1,
    MAX_VIEWPORT_DIMS: 2,
    getParameter: (key: number) => (key === 1 ? maxSize : [maxSize, maxSize]),
    isContextLost: () => false,
    drawingBufferWidth: 640,
    drawingBufferHeight: 384
  };
  const shots: OrthographicCamera[] = [];
  const renderer = {
    domElement: document.createElement("canvas"),
    capabilities: { maxTextureSize: maxSize },
    getContext: () => gl,
    getSize: () => new Vector2(400, 240),
    getPixelRatio: () => 1.6,
    getViewport: () => new Vector4(0, 0, 400, 240),
    getScissorTest: () => true,
    setViewport: vi.fn(),
    setScissorTest: vi.fn(),
    setDrawingBufferSize: vi.fn((w, h, ratio) => {
      gl.drawingBufferWidth = Math.floor(w * ratio);
      gl.drawingBufferHeight = Math.floor(h * ratio);
    }),
    render: vi.fn((_scene: Scene, shot: OrthographicCamera) => shots.push(shot.clone()))
  };
  const ctx = {
    save: vi.fn(),
    scale: vi.fn(),
    restore: vi.fn(),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    measureText: (text: string) => ({ width: text.length * 24 }),
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn()
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D
  );
  let complete!: BlobCallback;
  const encode = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    callback
  ) {
    expect([this.width, this.height]).toEqual([3840, 2160]);
    complete = callback;
  });
  const start = (caption?: PoseCaption) =>
    renderPosePng(renderer as unknown as WebGLRenderer, scene, camera, [pose, hidden], caption);
  return { start, renderer, camera, shots, ctx, encode, finish: (blob: Blob | null) => complete(blob) };
}

afterEach(() => vi.restoreAllMocks());

describe("4K pose export", () => {
  it("frames only visible subjects and restores the original camera and surface before encoding finishes", async () => {
    const { start, renderer, camera, shots, ctx, encode, finish } = setup();
    const original = camera.projectionMatrix.clone();
    const result = start();
    expect(shots).toHaveLength(5);
    const shot = shots[0];
    expect(shot).toMatchObject({
      zoom: 1,
      view: { fullWidth: 3840, fullHeight: 2160, width: 1920, height: 1080 }
    });
    expect((shot.left + shot.right) / 2).toBeCloseTo(1);
    expect(2 / (shot.top - shot.bottom)).toBeCloseTo(0.82);
    expect(ctx.fillRect).toHaveBeenCalledOnce();
    expect(ctx.drawImage.mock.calls).toEqual([
      [renderer.domElement, 0, 0],
      [renderer.domElement, 1920, 0],
      [renderer.domElement, 0, 1080],
      [renderer.domElement, 1920, 1080]
    ]);
    expect(ctx.fillText.mock.calls[0][0]).toMatch(
      /Z-Anatomy.*BodyParts3D.*CC BY-SA 4.0.*creativecommons.org/
    );
    expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(400, 240, 1.6);
    expect(renderer.setScissorTest).toHaveBeenLastCalledWith(true);
    expect(renderer.setViewport).toHaveBeenCalledWith(new Vector4(0, 0, 400, 240));
    expect(renderer.render.mock.calls.at(-1)?.[1]).toBe(camera);
    expect(camera.projectionMatrix).toEqual(original);
    expect(camera.zoom).toBe(1.8);
    expect(encode).toHaveBeenCalledWith(expect.any(Function), "image/png");
    const png = new Blob(["pixels"], { type: "image/png" });
    finish(png);
    await expect(result).resolves.toBe(png);
  });

  it("preserves the inspected magnification and labels the actual example sample", async () => {
    const { start, shots, ctx, finish } = setup();
    const sample = examples[0].samples[20];
    const result = start({
      sample,
      elapsed: sample.time,
      example: true,
      closeUp: true,
      selection: { name: "Gluteus maximus muscle · Right", kind: "muscles", isolated: true }
    });
    expect(shots[0]).toMatchObject({ zoom: 1.8, left: -16 / 9, right: 16 / 9 });
    const words = ctx.fillText.mock.calls.map(([label]) => label);
    expect(words).toEqual(
      expect.arrayContaining([
        "85°",
        "43°",
        "BACKSWING",
        "ISOLATED STRUCTURE",
        "Right gluteus maximus muscle"
      ])
    );
    expect(words.join(" ")).toContain("0.36 s");
    const png = new Blob(["detail"], { type: "image/png" });
    finish(png);
    await expect(result).resolves.toBe(png);
  });

  it("uses smaller tiles when necessary and reports failed encoding", async () => {
    const { start, renderer, ctx, finish } = setup(1024);
    const result = start();
    expect(renderer.setDrawingBufferSize).toHaveBeenCalledWith(960, 540, 1);
    expect(ctx.drawImage).toHaveBeenCalledTimes(16);
    finish(null);
    await expect(result).rejects.toThrow(/encode/);
  });

  it("restores the live renderer even if a tile fails", async () => {
    const { start, renderer, camera, encode } = setup();
    renderer.render.mockImplementationOnce(() => {
      throw new Error("Frame failed");
    });
    await expect(start()).rejects.toThrow("Frame failed");
    expect(encode).not.toHaveBeenCalled();
    expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(400, 240, 1.6);
    expect(renderer.render.mock.calls.at(-1)?.[1]).toBe(camera);
  });

  it("leaves the stage alone if there is no exportable pose or the GPU limit is too low", async () => {
    const { start, renderer } = setup(256);
    await expect(start()).rejects.toThrow("cannot render");
    expect(renderer.setDrawingBufferSize).not.toHaveBeenCalled();
    const empty = new Scene();
    await expect(
      renderPosePng(renderer as unknown as WebGLRenderer, empty, new OrthographicCamera(), [])
    ).rejects.toThrow("visible pose");
    expect(renderer.render).not.toHaveBeenCalled();
  });
});
