import {
  Suspense,
  lazy,
  memo,
  useMemo,
  useEffect,
  useRef,
  useState,
  useLayoutEffect,
  useCallback,
  type ComponentType
} from "react";
import {
  ArrowUpRight,
  BicepsFlexed,
  Bone,
  Box,
  Camera,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  LayoutGrid,
  GalleryHorizontal,
  Download,
  Film,
  Focus,
  Layers,
  Maximize,
  Minimize,
  Microscope,
  Minus,
  ZoomIn,
  ZoomOut,
  Pause,
  Play,
  Plus,
  Rotate3d,
  RotateCcw,
  Repeat1,
  Columns2,
  Link2,
  GripVertical,
  Route,
  ScanLine,
  Slice,
  UserRound,
  X
} from "lucide-react";
import { lessons, teachingPins, stepAt, type Movement } from "../lib/movements";
import type { AtlasPart, AtlasSelection } from "../lib/atlas";
import type { createStage } from "../lib/athleteScene";
import { BendChart, Library, Sequence } from "./StudyPanels";
import { cover, pad, paintBend, study as phaseImage } from "./studyDisplay";
import {
  dissectionAt,
  jointStudies,
  muscleGroups,
  specimenKey,
  specimens,
  specimenYaw
} from "../lib/studyFocus";
import { usePlayback } from "./usePlayback";
import { ExplodeControls } from "./ExplodeControls";
import { positionCallout, regionPins } from "./modelCallouts";
import { useSeparation } from "./useSeparation";
import { useOrbit } from "./useOrbit";
import { anatomyLabel } from "../lib/anatomyLabels";
import { home, views, readStudy, studyLink } from "../lib/studyLink";
import { AtlasFinder } from "./AtlasFinder";
import { initialSection, origin } from "../lib/sectionStudy";
import "./MovementLab.css";
import { SectionPanel, type SectionHandle } from "./SectionPanel";

const Finder = memo(AtlasFinder);
const StructureStudy = lazy(() => import("./StructureStudy").then((m) => ({ default: m.StructureStudy })));
const layers = [
  ["athlete", "Body", UserRound],
  ["muscles", "Muscles", BicepsFlexed],
  ["skeleton", "Bones", Bone],
  ["dissect", "Dissect", Microscope],
  ["peel", "Peel", Columns2],
  ["explode", "Explode", Layers]
] as const;
type Mode = (typeof layers)[number][0];
type Stage = ReturnType<typeof createStage>;
type Props = {
  Recorder?: ComponentType<{ movement: Movement; onClose: () => void }>;
  openSwing?: () => void;
};

export function MovementLab({ Recorder, openSwing }: Props) {
  const [initial] = useState(() => readStudy(location.search));
  const [index, setIndex] = useState(initial.index);
  const movement = lessons[index];
  const [time, setTime] = useState<number>(initial.time);
  const [loop, setLoop] = useState(false);
  const [slicing, setSlicing] = useState(initial.layer === "slice");
  const [slice, setSlice] = useState(initial.section);
  const sectionView = useRef<SectionHandle>(null);
  const [cut, setCut] = useState(initial.cut);
  const [manualLink, setManualLink] = useState("");
  const [shared, setShared] = useState("");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.5);
  const [mode, setMode] = useState<Mode>(() => layers.find(([id]) => id === initial.layer)?.[0] ?? "muscles");
  const [left, setLeft] = useState(initial.left);
  const [pairOnly, setPairOnly] = useState(initial.pairOnly);
  const [specimen, setSpecimen] = useState(() => specimenKey(initial.specimen));
  const separation = useSeparation(initial.spread, initial.region);
  const { spread, region } = separation;
  const animating =
    playing || (mode === "explode" && (spread !== separation.target || region !== separation.targetRegion));
  const [trail, setTrail] = useState(initial.trail);
  const [pins, setPins] = useState(initial.pins);

  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const [catalog, setCatalog] = useState<AtlasPart[]>([]);
  const [selection, setSelection] = useState<AtlasSelection | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const overhead = movement.id === "press" || movement.id === "push";
  const orbit = useOrbit(initial.view, 48, overhead, canvas);
  const { view, setView, zoom } = orbit;
  const [download, setDownload] = useState("");
  const [record, setRecord] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const stage = useRef<Stage | null>(null);
  const workspace = useRef<HTMLElement>(null);
  const info = useRef<HTMLDialogElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const sequence = useRef<HTMLDialogElement>(null);
  const chart = useRef<HTMLButtonElement>(null);
  const restorePart = useRef(initial.part);
  const guide = useRef<SVGSVGElement>(null);
  const pinRefs = useRef<(HTMLLabelElement | null)[]>([]);
  const phase = stepAt(movement, time);
  const ready = status === "ready";

  const phaseIndex = movement.steps.findIndex((step) => step === phase);
  const visibleSlice = ready && slicing ? slice : undefined;
  const active = slicing
    ? "muscles"
    : mode === "dissect"
      ? selection?.kind === "bones"
        ? "skeleton"
        : "muscles"
      : mode === "peel" || mode === "explode"
        ? "muscles"
        : mode;
  const focus = view.focus;
  const follow = useMemo(() => {
    if (!focus) return;
    if ("part" in focus) return focus.part;
    const pair = dissectionAt(movement, focus.phase, focus.group, focus.left ? "Left" : "Right", true);
    return { ...pair, pairOnly: focus.isolated };
  }, [movement, focus]);
  const focusedPair = focus && "group" in focus && focus.group === specimen ? focus : undefined;
  const close = view.zoom > 1.3 && focusedPair !== undefined;
  const isolatePair = pairOnly && close;
  const studyPhase = close ? focusedPair.phase : phaseIndex;
  const study = useMemo(() => {
    if (slicing || mode !== "dissect" || selection || !ready) return;
    const pair = dissectionAt(
      movement,
      studyPhase,
      specimen,
      left ? "Left" : "Right",
      close || specimen === "cruciate"
    );
    return isolatePair ? { ...pair, pairOnly: true } : pair;
  }, [slicing, mode, selection, ready, movement, studyPhase, specimen, isolatePair, left, close]);
  const magnified = view.zoom > 1.3;
  const labels = useMemo(() => {
    if (mode === "explode") {
      if (region !== "all") {
        const parts = regionPins[region];
        return focusedPair?.left
          ? parts.map((part) => ({ ...part, name: part.name.replace(/ · Right$/, " · Left") }))
          : parts;
      }
    }
    if (study) return study.structures;
    if (magnified && follow) {
      if (typeof follow !== "string" && active === "muscles") return follow.structures;
      if (
        typeof follow === "string" &&
        (active === "muscles" || catalog.some((p) => p.name === follow && p.kind === "bones"))
      ) {
        return [{ name: follow, label: anatomyLabel(follow).split(" · ")[0] }];
      }
    }
    return teachingPins(movement, phaseIndex, active === "skeleton");
  }, [movement, phaseIndex, active, study, mode, region, focusedPair, follow, magnified, catalog]);
  const closePair = !!study && close;
  const showPins =
    !slicing && pins && !trail && mode !== "peel" && ready && !selection && active !== "athlete";
  const savedView = useRef<{ mode: Mode; view: typeof home; slicing: boolean } | null>(null);
  const clear = useCallback(() => {
    if (!selection) return;
    const before = savedView.current;
    savedView.current = null;
    setSelection(null);
    if (before) {
      setMode(before.mode);
      setSlicing(before.slicing);
      if (selection.isolated) setView(before.view);
    } else if (selection.isolated) setView(home);
  }, [setView, selection]);
  const changeLayer = (layer: Mode) => {
    // A layer is a visibility choice. Keep the tracking point, angle,
    // magnification, pan, playhead and previous dissection intact.
    if (mode !== layer) {
      if (layer === "explode") separation.enter();
      else if (mode === "explode") separation.finish();
    }
    savedView.current = null;
    setSelection(null);
    setMode(layer);
  };
  const resetView = () => {
    changeLayer(mode);
    setPairOnly(false);
    setView(home);
  };
  const choose = useCallback(
    (part: AtlasPart, isolated = true) => {
      setPlaying(false);
      setTrail(false);
      const ligament = part.name.includes("cruciate ligament");
      savedView.current ??= { mode, view, slicing };
      setSlicing(false);
      setSelection({
        ...part,
        isolated,
        hideBones: isolated && part.kind === "muscles" && selection?.hideBones
      });
      if (isolated) {
        if (mode !== "dissect") setMode(part.kind === "bones" ? "skeleton" : "muscles");
        setView({
          yaw: ligament ? (part.name.endsWith("Left") ? 1.4 : -1.4) : specimenYaw(part.name),
          pitch: ligament ? 0.8 : 0.09,
          zoom: stage.current?.zoomFor(part.name) ?? 2.45,
          focus: { part: part.name }
        });
      } else if (selection?.isolated) {
        setMode(savedView.current.mode);
        setView(savedView.current.view);
      }
    },
    [mode, slicing, selection?.hideBones, selection?.isolated, setView, view]
  );
  const pick = useCallback(
    (next: number) => {
      const i = (next + lessons.length) % lessons.length;
      restorePart.current = null;
      savedView.current = null;
      setPlaying(false);
      setIndex(i);
      setSlice(initialSection(lessons[i].id));
      setPairOnly(false);
      setLoop(false);
      setTime(lessons[i].cover);
      setView(home);
      setSelection(null);
      setDownload("");
      setManualLink("");
      if (Recorder) {
        const url = new URL("/", location.href);
        url.searchParams.set("exercise", lessons[i].id);

        history.replaceState(history.state, "", url);
      }
    },
    [Recorder, setView]
  );
  useEffect(() => {
    const el = canvas.current!;
    let alive = true;
    const fail = () => {
      if (alive) {
        setSlicing(false);
        setStatus("fallback");
        setPlaying(false);
      }
    };
    el.addEventListener("webglcontextlost", fail);
    if (typeof WebGL2RenderingContext === "undefined") fail();
    else
      import("../lib/athleteScene")
        .then(async ({ loadAthlete, createStage }) => {
          if (!alive) return;
          const data = await loadAthlete(true);
          if (!alive) return;
          if (!data.atlas) return fail();
          stage.current = createStage(el, data, false);
          const parts = [...data.atlas.catalog, ...data.atlas.supplemental];
          const known = (name?: string) => (parts.some((p) => p.name === name) ? name : undefined);
          setSlice((s) => ({ ...s, track: known(s.track), selected: known(s.selected) }));
          const part = parts.find((p) => p.name === restorePart.current);
          if (part && initial.layer !== "slice")
            setSelection({ ...part, isolated: initial.isolated, hideBones: initial.hideBones });
          const focus = initial.view.focus;
          if (focus && "part" in focus && !known(focus.part)) setView(home);
          setCatalog(parts);
          setStatus("ready");
        })
        .catch(fail);
    return () => {
      alive = false;
      el.removeEventListener("webglcontextlost", fail);
      stage.current?.dispose();
      stage.current = null;
    };
  }, [initial, setView]);
  const [layout, setLayout] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(() => setLayout((n) => n + 1));
    observer.observe(canvas.current!);
    const resized = () => setExpanded(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", resized);
    return () => {
      observer.disconnect();
      document.removeEventListener("fullscreenchange", resized);
    };
  }, []);
  useLayoutEffect(() => {
    const api = stage.current;
    if (!ready || !api) return;
    api.update({
      movement,
      progress: time,
      mode: active,
      study,
      follow,
      area: region,
      slice: visibleSlice,
      selection: visibleSlice ? null : selection,
      playing: animating,
      separation: !visibleSlice && mode === "explode" ? spread : 0,
      cut: !visibleSlice && mode === "peel" ? cut : undefined,
      example: true,
      layers: { body: true, muscles: false, skeleton: false, trail: !visibleSlice && trail }
    });
    const section = visibleSlice && api.sectionFrame();
    if (section) sectionView.current?.draw(section);
  }, [
    visibleSlice,
    ready,
    movement,
    time,
    active,
    study,
    follow,
    region,
    selection,
    animating,
    mode,
    spread,
    cut,
    trail
  ]);

  // An orbit, pan or resize only changes the projection. No need to solve
  // the rig, recompute tissue corrections or dirty the shadow map again.
  useLayoutEffect(() => {
    const api = stage.current;
    if (!ready || !api) return;
    api.view(view.yaw, view.pitch, view.zoom, view.panX, view.panY);
    if (!slicing && !selection && (chart.current || trail)) {
      const data = api.jointGuide();
      const series = api.jointSeries();
      if (data && series && chart.current) paintBend(chart.current, series, time, data.joint, data.angle);
      if (data && guide.current && trail) {
        const { points, angle, joint } = data;
        const svg = guide.current;
        svg.querySelector("polyline")!.setAttribute("points", points.map((p) => p.join(",")).join(" "));
        svg.querySelectorAll("circle").forEach((circle, i) => {
          circle.setAttribute("cx", String(points[i][0]));
          circle.setAttribute("cy", String(points[i][1]));
        });
        const text = svg.querySelector("text")!;
        const [x, y] = points[1];
        text.setAttribute("x", String(Math.max(55, Math.min(svg.clientWidth - 70, x - 76))));
        text.setAttribute("y", String(Math.max(42, Math.min(svg.clientHeight - 30, y + 20))));
        const side = study?.joint ? study.joint.side + " " : "";
        text.textContent = side + joint + " " + angle + "°";
      }
    }
    if (animating) api.present();
    if (showPins && !closePair) {
      const { clientWidth, clientHeight } = canvas.current!;
      for (const [i, key] of labels.entries()) {
        const el = pinRefs.current[i];
        if (!key || !el) continue;
        const pos = api.project(key.name, mode === "explode");
        el.hidden = !pos;
        if (pos) positionCallout(el, pos, pos.origin ?? pos, i === 0, clientWidth, clientHeight);
      }
    }
  }, [
    movement,
    slicing,
    visibleSlice,
    labels,
    ready,
    view,
    active,
    study,
    follow,
    region,
    mode,
    selection,
    spread,
    cut,
    time,
    trail,
    animating,
    showPins,
    closePair,
    layout
  ]);
  const first = loop ? phase[0] : 0;
  const end = loop ? (movement.steps[phaseIndex + 1]?.[0] ?? 1) : 1;
  const seek = usePlayback({
    first,
    end,
    time,
    playing,
    speed,
    loop,
    seconds: movement.seconds,
    setPlaying,
    setTime
  });
  useEffect(() => {
    if (!shared) return;
    const timer = window.setTimeout(() => setShared(""), 2300);
    return () => window.clearTimeout(timer);
  }, [shared]);
  const copyStudy = async () => {
    setPlaying(false);
    setManualLink("");
    const url = studyLink(location.href, {
      index,
      layer: visibleSlice ? "slice" : mode,
      section: visibleSlice,
      specimen,
      left: left && Object.hasOwn(jointStudies, specimen),
      pairOnly: isolatePair,
      time,
      cut,
      spread: separation.target,
      region: separation.targetRegion,
      view,
      selection: visibleSlice ? null : selection,
      trail: !visibleSlice && trail,
      pins: !visibleSlice && pins
    });
    try {
      await navigator.clipboard.writeText(url);
      setShared("View link copied");
    } catch {
      setShared("Select the link to copy it");
      setManualLink(url);
    }
  };
  const save = async () => {
    if (!ready || !stage.current || download === "Rendering…") return;
    setPlaying(false);
    setDownload("Rendering…");
    try {
      const blob = await stage.current.exportPng();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "KB-FORM-" + movement.id + "-4K.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      setDownload("");
    } catch {
      setDownload("Export failed. Try a smaller view or reload.");
    }
  };
  const pause = useCallback(() => setPlaying(false), []);
  const showHelp = useCallback(() => {
    pause();
    info.current?.showModal();
  }, [pause]);
  const framePair = (pair: NonNullable<typeof study>, key = specimen) => {
    const [first, second] = pair.structures;
    const scale = (name: string) => stage.current?.zoomFor(name) ?? 2;
    const frame = pair.joint?.view;
    const focus = { group: key, phase: phaseIndex, left: !!frame && left, isolated: false };
    setView(
      frame
        ? { ...frame, yaw: left ? -frame.yaw : frame.yaw, focus }
        : {
            yaw: key === "phase" ? view.yaw : specimenYaw(first.name),
            pitch: key === "phase" ? view.pitch : home.pitch,
            zoom: Math.min(6, scale(first.name), scale(second.name)),
            focus
          }
    );
    setTrail(false);
    setPins(true);
  };
  const trackSection = (name: string) => {
    setSlice((s) => ({
      ...s,
      track: name,
      selected: name,
      offset: origin,
      tissue: "all",
      side: name.endsWith("Left") ? "L" : name.endsWith("Right") ? "R" : s.side,
      ...(name.includes("cruciate ligament") ? { site: "knee", scale: 3 } : {})
    }));
  };
  const toggleSection = () => {
    if (!slicing) {
      if (selection) trackSection(selection.name);
      else if (study?.joint) {
        const site = study.joint.region;
        setSlice((s) => ({
          ...s,
          site,
          side: left ? "L" : "R",
          offset: origin,
          track: undefined,
          selected: undefined,
          tissue: "all",
          scale: 1
        }));
      }
    }
    setSlicing(!slicing);
  };
  const findPart = (part: AtlasPart) => {
    if (slicing) trackSection(part.name);
    else if (part.name.includes("cruciate ligament")) {
      const mirrored = part.name.endsWith("Left");
      const group = "cruciate";
      const pose = jointStudies.cruciate.joint!.view;
      changeLayer("dissect");
      setSpecimen(group);
      setPairOnly(false);
      setLeft(mirrored);
      setPins(true);
      setTrail(false);
      setView({
        ...pose,
        yaw: mirrored ? -pose.yaw : pose.yaw,
        focus: { group, phase: phaseIndex, left: mirrored, isolated: false }
      });
    } else choose(part);
  };
  const togglePath = () => {
    if (selection) changeLayer(mode);
    setTrail(!trail);
  };
  const play = () => setPlaying((value) => !value);
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        document.querySelector("dialog[open]")
      )
        return;
      if (e.key === "Escape" && slicing) {
        setSlicing(false);
        return;
      }
      if (e.key === "Escape" && selection) {
        clear();
        return;
      }
      if (e.repeat) return;
      if (
        e.code === "Space" &&
        !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)
      ) {
        e.preventDefault();
        if (status !== "loading") setPlaying((p) => !p);
      }
      if (/^[1-4]$/.test(e.key)) seek(movement.frames[Number(e.key) - 1]);
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [slicing, selection, status, clear, seek, movement]);
  const beginRecord = () => {
    pause();
    setRecord(true);
  };
  return (
    <div className="movement-app">
      <header className="movement-header">
        <a
          href={Recorder ? "/" : "#lab"}
          className="movement-brand"
          onClick={Recorder ? undefined : () => pick(0)}
        >
          <ChevronsRight strokeWidth={3.6} />
          KB FORM
        </a>
        <nav aria-label="Training tools">
          <a href="#lab" aria-current="page">
            <Box />
            Movement lab
          </a>
          {Recorder && (
            <>
              <a href="?view=coach">
                <ScanLine />
                Live coach
              </a>
              <a href="?view=clip">
                <Film />
                Clip review
              </a>
            </>
          )}
        </nav>
        {Recorder ? (
          <button className="record-action" onClick={beginRecord}>
            <Camera /> Record form
          </button>
        ) : (
          <span className="offline-label">Offline edition</span>
        )}
      </header>
      <div className="movement-grid">
        <Library index={index} pick={pick} help={showHelp} drawer={drawer} />
        <main id="lab" className="movement-workspace" ref={workspace}>
          <div
            className={
              "movement-stage" +
              (study ? " dissecting" : "") +
              (slicing ? " slicing" : mode === "explode" ? " exploding" : "") +
              (view.zoom > 1.3 ? " close-study" : "") +
              (selection && !slicing ? " has-selection" : "") +
              (orbit.dragging ? " orbiting" : "")
            }
          >
            <Sequence dialog={sequence} movement={movement} phaseIndex={phaseIndex} seek={seek} />
            <div className="movement-title">
              <button
                className="choose-exercise"
                onClick={() => {
                  pause();
                  drawer.current?.showModal();
                }}
                aria-label="Choose exercise"
              >
                <LayoutGrid size={15} />
                Exercises <span>{pad(index + 1)} / 10</span>
              </button>
              <div className="move-meta">
                <span>{pad(index + 1)}</span>
                <i />
                {movement.family}
              </div>
              <h1>{movement.title}</h1>
              <div className="title-actions">
                <button
                  className="sequence-open"
                  aria-label="View sequence"
                  onClick={() => {
                    pause();
                    sequence.current?.showModal();
                  }}
                >
                  <GalleryHorizontal />
                  Sequence
                </button>
                {study && (
                  <select
                    className="specimen-picker"
                    aria-label="Dissection focus"
                    value={specimen}
                    onChange={(e) => {
                      const key = specimenKey(e.target.value);
                      setSpecimen(key);
                      setPairOnly(false);
                      if (key === "phase") setView(home);
                      else framePair(specimens[key], key);
                      setPins(true);
                      setTrail(false);
                    }}
                  >
                    <option value="phase">Phase anatomy</option>
                    <optgroup label="Joint close-ups">
                      {Object.entries(jointStudies).map(([id, group]) => (
                        <option value={id} key={id}>
                          {group.title}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Muscle groups">
                      {Object.entries(muscleGroups).map(([id, group]) => (
                        <option value={id} key={id}>
                          {group.title}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                )}
                {study && (
                  <button
                    className="focus-pair"
                    aria-label="Focus anatomy pair"
                    aria-pressed={closePair}
                    title={closePair ? "Return to full pose" : "Follow both structures"}
                    onClick={() => {
                      setPairOnly(false);
                      if (closePair) setView({ ...home, yaw: view.yaw, pitch: view.pitch });
                      else framePair(study);
                    }}
                  >
                    {closePair ? <ZoomOut /> : <ZoomIn />}
                  </button>
                )}
                {ready && mode === "explode" && <ExplodeControls control={separation} />}
                {!study &&
                  mode !== "explode" &&
                  movement.id === "swing" &&
                  (openSwing ? (
                    <button onClick={openSwing}>
                      Swing lab <ArrowUpRight />
                    </button>
                  ) : (
                    <a href="?view=anatomy">
                      Swing lab <ArrowUpRight />
                    </a>
                  ))}
              </div>
            </div>
            <div className="stage-tools">
              {ready && (
                <button
                  className="slice-trigger"
                  aria-label="Cross-section"
                  title={slicing ? "Close section" : "Explore a cross-section"}
                  aria-pressed={slicing}
                  onClick={toggleSection}
                >
                  {slicing ? <X /> : <Slice />}
                  <span>{slicing ? "Close" : "Slice"}</span>
                </button>
              )}
              {ready && <Finder onOpen={pause} catalog={catalog} onChoose={findPart} />}
              {Recorder && (
                <button
                  className="copy-study"
                  title="Copy a link to this exact view"
                  aria-label="Copy exercise link"
                  onClick={copyStudy}
                >
                  <Link2 />
                </button>
              )}
              <button
                aria-label="Download 4K PNG"
                title="Save this view as a 4K PNG"
                disabled={!ready || !!download.startsWith("Rendering")}
                onClick={save}
              >
                <Download />
                4K
              </button>
              {document.fullscreenEnabled && (
                <button
                  aria-label={expanded ? "Exit full screen" : "Full screen"}
                  onClick={() => {
                    void (
                      expanded ? document.exitFullscreen() : workspace.current!.requestFullscreen()
                    ).catch(() => setDownload("Full screen unavailable"));
                  }}
                >
                  {expanded ? <Minimize /> : <Maximize />}
                </button>
              )}
            </div>
            {manualLink && (
              <div className="manual-link">
                <input
                  readOnly
                  aria-label="Exercise link"
                  autoFocus
                  value={manualLink}
                  onFocus={(e) => e.currentTarget.select()}
                  onClick={(e) => e.currentTarget.select()}
                />
                <button aria-label="Close link" onClick={() => setManualLink("")}>
                  <X size={16} />
                </button>
              </div>
            )}
            {(download || shared) && (
              <span className="download-status" role="status">
                {download || shared}
              </span>
            )}
            <canvas
              ref={canvas}
              aria-label="Interactive 3D exercise"
              data-ready={ready}
              style={{ visibility: ready ? "visible" : "hidden" }}
              tabIndex={ready ? 0 : -1}
              title="Drag to orbit · Shift-drag to pan · Scroll or pinch to zoom"
              aria-description="Arrow keys rotate the model. Shift and arrows pan. Plus and minus zoom. Home resets the view. Space toggles playback."
              onKeyDown={(e) => orbit.key(e, resetView)}
              onContextMenu={orbit.contextMenu}
              onPointerDown={orbit.down}
              onPointerMove={orbit.move}
              onPointerUp={(e) => {
                if (!orbit.end(e)) return;
                const name = stage.current?.identify(e.clientX, e.clientY);
                const part = catalog.find((p) => p.name === name);
                if (slicing) {
                  if (part) trackSection(part.name);
                  return;
                }
                if (part) choose(part, !!study);
                else clear();
              }}
              onPointerCancel={orbit.end}
              onLostPointerCapture={orbit.end}
            />
            {visibleSlice && (
              <SectionPanel
                ref={sectionView}
                settings={visibleSlice}
                change={setSlice}
                pause={pause}
                inspect={(name) => {
                  const part = catalog.find((p) => p.name === name);
                  if (part) {
                    savedView.current = null;
                    choose(part);
                  }
                }}
              />
            )}
            {!slicing && mode === "peel" && ready && (
              <div className="peel">
                <div className="cut-line" style={{ left: cut * 100 + "%" }}>
                  <span>
                    <GripVertical size={18} />
                  </span>
                </div>
                <input
                  aria-label="Reveal skeleton"
                  type="range"
                  min="0"
                  max="1"
                  step=".005"
                  value={cut}
                  onChange={(e) => setCut(+e.target.value)}
                />
              </div>
            )}
            {!slicing && trail && ready && !selection && (
              <svg ref={guide} className="joint-guide" aria-label="Illustrative joint bend">
                <polyline fill="none" stroke="#d3ff7a" strokeWidth="2.5" />
                <circle r="4" />
                <circle r="7" />
                <circle r="4" />
                <text textAnchor="middle" />
              </svg>
            )}
            {/* Keep the study visible until Three has drawn its first frame. */}
            <div className="cover-fallback">
              <img
                src={status === "fallback" ? phaseImage(movement.id, phaseIndex) : cover(movement)}
                alt={movement.title + " · " + phase[1]}
                fetchPriority="high"
              />
              <span role="status">
                {status === "fallback" ? "Four-phase playback · 3D unavailable" : "Loading 3D…"}
              </span>
            </div>
            {showPins && closePair && (
              <div className="pair-key">
                {study.joint && (
                  <button
                    className="joint-side"
                    aria-label={left ? "Show right joint" : "Show left joint"}
                    title={left ? "Show right joint" : "Show left joint"}
                    onClick={() => {
                      setLeft(!left);
                      setView((v) => ({
                        ...v,
                        yaw: -v.yaw,
                        panX: -(v.panX ?? 0),
                        focus: { ...focusedPair!, left: !left }
                      }));
                    }}
                  >
                    {left ? "L" : "R"}
                  </button>
                )}
                {study.structures.map((item, i) => (
                  <button
                    key={item.name}
                    className={"pin-" + i}
                    onClick={() => {
                      const part = catalog.find((p) => p.name === item.name);
                      if (part) choose(part);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  className="isolate-pair"
                  aria-label="Isolate pair"
                  aria-pressed={isolatePair}
                  title={isolatePair ? "Restore surrounding anatomy" : "Show only these two structures"}
                  onClick={() => {
                    setPairOnly(!isolatePair);
                    setView((v) => ({ ...v, focus: { ...focusedPair!, isolated: !isolatePair } }));
                  }}
                >
                  {isolatePair ? <Layers size={15} /> : <ScanLine size={15} />}
                  <span>{isolatePair ? "In context" : "Isolate pair"}</span>
                </button>
              </div>
            )}
            {showPins && !closePair && (
              <div className="pin-field">
                {labels.map(
                  (key, i) =>
                    key && (
                      <label
                        key={key.name}
                        ref={(el) => {
                          pinRefs.current[i] = el;
                        }}
                        className="model-pin"
                      >
                        <svg aria-hidden="true">
                          <line />
                          <g>
                            <line />
                            <circle r="3" />
                          </g>
                          <circle r="4.5" />
                        </svg>
                        <button
                          aria-label={key.label}
                          onClick={() => {
                            const part = catalog.find((p) => p.name === key.name);
                            if (part) choose(part, mode !== "explode");
                          }}
                        >
                          {key.label}
                        </button>
                      </label>
                    )
                )}
              </div>
            )}
            {ready && !slicing && (
              <div className="layers" role="group" aria-label="Anatomy layers">
                {layers.map(([id, label, Icon]) => (
                  <button key={id} aria-pressed={mode === id} onClick={() => changeLayer(id)}>
                    <Icon />
                    {label}
                  </button>
                ))}
              </div>
            )}
            {!slicing && selection && ready && (
              <Suspense
                fallback={
                  <span role="status" className="download-status">
                    Loading structure…
                  </span>
                }
              >
                <StructureStudy
                  selection={selection}
                  catalog={catalog}
                  close={clear}
                  choose={choose}
                  toggleBones={() => setSelection({ ...selection, hideBones: !selection.hideBones })}
                />
              </Suspense>
            )}
            {ready && !slicing && !selection && (
              <BendChart button={chart} active={trail} toggle={togglePath} />
            )}
            {ready && (
              <>
                <div className="view-toolbar" role="group" aria-label="View">
                  <Rotate3d />
                  {Object.entries(views).map(([name, yaw]) => (
                    <button
                      key={name}
                      aria-label={name === "¾" ? "Three-quarter view" : name + " view"}
                      aria-pressed={view.yaw === yaw}
                      onClick={() => setView({ ...view, yaw, pitch: name === "¾" ? 0.11 : 0.02 })}
                    >
                      {name}
                    </button>
                  ))}
                </div>
                <div className="zoom-tools">
                  <button
                    aria-label={
                      study
                        ? "Show anatomy labels"
                        : active === "skeleton"
                          ? "Show bone labels"
                          : "Show muscle labels"
                    }
                    title="Anatomy labels"
                    aria-pressed={showPins}
                    onClick={() => {
                      setPins(!showPins);
                      setTrail(false);
                      if (mode === "peel" || mode === "athlete") changeLayer("muscles");
                      else if (selection) changeLayer(mode);
                    }}
                  >
                    <Focus />
                  </button>
                  <button
                    aria-label="Movement path"
                    title={
                      study?.local
                        ? "Show the selected joint angle"
                        : movement.id === "march"
                          ? "Hip bend and right knee path"
                          : "Joint bend and handle path"
                    }
                    aria-pressed={trail}
                    onClick={togglePath}
                  >
                    <Route />
                  </button>
                  <button aria-label="Zoom out" onClick={() => zoom(-0.25)}>
                    <Minus />
                  </button>
                  <button aria-label="Zoom in" onClick={() => zoom(0.25)}>
                    <Plus />
                  </button>
                  <button aria-label="Reset view" onClick={resetView}>
                    <RotateCcw />
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="transport">
            <div className={"cue-line" + (study ? " anatomy-cue" : "")}>
              <strong>{phase[1]}</strong>
              <span>{study?.explanation ?? phase[2]}</span>
              <button
                aria-label="Loop current phase"
                title="Loop current phase"
                aria-pressed={loop}
                onClick={() => setLoop(!loop)}
              >
                <Repeat1 size={17} />
                <span>Loop phase</span>
              </button>
            </div>
            <div className="timeline">
              <button aria-label="Previous exercise" onClick={() => pick(index - 1)}>
                <ChevronLeft />
              </button>
              <button
                disabled={status === "loading"}
                className="motion-play"
                aria-label={playing ? "Pause movement" : "Play movement"}
                onClick={play}
              >
                {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
              </button>
              <button aria-label="Next exercise" onClick={() => pick(index + 1)}>
                <ChevronRight />
              </button>
              <div className="scrubber">
                <input
                  aria-label="Scrub movement"
                  aria-valuetext={phase[1] + ", " + (time * movement.seconds).toFixed(2) + " seconds"}
                  type="range"
                  min="0"
                  max="1"
                  step=".001"
                  value={time}
                  style={{
                    backgroundImage:
                      "linear-gradient(to right,var(--accent) " +
                      time * 100 +
                      "%,#424748 " +
                      time * 100 +
                      "%)"
                  }}
                  onChange={(e) => seek(+e.target.value)}
                />
                <div className="phase-buttons">
                  {movement.steps.map(([, name], i) => (
                    <button
                      key={name}
                      aria-pressed={name === phase[1]}
                      onClick={() => seek(movement.frames[i])}
                    >
                      <img alt="" width="48" height="48" src={phaseImage(movement.id, i)} />
                      <span>{name}</span>
                    </button>
                  ))}
                </div>
              </div>
              <output aria-live="off">
                {(time * movement.seconds).toFixed(2)} <span>/ {movement.seconds.toFixed(2)}s</span>
              </output>
              <select aria-label="Playback speed" value={speed} onChange={(e) => setSpeed(+e.target.value)}>
                {[0.25, 0.5, 1].map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </div>
          </div>
        </main>
      </div>
      <dialog className="move-help" ref={info}>
        <button aria-label="Close guide" onClick={() => info.current?.close()}>
          <X />
        </button>
        <h2>Movement lab</h2>
        <p>
          Drag to orbit. Pinch or scroll to zoom. Pan with two fingers or Shift-drag. Layer changes keep your
          framing. Reset view returns to the full pose. Tap a muscle or bone to inspect it.
        </p>
        <p>
          Slice follows the moving model. Drag the section cursor or use the depth slider, then change plane
          to see the same point. Tap again to cycle overlapping tissues. The scale belongs to the teaching
          model. The outlines come from posed meshes. The knee ligaments are illustrative.
        </p>
        <p>
          In Explode, choose a region and drag the slider. The arrows bring muscles together and restore their
          spread. A hollow marker shows the original position of each solid dot. In Peel, slide the divider
          through the model. Loop phase plays a section forward and backward. Movement path traces the handle,
          or the right knee during the march.
        </p>
        <p>
          Dissect follows two landmarks in each phase. Lime and blue match the labels. Choose a group to
          follow it through the lift. The magnifier frames both landmarks. Isolate pair hides their
          neighbours. Select one muscle and toggle the bone icon to see it on its own.
        </p>
        <p>
          Use 1–4 to jump to a phase. Focus the model and use the arrows to rotate, + or − to zoom, and Space
          to play. In a joint close-up the graph follows the selected side. Hip and knee bend use a side
          projection. Elbow bend uses the 3D angle from straight. Arm lift measures upper arm elevation from
          the side of the torso. Tap the graph to see the angle on the model.
        </p>
        <p>
          Each demonstration shows one variation. Colours and labels identify structures. They do not indicate
          muscle activation. Separated muscles are displaced for study. Use a comfortable range and learn
          unfamiliar lifts with a qualified coach.
        </p>
        {Recorder && (
          <p>
            Record form checks visible motion for your chosen exercise. Live coach and Clip review provide
            deeper swing analysis.
          </p>
        )}
        <p>
          Atlas adapted from <a href="https://github.com/Z-Anatomy/Models-of-human-anatomy">Z-Anatomy</a> (G.
          Kervyn) and{" "}
          <a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html">BodyParts3D</a> (DBCLS).
          Simplified, posed and rendered under{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Body adapted from
          MakeHuman (CC0).
        </p>
      </dialog>
      {Recorder && record && (
        <Suspense fallback={<span role="status">Opening recorder…</span>}>
          <Recorder movement={movement} onClose={() => setRecord(false)} />
        </Suspense>
      )}
    </div>
  );
}
