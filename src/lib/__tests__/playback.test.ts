import { act, cleanup, renderHook } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { usePlayback } from "../../components/usePlayback";
import { playback } from "../playback";
import { lessons } from "../movements";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each(lessons)("keeps $id phase reversals continuous and inside the selected cue", ({ steps }) => {
  for (const [i, [first]] of steps.entries()) {
    const end = steps[i + 1]?.[0] ?? 1;
    const length = end - first;
    const sample = playback(first, end, first, true);
    const epsilon = 0.00001;
    for (const turn of [1, 2]) {
      const before = sample((turn - epsilon) * length);
      const reversal = sample(turn * length);
      const after = sample((turn + epsilon) * length);
      expect(reversal.time).toBeGreaterThanOrEqual(first);
      expect(reversal.time).toBeLessThan(end);
      expect(reversal.time).toBeCloseTo(turn === 1 ? end : first, 12);
      expect(after.reverse).toBe(!before.reverse);
      expect(before.time).toBeCloseTo(after.time, 12);
      // The approach to rest is quadratic in the remaining interval.
      expect(Math.abs(reversal.time - before.time)).toBeLessThan(3 * length * epsilon ** 2);
    }
    const returning = sample(1.35 * length);
    const resume = playback(first, end, returning.time, true, returning.reverse);
    expect(resume(0.12 * length).time).toBeCloseTo(sample(1.47 * length).time, 12);
  }
});

// Simulate arbitrary display refresh intervals and explicit user input
// between frames without waiting on a real browser clock.
function player(loop: boolean) {
  let now = 100;
  let id = 0;
  const pending = new Map<number, FrameRequestCallback>();
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    pending.set(++id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => pending.delete(id));
  const { result, unmount } = renderHook(() => {
    const [time, setTime] = useState(0.25);
    const [playing, setPlaying] = useState(true);
    const [speed, setSpeed] = useState(1);
    const seek = usePlayback({
      first: 0,
      end: loop ? 0.5 : 1,
      loop,
      seconds: 2,
      time,
      playing,
      speed,
      setTime,
      setPlaying
    });
    return { time, playing, setPlaying, setSpeed, seek };
  });
  function wait(ms: number) {
    now += ms;
  }
  function frame(ms: number) {
    wait(ms);
    expect(pending.size).toBe(1);
    const [callback] = pending.values();
    pending.clear();
    act(() => callback(now));
    return result.current.time;
  }
  return { frame, wait, pending, result, unmount };
}

it("keeps the return direction through pause and speed changes until a manual seek", () => {
  const { frame, wait, pending, result } = player(true);
  expect(frame(750)).toBeCloseTo(0.25 * (1 - Math.cos(1.25 * Math.PI)), 12);
  act(() => result.current.setPlaying(false));
  expect(pending.size).toBe(0);
  wait(9000);
  act(() => {
    result.current.setSpeed(0.5);
    result.current.setPlaying(true);
  });
  expect(frame(500)).toBeCloseTo(0.25, 12);
  wait(100);
  act(() => result.current.setSpeed(0.25));
  expect(frame(200)).toBeCloseTo(0.25 * (1 - Math.cos(1.6 * Math.PI)), 12);
  act(() => result.current.seek(0.25));
  expect(result.current.playing).toBe(false);
  act(() => result.current.setPlaying(true));
  expect(frame(200)).toBeGreaterThan(0.25);
});

it("keeps elapsed time through missed frames and releases the clock when hidden", () => {
  const { frame, pending, result, unmount } = player(false);
  expect(frame(16)).toBeCloseTo(0.258, 12);
  expect(frame(84)).toBeCloseTo(0.3, 12);
  expect(frame(7600)).toBeCloseTo(0.1, 12);
  vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(result.current.playing).toBe(false);
  expect(pending.size).toBe(0);
  unmount();
  expect(pending.size).toBe(0);
});
