"""Audit the runtime geometry with NumPy and libigl 2.6.3.

    node scripts/measure-knee.mjs | python3 scripts/measure-knee.py

Each bone-pair count is the number of sampled side-frames with at least
one triangle crossing. Depth is measured from vertices to the nearest
triangle with the pseudonormal sign. Calf counts are pairs of intersecting
triangles within a single muscle head. These depend on the packed topology
and cannot measure tissue stress, contact pressure or clinical safety.
"""

import json
import sys
from itertools import combinations

import igl
import numpy as np
from igl.copyleft import cgal


def depth(vertices, points, faces):
    signed = igl.signed_distance(vertices, points, faces, igl.SIGNED_DISTANCE_TYPE_PSEUDONORMAL)[0]
    return float(-signed.min())


def measure(lines):
    header = json.loads(next(lines))
    bones, pads, calf = (header[key] for key in ("bones", "pads", "calf"))
    pairs = list(combinations(bones, 2))
    crossings = {f"{a} / {b}": 0 for a, b in pairs}
    peaks = {"meniscus": 0.0, "calf": 0.0, "tibia": 0.0}
    folds = {}
    count = 0
    for line in lines:
        row = json.loads(line)
        side = row["side"]
        topology = header["topology"][side]
        points = {k: np.asarray(x, dtype=float).reshape(-1, 3) for k, x in row["points"].items()}
        faces = {k: np.asarray(topology[k]["faces"], dtype=np.int64).reshape(-1, 3) for k in points}

        if row["muscles"]:
            total = 0
            for name in calf:
                # Restrict both vertices and complete faces in the bind frame.
                near = np.abs(topology[name]["height"]) < 95
                patch = faces[name][near[faces[name]].all(axis=1)]
                total += len(
                    cgal.remesh_self_intersections(points[name], patch, detect_only=True)[2]
                )
                for bone in bones[:2]:
                    peaks["calf"] = max(
                        peaks["calf"], depth(points[name][near], points[bone], faces[bone])
                    )
            folds[f"{row['lift']} {row['time']} {side}"] = total
        else:
            count += 1
            for a, b in pairs:
                hits = cgal.intersect_other(
                    points[a], faces[a], points[b], faces[b], detect_only=True, first_only=True
                )[0]
                crossings[f"{a} / {b}"] += int(len(hits) > 0)
            femur, tibia = bones[:2]
            proximal = np.asarray(topology[tibia]["height"]) > -56
            peaks["tibia"] = max(
                peaks["tibia"], depth(points[tibia][proximal], points[femur], faces[femur])
            )
            for pad in pads:
                for bone in bones[:2]:
                    peaks["meniscus"] = max(
                        peaks["meniscus"], depth(points[pad], points[bone], faces[bone])
                    )
    if not count or not folds:
        raise ValueError("Incomplete knee samples")
    return {
        "boneSideFrames": count,
        "crossingSideFrames": crossings,
        "peakDepthMm": peaks,
        "calfSelfIntersectingPairs": folds,
    }


if __name__ == "__main__":
    print(json.dumps(measure(sys.stdin), indent=2, allow_nan=False))
