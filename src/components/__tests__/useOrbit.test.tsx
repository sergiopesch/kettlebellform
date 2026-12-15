import { useRef } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { home, studyFraming, type View } from "../../lib/studyLink";
import { useOrbit } from "../useOrbit";

afterEach(cleanup);

const initial = { ...home, zoom: 2, panX: -0.1, panY: 0.15, focus: { part: "Patella · Left" } };

function mount(width = 960, height = 600, overhead = false) {
  const tap = vi.fn();
  function Probe() {
    const ref = useRef<HTMLCanvasElement>(null);
    const orbit = useOrbit(initial, 8, overhead, ref);
    return (
      <canvas
        ref={ref}
        data-view={JSON.stringify(orbit.view)}
        data-dragging={orbit.dragging}
        onPointerDown={orbit.down}
        onPointerMove={orbit.move}
        onPointerUp={(e) => {
          if (orbit.end(e)) tap();
        }}
        onPointerCancel={orbit.end}
        onLostPointerCapture={orbit.end}
        onContextMenu={orbit.contextMenu}
        onKeyDown={orbit.key}
      />
    );
  }
  const { container, unmount } = render(<Probe />);
  const canvas = container.querySelector("canvas")!;
  // The surface can start anywhere in a scrollable page.
  const rect = new DOMRect(-20, 90, width, height);
  canvas.getBoundingClientRect = () => rect;
  canvas.setPointerCapture = vi.fn();
  const view = (): View => JSON.parse(canvas.dataset.view!);
  function world(x: number, y: number) {
    const v = view();
    const frame = studyFraming(overhead, width, height);
    const scale = frame.span / (height * v.zoom);
    return [
      (v.panX ?? 0) + (x - rect.left - width * frame.x) * scale,
      (v.panY ?? 0) - (y - rect.top - height * frame.y) * scale
    ];
  }
  return { canvas, view, world, tap, unmount };
}

const touch = (pointerId: number, clientX: number, clientY: number) => ({
  pointerId,
  clientX,
  clientY,
  pointerType: "touch"
});

it.each([
  [360, 500, false],
  [960, 600, true]
] as const)("keeps the same point under a shifting pinch at %i × %i", (width, height, overhead) => {
  const { canvas, view, world, tap } = mount(width, height, overhead);
  const before = world(120, 210);
  fireEvent.pointerDown(canvas, touch(1, 80, 210));
  fireEvent.pointerDown(canvas, touch(2, 160, 210));
  fireEvent.pointerMove(canvas, touch(1, 70, 230));
  fireEvent.pointerMove(canvas, touch(2, 230, 230));
  expect(view()).toMatchObject({ zoom: 4, focus: initial.focus });
  world(150, 230).forEach((v, i) => expect(v).toBeCloseTo(before[i], 9));
  fireEvent.pointerUp(canvas, touch(2, 230, 230));
  const pinched = view();
  fireEvent.pointerMove(canvas, touch(1, 70, 230));
  expect(view()).toEqual(pinched);
  fireEvent.pointerMove(canvas, touch(1, 92, 230));
  expect(view().yaw).toBeLessThan(pinched.yaw);
  expect(view().zoom).toBe(4);
  fireEvent.pointerUp(canvas, touch(1, 92, 230));
  expect(tap).not.toHaveBeenCalled();
  expect(canvas.dataset.dragging).toBe("false");
});

it("anchors wheel and trackpad zoom at the pointer and removes the native listener on unmount", () => {
  const { canvas, view, world, unmount } = mount();
  const p = { clientX: 625, clientY: 225 };
  const before = world(625, 225);
  expect(fireEvent.wheel(canvas, { ...p, deltaY: -100 })).toBe(false);
  expect(view().zoom).toBeGreaterThan(2);
  fireEvent.wheel(canvas, { ...p, deltaY: -500, ctrlKey: true });
  expect(view().zoom).toBe(8);
  world(625, 225).forEach((v, i) => expect(v).toBeCloseTo(before[i], 9));
  fireEvent.wheel(canvas, { ...p, deltaY: 100, deltaMode: 1 });
  expect(view().zoom).toBe(0.75);
  world(625, 225).forEach((v, i) => expect(v).toBeCloseTo(before[i], 9));
  unmount();
  expect(fireEvent.wheel(canvas, { ...p, deltaY: 1 })).toBe(true);
});

it("pans by mouse or keyboard without rotating, then resets all offsets", () => {
  const { canvas, view, tap } = mount();
  for (const modifier of [{ button: 2 }, { shiftKey: true }]) {
    const start = view();
    fireEvent.pointerDown(canvas, { ...modifier, clientX: 230, clientY: 260 });
    fireEvent.pointerMove(canvas, { clientX: 260, clientY: 225 });
    fireEvent.pointerUp(canvas, { clientX: 260, clientY: 225 });
    expect(view().panX).toBeLessThan(start.panX!);
    expect(view().panY).toBeLessThan(start.panY!);
    expect(view().yaw).toBe(start.yaw);
  }
  expect(tap).not.toHaveBeenCalled();
  expect(fireEvent.contextMenu(canvas)).toBe(false);
  const before = view();
  fireEvent.keyDown(canvas, { key: "ArrowLeft", shiftKey: true });
  expect(view().panX).toBeGreaterThan(before.panX!);
  expect(view().yaw).toBe(initial.yaw);
  const panned = view();
  fireEvent.keyDown(canvas, { key: "+" });
  expect(view()).toMatchObject({ panX: panned.panX, panY: panned.panY });
  expect(view().zoom).toBeGreaterThan(initial.zoom);
  fireEvent.keyDown(canvas, { key: "Home" });
  expect(view()).toEqual(home);
});

it("only picks on a single short tap, even after cancelled gestures or lost capture", () => {
  const { canvas, tap } = mount();
  const first = touch(1, 80, 210);
  const second = touch(2, 160, 210);
  fireEvent.pointerDown(canvas, first);
  fireEvent.pointerDown(canvas, second);
  fireEvent.pointerCancel(canvas, first);
  fireEvent.pointerUp(canvas, second);
  fireEvent.pointerDown(canvas, first);
  fireEvent.lostPointerCapture(canvas, first);
  fireEvent.pointerUp(canvas, first);
  expect(tap).not.toHaveBeenCalled();
  fireEvent.pointerDown(canvas, first);
  fireEvent.pointerUp(canvas, touch(1, 81, 210));
  expect(tap).toHaveBeenCalledOnce();
});
