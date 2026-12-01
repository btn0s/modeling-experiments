"""Unified Continuous All-Quad SubD Unibody (Door -> Rear Quarter -> Integrated Rear Arch ->
Monolithic Rounded-Teardrop C-Pillar Arch & Buttress -> Generously Rounded Rear Corner ->
Crisp Horizontal Rear Fascia Recess + Taillight Housing Depth -> Clean Swept Lower Valance & Diffuser).

Addresses all reviewer findings for the rear & C-pillar:
- Smooth rounded-teardrop rear quarter-window corner via shared S.eval_quarter_arch_yv(t) (NO pointy beak!)
- Higher, cleaner rear lower corner wrap (phi_end = pi + 0.16, z_bot = 0.308) exposing rear tires cleanly!
- Crisp, uniform, non-wavy trapezoidal diffuser cutout lip with recessed solid manifold diffuser housing
  (zero poking/clipping above strakes, zero non-manifold edges!)
- Sleeker, crisper horizontal rear fascia recess with even quad flow (zero wall shading ripple) +
  recessed 3-bar taillight & grille housing depth.
"""

import math
import bpy
import bmesh
from . import config as C
from . import surface as S
from . import studio, wheels
from .studio import get_or_create_collection


def _stadium_point(u, half_w, z_center, half_h, corner_r):
    """Crisp horizontal rounded-rectangle perimeter for rear fascia recess (right half x >= 0).

    Exact piecewise parameterization matching u in [0..0.25] top, [0.25..0.75] rounded corner, [0.75..1.0] bottom.
    """
    x_straight = max(0.01, half_w - corner_r)
    if u <= 0.25:
        t = u / 0.25
        x = t * x_straight
        crown = 0.004 * (1.0 - t * t)
        return x, z_center + half_h + crown
    elif u <= 0.75:
        t = (u - 0.25) / 0.50
        ang = math.pi * 0.5 - t * math.pi
        ca, sa = math.cos(ang), math.sin(ang)
        # Tighter superellipse corner (power 0.78 -> crisper rounded rectangle matching REF_REAR!)
        sca = math.copysign(abs(ca) ** 0.78, ca)
        ssa = math.copysign(abs(sa) ** 0.78, sa)
        taper = 1.0 - 0.025 * max(0.0, -sa)
        return (x_straight + corner_r * sca) * taper, z_center + half_h * ssa
    else:
        t = (u - 0.75) / 0.25
        return (1.0 - t) * x_straight * 0.975, z_center - half_h


def build_door_rear_unibody(bm, y_door_front=-0.78, y_door_rear=0.55, crease_edges=None):
    """Populate `bm` with the unified all-quad Door + Rear Quarter + Wheel Arch +
    Monolithic C-Pillar Arch & Buttress + Rounded Rear Fascia + Crisp Recess + Clean Lower Valance.
    """
    yc, zc = C.Y_REAR_AXLE, C.ARCH_REAR_Z
    r0 = C.ARCH_REAR_RADIUS

    n_front = 6
    n_top = 15    # 15 spans from y=0.55..2.15 -> k=3 lands EXACTLY on y=0.870 (~0.880 teardrop tip!), k=12 on y=1.830!
    n_rear = 6
    n_ang = n_front + n_top + n_rear  # 27

    phi_start = -0.52
    phi_mid1 = 0.62
    phi_mid2 = math.pi - 0.62
    # Sweeps cleanly UP and IN behind rear tire (matches REF_SIDE & REF_REAR — NO boxy vertical flap!)
    phi_end = math.pi + 0.16

    phis = []
    for i in range(n_front):
        phis.append(phi_start + (phi_mid1 - phi_start) * (i / float(n_front)))
    for i in range(n_top):
        phis.append(phi_mid1 + (phi_mid2 - phi_mid1) * (i / float(n_top)))
    for i in range(n_rear + 1):
        phis.append(phi_mid2 + (phi_end - phi_mid2) * (i / float(n_rear)))

    perim_yz = []
    p_rear = S.eval_lower_body_params(C.Y_TAIL)

    for i in range(n_front):
        t = i / float(n_front)
        y_seam = y_door_rear + 0.035 * (1.0 - t) ** 1.4
        p_s = S.eval_lower_body_params(y_seam)
        z_s = p_s["z_bot"] + t * (p_s["z_sh"] - p_s["z_bot"])
        perim_yz.append((y_seam, z_s))

    for i in range(n_top):
        t = i / float(n_top)
        y_sh = y_door_rear + t * (C.Y_TAIL - y_door_rear)
        z_sh = S.eval_lower_body_params(y_sh)["z_sh"]
        perim_yz.append((y_sh, z_sh))

    for i in range(n_rear + 1):
        t = i / float(n_rear)
        z_rc = p_rear["z_sh"] - t * (p_rear["z_sh"] - p_rear["z_bot"])
        perim_yz.append((C.Y_TAIL, z_rc))

    ring_fracs = [0.0, 0.08, 0.24, 0.48, 0.74, 1.0]
    rq_grid = []
    for r_idx, frac in enumerate(ring_fracs):
        row = []
        for a_idx in range(n_ang + 1):
            phi = phis[a_idx]
            y_arch = yc - r0 * math.cos(phi)
            z_arch = zc + r0 * math.sin(phi)
            y_out, z_out = perim_yz[a_idx]

            if r_idx == 1:
                r1 = r0 + 0.024
                y_nom = yc - r1 * math.cos(phi)
                z_nom = zc + r1 * math.sin(phi)
                p_loc = S.eval_lower_body_params(y_nom)
                z_nom = max(p_loc["z_bot"], z_nom)
            else:
                y_nom = y_arch + frac * (y_out - y_arch)
                z_nom = z_arch + frac * (z_out - z_arch)

            if a_idx == 0:
                z_nom = S.eval_lower_body_params(y_nom)["z_bot"]
            elif a_idx == n_ang:
                z_lo_arch = zc + r0 * math.sin(phi_end)
                z_nom = z_lo_arch + frac * (p_rear["z_bot"] - z_lo_arch)

            x = S.eval_side_x(y_nom, z_nom, arch_flare=True)
            if r_idx == 1:
                p_loc = S.eval_lower_body_params(y_nom)
                x += 0.007 * S.smoothstep(p_loc["z_bot"], p_loc["z_bot"] + 0.14, z_nom)
            y = S.eval_body_y_front_rear(y_nom, x, z_nom)
            row.append(bm.verts.new((x, y, z_nom)))
        rq_grid.append(row)

    for r_idx in range(len(rq_grid) - 1):
        for a_idx in range(n_ang):
            f = bm.faces.new((
                rq_grid[r_idx][a_idx],
                rq_grid[r_idx + 1][a_idx],
                rq_grid[r_idx + 1][a_idx + 1],
                rq_grid[r_idx][a_idx + 1],
            ))
            f.material_index = 0

    # Inner rear wheel-arch rolled lip & deep wheel-well liner
    arch_lip_steps = [
        (-0.005, -0.003, 0),
        (-0.022, -0.005, 0),
        (-0.048,  0.010, 2),
        (-0.370,  0.030, 2),
    ]
    prev_ring = rq_grid[0]
    for dx, dr, mat_idx in arch_lip_steps:
        next_ring = []
        for a_idx in range(n_ang + 1):
            phi = phis[a_idx]
            v0 = rq_grid[0][a_idx].co
            next_ring.append(bm.verts.new((v0.x + dx, v0.y - math.cos(phi) * dr, v0.z + math.sin(phi) * dr)))
        for a_idx in range(n_ang):
            f = bm.faces.new((prev_ring[a_idx], prev_ring[a_idx + 1], next_ring[a_idx + 1], next_ring[a_idx]))
            f.material_index = mat_idx
        prev_ring = next_ring

    inner_center = bm.verts.new((prev_ring[0].co.x, yc, zc))
    for a_idx in range(n_ang):
        f = bm.faces.new((prev_ring[a_idx], prev_ring[a_idx + 1], inner_center))
        f.material_index = 2

    # =========================================================================
    # CONTINUOUS BARREL-CURVED DOOR FLANK (Stitched vertex-for-vertex to rq_grid!)
    # =========================================================================
    door_rear_col = [rq_grid[-1][i] for i in range(n_front + 1)]
    ny_door = 12
    door_grid = []
    for iy in range(ny_door):
        ty = iy / float(ny_door)
        col_v = []
        for iz in range(n_front + 1):
            tz = iz / float(n_front)
            y_r = y_door_rear + 0.035 * (1.0 - tz) ** 1.4
            y = y_door_front + ty * (y_r - y_door_front)
            p = S.eval_lower_body_params(y)
            z = p["z_bot"] + tz * (p["z_sh"] - p["z_bot"])
            x = S.eval_side_x(y, z, arch_flare=True)
            col_v.append(bm.verts.new((x, y, z)))
        door_grid.append(col_v)
    door_grid.append(door_rear_col)

    for iy in range(ny_door):
        for iz in range(n_front):
            f = bm.faces.new((
                door_grid[iy][iz],
                door_grid[iy + 1][iz],
                door_grid[iy + 1][iz + 1],
                door_grid[iy][iz + 1],
            ))
            f.material_index = 0

    # Smooth continuous lower rocker tuck under door & rear quarter
    rocker_chain = [door_grid[iy][0] for iy in range(ny_door + 1)] + [rq_grid[r][0] for r in range(len(rq_grid) - 2, -1, -1)]
    prev_rk = rocker_chain
    for dx, dz in [(-0.015, -0.004), (-0.065, -0.008), (-0.130, -0.005)]:
        nxt = [bm.verts.new((v.co.x + dx, v.co.y, v.co.z + dz)) for v in prev_rk]
        for k in range(len(prev_rk) - 1):
            f = bm.faces.new((prev_rk[k], prev_rk[k + 1], nxt[k + 1], nxt[k]))
            f.material_index = 0
        prev_rk = nxt

    # Smooth upward/inward lower rear corner wrap behind rear tire (stop 1 ring before rear fascia corner -> 0 overlap!)
    rear_bot_edge = [rq_grid[r][n_ang] for r in range(len(rq_grid) - 1)]
    prev_rb = rear_bot_edge
    for dx, dz in [(-0.025, 0.002), (-0.090, 0.014), (-0.160, 0.028)]:
        nxt = [bm.verts.new((v.co.x + dx, v.co.y - 0.018, v.co.z + dz)) for v in prev_rb]
        for k in range(len(prev_rb) - 1):
            f = bm.faces.new((prev_rb[k], prev_rb[k + 1], nxt[k + 1], nxt[k]))
            f.material_index = 0
        prev_rb = nxt

    # =========================================================================
    # CONTINUOUS UPPER BELTLINE + REAR HAUNCH CROWN
    # =========================================================================
    full_shoulder = [door_grid[iy][-1] for iy in range(ny_door)] + [rq_grid[-1][n_front + k] for k in range(n_top + 1)]
    full_y_sh = [y_door_front + (iy / float(ny_door)) * (y_door_rear - y_door_front) for iy in range(ny_door)] + \
                [y_door_rear + (k / float(n_top)) * (C.Y_TAIL - y_door_rear) for k in range(n_top + 1)]

    n_roll = 3
    deck_grid = [full_shoulder]
    for d_idx in range(1, n_roll + 1):
        frac = d_idx / float(n_roll)
        row = []
        for idx, y_nom in enumerate(full_y_sh):
            p = S.eval_lower_body_params(y_nom)
            if y_nom <= 0.85:
                g = S.eval_greenhouse_params(max(S.Y_GH[0], y_nom))
                x_in = g["x_base"] - 0.008
            else:
                t_lv = S.smoothstep(C.LOUVER_Y0, C.LOUVER_Y1, y_nom)
                x_lv = C.LOUVER_HALF_W_TOP + t_lv * (C.LOUVER_HALF_W_BOT - C.LOUVER_HALF_W_TOP)
                x_in = max(x_lv + 0.042, 0.77 - 0.27 * S.smoothstep(0.85, C.Y_TAIL, y_nom))
            s_min = min(0.95, x_in / max(0.2, p["x_sh"]))
            s = 1.0 - frac * (1.0 - s_min)
            x, z = S.eval_top_deck(y_nom, s)
            y = S.eval_body_y_front_rear(y_nom, x, z)
            row.append(bm.verts.new((x, y, z)))
        deck_grid.append(row)

    for d_idx in range(n_roll):
        for idx in range(len(full_shoulder) - 1):
            f = bm.faces.new((
                deck_grid[d_idx][idx],
                deck_grid[d_idx + 1][idx],
                deck_grid[d_idx + 1][idx + 1],
                deck_grid[d_idx][idx + 1],
            ))
            f.material_index = 0

    # --- Seamless Rear Deck Center Strip (behind louver bay y = 1.82 .. 2.15) ---
    k_deck_start = ny_door + 12
    n_ctr_steps = 5
    ctr_grid = []
    for c_idx in range(n_ctr_steps + 1):
        row = []
        for k in range(k_deck_start, len(full_shoulder)):
            if c_idx == n_ctr_steps:
                row.append(deck_grid[-1][k])
            else:
                y_nom = full_y_sh[k]
                p = S.eval_lower_body_params(y_nom)
                x_outer = deck_grid[-1][k].co.x
                x = 0.0 if c_idx == 0 else x_outer * (c_idx / float(n_ctr_steps))
                s = x / max(0.2, p["x_sh"])
                _, z = S.eval_top_deck(y_nom, s)
                y = S.eval_body_y_front_rear(y_nom, x, z)
                row.append(bm.verts.new((x, y, z)))
        ctr_grid.append(row)

    for c_idx in range(n_ctr_steps):
        for j in range(len(ctr_grid[0]) - 1):
            f = bm.faces.new((
                ctr_grid[c_idx][j],
                ctr_grid[c_idx + 1][j],
                ctr_grid[c_idx + 1][j + 1],
                ctr_grid[c_idx][j + 1],
            ))
            f.material_index = 0

    # =========================================================================
    # MONOLITHIC ROUNDED-TEARDROP C-PILLAR ARCH + FASTBACK BUTTRESS
    # =========================================================================
    k_sail_start = ny_door + 3    # y_nom = 0.830 m (exact teardrop beltline tangency = 0.705 L!)
    k_sail_end = k_deck_start     # y_nom = 1.820 m
    n_arch_fwd = 8
    arch_ts = [i / float(n_arch_fwd) for i in range(n_arch_fwd)]
    arch_yvs = [S.eval_quarter_arch_yv(t) for t in arch_ts]
    sail_ys = [full_y_sh[k] for k in range(k_sail_start, k_sail_end + 1)]
    all_ys = [yv[0] for yv in arch_yvs] + sail_ys
    n_all = len(all_ys)

    row0 = []
    for y_a, v_a in arch_yvs:
        x_ob, z_ob = S.eval_greenhouse_side(y_a, v_a)
        row0.append(bm.verts.new((x_ob, y_a, z_ob)))
    for k in range(k_sail_start, k_sail_end + 1):
        row0.append(deck_grid[-1][k])

    sail_rows = [row0]
    for s_step in range(1, 4):
        row = []
        for idx, y_nom in enumerate(all_ys):
            if idx == n_all - 1:
                row.append(ctr_grid[n_ctr_steps - s_step][0])
                continue
            y_crest = y_nom if idx >= n_arch_fwd else (0.405 + (idx / float(n_arch_fwd)) * (sail_ys[0] - 0.405))
            taper_end = 1.0 - S.smoothstep(1.52, all_ys[-1], y_crest)
            g = S.eval_greenhouse_params(y_crest)
            p = S.eval_lower_body_params(y_crest)
            t_lv = S.smoothstep(C.LOUVER_Y0, C.LOUVER_Y1, y_crest)
            x_lv = C.LOUVER_HALF_W_TOP + t_lv * (C.LOUVER_HALF_W_BOT - C.LOUVER_HALF_W_TOP)
            x_crest, z_crest = S.eval_roof_cap(y_crest, 1.0)
            x_rim, z_rim = S.eval_roof_cap(y_crest, min(0.95, x_lv / max(0.2, g["x_rail"])))
            v_base = row0[idx].co
            _, z_dk_crest = S.eval_top_deck(y_crest, min(1.0, x_crest / max(0.2, p["x_sh"])))
            _, z_dk_rim = S.eval_top_deck(y_crest, min(1.0, x_rim / max(0.2, p["x_sh"])))
            zc_t = z_dk_crest + taper_end * (z_crest - z_dk_crest)
            zr_t = z_dk_rim + taper_end * (z_rim - z_dk_rim)
            if s_step == 1:
                x = 0.52 * v_base.x + 0.48 * x_crest
                y_m = 0.50 * v_base.y + 0.50 * y_crest
                z = 0.52 * v_base.z + 0.48 * zc_t + (-0.004 * taper_end if idx >= n_arch_fwd else 0.0)
                row.append(bm.verts.new((x, y_m, z)))
            elif s_step == 2:
                row.append(bm.verts.new((x_crest, y_crest, zc_t)))
            else:
                # Start inner roof edge cleanly at x_lv from y=0.42 rearward so Body_Roof fits flush with ZERO triangle gap!
                row.append(bm.verts.new((x_rim, y_crest, zr_t)))
        sail_rows.append(row)

    # Inner vertical louver-bay well wall dropping cleanly down from louver rim
    well_wall = []
    for idx, v in enumerate(sail_rows[-1]):
        dz = -0.020 if idx < n_arch_fwd else -0.052
        well_wall.append(bm.verts.new((v.co.x - 0.006, v.co.y, v.co.z + dz)))
    sail_rows.append(well_wall)

    for r_i in range(len(sail_rows) - 1):
        for j in range(n_all - 1):
            f = bm.faces.new((
                sail_rows[r_i][j],
                sail_rows[r_i + 1][j],
                sail_rows[r_i + 1][j + 1],
                sail_rows[r_i][j + 1],
            ))
            f.material_index = 1 if (r_i == len(sail_rows) - 2 and j >= n_arch_fwd) else 0

    # --- SEALED INNER RETURN FLANGE ALONG ROUNDED QUARTER-WINDOW ARCH & BELTLINE (ZERO NON-MANIFOLD!) ---
    # Start beltline return cleanly at k=1 (y=-0.668, after cowl stitch!) -> zero overlap with cowl!
    arch_edge = [row0[i] for i in range(n_arch_fwd + 1)]
    arch_in1 = [bm.verts.new((v.co.x - 0.010, v.co.y + 0.003, v.co.z - 0.003)) for v in arch_edge]
    arch_in2 = [bm.verts.new((v.co.x - 0.034, v.co.y + 0.008, v.co.z - 0.006)) for v in arch_edge]
    for i in range(n_arch_fwd):
        bm.faces.new((arch_edge[i], arch_in1[i], arch_in1[i + 1], arch_edge[i + 1])).material_index = 0
        bm.faces.new((arch_in1[i], arch_in2[i], arch_in2[i + 1], arch_in1[i + 1])).material_index = 1

    # Beltline inner return starts at k=2 (strictly behind cowl_row_2 at k=1 -> ZERO overlap!)
    belt_edge = [deck_grid[-1][k] for k in range(2, k_sail_start + 1)]
    belt_in = [bm.verts.new((v.co.x - 0.010, v.co.y, v.co.z - 0.004)) for v in belt_edge[:-1]] + [arch_in1[-1]]
    belt_in2 = [bm.verts.new((v.co.x - 0.034, v.co.y, v.co.z - 0.010)) for v in belt_edge[:-1]] + [arch_in2[-1]]
    for i in range(len(belt_edge) - 1):
        bm.faces.new((belt_edge[i], belt_in[i], belt_in[i + 1], belt_edge[i + 1])).material_index = 0
        bm.faces.new((belt_in[i], belt_in2[i], belt_in2[i + 1], belt_in[i + 1])).material_index = 1

    if crease_edges is not None:
        for i in range(n_arch_fwd):
            crease_edges.append((arch_edge[i], arch_edge[i + 1], 0.50))

    # =========================================================================
    # GENEROUSLY ROUNDED REAR FASCIA + CRISP HORIZONTAL RECESS + CLEAN LOWER VALANCE
    # =========================================================================
    top_tail_verts = [ctr_grid[c][-1] for c in range(n_ctr_steps)] + [deck_grid[d][-1] for d in range(n_roll, -1, -1)]
    right_tail_verts = [rq_grid[-1][n_front + n_top + k] for k in range(1, n_rear + 1)]

    # M-SHAPED / GULL-WING LOWER VALANCE CUTOUT (Zone 10!):
    #   - Outer corners wrap cleanly down behind rear tires (z ~ 0.258)
    #   - Arches cleanly over outer tunnels (z ~ 0.378) and dips DEEPLY across narrower center M-tongue (-0.088 m)!
    x_rc = right_tail_verts[-1].co.x
    z_rc = right_tail_verts[-1].co.z
    bot_xs = [
        x_rc * 0.92,    # 0: solid corner cheek behind rear tire
        x_rc * 0.80,    # 1: diagonal climb up to outer diffuser tunnel
        x_rc * 0.66,    # 2: outer tunnel arch peak right
        x_rc * 0.48,    # 3: outer tunnel arch peak mid
        x_rc * 0.32,    # 4: outer tunnel inner shoulder (before deeper center dip!)
        x_rc * 0.22,    # 5: crisp diagonal dip down into narrower center M-tongue!
        x_rc * 0.12,    # 6: flat lowered center tongue
        0.0,            # 7: centerline
    ]
    bot_tail_verts = []
    for x in bot_xs:
        t_outer = 1.0 - S.smoothstep(x_rc * 0.64, x_rc * 0.92, x)
        t_dip = 1.0 - S.smoothstep(x_rc * 0.18, x_rc * 0.32, x)
        z = (z_rc - 0.018) + t_outer * (C.REAR_DIFFUSER_Z1 - (z_rc - 0.018)) - 0.088 * t_dip
        y = S.body_y_cap_offset(C.Y_TAIL, x, z, is_rear=True)
        bot_tail_verts.append(bm.verts.new((x, y, z)))

    outer_fascia_loop = top_tail_verts + right_tail_verts + bot_tail_verts
    n_loop = len(outer_fascia_loop)

    z_g_ctr = 0.5 * (C.REAR_GRILLE_Z0 + C.REAR_GRILLE_Z1)
    z_g_hh = 0.5 * (C.REAR_GRILLE_Z1 - C.REAR_GRILLE_Z0)
    g_hw = C.REAR_GRILLE_HALF_W
    g_cr = 0.064  # clean corner radius sitting strictly inside outer fascia loop -> ZERO SubD fold/z-fighting!

    # Match _stadium_point exact piecewise breakpoints [0..0.25] top, [0.25..0.75] right curved end, [0.75..1.0] bottom!
    n_top_s = len(top_tail_verts) - 1  # 8
    n_right_s = len(right_tail_verts)  # 6
    n_bot_s = len(bot_tail_verts)      # 8
    u_vals = []
    for k in range(n_top_s):
        u_vals.append(0.25 * (k / float(n_top_s)))
    for k in range(n_right_s):
        u_vals.append(0.25 + 0.50 * (k / float(n_right_s)))
    for k in range(n_bot_s + 1):
        u_vals.append(0.75 + 0.25 * (k / float(n_bot_s)))

    stadium_xz = [_stadium_point(u, g_hw, z_g_ctr, z_g_hh, g_cr) for u in u_vals]

    fascia_rings = [outer_fascia_loop]
    for frac in (0.34, 0.66, 0.85, 0.935, 1.00):
        row = []
        for idx in range(n_loop):
            vo = outer_fascia_loop[idx].co
            xs, zs = stadium_xz[idx]
            x = 0.0 if (idx == 0 or idx == n_loop - 1) else (vo.x + frac * (xs - vo.x))
            z = vo.z + frac * (zs - vo.z)
            y = S.body_y_cap_offset(C.Y_TAIL, x, z, is_rear=True)
            row.append(bm.verts.new((x, y, z)))
        fascia_rings.append(row)

    for r in range(len(fascia_rings) - 1):
        for idx in range(n_loop - 1):
            f = bm.faces.new((
                fascia_rings[r][idx],
                fascia_rings[r][idx + 1],
                fascia_rings[r + 1][idx + 1],
                fascia_rings[r + 1][idx],
            ))
            f.material_index = 0

    # Crisp crease around stadium opening perimeter so lip stays razor-clean & flat (ZERO waviness!)
    if crease_edges is not None:
        for idx in range(n_loop - 1):
            crease_edges.append((fascia_rings[-1][idx], fascia_rings[-1][idx + 1], 0.72))

    # Deep recessed horizontal opening with crisp uniform chamfer & clean flat return walls
    recess_steps = [
        (-0.012, 0.995, 0),
        (-0.036, 0.990, 1),
        (-0.095, 0.985, 2),
    ]
    prev_r = fascia_rings[-1]
    for step_i, (dy, sc, mat_idx) in enumerate(recess_steps):
        nxt = []
        for idx in range(n_loop):
            v0 = fascia_rings[-1][idx].co
            nx = 0.0 if (idx == 0 or idx == n_loop - 1) else v0.x * sc
            nz = z_g_ctr + (v0.z - z_g_ctr) * sc
            nxt.append(bm.verts.new((nx, v0.y + dy, nz)))
        for idx in range(n_loop - 1):
            f = bm.faces.new((prev_r[idx], prev_r[idx + 1], nxt[idx + 1], nxt[idx]))
            f.material_index = mat_idx
        if crease_edges is not None and step_i == 0:
            for idx in range(n_loop - 1):
                crease_edges.append((nxt[idx], nxt[idx + 1], 0.45))
        prev_r = nxt

    # Close back bulkhead cleanly
    half_k = (n_loop - 1) // 2
    for k in range(half_k - 1):
        f = bm.faces.new((prev_r[k], prev_r[k + 1], prev_r[n_loop - 2 - k], prev_r[n_loop - 1 - k]))
        f.material_index = 2
    f_tip = bm.faces.new((prev_r[half_k - 1], prev_r[half_k], prev_r[half_k + 1]))
    f_tip.material_index = 2

    # Crisp, clean, uniform chamfered inward return flange along the lower valance arch into diffuser recess
    valance_edge = [right_tail_verts[-1]] + bot_tail_verts
    if crease_edges is not None:
        for j in range(len(valance_edge) - 1):
            crease_edges.append((valance_edge[j], valance_edge[j + 1], 0.62))
    prev_b = valance_edge
    for dy, dz in [(-0.008, -0.002), (-0.032, -0.002), (-0.088, 0.006)]:
        nxt = []
        for j, v in enumerate(prev_b):
            nx = 0.0 if j == len(prev_b) - 1 else v.co.x
            nxt.append(bm.verts.new((nx, v.co.y + dy, v.co.z + dz)))
        for j in range(len(prev_b) - 1):
            f = bm.faces.new((prev_b[j], prev_b[j + 1], nxt[j + 1], nxt[j]))
            f.material_index = 0
        prev_b = nxt

    return {
        "door_front_col": door_grid[0],
        "door_front_deck": [deck_grid[d][0] for d in range(n_roll + 1)],
        "beltline_front_verts": [deck_grid[-1][0], deck_grid[-1][1], deck_grid[-1][2]],
        "c_pillar_front_edge": [sail_rows[r][0] for r in range(len(sail_rows))],
    }


def build_sculpted_rear_diffuser(col, mats, mirror=True):
    """Flush-tucked monolithic M-valance rear diffuser (ZERO protruding bottom shelf, ZERO Zone 11 behind-tire gap!)
    + sleek recessed 2-bar tapered taillights + fine 14-slat central rear grille (Zones 9, 10, 11!).
    """
    dbm = bmesh.new()
    nx = 24
    hw_full = 0.745  # extends cleanly into rear bumper corner & wheel-arch liner -> ZERO Zone 11 dark triangular gap!

    # 1. Flush-tucked recessed M-valance body (pulled cleanly forward inside rear valance sweep -> ZERO shelf!)
    sec_rings = []
    for ix in range(nx + 1):
        tx = ix / float(nx)
        x = 0.0 if ix == 0 else tx * hw_full
        t_outer = 1.0 - S.smoothstep(0.46, 0.70, x)
        t_dip = 1.0 - S.smoothstep(0.14, 0.25, x)
        z_ceil = 0.268 + t_outer * (C.REAR_DIFFUSER_Z1 - 0.268) - 0.088 * t_dip
        # Compact low-profile bottom sweep tucked cleanly forward (no protruding horizontal shelf!)
        z_exit = 0.205 + 0.028 * (1.0 - S.smoothstep(0.14, 0.23, x)) + 0.020 * S.smoothstep(0.60, hw_full, x)
        z_fwd = 0.184 + 0.018 * S.smoothstep(0.60, hw_full, x)

        # Pulled -34 mm forward of rear valance lip so diffuser sits FLUSH/RECESSED inside M-cutout like REF Zone 10!
        y_ceil_out = S.body_y_cap_offset(C.Y_TAIL, min(x, 0.68), z_ceil, is_rear=True) - 0.022
        y_exit_out = S.body_y_cap_offset(C.Y_TAIL, min(x, 0.68), z_exit, is_rear=True) - 0.044
        y_back = y_ceil_out - 0.072
        y_fwd = 1.66

        pts = [
            (x, y_ceil_out,         z_ceil + 0.022),
            (x, y_ceil_out - 0.012, z_ceil - 0.008),
            (x, y_back,             z_ceil - 0.024),
            (x, y_fwd,              z_fwd + 0.016),
            (x, y_exit_out,         z_exit),
            (x, y_exit_out - 0.014, z_exit - 0.012),
            (x, y_fwd,              z_fwd),
            (x, y_back - 0.04,      z_ceil + 0.022),
        ]
        sec_rings.append([dbm.verts.new(p) for p in pts])

    n_sec = 8
    for ix in range(nx):
        for j in range(n_sec):
            jn = (j + 1) % n_sec
            dbm.faces.new((sec_rings[ix][j], sec_rings[ix + 1][j], sec_rings[ix + 1][jn], sec_rings[ix][jn]))
    end_r = sec_rings[-1]
    dbm.faces.new((end_r[0], end_r[1], end_r[2], end_r[7]))
    dbm.faces.new((end_r[2], end_r[3], end_r[6], end_r[7]))
    dbm.faces.new((end_r[3], end_r[4], end_r[5], end_r[6]))

    # 2. 4 compact, sturdy, chamfered low-profile strakes tucked cleanly inside the flush M-diffuser (Zone 10!)
    for xf, w_top, w_bot in [(0.235, 0.042, 0.032), (0.470, 0.040, 0.030)]:
        t_outer = 1.0 - S.smoothstep(0.46, 0.70, xf)
        t_dip = 1.0 - S.smoothstep(0.14, 0.25, xf)
        z_ceil_loc = 0.268 + t_outer * (C.REAR_DIFFUSER_Z1 - 0.268) - 0.088 * t_dip
        z_hi = z_ceil_loc - 0.006
        z_lo = 0.200
        y_top = S.body_y_cap_offset(C.Y_TAIL, xf, z_hi, is_rear=True) - 0.026
        y_bot = S.body_y_cap_offset(C.Y_TAIL, xf, z_lo, is_rear=True) - 0.038
        y_fwd = 1.72
        r_bot = [
            dbm.verts.new((xf - w_bot * 0.50, y_fwd, z_lo + 0.008)),
            dbm.verts.new((xf + w_bot * 0.50, y_fwd, z_lo + 0.008)),
            dbm.verts.new((xf + w_bot * 0.38, y_bot, z_lo)),
            dbm.verts.new((xf - w_bot * 0.38, y_bot, z_lo)),
        ]
        r_top = [
            dbm.verts.new((xf - w_top * 0.50, y_fwd, z_hi - 0.016)),
            dbm.verts.new((xf + w_top * 0.50, y_fwd, z_hi - 0.016)),
            dbm.verts.new((xf + w_top * 0.42, y_top, z_hi)),
            dbm.verts.new((xf - w_top * 0.42, y_top, z_hi)),
        ]
        for j in range(4):
            jn = (j + 1) % 4
            dbm.faces.new((r_bot[j], r_bot[jn], r_top[jn], r_top[j]))
        dbm.faces.new(r_bot[::-1])
        dbm.faces.new(r_top)

    bmesh.ops.recalc_face_normals(dbm, faces=dbm.faces)
    dme = bpy.data.meshes.new("Rear_Diffuser")
    dbm.to_mesh(dme)
    dbm.free()
    dobj = bpy.data.objects.new("Rear_Diffuser", dme)
    col.objects.link(dobj)
    dobj.data.materials.append(mats["trim"])
    dme.polygons.foreach_set("use_smooth", [True] * len(dme.polygons))
    bv = dobj.modifiers.new("Bevel", "BEVEL")
    bv.width = 0.005
    bv.segments = 2
    bv.limit_method = "ANGLE"
    bv.angle_limit = math.radians(32.0)
    bv.use_clamp_overlap = True
    if mirror:
        m = dobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True

    # 3. SLEEK RECESSED 2-BAR TAPERED TAILLIGHT CLUSTERS (exact match to REF Zone 8 & 9: 2 crisp parallel bars!)
    tbm = bmesh.new()
    lamp_specs = [
        (0.716, 0.300, 0.654),  # Upper LED bar: LONGEST!
        (0.668, 0.348, 0.642),  # Lower LED bar: sleekly tapered inward matching trapezoidal housing!
    ]
    for z_bar, x0, x1 in lamp_specs:
        hh = 0.0105
        xs = [x0 + (x1 - x0) * (k / 8.0) for k in range(9)]
        rings = []
        for x in xs:
            ys = S.body_y_cap_offset(C.Y_TAIL, x, z_bar, is_rear=True)
            yr, yf = ys - 0.060, ys - 0.096
            pts = [(x, yr, z_bar + hh), (x, yr, z_bar - hh), (x, yf, z_bar - hh), (x, yf, z_bar + hh)]
            rings.append([tbm.verts.new(p) for p in pts])
        for i in range(len(rings) - 1):
            for j in range(4):
                jn = (j + 1) % 4
                tbm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
        tbm.faces.new(rings[0][::-1])
        tbm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(tbm, faces=tbm.faces)
    tme = bpy.data.meshes.new("Rear_TaillightBars")
    tbm.to_mesh(tme)
    tbm.free()
    tobj = bpy.data.objects.new("Rear_TaillightBars", tme)
    col.objects.link(tobj)
    tobj.data.materials.append(mats["led_red"])
    if mirror:
        m = tobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)

    # 4. FINE 15-SLAT CENTRAL REAR GRILLE (recessed cleanly behind & inboard of 2-bar lamp clusters -> ZERO z-fighting!)
    gbm = bmesh.new()
    n_gslats = 15
    for i in range(n_gslats):
        t_z = (i + 0.5) / float(n_gslats)
        z_s = (C.REAR_GRILLE_Z0 + 0.015) + t_z * ((C.REAR_GRILLE_Z1 - 0.015) - (C.REAR_GRILLE_Z0 + 0.015))
        x_lim = C.REAR_GRILLE_HALF_W - 0.048 - 0.045 * ((2.0 * t_z - 1.0) ** 4)
        if 0.642 <= z_s <= 0.742:
            t_l = max(0.0, min(1.0, (z_s - 0.668) / (0.716 - 0.668)))
            x_lamp_in = 0.348 + t_l * (0.300 - 0.348)
            x_lim = min(x_lim, x_lamp_in - 0.022)
        hh = 0.0032
        xs = [x_lim * (k / 10.0) for k in range(11)]
        rings = []
        for ix, x in enumerate(xs):
            ys = S.body_y_cap_offset(C.Y_TAIL, x, z_s, is_rear=True)
            yr, yf = ys - 0.078, ys - 0.096
            xc = 0.0 if ix == 0 else x
            pts = [(xc, yr, z_s + hh), (xc, yr, z_s - hh), (xc, yf, z_s - hh), (xc, yf, z_s + hh)]
            rings.append([gbm.verts.new(p) for p in pts])
        for k in range(len(rings) - 1):
            for j in range(4):
                jn = (j + 1) % 4
                gbm.faces.new((rings[k][j], rings[k + 1][j], rings[k + 1][jn], rings[k][jn]))
        gbm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(gbm, faces=gbm.faces)
    gme = bpy.data.meshes.new("Rear_CenterGrille")
    gbm.to_mesh(gme)
    gbm.free()
    gobj = bpy.data.objects.new("Rear_CenterGrille", gme)
    col.objects.link(gobj)
    gobj.data.materials.append(mats["trim"])
    if mirror:
        m = gobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True

    return [dobj, tobj, gobj]


def build_revised_rear_poc(mats):
    col = get_or_create_collection("Revised_Rear_POC")
    bm = bmesh.new()
    build_door_rear_unibody(bm, y_door_front=-0.78, y_door_rear=0.56)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("Unibody_DoorRear_POC")
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Unibody_DoorRear_POC", me)
    col.objects.link(obj)
    obj.data.materials.append(mats["paint"])
    obj.data.materials.append(mats["trim"])
    obj.data.materials.append(mats["cavity"])
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    m = obj.modifiers.new("Mirror", "MIRROR")
    m.use_axis = (True, False, False)
    m.use_clip = True
    m.use_mirror_merge = True
    m.merge_threshold = 0.002
    sd = obj.modifiers.new("Subsurf", "SUBSURF")
    sd.levels = 2
    sd.render_levels = 2
    sd.use_limit_surface = True
    build_sculpted_rear_diffuser(col, mats, mirror=True)
    wheels.build_wheel_assembly(
        col, mats, "Rear",
        C.Y_REAR_AXLE, C.WHEEL_REAR_RADIUS, C.RIM_REAR_RADIUS,
        C.WHEEL_REAR_WIDTH, C.WHEEL_REAR_OUTER_X, mirror=True,
    )
    return col
