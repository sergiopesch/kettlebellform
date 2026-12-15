import { ArrowLeftRight, Bone, ExternalLink, Focus, Scan, X } from "lucide-react";
import { memo } from "react";
import { segmentFamilies } from "../lib/segmentFamilies";
import { anatomyLabel } from "../lib/anatomyLabels";
import { anatomyNote } from "../lib/anatomyNotes";
import type { AtlasPart, AtlasSelection } from "../lib/atlas";

export const StructureStudy = memo(function StructureStudy({
  selection,
  catalog,
  choose,
  toggleBones,
  close
}: {
  selection: AtlasSelection;
  catalog: AtlasPart[];
  choose: (part: AtlasPart, isolated: boolean) => void;
  toggleBones: () => void;
  close: () => void;
}) {
  const note = anatomyNote(selection.name);
  const [name, side] = selection.name.split(" · ");
  const opposite = side === "Right" ? "Left" : "Right";
  const pair = side && catalog.find((p) => p.name === name + " · " + opposite && p.kind === selection.kind);
  const isolated = selection.isolated;
  const family = segmentFamilies(selection.name).find((f) => f.relation === "member");
  return (
    <section className="pick-card" aria-label="Structure study">
      <button aria-label="Close structure" onClick={close}>
        <X />
      </button>
      <small>
        {name.includes("cruciate ligament")
          ? "Ligament"
          : (family?.label ?? (selection.kind === "bones" ? "Skeleton" : "Soft tissue"))}
        {side && "  /  " + side}
      </small>
      <b>{anatomyLabel(name)}</b>
      {note && (
        <p>
          {note.action}{" "}
          <a href={note.source} target="_blank" rel="noreferrer" title="OpenStax anatomy reference">
            Source <ExternalLink size={12} />
          </a>
        </p>
      )}
      <div>
        <button onClick={() => choose(selection, !isolated)}>
          {isolated ? <Scan /> : <Focus />}
          {isolated ? "In context" : "Isolate"}
        </button>
        {isolated && selection.kind === "muscles" && (
          <button
            className="bone-context"
            title={selection.hideBones ? "Show skeleton" : "Hide skeleton"}
            aria-label="Show skeleton"
            aria-pressed={!selection.hideBones}
            onClick={toggleBones}
          >
            <Bone />
          </button>
        )}
        {pair && (
          <button onClick={() => choose(pair, isolated)}>
            <ArrowLeftRight />
            {opposite} side
          </button>
        )}
      </div>
    </section>
  );
});
