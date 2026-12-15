"""Check the packed atlas in metres with NumPy, without starting Blender."""
import gzip
import json
import struct
import unittest
from pathlib import Path

import numpy as np


def read_skeleton(path):
    data = gzip.decompress(path.read_bytes())
    offset = 4 + struct.unpack_from("<I", data)[0]
    header = json.loads(data[4:offset])
    surface = header["surfaces"][0]
    assert surface["kind"] == "bones"
    n = surface["vertices"]
    xyz = np.frombuffer(data, "u1", n*6, offset)
    if header.get("wordLayout") == "split":
        xyz = xyz.reshape(2, -1).T.copy()
    positions = xyz.view("<i2").reshape(n, 3) / 16000
    # Six bytes of positions and four bytes of texture coordinates per vertex.
    weights = np.frombuffer(data, "u1", n*3, offset + n*10).reshape(n, 3)
    tissue = np.frombuffer(data, "u1", n*2, offset + n*13).reshape(n, 2)
    parts = {}
    first = 0
    for name, count, _ in surface["parts"]:
        part = slice(first, first+count)
        parts[name] = positions[part], weights[part], tissue[part, 0]
        first += count
    return parts, {joint: np.array(v) for joint, v in header["bind"].items()}


PARTS, BIND = read_skeleton(Path(__file__).resolve().parents[1] / "src/assets/atlas.bin")


class AtlasTests(unittest.TestCase):
    def test_grip(self):
        for side in "LR":
            wrist = BIND["wrist"+side]
            fingers = [v for name, (v, _, _) in PARTS.items()
                       if name.endswith("finger of hand."+side.lower())]
            self.assertEqual(len(fingers), 14)
            for v in fingers:
                local = v - wrist
                radius = np.linalg.norm(local[:, 1:] + [.088, .027], axis=1)
                # Keep the finger bones outside the handle and curled around it.
                self.assertGreater(radius.min(), .017)
                self.assertLess(radius.max(), .052)
                self.assertLess(np.abs(local[:, 0]).max(), .052)

    def test_joint_centres(self):
        for side in "LR":
            for bone, joint in [("Femur", "hip"), ("Humerus", "shoulder")]:
                v, _, cartilage = PARTS[bone+"."+side.lower()]
                pivot = BIND[joint+side]
                cap = v[(v[:, 1] > pivot[1]-.05) & (cartilage > 204)]
                # Fit the proximal articular sphere independently of the bind.
                matrix = np.column_stack((2*cap, np.ones(len(cap))))
                fit = np.linalg.lstsq(matrix, (cap*cap).sum(axis=1), rcond=None)[0]
                self.assertLess(np.linalg.norm(pivot - fit[:3]), .002)

    def test_kneecap_tracks_femur(self):
        for side in "LR":
            femur, _, _ = PARTS["Femur."+side.lower()]
            patella, weights, _ = PARTS["Patella."+side.lower()]
            knee = BIND["knee"+side]
            self.assertEqual(np.unique(weights, axis=0).shape[0], 1)
            shin, thigh, mix = weights[0]
            self.assertEqual(list(BIND)[shin], "knee"+side)
            self.assertEqual(list(BIND)[thigh], "hip"+side)
            for angle in np.radians([0, 25, 43, 56]):
                c, s = np.cos(angle), np.sin(angle)
                rotated = (patella-knee) @ [[1, 0, 0], [0, c, s], [0, -s, c]] + knee
                posed = rotated + (patella-rotated) * (mix/255)
                gap = np.linalg.norm(posed[:, None, :] - femur, axis=2)
                # Vertices give an upper bound on surface clearance after
                # simplification. Catch the former 15–19 mm floating kneecap.
                self.assertLess(gap.min(), .010)


if __name__ == "__main__":
    unittest.main()
