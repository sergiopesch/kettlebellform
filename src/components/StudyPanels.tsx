import { memo, useEffect, useRef, type Ref } from "react";
import { ArrowUpRight, ChevronRight, CircleHelp, X } from "lucide-react";
import { lessons, type Movement } from "../lib/movements";
import { cover, pad, study } from "./studyDisplay";

export const Library = memo(function Library({
  index,
  pick,
  help,
  drawer
}: {
  index: number;
  pick: (i: number) => void;
  help: () => void;
  drawer: Ref<HTMLDialogElement>;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reveal = () => {
      const el = list.current;
      const item = el?.querySelector<HTMLElement>('[aria-current="true"]');
      if (!el || !item) return;
      // Scroll only this list. scrollIntoView can also move the whole page.
      const dy = item.getBoundingClientRect().top - el.getBoundingClientRect().top;
      if (dy < 0) el.scrollTop += dy;
      else if (dy + item.offsetHeight > el.clientHeight)
        el.scrollTop += dy + item.offsetHeight - el.clientHeight;
    };
    reveal();
    window.addEventListener("resize", reveal);
    return () => window.removeEventListener("resize", reveal);
  }, [index]);
  function buttons(compact: boolean) {
    return lessons.map((m, i) => (
      <button
        key={m.id}
        aria-current={i === index ? "true" : undefined}
        onClick={(e) => {
          if (compact) e.currentTarget.closest("dialog")?.close();
          pick(i);
        }}
      >
        <span>{pad(i + 1)}</span>
        <img src={cover(m)} alt="" width="66" height="66" decoding="async" />
        <strong>{m.title}</strong>
        {i === index && !compact && <ChevronRight size={16} />}
      </button>
    ));
  }
  return (
    <>
      <aside className="library" aria-label="Exercise library">
        <div className="lib-heading">
          Exercises <small>{lessons.length}</small>
        </div>
        <div className="exercise-rail" ref={list}>
          {buttons(false)}
        </div>
        <button className="lab-about" onClick={help}>
          <CircleHelp size={16} />
          Guide & credits
        </button>
      </aside>
      <dialog ref={drawer} className="lift-picker" aria-label="Exercises">
        <header>
          <h2>Exercises</h2>
          <button aria-label="Close exercises" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>
            <X />
          </button>
        </header>
        <div className="exercise-rail">{buttons(true)}</div>
        <button
          className="lab-about"
          onClick={(e) => {
            e.currentTarget.closest("dialog")?.close();
            help();
          }}
        >
          <CircleHelp size={16} />
          Guide & credits
        </button>
      </dialog>
    </>
  );
});

export const Sequence = memo(function Sequence({
  dialog,
  movement,
  phaseIndex,
  seek
}: {
  dialog: Ref<HTMLDialogElement>;
  movement: Movement;
  phaseIndex: number;
  seek: (t: number) => void;
}) {
  return (
    <dialog ref={dialog} className="sequence" aria-label="Movement sequence">
      <header>
        <div>
          <small>Movement sequence</small>
          <h2>{movement.title}</h2>
        </div>
        <button aria-label="Close sequence" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>
          <X />
        </button>
      </header>
      <div className="sequence-poses">
        {movement.steps.map(([, step, cue], i) => (
          <button
            key={step}
            aria-label={"Study " + step}
            aria-current={i === phaseIndex ? "step" : undefined}
            onClick={(e) => {
              seek(movement.frames[i]);
              e.currentTarget.closest("dialog")?.close();
            }}
          >
            <div>
              <img alt="" src={study(movement.id, i)} />
              <span>{pad(i + 1)}</span>
              <ArrowUpRight />
            </div>
            <b>{step}</b>
            <p>{cue}</p>
          </button>
        ))}
      </div>
    </dialog>
  );
});

export function BendChart({
  button,
  active,
  toggle
}: {
  button: Ref<HTMLButtonElement>;
  active: boolean;
  toggle: () => void;
}) {
  return (
    <button
      className="bend-graph"
      aria-label="Toggle joint guide"
      aria-pressed={active}
      title="Model joint bend from straight. Toggle the path on the model."
      ref={button}
      onClick={toggle}
    >
      <span />
      <b />
      <svg aria-hidden="true" viewBox="-3 0 156 44">
        <defs>
          <linearGradient id="bend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".24" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M2 9H148 M2 24H148 M2 39H148" stroke="#ffffff2a" strokeDasharray="2 3" />
        <polygon fill="url(#bend-fill)" />
        <polyline fill="none" stroke="currentColor" strokeWidth="1.8" />
        <line y1="0" y2="43" stroke="currentColor" opacity=".55" />
        <circle fill="currentColor" stroke="#1a2219" strokeWidth="1.5" r="4.25" />
      </svg>
    </button>
  );
}
