"""Extract Z-Anatomy base meshes with Blender 4.3.2 and its bundled NumPy.

blender -b --factory-startup --disable-autoexec --python-exit-code 1 \
  -P scripts/extract-atlas.py -- /path/to/Startup.blend /path/to/raw.npz

Input is Z-Anatomy/Startup.blend inside Z-Anatomy.zip at commit
bed2eb03d00fa3b99a115c00557ac08033b76b85 of Z-Anatomy/Models-of-human-anatomy.
This intermediate file includes all joints, muscles and bones. Filter before
distribution and retain the source attributions and CC BY-SA terms.
"""

import argparse
from collections import defaultdict
import hashlib
from pathlib import Path
import sys

import bpy
import numpy as np


SOURCE_HASH = "9f08a17ea0115fed80b2a73ecdf0a1bc2ab2f6956f37c593ce23d513ea35afcd"
SYSTEMS = {"1: Skeletal system", "3: Joints", "4: Muscular system"}
CONNECTIVE = {"Cartilage", "Tendon", "Fascia", "Ligament"}


def read_objects(source):
    with source.open("rb") as handle:
        if hashlib.file_digest(handle, "sha256").hexdigest() != SOURCE_HASH:
            raise ValueError("Expected the pinned Z-Anatomy Startup.blend")

    # Linking, without opening the scene, avoids loading its UI and evaluating
    # subdivision modifiers. The bonus hierarchy supplies anatomical subgroups.
    with bpy.data.libraries.load(str(source), link=True) as (available, requested):
        required = SYSTEMS | {"Bonus collection"}
        missing = required.difference(available.collections)
        if missing:
            raise ValueError(f"Missing atlas collections: {sorted(missing)}")
        requested.collections = sorted(required)

    # Invert collection membership once. Calling users_collection for each
    # object would rescan all 1,944 collections for every mesh.
    groups = defaultdict(list)
    for collection in bpy.data.collections:
        for obj in collection.objects:
            groups[obj].append(collection.name)
    for obj in sorted(groups, key=lambda item: item.name):
        if (obj.type == "MESH" and not obj.name.endswith(".g")
                and len(obj.data.vertices) > 5 and SYSTEMS.intersection(groups[obj])):
            yield obj, sorted(groups[obj])


def connective_weights(obj, triangles):
    """Fraction of incident triangles whose material is connective tissue."""
    slots = np.array([slot.name in CONNECTIVE for slot in obj.material_slots])
    size = len(obj.data.vertices)
    if not slots.any():
        return np.zeros(size, dtype=np.float32)

    material = np.empty(len(triangles), dtype=np.int32)
    obj.data.loop_triangles.foreach_get("material_index", material)
    total = np.bincount(triangles.ravel(), minlength=size)
    connective = np.bincount(triangles[slots[material]].ravel(), minlength=size)
    return (connective / np.maximum(total, 1)).astype(np.float32)


def world_transform(obj):
    # Linked objects are outside the active scene and matrix_world is unset.
    # The atlas uses ordinary parenting, with an inverse at each attachment.
    if obj.parent is None:
        return obj.matrix_basis
    return world_transform(obj.parent) @ obj.matrix_parent_inverse @ obj.matrix_basis


def extract(obj):
    mesh = obj.data
    coords = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", coords)
    transform = np.array(world_transform(obj))
    vertices = coords.reshape(-1, 3) @ transform[:3, :3].T + transform[:3, 3]
    # Both coordinate systems are right-handed. Rotate Z-up to Y-up.
    vertices = vertices[:, [0, 2, 1]].astype(np.float32)
    vertices[:, 2] *= -1

    mesh.calc_loop_triangles()
    triangles = np.empty(len(mesh.loop_triangles) * 3, dtype=np.int32)
    mesh.loop_triangles.foreach_get("vertices", triangles)
    triangles = triangles.reshape(-1, 3)
    if np.linalg.det(transform[:3, :3]) < 0:
        triangles[:, [1, 2]] = triangles[:, [2, 1]]
    return vertices, triangles, connective_weights(obj, triangles)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    arrays = {}
    for obj, groups in read_objects(args.source.resolve()):
        vertices, triangles, tendon = extract(obj)
        arrays[f"{obj.name}/vertices"] = vertices
        arrays[f"{obj.name}/triangles"] = triangles
        arrays[f"{obj.name}/tendon"] = tendon
        arrays[f"{obj.name}/groups"] = np.asarray(groups, dtype=str)
    if not arrays:
        raise RuntimeError("Atlas contained no matching objects")
    with args.output.open("wb") as handle:
        np.savez(handle, **arrays)
    print(f"Exported {len(arrays) // 4} meshes to {args.output}")


if __name__ == "__main__":
    main()
