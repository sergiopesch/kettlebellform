import {
  Suspense,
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
  CircleHelp,
  Download,
  Film,
  Focus,
  Layers,
  Maximize,
  Minimize,
  Minus,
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
  UserRound,
  X
} from "lucide-react";
import { lessons, muscles, stepAt, type Movement } from "../lib/movements";
import type { AtlasPart, AtlasSelection } from "../lib/atlas";
import type { createStage } from "../lib/athleteScene";
import { anatomyNote } from "../lib/anatomyNotes";
import { AtlasFinder } from "./AtlasFinder";
import "./MovementLab.css";

const covers = import.meta.glob<string>("../assets/moves/*.webp", { eager: true, import: "default" });
const studies = import.meta.glob<string>("../assets/phases/*.webp", { eager: true, import: "default" });
const study = (id: string, i: number) => studies["../assets/phases/" + id + "-" + i + ".webp"];
const cover = (lesson: Movement) => covers["../assets/moves/" + lesson.id + ".webp"];
const pad = (value: number) => String(value).padStart(2, "0");
const views = { Front: 0, "¾": -1.03, Side: -Math.PI / 2, Back: Math.PI };
const home = { yaw: views["¾"], pitch: 0.11, zoom: 1 };
const layers = [
  ["athlete", "Body", UserRound],
  ["muscles", "Muscles", BicepsFlexed],
  ["skeleton", "Bones", Bone],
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
  const [index, setIndex] = useState(() => {
    const exercise = new URLSearchParams(location.search).get("exercise");
    return Math.max(
      0,
      lessons.findIndex((m) => m.id === exercise)
    );
  });
  const movement = lessons[index];
  const [time, setTime] = useState<number>(() => {
    const raw = new URLSearchParams(location.search).get("at");
    return raw && Number.isFinite(+raw) && +raw >= 0 && +raw <= 1 ? +raw : movement.cover;
  });
  const [loop, setLoop] = useState(false);
  const [cut, setCut] = useState(0.5);
  const [shared, setShared] = useState("");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0.5);
  const [mode, setMode] = useState<Mode>(
    () => layers.find(([id]) => id === new URLSearchParams(location.search).get("layer"))?.[0] ?? "muscles"
  );
  const [spread, setSpread] = useState(0.67);
  const [trail, setTrail] = useState(false);
  const [pins, setPins] = useState(true);
  const [view, setView] = useState(home);
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const [catalog, setCatalog] = useState<AtlasPart[]>([]);
  const [selection, setSelection] = useState<AtlasSelection | null>(null);
  const [download, setDownload] = useState("");
  const [record, setRecord] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const stage = useRef<Stage | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const workspace = useRef<HTMLElement>(null);
  const info = useRef<HTMLDialogElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; view: typeof home; id: number } | null>(null);
  const guide = useRef<SVGSVGElement>(null);
  const pinRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const phase = stepAt(movement, time);
  const ready = status === "ready";
  const note = selection && anatomyNote(selection.name);
  const phaseIndex = movement.steps.findIndex((step) => step === phase);
  const active = mode === "peel" || mode === "explode" ? "muscles" : mode;
  const secondLabel =
    phase === movement.steps[0] || phase === movement.steps[3] ? movement.focus[1] : movement.focus[2];
  const labels = [movement.focus[0], secondLabel];
  const showPins =
    pins && !trail && mode !== "peel" && ready && !selection && active === "muscles" && view.zoom <= 1.3;
  const clear = () => {
    setSelection(null);
    setView((v) => ({ ...v, zoom: 1 }));
  };
  const choose = (part: AtlasPart, isolated = true) => {
    setPlaying(false);
    setTrail(false);
    setSelection({ ...part, isolated });
    if (isolated) {
      setMode(part.kind === "bones" ? "skeleton" : "muscles");
      const back = /glute|femoris|latissimus|trapezius|triceps|scapul|soleus|gastrocnemius|vertebra/i.test(
        part.name
      );
      setView({ yaw: (part.name.endsWith("Left") ? 1 : -1) * (back ? 2.44 : 0.79), pitch: 0.09, zoom: 2.45 });
    }
  };
  const pick = useCallback(
    (next: number) => {
      const i = (next + lessons.length) % lessons.length;
      setPlaying(false);
      setIndex(i);
      setLoop(false);
      setTime(lessons[i].cover);
      setView(home);
      setSelection(null);
      setDownload("");
      if (Recorder) {
        const url = new URL(location.href);
        url.searchParams.set("exercise", lessons[i].id);
        url.searchParams.delete("at");
        url.searchParams.delete("layer");
        history.replaceState(history.state, "", url);
      }
    },
    [Recorder]
  );
  useEffect(() => {
    const reveal = () =>
      rail.current
        ?.querySelector('[aria-current="true"]')
        ?.scrollIntoView({ block: "nearest", inline: "center" });
    reveal();
    window.addEventListener("resize", reveal);
    return () => window.removeEventListener("resize", reveal);
  }, [index]);
  useEffect(() => {
    const el = canvas.current!;
    let alive = true;
    const fail = () => {
      if (alive) {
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
          setCatalog(data.atlas.catalog);
          setStatus("ready");
        })
        .catch(fail);
    return () => {
      alive = false;
      el.removeEventListener("webglcontextlost", fail);
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);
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
      selection,
      playing,
      separation: mode === "explode" ? spread : 0,
      cut: mode === "peel" ? cut : undefined,
      example: true,
      layers: { body: true, muscles: false, skeleton: false, trail }
    });
    api.view(view.yaw, view.pitch, view.zoom);
    if (guide.current && trail) {
      const data = api.jointGuide();
      if (data) {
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
        text.textContent = joint + " " + angle + "°";
      }
    }
    if (showPins)
      for (const [i, key] of [movement.focus[0], secondLabel].entries()) {
        const el = pinRefs.current[i];
        if (!key || !el) continue;
        const pos = api.project(muscles[key][1] + " · Right");
        el.hidden = !pos;
        if (pos) {
          el.style.left = pos.x + "%";
          el.style.setProperty("--anchor", pos.x + "cqw");
          el.style.top = pos.y + "%";
        }
      }
  }, [
    movement,
    secondLabel,
    ready,
    view,
    active,
    mode,
    selection,
    spread,
    cut,
    time,
    trail,
    playing,
    showPins,
    layout
  ]);
  const first = loop ? phase[0] : 0;
  const end = loop ? (movement.steps[phaseIndex + 1]?.[0] ?? 1) : 1;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now(),
      id = 0;
    const tick = (now: number) => {
      const delta = (Math.min(0.12, Math.max(0, now - last) / 1000) * speed) / movement.seconds;
      last = now;
      setTime((t) => first + ((t - first + delta) % (end - first)));
      id = requestAnimationFrame(tick);
    };
    const hide = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", hide);
    id = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [playing, speed, movement.seconds, first, end]);
  const seek = (t: number) => {
    setPlaying(false);
    setTime(t);
  };
  useEffect(() => {
    if (!shared) return;
    const timer = window.setTimeout(() => setShared(""), 2300);
    return () => window.clearTimeout(timer);
  }, [shared]);
  const copyStudy = async () => {
    setPlaying(false);
    const url = new URL("/", location.href);
    url.searchParams.set("exercise", movement.id);
    url.searchParams.set("layer", mode);
    url.searchParams.set("at", String(Math.round(time * 1000) / 1000));
    try {
      await navigator.clipboard.writeText(url.href);
      setShared("Exercise, layer and time copied");
    } catch {
      setShared("Clipboard unavailable");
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
  const zoom = (n: number) =>
    setView((v) => ({ ...v, zoom: Math.max(0.75, Math.min(selection ? 5 : 1.65, v.zoom + n)) }));
  const pause = () => setPlaying(false);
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
        <aside aria-label="Exercise library" className="library">
          <div className="lib-heading">
            Exercises <small>{lessons.length}</small>
          </div>
          <div ref={rail} className="exercise-rail">
            {lessons.map((m, i) => (
              <button aria-current={i === index ? "true" : undefined} key={m.id} onClick={() => pick(i)}>
                <span>{pad(i + 1)}</span>
                <img src={cover(m)} alt="" width="66" height="66" />
                <strong>{m.title}</strong>
                {i === index && <ChevronRight size={16} />}
              </button>
            ))}
          </div>
          <button
            className="lab-about"
            onClick={() => {
              pause();
              info.current?.showModal();
            }}
          >
            <CircleHelp size={16} /> Guide & credits
          </button>
        </aside>
        <main id="lab" className="movement-workspace" ref={workspace}>
          <div className="movement-stage">
            <div className="movement-title">
              <div className="move-meta">
                <span>{pad(index + 1)}</span>
                <i />
                {movement.family}
              </div>
              <h1>{movement.title}</h1>
              {movement.id === "swing" &&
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
            <div className="stage-tools">
              {ready && <AtlasFinder onOpen={pause} catalog={catalog} onChoose={(part) => choose(part)} />}
              {Recorder && (
                <button
                  className="copy-study"
                  title="Copy exercise, layer and time"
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
              onPointerDown={(e) => {
                drag.current = { x: e.clientX, y: e.clientY, view, id: e.pointerId };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d || e.pointerId !== d.id) return;
                const x = e.clientX - d.x,
                  y = e.clientY - d.y;
                if (Math.hypot(x, y) > 5)
                  setView({
                    ...d.view,
                    yaw: d.view.yaw - x * 0.012,
                    pitch: Math.max(-0.12, Math.min(0.89, d.view.pitch + y * 0.009))
                  });
              }}
              onPointerUp={(e) => {
                const d = drag.current;
                if (!d || d.id !== e.pointerId || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
                const name = stage.current?.identify(e.clientX, e.clientY);
                const part = catalog.find((p) => p.name === name);
                if (part) choose(part, false);
                else clear();
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
            />
            {mode === "peel" && ready && (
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
            {trail && ready && !selection && (
              <svg ref={guide} className="joint-guide" aria-label="Illustrative joint bend">
                <polyline fill="none" stroke="#d3ff7a" strokeWidth="2.5" />
                <circle r="4" />
                <circle r="7" />
                <circle r="4" />
                <text textAnchor="middle" />
              </svg>
            )}
            {!ready && (
              <div className="cover-fallback">
                <img
                  src={status === "loading" ? cover(movement) : study(movement.id, phaseIndex)}
                  alt={movement.title + " · " + phase[1]}
                />
                <span role="status">
                  {status === "loading" ? "Loading 3D…" : "Four-phase playback · 3D unavailable"}
                </span>
              </div>
            )}
            {showPins && (
              <div className="pin-field">
                {labels.map(
                  (key, i) =>
                    key && (
                      <button
                        key={key}
                        ref={(el) => {
                          pinRefs.current[i] = el;
                        }}
                        className={"model-pin pin-" + i + (movement.id === "swing" && i === 1 ? " low" : "")}
                        onClick={() => {
                          const part = catalog.find((p) => p.name === muscles[key][1] + " · Right");
                          if (part) choose(part);
                        }}
                      >
                        <i />
                        <span>{muscles[key][0]}</span>
                      </button>
                    )
                )}
              </div>
            )}
            {ready && (
              <div className="layers" role="group" aria-label="Anatomy layers">
                {layers.map(([id, label, Icon]) => (
                  <button
                    key={id}
                    aria-pressed={mode === id}
                    onClick={() => {
                      clear();
                      setMode(id);
                    }}
                  >
                    <Icon />
                    {label}
                  </button>
                ))}
                {mode === "explode" && (
                  <label>
                    Spread
                    <input
                      aria-label="Muscle separation"
                      type="range"
                      min="0"
                      max="1"
                      step=".01"
                      value={spread}
                      onChange={(e) => setSpread(Number(e.target.value))}
                    />
                  </label>
                )}
              </div>
            )}
            {selection && ready && (
              <section className="pick-card">
                <button aria-label="Close structure" onClick={clear}>
                  <X />
                </button>
                <b>{selection.name}</b>
                {note && (
                  <p>
                    {note.action}{" "}
                    <a href={note.source} target="_blank" rel="noreferrer">
                      Source
                    </a>
                  </p>
                )}
                <button onClick={() => (selection.isolated ? clear() : choose(selection))}>
                  <Focus />
                  {selection.isolated ? "Show all" : "Isolate"}
                </button>
              </section>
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
                    aria-label="Show muscle labels"
                    title="Muscle labels"
                    aria-pressed={showPins}
                    onClick={() => {
                      setPins(!showPins);
                      setTrail(false);
                      setMode("muscles");
                      clear();
                    }}
                  >
                    <Focus />
                  </button>
                  <button
                    aria-label="Movement path"
                    title={
                      movement.id === "march" ? "Hip bend and right knee path" : "Joint bend and handle path"
                    }
                    aria-pressed={trail}
                    onClick={() => {
                      clear();
                      setTrail(!trail);
                    }}
                  >
                    <Route />
                  </button>
                  <button aria-label="Zoom out" onClick={() => zoom(-0.25)}>
                    <Minus />
                  </button>
                  <button aria-label="Zoom in" onClick={() => zoom(0.25)}>
                    <Plus />
                  </button>
                  <button
                    aria-label="Reset view"
                    onClick={() => {
                      clear();
                      setView(home);
                    }}
                  >
                    <RotateCcw />
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="transport">
            <div className="cue-line">
              <strong>{phase[1]}</strong>
              <span>{phase[2]}</span>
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
                onClick={() => setPlaying(!playing)}
              >
                {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
              </button>
              <button aria-label="Next exercise" onClick={() => pick(index + 1)}>
                <ChevronRight />
              </button>
              <div className="scrubber">
                <input
                  aria-label="Scrub movement"
                  type="range"
                  min="0"
                  max="1"
                  step=".001"
                  value={time}
                  style={{
                    background:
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
                      <img alt="" width="48" height="48" src={study(movement.id, i)} />
                      <span>{name}</span>
                    </button>
                  ))}
                </div>
              </div>
              <output>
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
          Drag to orbit. Tap a muscle or bone to inspect it. In Peel, slide the divider through the model.
          Pick a phase and switch on Loop phase to repeat it. Choose Explode to move muscle meshes away from
          the skeleton, then scrub the motion. Movement path shows the handle trajectory and a model joint
          angle from straight. The march traces the right knee.
        </p>
        <p>
          Each demonstration shows one variation. Labels mark illustrative structures, not measured
          activation. Separated muscles are displaced for study. Use a comfortable range and learn unfamiliar
          lifts with a qualified coach.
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
