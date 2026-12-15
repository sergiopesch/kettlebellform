"""Build the synchronous ACL/PCL study from scripts/extract-atlas.py's raw.npz.

Usage: python3 scripts/build-cruciates.py /tmp/kb-atlas/raw.npz src/data/cruciates.json
See docs/cruciates.md for upstream attribution, coordinate system and limitations.
"""

import argparse
import base64
import json
from pathlib import Path

import numpy as np


# Centre of the knee in the source's Y-up coordinates, before the atlas builder
# subtracts its ground offset. Relative distances survive that translation.
KNEE = np.array([0.080, 0.4525, -0.036])
SCALE = 100_000  # 10 micrometres per step, for storage only
RINGS = 33
WIDTH = 12


def packed(values, dtype):
    return base64.b64encode(values.astype(dtype).tobytes()).decode("ascii")


def structure(raw, name):
    def read(side, key):
        return raw[f"{name}.{side}/{key}"]

    left = read("l", "vertices")
    assert np.array_equal(left * [-1, 1, 1], read("r", "vertices"))
    faces = read("l", "triangles")
    assert np.array_equal(faces[:, [0, 2, 1]], read("r", "triangles"))
    # The ACL surface occurs twice in the original. Weld identical vertices,
    # including the duplicates at the attachment caps, before rigging.
    xyz, inverse = np.unique(left, axis=0, return_inverse=True)
    triangles = inverse.reshape(-1)[faces]
    _, unique = np.unique(np.sort(triangles, axis=1), axis=0, return_index=True)
    triangles = triangles[np.sort(unique)]
    assert len(xyz) == WIDTH * RINGS and len(triangles) == 788
    # In both source meshes, the first ten triangles form the tibial cap.
    # Edge distance from this cap recovers the complete transverse rings,
    # even where the curved ligament doubles back along the vertical axis.
    edges = np.vstack([triangles[:, pair] for pair in ([0, 1], [1, 2], [2, 0])])
    _, counts = np.unique(np.sort(edges, axis=1), axis=0, return_counts=True)
    assert np.all(counts == 2)
    ring = np.full(len(xyz), -1)
    ring[triangles[:10]] = 0
    for r in range(1, RINGS):
        candidates = edges[ring[edges[:, 0]] == r - 1, 1]
        ring[candidates[ring[candidates] == -1]] = r
    assert np.array_equal(np.bincount(ring), np.full(RINGS, WIDTH))
    order = np.argsort(ring, kind="stable")
    offsets = xyz[order] - KNEE
    assert offsets[:WIDTH, 1].max() < offsets[-WIDTH:, 1].min()
    quantized = np.rint(offsets * SCALE)
    assert np.max(np.abs(quantized)) < 32768
    return {
        "name": name,
        "positions": packed(quantized, "<i2"),
        "triangles": packed(np.argsort(order)[triangles], "<u2"),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    with np.load(args.input, allow_pickle=False) as raw:
        data = {
            "credits": [
                "BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan",
                "Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0",
            ],
            "source": "https://github.com/Z-Anatomy/Models-of-human-anatomy/tree/bed2eb03d00fa3b99a115c00557ac08033b76b85",
            "license": "https://creativecommons.org/licenses/by-sa/4.0/",
            "adaptation": "KB FORM welded, recentered, quantized and rigged the knee cruciates.",
            "width": WIDTH,
            "scale": SCALE,
            "parts": [structure(raw, prefix + " cruciate ligament") for prefix in ("Anterior", "Posterior")],
        }
    args.output.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
