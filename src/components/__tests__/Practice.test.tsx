import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lessons } from "../../lib/movements";
import Practice from "../Practice";
import { FormReplay, type Clip } from "../FormReplay";

const button = (name: string) => screen.getByRole("button", { name });
const dialogs = HTMLDialogElement.prototype;
const show = dialogs.showModal,
  close = dialogs.close;
afterEach(() => {
  cleanup();
  dialogs.showModal = show;
  dialogs.close = close;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup(getUserMedia: () => Promise<unknown>) {
  dialogs.showModal = function () {
    this.open = true;
  };
  dialogs.close = function () {
    this.open = false;
  };
  vi.stubGlobal("MediaRecorder", class {});
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  render(<Practice movement={lessons[0]} onClose={vi.fn()} />);
}

describe("Recording preparation", () => {
  it("does not request a camera before opt-in and recovers after a missing rear camera", async () => {
    const request = vi.fn().mockRejectedValue(new DOMException("", "OverconstrainedError"));
    setup(request);
    fireEvent.click(button("Rear"));
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(button("Enable camera"));
    expect(await screen.findByRole("alert")).toHaveTextContent("No rear camera");
    expect(request).toHaveBeenCalledWith({
      audio: false,
      video: expect.objectContaining({ facingMode: { exact: "environment" } })
    });
    fireEvent.click(button("Front"));
    expect(button("Enable camera")).toBeEnabled();
  });

  it("releases a stream granted after cancelling the permission prompt", async () => {
    let grant!: (value: unknown) => void;
    setup(
      () =>
        new Promise((resolve) => {
          grant = resolve;
        })
    );
    fireEvent.click(button("Enable camera"));
    fireEvent.click(button("Cancel"));
    const stop = vi.fn();
    await act(async () => grant({ getTracks: () => [{ stop }] }));
    expect(stop).toHaveBeenCalledOnce();
    expect(button("Enable camera")).toBeEnabled();
  });

  it("shuts down when a granted camera never supplies its first frame", async () => {
    vi.useFakeTimers();
    const track = { stop: vi.fn() };
    const tracks = () => [track];
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => new Promise(() => {}));
    setup(async () => ({ getTracks: tracks, getVideoTracks: tracks }));
    await act(async () => {
      fireEvent.click(button("Enable camera"));
    });
    act(() => {
      vi.advanceTimersByTime(9000);
    });
    expect(track.stop).toHaveBeenCalledOnce();
    expect(screen.getByRole("alert")).toHaveTextContent("stopped sending frames");
  });
});

function replay() {
  const clip: Clip = {
    url: "blob:test",
    extension: "webm",
    duration: 4100,
    videoOnly: false,
    efforts: [0, 2100].map((start) => ({
      start,
      end: start + 1900,
      findings: [{ positive: true, cue: "Reach", time: start + 1200 }]
    })),
    frames: [0, 80, 160, 280, 3300].map((time) => ({
      time,
      pose:
        time === 80
          ? null
          : {
              time,
              hip: 48,
              knee: 22,
              lean: 28,
              elbow: 30,
              step: 0,
              tilt: 0,
              reach: 0,
              points: [
                [0.5, 0.3],
                [0.5, 0.6]
              ]
            }
    }))
  };
  const { container } = render(<FormReplay movement={lessons[0]} clip={clip} onRetake={vi.fn()} />);
  const video = container.querySelector("video")!;
  const slider = screen.getByRole("slider");
  vi.spyOn(video, "pause").mockImplementation(() => {});
  vi.spyOn(video, "play").mockResolvedValue();
  return { video, slider };
}

describe("Form replay", () => {
  it("compares study poses without losing the clip position or selected effort", () => {
    const { video } = replay();
    fireEvent.click(button("Rep 2"));
    fireEvent.click(button("Compare with example"));
    expect(video.pause).toHaveBeenCalled();
    expect(screen.getByRole("img")).toHaveAccessibleName("Kettlebell swing · Backswing");
    fireEvent.click(button("Float"));
    expect(screen.getByRole("img")).toHaveAccessibleName("Kettlebell swing · Float");
    expect(video.currentTime).toBeCloseTo(3.3);
    fireEvent.click(button("Return to review"));
    expect(button("Rep 2")).toHaveAttribute("aria-pressed", "true");
  });

  it("steps through actual samples with the keyboard and never draws through a tracking loss", () => {
    const { slider, video } = replay();
    const trace = () => document.querySelector(".review-trace");
    expect(trace()).toBeInTheDocument();
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(video.currentTime).toBeCloseTo(0.08);
    expect(trace()).not.toBeInTheDocument();
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(video.currentTime).toBeCloseTo(0.16);
    expect(trace()).toBeInTheDocument();
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(trace()).not.toBeInTheDocument();
    fireEvent.change(slider, { target: { value: "1200" } });
    expect(trace()).not.toBeInTheDocument();
  });

  it("loops the selected rep and returns to full-clip review when scrubbed outside it", () => {
    const { video, slider } = replay();
    fireEvent.click(button("Rep 2"));
    expect(video.currentTime).toBeCloseTo(3.3);
    const loop = button("Loop selected effort");
    fireEvent.click(loop);
    expect(video.currentTime).toBeCloseTo(2.1);
    expect(video.play).toHaveBeenCalledOnce();
    expect(loop).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(slider, { target: { value: "250" } });
    fireEvent.seeked(video);
    expect(loop).toHaveAttribute("aria-pressed", "false");
    expect(button("Rep 1")).toHaveAttribute("aria-pressed", "true");
  });
});
