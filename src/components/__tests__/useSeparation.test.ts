import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSeparation } from "../useSeparation";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mount(reduce = false) {
  let now = 0;
  let next = 0;
  const frames = new Map<number, FrameRequestCallback>();
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("matchMedia", () => ({ matches: reduce }));
  vi.stubGlobal("requestAnimationFrame", (action: FrameRequestCallback) => {
    frames.set(++next, action);
    return next;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  function advance(ms: number) {
    now += ms;
    const callbacks = [...frames.values()];
    frames.clear();
    act(() => callbacks.forEach((callback) => callback(now)));
  }
  const hook = renderHook(() => useSeparation(0.7, "arms"));
  return { ...hook, advance, frames };
}

it("compares two regions through the intact pose and restores the chosen distance", () => {
  const { result, advance } = mount();
  act(() => result.current.moveTo("legs"));
  advance(122.5);
  expect(result.current).toMatchObject({ region: "arms", targetRegion: "legs", spread: 0.35 });
  advance(122.5);
  expect(result.current).toMatchObject({ region: "legs", spread: 0 });
  advance(245);
  expect(result.current.spread).toBe(0.7);
  act(() => result.current.toggle());
  advance(360);
  expect(result.current.spread).toBe(0);
  act(() => result.current.toggle());
  advance(360);
  expect(result.current.spread).toBe(0.7);
});

it("lets the slider take over immediately and cancels pending transitions on exit", () => {
  const { result, advance, frames, unmount } = mount();
  act(() => result.current.enter());
  advance(180);
  expect(result.current.spread).toBe(0.35);
  act(() => result.current.change(0.84));
  advance(500);
  expect(result.current.spread).toBe(0.84);
  act(() => result.current.moveTo("hips"));
  advance(100);
  act(() => result.current.finish());
  expect(result.current).toMatchObject({ spread: 0.84, region: "hips" });
  expect(frames.size).toBe(0);
  act(() => result.current.toggle());
  unmount();
  expect(frames.size).toBe(0);
});

it("skips all automatic travel for reduced motion", () => {
  const { result, frames } = mount(true);
  act(() => result.current.enter());
  act(() => result.current.toggle());
  expect(result.current.spread).toBe(0);
  act(() => result.current.moveTo("torso"));
  expect(result.current).toMatchObject({ region: "torso", spread: 0.7 });
  expect(frames.size).toBe(0);
});
