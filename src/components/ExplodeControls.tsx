import { ChevronDown, FoldHorizontal, UnfoldHorizontal } from "lucide-react";
import type { ExplodeRegion } from "../lib/explode";
import { regions } from "../lib/studyLink";
import type { useSeparation } from "./useSeparation";

export function ExplodeControls({ control }: { control: ReturnType<typeof useSeparation> }) {
  const { spread, targetRegion, moveTo, target, change, toggle } = control;
  const pct = Math.round(spread * 100) + "%";
  const label = target > 0 ? "Reassemble muscles" : "Restore separation";
  return (
    <div className="spread-panel" role="group" aria-label="Exploded view">
      <label className="spread-area">
        <select
          aria-label="Explode region"
          value={targetRegion}
          onChange={(event) => moveTo(event.target.value as ExplodeRegion)}
        >
          {Object.entries(regions).map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
        <ChevronDown size={14} />
      </label>
      <input
        aria-label="Muscle separation"
        aria-valuetext={pct}
        type="range"
        min="0"
        max="1"
        step=".01"
        value={spread}
        style={{ backgroundImage: "linear-gradient(90deg,var(--accent) " + pct + ",#465054 " + pct + ")" }}
        onChange={(event) => change(+event.target.value)}
      />
      <span aria-hidden="true">{pct}</span>
      <button type="button" aria-label={label} title={label} onClick={toggle}>
        {target ? <FoldHorizontal size={17} /> : <UnfoldHorizontal size={17} />}
      </button>
    </div>
  );
}
