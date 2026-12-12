import { useRef, useState } from "react";
import { ArrowRight, Download, Expand, X } from "lucide-react";
import { examples } from "../lib/swingExample";
import type { MotionSample } from "../lib/repReview";
import chartUrl from "../assets/swing-atlas.webp";
import hingeUrl from "../assets/hinge-chart.webp";
import "./AnatomyGuide.css";

// These are the exact three samples exported to Cycles in docs/rendering.md.
const studySamples = [20, 36, 64].map((i) => examples[0].samples[i]);

const plates = [
  {
    title: "Hip hinge",
    image: hingeUrl,
    download: "KB-FORM-hinge.webp",
    samples: studySamples.slice(0, 1),
    description:
      "Deep backswing at 0.36 seconds. The model has 85 degrees of hip bend and 43 degrees of knee bend. Gluteus maximus and the hamstrings that cross the hip are shown on the skeleton."
  },
  {
    title: "Full swing",
    image: chartUrl,
    download: "KB-FORM-study.webp",
    samples: studySamples,
    description:
      "Two-hand swing. The hips move back as the bell passes between the thighs. The hips and knees extend during the drive. The torso is upright as the bell reaches shoulder height."
  }
];

export function AnatomyGuide({
  pause,
  onJump
}: {
  pause: () => void;
  onJump?: (sample: MotionSample) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [detail, setDetail] = useState(false);
  const [plate, setPlate] = useState(plates[0]);

  function selectPlate(next: typeof plate) {
    setPlate(next);
    setDetail(false);
  }

  return (
    <>
      <button
        type="button"
        className="lab-study"
        onClick={() => {
          pause();
          dialog.current?.showModal();
        }}
      >
        <img src={hingeUrl} width={3840} height={2160} loading="lazy" alt="" />
        <span>
          4K anatomy guide <Expand aria-hidden="true" />
        </span>
      </button>
      <dialog
        aria-label="Kettlebell swing anatomy"
        className="lab-sheet"
        ref={dialog}
        onClose={() => selectPlate(plates[0])}
      >
        <div className="sheet-controls">
          <div role="group" aria-label="Study plate" className="study-tabs">
            {plates.map((item) => (
              <button
                type="button"
                key={item.title}
                aria-pressed={plate === item}
                onClick={() => selectPlate(item)}
              >
                {item.title}
              </button>
            ))}
          </div>
          <a href={plate.image} download={plate.download}>
            <Download aria-hidden="true" /> Save 4K
          </a>
          <button type="button" onClick={() => setDetail(!detail)}>
            {detail ? "Fit guide" : "See detail"}
          </button>
          <button type="button" aria-label="Close anatomy guide" onClick={() => dialog.current?.close()}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="sheet-content" tabIndex={0} data-detail={detail}>
          <img src={plate.image} width={3840} height={2160} loading="lazy" alt={plate.description} />
        </div>
        {onJump && (
          <div className="study-jump" role="group" aria-label="Open example pose">
            <span>Open in replay</span>
            {plate.samples.map((pose) => (
              <button
                type="button"
                key={pose.time}
                onClick={() => {
                  dialog.current?.close();
                  onJump(pose);
                }}
              >
                {pose.phase} <span>{(pose.time / 1000).toFixed(2)} s</span>{" "}
                <ArrowRight aria-hidden="true" size={15} />
              </button>
            ))}
          </div>
        )}
      </dialog>
    </>
  );
}

export function AnatomyCredits() {
  return (
    <footer className="lab-credits">
      <p>
        Adapted from{" "}
        <a href="https://github.com/Z-Anatomy/Models-of-human-anatomy" target="_blank" rel="noreferrer">
          Z-Anatomy (G. Kervyn)
        </a>{" "}
        &amp;{" "}
        <a
          href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html"
          target="_blank"
          rel="noreferrer"
        >
          BodyParts3D (DBCLS)
        </a>{" "}
        ·{" "}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
          CC BY-SA 4.0
        </a>
      </p>
      <details>
        <summary aria-label="Anatomy credits">Credits</summary>
        <ul>
          <li>Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0</li>
          <li>BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan</li>
        </ul>
      </details>
    </footer>
  );
}
