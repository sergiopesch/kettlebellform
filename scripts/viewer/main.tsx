import { createRoot } from "react-dom/client";
import { useState } from "react";
import "../../src/base.css";
import "../../src/styles.css";
import { MovementLab } from "../../src/components/MovementLab";
import SwingLab from "../../src/components/SwingLab";
export function Offline() {
  const [swing, setSwing] = useState(false);
  return swing ? (
    <>
      <button className="button" onClick={() => setSwing(false)}>
        ← Movement lab
      </button>
      <SwingLab />
    </>
  ) : (
    <MovementLab openSwing={() => setSwing(true)} />
  );
}
createRoot(document.getElementById("root")!).render(<Offline />);
