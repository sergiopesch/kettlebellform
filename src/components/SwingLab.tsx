import { anatomyLabel } from "../lib/anatomyLabels";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BicepsFlexed,
  Bone,
  Pause,
  PersonStanding,
  Play,
  Repeat,
  ScanLine
} from "lucide-react";
import { matchPhase, nearestSample, type MotionSample, type Phase, type Rep } from "../lib/repReview";
import { compareBend, phaseWindow } from "../lib/replayInsights";
import { examples } from "../lib/swingExample";
import { AngleStudy } from "./AngleStudy";
import { AtlasFinder } from "./AtlasFinder";
import type { AtlasPart, AtlasSelection } from "../lib/atlas";
import { anatomyNote } from "../lib/anatomyNotes";
import { ErrorBoundary } from "./ErrorBoundary";
import { AnatomyGuide, AnatomyCredits } from "./AnatomyGuide";
import { MotionChart, PoseTrace } from "./SwingCharts";
import "./SwingLab.css";

const ReplayScene = lazy(() => import("./PoseScene").then((m) => ({ default: m.ReplayScene })));

const models = [
  { id: "muscles", label: "Muscles", Icon: BicepsFlexed },
  { id: "skeleton", label: "Skeleton", Icon: Bone },
  { id: "athlete", label: "Athlete", Icon: PersonStanding }
] as const;
type ModelMode = (typeof models)[number]["id"];

const anatomy = {
  Hinge: {
    primary: "Glutes & hamstrings",
    secondary: "Quads",
    note: "The glutes and hamstrings help extend the hips. The quads straighten the knees. Rotate to the side to compare how far each joint bends."
  },
  Core: {
    primary: "Abdominals",
    secondary: "Back extensors",
    note: "These muscles help steady the trunk as the hips move. Watch the shoulder-to-hip line change direction through the drive."
  },
  Shoulders: {
    primary: "Deltoids",
    secondary: "Lats",
    note: "The deltoids help position the arms. The lats connect the upper arms to the torso. Follow the arms as the bell changes direction."
  }
};

const notes: Record<Phase, [string, string]> = {
  Backswing: [
    "Load the hinge",
    "Watch the hips travel back as the hands pass between the thighs. Notice how the knees bend without leading the movement."
  ],
  Drive: [
    "Stand up through the hips",
    "Follow the hips forward as the legs straighten. Watch how the hands trail the hip movement."
  ],
  Finish: [
    "Let the bell float",
    "Notice the tall torso and relaxed arms. The swing finishes around shoulder height without a backward lean."
  ],
  Return: [
    "Wait for the hands",
    "Follow the arms down. The hips move back as the upper arms come close to the ribs."
  ]
};

type LabProps = {
  reps?: Rep[];
  onShowFrame?: (time: number) => void;
  onExit?: () => void;
};

export default function SwingLab({ reps = examples, onShowFrame, onExit }: LabProps) {
  const example = reps === examples;
  const viewer = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [overlay, setOverlay] = useState(-1);
  const [speed, setSpeed] = useState(0.5);
  const [playing, setPlaying] = useState(false);
  const [trail, setTrail] = useState(true);
  const [loop, setLoop] = useState(false);
  const [mode, setMode] = useState<ModelMode>("muscles");
  const supports3D = typeof WebGL2RenderingContext !== "undefined";
  const [joints, setJoints] = useState(false);
  const [regions, setRegions] = useState(false);
  const [region, setRegion] = useState<keyof typeof anatomy>("Hinge");
  const [catalog, setCatalog] = useState<AtlasPart[]>([]);
  const [selection, setSelection] = useState<AtlasSelection | null>(null);
  const note = selection ? anatomyNote(selection.name) : undefined;
  const pick = useCallback((part: AtlasSelection | null) => {
    setSelection(part);
    if (part) {
      setPlaying(false);
      setRegions(false);
    }
  }, []);
  const focus = anatomy[region];
  const rep = reps[active];
  const first = rep.samples[0].time;
  const last = rep.samples.at(-1)!.time;
  const [time, setTime] = useState(() => (example ? first + (last - first) * 0.42 : first));
  const sample = nearestSample(rep.samples, time);
  const other = reps[overlay];
  const comparison = useMemo(() => (other ? compareBend(rep, other) : undefined), [rep, other]);
  const gap = comparison?.largest;
  const segment = phaseWindow(rep, sample);
  const deepest = useMemo(() => rep.samples.reduce((a, b) => (b.hip > a.hip ? b : a)), [rep]);
  const canLoop = segment.end > segment.start;
  const from = loop && canLoop ? segment.start : first;
  const to = loop && canLoop ? segment.end : last;
  const phases = [...new Set(rep.samples.map((s) => s.phase))];
  const index = rep.samples.indexOf(sample);
  const ghost = comparison?.matched[index];
  const layers = useMemo(
    () => ({ body: true, muscles: regions, skeleton: joints, trail }),
    [regions, joints, trail]
  );
  const trace = <PoseTrace rep={rep} sample={sample} trail={trail} other={other} ghost={ghost} />;
  const select = (next: number) => {
    setPlaying(false);
    setTime(next);
  };
  function openStudy(pose: MotionSample) {
    setActive(0);
    setOverlay(-1);
    setSelection(null);
    setJoints(false);
    setRegions(false);
    setTrail(false);
    setLoop(false);
    setMode(pose.phase === "Drive" ? "skeleton" : "muscles");
    select(pose.time);
    viewer.current?.focus({ preventScroll: true });
    viewer.current?.scrollIntoView({ block: "center" });
  }
  useEffect(() => {
    if (!playing) return;
    let previous = performance.now();
    let id: number;
    const step = (now: number) => {
      const elapsed = Math.max(0, Math.min(100, now - previous)) * speed;
      previous = now;
      setTime((value) => (value + elapsed > to ? from : value + elapsed));
      id = requestAnimationFrame(step);
    };
    const stop = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", stop);
    id = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [playing, speed, from, to]);

  return (
    <section className={onShowFrame ? "lab lab-embedded" : "lab"} aria-label="Swing lab">
      <header className="lab-heading">
        <div>
          <span className="eyebrow">{example ? "Interactive example" : "Local replay · pose estimates"}</span>
          <h2>Swing lab</h2>
        </div>
        {onExit && (
          <button type="button" className="button button-quiet" onClick={onExit}>
            <ArrowLeft aria-hidden="true" /> {example ? "Back to setup" : "Close & clear"}
          </button>
        )}
      </header>
      <div className="lab-grid">
        <div className="lab-view">
          {supports3D && (
            <div className="lab-model-bar">
              <div className="lab-models" role="group" aria-label="3D model">
                {models.map(({ id, label, Icon }) => (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={mode === id}
                    onClick={() => {
                      setSelection(null);
                      setMode(id);
                      if (id !== "muscles") setRegions(false);
                    }}
                  >
                    <Icon aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
              <span>{mode === "athlete" ? "Double-tap to reset" : "Tap to identify"} · Drag to turn</span>
              {catalog.length > 0 && (
                <AtlasFinder
                  catalog={catalog}
                  onOpen={() => setPlaying(false)}
                  onChoose={(part) => {
                    setMode(part.kind === "bones" ? "skeleton" : "muscles");
                    pick({ ...part, fromSearch: true, isolated: part.kind === "muscles" });
                  }}
                />
              )}
            </div>
          )}
          <div className="lab-stage" ref={viewer} tabIndex={-1}>
            {!supports3D ? (
              trace
            ) : (
              <ErrorBoundary fallback={trace}>
                <Suspense fallback={<div className="scene-loading">Loading movement view…</div>}>
                  <ReplayScene
                    mode={mode}
                    onCatalog={setCatalog}
                    onPick={pick}
                    sample={sample}
                    selection={selection}
                    playing={playing}
                    pose={sample.pose}
                    rep={rep}
                    compare={ghost}
                    example={example}
                    layers={layers}
                    region={region}
                  />
                </Suspense>
              </ErrorBoundary>
            )}
            <div className="lab-stage-tools">
              <span>{sample.phase}</span>
              <button
                type="button"
                aria-pressed={regions}
                onClick={() => {
                  setSelection(null);
                  setMode("muscles");
                  setRegions(!regions);
                }}
              >
                Regions
              </button>
              <button type="button" aria-pressed={joints} onClick={() => setJoints(!joints)}>
                Joints
              </button>
              <button type="button" aria-pressed={trail} onClick={() => setTrail(!trail)}>
                Wrist path
              </button>
            </div>
          </div>
          {selection && (
            <section className="lab-structure" aria-label="Selected anatomy">
              <div className="structure-heading">
                <div>
                  <span className="eyebrow">
                    {selection.kind === "bones" ? "Skeletal atlas" : "Muscle atlas"}
                  </span>
                  <h3>{anatomyLabel(selection.name)}</h3>
                </div>
                {selection.isolated && selection.kind === "muscles" && (
                  <button
                    type="button"
                    aria-label="Show skeleton"
                    title={selection.hideBones ? "Show skeleton" : "Hide skeleton"}
                    aria-pressed={!selection.hideBones}
                    onClick={() => setSelection({ ...selection, hideBones: !selection.hideBones })}
                  >
                    <Bone aria-hidden="true" size={16} />
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={selection.isolated}
                  onClick={() => setSelection({ ...selection, isolated: !selection.isolated })}
                >
                  {selection.isolated ? "Show all" : "Isolate"}
                </button>
              </div>
              {note && (
                <p>
                  {note.action} {note.context}{" "}
                  <a href={note.source} target="_blank" rel="noreferrer">
                    Anatomy reference
                  </a>
                </p>
              )}
              {!note && <p>Rotate to compare the location of this structure with nearby joints.</p>}
            </section>
          )}
          <div className="lab-player">
            {regions && (
              <div className="region-key">
                <div role="group" aria-label="Anatomy focus">
                  {(Object.keys(anatomy) as (keyof typeof anatomy)[]).map((name) => (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={region === name}
                      onClick={() => setRegion(name)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
                <span>
                  <b>{focus.primary}</b> · <b>{focus.secondary}</b>
                </span>
              </div>
            )}
            <div className="lab-tools">
              <button
                type="button"
                className="lab-play"
                aria-label={playing ? "Pause replay" : "Play replay"}
                onClick={() => setPlaying(!playing)}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              <button
                type="button"
                aria-label="Previous sample"
                disabled={!index}
                onClick={() => select(rep.samples[index - 1].time)}
              >
                <ArrowLeft />
              </button>
              <button
                type="button"
                aria-label="Next sample"
                disabled={index === rep.samples.length - 1}
                onClick={() => select(rep.samples[index + 1].time)}
              >
                <ArrowRight />
              </button>
              <span>
                {((sample.time - first) / 1000).toFixed(2)} / {((last - first) / 1000).toFixed(2)}s
              </span>
              <button
                type="button"
                disabled={!canLoop}
                aria-label="Loop current phase"
                title="Loop current phase"
                aria-pressed={loop && canLoop}
                onClick={() => {
                  setLoop(!loop);
                  if (!loop) {
                    setTime(segment.start);
                    setPlaying(true);
                  }
                }}
              >
                <Repeat />
              </button>
              <select
                aria-label="Playback speed"
                value={speed}
                onChange={(event) => setSpeed(Number(event.target.value))}
              >
                {[0.25, 0.5, 1].map((value) => (
                  <option key={value} value={value}>
                    {value}×
                  </option>
                ))}
              </select>
            </div>
            <div className="chart-legend">
              <span>Hip {Math.round(sample.hip)}°</span>
              <span>Knee {Math.round(sample.knee)}°</span>
              <small>
                {loop && canLoop
                  ? "Looping " + sample.phase
                  : comparison
                    ? "Dashed · Rep " + other.number
                    : "Drag to scrub"}
              </small>
            </div>
            <MotionChart
              rep={rep}
              sample={sample}
              comparison={comparison}
              loop={loop && canLoop ? segment : undefined}
              select={select}
            />
            <div className="lab-phases">
              {phases.map((phase) => (
                <button
                  type="button"
                  key={phase}
                  aria-pressed={sample.phase === phase}
                  onClick={() => select(rep.samples.find((s) => s.phase === phase)!.time)}
                >
                  {phase}
                </button>
              ))}
            </div>
          </div>
          {supports3D && mode !== "athlete" && <AnatomyCredits />}
        </div>
        <aside className="lab-side">
          <h3>{example ? "Example swings" : "Completed reps"}</h3>
          <div className="lab-reps">
            {reps.map((item, i) => (
              <button
                key={item.number}
                type="button"
                aria-pressed={active === i}
                onClick={() => {
                  if (i === active) return;
                  if (overlay === i) setOverlay(active);
                  select(matchPhase(sample, rep, item)?.time ?? item.samples[0].time);
                  setActive(i);
                }}
              >
                Rep {item.number}
              </button>
            ))}
          </div>
          {reps.length > 1 && (
            <label>
              Compare with
              <select value={overlay} onChange={(event) => setOverlay(Number(event.target.value))}>
                <option value="-1">Off</option>
                {reps.map(
                  (item, i) =>
                    i !== active && (
                      <option key={i} value={i}>
                        Rep {item.number}
                      </option>
                    )
                )}
              </select>
            </label>
          )}
          {other && (
            <p className="lab-comparison">
              Blue outline · Rep {other.number}.{" "}
              {ghost?.interpolated
                ? "Interpolated between frames in this phase."
                : ghost
                  ? "Matched by progress within the phase."
                  : "No matching frame for this phase."}
            </p>
          )}
          <div className="lab-readouts">
            {(["hip", "knee"] as const).map((metric) => (
              <div key={metric}>
                <span>{metric} bend</span>
                <strong>{Math.round(sample[metric])}°</strong>
                {ghost && <small>vs {Math.round(ghost[metric])}°</small>}
              </div>
            ))}
          </div>
          <AngleStudy sample={sample} example={example} />
          {gap && (
            <button type="button" className="lab-gap" onClick={() => select(gap.sample.time)}>
              <span>
                Jump to largest difference
                <small>
                  {Math.round(gap.degrees)}° of {gap.metric} bend · {gap.sample.phase}
                </small>
              </span>
              <ArrowRight />
            </button>
          )}
          {regions && (
            <div className="region-explanation">
              <span className="eyebrow">Anatomy guide</span>
              <p>{focus.note}</p>
              <small>Colours identify selected muscles. The camera cannot measure activation.</small>
            </div>
          )}
          <p>
            {example
              ? "Angles show bend from upright." +
                (trail ? " The dotted path follows the model’s wrists." : "")
              : "Bend is estimated from upright. The 3D model maps your side view onto a standard body. Depth and stance are inferred." +
                (trail ? " The path follows the model’s wrists." : "")}
          </p>
          {onShowFrame && (
            <button
              className="button button-secondary"
              type="button"
              onClick={() => {
                setPlaying(false);
                onShowFrame(sample.time);
              }}
            >
              <ScanLine /> Show in video · {(sample.time / 1000).toFixed(2)}s
            </button>
          )}
          <div className="lab-tip">
            <span className="eyebrow">
              {example ? "Movement guide" : "Phase guide"} · {sample.phase}
            </span>
            <h3>{notes[sample.phase][0]}</h3>
            <p>{notes[sample.phase][1]}</p>
            {!gap && (
              <button type="button" className="lab-peak" onClick={() => select(deepest.time)}>
                <ScanLine /> Find deepest hinge
              </button>
            )}
          </div>
          <AnatomyGuide pause={() => setPlaying(false)} onJump={example ? openStudy : undefined} />
        </aside>
      </div>
    </section>
  );
}
