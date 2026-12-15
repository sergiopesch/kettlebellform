"""Fit sparse pose-space offsets in millimetres to the shipped atlas.

Only the bake needs libigl, NumPy and SciPy. See docs/atlas.md. The solver is
an illustrative soft-tissue correction, not an inverse dynamics model.
"""

import argparse
import base64
import gzip
import json
import re
import struct
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import igl
import numpy as np
from scipy import sparse
from scipy.sparse.linalg import splu
from scipy.spatial.transform import Rotation


class Atlas:
    def __init__(self, source, side):
        self.joints = source["joints"]
        self.rest, self.faces, self.ids, self.weights, self.starts = {}, {}, {}, {}, {}
        for surface in source["surfaces"]:

            def raw(key, dtype, width, surface=surface):
                return np.frombuffer(base64.b64decode(surface[key]), dtype=dtype).reshape(-1, width)

            vertices = raw("position", "<f4", 3).astype(float) * 1000
            index = raw("index", "<u4", 1).flatten().astype(np.int64)
            ids = raw("skinIndex", "u1", 4)[:, :2]
            weights = raw("skinWeight", "u1", 4)[:, :2].astype(float) / 255
            for part in surface["bounds"]:
                label = source["names"][part["id"]]
                if not label.endswith(" · " + side):
                    continue
                name = label.split(" · ")[0]
                start = part["firstVertex"]
                end = start + part["vertices"]
                offset = part["start"]
                self.rest[name] = vertices[start:end]
                self.faces[name] = (index[offset : offset + part["count"]] - start).reshape(-1, 3)
                self.ids[name] = ids[start:end]
                self.weights[name] = weights[start:end]
                self.starts[name] = start
        self.transforms = {}
        for key, values in source["poses"].items():
            t = np.array(values).reshape(-1, 4, 4).transpose(0, 2, 1).copy()
            t[:, :3, 3] *= 1000
            self.transforms[key] = t

    def blend(self, name, key):
        transforms = self.transforms[key][self.ids[name]]
        return (transforms * self.weights[name][:, :, None, None]).sum(axis=1)

    def pose(self, name, key):
        t = self.blend(name, key)
        return mul(t[:, :3, :3], self.rest[name]) + t[:, :3, 3]

    def orientation(self, key, parent, child):
        t = self.transforms[key]
        a, b = (t[self.joints.index(name), :3, :3] for name in (parent, child))
        return Rotation.from_matrix(a.T @ b).as_quat()


HIP = [
    "Adductor brevis",
    "Adductor magnus",
    "Adductor longus",
    "Adductor minimus",
    "Pectineus muscle",
    "Tensor fasciae latae",
    "Gluteus minimus muscle",
    "Iliacus muscle",
    "Psoas major",
    "Rectus femoris muscle",
    "Sartorius muscle",
    "Iliotibial tract",
    "Piriformis muscle",
    "Semitendinosus muscle",
    "Semimembranosus muscle",
    "Long head of biceps femoris",
    "Gluteus maximus muscle",
    "Gluteus medius muscle",
    "Gracilis muscle",
    "Inferior gemellus muscle",
    "Obturator externus",
    "Obturator internus",
    "Quadratus femoris muscle",
    "Superior gemellus muscle",
]
ELBOW = [
    "Anconeus muscle",
    "Brachialis muscle",
    "Brachioradialis muscle",
    "Deep head of pronator teres",
    "Flexor carpi radialis",
    "Humeral head of flexor carpi ulnaris",
    "Humero-ulnar head of flexor digitorum superficialis",
    "Lateral head of triceps brachii",
    "Long head of biceps brachii",
    "Long head of triceps brachii",
    "Medial head of triceps brachii",
    "Palmaris longus muscle",
    "Short head of biceps brachii",
    "Superficial head of pronator teres",
    "Supinator",
    "Ulnar head of flexor carpi ulnaris",
    "Extensor carpi radialis brevis",
    "Extensor carpi radialis longus",
    "Extensor digiti minimi",
    "Extensor digitorum",
    "Flexor digitorum profundus",
    "Humeral head of extensor carpi ulnaris",
]
BONES = {"hip": ["Hip bone", "Femur"], "elbow": ["Humerus", "Radius", "Ulna"]}


def mul(a, b):
    return np.einsum("nij,nj->ni", a, b)


def norm(x):
    return np.linalg.norm(x, axis=1)


def rot(a):
    """Closest proper rotation. A reflection would turn a fold inside out."""
    u, _, vt = np.linalg.svd(a)
    u[np.linalg.det(u @ vt) < 0, :, 2] *= -1
    return u @ vt


def distance(p, v, faces):
    # Reject local back-facing hits that the winding test places outside.
    dist, triangle, c, _ = igl.signed_distance(p, v, faces, igl.SIGNED_DISTANCE_TYPE_PSEUDONORMAL)
    interior = dist < 0
    if interior.any():
        dist[interior] *= np.where(igl.winding_number(v, faces, p[interior]) > 0.5, 1, -1)
    return dist, triangle, c


def mobility(joint, name, height):
    # Taper to the fixed trunk and distal joints in this atlas's bind space.
    if joint == "elbow":
        lo, rise, hi, fall = 815, 38, 1280, 52
    elif re.match("Long head of biceps femoris|Semitendinosus|Semimembranosus", name):
        lo, rise, hi, fall = 424, 40, 806, 17
    elif name == "Iliotibial tract":
        lo, rise, hi, fall = 590, 70, 982, 38
    elif name == "Adductor magnus":
        lo, rise, hi, fall = 425, 29, 818, 20
    else:
        lo, rise, hi, fall = 510, 48, 1010, 45
    return np.clip((height - lo) / rise, 0, 1) * np.clip((hi - height) / fall, 0, 1)


def solve(atlas, joint, key):
    muscles = HIP if joint == "hip" else ELBOW
    bone_names = BONES[joint]
    vertices, triangles = atlas.rest, atlas.faces
    count = [len(vertices[n]) for n in muscles]
    starts = np.cumsum([0] + count[:-1])
    f = np.concatenate([triangles[n] + s for n, s in zip(muscles, starts)])
    rest = np.concatenate([vertices[n] for n in muscles])
    posed = np.concatenate([atlas.pose(n, key) for n in muscles])
    skin = np.concatenate([atlas.blend(n, key)[:, :3, :3] for n in muscles])
    w = np.concatenate([mobility(joint, n, vertices[n][:, 1]) for n in muscles])
    owner = np.repeat(np.arange(len(muscles)), count)
    size_total = len(rest)

    # Per-component volume gradients, anchor origin at barycenter
    def volume_gradient(x):
        c = np.array([np.bincount(owner, s) / count for s in x.T]).T
        a, b, c = (x - c[owner])[f].transpose(1, 0, 2)
        g = np.zeros_like(x)
        for i, u, v in [(0, b, c), (1, c, a), (2, a, b)]:
            np.add.at(g, f[:, i], np.cross(u, v) / 6)
        return g, np.bincount(owner[f[:, 0]], np.einsum("ij,ij->i", a, np.cross(b, c)) / 6)

    _, rest_volume = volume_gradient(rest)
    # Build the weighted one-ring Laplacian once per pose. Fidelity to the
    # original skinned positions removes the translation null space.
    edges = np.unique(
        np.sort(np.concatenate([f[:, [a, b]] for a, b in [(0, 1), (1, 2), (2, 0)]]), axis=1),
        axis=0,
    )
    i, j = edges.T
    bind_edge = rest[i] - rest[j]
    length = norm(bind_edge)
    weight = np.clip(9 / np.maximum(length, 1), 0.4, 4)
    adjacency = sparse.coo_matrix((weight, (i, j)), shape=(size_total, size_total)).tocsr()
    laplacian = sparse.csgraph.laplacian(adjacency + adjacency.T)
    # Pin the ends more firmly to limit attachment drift.
    fidelity = 0.17 + np.minimum(100, 2 * (1 - w) ** 2 / (0.005 + w))
    for n, start, size in zip(muscles, starts, count):
        region = slice(start, start + size)
        # Approximate attachment zones at the two longitudinal tips.
        axis = np.linalg.eigh(np.cov(vertices[n].T))[1][:, -1]
        along = vertices[n] @ axis
        end = np.minimum(along - along.min(), along.max() - along)
        fidelity[region] += 4 * np.maximum(0, 1 - end / 7) ** 2
    factor = splu((laplacian + sparse.diags(fidelity)).tocsc())
    # Diffuse sparse contact and volume corrections over each shell with
    # a screened Laplacian. No edges are shared between different muscles.
    smooth = splu((0.45 * laplacian + sparse.diags(1 + fidelity)).tocsc())
    initial_rotation = rot(skin)
    x = posed.copy()

    def deform(x):
        # ARAP local step. The small rotation prior stabilises nearly
        # collinear neighbourhoods at thin insertions.
        cov = np.zeros((size_total, 3, 3))
        outer = (x[i] - x[j])[:, :, None] * bind_edge[:, None, :] * weight[:, None, None]
        np.add.at(cov, i, outer)
        np.add.at(cov, j, outer)
        R = rot(cov + initial_rotation * 10)
        # Global step. Fit both endpoint rotations on each undirected edge.
        diff = mul((R[i] + R[j]) * 0.5, bind_edge) * weight[:, None]
        rhs = posed * fidelity[:, None]
        np.add.at(rhs, i, diff)
        np.add.at(rhs, j, -diff)
        return factor.solve(rhs)

    def restore_volume(x):
        g, current_volume = volume_gradient(x)
        step = smooth.solve(g) * w[:, None]
        denom = np.bincount(owner, np.sum(step * g, 1)) + 1e-6
        delta = np.clip((rest_volume - current_volume) / denom, -10, 10)[owner, None] * step
        return x + delta / np.maximum(1, norm(delta)[:, None] / 2)

    region = w > 0
    bones = {b: atlas.pose(b, key) for b in bone_names}
    limits = {
        b: np.clip(distance(rest[region], vertices[b], triangles[b])[0], -0.25, 0) for b in bone_names
    }

    def resolve_bones(x, spread=False):
        correction = np.zeros_like(x)
        for b in bone_names:
            d, _, c = distance(x[region], bones[b], triangles[b])
            correction[region] += (c - x[region]) * np.where(
                d < limits[b], (d - limits[b]) / np.minimum(d, -1e-5), 0
            )[:, None]
        if spread:
            correction = 0.75 * correction + 1.2 * smooth.solve(correction)
        return x + correction

    def resolve_tissues(x, spread=False):
        delta = np.zeros_like(x)
        hits = np.zeros(len(x))
        for q, b in enumerate(muscles):
            start = starts[q]
            v = x[start : start + count[q]]
            lo = v.min(0)
            hi = v.max(0)
            test = np.where((owner != q) & (w > 0) & np.all((x < hi) & (x > lo), 1))[0]
            if not len(test):
                continue
            # Two conservative broad phases keep winding tests local.
            axes = np.linalg.eigh(np.cov(v.T))[1]
            cv = v @ axes
            pv = x[test] @ axes
            test = test[((pv > cv.min(0)) & (pv < cv.max(0))).all(1)]
            if not len(test):
                continue
            p = x[test]
            ds, triangle, near = distance(p, v, triangles[b])
            vtx = np.where(ds < -0.15)[0]
            if not len(vtx):
                continue
            push = near[vtx] - p[vtx]
            ii = test[vtx]
            # Distribute projection between the point and its opposite face
            abc = triangles[b][triangle[vtx]]
            a1, a2, a3 = v[abc].transpose(1, 0, 2)
            bary = igl.barycentric_coordinates(near[vtx], a1, a2, a3)
            jj = abc + start
            ratios = bary * w[jj]
            scale = 1 / np.maximum(1, w[ii] + np.sum(ratios * bary, axis=1))
            push *= scale[:, None]
            np.add.at(delta, jj, -push[:, None, :] * ratios[:, :, None])
            np.add.at(hits, jj, ratios)
            delta[ii] += push * w[ii, None]
            hits[ii] += 1
        change = delta / np.maximum(1, hits[:, None])
        if spread:
            change = 0.8 * change + smooth.solve(change)
        return x + 0.94 * change

    # Rank-deficient or nearly collapsed edges also need a lower bound.
    # Iterate both limits together with contact so repairing an overlong
    # edge does not simply pull the vertex back into its neighbour.
    active = (w[i] + w[j]) > 0

    def regularize(x, n):
        for _ in range(n):
            size = norm(x[i] - x[j])
            excess = size - np.clip(size, 0.68 * length, 1.36 * length + 0.05)
            mask = active & (abs(excess) > 0.001)
            if not mask.any():
                break
            a, b = i[mask], j[mask]
            scale = excess[mask] / np.maximum(0.001, size[mask]) / np.maximum(0.1, w[a] + w[b])
            step = (x[a] - x[b]) * scale[:, None]
            changes = np.zeros_like(x)
            np.add.at(changes, a, -step)
            np.add.at(changes, b, step)
            hits = np.bincount(np.concatenate((a, b)), minlength=len(x))
            x += changes * (1.25 * w / np.maximum(1, hits))[:, None]
        return x

    for iteration in range(10):
        x = deform(x)
        for _ in range(2):
            x = restore_volume(x)
        if iteration >= 1:
            x = resolve_tissues(x, True)
        x = resolve_bones(x, True)
    x = posed + (x - posed) * w[:, None]
    for iteration in range(9):
        if iteration < 6:
            x = restore_volume(x)
        x = regularize(x, 5)
        x = resolve_bones(resolve_tissues(x, iteration < 6), iteration < 6)
    x = regularize(x, 4)
    x[~region] = posed[~region]
    displacement = mul(np.linalg.inv(skin), x - posed)
    magnitude = norm(displacement)
    displacement /= np.maximum(1, magnitude[:, None] / 50)
    return displacement


# Coordinates use the joint frame, so the same correction follows the body
# when the viewer rotates it or a lesson is played backwards.
def samples(joint, side):
    if joint == "hip":
        return [
            "swing0.61",
            "push0.18",
            "curl0",
            "squat0.79",
            "rdl0.48",
            "split0.5",
            "swing0.37",
            "squat0.29",
            "rdl0.28",
            "swing0.19",
            "squat0.48",
            "row0",
            "deadlift0",
            "march0.75" if side == "L" else "march0.25",
            "split0" if side == "L" else "split0.29",
            "march0.25" if side == "L" else "march0.75",
        ]
    keys = ["swing0.61", "curl0", "deadlift0", "squat0.48", "curl0.27", "curl0.5"]
    return keys + (
        ["row0", "march0.75", "press0"]
        if side == "L"
        else [
            "press0.51",
            "press0.8",
            "row0",
            "row0.28",
            "row0.49",
            "press0",
            "press0.31",
            "push0.34",
        ]
    )


def pack(atlas, joint, side, pool):
    suffix = side[0]
    parent = "hips" if joint == "hip" else "shoulder" + suffix
    child = joint + suffix
    keys = samples(joint, suffix)
    targets = np.stack([atlas.orientation(k, parent, child) for k in keys])
    # Gaussian on projective quaternions with a smooth gate to zero at
    # bind. Separate scales avoid damping all the near-straight controls.
    # The product gate preserves symmetry and positive semidefiniteness.
    width = 0.052
    onset = 0.001
    gate = 1 - np.exp((targets[:, 3] ** 2 - 1) / onset)
    gram = np.exp(((targets @ targets.T) ** 2 - 1) / width) * np.outer(gate, gate)
    inverse = np.linalg.inv(gram + np.eye(len(keys)) * 0.001)
    futures = [pool.submit(solve, atlas, joint, k) for k in keys]
    shapes = np.stack([f.result() for f in futures])
    if not np.isfinite(shapes).all():
        raise ValueError("Invalid fitted offsets")
    indices = np.concatenate(
        [atlas.starts[n] + np.arange(len(atlas.rest[n])) for n in (HIP if joint == "hip" else ELBOW)]
    )
    # Use the smallest 0.05 mm multiple per vertex that covers every
    # control on all three axes. Rounding the small offsets with a global
    # 0.4 mm grid was particularly visible on short, nearly rigid edges.
    step = 0.05
    scales = np.maximum(1, np.ceil(np.max(np.abs(shapes), axis=(0, 2)) / (127 * step)))
    if np.max(scales) > 8:
        raise ValueError("Out-of-range corrective displacement")
    deltas = np.rint(shapes / (step * scales[None, :, None])).astype("i1")
    keep = np.flatnonzero(np.any(deltas != 0, axis=(0, 2)))
    keep = keep[np.argsort(indices[keep])]
    print(child, len(keep), "vertices", len(keys), "controls", flush=True)
    header = {
        "parent": parent,
        "child": child,
        "targets": targets.round(10).tolist(),
        "width": width,
        "onset": onset,
        "inverse": inverse.round(9).tolist(),
        "step": step / 1000,
        "adaptive": True,
        "relativeIndices": True,
        "count": len(keep),
    }
    # The sorted indices are mostly consecutive. Delta-coding before
    # gzip reduces their size without changing any geometry or precision.
    offsets = np.diff(indices[keep], prepend=0).astype("<u4")
    return header, offsets.tobytes() + scales[keep].astype("u1").tobytes() + deltas[:, keep].tobytes()


def bake():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("samples", type=Path)
    parser.add_argument("atlas", type=Path)
    parser.add_argument("--jobs", type=int, default=2)
    args = parser.parse_args()
    source = json.loads(args.samples.read_bytes())
    raw = gzip.decompress(args.atlas.read_bytes())
    end = 4 + struct.unpack_from("<I", raw)[0]
    header = json.loads(raw[4:end])
    old = header.pop("correctives", None)
    data = raw[end:]
    if old:
        data = data[: old["offset"]]
    controls = []
    header["correctives"] = {"offset": len(data), "groups": controls}
    with ProcessPoolExecutor(max_workers=args.jobs) as pool:
        for joint in ("hip", "elbow"):
            for side in ("Left", "Right"):
                control, payload = pack(Atlas(source, side), joint, side, pool)
                controls.append(control)
                data += payload
    info = json.dumps(header, separators=(",", ":")).encode()
    args.atlas.write_bytes(
        gzip.compress(struct.pack("<I", len(info)) + info + data, compresslevel=9, mtime=0)
    )


if __name__ == "__main__":
    bake()
