import { afterEach, describe, expect, it, vi } from "vitest";
import { sectionExport } from "../sectionExport";

const frame = {
  title: "Goblet squat",
  phase: "Pause",
  seconds: 1.728,
  target: "Right thigh",
  plane: "Axial",
  color: "#ff7977",
  selected: "Vastus lateralis muscle · Right",
  count: 47
};

function setup() {
  const source = document.createElement("canvas");
  source.width = 3840;
  source.height = 2160;
  const ctx = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    measureText: (name: string) => ({ width: name.length * 44 })
  };
  const tile = { drawImage: vi.fn(), clearRect: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    return (this === source ? ctx : tile) as unknown as CanvasRenderingContext2D;
  });
  const blob = new Blob(["image"], { type: "image/png" });
  const encode = vi.spyOn(source, "toBlob").mockImplementation((done) => done(blob));
  const labels = () => ctx.fillText.mock.calls.map(([text]) => text);
  return { source, ctx, tile, encode, blob, labels };
}

afterEach(() => vi.restoreAllMocks());

describe("4K model section", () => {
  it("preserves the square pose fit and repaints the map at its final resolution", async () => {
    const { source, tile, ctx, encode, blob, labels } = setup();
    const draw = vi.fn((panel: HTMLCanvasElement) => {
      expect(panel.width).toBe(panel.height);
      expect(panel.width).toBeGreaterThan(1600);
      expect(tile.drawImage).toHaveBeenCalledWith(
        source,
        840,
        0,
        2160,
        2160,
        0,
        0,
        panel.width,
        panel.height
      );
      expect(tile.clearRect).toHaveBeenCalledWith(0, 0, panel.width, panel.height);
      expect(ctx.drawImage).toHaveBeenCalledOnce();
    });
    await expect(sectionExport(source, { ...frame, draw })).resolves.toBe(blob);
    const panel = draw.mock.calls[0][0];
    expect([panel.width, panel.height]).toEqual([0, 0]);
    expect([source.width, source.height]).toEqual([3840, 2160]);
    expect(ctx.drawImage).toHaveBeenCalledTimes(2);
    expect(ctx.drawImage.mock.calls[1][1]).toBeGreaterThan(1920);
    expect(encode).toHaveBeenCalledWith(expect.any(Function), "image/png");
    expect(labels()).toEqual(
      expect.arrayContaining([
        "GOBLET SQUAT",
        "Pause",
        "1.73 s",
        "RIGHT THIGH",
        frame.selected,
        "47 structures",
        expect.stringMatching(/MODEL SECTION.*AXIAL/)
      ])
    );
    expect(labels().join(" ")).toMatch(/Z-Anatomy.*BodyParts3D.*CC BY-SA 4.0.*creativecommons.org/);
  });

  it("keeps a long tracked name and side, even without a picked structure", async () => {
    const { source, labels } = setup();
    const target = "Long head of biceps brachii muscle · Left";
    await sectionExport(source, { ...frame, target, selected: undefined, count: 1, draw: vi.fn() });
    expect(labels()).toContain(target.toUpperCase());
    expect(labels()).toContain("1 structure");
    expect(labels()).not.toContain(frame.selected);
  });

  it("limits the count and selection to the exported crop of the plane", async () => {
    const { source, labels } = setup();
    const draw = () => ({ parts: [{ name: "Femur · Left" }, { name: "Semimembranosus · Left" }] });
    await sectionExport(source, { ...frame, draw });
    expect(labels()).toContain("2 structures");
    expect(labels()).not.toContain(frame.selected);
  });

  it("releases the scratch canvas and skips encoding when drawing fails", async () => {
    const { source, encode } = setup();
    const draw = vi.fn((_panel: HTMLCanvasElement) => {
      throw new Error("Map unavailable");
    });
    await expect(sectionExport(source, { ...frame, draw })).rejects.toThrow("Map unavailable");
    const panel = draw.mock.calls[0][0];
    expect([panel.width, panel.height]).toEqual([0, 0]);
    expect(encode).not.toHaveBeenCalled();
  });
});
