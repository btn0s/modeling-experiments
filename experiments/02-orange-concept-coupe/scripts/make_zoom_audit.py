"""Generate 12 tightly matched, uniformly scaled side-by-side macro zoom crops
comparing ref_views/* against renders/prop_final/full_clay_* across every zone of the car.
"""

import os
import bpy
import numpy as np
from collections import deque


def load_rgb(path):
    img = bpy.data.images.load(os.path.abspath(path))
    w, h = img.size
    arr = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1, :, :3]
    bpy.data.images.remove(img)
    return arr


def save_rgb(arr, path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    h, w, _ = arr.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(arr, 0.0, 1.0)
    flat = rgba[::-1, :, :].reshape(-1)
    img = bpy.data.images.new("z_tmp", width=w, height=h, alpha=True)
    img.pixels.foreach_set(flat)
    img.filepath_raw = os.path.abspath(path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def resize_bilinear(img, out_h, out_w):
    h, w, _ = img.shape
    ys = np.linspace(0, h - 1, out_h)
    xs = np.linspace(0, w - 1, out_w)
    y0 = np.floor(ys).astype(int)
    x0 = np.floor(xs).astype(int)
    y1 = np.clip(y0 + 1, 0, h - 1)
    x1 = np.clip(x0 + 1, 0, w - 1)
    wy = (ys - y0)[:, None, None]
    wx = (xs - x0)[None, :, None]
    top = img[y0][:, x0] * (1 - wx) + img[y0][:, x1] * wx
    bot = img[y1][:, x0] * (1 - wx) + img[y1][:, x1] * wx
    return top * (1 - wy) + bot * wy


def solid_mask(rgb, bg_thresh=0.86):
    h, w, _ = rgb.shape
    gray = rgb.mean(axis=2)
    cand = gray >= bg_thresh
    ext = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if cand[0, x] and not ext[0, x]:
            ext[0, x] = True; q.append((0, x))
        if cand[h - 1, x] and not ext[h - 1, x]:
            ext[h - 1, x] = True; q.append((h - 1, x))
    for y in range(h):
        if cand[y, 0] and not ext[y, 0]:
            ext[y, 0] = True; q.append((y, 0))
        if cand[y, w - 1] and not ext[y, w - 1]:
            ext[y, w - 1] = True; q.append((y, w - 1))
    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not ext[ny, nx] and cand[ny, nx]:
                ext[ny, nx] = True
                q.append((ny, nx))
    return ~ext


def bbox_of(rgb):
    m = solid_mask(rgb, 0.85)
    ys, xs = np.where(m)
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def crop_rel(rgb, bb, rx0, ry0, rx1, ry1, out_w=640, out_h=440):
    """Crop relative to detected car bounding box [x0..x1, y0..y1], keeping aspect ratio cleanly."""
    x0, y0, x1, y1 = bb
    bw, bh = float(x1 - x0), float(y1 - y0)
    h, w, _ = rgb.shape
    cx0 = max(0, int(round(x0 + rx0 * bw)))
    cx1 = min(w, int(round(x0 + rx1 * bw)))
    cy0 = max(0, int(round(y0 + ry0 * bh)))
    cy1 = min(h, int(round(y0 + ry1 * bh)))
    patch = rgb[cy0:cy1, cx0:cx1]
    # Fit into (out_h, out_w) preserving aspect ratio
    ph, pw, _ = patch.shape
    scale = min(out_w / float(max(1, pw)), out_h / float(max(1, ph)))
    nh, nw = max(1, int(round(ph * scale))), max(1, int(round(pw * scale)))
    rs = resize_bilinear(patch, nh, nw)
    canvas = np.ones((out_h, out_w, 3), dtype=np.float32) * 0.96
    oy = (out_h - nh) // 2
    ox = (out_w - nw) // 2
    canvas[oy:oy + nh, ox:ox + nw] = rs
    return canvas


def main():
    views = ["01_front_34", "02_rear_34", "03_side", "04_front", "05_rear", "06_top"]
    refs = {v: load_rgb(f"ref_views/{v}.png") for v in views}
    ours = {v: load_rgb(f"renders/prop_final/full_clay_{v}.png") for v in views}
    rbb = {v: bbox_of(refs[v]) for v in views}
    obb = {v: bbox_of(ours[v]) for v in views}

    # 12 surgical macro zones: (filename_slug, view_name, (rx0, ry0, rx1, ry1))
    zones = [
        ("01_front_fascia",       "04_front",    (-0.04, 0.42, 1.04, 1.04)),
        ("02_front_corner_hood",  "01_front_34", (-0.04, 0.28, 0.56, 1.02)),
        ("03_cowl_pillar_mirror", "04_front",    (-0.06, -0.04, 1.06, 0.62)),
        ("04_side_front_wheel",   "03_side",     (-0.02, 0.14, 0.46, 1.04)),
        ("05_door_rocker_body",   "01_front_34", (0.38, 0.24, 0.96, 1.02)),
        ("06_quarter_window",     "03_side",     (0.32, -0.06, 0.80, 0.72)),
        ("07_louvers_roof_top",   "06_top",      (0.28, 0.04, 0.96, 0.96)),
        ("08_wing_endplate_34",   "02_rear_34",  (-0.04, -0.06, 0.52, 0.58)),
        ("09_rear_fascia_lamps",  "05_rear",     (-0.04, 0.24, 1.04, 0.80)),
        ("10_rear_diffuser_low",  "05_rear",     (-0.04, 0.56, 1.04, 1.05)),
        ("11_rear_34_quarter",    "02_rear_34",  (0.18, 0.02, 0.82, 1.02)),
        ("12_top_front_hood",     "06_top",      (-0.04, -0.04, 0.56, 1.04)),
    ]

    sep = np.ones((440, 6, 3), dtype=np.float32) * 0.12
    # Also pack into 3 contact grids of 4 pairs each (so reading is super fast and crystal-sharp!)
    pairs = []
    for slug, v, (rx0, ry0, rx1, ry1) in zones:
        c_ref = crop_rel(refs[v], rbb[v], rx0, ry0, rx1, ry1, 640, 440)
        c_our = crop_rel(ours[v], obb[v], rx0, ry0, rx1, ry1, 640, 440)
        pair = np.hstack([c_ref, sep, c_our])
        save_rgb(pair, f"renders/zoom_audit/{slug}.png")
        pairs.append((slug, pair))

    # Build 3 high-res 4-row sheets (1286 x 1784 each) for super clear visual inspection!
    hsep = np.ones((8, 1286, 3), dtype=np.float32) * 0.12
    for g_idx in range(3):
        chunk = [pairs[g_idx * 4 + k][1] for k in range(4)]
        sheet = chunk[0]
        for p in chunk[1:]:
            sheet = np.vstack([sheet, hsep, p])
        save_rgb(sheet, f"renders/zoom_audit/grid_{g_idx + 1}.png")
    print("Generated 12 macro zoom pairs + 3 inspection grids.")


if __name__ == "__main__":
    main()
