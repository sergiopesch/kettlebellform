import { createRoot } from "react-dom/client";
import { ChevronsRight } from "lucide-react";
import "../../src/styles.css";
import SwingLab from "../../src/components/SwingLab";

// Mount the example lab directly. No camera, voice or pose-worker setup.
createRoot(document.getElementById("root")!).render(
  <>
    <header className="app-header">
      <h1 className="brand">
        <ChevronsRight className="brand-mark" aria-hidden="true" />
        KB FORM
      </h1>
      <span className="header-status">
        <span className="status-dot" aria-hidden="true" />
        Offline viewer
      </span>
    </header>
    <main>
      <SwingLab />
    </main>
  </>
);
