import { anatomyLabel } from "../lib/anatomyLabels";
import { specimenYaw } from "../lib/studyFocus";
import { memo, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Check, Download, LoaderCircle, Maximize, Minimize, Minus, Plus, RotateCcw } from "lucide-react";
import type { AtlasPart, AtlasSelection } from "../lib/atlas";
import type { AnalysisFrame, AnatomyLayerState } from "../types";
import { projectPose } from "../lib/repReview";
import { createStage, loadAthlete, type SceneFrame } from "../lib/athleteScene";
import "./PoseScene.css";

const views = { "¾": -1.12, Side: -Math.PI / 2, Front: 0, Back: Math.PI };
const home = { yaw: views["¾"], pitch: 0.13, zoom: 1 };
type Stage = ReturnType<typeof createStage>;
type Focus = typeof home;

function downloadPng(image: Blob) {
  const url = URL.createObjectURL(image);
  const link = document.createElement("a");
  link.href = url;
  link.download = "kb-form-pose-4k.png";
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Allow the browser to start reading the local file before releasing it.
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

type AtlasEvents = {
  onCatalog?: (catalog: AtlasPart[]) => void;
  onPick?: (part: AtlasSelection | null) => void;
};

function Scene({
  frame,
  live = false,
  onPick,
  onCatalog
}: { frame: SceneFrame | null; live?: boolean } & AtlasEvents) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<Stage | null>(null);
  const [ready, setReady] = useState(false);
  const catalog = useRef<AtlasPart[]>([]);
  const structure = frame?.selection?.name ?? "";
  const publish = useEffectEvent((entries: AtlasPart[]) => {
    catalog.current = entries;
    onCatalog?.(entries);
  });
  const [view, setView] = useState(home);
  const [lastStructure, setLastStructure] = useState(structure);
  if (lastStructure !== structure) {
    setLastStructure(structure);
    if (view.zoom > 1 && !structure) setView({ ...view, zoom: 1 });
    if (frame?.selection?.fromSearch) {
      // Start on the selected side. Anterior and posterior structures
      // need different views to avoid hiding the target behind bone.
      setView({ ...home, yaw: specimenYaw(structure) });
    }
  }
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(document.fullscreenEnabled);
  const [download, setDownload] = useState<"idle" | "rendering" | "started">("idle");
  const [exportError, setExportError] = useState("");
  useEffect(() => {
    if (download !== "started") return;
    const timer = window.setTimeout(() => setDownload("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [download]);
  const savePose = async () => {
    const current = stage.current;
    if (!frame || !current || download === "rendering") return;
    setDownload("rendering");
    setExportError("");
    try {
      const image = await current.exportPng();
      if (stage.current !== current) return;
      downloadPng(image);
      setDownload("started");
    } catch (reason) {
      if (stage.current !== current) return;
      setDownload("idle");
      setExportError(reason instanceof Error ? reason.message : "Unable to export this pose. Try again.");
    }
  };
  useEffect(() => {
    const changed = () => setExpanded(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  const toggleSize = async () => {
    const viewer = canvas.current?.closest(".lab-view, .scene-wrap");
    if (!viewer) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await viewer.requestFullscreen();
    } catch {
      setCanExpand(false);
    }
  };
  const [error, setError] = useState(false);
  const drag = useRef<{ x: number; y: number; view: Focus; id: number } | null>(null);
  useEffect(() => {
    const element = canvas.current!;
    let cancelled = false;
    const lose = () => setError(true);
    element.addEventListener("webglcontextlost", lose);
    loadAthlete(!live)
      .then((model) => {
        if (cancelled) return;
        stage.current = createStage(element, model, live);
        if (model.atlas) publish(model.atlas.catalog);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) lose();
      });
    return () => {
      cancelled = true;
      element.removeEventListener("webglcontextlost", lose);
      stage.current?.dispose();
      stage.current = null;
    };
  }, [live]);
  const resize = useEffectEvent(() => stage.current?.view(view.yaw, view.pitch, view.zoom));
  useEffect(() => {
    if (!ready) return;
    const observer = new ResizeObserver(() => resize());
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, [ready]);
  useEffect(() => {
    if (ready) stage.current?.view(view.yaw, view.pitch, view.zoom);
  }, [ready, view]);
  useEffect(() => {
    if (ready) stage.current?.update(frame);
  }, [frame, ready]);
  if (error) throw new Error("Unable to display 3D model");
  return (
    <div className="pose-scene">
      <canvas
        ref={canvas}
        aria-label="3D swing model"
        data-rendered={ready && !!frame}
        style={{ visibility: frame ? "visible" : "hidden" }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, view, id: event.pointerId };
        }}
        onPointerMove={(event) => {
          const d = drag.current;
          if (!d || d.id !== event.pointerId || Math.hypot(event.clientX - d.x, event.clientY - d.y) < 5)
            return;
          setView({
            ...d.view,
            yaw: d.view.yaw - (event.clientX - d.x) * 0.012,
            pitch: Math.min(0.88, Math.max(0.02, d.view.pitch + (event.clientY - d.y) * 0.009))
          });
        }}
        onPointerUp={(event) => {
          const d = drag.current;
          if (
            !live &&
            d &&
            d.id === event.pointerId &&
            Math.hypot(event.clientX - d.x, event.clientY - d.y) < 5
          ) {
            const name = stage.current?.identify(event.clientX, event.clientY) ?? "";
            if (!name && structure && view.zoom > 1) setView({ ...view, zoom: 1 });
            const part = catalog.current.find((item) => item.name === name);
            onPick?.(part ? { ...part, isolated: false } : null);
          }
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onDoubleClick={() => setView(home)}
      />
      {structure && (
        <div className="structure-label">
          <span role="status">{anatomyLabel(structure)}</span>
          <button
            type="button"
            onClick={() =>
              setView({ ...view, zoom: view.zoom > 1.8 ? 1 : (stage.current?.zoomFor(structure) ?? 3) })
            }
          >
            {view.zoom > 1.8 ? "Fit" : "Inspect"}
          </button>
          <button
            type="button"
            aria-label="Clear selection"
            onClick={() => {
              stage.current?.clearSelection();
              if (view.zoom > 1) setView({ ...view, zoom: 1 });
              onPick?.(null);
            }}
          >
            ×
          </button>
        </div>
      )}
      {ready && !frame && (
        <div className="scene-loading" role="status">
          Waiting for a clear side view
        </div>
      )}
      {!ready ? (
        <div className="scene-loading" role="status">
          Loading 3D model…
        </div>
      ) : (
        <>
          <div className="scene-footer">
            <div className="scene-views" role="group" aria-label="Camera view">
              {Object.entries(views).map(([label, yaw]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={view.yaw === yaw}
                  aria-label={label === "¾" ? "Three-quarter view" : label + " view"}
                  onClick={() => setView({ ...view, yaw, pitch: yaw === home.yaw ? home.pitch : 0.04 })}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="orbit-hint">Drag to rotate</span>
            <button
              type="button"
              className="button scene-export"
              disabled={!frame || download === "rendering"}
              aria-busy={download === "rendering"}
              aria-label="Download 4K PNG"
              title={
                structure && view.zoom > 1
                  ? "Save this close-up at 3840 × 2160."
                  : "Save the full 3D pose at 3840 × 2160. Camera and video footage are excluded."
              }
              onClick={savePose}
            >
              {download === "rendering" ? (
                <LoaderCircle />
              ) : download === "started" ? (
                <Check />
              ) : (
                <Download />
              )}
              <span>
                4K<span className="scene-export-type"> PNG</span>
              </span>
            </button>
          </div>
          <div role="status" className="visually-hidden">
            {download === "rendering"
              ? "Rendering 4K pose…"
              : download === "started"
                ? "4K PNG download started."
                : ""}
          </div>
          {exportError && (
            <div className="scene-export-error" role="alert">
              {exportError}
            </div>
          )}
          <div className="scene-zoom">
            {canExpand && (
              <button
                type="button"
                aria-label={expanded ? "Exit full screen" : "Full screen"}
                onClick={toggleSize}
              >
                {expanded ? <Minimize /> : <Maximize />}
              </button>
            )}
            <button
              type="button"
              aria-label="Zoom in"
              disabled={view.zoom >= (structure ? 48 : 1.8)}
              onClick={() =>
                setView({
                  ...view,
                  zoom: Math.min(structure ? 48 : 1.8, view.zoom + (view.zoom >= 1.8 ? view.zoom * 0.2 : 0.2))
                })
              }
            >
              <Plus />
            </button>
            <button type="button" aria-label="Reset view" onClick={() => setView(home)}>
              <RotateCcw />
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              disabled={view.zoom <= 0.8}
              onClick={() =>
                setView({
                  ...view,
                  zoom: Math.max(0.8, view.zoom - (view.zoom > 2 ? view.zoom * 0.17 : 0.2))
                })
              }
            >
              <Minus />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export const ReplayScene = memo(function ReplayScene({
  onCatalog,
  onPick,
  ...frame
}: SceneFrame & AtlasEvents) {
  return <Scene frame={frame} onCatalog={onCatalog} onPick={onPick} />;
});

export function PoseScene({
  analysis,
  layers,
  aspect
}: {
  analysis: AnalysisFrame | null;
  layers: AnatomyLayerState;
  aspect: number;
}) {
  const frame = useMemo(
    () =>
      analysis
        ? {
            pose: projectPose(analysis, aspect),
            layers,
            attempt: analysis.attemptStart
          }
        : null,
    [analysis, aspect, layers]
  );
  return <Scene live frame={frame} />;
}
