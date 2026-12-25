#!/usr/bin/env python3
"""Pure stdlib Python port of phoboslab/q1k3 pack_model.php (MIT).

Converts one or more Wavefront OBJ animation frames into q1k3's RMF binary format:
    u8 num_frames
    u8 num_verts_per_frame
    u8 num_indices
    u8 verts[num_frames * num_verts_per_frame * 3]  # normalized to [0, 30]
    u8 indices[num_indices * 3]                     # (a_address_inc, b_index, c_index)

Matches PHP's default round() (ROUND_HALF_UP) so output is byte-compatible with pack_model.php.
"""

from __future__ import annotations

import os
import re
import sys
from decimal import Decimal, ROUND_HALF_UP
from typing import List, Sequence, Tuple

VERT_RE = re.compile(r"^v (.*?) (.*?) (.*?)$")
FACE_RE = re.compile(r"^f (\d+).*?(\d+).*?(\d+).*?$")


def php_round_half_up(value: float) -> int:
    """Round float to nearest integer with halves rounded away from zero (PHP default)."""
    return int(Decimal(str(value)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def pack_model(infiles: Sequence[str], outfile: str) -> dict:
    if len(infiles) < 1:
        raise ValueError("At least one input OBJ file is required")

    verts: List[Tuple[float, float, float]] = []
    indices: List[Tuple[int, int, int]] = []
    max_abs = float("-inf")

    for path in infiles:
        if not os.path.isfile(path):
            raise FileNotFoundError(f"Couldn't load {path}")
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            for raw_line in fh:
                line = raw_line.rstrip("\r\n")
                m = VERT_RE.match(line)
                if m:
                    v = (float(m.group(1)), float(m.group(2)), float(m.group(3)))
                    verts.append(v)
                    max_abs = max(max_abs, abs(v[0]), abs(v[1]), abs(v[2]))

    if not verts or max_abs <= 0.0:
        raise ValueError("No non-zero vertices found in input OBJ file(s)")

    num_frames = len(infiles)
    if len(verts) % num_frames != 0:
        raise ValueError(
            f"Vertex count {len(verts)} is not divisible by frame count {num_frames}"
        )
    verts_per_frame = len(verts) // num_frames

    # Indices come from the first frame (layout assumed identical across frames).
    with open(infiles[0], "r", encoding="utf-8", errors="replace") as fh:
        for raw_line in fh:
            line = raw_line.rstrip("\r\n")
            m = FACE_RE.match(line)
            if m:
                indices.append((int(m.group(1)) - 1, int(m.group(2)) - 1, int(m.group(3)) - 1))

    if num_frames > 255 or verts_per_frame > 255 or len(indices) > 255:
        raise ValueError(
            f"Header overflow: frames={num_frames}, verts_per_frame={verts_per_frame}, indices={len(indices)}"
        )

    out = bytearray()
    out.extend((num_frames, verts_per_frame, len(indices)))

    for x_f, y_f, z_f in verts:
        x = php_round_half_up((x_f / max_abs) * 15.0) + 15
        y = php_round_half_up((y_f / max_abs) * 15.0) + 15
        z = php_round_half_up((z_f / max_abs) * 15.0) + 15
        if not (0 <= x <= 255 and 0 <= y <= 255 and 0 <= z <= 255):
            raise ValueError(f"Normalized vertex out of u8 range: ({x}, {y}, {z})")
        out.extend((x, y, z))

    a_last_index = 0
    for i, (a, b, c) in enumerate(indices):
        a_inc = a - a_last_index
        if a_inc < 0 or a_inc > 3:
            raise ValueError(f"Face {i} index a increment out of 2-bit range ({a_inc})")
        a_last_index = a
        if b < 0 or b > 127 or c < 0 or c > 127:
            raise ValueError(f"Face {i} index exceeds 7 bits ({a}, {b}, {c})")
        out.extend((a_inc, b, c))

    parent = os.path.dirname(os.path.abspath(outfile))
    os.makedirs(parent, exist_ok=True)
    with open(outfile, "wb") as fh:
        fh.write(out)

    return {
        "outfile": outfile,
        "frames": num_frames,
        "verts_total": len(verts),
        "verts_per_frame": verts_per_frame,
        "indices": len(indices),
        "bytes": len(out),
    }


def main(argv: Sequence[str]) -> int:
    if len(argv) < 2 or not os.path.isfile(argv[0]):
        print("Usage: python3 pack_model.py frame1.obj [frame2.obj ...] outfile.rmf", file=sys.stderr)
        return 1
    infiles = list(argv[:-1])
    outfile = argv[-1]
    for f in infiles:
        print(f"Loading {f}")
    info = pack_model(infiles, outfile)
    print(
        f"Wrote {info['outfile']}: {info['frames']} frame(s), "
        f"{info['verts_total']} verts, {info['indices']} indices, {info['bytes']} bytes"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
