"""Build KB FORM's rigged teaching atlas. Sources and terms in docs/atlas.md."""
import gzip
import json
from pathlib import Path
import re
import struct
import sys

import fast_simplification
import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene
from scipy.spatial import cKDTree

# Joint centres in the anatomical rest pose, in metres (Y up, Z anterior).
# Least-squares sphere centres of the proximal cartilage on both
# femoral and humeral heads locate the hip and shoulder pivots.
BIND = dict(hips=[0, .8603, -.0051], torso=[0, 1.026, -.031], head=[0, 1.502, -.009])
for side, sign in zip("LR", [1, -1]):
    for joint, pos in {
        "hip": [.0836, .8603, -.0051], "knee": [.080, .4525, -.036],
        "ankle": [.076, .081, -.034], "shoulder": [.1674, 1.3816, -.0267],
        "elbow": [.222, 1.098, -.035], "wrist": [.259, .859, .016]
    }.items():
        BIND[joint + side] = [pos[0] * sign, *pos[1:]]


def classify(name, groups):
    """Only musculoskeletal surfaces. Never include labels, helper meshes or organs."""
    if re.search(r"\.[ijg]$|^(Stapes|Incus|Malleus|Sinus)", name):
        return None
    if "1: Skeletal system" in groups or name.startswith((
        "Intervertebral disc ", "Acetabular labrum", "Glenoid labrum",
        "Lateral meniscus", "Medial meniscus", "Interpubic disc"
    )):
        return "bones"
    if "4: Muscular system" not in groups:
        return None
    if re.search("analis|anal |coccygeus|sphincter|pharynge|arytenoid|glossus|pterygoid|palpebrae", name, re.I):
        return None
    if "Muscles" in groups or re.search("Linea alba|retinaculum|Calcaneal tendon|Iliotibial tract|Palmar aponeurosis|thoracolumbar fascia", name):
        return "muscles"


def focus(name, groups):
    if re.search("gluteus|biceps femoris|semimembranosus|semitendinosus", name, re.I):
        return 1
    if re.search("rectus femoris|vastus", name, re.I):
        return 2
    if re.search("abdominis|abdominal oblique", name, re.I):
        return 3
    if "Erector spinae" in groups or "Multifidus" in name:
        return 4
    if "deltoid muscle" in name:
        return 5
    if "Latissimus dorsi" in name:
        return 6
    return 0


def ramp(t, start, end):
    f = np.clip((t-start)/(end-start), 0, 1)
    return f*f*(3-2*f)


def skin(v, name, groups, bone):
    """Keep long bones rigid. Blend spanning muscles toward each attachment."""
    side = "L" if v[:, 0].mean() > 0 else "R"
    x, y, z = v.T
    x = abs(x)
    weights = np.zeros((len(v), len(BIND)))

    def attach(joint, amount=1):
        weights[:, list(BIND).index(joint)] += amount

    if name.startswith("Patella."):
        # Track the groove as the tibia rotates around the femoral condyles.
        attach("hip"+side, .43)
        attach("knee"+side, .57)
    elif bone:
        joint = "torso"
        if name.startswith(("Acetabular labrum", "Interpubic disc")):
            joint = "hips"
        elif "meniscus" in name:
            joint = "knee" + side
        elif name.startswith("Glenoid labrum"):
            joint = "torso"
        elif "lower limb" in " ".join(groups):
            joint = "ankle" + side
            if "Hip bone" in name:
                joint = "hips"
            elif "Femur" in name:
                joint = "hip" + side
            elif name.startswith(("Tibia", "Fibula")):
                joint = "knee" + side
        elif "upper limb" in " ".join(groups) and not name.startswith(("Scapula", "Clavicle")):
            joint = "wrist" + side
            if "Humerus" in name:
                joint = "shoulder" + side
            elif name.startswith(("Radius", "Ulna")):
                joint = "elbow" + side
        elif y.mean() > 1.504 or "Head" in groups:
            joint = "head"
        elif y.mean() < 1.026:
            joint = "hips"
        attach(joint)
    elif "Muscles of lower limb" in groups or ("limb" in " ".join(groups) and y.mean() < .70):
        foot = ramp(y, .115, .052)
        calf = ramp(y, .497, .388)
        pelvis = ramp(y, .74, .935)
        trunk = 0
        # The vasti and short head of biceps femoris originate on the
        # femur. The long hamstrings reach the ischial tuberosity.
        if name.startswith(("Vastus", "Short head of biceps femoris")):
            pelvis = 0
        elif re.search("biceps femoris|Semimembranosus|Semitendinosus|Adductor|Gracilis", name):
            pelvis = ramp(y, .61, .821)
        elif name.startswith(("Gluteus", "Iliotibial", "Tensor fasciae")):
            pelvis = ramp(y, .73 + .48*z, .955 + .34*z)
            if name.startswith("Gluteus maximus"):
                # Keep the medial fibres over the ischial tuberosity during
                # hip flexion. The lateral attachment follows the femur.
                pelvis += (1-pelvis) * ramp(x, .14, .048)
        elif name.startswith(("Obturator", "Quadratus femoris", "Piriformis")) or "gemellus" in name:
            pelvis = ramp(x, .13, .072)
        elif name.startswith("Psoas"):
            trunk = ramp(y, .98, 1.10)
        if y.max() < .435:
            calf = 1
        attach("ankle"+side, foot)
        attach("knee"+side, calf-foot)
        attach("hip"+side, 1-calf-pelvis)
        attach("hips", pelvis-trunk)
        attach("torso", trunk)
    elif "upper limb" in " ".join(groups) and not re.search("spinatus|scapularis|Teres", name):
        hand = ramp(y, .885, .839)
        forearm = ramp(y, 1.142, 1.055)
        chest = 0
        if "Deltoid muscle" in groups:
            # Fixed along the clavicle/acromion and scapular spine, attached
            # to the humerus distally. Keep the cap round in shoulder flexion.
            chest = 1-ramp(y, 1.423, 1.288) * ramp(x, .118, .189)
        elif re.search("Long head of triceps|biceps brachii|Coracobrachialis", name):
            chest = ramp(x, .197, .14) * ramp(y, 1.282, 1.362)
        attach("wrist"+side, hand)
        attach("elbow"+side, forearm-hand)
        attach("shoulder"+side, 1-forearm-chest)
        attach("torso", chest)
    else:
        pelvis = ramp(y, 1.153, .92)
        neck = ramp(y, 1.434, 1.55)
        arm = 0
        if re.search("pectoralis major|Latissimus|Teres|spinatus|scapularis", name, re.I):
            # Follow the humeral insertion while keeping the broad origins
            # on the trunk and scapula stable.
            arm = ramp(x, .101, .185) * ramp(y, 1.202, 1.31)
            if "Rotator cuff muscles" in groups:
                arm = ramp(x, .137, .181)
            attach("shoulder"+side, arm)
        attach("hips", pelvis)
        attach("head", neck)
        attach("torso", 1-pelvis-neck-arm)
    assert weights.min() >= -1e-6 and np.max((weights > 0).sum(axis=1)) <= 2, name
    indices = np.argsort(-weights, axis=1)[:, :2]
    blend = np.take_along_axis(weights, indices[:, 1:], axis=1)
    return np.column_stack((indices, np.rint(blend * 255))).astype("u1")


# Finger joint centres sampled from the atlas in millimetres. The thumb
# opposes the four fingers around the 34 mm diameter transverse handle.
DIGITS = [
    [[285,842,30],[314,813,49],[326,788,61],[333,769,71]],
    [[277,834,23],[297,769,37],[310,735,55],[316,720,72],[318,710,86]],
    [[268,833,17],[275,770,38],[282,733,63],[285,711,82],[286,701,95]],
    [[258,832,20],[255,775,38],[257,738,60],[258,718,82],[259,713,93]],
    [[248,835,25],[236,783,42],[234,752,58],[231,736,71],[230,725,82]]
]


def frame(vector):
    along = vector / np.linalg.norm(vector)
    normal = np.cross(along, [1, 0, 0])
    normal /= np.linalg.norm(normal)
    return np.stack([along, normal, np.cross(along, normal)])


def finger_frames():
    """Build local transforms with the knuckles at the top of the grasp."""
    for i, chain in enumerate(DIGITS):
        rest = (np.array(chain) - [259, 859, 16]) * [-1, 1, -1]
        if i == 0:
            posed = [[-24,-17,-12],[-39,-47,-34],[-36,-60,-56],[-20,-73,-63]]
        else:
            # Chords with lengths from the proximal, middle and distal phalanges.
            # The shorter little finger contacts the outside of the handle.
            lengths = np.linalg.norm(np.diff(rest[1:], axis=0), axis=1)
            radius = 28
            a = [0, .08, .04, -.12, -.39][i] + np.r_[0, np.cumsum(2*np.arcsin(lengths/(2*radius)))]
            posed = np.vstack([rest[0], np.column_stack([
                np.full(4, i*19-49), -88-radius*np.sin(a), -27+radius*np.cos(a)
            ])])
        posed = np.array(posed, dtype=float)
        for start, end, target, tip in zip(rest, rest[1:], posed, posed[1:]):
            rotation = frame(end-start).T @ frame(tip-target)
            yield start, end-start, (target+tip)/2, rotation


HAND = list(finger_frames())


def grip(v):
    """Pronate toward the midline and bend adjoining tendons with each digit."""
    sign = np.sign(v[:, 0].mean())
    x, y, z = v[:, 0] * sign, v[:, 1], v[:, 2]
    angle = -np.pi * ramp(y, 1.076, .87)
    cx = np.interp(y, [.859, 1.098], [.259, .222])
    cz = np.interp(y, [.859, 1.098], [.016, -.035])
    u, w = x - cx, z - cz
    v[:, 0] = sign * (cx + u*np.cos(angle) + w*np.sin(angle))
    v[:, 2] = cz - u*np.sin(angle) + w*np.cos(angle)

    mask = y < .847
    if not mask.any():
        return
    wrist = np.array([.259, .859, .016])
    local = (v[mask] * [sign, 1, 1] - wrist)*1000
    total = np.zeros((len(local), 1))
    bent = np.zeros_like(local)
    for start, axis, target, rotation in HAND:
        progress = np.clip((local-start) @ axis / (axis @ axis), 0, 1)
        offset = local - start - progress[:, None]*axis
        weight = (16 + np.sum(offset**2, axis=1, keepdims=True))**-2.5
        bent += weight * ((local-start-axis/2) @ rotation + target)
        total += weight
    amount = ramp(local[:, 1:2], -12, -44)
    local += amount * (bent/total - local)
    # Keep the palm and curled fingers clear of the cylindrical grip.
    radial = local[:, 1:] + [88, 27]
    radius = np.linalg.norm(radial, axis=1, keepdims=True)
    local[:, 1:] += radial * np.maximum(17.5/np.maximum(radius, .01) - 1, 0)
    v[mask] = (wrist + local/1000) * [sign, 1, 1]

def refine(v, f, tendon):
    """Split long triangles at articulations before computing the skin weights."""
    edges = np.stack((f, np.roll(f, -1, axis=1)), axis=2).reshape(-1, 2)
    a, b = v[edges[:, 0]], v[edges[:, 1]]
    x, y, _ = ((a+b)/2).T
    arm = (abs(x) > .16) & (y > .69) & (y < 1.425)
    hip = (y > .56) & (y < .95)
    split = (arm | hip) & (np.linalg.norm(a-b, axis=1) > np.where(arm, .027, .035))
    if not split.any():
        return v, f, tendon
    # Adjacent faces must use the same new vertex to avoid opening a seam.
    selected = np.unique(np.sort(edges[split]), axis=0)
    midpoint = {tuple(edge): i+len(v) for i, edge in enumerate(selected)}
    faces = list(f[~split.reshape(-1, 3).any(axis=1)])
    pending = list(f[split.reshape(-1, 3).any(axis=1)])
    while pending:
        a, b, c = pending.pop()
        for i, j, k in ((a,b,c), (b,c,a), (c,a,b)):
            m = midpoint.get((min(i,j), max(i,j)))
            if m is not None:
                pending.extend([(i,m,k), (m,j,k)])
                break
        else:
            faces.append((a,b,c))
    return (np.vstack((v, v[selected].mean(axis=1))), np.asarray(faces),
            np.r_[tendon, tendon[selected].mean(axis=1)])


def ambient(v, faces):
    """Bake short-range occlusion separately for exposed bones and muscles."""
    scene = EmbreeScene()
    points = np.ascontiguousarray(v, dtype="f")
    TriangleMesh(scene, points, np.ascontiguousarray(faces, dtype="i"))
    a, b, c = points[faces].transpose(1, 0, 2)
    cross = np.cross(b-a, c-a)
    normals = np.zeros_like(points)
    for channel in faces.T:
        np.add.at(normals, channel, cross)
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-10)
    origins = points + normals * .00055
    total = np.zeros(len(v))
    light = np.zeros(len(v))
    count = 56
    for i in range(count):
        t = (i+.5) * 2/count - 1
        phi = i*np.pi*(3-np.sqrt(5))
        r = np.sqrt(1-t*t)
        direction = np.array([np.cos(phi)*r, np.sin(phi)*r, t], dtype="f")
        weight = np.sum(normals * direction, axis=1).clip(min=0)
        mask = weight > 0
        rays = np.tile(direction, (mask.sum(), 1))
        distances = scene.run(origins[mask], rays, query="DISTANCE")
        total += weight
        light[mask] += weight[mask] * (1-np.exp(-distances.clip(max=1)/.034))
    return np.rint(255*light/np.maximum(total, .001)).astype("u1")


def build(path, output):
    source = np.load(path)
    items = {"bones": [], "muscles": []}
    for key in sorted(source.files):
        if key.endswith("/groups"):
            name = key[:-7]
            groups = set(source[key])
            group = classify(name, groups)
            if group:
                items[group].append((name, groups))
    info = {
        "license": "https://creativecommons.org/licenses/by-sa/4.0/",
        "credits": ["BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan",
                    "Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0"],
        "bind": BIND, "surfaces": []
    }
    buffers = []
    positions = []
    for group, parts in items.items():
        bone = group == "bones"
        vertices, faces, tissue, skinning, fibres, offsets = [], [], [], [], [], []
        n = 0
        for name, groups in parts:
            v, f, tendon = (source[name+"/"+channel] for channel in ("vertices", "triangles", "tendon"))
            if not len(f):
                continue
            # Preserve surface landmarks and small bones when reducing internal geometry.
            ratio = .325 if bone else .30 if "Superficial muscles" in groups else .132
            if re.search("phalanx|metacarpal|deltoid muscle|Gluteus maximus", name):
                ratio = .40
            target = min(6800, max(128, int(ratio * len(f))))
            if len(f) > target:
                reduced, f = fast_simplification.simplify(v.astype("d"), f, target_count=target)
                tendon = tendon[cKDTree(v).query(reduced)[1]]
                v = reduced
            if len(f) == 0:
                continue
            used, indices = np.unique(f.ravel(), return_inverse=True)
            v, f, tendon = v[used], indices.reshape(-1, 3), tendon[used]
            if not bone or name.startswith(("Radius.", "Ulna.")):
                v, f, tendon = refine(v, f, tendon)
            weights = skin(v, name, groups, bone)
            if "upper limb" in " ".join(groups) and v[:, 1].min() < 1.095:
                grip(v)
            # Two transverse coordinates for the procedural fibre texture.
            # PCA approximates the fascicle axis, not a measured fibre direction.
            centered = v - v.mean(axis=0)
            axes = np.linalg.eigh(centered.T @ centered)[1]
            uv = centered @ axes[:, :2]
            fibres.append(np.rint(uv * 60000).astype("<i2"))
            vertices.append(v)
            tissue.append(np.column_stack([np.rint(tendon*255), np.full(len(v), focus(name, groups))]))
            skinning.append(weights)
            faces.append(f + n)
            offsets.append([name, len(v), len(f)])
            n += len(v)
        v = np.concatenate(vertices)
        f = np.concatenate(faces)
        print(group, len(parts), len(v), len(f), v.min(axis=0), v.max(axis=0), flush=True)
        occlusion = ambient(v, f)
        info["surfaces"].append(dict(kind=group, parts=offsets, vertices=len(v), triangles=len(f)))
        # Position at 0.0625 mm intervals. Write streams separately for compression.
        positions.append(np.rint(v*16000).astype("<i2"))
        buffers.extend([positions[-1], np.concatenate(fibres),
                        np.concatenate(skinning), np.concatenate(tissue).astype("u1"), occlusion,
                        np.concatenate([t - t.min() for t in faces]).astype("<u2")])
        assert all(t.min() == n for t, n in zip(faces, np.cumsum([0]+[x[1] for x in offsets])))

    # Ground the lowest plantar surface, keeping joint and mesh offsets equal.
    floor = min(p[:, 1].min() for p in positions)
    assert 0 < floor < 160
    for p in positions:
        p[:, 1] -= floor
    info["bind"] = {key: [x, y-float(floor)/16000, z] for key, (x,y,z) in BIND.items()}
    header = json.dumps(info, separators=(",", ":")).encode()
    data = struct.pack("<I", len(header)) + header + b"".join(a.tobytes() for a in buffers)
    packed = gzip.compress(data, compresslevel=9, mtime=0)
    if len(packed) > 4.95 * 1024**2:
        raise ValueError(f"Atlas is too large ({len(packed)} bytes)")
    Path(output).write_bytes(packed)
    print(Path(output).stat().st_size, "compressed bytes")


if __name__ == "__main__":
    build(*sys.argv[1:])
