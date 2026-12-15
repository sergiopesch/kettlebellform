import { StrictMode, lazy, Suspense } from "react";
import { preload } from "react-dom";
import { createRoot } from "react-dom/client";
import "./base.css";
import athleteUrl from "./assets/athlete.glb?url";
import atlasUrl from "./assets/atlas.bin?url";
import { MovementLab } from "./components/MovementLab";

export const App = lazy(() => import("./App"));
export const Recorder = lazy(() => import("./components/Practice"));
const view = new URLSearchParams(location.search).get("view");
const coach = view === "anatomy" || view === "coach" || view === "clip";
// Request the two assets in parallel with Three.js on initial 3D routes.
// Match the loaders’ same-origin fetches so the preload can be reused.
if ((!coach || view === "anatomy") && typeof WebGL2RenderingContext !== "undefined") {
  for (const url of [atlasUrl, athleteUrl]) {
    preload(url, { as: "fetch", crossOrigin: "anonymous", fetchPriority: "low" });
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense fallback={<p role="status">Opening KB FORM…</p>}>
      {coach ? <App /> : <MovementLab Recorder={Recorder} />}
    </Suspense>
  </StrictMode>
);
