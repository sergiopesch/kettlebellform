import { ArrowLeftRight, ExternalLink, Focus, Scan, X } from "lucide-react";
import { memo } from "react";
import { anatomyNote } from "../lib/anatomyNotes";
import type { AtlasPart, AtlasSelection } from "../lib/atlas";

export const StructureStudy = memo(function StructureStudy({
  selection,
  catalog,
  choose,
  close
}: {
  selection: AtlasSelection;
  catalog: AtlasPart[];
  choose: (part: AtlasPart, isolated: boolean) => void;
  close: () => void;
}) {
  const note = anatomyNote(selection.name);
  const [name, side] = selection.name.split(" · ");
  const opposite = side === "Right" ? "Left" : "Right";
  const pair = side && catalog.find((p) => p.name === name + " · " + opposite && p.kind === selection.kind);
  const isolated = selection.isolated;
  return (
    <section className="pick-card" aria-label="Structure study">
      <button aria-label="Close structure" onClick={close}>
        <X />
      </button>
      <small>
        {selection.kind === "bones" ? "Skeleton" : "Soft tissue"}
        {side && "  /  " + side}
      </small>
      <b>{name}</b>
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
