"""Bake the prop finish. Run with Python, numpy, scipy, Pillow, and Blender on PATH.

python bake.py --high 'Reference prop.blend' --low 'Game prop.blend' --glb input.glb --out output_dir
The output directory receives a new packed Blender file and a GLB. Edit FINISH,
EDGE_CONTACT and POLISH below to art-direct the surfaces. The GLB supplies geometry
and atlas bindings. The Blender file retains an immutable copy of the relief bake.
"""

import argparse
import json
import struct
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import distance_transform_edt, map_coordinates, gaussian_filter
from scipy.spatial import cKDTree

# Factory finish, expressed as sRGB, perceptual roughness, metallic fraction.
FINISH = {
    "enamel": ((30, 32, 34), 0.49, 0),
    "anodized": ((33, 33, 34), 0.49, 0),
    "oxide": ((51, 55, 59), 0.34, 0.48),
    "knurl": ((48, 49, 49), 0.43, 0.48),
    "grip": ((38, 38, 37), 0.69, 0),
    "rubber": ((31, 31, 30), 0.85, 0),
    "cheek": ((43, 42, 40), 0.65, 0),
    "plum": ((49, 34, 40), 0.48, 0),
    "resin": ((60, 42, 35), 0.40, 0),
    "recess": ((27, 28, 29), 0.74, 0),
}
# Object-space anchor, three radii, abrasion width. These patches gate a
# distance field built from each part's actual convex edges.
EDGE_CONTACT = {
    "Body shell": [
        ((1.73, -0.133, 1.73), (0.26, 0.065, 0.08), 0.017),
        ((-0.44, 0.13, 2.08), (0.055, 0.04, 0.14), 0.008),
    ],
    "Rounded upper cover": [((1.86, -0.113, 2.31), (0.18, 0.09, 0.10), 0.008)],
    "Vented fore-end surround": [((-1.52, -0.15, 1.79), (0.16, 0.055, 0.072), 0.016)],
    "Slotted stock frame": [((3.82, -0.11, 1.74), (0.12, 0.048, 0.085), 0.009)],
    "Optic side housing": [((-0.65, -0.139, 2.70), (0.086, 0.046, 0.07), 0.007)],
}
# Pressure polishes polymer without revealing metal. Asymmetric lobes wrap
# around each contact surface, fading toward protected attachments.
POLISH = {
    "Rear grip": [
        ((1.69, -0.108, 1.47), (1.87, -0.095, 1.02), (0.18, 0.23, 0.19), 0.24),
        ((1.59, 0.12, 1.46), (1.71, 0.105, 1.24), (0.14, 0.15, 0.18), 0.17),
    ],
    "Vertical foregrip": [((-1.17, -0.072, 1.45), (-1.12, -0.036, 1.20), (0.17, 0.22, 0.15), 0.19)],
    "Cheek pad": [((2.92, -0.052, 2.418), (3.41, -0.075, 2.40), (0.37, 0.17, 0.067), 0.19)],
    "Curved plum magazine": [
        ((-0.16, -0.093, 0.48), (0.052, -0.089, 0.78), (0.18, 0.09, 0.16), 0.11)
    ],
}


def finish_name(name, material):
    if name.startswith(("Recoil pad", "Pad ")):
        return "rubber"
    if name == "Cheek pad":
        return "cheek"
    if "textured band" in name:
        return "knurl"
    if material.startswith("Plum"):
        return "plum"
    if material.startswith("Bakelite"):
        return "resin"
    if material.startswith("Recess"):
        return "recess"
    if material.startswith("Steel"):
        return "oxide"
    if name.startswith(("Optic", "Continuous optic", "Dial face")):
        return "anodized"
    if material.startswith("Polymer"):
        return "grip"
    return "enamel"


def rasterize(guide, size):
    pos = np.zeros((size, size, 3), "f")
    owner = np.full((size, size), -1, np.int16)
    for uv, pts, oid in zip(guide["uv"], guide["xyz"], guide["ids"]):
        uv = uv.copy()
        uv[:, 1] = 1 - uv[:, 1]
        uv = size * uv - 0.5
        lo = np.maximum(np.ceil(uv.min(0)).astype(int), 0)
        hi = np.minimum(np.floor(uv.max(0)).astype(int), size - 1)
        a, b = uv[1:] - uv[0]
        det = a[0] * b[1] - a[1] * b[0]
        if np.any(lo > hi) or abs(det) < 1e-8:
            continue
        yy, xx = np.ogrid[lo[1] : hi[1] + 1, lo[0] : hi[0] + 1]
        x, y = xx - uv[0, 0], yy - uv[0, 1]
        u, v = (b[1] * x - b[0] * y) / det, (a[0] * y - a[1] * x) / det
        inside = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1.000001)
        iy, ix = np.where(inside)
        loc = (iy + lo[1], ix + lo[0])
        pos[loc] = (
            pts[0] + u[inside, None] * (pts[1] - pts[0]) + v[inside, None] * (pts[2] - pts[0])
        )
        owner[loc] = oid
    pad = tuple(distance_transform_edt(owner < 0, return_distances=False, return_indices=True))
    return pos, owner, pad


def saturate(value):
    return np.clip(value, 0, 1)


def ramp(lo, hi, value):
    t = saturate((value - lo) / (hi - lo))
    return t * t * (3 - 2 * t)


def lobe(points, center, radius):
    return 1 - ramp(0.22, 1.0, np.linalg.norm((points - center) / radius, axis=-1))


def bake(work):
    guide = np.load(work / "guide.npz")
    size = 2048
    pos, owner, pad = rasterize(guide, size)
    # A decimated triangle can cross the end of a band. Assign the finish
    # at each covered texel from the source rings, independent of triangle IDs.
    body = list(guide["names"]).index("Tapered shroud body")
    bands = guide["band_bounds"]
    on_shroud = np.isin(owner, [body, *(int(row[0]) for row in bands)])
    owner[on_shroud] = body
    for oid, left, right in bands:
        owner[on_shroud & (pos[:, :, 0] >= left) & (pos[:, :, 0] <= right)] = int(oid)
    color = np.zeros_like(pos)
    rough = np.zeros(owner.shape, "f")
    metal = np.zeros_like(rough)
    height = np.zeros_like(rough)
    masks = np.zeros_like(pos)
    source = Image.open(work / "source-normal.png").convert("RGB").resize((size, size))
    # Smooth only the low-amplitude grain of the previous source. Preserve raised
    # graphics and geometric relief wherever local normals change appreciably.
    normal = np.asarray(source, dtype="f") / 127.5 - 1
    blurred = np.asarray(source.filter(ImageFilter.GaussianBlur(1.5)), dtype="f") / 127.5 - 1
    relief = ramp(0.026, 0.095, np.linalg.norm(normal - blurred, axis=2))
    normal = blurred + (normal - blurred) * relief[:, :, None]
    ao = np.asarray(Image.open(work / "source-orm.png").convert("RGB").resize((size, size)))[
        :, :, 0
    ]
    print_image = np.asarray(Image.open(work / "print-source.png").convert("L"), dtype="f")
    # Separate stamped and molded relief from the photographed illumination.
    # Only this narrow spatial band is transferred, never the overall lighting.
    molding = gaussian_filter(print_image, 0.55) - gaussian_filter(print_image, 6.5)
    molding = np.sign(molding) * np.maximum(np.abs(molding) - 1.6, 0)
    lattice = np.random.default_rng(4917).random((67, 67, 67), dtype="f")
    for oid, (name, material) in enumerate(zip(guide["names"], guide["materials"])):
        pixels = np.where(owner == oid)
        points = pos[pixels]
        if not len(points):
            continue
        x, y, z = points.T
        finish = finish_name(name, material)
        rgb, r, m = FINISH[finish]
        c = np.tile(np.array(rgb, dtype="f"), (len(x), 1))

        def field(scale, offset=0):
            return (
                map_coordinates(lattice, (points * scale + offset).T, order=1, mode="grid-wrap") * 2
                - 1
            )

        micro = field(175, 11)
        R = np.full_like(x, r)
        M = np.full_like(x, m)
        H = np.zeros_like(x)
        contact = np.zeros_like(x)
        for start, end, radius, strength in POLISH.get(name, []):
            axis = (np.array(end) - start) / radius
            offset = (points - start) / radius
            t = saturate((offset @ axis) / (axis @ axis))
            distance = np.linalg.norm(offset - t[:, None] * axis, axis=1)
            pressure = 1 - ramp(0.14, 1, distance + 0.09 * field(12, 19))
            if name == "Vertical foregrip":
                pressure *= 0.78 + 0.22 * np.cos(34 * z + 4 * y + 2 * x)
            contact = np.maximum(contact, pressure * strength)
        masks[pixels[0], pixels[1], 1] = saturate(contact / 0.24)
        R -= contact
        # Mold texture is strongest on untouched grips. Burnishing smooths it.
        if finish in ("grip", "rubber", "cheek", "plum"):
            amplitude = {"grip": 0.0008, "rubber": 0.00095, "cheek": 0.00043, "plum": 0.00023}[
                finish
            ]
            H += micro * amplitude * saturate(1 - contact * 3.6)
            R += micro * 0.025 * saturate(1 - contact * 3.6)
            c *= (1 - contact * 0.13)[:, None]
            if finish == "plum":
                flow = field([4, 12, 2.5]) * .65 + field([10, 8, 4], 25) * .35
                c += flow[:, None] * np.array([6.2, 2.1, 4.0])
                R += flow * .035
        elif finish == "resin":
            flow = np.sin(58 * z + 4 * field([1.6, 3, 11])) * 0.5 + field([2, 3, 28]) * 0.5
            c += flow[:, None] * np.array([4, 2, 1])
            R += flow * 0.022
        elif finish == "knurl":
            theta = np.arctan2(z - 1.996, y)
            a = np.cos(x * 274 + theta * 52)
            b = np.cos(x * 274 - theta * 52)
            crest = ramp(-.94, .82, np.minimum(a, b))
            burnished = crest * (.71 + field([23, 17, 19]) * .29)
            H += .0041 * crest
            R += .135 * (1 - crest) - .15 * burnished
            M += .21 * burnished
            c += (burnished[:, None] - .22) * 29
        elif finish in ("enamel", "anodized", "oxide"):
            R += micro * (0.013 if finish == "enamel" else 0.009)
            H += micro * (0.00018 if finish == "enamel" else 0.00011)
        # Rolling and finishing leave the cover and its pressed rib smoother
        # than the stamped side plate. Their clean faces still read differently.
        if name in ("Rounded upper cover", "Cover pressed ridge", "Cover pressed ridge • reverse"):
            R -= 0.07
            R += 0.018 * field([3, 74, 53])
        if finish == "oxide":
            R += 0.026 * field([6, 100, 100])
        if name == "Tapered shroud body":
            R += .042 * field([3.8, 18, 18]) + .019 * field([125, 2, 2], 17)
        if name == "Optic side housing":
            R += .047 * field([4, 13, 9])
        if name == "Continuous optic surround":
            R -= .105
        if name in (
            "Body shell",
            "Rounded upper cover",
            "Side relief plate",
            "Optic side housing",
            "Curved plum magazine",
            "Rear grip",
            "Slotted stock frame",
            "Vented fore-end surround",
            "Cheek pad",
        ):
            lookup = np.array([1148 - z * 250, 1275 + x * 250])
            # Keep relief on the decorated side. Smoothly mask curved edges.
            facing = ramp(0.025, 0.091, -y)
            detail = np.clip(map_coordinates(molding, lookup, order=1, mode="nearest"), -28, 28)
            if name == "Optic side housing":
                detail[(x > 0.099) & (x < 0.43) & (z > 2.746) & (z < 2.899)] = 0
            relief_detail = detail * facing
            c += relief_detail[:, None] * 0.76
            H += relief_detail * 0.00012
            R -= np.clip(relief_detail * 0.0015, -0.045, 0.045)
        # Only approved convex runs can lose coating; inter-panel gaps remain dark.
        patches = EDGE_CONTACT.get(name, [])
        if patches:
            edges = guide["edge_points"][guide["edge_owners"] == oid]
            if len(edges):
                dist = cKDTree(edges).query(points)[0]
                wear = np.zeros_like(x)
                shine = np.zeros_like(x)
                for center, radius, width in patches:
                    touch = lobe(points, center, radius)
                    irregularity = 0.65 + 0.48 * field(41, 7) + 0.19 * micro
                    extent = width * touch * irregularity
                    shine = np.maximum(shine, touch * (1 - ramp(0.001, width * 2.5, dist)))
                    wear = np.maximum(wear, touch * (1 - ramp(extent * 0.4, extent + 0.001, dist)))
                masks[pixels[0], pixels[1], 0] = wear
                masks[pixels[0], pixels[1], 2] = shine
                R -= shine * 0.14
                c += (np.array([157, 155, 149]) - c) * wear[:, None]
                M += (1 - M) * wear
        # Isolate reference printing in the authored label rectangle on one face.
        if name == "Optic side housing":
            label = (x > 0.099) & (x < 0.43) & (z > 2.746) & (z < 2.899) & (y < -0.125)
            xy = np.array([1148 - z[label] * 250, 1275 + x[label] * 250])
            ink = ramp(40, 85, map_coordinates(print_image, xy, order=1, mode="nearest"))
            c[label] += ink[:, None] * np.array([44, 44, 42])
        # The molded checkering on the grip is relief, independent of use.
        if name == "Rear grip":
            panel = lobe(points, (1.82, -0.129, 1.13), (0.255, 0.10, 0.325))
            panel = np.maximum(panel, lobe(points, (1.82, 0.129, 1.13), (0.255, 0.10, 0.325)))
            cell = np.hypot((x * 32.5 + z * 6.5 + 0.5) % 1 - 0.5, (z * 34 + 0.5) % 1 - 0.5)
            dots = (1 - ramp(0.10, 0.34, cell)) * panel
            H += dots * 0.005
            R -= dots * 0.065
            c += dots[:, None] * 6
        color[pixels], rough[pixels], metal[pixels], height[pixels] = c, R, M, H
    # Derivatives in the UV tangent basis. Reject cross-island or degenerate
    # derivatives so the microdetail cannot introduce seams.
    for axis, channel, sign in [(1, 0, -1), (0, 1, 1)]:
        shift = np.roll(pos, -1, axis) - pos
        run = np.linalg.norm(shift, axis=2)
        neighbor = np.roll(owner, -1, axis)
        same = (owner == neighbor) & (owner >= 0) & (run > 0.00005) & (run < 0.045)
        slope = (np.roll(height, -1, axis) - height) / np.maximum(run, 0.00005)
        normal[:, :, channel] += np.where(same, np.clip(slope, -0.38, 0.38) * sign, 0)
    normal /= np.maximum(0.001, np.linalg.norm(normal, axis=2, keepdims=True))
    Image.fromarray(np.uint8(saturate((normal[pad] + 1) / 2) * 255 + 0.5)).save(
        work / "normal.png", compress_level=7
    )
    Image.fromarray(np.uint8(np.clip(color[pad] + 0.5, 0, 255))).save(
        work / "color.jpg", quality=96, subsampling=0
    )
    orm = np.dstack(
        (ao, np.uint8(saturate(rough[pad]) * 255 + 0.5), np.uint8(saturate(metal[pad]) * 255 + 0.5))
    )
    Image.fromarray(np.uint8(saturate(masks[pad]) * 255 + 0.5)).save(
        work / "masks.png", optimize=True
    )
    Image.fromarray(orm).save(work / "orm.png", compress_level=7)


def replace_atlas(source, work, output):
    blob = source.read_bytes()
    size = struct.unpack_from("<I", blob, 12)[0]
    doc = json.loads(blob[20 : 20 + size])
    data = memoryview(blob)[28 + size :]
    images = {img["name"]: img for img in doc["images"]}
    replacements = {}
    for name, filename in [
        ("Base color", "color.jpg"),
        ("Satin surface", "orm.png"),
        ("Tangent normal", "normal.png"),
    ]:
        image = images[name]
        image["mimeType"] = "image/jpeg" if filename.endswith(".jpg") else "image/png"
        replacements[image["bufferView"]] = (work / filename).read_bytes()
    packed = bytearray()
    for i, view in enumerate(doc["bufferViews"]):
        start = view.get("byteOffset", 0)
        block = replacements.get(i, data[start : start + view["byteLength"]])
        view["byteOffset"], view["byteLength"] = len(packed), len(block)
        packed.extend(block)
        packed.extend(bytes(-len(packed) % 4))
    doc["buffers"][0]["byteLength"] = len(packed)
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    output.write_bytes(
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(header) + len(packed), len(header), b"JSON")
        + header
        + struct.pack("<I4s", len(packed), b"BIN\0")
        + packed
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ["high", "low", "glb", "out"]:
        parser.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    io_script = Path(__file__).with_name("blender_io.py").resolve()
    with tempfile.TemporaryDirectory() as folder:
        work = Path(folder)

        def blender(file, mode):
            subprocess.run(
                [
                    "blender",
                    "-b",
                    str(file.resolve()),
                    "--python-exit-code",
                    "1",
                    "-P",
                    str(io_script),
                    "--",
                    mode,
                    str(work),
                    str(args.low.resolve()),
                ],
                check=True,
            )

        blender(args.high, "guide")
        bake(work)
        blender(args.low, "pack")
        replace_atlas(args.glb, work, args.out / "reference-prop.glb")
        (args.out / "Game prop.blend").write_bytes((work / "finished.blend").read_bytes())


if __name__ == "__main__":
    main()
