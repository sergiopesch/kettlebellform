"""Reproduce contact and distortion diagnostics against the checkout in cwd.

With Node dependencies installed, NumPy and libigl 2.6.3:
    python -m doctest scripts/measure-contact.py
    python scripts/measure-contact.py > contact.json

The diagnostics section adds unique rest-area coverage, triangle stretches
and the three deepest directed pairs in each group. Fractions are 0 to 1.
See docs/contact-evidence.md for the interpretation and limitations.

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


def depths(vertices, faces, points, *, indexed=False):
    """Return Euclidean depths for interior samples, ignoring exterior points.

    A tetrahedron has three coordinate planes and x + y + z = 8 as its faces.
    The last test point is in its bounding box but outside the tetrahedron.

    >>> v = np.array([[0.,0,0], [8.,0,0], [0.,8,0], [0.,0,8]])
    >>> f = np.array([[0,2,1], [0,1,3], [0,3,2], [1,2,3]], dtype=np.int64)
    >>> p = np.array([[1.,1,1], [2.,2,2], [2.,4,4]])
    >>> np.testing.assert_allclose(depths(v, f, p), [1, 2 / np.sqrt(3)])
    >>> np.testing.assert_allclose(volume(v + 1000, f), 512 / 6)
    """
    # Keep indices through both bounds tests to associate each hit with its
    # original vertex even when a point is inside several target surfaces.
    ids = np.flatnonzero(np.all((points > vertices.min(0)) & (points < vertices.max(0)), axis=1))
    if len(ids):
        axes = np.linalg.eigh(np.cov(vertices.T))[1]
        oriented, test = vertices @ axes, points[ids] @ axes
        ids = ids[np.all((test > oriented.min(0)) & (test < oriented.max(0)), axis=1)]
    if len(ids):
        # Classify independently of any nearest face normal or local push direction.
        ids = ids[igl.winding_number(vertices, faces, points[ids]) > 0.5]
    distances = np.empty(0)
    if len(ids):
        squared, _, _ = igl.point_mesh_squared_distance(points[ids], vertices, faces)
        distances = np.sqrt(squared)
    return (ids, distances) if indexed else distances


def edge_matrix(points, faces):
    a, b, c = points[faces].transpose(1, 0, 2)
    return np.stack((b - a, c - a), axis=2)


def reference(points, faces):
    """Flatten each rest triangle in an orthonormal tangent plane using QR."""
    flat = np.linalg.qr(edge_matrix(points, faces), mode="r")
    area = np.abs(flat[:, 0, 0] * flat[:, 1, 1]) / 2
    # Coverage includes every source face. Only the stretch calculation
    # requires an inverse. Reject rest frames with condition number ≥ 10⁶
    # or zero area before computing it.
    weights = np.bincount(faces.ravel(), np.repeat(area / 3, 3), minlength=len(points))
    large, small = np.linalg.svd(flat, compute_uv=False).T
    valid = small > 1e-6 * large
    return weights, area[valid], faces[valid], np.linalg.inv(flat[valid])


def stretches(points, ref):
    """Principal stretches measure directional changes in length.

    A rigid rotation leaves the stretches at one. The next transformation
    preserves area but stretches one axis threefold and compresses the other.
    The collinear rest triangle is excluded. Its inverse would not exist.

    >>> p = np.array([[0.,0,0], [2,0,0], [0,3,0], [4,0,0]])
    >>> ref = reference(p, np.array([[0,1,2], [0,1,3]]))
    >>> np.testing.assert_allclose(ref[0], [1,1,1,0])
    >>> np.testing.assert_allclose(stretches(p[:, [2,0,1]] + 10, ref), [[1,1]])
    >>> np.testing.assert_allclose(stretches(p * [3,1/3,1], ref), [[3,1/3]])
    """
    _, _, valid_faces, inverse = ref
    gradient = edge_matrix(points, valid_faces) @ inverse
    return np.linalg.svd(gradient, compute_uv=False)


def area_summary(areas):
    """Compute fractions after adding areas, so small patches cannot dominate.

    >>> area_summary({"areaMm2": 20, "over1Mm2": 3})["fractionOver1"]
    0.15
    """
    result = dict(areas)
    total = areas["areaMm2"]
    for key, value in areas.items():
        if key.endswith("Mm2") and key != "areaMm2":
            name = "fraction" + key[:1].upper() + key[1:-3]
            result[name] = value / total if total else None
    return result


def contact_group(sources, targets, points, faces, refs):
    """Count directed hits but credit each source vertex's area only once.

    The same target geometry appears under two names. Two source vertices
    lie inside it at depths 5 and 2 mm. Each of the three source vertices
    carries one third of the triangle's area.

    >>> p = np.array([[5.,5,5], [2,5,5], [5,-1,5]])
    >>> v = np.array([[0.,0,0], [32,0,0], [0,32,0], [0,0,32]])
    >>> f = np.array([[0,2,1], [0,1,3], [0,3,2], [1,2,3]], dtype=np.int64)
    >>> hits, area, pairs = contact_group(["s"], ["a", "b"], {"s":p, "a":v, "b":v},
    ...     {"a":f, "b":f}, {"s":reference(p, np.array([[0,1,2]]))})
    >>> hits
    {'over1': 4, 'over4': 2, 'maxMm': 5.0}
    >>> np.testing.assert_allclose([area["fractionOver1"], area["fractionOver4"]], [2/3, 1/3])
    >>> [(p["source"], p["target"], p["maxMm"]) for p in pairs]
    [('s', 'a', 5.0), ('s', 'b', 5.0)]
    """
    cloud = np.vstack([points[n] for n in sources])
    owners = np.repeat(np.arange(len(sources)), [len(points[n]) for n in sources])
    weights = np.concatenate([refs[n][0] for n in sources])
    deepest = np.zeros(len(cloud))
    hits = {"over1": 0, "over4": 0}
    pairs = []
    for target in targets:
        # Do not sample a mesh against itself.
        exclude = sources.index(target) if target in sources else -1
        query = np.flatnonzero(owners != exclude)
        indices, d = depths(points[target], faces[target], cloud[query], indexed=True)
        ids = query[indices]
        deepest[ids] = np.maximum(deepest[ids], d)
        hits["over1"] += int(np.sum(d > 1))
        hits["over4"] += int(np.sum(d > 4))
        for owner in np.unique(owners[ids]):
            peak = d[owners[ids] == owner].max()
            pairs.append({"source": sources[owner], "target": target, "maxMm": round(float(peak), 5)})
    hits["maxMm"] = round(float(deepest.max()), 5)
    coverage = area_summary(
        {
            "areaMm2": float(weights.sum()),
            "over1Mm2": float(weights[deepest > 1].sum()),
            "over4Mm2": float(weights[deepest > 4].sum()),
        }
    )
    return hits, coverage, sorted(pairs, key=lambda p: -p["maxMm"])[:3]


def principal_stretch(names, points, refs, faces):
    """Count a triangle violating both limits once in the outside area.

    The triangle with rest area 1 stretches and compresses. Its neighbour
    with area 4 stays rigid. A degenerate face is counted separately. The
    affected fraction is 1/5, even though half the valid triangles changed.

    >>> p = np.array([[0.,0,0], [2,0,0], [0,1,0], [-4,0,0], [0,-2,0]])
    >>> f = np.array([[0,1,2], [0,3,4], [0,1,3]])
    >>> q = p.copy()
    >>> q[:3] *= [3,1/3,1]
    >>> report = principal_stretch(["a"], {"a":q}, {"a":reference(p,f)}, {"a":f})
    >>> report["illConditioned"], report["validTriangles"]
    (1, 2)
    >>> np.testing.assert_allclose([report["fractionAboveDouble"],
    ...     report["fractionBelowHalf"], report["fractionOutside"]], [0.2]*3)
    """
    area = np.concatenate([refs[n][1] for n in names])
    large, small = np.vstack([stretches(points[n], refs[n]) for n in names]).T
    above, below = large > 2, small < 0.5
    return area_summary(
        {
            "illConditioned": sum(len(faces[n]) for n in names) - len(area),
            "validTriangles": len(area),
            "areaMm2": float(area.sum()),
            "aboveDoubleMm2": float(area[above].sum()),
            "belowHalfMm2": float(area[below].sum()),
            "outsideMm2": float(area[above | below].sum()),
        }
    )


def volume(points, faces):
    a, b, c = (points - points.mean(0))[faces].transpose(1, 0, 2)
    return np.einsum("ij,ij->", a, np.cross(b, c)) / 6


def lengths(points, edges):
    a, b = edges.T
    return np.linalg.norm(points[a] - points[b], axis=1)


def measure(points, faces, rest, edges, refs=None):
    if refs is None:
        refs = {n: reference(rest[n], f) for n, f in faces.items()}
    contacts, coverage, peaks = {}, {}, {}
    for label, (sources, targets) in GROUPS.items():
        contacts[label], coverage[label], peaks[label] = contact_group(
            sources, targets, points, faces, refs
        )

    ratios, distortion, principal = {}, {}, {}
    for region, names in [("hip", HIP), ("elbow", ELBOW), ("deltoid", DELTOID)]:
        principal[region] = principal_stretch(names, points, refs, faces)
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
    return {
        "contact": contacts,
        "volumeRatio": ratios,
        "edgeRatio": distortion,
        "coverage": coverage,
        "peakPairs": peaks,
        "principalStretch": principal,
    }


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


def diagnostics(samples):
    """Aggregate by rest area across all side/pose observations."""
    result = {}
    for metric in ("coverage", "principalStretch"):
        groups = {}
        for group, row in samples[0][metric].items():
            totals = {
                k: sum(s[metric][group][k] for s in samples) for k in row if not k.startswith("fraction")
            }
            groups[group] = area_summary(totals)
        result[metric] = groups
    # A pair outside its sample's top three cannot enter the global top
    # three. Retain each directed pair once, with its worst pose and side.
    grouped = {}
    for group in GROUPS:
        best = {}
        for sample in samples:
            for pair in sample["peakPairs"][group]:
                key = pair["source"], pair["target"]
                if key not in best or pair["maxMm"] > best[key]["maxMm"]:
                    best[key] = {**pair, **{k: sample[k] for k in ("id", "t", "side")}}
        grouped[group] = sorted(best.values(), key=lambda p: -p["maxMm"])[:3]
    result["peakPairs"] = grouped
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lift", help="Audit a single lesson, e.g. squat")
    parser.add_argument("--jobs", type=int, default=2, help="Worker processes (default 2)")
    parser.add_argument(
        "--midpoints",
        action="store_true",
        help="Only sample halfway between successive illustrated poses, including the wraparound",
    )
    args = parser.parse_args()
    names = [f"{name} · {side}" for name in NAMES for side in SIDES]
    capture = subprocess.run(
        [
            "node",
            Path(__file__).with_name("posed-contact.mjs"),
            args.lift or "",
            *(["--midpoints"] if args.midpoints else []),
        ],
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
    samples, neutral, bind_diagnostics = [], {}, {}
    with ProcessPoolExecutor(max_workers=args.jobs) as pool:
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
            refs = {n: reference(rest[n], f) for n, f in faces.items()}
            worker = partial(measure, faces=faces, rest=rest, edges=edges, refs=refs)
            # Also report intersections already present in the unposed atlas.
            bind = worker(rest)
            neutral[side] = bind["contact"]
            bind_diagnostics[side] = {k: bind[k] for k in ("coverage", "principalStretch", "peakPairs")}
            metrics = pool.map(worker, posed, chunksize=3)
            for pose, row in zip(data["poses"], metrics, strict=True):
                samples.append({**pose, "side": side, **row})
    subsets = {
        label: [s for s in samples if s["sample"] == label]
        for label in (("midpoint",) if args.midpoints else ("illustrated", "intermediate"))
    }
    report = {
        "summary": {label: aggregate(rows) for label, rows in subsets.items()},
        "bind": neutral,
        "samples": samples,
        "diagnostics": {label: diagnostics(rows) for label, rows in {"all": samples, **subsets}.items()},
        "bindDiagnostics": bind_diagnostics,
    }
    print(json.dumps(report, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
