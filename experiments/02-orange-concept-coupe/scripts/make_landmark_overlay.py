"""Exact uniform-scale landmark comparison & visual overlay generator.

Aligns OUR model render to REF using UNIFORM image scaling only, matching:
  - Side view: overall body length (excluding rear wing) & ground line (tire contact)
  - Top view: overall body length (excluding rear wing) & lateral centerline
  - Front view: overall body width & ground line

Outputs:
  1. Direct quantitative landmark table (exact coordinates in normalized L_body & H_ref)
  2. High-clarity visual side overlay (reference + colored contour + labeled landmarks)
  3. Side-by-side Top & Front uniform-scale overlays to separate camera vs shape differences
"""

import os
import sys
import math
import bpy
import numpy as np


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
    img = bpy.data.images.new("out_tmp", width=w, height=h, alpha=True)
    img.pixels.foreach_set(flat)
    img.filepath_raw = os.path.abspath(path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def resize_bilinear(img, out_h, out_w):
    h, w, c = img.shape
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


def detect_side_metrics(im, is_ref=True):
    """Find exact body-only endpoints (excluding wing!), ground line, roof height, and silhouette curve."""
    h, w, _ = im.shape
    gray = im.mean(axis=2)
    # Strict threshold to exclude soft floor contact shadow
    # In ref, background is ~0.95-0.98; in clay render, studio floor/bg is ~0.92-0.98
    mask = gray < 0.84
    ys, xs = np.where(mask)
    y_bot = int(ys.max())
    H_est = y_bot - int(ys.min())

    # Body-only horizontal bounds: measure strictly below wing (z in [0.18..0.52] H_est)
    # Wait: include front splitter / nose tip (z in [0.06..0.52] H_est) and rear bumper (z in [0.16..0.56] H_est)
    # Exclude wing which is at z > 0.72 H_est!
    band_front = mask[y_bot - int(0.50 * H_est):y_bot - int(0.05 * H_est), :]
    band_rear = mask[y_bot - int(0.62 * H_est):y_bot - int(0.22 * H_est), :]
    bx0 = int(np.where(band_front)[1].min())
    bx1 = int(np.where(band_rear)[1].max())
    L_body = bx1 - bx0

    # Refine exact ground contact line directly underneath the two tires (x in [0.15..0.26]L and [0.76..0.88]L)
    # Use a stricter dark threshold (< 0.55 for ref dark tire, < 0.78 for gray clay tire) so faint floor shadow isn't counted!
    tire_thresh = 0.52 if is_ref else 0.74
    f_slice = gray[:, bx0 + int(0.14 * L_body):bx0 + int(0.28 * L_body)] < tire_thresh
    r_slice = gray[:, bx0 + int(0.75 * L_body):bx0 + int(0.89 * L_body)] < tire_thresh
    y_ground = int(round(0.5 * (np.where(f_slice)[0].max() + np.where(r_slice)[0].max())))

    # Roof top excluding wing (x in [0.35..0.75] L_body)
    cab_ys = np.where(mask[:, bx0 + int(0.35 * L_body):bx0 + int(0.75 * L_body)])[0]
    y_roof = int(cab_ys.min())
    H_body = y_ground - y_roof

    # Top silhouette z(u) for u = (x - bx0) / L_body in [0..1]
    top_z = np.full(L_body + 1, np.nan)
    bot_z = np.full(L_body + 1, np.nan)
    for dx in range(L_body + 1):
        col = mask[:y_ground + 2, bx0 + dx]
        # Exclude rear wing at u > 0.76 when tracing rear deck top silhouette?
        # Wait: find highest car body pixel; for u > 0.78, wing has a gap below it!
        idx = np.where(col)[0]
        if len(idx):
            top_z[dx] = (y_ground - idx.min()) / float(H_body)
            bot_z[dx] = (y_ground - idx.max()) / float(H_body)

    # Also detect wheel centers directly on REF (orange vs dark wheel) or OURS (from known 3D projections)
    return {
        "bx0": bx0, "bx1": bx1, "L_body": L_body,
        "y_ground": y_ground, "y_roof": y_roof, "H_body": H_body,
        "L_over_H": L_body / float(H_body),
        "top_z": top_z, "bot_z": bot_z,
        "mask": mask,
    }


def detect_top_metrics(im):
    h, w, _ = im.shape
    gray = im.mean(axis=2)
    mask = gray < 0.84
    ys, xs = np.where(mask)
    # Exclude rear wing on the right side (wing is widest straight vertical bar on far right,
    # while body tail curves cleanly around centerline y_mid)
    y_mid = int(round(0.5 * (ys.min() + ys.max())))
    # Measure nose tip at centerline band
    ctr_xs = np.where(mask[y_mid - 15:y_mid + 16, :])[1]
    bx0 = int(ctr_xs.min())
    # In Top view, wing trailing edge covers the rear tail tip on centerline! Wait: let's check both
    # overall width (mirrors excluded -> sample x in [0.15..0.85] of total span) and nose-to-wing-TE!
    x_all0, x_all1 = int(xs.min()), int(xs.max())
    L_tot = x_all1 - x_all0
    # Body width over rear haunches (x in [0.68..0.82] of L_tot, avoiding mirrors at ~0.35 and wing at ~0.92!)
    r_ys = np.where(mask[:, x_all0 + int(0.68 * L_tot):x_all0 + int(0.84 * L_tot)])[0]
    W_rear = int(r_ys.max() - r_ys.min())
    y_ctr = 0.5 * (r_ys.min() + r_ys.max())
    # Front fender width (x in [0.14..0.28] of L_tot)
    f_ys = np.where(mask[:, x_all0 + int(0.14 * L_tot):x_all0 + int(0.28 * L_tot)])[0]
    W_front = int(f_ys.max() - f_ys.min())
    # Door waist width (x in [0.46..0.58] of L_tot)
    d_ys = np.where(mask[:, x_all0 + int(0.46 * L_tot):x_all0 + int(0.58 * L_tot)])[0]
    W_door = int(d_ys.max() - d_ys.min())
    return {
        "x0": x_all0, "x1": x_all1, "L_tot": L_tot,
        "y_ctr": y_ctr, "W_rear": W_rear, "W_front": W_front, "W_door": W_door,
        "mask": mask,
    }


def detect_front_metrics(im, is_ref=True):
    gray = im.mean(axis=2)
    mask = gray < 0.84
    ys, xs = np.where(mask)
    y_bot = int(ys.max())
    H_est = y_bot - int(ys.min())
    tire_thresh = 0.52 if is_ref else 0.74
    y_ground = int(np.where(gray < tire_thresh)[0].max())
    # Body width (excluding mirrors at z > 0.65 H_est)
    body_xs = np.where(mask[y_ground - int(0.58 * H_est):y_ground - int(0.15 * H_est), :])[1]
    x0, x1 = int(body_xs.min()), int(body_xs.max())
    W_body = x1 - x0
    x_ctr = 0.5 * (x0 + x1)
    y_roof = int(np.where(mask[:, int(x_ctr - 0.15 * W_body):int(x_ctr + 0.15 * W_body)])[0].min())
    H_body = y_ground - y_roof
    return {
        "x0": x0, "x1": x1, "W_body": W_body, "x_ctr": x_ctr,
        "y_ground": y_ground, "y_roof": y_roof, "H_body": H_body,
        "W_over_H": W_body / float(H_body),
        "mask": mask,
    }


def draw_line(canvas, x0, y0, x1, y1, color, thickness=2):
    h, w, _ = canvas.shape
    n = int(max(abs(x1 - x0), abs(y1 - y0))) + 1
    xs = np.linspace(x0, x1, n)
    ys = np.linspace(y0, y1, n)
    r = max(0, thickness // 2)
    for x, y in zip(xs, ys):
        ix, iy = int(round(x)), int(round(y))
        y_a, y_b = max(0, iy - r), min(h, iy + r + 1)
        x_a, x_b = max(0, ix - r), min(w, ix + r + 1)
        canvas[y_a:y_b, x_a:x_b] = color


def draw_circle(canvas, cx, cy, rad, color, thickness=2):
    n = max(64, int(2 * math.pi * rad))
    angs = np.linspace(0, 2 * math.pi, n)
    h, w, _ = canvas.shape
    r = max(0, thickness // 2)
    for a in angs:
        ix = int(round(cx + rad * math.cos(a)))
        iy = int(round(cy + rad * math.sin(a)))
        y_a, y_b = max(0, iy - r), min(h, iy + r + 1)
        x_a, x_b = max(0, ix - r), min(w, ix + r + 1)
        canvas[y_a:y_b, x_a:x_b] = color


def draw_cross(canvas, cx, cy, size, color, thickness=2):
    draw_line(canvas, cx - size, cy, cx + size, cy, color, thickness)
    draw_line(canvas, cx, cy - size, cx, cy + size, color, thickness)


def edge_map(mask):
    """1-px outer silhouette outline of a boolean mask."""
    p = np.pad(mask, 1, mode="constant", constant_values=False)
    eroded = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return mask & (~eroded)


def solid_silhouette_mask(rgb, bg_thresh=0.86):
    """Hole-free outer silhouette via border flood-fill (eliminates false highlight loops inside the body!)."""
    from collections import deque
    h, w, _ = rgb.shape
    gray = rgb.mean(axis=2)
    is_bg_cand = gray >= bg_thresh
    ext_bg = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if is_bg_cand[0, x] and not ext_bg[0, x]:
            ext_bg[0, x] = True; q.append((0, x))
        if is_bg_cand[h - 1, x] and not ext_bg[h - 1, x]:
            ext_bg[h - 1, x] = True; q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0] and not ext_bg[y, 0]:
            ext_bg[y, 0] = True; q.append((y, 0))
        if is_bg_cand[y, w - 1] and not ext_bg[y, w - 1]:
            ext_bg[y, w - 1] = True; q.append((y, w - 1))
    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not ext_bg[ny, nx] and is_bg_cand[ny, nx]:
                ext_bg[ny, nx] = True
                q.append((ny, nx))
    return ~ext_bg


def dilate_mask(m, r=1):
    out = m.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dy == 0 and dx == 0:
                continue
            shifted = np.roll(np.roll(m, dy, axis=0), dx, axis=1)
            out |= shifted
    return out


def align_uniform(src, sx0, sy_anchor, scale, out_h, out_w, tx0, ty_anchor):
    """Warp `src` into `(out_h, out_w)` with UNIFORM scale `scale`, mapping `(sx0, sy_anchor) -> (tx0, ty_anchor)`."""
    sh, sw, _ = src.shape
    out = np.ones((out_h, out_w, 3), dtype=np.float32) * 0.96
    # Map target pixel (x, y) back to source (sx, sy)
    xs = sx0 + (np.arange(out_w, dtype=np.float32) - tx0) / scale
    ys = sy_anchor + (np.arange(out_h, dtype=np.float32) - ty_anchor) / scale
    valid_x = (xs >= 0) & (xs < sw - 1)
    valid_y = (ys >= 0) & (ys < sh - 1)
    vx_idx = np.where(valid_x)[0]
    vy_idx = np.where(valid_y)[0]
    if len(vx_idx) == 0 or len(vy_idx) == 0:
        return out
    xs_v = xs[vx_idx]
    ys_v = ys[vy_idx]
    x0 = np.floor(xs_v).astype(int)
    y0 = np.floor(ys_v).astype(int)
    wx = (xs_v - x0)[None, :, None]
    wy = (ys_v - y0)[:, None, None]
    top = src[y0][:, x0] * (1 - wx) + src[y0][:, x0 + 1] * wx
    bot = src[y0 + 1][:, x0] * (1 - wx) + src[y0 + 1][:, x0 + 1] * wx
    patch = top * (1 - wy) + bot * wy
    out[vy_idx[0]:vy_idx[-1] + 1, vx_idx[0]:vx_idx[-1] + 1] = patch
    return out


def main():
    render_dir = sys.argv[sys.argv.index("--") + 1]
    tag = sys.argv[sys.argv.index("--") + 2]
    out_dir = "renders/prop_pass"
    os.makedirs(out_dir, exist_ok=True)

    # 1. Load REF and OUR side, top, front
    ref_side = load_rgb("ref_views/03_side.png")
    our_side = load_rgb(os.path.join(render_dir, "full_clay_03_side.png"))
    ref_top = load_rgb("ref_views/06_top.png")
    our_top = load_rgb(os.path.join(render_dir, "full_clay_06_top.png"))
    ref_front = load_rgb("ref_views/04_front.png")
    our_front = load_rgb(os.path.join(render_dir, "full_clay_04_front.png"))

    ms_ref = detect_side_metrics(ref_side, is_ref=True)
    ms_our = detect_side_metrics(our_side, is_ref=False)

    # Uniformly scale REF & OUR side views onto a crisp 1260 x 560 canvas
    # Target body length = 1040 px (from tx0 = 80 to tx1 = 1120), ground line at ty_g = 485!
    CW, CH = 1260, 560
    TX0, L_TGT, TY_G = 85.0, 1020.0, 488.0
    s_ref = L_TGT / float(ms_ref["L_body"])
    s_our = L_TGT / float(ms_our["L_body"])

    ref_s_al = align_uniform(ref_side, ms_ref["bx0"], ms_ref["y_ground"], s_ref, CH, CW, TX0, TY_G)
    our_s_al = align_uniform(our_side, ms_our["bx0"], ms_our["y_ground"], s_our, CH, CW, TX0, TY_G)

    # Measure exact aligned landmarks on BOTH images on the SAME uniform-scaled 1260x560 canvas!
    ref_gray = ref_s_al.mean(axis=2)
    our_gray = our_s_al.mean(axis=2)
    ref_mask = solid_silhouette_mask(ref_s_al, bg_thresh=0.85)
    our_mask = solid_silhouette_mask(our_s_al, bg_thresh=0.85)
    ref_orange = (ref_s_al[:, :, 0] > 0.30) & ((ref_s_al[:, :, 0] - ref_s_al[:, :, 2]) > 0.16)

    # Find exact REF tire centers & radii at z = 0.27 H_ref (where tires are dark non-orange circles!)
    H_ref_px = ms_ref["H_body"] * s_ref
    H_our_px = ms_our["H_body"] * s_our

    def find_ref_wheels():
        ry = int(round(TY_G - 0.27 * H_ref_px))
        # Dark wheel opening pixels inside body
        wpx = (~ref_orange[ry, int(TX0):int(TX0 + L_TGT)]) & (ref_gray[ry, int(TX0):int(TX0 + L_TGT)] < 0.65)
        cols = np.where(wpx)[0]
        splits = np.where(np.diff(cols) > 20)[0]
        cl = [c for c in np.split(cols, splits + 1) if len(c) > 40]
        out = []
        for c in (cl[0], cl[-1]):
            x0, x1 = int(c.min() + TX0), int(c.max() + TX0)
            cx = 0.5 * (x0 + x1)
            # Measure vertical top of dark wheel/tire at cx
            col_or = ref_orange[:int(TY_G) + 1, int(round(cx))]
            col_dk = (ref_gray[:int(TY_G) + 1, int(round(cx))] < 0.52) & (~col_or)
            # Keep only below z=0.65 H_ref
            y_hi_lim = int(TY_G - 0.65 * H_ref_px)
            w_ys = np.where(col_dk[y_hi_lim:])[0] + y_hi_lim
            y_top_tire = int(w_ys.min())
            r_tire = 0.5 * (TY_G - y_top_tire)
            cy = TY_G - r_tire
            out.append((cx, cy, r_tire, x0, x1))
        return out

    ref_wheels = find_ref_wheels()

    # For OUR model, compute exact projected 3D wheel centers on the aligned canvas directly from config.py!
    # Also verify against tire bottom contact in our_s_al!
    sys.path.insert(0, os.getcwd())
    from car_builder import config as C
    # In our 3D model, body spans [-2.15 .. +2.15] (L=4.30m) + splitter front overhang (-0.044 ahead of chin undercut ~ -2.158)
    # Wait: measure exact front & rear wheel arch circles directly from our clay mask (dark tire tread shadow / wheel arches)
    # Better yet: project exact 3D points of the active side camera into pixel coords of our_side, then transform by align_uniform!
    # Let's compute exact 3D-to-pixel projection for 03_side camera: loc=(18.80, 0.05, 0.78), target=(0.0, 0.05, 0.78), lens=135mm, sensor_w=36mm!
    def proj_our_side(x3, y3, z3):
        # Perspective camera at (18.80, 0.05, 0.78) looking along -X, sensor_w=36mm, lens=135mm
        cam_x, cam_y, cam_z = 18.80, 0.05, 0.78
        depth = cam_x - x3
        f_norm = 135.0 / 36.0  # focal / sensor_w
        # Image plane u_img = 0.5 + f_norm * (y3 - cam_y) / depth (since +Y is right in side view!)
        # Wait: sensor_h = 36 * (H/W) -> v_img = 0.5 - f_norm * (W/H) * (z3 - cam_z) / depth
        sh, sw, _ = our_side.shape
        u_px = sw * (0.5 + f_norm * (y3 - cam_y) / depth)
        v_px = sh * (0.5 - f_norm * (sw / float(sh)) * (z3 - cam_z) / depth)
        # Apply align_uniform transform
        ax = TX0 + (u_px - ms_our["bx0"]) * s_our
        ay = TY_G + (v_px - ms_our["y_ground"]) * s_our
        return ax, ay

    # Exact projected OUR wheel centers & radii (outer tire face x = WHEEL_*_OUTER_X)
    of_cx, of_cy = proj_our_side(C.WHEEL_FRONT_OUTER_X, C.Y_FRONT_AXLE, C.WHEEL_FRONT_RADIUS)
    _, of_top_y = proj_our_side(C.WHEEL_FRONT_OUTER_X, C.Y_FRONT_AXLE, 2.0 * C.WHEEL_FRONT_RADIUS)
    of_r = of_cy - of_top_y

    or_cx, or_cy = proj_our_side(C.WHEEL_REAR_OUTER_X, C.Y_REAR_AXLE, C.WHEEL_REAR_RADIUS)
    _, or_top_y = proj_our_side(C.WHEEL_REAR_OUTER_X, C.Y_REAR_AXLE, 2.0 * C.WHEEL_REAR_RADIUS)
    or_r = or_cy - or_top_y

    # Measure exact REF side-window glass bounds (bright grey/white glass inside cabin at z=0.68..0.94 H)
    def find_ref_side_window():
        y0 = int(TY_G - 0.94 * H_ref_px)
        y1 = int(TY_G - 0.67 * H_ref_px)
        x_a = int(TX0 + 0.30 * L_TGT)
        x_b = int(TX0 + 0.78 * L_TGT)
        # Side window glass is bright/neutral (NOT orange) inside cabin silhouette
        sub_or = ref_orange[y0:y1, x_a:x_b]
        sub_gr = ref_gray[y0:y1, x_a:x_b]
        # Inside the cabin (below top roof silhouette)
        win = (~sub_or) & (sub_gr > 0.32) & (sub_gr < 0.88)
        # Filter out exterior white background outside the car silhouette!
        # Inside car: column has orange below AND car pixels above!
        car_sub = ref_mask[y0:y1, x_a:x_b]
        # Build interior mask: pixels vertically bounded by car body above and below
        interior = np.zeros_like(car_sub)
        for c in range(x_b - x_a):
            col_or_all = np.where(ref_orange[:, x_a + c])[0]
            if len(col_or_all) >= 2:
                # Top orange (roof rail/A-pillar) to bottom orange (door beltline)
                yo_top, yo_bot = col_or_all.min(), col_or_all.max()
                for r in range(y1 - y0):
                    if yo_top + 2 < (y0 + r) < yo_bot - 2:
                        interior[r, c] = True
        wmask = win & interior
        wys, wxs = np.where(wmask)
        return (
            float(wxs.min() + x_a), float(wxs.max() + x_a),
            float(wys.min() + y0), float(wys.max() + y0),
        )

    rw_x0, rw_x1, rw_y0, rw_y1 = find_ref_side_window()

    # Exact OUR side-window landmarks via 3D projection:
    # - Windshield base centerline (s=0, ty=0) & outer A-pillar root (s=1, ty=0)
    # - Roof front header (s=0, ty=1) & roof peak (Y=0.16..0.44)
    # - Rear side-window termination (Y=0.918, v=0.12)
    from car_builder import surface as S
    ws_c_x3, ws_c_y3, ws_c_z3 = S.eval_windshield_pt(0.0, 0.0)
    ws_o_x3, ws_o_y3, ws_o_z3 = S.eval_windshield_pt(0.0, 1.0)
    rh_c_x3, rh_c_y3, rh_c_z3 = S.eval_windshield_pt(1.0, 0.0)
    qw_y3, qw_v3 = S.eval_quarter_arch_yv(0.90)
    qw_x3, qw_z3 = S.eval_greenhouse_side(qw_y3, qw_v3)

    our_ws_ctr_px = proj_our_side(ws_c_x3, ws_c_y3, ws_c_z3)
    our_ws_out_px = proj_our_side(ws_o_x3, ws_o_y3, ws_o_z3)
    our_rh_ctr_px = proj_our_side(rh_c_x3, rh_c_y3, rh_c_z3)
    our_qw_end_px = proj_our_side(qw_x3, qw_y3, qw_z3)

    # Measure exact silhouette heights z(u) at key stations along L_body for BOTH REF and OURS!
    def sample_top_z(mask, u_frac):
        x = int(round(TX0 + u_frac * L_TGT))
        # Restrict below rear wing for u > 0.78: look for lowest gap if wing exists, or scan up from mid-body!
        y_mid = int(round(TY_G - 0.45 * H_ref_px))
        col = mask[:int(TY_G) + 1, x]
        # Walk UP from y_mid until hitting background (white)! That cleanly traces the body/roof/rear-deck
        # silhouette WITHOUT jumping up onto the floating rear wing!!
        y = y_mid
        while y > 10 and col[y]:
            y -= 1
        return (TY_G - (y + 1)) / float(H_ref_px)

    def sample_sill_z(mask, u_frac):
        x = int(round(TX0 + u_frac * L_TGT))
        y_mid = int(round(TY_G - 0.45 * H_ref_px))
        col = mask[:int(TY_G) + 2, x]
        y = y_mid
        while y < int(TY_G) and col[y]:
            y += 1
        return (TY_G - (y - 1)) / float(H_ref_px)

    # Find exact front-edge u where upper silhouette crosses height fractions (hood -> windshield -> roof!)
    def find_front_u_at_z(mask, z_frac):
        y = int(round(TY_G - z_frac * H_ref_px))
        row = mask[y, int(TX0):int(TX0 + 0.72 * L_TGT)]
        xs = np.where(row)[0]
        return (xs.min() / L_TGT) if len(xs) else float("nan")

    def find_rear_u_at_z(mask, z_frac):
        y = int(round(TY_G - z_frac * H_ref_px))
        row = mask[y, int(TX0):int(TX0 + 0.86 * L_TGT)]
        xs = np.where(row)[0]
        return (xs.max() / L_TGT) if len(xs) else float("nan")

    print(f"\n================ LANDMARK REPORT ({tag}) ================")
    print(f"Body L/H:          REF = {ms_ref['L_over_H']:.3f}  |  OURS = {ms_our['L_over_H']:.3f}  (delta H = {(H_our_px - H_ref_px)/H_ref_px*100:+.1f}%)")
    rf, rr = ref_wheels
    print(f"Front wheel cx:    REF = {(rf[0]-TX0)/L_TGT:.3f}L (R={rf[2]/L_TGT:.3f}L) | OURS = {(of_cx-TX0)/L_TGT:.3f}L (R={of_r/L_TGT:.3f}L)")
    print(f"Rear  wheel cx:    REF = {(rr[0]-TX0)/L_TGT:.3f}L (R={rr[2]/L_TGT:.3f}L) | OURS = {(or_cx-TX0)/L_TGT:.3f}L (R={or_r/L_TGT:.3f}L)")
    print(f"Wheelbase (WB):    REF = {(rr[0]-rf[0])/L_TGT:.3f}L | OURS = {(or_cx-of_cx)/L_TGT:.3f}L  (delta = {((or_cx-of_cx)-(rr[0]-rf[0]))/L_TGT:+.3f}L)")
    print(f"Side window span:  REF = [{(rw_x0-TX0)/L_TGT:.3f}L .. {(rw_x1-TX0)/L_TGT:.3f}L] (len={(rw_x1-rw_x0)/L_TGT:.3f}L)")
    print(f"  OUR ws_ctr={(our_ws_ctr_px[0]-TX0)/L_TGT:.3f}L, ws_outer={(our_ws_out_px[0]-TX0)/L_TGT:.3f}L, roof_hdr={(our_rh_ctr_px[0]-TX0)/L_TGT:.3f}L, rear_win_end={(our_qw_end_px[0]-TX0)/L_TGT:.3f}L")

    print("\n--- Front Profile (Hood -> Windshield Base -> Roof Header) ---")
    for zf in [0.45, 0.55, 0.63, 0.68, 0.72, 0.76, 0.80, 0.85, 0.90, 0.95, 0.98]:
        ur = find_front_u_at_z(ref_mask, zf)
        uo = find_front_u_at_z(our_mask, zf)
        print(f"  z={zf:.2f} H_ref:  REF u={ur:.3f}L  |  OURS u={uo:.3f}L  |  delta={uo-ur:+.3f}L ({(uo-ur)*4300:+.0f} mm)")

    print("\n--- Roof Peak & Fastback Slope (Rear Profile) ---")
    for zf in [0.98, 0.95, 0.90, 0.85, 0.80]:
        ur = find_rear_u_at_z(ref_mask, zf)
        uo = find_rear_u_at_z(our_mask, zf)
        print(f"  z={zf:.2f} H_ref:  REF u={ur:.3f}L  |  OURS u={uo:.3f}L  |  delta={uo-ur:+.3f}L ({(uo-ur)*4300:+.0f} mm)")

    print("\n--- Upper Silhouette Height z/H_ref along Body u = [0.05 .. 0.95] ---")
    for uf in [0.05, 0.12, 0.20, 0.28, 0.35, 0.42, 0.50, 0.58, 0.65, 0.72, 0.80, 0.88, 0.95]:
        zr = sample_top_z(ref_mask, uf)
        zo = sample_top_z(our_mask, uf)
        print(f"  u={uf:.2f}L:  REF z={zr:.3f}H  |  OURS z={zo:.3f}H  |  delta={zo-zr:+.3f}H ({(zo-zr)*1265:+.0f} mm)")

    print("\n--- Lower Sill Height z/H_ref along Wheelbase u = [0.35, 0.50, 0.65] ---")
    for uf in [0.35, 0.50, 0.65]:
        zr = sample_sill_z(ref_mask, uf)
        zo = sample_sill_z(our_mask, uf)
        print(f"  u={uf:.2f}L:  REF sill={zr:.3f}H  |  OURS sill={zo:.3f}H  |  delta={zo-zr:+.3f}H ({(zo-zr)*1265:+.0f} mm)")

    # =========================================================================
    # COMPOSITE HIGH-CLARITY SIDE OVERLAY IMAGE (2 stacked panels):
    #   Top panel: 55% REF + 45% OUR clay ghost + bright CYAN (REF) vs MAGENTA (OURS) silhouette outlines
    #              + exact landmark markers (endpoints, wheels, windshield base, roof peak, rear window end, sill)
    #   Bottom panel: Clean REF photo with bright MAGENTA outline of OUR model + landmark ticks!
    # =========================================================================
    ref_edge = dilate_mask(edge_map(ref_mask), r=1)
    our_edge = dilate_mask(edge_map(our_mask), r=1)

    p1 = 0.55 * ref_s_al + 0.45 * our_s_al
    p1[ref_edge] = np.array([0.00, 0.85, 0.95], dtype=np.float32)   # CYAN = REF outline
    p1[our_edge] = np.array([0.98, 0.12, 0.55], dtype=np.float32)   # MAGENTA = OUR outline

    p2 = ref_s_al.copy()
    p2[our_edge] = np.array([0.98, 0.12, 0.55], dtype=np.float32)   # MAGENTA = OUR silhouette over clean REF

    CYAN = np.array([0.00, 0.82, 0.95], dtype=np.float32)
    MAG = np.array([0.98, 0.12, 0.55], dtype=np.float32)
    YEL = np.array([0.98, 0.82, 0.05], dtype=np.float32)
    GRN = np.array([0.10, 0.88, 0.30], dtype=np.float32)

    for canvas in (p1, p2):
        # 1. Ground line & Front/Rear body endpoints (vertical yellow dashed-like thin lines)
        draw_line(canvas, 20, TY_G, CW - 20, TY_G, np.array([0.25, 0.25, 0.25]), 1)
        draw_line(canvas, TX0, 30, TX0, TY_G + 18, YEL, 2)
        draw_line(canvas, TX0 + L_TGT, 30, TX0 + L_TGT, TY_G + 18, YEL, 2)

        # 2. Wheel centers & tire outlines: CYAN = REF, MAGENTA = OURS
        for (rcx, rcy, rrad, _, _) in ref_wheels:
            draw_circle(canvas, rcx, rcy, rrad, CYAN, 2)
            draw_cross(canvas, rcx, rcy, 10, CYAN, 2)
        for (ocx, ocy, orad) in [(of_cx, of_cy, of_r), (or_cx, or_cy, or_r)]:
            draw_circle(canvas, ocx, ocy, orad, MAG, 2)
            draw_cross(canvas, ocx, ocy, 8, MAG, 2)

        # 3. Windshield base vertical guides (REF z=0.72H vs OUR ws_ctr & ws_outer)
        u_ws_ref = find_front_u_at_z(ref_mask, 0.72)
        x_ws_ref = TX0 + u_ws_ref * L_TGT
        draw_line(canvas, x_ws_ref, TY_G - 1.05 * H_ref_px, x_ws_ref, TY_G - 0.58 * H_ref_px, CYAN, 2)
        draw_line(canvas, our_ws_ctr_px[0], TY_G - 1.05 * H_ref_px, our_ws_ctr_px[0], TY_G - 0.58 * H_ref_px, MAG, 2)
        draw_cross(canvas, our_ws_out_px[0], our_ws_out_px[1], 7, MAG, 2)

        # 4. Roof highest region horizontal line (REF roof peak vs OUR roof peak)
        y_rf_top = TY_G - H_ref_px
        y_ou_top = TY_G - H_our_px
        draw_line(canvas, TX0 + 0.40 * L_TGT, y_rf_top, TX0 + 0.76 * L_TGT, y_rf_top, CYAN, 2)
        draw_line(canvas, TX0 + 0.40 * L_TGT, y_ou_top, TX0 + 0.76 * L_TGT, y_ou_top, MAG, 2)

        # 5. Rear side-window termination vertical ticks (REF = CYAN, OURS = MAGENTA)
        draw_line(canvas, rw_x1, TY_G - 0.98 * H_ref_px, rw_x1, TY_G - 0.62 * H_ref_px, CYAN, 2)
        draw_line(canvas, our_qw_end_px[0], TY_G - 0.98 * H_ref_px, our_qw_end_px[0], TY_G - 0.62 * H_ref_px, MAG, 2)

        # 6. Lower sill mid-wheelbase markers (green ticks at u = 0.50)
        x_mid = TX0 + 0.50 * L_TGT
        y_sr = TY_G - sample_sill_z(ref_mask, 0.50) * H_ref_px
        y_so = TY_G - sample_sill_z(our_mask, 0.50) * H_ref_px
        draw_line(canvas, x_mid - 60, y_sr, x_mid + 60, y_sr, CYAN, 2)
        draw_line(canvas, x_mid - 60, y_so, x_mid + 60, y_so, MAG, 2)

    sep = np.ones((6, CW, 3), dtype=np.float32) * 0.15
    side_overlay = np.vstack([p1, sep, p2])
    save_rgb(side_overlay, os.path.join(out_dir, f"overlay_side_{tag}.png"))

    # =========================================================================
    # TOP & FRONT UNIFORM-SCALE OVERLAYS (to separate camera vs shape!)
    # =========================================================================
    mt_ref = detect_top_metrics(ref_top)
    mt_our = detect_top_metrics(our_top)
    # Align Top views uniformly on nose-to-wing-trailing-edge L_tot (or check W_rear/L_tot ratio!)
    print(f"\n--- TOP VIEW (Uniform-Scale Shape vs Camera Check) ---")
    print(f"  W_rear/L_tot:  REF = {mt_ref['W_rear']/mt_ref['L_tot']:.3f}  |  OURS = {mt_our['W_rear']/mt_our['L_tot']:.3f}")
    print(f"  W_front/W_rear: REF = {mt_ref['W_front']/mt_ref['W_rear']:.3f} | OURS = {mt_our['W_front']/mt_our['W_rear']:.3f}")
    print(f"  W_door/W_rear:  REF = {mt_ref['W_door']/mt_ref['W_rear']:.3f}  |  OURS = {mt_our['W_door']/mt_our['W_rear']:.3f}")

    # Align Top uniformly by W_rear (since wing overhang might differ between ref & ours!) -> wait:
    # Let's align Top uniformly by nose-to-rear-haunch / body length using the SAME scale from W_rear or L_tot!
    # Using L_body scale: in Top view, nose tip x0 is pure body; let's align x0 at TX0=90 with scale = 1040 / L_tot
    # AND check if rear wheel haunch peaks align!
    s_t_ref = 1040.0 / float(mt_ref["L_tot"])
    s_t_our = 1040.0 / float(mt_our["L_tot"])
    rt_al = align_uniform(ref_top, mt_ref["x0"], mt_ref["y_ctr"], s_t_ref, CH, CW, 100.0, CH * 0.5)
    ot_al = align_uniform(our_top, mt_our["x0"], mt_our["y_ctr"], s_t_our, CH, CW, 100.0, CH * 0.5)
    t_blend = 0.55 * rt_al + 0.45 * ot_al
    t_blend[dilate_mask(edge_map(solid_silhouette_mask(rt_al, 0.85)), 1)] = CYAN
    t_blend[dilate_mask(edge_map(solid_silhouette_mask(ot_al, 0.85)), 1)] = MAG

    mf_ref = detect_front_metrics(ref_front, is_ref=True)
    mf_our = detect_front_metrics(our_front, is_ref=False)
    print(f"\n--- FRONT VIEW (Uniform-Scale Shape vs Camera Check) ---")
    print(f"  W_body/H_body: REF = {mf_ref['W_over_H']:.3f}  |  OURS = {mf_our['W_over_H']:.3f}")
    s_f_ref = 560.0 / float(mf_ref["W_body"])
    s_f_our = 560.0 / float(mf_our["W_body"])
    rf_al = align_uniform(ref_front, mf_ref["x_ctr"], mf_ref["y_ground"], s_f_ref, CH, CW, CW * 0.5, TY_G)
    of_al = align_uniform(our_front, mf_our["x_ctr"], mf_our["y_ground"], s_f_our, CH, CW, CW * 0.5, TY_G)
    f_blend = 0.55 * rf_al + 0.45 * of_al
    f_blend[dilate_mask(edge_map(solid_silhouette_mask(rf_al, 0.85)), 1)] = CYAN
    f_blend[dilate_mask(edge_map(solid_silhouette_mask(of_al, 0.85)), 1)] = MAG

    tf_overlay = np.vstack([t_blend, sep, f_blend])
    save_rgb(tf_overlay, os.path.join(out_dir, f"overlay_top_front_{tag}.png"))
    print(f"\nSaved: {out_dir}/overlay_side_{tag}.png and {out_dir}/overlay_top_front_{tag}.png")


if __name__ == "__main__":
    main()
