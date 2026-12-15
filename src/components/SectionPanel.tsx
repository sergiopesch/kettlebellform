import {
  useCallback,
  useLayoutEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent
} from "react";
import { Box, ChevronDown, Crosshair, Focus, Minus, Plus, RotateCcw, ScanLine, Slice } from "lucide-react";
import { anatomyLabel } from "../lib/anatomyLabels";
import { paintSection, type SectionMap } from "../lib/paintSection";
import { segmentFamilies } from "../lib/segmentFamilies";
import {
  limitOffset,
  origin,
  planes,
  sites,
  type SectionFrame,
  type SectionSettings,
  type Site
} from "../lib/sectionStudy";
import "./SectionPanel.css";

export type SectionHandle = { draw: (frame: SectionFrame) => void };
type Props = {
  ref: Ref<SectionHandle>;
  settings: SectionSettings;
  change: (next: SectionSettings) => void;
  inspect: (name: string) => void;
  pause: () => void;
};
const zooms = [0.5, 1, 1.5, 2, 3];
const axes = ["y", "x", "z"] as const;
export function SectionPanel({ ref, settings: s, change, inspect, pause }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<SectionFrame | null>(null);
  const map = useRef<SectionMap | null>(null);
  const [names, setNames] = useState<string[]>([]);
  const [model, setModel] = useState(false);
  const gesture = useRef<{ id: number; source: SectionMap; selected?: string } | null>(null);
  const draw = useCallback((frame: SectionFrame) => {
    last.current = frame;
    const el = canvas.current;
    if (!el || !el.clientWidth || !el.clientHeight) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(dpr * el.clientWidth),
      height = Math.round(dpr * el.clientHeight);
    if (el.width !== width) el.width = width;
    if (el.height !== height) el.height = height;
    const painted = paintSection(el, frame, dpr);
    map.current = painted;
    const list = painted.parts.map((p) => p.name).sort();
    setNames((old) => (old.length === list.length && old.every((name, i) => list[i] === name) ? old : list));
  }, []);
  useImperativeHandle(ref, () => ({ draw }), [draw]);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => {
      if (last.current) draw(last.current);
    });
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, [draw]);
  const patch = (partial: Partial<SectionSettings>) => change({ ...s, ...partial });
  const recenter = (partial: Partial<SectionSettings>) =>
    patch({ offset: origin, selected: undefined, track: undefined, scale: 1, tissue: "all", ...partial });
  function locate(e: PointerEvent<HTMLCanvasElement>) {
    const el = e.currentTarget;
    const box = el.getBoundingClientRect();
    const x = ((e.clientX - box.left) * el.width) / box.width,
      y = ((e.clientY - box.top) * el.height) / box.height;
    if (e.type === "pointerdown" && e.button === 0 && map.current && !gesture.current) {
      pause();
      el.setPointerCapture(e.pointerId);
      const hits = map.current.hits(x, y);
      const first = hits.findIndex((p) => p.name === s.selected) + 1;
      gesture.current = {
        id: e.pointerId,
        source: map.current,
        selected: hits.length ? hits[first % hits.length].name : undefined
      };
    }
    const drag = gesture.current;
    if (drag?.id === e.pointerId) patch({ offset: drag.source.pick(x, y), selected: drag.selected });
  }
  const { axis, side, cut, selected, track, tissue, scale } = s;
  const { color, travel } = planes[axis];
  function nudge(e: KeyboardEvent<HTMLCanvasElement>) {
    if (e.key === "Home") {
      e.preventDefault();
      patch({ offset: origin });
      return;
    }
    const { u, v } = planes[axis];
    const horizontal = axis === "x" ? -1 : 1;
    const step = e.shiftKey ? 10 : 1;
    const dx = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const dy = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
    if (dx || dy) {
      e.preventDefault();
      patch({
        offset: {
          ...s.offset,
          [u]: limitOffset(s.offset[u] + dx * step * horizontal),
          [v]: limitOffset(s.offset[v] + dy * step)
        }
      });
    }
  }
  const depth = s.offset[axis];
  const zoom = zooms.indexOf(scale);
  const family = selected && segmentFamilies(selected).find((f) => f.relation === "member")?.label;
  const chosen = selected && names.includes(selected);
  const target = track ? anatomyLabel(track) : sites[s.site];
  return (
    <section
      className="section-panel"
      aria-label="Anatomical section"
      style={{ "--plane": color } as CSSProperties}
      data-model={model}
    >
      <div className="section-tools">
        <label className="section-site" title={target}>
          <Crosshair />
          <span>{target}</span>
          <ChevronDown />
          <select
            aria-label="Section landmark"
            value={track ? "tracked" : s.site}
            onChange={(e) => recenter({ site: e.target.value as Site })}
          >
            {track && (
              <option value="tracked" disabled>
                {target}
              </option>
            )}
            {Object.entries(sites).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {!track && s.site !== "trunk" && (
          <button
            aria-label="Switch section side"
            title="Switch side"
            onClick={() => recenter({ side: side === "R" ? "L" : "R" })}
          >
            {side === "R" ? "Right" : "Left"}
          </button>
        )}
        <label className="section-filter">
          {tissue === "all" ? "All tissues" : tissue === "bones" ? "Skeleton" : "Muscles"}
          <ChevronDown />
          <select
            aria-label="Section tissues"
            value={tissue}
            onChange={(e) =>
              patch({ tissue: e.target.value as SectionSettings["tissue"], selected: undefined })
            }
          >
            <option value="all">All tissues</option>
            <option value="bones">Skeleton &amp; joints</option>
            <option value="muscles">Muscles</option>
          </select>
        </label>
        <button aria-label="Reset section" title="Reset section" onClick={() => recenter({ cut: "none" })}>
          <RotateCcw />
        </button>
        <button
          className="section-swap"
          aria-label={model ? "Show section map" : "Show 3D model"}
          onClick={() => setModel(!model)}
        >
          {model ? <ScanLine /> : <Box />}
          {model ? "Map" : "3D"}
        </button>
      </div>
      <div className="section-planes">
        {axes.map((a) => (
          <button
            key={a}
            aria-pressed={axis === a}
            onClick={() => patch({ axis: a })}
            style={{ "--ink": planes[a].color } as CSSProperties}
          >
            <i />
            {planes[a].label}
          </button>
        ))}
      </div>
      <div className="section-map">
        <canvas
          aria-label="Section map"
          tabIndex={0}
          onKeyDown={nudge}
          aria-description="Arrow keys move the crosshair one model millimetre. Hold Shift for ten. Home centres it. Choose a structure in the list below."
          ref={canvas}
          onPointerDown={locate}
          onPointerMove={locate}
          onLostPointerCapture={(e) => {
            if (gesture.current?.id === e.pointerId) gesture.current = null;
          }}
        />
        <div className="section-detail">
          <button
            aria-label="Zoom section out"
            disabled={!zoom}
            onClick={() => patch({ scale: zooms[zoom - 1] })}
          >
            <Minus />
          </button>
          <output>{scale}×</output>
          <button
            aria-label="Zoom section in"
            disabled={zoom === zooms.length - 1}
            onClick={() => patch({ scale: zooms[zoom + 1] })}
          >
            <Plus />
          </button>
        </div>
      </div>
      <div className="section-depth">
        <label title="Slide the plane through the model">
          {travel[0]}
          <input
            aria-label="Section depth"
            type="range"
            min="-350"
            max="350"
            step="1"
            value={depth}
            aria-valuetext={depth + " mm"}
            onChange={(e) => patch({ offset: { ...s.offset, [axis]: +e.target.value } })}
          />
          {travel[1]}
        </label>
        <button onClick={() => patch({ offset: origin })} title="Centre cursor" aria-label="Centre cursor">
          {depth > 0 ? "+" : ""}
          {depth} mm
        </button>
        <label className="section-cut" data-active={cut !== "none"}>
          <Slice />
          {cut === "none" ? "Cut 3D" : cut === "near" ? travel[0] + " cut" : travel[1] + " cut"}
          <ChevronDown />
          <select
            aria-label="3D cut"
            value={cut}
            onChange={(e) => patch({ cut: e.target.value as SectionSettings["cut"] })}
          >
            <option value="none">Whole model</option>
            <option value="near">Remove {{ y: "lower", x: "right", z: "back" }[axis]} half</option>
            <option value="far">Remove {{ y: "upper", x: "left", z: "front" }[axis]} half</option>
          </select>
        </label>
      </div>
      <div className="section-pick">
        <label title={selected || "Select a structure"}>
          <span>{selected ? anatomyLabel(selected) : "Tap a structure"}</span>
          <small>{selected && !chosen ? "Outside section" : family || names.length + " in view"}</small>
          <ChevronDown />
          <select
            aria-label="Section structure"
            value={selected ?? ""}
            onFocus={pause}
            onChange={(e) => patch({ selected: e.target.value || undefined })}
          >
            <option value="">Select a structure</option>
            {selected && !chosen && (
              <option disabled value={selected}>
                {anatomyLabel(selected)}
              </option>
            )}
            {names.map((name) => (
              <option key={name} value={name}>
                {anatomyLabel(name)}
              </option>
            ))}
          </select>
        </label>
        {selected && (
          <>
            <button
              aria-label="Follow structure"
              aria-pressed={track === selected}
              title={track === selected ? "Return to landmark" : "Centre on this structure"}
              onClick={() => patch({ track: track === selected ? undefined : selected, offset: origin })}
            >
              <Focus />
            </button>
            <button onClick={() => inspect(selected)}>Inspect</button>
          </>
        )}
      </div>
    </section>
  );
}
