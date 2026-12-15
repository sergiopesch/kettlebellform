"""Render KB FORM's anatomy studies using Cycles. See docs/rendering.md."""
import argparse
import json
from math import radians
from pathlib import Path
import struct

import bpy
from mathutils import Vector, Matrix
import numpy as np


def material(name, color, rough=.46, metal=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = [*color, 1]
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = metal
    return mat


def textured(mat, strength, spacing):
    tree = mat.node_tree
    link = tree.links.new
    shader = tree.nodes.get("Principled BSDF")

    def node(kind):
        return tree.nodes.new("ShaderNode" + kind)

    def grain(coords, scale, detail):
        noise = node("TexNoise")
        noise.inputs["Scale"].default_value = scale
        noise.inputs["Detail"].default_value = detail
        noise.inputs["Roughness"].default_value = .58
        link(coords, noise.inputs["Vector"])
        return noise.outputs["Fac"]

    def mapped(value, low, high):
        remap = node("MapRange")
        remap.inputs["From Min"].default_value = .28
        remap.inputs["From Max"].default_value = .72
        remap.inputs["To Min"].default_value = low
        remap.inputs["To Max"].default_value = high
        link(value, remap.inputs["Value"])
        return remap.outputs[0]

    if mat.name == "muscles":
        # Longitudinal streaks follow the atlas' approximate fascicle axes.
        # Two scales keep bundles legible in a small study and add finer
        # relief in the full-resolution Cycles plates.
        attribute = node("Attribute")
        attribute.attribute_name = "transverse"
        coords = attribute.outputs["Vector"]
        bundles = grain(coords, 134, 1.2)
        fine = grain(coords, spacing, 1.4)
        composite = node("MixRGB")
        composite.inputs[0].default_value = .37
        link(bundles, composite.inputs[1])
        link(fine, composite.inputs[2])
        relief = composite.outputs[0]
        color = mapped(relief, .38, 1.26)
        shader.inputs["Coat Weight"].default_value = .055
        shader.inputs["Coat Roughness"].default_value = .4
    else:
        relief = grain(node("TexCoord").outputs["Object"], spacing, 3)
        color = mapped(relief, .69, .94)
    bump = node("Bump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = .00064
    link(relief, bump.inputs["Height"])
    link(bump.outputs[0], shader.inputs["Normal"])
    if mat.name in ("bones", "muscles"):
        flesh = node("Attribute")
        flesh.attribute_name = "tint"
        # The original atlas marks connective tissue on the vertices.
        # Smooth the tendon and articular regions, preserving their tint.
        link(mapped(flesh.outputs["Alpha"], .52, .35), shader.inputs["Roughness"])
        mix = node("MixRGB")
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1
        link(flesh.outputs["Color"], mix.inputs[1])
        link(color, mix.inputs[2])
        link(mix.outputs[0], shader.inputs["Base Color"])
    return mat


def new_object(name, data):
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    return obj


def load(filename):
    with open(filename, "rb") as stream:
        length, = struct.unpack("<I", stream.read(4))
        info = json.loads(stream.read(length))
        for entry in info["meshes"]:
            data = np.fromfile(stream, "<f4", entry["n"] * 8).reshape(-1, 8)
            tris = np.fromfile(stream, "<u4", entry["indices"]).reshape(-1, 3)
            yield entry, data, tris, info


def geometry(name, data, tris, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(data))
    mesh.vertices.foreach_set("co", np.ascontiguousarray(data[:, :3]).ravel())
    mesh.loops.add(tris.size)
    mesh.loops.foreach_set("vertex_index", np.ascontiguousarray(tris, dtype=np.int32).ravel())
    mesh.polygons.add(len(tris))
    mesh.polygons.foreach_set("loop_start", np.arange(0, tris.size, 3, dtype=np.int32))
    mesh.polygons.foreach_set("use_smooth", np.ones(len(tris), dtype=bool))
    if name in ("bones", "muscles"):
        t = data[:, 5:6]
        t = t*t*(3-2*t)
        if name == "bones":
            rgb = [1.0, .84, .65] * (1-t) + [.54, .74, .83] * t
        else:
            # Index into a stable noise slice per structure. A posed world
            # coordinate would make the texture slide across successive poses.
            part = data[:, 6:7]
            uv = np.column_stack((data[:, 3:5], .032 * part)).astype("f")
            fibres = mesh.attributes.new("transverse", "FLOAT_VECTOR", "POINT")
            fibres.data.foreach_set("vector", uv.ravel())
            variation = .5 + .44 * np.sin(part * 4.1)
            belly = [.285, .017, .014] + variation * [.23, .046, .025]
            rgb = belly * (1-t) + [.97, .83, .69] * t
        colors = np.column_stack((rgb, t)).astype("f")
        tint = mesh.color_attributes.new(name="tint", type="FLOAT_COLOR", domain="POINT")
        tint.data.foreach_set("color", colors.ravel())
    mesh.update()
    obj = new_object(name, mesh)
    mesh.materials.append(mat)
    return obj


# The same transforms are used for the meshes and for the joint markers.
HINGE = [(129, -.68, "full"), (100, .53, "extensors")]
SWING = [(130, -1.59, "full"), (78, -.11, "bones"), (62, 1.13, "full")]


def figures(paths, layout):
    bone = textured(material("bones", [1, 1, 1], .47), .18, 580)
    muscle = textured(material("muscles", [1, 1, 1], .49), .47, 640)
    samples = []
    for path, (angle, offset, layer) in zip(paths, layout, strict=True):
        samples.append(figure(path, angle, offset, layer, bone, muscle))
    return samples


def figure(path, angle, offset, layer, bone, muscle):
    for entry, data, tris, info in load(path):
        if layer != "full" and entry["kind"] == "eye":
            continue
        if layer == "bones" and entry["kind"] == "muscles":
            continue
        kind = entry["kind"]
        if kind == "bones":
            mat = bone
        elif kind == "muscles":
            mat = muscle
        else:
            mat = material(kind, entry["color"], entry["rough"], entry["metal"])
            if kind == "iron":
                textured(mat, .35, 980)
        if layer == "extensors" and kind == "muscles":
            # Only the long head of biceps femoris crosses the hip.
            tags = [i for i, name in enumerate(info["names"]) if any(
                term in name.lower() for term in (
                    "gluteus maximus", "long head of biceps femoris", "semimembranosus", "semitendinosus"
                ))]
            if len(tags) != 8:
                raise ValueError("Expected four hip extensors on each side")
            subset = tris[np.isin(data[tris[:, 0], 6], tags)]
            used, indices = np.unique(subset.ravel(), return_inverse=True)
            obj = geometry(kind, data[used], indices.reshape(-1, 3), mat)
        else:
            obj = geometry(kind, data, tris, mat)
        obj.rotation_euler.z = radians(angle)
        obj.location.x = offset
    return info


def light(name, xyz, color, power, size, length):
    lamp = bpy.data.lights.new(name, "AREA")
    lamp.energy = power
    lamp.color = color
    lamp.shape = "RECTANGLE"
    lamp.size = size
    lamp.size_y = length
    obj = new_object(name, lamp)
    obj.location = xyz
    obj.rotation_euler = (Vector((0, 0, .9))-Vector(xyz)).to_track_quat("-Z", "Y").to_euler()


def studio(scene, swing):
    scene.world.color = (.09, .11, .15)
    scene.world.use_nodes = False
    light("Key", (-1.7, -2.4, 3.4), (1, .91, .82), 212, 1.68, 1.24)
    light("Rim", (1.0, 1.55, 2.85), (.70, .82, 1), 214, 3.0, .52)
    light("Fill", (2.6, -1.0, 1.65), (1, .89, .81), 67, .55, 1.82)
    light("Edge", (-2.5, .7, 1.2), (.6, .78, 1), 82, .46, 1.42)
    bpy.ops.mesh.primitive_plane_add(size=200)
    bpy.context.object.data.materials.append(material("graphite", (.007, .012, .016), .90))
    camera = new_object("Orthographic study", bpy.data.cameras.new("Study"))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 4.60 if swing else 3.37
    camera.location = (0, -6, 1.68)
    target = Vector((0, 0, .815 if swing else .68))
    camera.rotation_euler = (target-camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = camera


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pose", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--swing", nargs=2, type=Path, metavar=("DRIVE", "FINISH"))
    parser.add_argument("--cover", type=float, help="Single movement cover, camera azimuth in degrees")
    parser.add_argument("--width", type=int, default=3840)
    parser.add_argument("--samples", type=int, default=16)
    parser.add_argument("--threads", type=int, default=4)
    options = parser.parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("Slate")
    scene.render.engine = "CYCLES"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = options.threads
    scene.cycles.samples = options.samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 3
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.seed = 47
    scene.render.resolution_x = options.width
    scene.render.resolution_y = options.width * 9 // 16
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -.46
    if options.cover is not None:
        figures([options.pose], [(options.cover, 0, "full")])
        subjects = list(scene.objects)
        studio(scene, False)
        bpy.data.objects["Plane"].hide_render = True
        scene.render.film_transparent = True
        scene.render.resolution_y = options.width
        scene.render.image_settings.file_format = "WEBP"
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.image_settings.quality = 92
        bpy.context.view_layer.update()
        camera = scene.camera
        # Fit actual posed vertices in camera space, including the bell.
        inverse = camera.matrix_world.inverted()
        bounds = []
        for obj in subjects:
            coords = np.empty(len(obj.data.vertices)*3, dtype="f")
            obj.data.vertices.foreach_get("co", coords)
            transform = np.array(inverse @ obj.matrix_world)
            xy = coords.reshape(-1, 3) @ transform[:2, :3].T + transform[:2, 3]
            bounds.extend([xy.min(axis=0), xy.max(axis=0)])
        low, high = np.min(bounds, axis=0), np.max(bounds, axis=0)
        camera.data.ortho_scale = max(high-low) * 1.07
        camera.location += camera.rotation_euler.to_matrix() @ Vector((*((low+high)/2), 0))
        scene.render.filepath = str(options.out.resolve())
        bpy.ops.render.render(write_still=True)
        return
    layout = SWING if options.swing else HINGE
    poses = [options.pose, *options.swing] if options.swing else [options.pose] * 2
    samples = figures(poses, layout)
    studio(scene, bool(options.swing))
    scene.render.filepath = str(options.out.resolve())
    bpy.ops.render.render(write_still=True)
    # Place the annotation leaders at exactly the solver's projected centres.
    from bpy_extras.object_utils import world_to_camera_view
    projections = []
    for info, (angle, offset, _) in zip(samples, layout, strict=True):
        labels = {}
        for name, key in [("Hip", "hipR"), ("Knee", "kneeR"), ("Shoulder", "shoulderR")]:
            joint = info["rig"][key]["position"]
            x, y, z = (joint[axis] for axis in "xyz")
            world = Matrix.Rotation(radians(angle), 3, "Z") @ Vector((x, -z, y))
            world.x += offset
            uv = world_to_camera_view(scene, scene.camera, world)
            labels[name] = [uv.x, 1-uv.y]
        projections.append(dict(labels=labels, sample=info["sample"]))
    metadata = dict(sequence=projections) if options.swing else projections[-1]
    options.out.with_suffix(".json").write_text(json.dumps(metadata))


if __name__ == "__main__":
    main()
