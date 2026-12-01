"""Coherent Greenhouse Canopy — Extreme Micro-Detail Edition (Zones 3, 6, 7, 12):
- Forward-leaning wide flush B-pillar (64 mm base -> 52 mm top, leaning FORWARD matching Zone 6!)
- Gloss-black rear quarter-window triangle infill + front A-pillar corner mirror-mount gusset
- Flush flat 360-deg window surround molding + zero B-pillar top roof-rail pinhead slit!
- Rounded-corner 7-slat rear louver bay (R ~ 58 mm bezel, zero rear gap, hidden under-spines,
  +11 mm stepped trailing edges so 6-7 crisp sawtooth tips peek clearly in Side view!)
- ~24-deg swept-back sculpted side mirrors with fuller lower bowl & steeper stalk (Zones 3 & 12!)
- Articulated curved wiper blades + angled pivot arms + bridge knuckles inside recessed cowl plenum!
"""

import math
import bpy
import bmesh
from . import config as C
from . import surface as S


def _make_subd(name, bm, col, mats_list, mirror=True, mirror_merge=True, subdiv=2):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    col.objects.link(obj)
    for m in mats_list:
        obj.data.materials.append(m)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if mirror:
        mm = obj.modifiers.new("Mirror", "MIRROR")
        mm.use_axis = (True, False, False)
        mm.use_clip = mirror_merge
        mm.use_mirror_merge = mirror_merge
        mm.merge_threshold = 0.002
    if subdiv > 0:
        sd = obj.modifiers.new("Subsurf", "SUBSURF")
        sd.levels = subdiv
        sd.render_levels = subdiv
        sd.use_limit_surface = True
    return obj


def _build_side_window_perimeter_pts():
    """Closed counter-clockwise perimeter (x, y, z) on outer greenhouse side surface."""
    pts = []
    y_ap0 = S.eval_ws_front_y(1.0)
    y_ap1 = S.eval_ws_rear_y(1.0)

    # 1. Beltline front -> rear teardrop tip (y = 0.875, flush along Unibody_Shell beltline -> ZERO daylight sliver!)
    n_b = 14
    for i in range(n_b):
        t = i / float(n_b)
        y = (y_ap0 + 0.015) + t * (0.875 - (y_ap0 + 0.015))
        x, z = S.eval_greenhouse_side(y, 0.048)
        pts.append((x, y, z))

    # 2. Rounded teardrop rear corner + C-pillar arch (t = 1 -> 0)
    n_q = 14
    for i in range(n_q):
        t = 1.0 - (i / float(n_q))
        y_a, v_a = S.eval_quarter_arch_yv(t)
        x, z = S.eval_greenhouse_side(y_a, v_a)
        pts.append((x, y_a, z))

    # 3. Roof rail C-pillar start (0.405) -> A-pillar top (y_ap1)
    n_r = 8
    for i in range(n_r):
        t = i / float(n_r)
        y = 0.405 + t * (y_ap1 - 0.405)
        x, z = S.eval_greenhouse_side(y, 0.925)
        pts.append((x, y, z))

    # 4. A-pillar rake top -> beltline
    n_a = 10
    for i in range(n_a):
        ty = 1.0 - (i / float(n_a)) * 0.97
        xa, ya, za = S.eval_a_pillar_curve(ty)
        xr, zr = S.eval_greenhouse_side(y_ap1, 0.925)
        w = S.smoothstep(0.84, 1.0, ty)
        pts.append((xa * (1.0 - w) + xr * w, ya, za * (1.0 - w) + zr * w))

    return pts


def build_cabin_and_glazing(col, mats, mirror=True):
    objs = {}

    # 1. FULL LONG ARCHED ROOF PANEL (Flush seamless transition to C-pillar arch — ZERO pinhead slit!)
    rbm = bmesh.new()
    ny_r, nx_r = 16, 6
    y_roof_end = C.LOUVER_Y0 + 0.012
    r_grid = []
    for iy in range(ny_r + 1):
        ty = iy / float(ny_r)
        row = []
        for ix in range(nx_r + 1):
            s = ix / float(nx_r)
            y_front_s = S.eval_ws_rear_y(s)
            y_back_s = y_roof_end - 0.012 * (s ** 2.2)
            y_pt = y_front_s + ty * (y_back_s - y_front_s)
            g = S.eval_greenhouse_params(y_pt)
            s_max = 1.0
            z_tuck = 0.0
            if y_pt > 0.39:
                t_lv = S.smoothstep(C.LOUVER_Y0, C.LOUVER_Y1, y_pt)
                x_lv = C.LOUVER_HALF_W_TOP + t_lv * (C.LOUVER_HALF_W_BOT - C.LOUVER_HALF_W_TOP)
                # Step cleanly -10 mm underneath C-pillar arch behind y=0.405 -> ZERO B-pillar top slit AND ZERO z-fighting!
                s_lv = min(0.95, (x_lv - 0.004) / max(0.2, g["x_rail"]))
                w_c = S.smoothstep(0.395, 0.475, y_pt)
                s_max = (1.0 - w_c) * 1.0 + w_c * s_lv
                if ix == nx_r:
                    z_tuck = -0.011 * w_c
            x, z = S.eval_roof_cap(y_pt, s * s_max)
            if ix == 0:
                x = 0.0
            row.append(rbm.verts.new((x, y_pt, z + z_tuck)))
        r_grid.append(row)

    for iy in range(ny_r):
        for ix in range(nx_r):
            rbm.faces.new((r_grid[iy][ix], r_grid[iy + 1][ix], r_grid[iy + 1][ix + 1], r_grid[iy][ix + 1]))

    # Roof rail lip overlaps cleanly underneath C-pillar arch to y = 0.455 (-11 mm X/Z tuck behind 0.405 -> ZERO slit & ZERO z-fighting!)
    rail_front_idx = [iy for iy in range(ny_r + 1) if r_grid[iy][-1].co.y <= 0.460]
    if len(rail_front_idx) >= 2:
        rail_edge = [r_grid[iy][-1] for iy in rail_front_idx]
        r_lip1 = []
        r_lip2 = []
        for idx_k, v in enumerate(rail_edge):
            y = v.co.y
            w_t = S.smoothstep(0.395, 0.455, y)
            tuck_x = -0.012 * w_t
            tuck_z = -0.008 * w_t
            x1, z1 = S.eval_greenhouse_side(y, 0.925)
            r_lip1.append(rbm.verts.new((x1 + 0.002 + tuck_x, y, z1 + tuck_z)))
            r_lip2.append(rbm.verts.new((x1 - 0.024 + tuck_x, y, z1 - 0.008 + tuck_z)))
        for k in range(len(rail_edge) - 1):
            rbm.faces.new((rail_edge[k], rail_edge[k + 1], r_lip1[k + 1], r_lip1[k]))
            rbm.faces.new((r_lip1[k], r_lip1[k + 1], r_lip2[k + 1], r_lip2[k]))

    # Front windshield header & rear louver header return flanges
    for edge, dy, dz, rev in [(r_grid[0], 0.008, -0.022, False), (r_grid[-1], -0.004, -0.046, True)]:
        nxt = [rbm.verts.new((0.0 if i == 0 else v.co.x, v.co.y + dy, v.co.z + dz)) for i, v in enumerate(edge)]
        for i in range(len(edge) - 1):
            vs = (edge[i], edge[i + 1], nxt[i + 1], nxt[i]) if not rev else (edge[i + 1], edge[i], nxt[i], nxt[i + 1])
            rbm.faces.new(vs)

    objs["roof"] = _make_subd("Body_Roof", rbm, col, [mats["paint"]], mirror=mirror, mirror_merge=True, subdiv=2)

    # 2. SILKY SMOOTH 8-POINT ROUNDED A-PILLARS
    abm = bmesh.new()
    n_ap = 14
    ap_rings = []
    for i in range(n_ap + 1):
        t = -0.12 + (i / float(n_ap)) * 1.16
        tc = max(0.0, min(1.0, t))
        xo, yo, zo = S.eval_windshield_pt(tc, 1.0)
        xi, yi, zi = S.eval_windshield_pt(tc, 0.90)
        if t < 0.0:
            xo1, yo1, zo1 = S.eval_windshield_pt(0.08, 1.0)
            xi1, yi1, zi1 = S.eval_windshield_pt(0.08, 0.90)
            f_ex = t / 0.08
            xo, yo, zo = xo + f_ex * (xo1 - xo), yo + f_ex * (yo1 - yo), zo + f_ex * (zo1 - zo)
            xi, yi, zi = xi + f_ex * (xi1 - xi), yi + f_ex * (yi1 - yi), zi + f_ex * (zi1 - zi)
        elif t > 1.0:
            xo0, yo0, zo0 = S.eval_windshield_pt(0.92, 1.0)
            xi0, yi0, zi0 = S.eval_windshield_pt(0.92, 0.90)
            f_ex = (t - 1.0) / 0.08
            xo, yo, zo = xo + f_ex * (xo - xo0), yo + f_ex * (yo - yo0), zo + f_ex * (zo - zo0)
            xi, yi, zi = xi + f_ex * (xi - xi0), yi + f_ex * (yi - yi0), zi + f_ex * (zi - zi0)

        foot_w = 1.0 - S.smoothstep(-0.02, 0.14, t)
        cx = 0.5 * (xi + xo) + 0.004 * foot_w
        cy = 0.5 * (yi + yo) + 0.010
        cz = 0.5 * (zi + zo) - 0.010
        rx = 0.5 * abs(xo - xi) + 0.005 + 0.010 * foot_w
        ry = 0.018 + 0.008 * foot_w
        rz = 0.016 + 0.004 * foot_w
        ring = []
        for j in range(8):
            ang = 2.0 * math.pi * j / 8.0
            ca, sa = math.cos(ang), math.sin(ang)
            px = cx + rx * ca
            py = cy + ry * (0.45 * ca - 0.85 * sa)
            pz = cz + rz * (0.35 * ca + 0.92 * sa)
            ring.append(abm.verts.new((px, py, pz)))
        ap_rings.append(ring)

    for i in range(n_ap):
        for j in range(8):
            jn = (j + 1) % 8
            abm.faces.new((ap_rings[i][j], ap_rings[i + 1][j], ap_rings[i + 1][jn], ap_rings[i][jn]))
    abm.faces.new(ap_rings[0][::-1])
    abm.faces.new(ap_rings[-1])
    objs["a_pillar"] = _make_subd("Body_APillar", abm, col, [mats["paint"]], mirror=mirror, mirror_merge=False, subdiv=2)

    # 3. BOWED RECESSED WINDSHIELD GLAZING + CRISP DARK PERIMETER FRIT/SEAL BORDER (Zone 3!)
    wbm = bmesh.new()
    ny_w, nx_w = 10, 8
    w_grid = []
    for iy in range(ny_w + 1):
        ty = -0.05 + (iy / float(ny_w)) * 1.09
        tc = max(0.0, min(1.0, ty))
        row = []
        for ix in range(nx_w + 1):
            s = (ix / float(nx_w)) * 0.96
            x, y, z = S.eval_windshield_pt(tc, s)
            if ty < 0.0:
                x1, y1, z1 = S.eval_windshield_pt(0.06, s)
                f_ex = ty / 0.06
                x, y, z = x + f_ex * (x1 - x), y + f_ex * (y1 - y), z + f_ex * (z1 - z)
            elif ty > 1.0:
                x0, y0, z0 = S.eval_windshield_pt(0.94, s)
                f_ex = (ty - 1.0) / 0.06
                x, y, z = x + f_ex * (x - x0), y + f_ex * (y - y0), z + f_ex * (z - z0)
            if ix == 0:
                x = 0.0
            row.append(wbm.verts.new((x, y + 0.010, z - 0.011)))
        w_grid.append(row)
    for iy in range(ny_w):
        for ix in range(nx_w):
            f = wbm.faces.new((w_grid[iy][ix], w_grid[iy + 1][ix], w_grid[iy + 1][ix + 1], w_grid[iy][ix + 1]))
            # Perimeter frit border on bottom, top, and outer edge rows!
            f.material_index = 1 if (iy == 0 or iy == ny_w - 1 or ix == nx_w - 1) else 0
    objs["windshield"] = _make_subd("Glass_Windshield", wbm, col, [mats["glass"], mats["gloss_black"]], mirror=mirror, mirror_merge=True, subdiv=1)

    # 4. FULLY SEALED SIDE WINDOW GLAZING
    perim_pts = _build_side_window_perimeter_pts()
    sbm = bmesh.new()
    n_p = len(perim_pts)
    cy_w = sum(p[1] for p in perim_pts) / float(n_p)
    cz_w = sum(p[2] for p in perim_pts) / float(n_p)
    glass_rings = []
    for frac in (-0.04, 0.25, 0.55, 0.80):
        ring = []
        for xp, yp, zp in perim_pts:
            y_g = yp + frac * (cy_w - yp)
            z_g = zp + frac * (cz_w - zp)
            g = S.eval_greenhouse_params(max(S.Y_GH[0], min(S.Y_GH[-1], y_g)))
            v_est = max(0.0, min(1.0, (z_g - g["z_base"]) / max(0.05, g["z_rail"] - g["z_base"])))
            x_g, _ = S.eval_greenhouse_side(max(S.Y_GH[0], min(S.Y_GH[-1], y_g)), v_est)
            ring.append(sbm.verts.new((x_g - 0.018, y_g, z_g)))
        glass_rings.append(ring)

    for r in range(len(glass_rings) - 1):
        for i in range(n_p):
            inext = (i + 1) % n_p
            sbm.faces.new((glass_rings[r][i], glass_rings[r][inext], glass_rings[r + 1][inext], glass_rings[r + 1][i]))
    g_mid = S.eval_greenhouse_params(cy_w)
    v_c = max(0.0, min(1.0, (cz_w - g_mid["z_base"]) / max(0.05, g_mid["z_rail"] - g_mid["z_base"])))
    x_c, _ = S.eval_greenhouse_side(cy_w, v_c)
    v_ctr = sbm.verts.new((x_c - 0.018, cy_w, cz_w))
    for i in range(n_p):
        inext = (i + 1) % n_p
        sbm.faces.new((glass_rings[-1][i], glass_rings[-1][inext], v_ctr))
    objs["side_glass"] = _make_subd("Glass_SideWindow", sbm, col, [mats["glass"]], mirror=mirror, mirror_merge=False, subdiv=1)

    # 5. FLUSH FLAT 360-DEG WINDOW TRIM + WIDE FORWARD-LEANING B-PILLAR + REAR TRIANGLE INFILL + FRONT GUSSET (Zone 6!)
    tbm = bmesh.new()
    trim_rings = []
    for i in range(n_p):
        xp, yp, zp = perim_pts[i]
        _, y_prev, z_prev = perim_pts[(i - 1) % n_p]
        _, y_next, z_next = perim_pts[(i + 1) % n_p]
        ty_v, tz_v = y_next - y_prev, z_next - z_prev
        t_len = max(1e-5, math.hypot(ty_v, tz_v))
        ny_in, nz_in = -tz_v / t_len, ty_v / t_len
        if ny_in * (cy_w - yp) + nz_in * (cz_w - zp) < 0.0:
            ny_in, nz_in = -ny_in, -nz_in

        # Flush flat recessed perimeter seal (sits neatly inside window opening, NOT a proud round bead!)
        p_out_edge = (xp - 0.008, yp + 0.002 * ny_in, zp + 0.002 * nz_in)
        p_in_edge  = (xp - 0.010, yp + 0.015 * ny_in, zp + 0.015 * nz_in)
        p_in_back  = (xp - 0.016, yp + 0.015 * ny_in, zp + 0.015 * nz_in)
        p_out_back = (xp - 0.016, yp + 0.002 * ny_in, zp + 0.002 * nz_in)
        trim_rings.append([tbm.verts.new(p) for p in (p_out_edge, p_in_edge, p_in_back, p_out_back)])

    for i in range(n_p):
        inext = (i + 1) % n_p
        for j in range(4):
            jn = (j + 1) % 4
            tbm.faces.new((trim_rings[i][j], trim_rings[inext][j], trim_rings[inext][jn], trim_rings[i][jn]))

    # 5b. WIDE FLUSH FORWARD-LEANING B-PILLAR (Zone 6 fix! Leans FORWARD going up: 0.435 base -> 0.375 top, width 64->52 mm!)
    bp_rings = []
    for iv in range(8):
        v = iv / 7.0
        y_bp = 0.435 - 0.060 * v
        hw_bp = 0.032 - 0.006 * v
        xb, zb = S.eval_greenhouse_side(y_bp, 0.052)
        xt, zt = S.eval_greenhouse_side(y_bp, 0.918)
        bow = 0.022 * math.sin(math.pi * v)
        x = (1.0 - v) * xb + v * xt + bow
        z = (1.0 - v) * zb + v * zt
        # Sits flush right in front of glass (-0.012..-0.016)
        pts = [(x - 0.011, y_bp - hw_bp, z), (x - 0.011, y_bp + hw_bp, z), (x - 0.016, y_bp + hw_bp, z), (x - 0.016, y_bp - hw_bp, z)]
        bp_rings.append([tbm.verts.new(p) for p in pts])
    for i in range(7):
        for j in range(4):
            jn = (j + 1) % 4
            tbm.faces.new((bp_rings[i][j], bp_rings[i + 1][j], bp_rings[i + 1][jn], bp_rings[i][jn]))
    tbm.faces.new(bp_rings[0][::-1])
    tbm.faces.new(bp_rings[-1])

    # 5c. FLUSH GLOSS-BLACK REAR QUARTER-WINDOW TRIANGLE INFILL (tucked cleanly behind perimeter seal -> ZERO z-fighting!)
    rq_rings = []
    for i in range(6):
        t_r = i / 5.0
        ta = 0.56 + t_r * 0.34  # stops cleanly at ta=0.90 inside perimeter seal (zero overlap with outer trim ring!)
        ya, va = S.eval_quarter_arch_yv(ta)
        xb, zb = S.eval_greenhouse_side(ya, 0.095)
        xt, zt = S.eval_greenhouse_side(ya, max(0.115, va - 0.025))
        pts = [
            (xb - 0.0155, ya, zb),
            (xt - 0.0155, ya, zt),
            (xt - 0.0175, ya, zt),
            (xb - 0.0175, ya, zb),
        ]
        rq_rings.append([tbm.verts.new(p) for p in pts])
    for i in range(5):
        for j in range(4):
            jn = (j + 1) % 4
            tbm.faces.new((rq_rings[i][j], rq_rings[i + 1][j], rq_rings[i + 1][jn], rq_rings[i][jn]))
    tbm.faces.new(rq_rings[0][::-1])
    tbm.faces.new(rq_rings[-1])

    # 5d. FRONT A-PILLAR CORNER MIRROR-MOUNT GUSSET (range(3) -> ZERO loose verts & ZERO floating islands!)
    y_ap0 = S.eval_ws_front_y(1.0)
    fg_rings = []
    for i in range(3):
        tf = i / 2.0
        yf = (y_ap0 + 0.032) + tf * 0.110
        ty_a = max(0.02, min(0.95, (yf - y_ap0) / max(0.05, S.eval_ws_rear_y(1.0) - y_ap0)))
        xa, _, za = S.eval_a_pillar_curve(ty_a)
        xb, zb = S.eval_greenhouse_side(yf, 0.056)
        z_top = zb + (za - zb) * 0.72
        pts = [
            (xb - 0.0150, yf, zb),
            (xa - 0.0150, yf, z_top),
            (xa - 0.0175, yf, z_top),
            (xb - 0.0175, yf, zb),
        ]
        fg_rings.append([tbm.verts.new(p) for p in pts])
    for i in range(2):
        for j in range(4):
            jn = (j + 1) % 4
            tbm.faces.new((fg_rings[i][j], fg_rings[i + 1][j], fg_rings[i + 1][jn], fg_rings[i][jn]))
    tbm.faces.new(fg_rings[0][::-1])
    tbm.faces.new(fg_rings[2])

    objs["window_trim"] = _make_subd("Trim_WindowFrame", tbm, col, [mats["gloss_black"]], mirror=mirror, mirror_merge=False, subdiv=1)

    # 6. ROUNDED-CORNER 7-SLAT REAR LOUVER BAY WITH VISIBLE SIDE SAWTOOTH (Zones 6 & 7!)
    objs["louvers"] = _build_rear_louvers(col, mats, mirror=mirror)

    # 7. CABIN INTERIOR, ~24-DEG SWEPT-BACK SCULPTED MIRRORS, AND ARTICULATED WIPERS
    objs["interior"] = _build_cabin_interior(col, mats)
    objs["mirrors"] = _build_side_mirrors(col, mats, mirror=mirror)
    objs["wipers"] = _build_wipers(col, mats)
    return objs


def _build_rear_louvers(col, mats, mirror=True):
    """7 seamless full-width curved louver slats inside a rounded-corner bezel frame (Zones 6 & 7!).

    - Generously rounded perimeter bezel (R ~ 58 mm on all 4 corners!) closing the rear gap completely!
    - 7 smoothly curved full-width slats with +11 mm stepped trailing edges peeking cleanly in Side view!
    - Support spines tucked completely underneath (invisible in Top view!).
    """
    created = []

    # 1. Recessed dark louver glass pan (extends cleanly to y = 1.84 -> zero rear gap!)
    fbm = bmesh.new()
    ny_f, nx_f = 10, 6
    f_grid = []
    for iy in range(ny_f + 1):
        ty = iy / float(ny_f)
        y = (C.LOUVER_Y0 - 0.015) + ty * ((C.LOUVER_Y1 + 0.035) - (C.LOUVER_Y0 - 0.015))
        hw = C.LOUVER_HALF_W_TOP + ty * (C.LOUVER_HALF_W_BOT - C.LOUVER_HALF_W_TOP) + 0.024
        row = []
        for ix in range(nx_f + 1):
            tx = ix / float(nx_f)
            x = 0.0 if ix == 0 else hw * tx
            g = S.eval_greenhouse_params(y)
            _, z = S.eval_roof_cap(y, min(0.95, x / max(0.2, g["x_rail"])))
            row.append(fbm.verts.new((x, y, z - 0.044)))
        f_grid.append(row)
    for iy in range(ny_f):
        for ix in range(nx_f):
            fbm.faces.new((f_grid[iy][ix], f_grid[iy + 1][ix], f_grid[iy + 1][ix + 1], f_grid[iy][ix + 1]))
    created.append(_make_subd("Rear_LouverGlass", fbm, col, [mats["glass"]], mirror=mirror, mirror_merge=True, subdiv=0))

    # 2. Generously rounded-corner perimeter surround frame (R ~ 58 mm!) closing front, sides & rear edge!
    bz = bmesh.new()
    y0, y1 = C.LOUVER_Y0 - 0.008, C.LOUVER_Y1 + 0.016
    r_c = 0.058
    # Build right-half perimeter path: front center -> front-right rounded corner -> right side -> rear-right rounded corner -> rear center
    perim_xy = []
    # Front straight
    hw0 = C.LOUVER_HALF_W_TOP + 0.008
    hw1 = C.LOUVER_HALF_W_BOT + 0.008
    for i in range(6):
        perim_xy.append(((hw0 - r_c) * (i / 5.0), y0))
    # Front-right arc
    for i in range(1, 6):
        a = -math.pi * 0.5 + (math.pi * 0.5) * (i / 5.0)
        perim_xy.append((hw0 - r_c + r_c * math.cos(a), y0 + r_c + r_c * math.sin(a)))
    # Right side straight
    for i in range(1, 8):
        t = i / 7.0
        y_s = (y0 + r_c) + t * ((y1 - r_c) - (y0 + r_c))
        hw_s = hw0 + t * (hw1 - hw0)
        perim_xy.append((hw_s, y_s))
    # Rear-right arc
    for i in range(1, 6):
        a = (math.pi * 0.5) * (i / 5.0)
        perim_xy.append((hw1 - r_c + r_c * math.cos(a), y1 - r_c + r_c * math.sin(a)))
    # Rear straight back to centerline
    for i in range(1, 6):
        perim_xy.append(((hw1 - r_c) * (1.0 - i / 5.0), y1))

    y_mid = 0.5 * (y0 + y1)
    bz_rings = []
    for idx_p, (px, py) in enumerate(perim_xy):
        g = S.eval_greenhouse_params(py)
        _, z_top = S.eval_roof_cap(py, min(0.95, px / max(0.2, g["x_rail"])))
        # Inward offset toward louver center (0, y_mid)
        dx = -px
        dy = y_mid - py
        dl = max(1e-4, math.hypot(dx, dy))
        ix = 0.0 if (idx_p == 0 or idx_p == len(perim_xy) - 1) else (px - 0.022 * (px / max(0.1, hw0)))
        iy = py + (0.022 if py < y_mid else -0.022) * (1.0 if abs(px) < hw1 - r_c else 0.65)
        ox = 0.0 if (idx_p == 0 or idx_p == len(perim_xy) - 1) else px + 0.008
        oy = py + (-0.008 if py < y_mid else 0.008) * (1.0 if abs(px) < hw1 - r_c else 0.5)
        pts = [
            (ox, oy, z_top - 0.006),
            (ix, iy, z_top - 0.008),
            (ix, iy, z_top - 0.036),
            (ox, oy, z_top - 0.036),
        ]
        bz_rings.append([bz.verts.new(p) for p in pts])
    for i in range(len(bz_rings) - 1):
        for j in range(4):
            jn = (j + 1) % 4
            bz.faces.new((bz_rings[i][j], bz_rings[i + 1][j], bz_rings[i + 1][jn], bz_rings[i][jn]))
    created.append(_make_subd("Rear_LouverBezel", bz, col, [mats["trim"]], mirror=mirror, mirror_merge=True, subdiv=1))

    # 3. 7 overlapping shingle-like flat louver blades (chord = 1.02*pitch -> ZERO bare tray showing in Zone 8!
    #    +14 mm stepped trailing edges -> crisp sawtooth ridges visible in Side Zone 6!)
    lbm = bmesh.new()
    n_slats = C.LOUVER_COUNT
    span_y = C.LOUVER_Y1 - C.LOUVER_Y0
    pitch = span_y / float(n_slats)
    chord = pitch * 1.02
    for idx in range(n_slats):
        y_le = C.LOUVER_Y0 + idx * pitch
        y_te = min(C.LOUVER_Y1 + 0.012, y_le + chord)
        # Smooth rounded corner taper on first & last slats matching the R~58 mm rounded bezel!
        t_le = max(0.0, min(1.0, (y_le - C.LOUVER_Y0) / span_y))
        t_te = max(0.0, min(1.0, (y_te - C.LOUVER_Y0) / span_y))
        hw_le = C.LOUVER_HALF_W_TOP + t_le * (C.LOUVER_HALF_W_BOT - C.LOUVER_HALF_W_TOP)
        hw_te = C.LOUVER_HALF_W_TOP + t_te * (C.LOUVER_HALF_W_BOT - C.LOUVER_HALF_W_TOP)
        if idx == 0:
            hw_le -= 0.036
            hw_te -= 0.008
        elif idx == n_slats - 1:
            hw_le -= 0.008
            hw_te -= 0.036

        nx_s = 8
        s_rings = []
        for ix in range(nx_s + 1):
            tx = ix / float(nx_s)
            x_a = 0.0 if ix == 0 else hw_le * tx
            x_b = 0.0 if ix == 0 else hw_te * tx
            g_a = S.eval_greenhouse_params(y_le)
            g_b = S.eval_greenhouse_params(y_te)
            _, za = S.eval_roof_cap(y_le, min(0.95, x_a / max(0.2, g_a["x_rail"])))
            _, zb = S.eval_roof_cap(y_te, min(0.95, x_b / max(0.2, g_b["x_rail"])))
            # Crisp +14 mm sawtooth trailing step (clearly visible along fastback profile in Side Zone 6!)
            za_top = za - 0.016
            zb_top = zb + 0.014
            thick = 0.010
            pts = [(x_a, y_le, za_top), (x_b, y_te, zb_top), (x_b, y_te, zb_top - thick), (x_a, y_le, za_top - thick)]
            s_rings.append([lbm.verts.new(p) for p in pts])
        for i in range(nx_s):
            for j in range(4):
                jn = (j + 1) % 4
                lbm.faces.new((s_rings[i][j], s_rings[i + 1][j], s_rings[i + 1][jn], s_rings[i][jn]))
        lbm.faces.new(s_rings[-1])

    # Hidden recessed under-support spines (deep below slats -0.026..-0.042 -> ZERO visible seam on top!)
    for x_sp, w_sp in [(0.300, 0.014)]:
        sp_rings = []
        for k in range(8):
            t = k / 7.0
            y = C.LOUVER_Y0 + 0.04 + t * (C.LOUVER_Y1 - C.LOUVER_Y0 - 0.08)
            g = S.eval_greenhouse_params(y)
            _, z = S.eval_roof_cap(y, min(0.95, x_sp / max(0.2, g["x_rail"])))
            xa, xb = x_sp - w_sp * 0.5, x_sp + w_sp * 0.5
            pts = [(xa, y, z - 0.026), (xb, y, z - 0.026), (xb, y, z - 0.042), (xa, y, z - 0.042)]
            sp_rings.append([lbm.verts.new(p) for p in pts])
        for i in range(7):
            for j in range(4):
                jn = (j + 1) % 4
                lbm.faces.new((sp_rings[i][j], sp_rings[i + 1][j], sp_rings[i + 1][jn], sp_rings[i][jn]))
        lbm.faces.new(sp_rings[0][::-1])
        lbm.faces.new(sp_rings[-1])

    bmesh.ops.recalc_face_normals(lbm, faces=lbm.faces)
    lme = bpy.data.meshes.new("Rear_LouverSlats")
    lbm.to_mesh(lme)
    lbm.free()
    lobj = bpy.data.objects.new("Rear_LouverSlats", lme)
    col.objects.link(lobj)
    lobj.data.materials.append(mats["trim"])
    lme.polygons.foreach_set("use_smooth", [True] * len(lme.polygons))
    # Crisp beveled flat Venetian-blind blades (eliminates cylindrical smooth-shading ballooning in Zone 7!)
    bv = lobj.modifiers.new("Bevel", "BEVEL")
    bv.width = 0.0022
    bv.segments = 2
    bv.limit_method = "ANGLE"
    bv.angle_limit = math.radians(32.0)
    bv.use_clamp_overlap = True
    wn = lobj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    wn.keep_sharp = False
    if mirror:
        m = lobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
    created.append(lobj)
    return created


def _build_cabin_interior(col, mats):
    bm = bmesh.new()
    def add_box(x0, x1, y0, y1, z0, z1):
        res = bmesh.ops.create_cube(bm, size=1.0)
        for v in res["verts"]:
            v.co.x = x0 if v.co.x < 0 else x1
            v.co.y = y0 if v.co.y < 0 else y1
            v.co.z = z0 if v.co.z < 0 else z1
    add_box(-0.68, 0.68, -0.70, 0.68, 0.22, 0.295)
    add_box(-0.52, 0.52,  0.69, 0.80, 0.30, 0.90)
    add_box(-0.64, 0.64, -0.70, -0.32, 0.62, 0.815)
    add_box(-0.50, -0.14, -0.58, -0.33, 0.822, 0.885)
    add_box(-0.14, 0.14, -0.30, 0.68, 0.302, 0.62)
    add_box(-0.44, 0.44, -0.02, 0.54, 1.15, 1.18)

    for sx in (-0.34, 0.34):
        add_box(sx - 0.21, sx + 0.21, -0.14, 0.34, 0.30, 0.44)
        back_rings = [(0.22, 0.42, 0.20), (0.34, 0.78, 0.19), (0.42, 0.98, 0.14), (0.46, 1.08, 0.09)]
        rings = []
        for y_c, z_c, hw in back_rings:
            pts = [(sx - hw, y_c - 0.05, z_c), (sx + hw, y_c - 0.05, z_c), (sx + hw, y_c + 0.06, z_c), (sx - hw, y_c + 0.06, z_c)]
            rings.append([bm.verts.new(p) for p in pts])
        for i in range(len(rings) - 1):
            for j in range(4):
                jn = (j + 1) % 4
                bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("Cabin_Interior")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Cabin_Interior", me)
    col.objects.link(obj)
    obj.data.materials.append(mats["interior"])
    return obj


def _build_side_mirrors(col, mats, mirror=True):
    """~24-deg swept-back aerodynamic sports mirror pods with fuller sculpted lower bowl & steeper stalk (Zones 3 & 12!)."""
    created = []
    mbm = bmesh.new()
    # Fuller, taller teardrop sports mirror pod slid 45 mm forward tight to A-pillar base (Zones 3, 6 & 12!)
    stations = [
        (0.812, -0.455, 0.874, 0.038, 0.028, 0.55),
        (0.844, -0.440, 0.884, 0.058, 0.044, 0.72),
        (0.894, -0.418, 0.888, 0.066, 0.046, 0.82),
        (0.940, -0.398, 0.886, 0.058, 0.041, 0.80),
        (0.962, -0.388, 0.884, 0.045, 0.034, 0.75),
        (0.972, -0.384, 0.882, 0.020, 0.018, 0.65),
    ]
    n_seg = 12
    rings = []
    for x, yc, zc, hy, hz, rf in stations:
        ring = []
        for j in range(n_seg):
            ang = 2.0 * math.pi * j / float(n_seg)
            cy, sz = math.cos(ang), math.sin(ang)
            if cy > 0.0:
                cy *= (1.0 - 0.52 * rf)
            if sz > 0.0:
                sz *= 0.82  # fuller sculpted sports-car pod matching Zone 3 REF!
            ring.append(mbm.verts.new((x, yc + cy * hy, zc + sz * hz)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for j in range(n_seg):
            jn = (j + 1) % n_seg
            mbm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
    mbm.faces.new(rings[0][::-1])
    mbm.faces.new(rings[-1])
    created.append(_make_subd("Detail_MirrorCap", mbm, col, [mats["paint"]], mirror=mirror, mirror_merge=False, subdiv=2))

    # Thicker angled pedestal stalk anchored tight to A-pillar door-shoulder corner (Zone 3!)
    sbm = bmesh.new()
    s_st = [
        (0.764, -0.480, 0.824, 0.052, 0.021),
        (0.792, -0.468, 0.846, 0.038, 0.018),
        (0.822, -0.454, 0.866, 0.030, 0.016),
        (0.854, -0.440, 0.878, 0.028, 0.016),
    ]
    s_rings = []
    for xc, yc, zc, hy, hz in s_st:
        ring = []
        for j in range(8):
            ang = 2.0 * math.pi * j / 8.0
            ring.append(sbm.verts.new((xc, yc + hy * math.cos(ang), zc + hz * math.sin(ang))))
        s_rings.append(ring)
    for i in range(len(s_rings) - 1):
        for j in range(8):
            jn = (j + 1) % 8
            sbm.faces.new((s_rings[i][j], s_rings[i + 1][j], s_rings[i + 1][jn], s_rings[i][jn]))
    sbm.faces.new(s_rings[0][::-1])
    sbm.faces.new(s_rings[-1])
    created.append(_make_subd("Detail_MirrorStalk", sbm, col, [mats["trim"]], mirror=mirror, mirror_merge=False, subdiv=2))
    return created


def _build_wipers(col, mats):
    """Articulated curved wiper blades + angled pivot arms + central bridge knuckles (Zones 3 & 12!)."""
    bm = bmesh.new()

    def add_tube_along(pts_r):
        rings = []
        for x, y, z, ry, rz in pts_r:
            rings.append([bm.verts.new(p) for p in [
                (x, y - ry, z + rz), (x, y + ry, z + rz), (x, y + ry, z - rz), (x, y - ry, z - rz)
            ]])
        for i in range(len(rings) - 1):
            for j in range(4):
                jn = (j + 1) % 4
                bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])

    # Driver-side & passenger-side articulated assemblies (pivot knuckle -> curved arm -> curved blade + bridge!)
    for x_piv, x_mid, x_tip in [(-0.04, -0.28, -0.54), (0.08, 0.31, 0.54)]:
        # 1. Curved wiper blade hugging bowed windshield glass cleanly
        blade_pts = []
        for i in range(10):
            t = i / 9.0
            x = (x_piv + (x_mid - x_piv) * 0.25) + t * (x_tip - (x_piv + (x_mid - x_piv) * 0.25))
            s = min(0.84, abs(x) / 0.74)
            xw, yw, zw = S.eval_windshield_pt(0.042 + 0.015 * math.sin(math.pi * t), s)
            xs = math.copysign(xw, x)
            # Slightly taller central bridge arch on blade!
            arch_z = 0.006 * math.sin(math.pi * t)
            blade_pts.append((xs, yw + 0.008, zw - 0.008 + arch_z, 0.0055, 0.0050 + 0.003 * math.sin(math.pi * t)))
        add_tube_along(blade_pts)

        # 2. Articulated curved pivot arm sweeping down from blade midpoint into the recessed cowl pivot!
        arm_pts = []
        for i in range(6):
            t = i / 5.0
            x = x_piv + t * (x_mid - x_piv)
            s = min(0.84, abs(x) / 0.74)
            ty_a = -0.02 + t * 0.072
            xw, yw, zw = S.eval_windshield_pt(max(0.0, ty_a), s)
            xs = math.copysign(xw, x)
            z_drop = -0.018 * (1.0 - t)
            arm_pts.append((xs, yw + 0.004 - 0.012 * (1.0 - t), zw - 0.003 + z_drop, 0.0065, 0.0055))
        add_tube_along(arm_pts)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("Detail_Wipers")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Detail_Wipers", me)
    col.objects.link(obj)
    obj.data.materials.append(mats["trim"])
    return obj
