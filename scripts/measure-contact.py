"""Reproduce contact and distortion diagnostics against the checkout in cwd.

With Node dependencies installed, NumPy and libigl 2.6.3:
    python scripts/measure-contact.py > contact.json

These directed vertex samples miss edge crossings and depend on tessellation.
An enclosed vertex may be an intended attachment. Volumes use oriented triangles
on simplified shells, so all results are geometric proxies, in millimetres or
dimensionless ratios. No depth is inferred from an image.
"""

import argparse
import base64
import json
import subprocess
from concurrent.futures import ProcessPoolExecutor
from functools import partial
from pathlib import Path

import igl
import numpy as np

# Fixed bilateral lists allow comparison even when the bone weights change.
HIP = """
Adductor minimus
Adductor brevis
Adductor longus
Adductor magnus
Gluteus maximus muscle
Gluteus medius muscle
Gluteus minimus muscle
Gracilis muscle
Iliacus muscle
Iliotibial tract
Inferior gemellus muscle
Long head of biceps femoris
Obturator externus
Obturator internus
Pectineus muscle
Piriformis muscle
Psoas major
Quadratus femoris muscle
Rectus femoris muscle
Sartorius muscle
Semimembranosus muscle
Semitendinosus muscle
Superior gemellus muscle
Tensor fasciae latae
""".strip().splitlines()

ELBOW = """
Anconeus muscle
Brachialis muscle
Brachioradialis muscle
Deep head of pronator teres
Extensor carpi radialis brevis
Extensor carpi radialis longus
Extensor digiti minimi
Extensor digitorum
Flexor carpi radialis
Flexor digitorum profundus
Humeral head of extensor carpi ulnaris
Humeral head of flexor carpi ulnaris
Humero-ulnar head of flexor digitorum superficialis
Lateral head of triceps brachii
Long head of biceps brachii
Long head of triceps brachii
Medial head of triceps brachii
Palmaris longus muscle
Short head of biceps brachii
Superficial head of pronator teres
Supinator
Ulnar head of flexor carpi ulnaris
""".strip().splitlines()

DELTOID = [
    "Acromial part of deltoid muscle",
    "Clavicular part of deltoid muscle",
    "Scapular spinal part of deltoid muscle",
]

# Query every source vertex against each target surface on the same side.
GROUPS = {
    "hipSoft": (HIP, HIP),
    "hipBones": (HIP, ["Hip bone", "Femur"]),
    "elbowSoft": (ELBOW, ELBOW),
    "elbowBones": (ELBOW, ["Humerus", "Radius", "Ulna"]),
    "deltoidHumerus": (DELTOID, ["Humerus"]),
    "tibiaFemur": (["Tibia"], ["Femur"]),
    "femurTibia": (["Femur"], ["Tibia"]),
    "patellaFemur": (["Patella"], ["Femur"]),
    "femurPatella": (["Femur"], ["Patella"]),
}
NAMES = sorted({name for group in GROUPS.values() for names in group for name in names})
SIDES = ("Left", "Right")


def depths(vertices, faces, points):
    """Return Euclidean depths for interior samples, ignoring exterior points.

    A tetrahedron has three coordinate planes and x + y + z = 8 as its faces.
    The last test point is in its bounding box but outside the tetrahedron.

    >>> v = np.array([[0.,0,0], [8.,0,0], [0.,8,0], [0.,0,8]])
    >>> f = np.array([[0,2,1], [0,1,3], [0,3,2], [1,2,3]], dtype=np.int64)
    >>> p = np.array([[1.,1,1], [2.,2,2], [2.,4,4]])
    >>> np.testing.assert_allclose(depths(v, f, p), [1, 2 / np.sqrt(3)])
    >>> np.testing.assert_allclose(volume(v + 1000, f), 512 / 6)
    """
    # Tight oriented bounds reduce false broad-phase candidates on long bones.
    points = points[np.all((points > vertices.min(0)) & (points < vertices.max(0)), axis=1)]
    if not len(points):
        return []
    axes = np.linalg.eigh(np.cov(vertices.T))[1]
    oriented, test = vertices @ axes, points @ axes
    points = points[np.all((test > oriented.min(0)) & (test < oriented.max(0)), axis=1)]
    if not len(points):
        return []
    # Classify independently of any nearest face normal or local push direction.
    inside = points[igl.winding_number(vertices, faces, points) > 0.5]
    if not len(inside):
        return []
    squared, _, _ = igl.point_mesh_squared_distance(inside, vertices, faces)
    return np.sqrt(squared)


def volume(points, faces):
    a, b, c = (points - points.mean(0))[faces].transpose(1, 0, 2)
    return np.einsum("ij,ij->", a, np.cross(b, c)) / 6


def lengths(points, edges):
    a, b = edges.T
    return np.linalg.norm(points[a] - points[b], axis=1)


def measure(points, faces, rest, edges):
    contacts = {}
    for label, (sources, targets) in GROUPS.items():
        cloud = np.vstack([points[n] for n in sources])
        owners = np.repeat(np.arange(len(sources)), [len(points[n]) for n in sources])
        hits = []
        for target in targets:
            # Do not sample a mesh against itself.
            query = cloud[owners != sources.index(target)] if target in sources else cloud
            hits.extend(depths(points[target], faces[target], query))
        hits = np.asarray(hits)
        contacts[label] = {
            "over1": int(np.sum(hits > 1)),
            "over4": int(np.sum(hits > 4)),
            "maxMm": round(float(hits.max(initial=0)), 5),
        }

    ratios, distortion = {}, {}
    for region, names in [("hip", HIP), ("elbow", ELBOW), ("deltoid", DELTOID)]:
        stretch = []
        for name in names:
            bind = rest[name]
            v = volume(points[name], faces[name]) / volume(bind, faces[name])
            ratios[name] = round(float(v), 5)
            ref = lengths(bind, edges[name])
            current = lengths(points[name], edges[name])
            # Avoid unstable ratios on submillimetre and duplicate edges.
            stretch.extend(current[ref >= 1] / ref[ref >= 1])
        stretch = np.asarray(stretch)
        distortion[region] = {
            "edges": len(stretch),
            "aboveDouble": int(np.sum(stretch > 2)),
            "belowHalf": int(np.sum(stretch < 0.5)),
            "p99": round(float(np.percentile(stretch, 99)), 5),
            "max": round(float(stretch.max()), 5),
        }
    return {"contact": contacts, "volumeRatio": ratios, "edgeRatio": distortion}


def aggregate(samples):
    result = {}
    for label in GROUPS:
        rows = [sample["contact"][label] for sample in samples]
        result[label] = {
            "over1": sum(row["over1"] for row in rows),
            "over4": sum(row["over4"] for row in rows),
            "maxMm": max(row["maxMm"] for row in rows),
        }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lift", help="Audit a single lesson, e.g. squat")
    args = parser.parse_args()
    names = [f"{name} · {side}" for name in NAMES for side in SIDES]
    capture = subprocess.run(
        ["node", Path(__file__).with_name("posed-contact.mjs"), args.lift or ""],
        input=json.dumps(names).encode(),
        stdout=subprocess.PIPE,
        check=True,
    )
    header, *frames = capture.stdout.splitlines()
    data = json.loads(header)
    topology = data["parts"]
    counts = np.cumsum([item["vertices"] for item in topology])[:-1]
    xyz = np.array([np.frombuffer(base64.b64decode(frame), np.float64) for frame in frames])
    del capture, frames
    xyz = xyz.reshape(len(data["poses"]) + 1, -1, 3)
    if not np.isfinite(xyz).all():
        raise ValueError("Non-finite atlas vertex")
    parts = np.split(xyz, counts, axis=1)
    samples, neutral = [], {}
    with ProcessPoolExecutor(max_workers=2) as pool:
        for i, side in enumerate(SIDES):
            faces, rest, edges = {}, {}, {}
            posed = [{} for _ in data["poses"]]
            for j, name in enumerate(NAMES):
                k = len(SIDES) * j + i
                f = np.array(topology[k]["faces"], dtype=np.int64).reshape(-1, 3)
                pairs = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
                edges[name] = np.unique(np.sort(pairs, axis=1), axis=0)
                faces[name] = f
                rest[name] = parts[k][0]
                for frame, values in zip(posed, parts[k][1:], strict=True):
                    frame[name] = values
            worker = partial(measure, faces=faces, rest=rest, edges=edges)
            # Also report intersections already present in the unposed atlas.
            neutral[side] = worker(rest)["contact"]
            metrics = pool.map(worker, posed, chunksize=3)
            for pose, row in zip(data["poses"], metrics, strict=True):
                samples.append({**pose, "side": side, **row})
    summary = {
        label: aggregate([s for s in samples if s["sample"] == label])
        for label in ("illustrated", "intermediate")
    }
    print(
        json.dumps(
            {"summary": summary, "bind": neutral, "samples": samples}, indent=2, allow_nan=False
        )
    )


if __name__ == "__main__":
    main()
