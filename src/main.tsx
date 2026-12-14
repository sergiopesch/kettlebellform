import { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { MovementLab } from "./components/MovementLab";

export const App = lazy(() => import("./App"));
export const Recorder = lazy(() => import("./components/Practice"));
const view = new URLSearchParams(location.search).get("view");
const coach = view === "anatomy" || view === "coach" || view === "clip";
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense fallback={<p role="status">Opening KB FORM…</p>}>
      {coach ? <App /> : <MovementLab Recorder={Recorder} />}
    </Suspense>
  </StrictMode>
);
