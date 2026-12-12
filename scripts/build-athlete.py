"""Rebuild the Three.js athlete from CC0 MakeHuman assets. See docs/ATHLETE.md."""
import hashlib
import json
from pathlib import Path
import struct
import sys

import numpy as np
from scipy.spatial.transform import Rotation

SOURCES = {
    "3dobjs/base.obj":
        "8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c",
    "targets/macrodetails/caucasian-male-young.target":
        "70e228ba7164737dae664454394536fc5935fa48d333c1a97d77e2dc6eacc5f5",
    "targets/macrodetails/universal-male-young-maxmuscle-averageweight.target":
        "c171ff9cc95e96273beb3e3b1969a01988c2d4982ebc6fe04bf81cf72ee3b295",
    "targets/macrodetails/universal-male-young-maxmuscle-maxweight.target":
        "95392741389537889a37dc67a7d8453c93b30f27131e3e622bee3f30d1d8738c",
    "rigs/default.mhskel":
        "99f179bce0aa850b45d4191a1d0d234c5851f881c057439470ded3bddf729a24",
    "rigs/default_weights.mhw":
        "0f3641d651ae3d00ad6b4ccee43142edb109d3bd909d27d9e4139ef1beed8625",
    "targets/macrodetails/african-male-young.target":
        "894abc1fbb3d28543a51fef16f89d5d4bdf9aa2e1534413339811a3d47818b7d",
}
MORPHS = {
    "caucasian-male-young": .52,
    "african-male-young": .48,
    "universal-male-young-maxmuscle-averageweight": 1.08,
    "universal-male-young-maxmuscle-maxweight": .33,
}


def unit(x):
    return x / np.linalg.norm(x)


def body(folder):
    for source, digest in SOURCES.items():
        if hashlib.sha256((folder / Path(source).name).read_bytes()).hexdigest() != digest:
            raise ValueError(f"Unexpected asset {source}")
    lines = (folder / "base.obj").read_text().splitlines()
    vertices = np.array([[float(c) for c in line.split()[1:]] for line in lines if line.startswith("v ")])
    group = ""
    faces = []
    for line in lines:
        if line.startswith("g "):
            group = line[2:]
        if group == "body" and line.startswith("f "):
            faces.append([int(c.split("/")[0]) - 1 for c in line.split()[1:]])
    n = np.max(faces) + 1
    for name, factor in MORPHS.items():
        target = np.loadtxt(folder / (name + ".target"))
        vertices[target[:, 0].astype(int)] += factor * target[:, 1:]
    vertices -= [0, vertices[:n, 1].min(), 0]
    vertices *= 1.81 / np.ptp(vertices[:n, 1])

    rig = json.loads((folder / "default.mhskel").read_text())
    raw = json.loads((folder / "default_weights.mhw").read_text())["weights"]

    def joint(name):
        return vertices[rig["joints"][rig["bones"][name]["head"]]].mean(axis=0)

    # Merge helper, facial and twist bones into the nearest animated ancestor.
    pivots = {"hips": joint("pelvis.L"), "torso": joint("spine04"), "head": joint("neck02")}
    parents = {"root": "hips", "spine04": "torso", "neck02": "head"}
    side_joints = {"upperleg01": "hip", "lowerleg01": "knee", "foot": "ankle",
                   "upperarm01": "shoulder", "lowerarm01": "elbow", "wrist": "wrist"}
    for side in "LR":
        for bone, label in side_joints.items():
            name = bone + "." + side
            pivots[label + side] = joint(name)
            parents[name] = label + side
    weights = np.zeros((n, len(pivots)))
    offsets = np.zeros((n, 3))
    for name, items in raw.items():
        if not items:
            continue
        indices, influence = np.array(items).T
        mask = indices < n
        indices, influence = indices[mask].astype(int), influence[mask, None]
        ancestor = name
        while ancestor not in parents:
            ancestor = rig["bones"][ancestor]["parent"]
        weights[indices, list(pivots).index(parents[ancestor])] += influence[:, 0]
        if name.startswith("finger"):
            # Flex each phalanx in the plane of the palm to grip the handle.
            side = name[-1]
            direction = 1 if side == "L" else -1
            across = direction * (joint("finger5-1." + side) - joint("finger2-1." + side))
            palm = joint("finger3-1." + side) - joint("wrist." + side)
            axis = unit(across - unit(palm) * np.dot(unit(palm), across))
            angles = [-12, 0, 8] if name[6] == "1" else [62, 76, 61]
            shifted = vertices[indices].copy()
            for part in range(int(name[8]), 0, -1):
                origin = joint(name[:8] + str(part) + "." + side)
                bend = Rotation.from_rotvec(axis * np.deg2rad(angles[part - 1]))
                shifted = origin + bend.apply(shifted - origin)
            offsets[indices] += influence * (shifted - vertices[indices])
    positions = vertices[:n] + offsets
    # Save the palm basis so the runtime can align the grip with the handle.
    hand_basis = {}
    for side in "LR":
        wrist = pivots["wrist" + side]
        direction = 1 if side == "L" else -1
        across = direction * (joint("finger5-1." + side) - joint("finger2-1." + side))
        up = unit(wrist - joint("finger3-1." + side))
        normal = unit(np.cross(across, up))
        basis = np.array([np.cross(up, normal), up, normal])
        hand_basis[side] = basis.T.flatten().tolist()
    return positions, np.array(faces), weights, pivots, hand_basis


def export(vertices, quads, weights, pivots, hand_basis, path):
    triangles = quads[:, [0, 1, 2, 2, 3, 0]].reshape(-1, 3)
    a, b, c = vertices[triangles].transpose(1, 0, 2)
    normals = np.zeros_like(vertices)
    for indices in triangles.T:
        np.add.at(normals, indices, np.cross(b - a, c - a))
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    joints = np.argsort(-weights, axis=1)[:, :4]
    weights = np.take_along_axis(weights, joints, axis=1)
    assert np.all(weights.sum(axis=1) > 0)
    weights /= weights.sum(axis=1, keepdims=True)
    weights = np.rint(weights * 255).astype(int)
    weights[:, 0] += 255 - weights.sum(axis=1)
    joints[weights == 0] = 0

    # Flat joint hierarchy. Each animated joint receives an absolute transform.
    data = bytearray()
    views, accessors = [], []

    def accessor(values, fmt, shape, **attributes):
        dtype = {5126: "<f4", 5123: "<u2", 5121: "u1"}[fmt]
        buf = values.astype(dtype).tobytes()
        accessors.append(dict(bufferView=len(views), componentType=fmt, count=len(values),
                              type=shape, **attributes))
        views.append(dict(buffer=0, byteOffset=len(data), byteLength=len(buf)))
        data.extend(buf)
        data.extend(bytes(-len(data) % 4))
        return len(accessors) - 1

    inverse = np.repeat(np.eye(4)[None, :], len(pivots), axis=0)
    inverse[:, 3, :3] = -np.array(list(pivots.values()))
    nodes = [dict(name=name, translation=p.tolist()) for name, p in pivots.items()]
    for node in nodes:
        if node["name"].startswith("wrist"):
            node["extras"] = {"basis": hand_basis[node["name"][-1]]}
    nodes.extend([dict(name="Rig", children=list(range(len(pivots)))), dict(name="Athlete", mesh=0, skin=0)])
    # Keep the compression shorts visible in standalone glTF viewers too.
    x, y, z = vertices.T
    colors = np.tile([64, 74, 82, 255], (len(vertices), 1))
    colors[(np.abs(x) < .31) & (y < 1.078 - .1*z) & (y > .693 + .18*np.abs(x))] = [3, 5, 6, 255]
    attrs = dict(COLOR_0=accessor(colors, 5121, "VEC4", normalized=True),
                 POSITION=accessor(vertices, 5126, "VEC3", min=vertices.astype("f4").min(0).tolist(),
                                   max=vertices.astype("f4").max(0).tolist()),
                 NORMAL=accessor(normals, 5126, "VEC3"),
                 JOINTS_0=accessor(joints, 5121, "VEC4"),
                 WEIGHTS_0=accessor(weights, 5121, "VEC4", normalized=True))
    primitive = dict(attributes=attrs, indices=accessor(triangles.flatten(), 5123, "SCALAR"))
    skin = dict(inverseBindMatrices=accessor(inverse, 5126, "MAT4"), skeleton=len(pivots),
                joints=list(range(len(pivots))))
    gltf = dict(asset=dict(version="2.0", copyright="MakeHuman CC0"), scene=0,
                scenes=[dict(nodes=[len(pivots), len(pivots) + 1])], nodes=nodes,
                meshes=[dict(primitives=[primitive])], skins=[skin], accessors=accessors,
                bufferViews=views, buffers=[dict(byteLength=len(data))])
    header = json.dumps(gltf, separators=(",", ":"), allow_nan=False).encode()
    header += b" " * (-len(header) % 4)
    path.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 28 + len(header) + len(data),
                                 len(header), b"JSON") + header +
                     struct.pack("<I4s", len(data), b"BIN\0") + data)


if __name__ == "__main__":
    export(*body(Path(sys.argv[1])), Path("src/assets/athlete.glb"))
