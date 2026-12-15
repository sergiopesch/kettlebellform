"""Losslessly regroup 16-bit atlas streams for gzip before building motion LOD.

Run python3 scripts/pack-atlas.py INPUT.bin [OUTPUT.bin]. Omitting OUTPUT
replaces INPUT. A second pass leaves an already packed file unchanged.
"""

import argparse
import gzip
import json
import struct
from pathlib import Path


def pack(source):
    raw = gzip.decompress(source)
    end = 4 + struct.unpack_from("<I", raw)[0]
    header = json.loads(raw[4:end])
    if header.get("wordLayout") == "split":
        return source
    if "wordLayout" in header:
        raise ValueError("Unsupported atlas word layout")

    # The high bytes of coordinates and local indices repeat much more than
    # the low bytes. Keep each plane contiguous so gzip can see those runs.
    # No stream changes length, including any appended corrective fields.
    data = bytearray(raw[end:])
    offset = 0
    for surface in header["surfaces"]:
        n = surface["vertices"]
        # XYZ and UV words, six single-byte attributes, then triangle words.
        for count, width in ((3 * n, 2), (2 * n, 2), (6 * n, 1), (3 * surface["triangles"], 2)):
            end = offset + count * width
            if end > len(data):
                raise ValueError("Truncated atlas surface")
            if width == 2:
                data[offset:end] = data[offset:end:2] + data[offset + 1 : end : 2]
            offset = end
    if offset != header.get("correctives", {}).get("offset", len(data)):
        raise ValueError("Unexpected geometry length")
    header["wordLayout"] = "split"
    info = json.dumps(header, separators=(",", ":")).encode()
    return gzip.compress(struct.pack("<I", len(info)) + info + data, compresslevel=9, mtime=0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", nargs="?", type=Path)
    args = parser.parse_args()
    original = args.source.read_bytes()
    packed = pack(original)
    (args.output or args.source).write_bytes(packed)
    print(f"Atlas {len(original):,} → {len(packed):,} bytes")
