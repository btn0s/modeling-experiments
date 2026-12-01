"""Stage 2 Proof-of-Concept (v2 — refined per independent visual review):
Rear Quarter, Integrated Wheel Arch, Seamless Rear Fascia, Slim Stadium Grille,
Upper-Corner Slanted Rear Lamp Assembly, and Sculpted Framed Diffuser.
"""

import math
import bpy
import bmesh
from . import config as C
from . import surface as S
from . import studio, wheels
from .studio import get_or_create_collection


def _stadium_point(u, half_w, z_center, half_h, corner_r):
    """Parameterize the RIGHT HALF (x >= 0) of a sleek rounded-rectangle / stadium contour.

    Includes subtle gentle upper arch crown matching 05_rear.png.
    u in [0, 1]: 0=top-center, 0.28=upper corner start, 0.50=right apex, 0.72=lower corner end, 1=bot-center.
    """
    x_straight = max(0.01, half_w - corner_r)
    if u <= 0.25:
        t = u / 0.25
        x = t * x_straight
        crown = 0.008 * (1.0 - t * t)
        return x, z_center + half_h + crown
    elif u <= 0.75:
        t = (u - 0.25) / 0.50
        ang = math.pi * 0.5 - t * math.pi
        ca = math.cos(ang)
        sa = math.sin(ang)
        sca = math.copysign(abs(ca) ** 0.90, ca)
        ssa = math.copysign(abs(sa) ** 0.90, sa)
        # Subtle downward inward taper at lower outer corner (matching 05_rear)
        taper = 1.0 - 0.03 * max(0.0, -sa)
        return (x_straight + corner_r * sca) * taper, z_center + half_h * ssa
    else:
        t = (u - 0.75) / 0.25
        x = (1.0 - t) * x_straight * 0.97
        return x, z_center - half_h


def _stadium_max_x(z, half_w, z_center, half_h, corner_r):
    """Return outer X of the stadium opening at height z (smooth analytical inverse)."""
    dz = (z - z_center) / max(0.01, half_h)
    dz_c = max(-0.995, min(0.995, dz))
    # For |sa|^0.90 = |dz_c| -> |sa| = |dz_c|^(1/0.90)
    sa_abs = abs(dz_c) ** (1.0 / 0.90)
    ca = math.sqrt(max(0.0, 1.0 - sa_abs * sa_abs))
    sca = ca ** 0.90
    taper = 1.0 - 0.03 * max(0.0, -dz_c)
    return ((half_w - corner_r) + corner_r * sca) * taper


def build_rear_quarter_and_fascia(col, mats, mirror=True, y_front_seam=0.58):
    """Build coherent all-quad rear quarter + integrated wheel arch + seamless rear fascia."""
    objs = {}

    # =========================================================================
    # 1. COHERENT REAR QUARTER + SHOULDER + SEAMLESS REAR FASCIA SHELL (SubD)
    # =========================================================================
    bm = bmesh.new()
    # Material slots: 0=paint, 1=satin black trim, 2=matte dark cavity

    yc, zc = C.Y_REAR_AXLE, C.ARCH_REAR_Z
    r0 = C.ARCH_REAR_RADIUS

    n_front = 6
    n_top = 12
    n_rear = 6
    n_ang = n_front + n_top + n_rear  # 24

    phi_start = -0.58             # front lower arch reaches right down to rocker z_bot ~ 0.155
    phi_mid1 = 0.62
    phi_mid2 = math.pi - 0.62
    phi_end = math.pi + 0.16      # rear lower arch wraps high & cleanly around lower bumper (NO pointy fangs!)

    phis = []
    for i in range(n_front):
        phis.append(phi_start + (phi_mid1 - phi_start) * (i / float(n_front)))
    for i in range(n_top):
        phis.append(phi_mid1 + (phi_mid2 - phi_mid1) * (i / float(n_top)))
    for i in range(n_rear + 1):
        phis.append(phi_mid2 + (phi_end - phi_mid2) * (i / float(n_rear)))

    perim_yz = []
    p_rear = S.eval_lower_body_params(C.Y_TAIL)

    # Door rear shutline edge
    for i in range(n_front):
        t = i / float(n_front)
        y_seam = y_front_seam + 0.04 * (1.0 - t) ** 1.5
        p_s = S.eval_lower_body_params(y_seam)
        z_s = p_s["z_bot"] + t * (p_s["z_sh"] - p_s["z_bot"])
        perim_yz.append((y_seam, z_s))

    # Upper haunch shoulder edge
    for i in range(n_top):
        t = i / float(n_top)
        y_sh = y_front_seam + t * (C.Y_TAIL - y_front_seam)
        z_sh = S.eval_lower_body_params(y_sh)["z_sh"]
        perim_yz.append((y_sh, z_sh))

    # Rear corner edge at Y_TAIL from z_sh down to lower bumper corner (z_bot)
    for i in range(n_rear + 1):
        t = i / float(n_rear)
        z_rc = p_rear["z_sh"] - t * (p_rear["z_sh"] - p_rear["z_bot"])
        perim_yz.append((C.Y_TAIL, z_rc))

    # 7 concentric rings (extra tight ring at frac=0.95 prevents Subsurf from rounding bottom-front door corner!)
    ring_fracs = [0.0, 0.08, 0.22, 0.46, 0.72, 0.94, 1.0]
    side_grid = []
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

            # Pin bottom front rocker edge (a_idx == 0) cleanly along z_bot(y) so door-to-quarter seam has ZERO notch!
            if a_idx == 0:
                z_nom = S.eval_lower_body_params(y_nom)["z_bot"]
            # Pin bottom rear edge (a_idx == n_ang) cleanly along smooth upward rear bumper taper (NO hanging tips!)
            elif a_idx == n_ang:
                z_lo_arch = zc + r0 * math.sin(phi_end)
                z_nom = z_lo_arch + frac * (p_rear["z_bot"] - z_lo_arch)

            x = S.eval_side_x(y_nom, z_nom, arch_flare=True)
            # Add crisp subtle arch-eyebrow lip definition on ring 1
            if r_idx == 1:
                p_loc = S.eval_lower_body_params(y_nom)
                x += 0.008 * S.smoothstep(p_loc["z_bot"], p_loc["z_bot"] + 0.14, z_nom)
            y = S.eval_body_y_front_rear(y_nom, x, z_nom)
            row.append(bm.verts.new((x, y, z_nom)))
        side_grid.append(row)

    for r_idx in range(len(side_grid) - 1):
        for a_idx in range(n_ang):
            f = bm.faces.new((
                side_grid[r_idx][a_idx],
                side_grid[r_idx + 1][a_idx],
                side_grid[r_idx + 1][a_idx + 1],
                side_grid[r_idx][a_idx + 1],
            ))
            f.material_index = 0

    # --- Clean Lower Rear Corner Wrap (tucks smoothly inward behind rear tire -> ZERO hanging fangs!) ---
    # Connect bottom rear edge (side_grid[0..5][n_ang]) smoothly inward & slightly upward to meet diffuser side!
    rear_bot_edge = [side_grid[r][n_ang] for r in range(len(side_grid))]
    prev_rb = rear_bot_edge
    for dx, dz, mat_i in [(-0.015, -0.004, 0), (-0.065, 0.008, 0), (-0.165, 0.025, 1)]:
        nxt = [bm.verts.new((v.co.x + dx, v.co.y - 0.015, v.co.z + dz)) for v in prev_rb]
        for j in range(len(prev_rb) - 1):
            f = bm.faces.new((prev_rb[j], prev_rb[j + 1], nxt[j + 1], nxt[j]))
            f.material_index = mat_i
        prev_rb = nxt

    # --- Inner wheel-arch lip & dark wheel-well liner ---
    arch_lip_steps = [
        (-0.005, -0.003, 0),
        (-0.022, -0.005, 0),
        (-0.048,  0.010, 2),
        (-0.370,  0.032, 2),
    ]
    prev_ring = side_grid[0]
    for dx, dr, mat_idx in arch_lip_steps:
        next_ring = []
        for a_idx in range(n_ang + 1):
            phi = phis[a_idx]
            v0 = side_grid[0][a_idx].co
            next_ring.append(bm.verts.new((v0.x + dx, v0.y - math.cos(phi) * dr, v0.z + math.sin(phi) * dr)))
        for a_idx in range(n_ang):
            f = bm.faces.new((prev_ring[a_idx], prev_ring[a_idx + 1], next_ring[a_idx + 1], next_ring[a_idx]))
            f.material_index = mat_idx
        prev_ring = next_ring

    inner_center = bm.verts.new((prev_ring[0].co.x, yc, zc))
    for a_idx in range(n_ang):
        f = bm.faces.new((prev_ring[a_idx], prev_ring[a_idx + 1], inner_center))
        f.material_index = 2

    # --- Upper Rear Haunch Crown & Rear Deck Wrap ---
    shoulder_verts = side_grid[-1][n_front:n_front + n_top + 1]
    n_deck_steps = 5
    deck_grid = [shoulder_verts]
    for d_idx in range(1, n_deck_steps + 1):
        frac = d_idx / float(n_deck_steps)
        row = []
        for k in range(n_top + 1):
            t = k / float(n_top)
            y_nom = y_front_seam + t * (C.Y_TAIL - y_front_seam)
            p = S.eval_lower_body_params(y_nom)
            x_louver_side = 0.52 - 0.06 * S.smoothstep(0.60, 1.90, y_nom)
            s_min = min(0.75, x_louver_side / max(0.2, p["x_sh"]))
            s = 1.0 - frac * (1.0 - s_min)
            x, z = S.eval_top_deck(y_nom, s)
            y = S.eval_body_y_front_rear(y_nom, x, z)
            row.append(bm.verts.new((x, y, z)))
        deck_grid.append(row)

    for d_idx in range(n_deck_steps):
        for k in range(n_top):
            f = bm.faces.new((
                deck_grid[d_idx][k],
                deck_grid[d_idx + 1][k],
                deck_grid[d_idx + 1][k + 1],
                deck_grid[d_idx][k + 1],
            ))
            f.material_index = 0

    # --- Seamless Rear Deck Center Strip (convex crowned deck behind louver bay) ---
    k_deck_start = n_top - 2
    n_ctr_steps = 5
    ctr_grid = []
    for c_idx in range(n_ctr_steps + 1):
        row = []
        for k in range(k_deck_start, n_top + 1):
            if c_idx == n_ctr_steps:
                row.append(deck_grid[-1][k])
            else:
                t = k / float(n_top)
                y_nom = y_front_seam + t * (C.Y_TAIL - y_front_seam)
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

    # --- Door shutline physical return flange ---
    door_edge = [side_grid[r][0] for r in range(len(side_grid))] + [deck_grid[d][0] for d in range(1, len(deck_grid))]
    prev_de = door_edge
    for dx, dy in [(-0.004, 0.002), (-0.016, 0.006)]:
        nxt = [bm.verts.new((v.co.x + dx, v.co.y + dy, v.co.z)) for v in prev_de]
        for j in range(len(prev_de) - 1):
            f = bm.faces.new((prev_de[j], nxt[j], nxt[j + 1], prev_de[j + 1]))
            f.material_index = 0
        prev_de = nxt

    # =========================================================================
    # 2. SEAMLESS REAR FASCIA WITH SLIM STADIUM GRILLE OPENING
    # =========================================================================
    top_tail_verts = [ctr_grid[c][-1] for c in range(n_ctr_steps)] + [deck_grid[d][-1] for d in range(n_deck_steps, -1, -1)]
    right_tail_verts = [side_grid[-1][n_front + n_top + k] for k in range(1, n_rear + 1)]

    # Bottom orange bumper arch smoothly wrapping from right lower corner over diffuser arch to X=0
    n_bot = len(top_tail_verts) - 1
    bot_tail_verts = []
    x_rc = right_tail_verts[-1].co.x
    z_rc = right_tail_verts[-1].co.z
    for j in range(1, n_bot + 1):
        t = j / float(n_bot)
        x = 0.0 if j == n_bot else x_rc * (1.0 - t)
        # Smooth clean diffuser arch cutout: outer bumper drops down smoothly around x=0.72..0.85,
        # rises cleanly to z=0.382 across the arched diffuser opening (x < 0.68)
        arch_w = 1.0 - S.smoothstep(0.64, 0.80, x)
        z = z_rc + arch_w * ((C.REAR_DIFFUSER_Z1 + 0.018) - z_rc)
        y = S.body_y_cap_offset(C.Y_TAIL, x, z, is_rear=True)
        bot_tail_verts.append(bm.verts.new((x, y, z)))

    outer_fascia_loop = top_tail_verts + right_tail_verts + bot_tail_verts
    n_loop = len(outer_fascia_loop)  # 27

    z_g_ctr = 0.5 * (C.REAR_GRILLE_Z0 + C.REAR_GRILLE_Z1)
    z_g_hh = 0.5 * (C.REAR_GRILLE_Z1 - C.REAR_GRILLE_Z0)
    g_hw = C.REAR_GRILLE_HALF_W
    g_cr = 0.095  # sleek rounded stadium corner radius matching slim recess

    u_vals = []
    for k in range(10):
        u_vals.append(0.30 * (k / 10.0))
    for k in range(6):
        u_vals.append(0.30 + 0.40 * (k / 6.0))
    for k in range(11):
        u_vals.append(0.70 + 0.30 * (k / 10.0))

    stadium_xz = [_stadium_point(u, g_hw, z_g_ctr, z_g_hh, g_cr) for u in u_vals]

    # Tighter corner ring (frac=0.14) gives crisp taut rear tail trailing edge instead of pillowy rounded corner!
    fascia_rings = [outer_fascia_loop]
    for frac, y_push in [(0.18, 0.014), (0.62, 0.012), (0.90, 0.006), (1.00, 0.000)]:
        row = []
        for idx in range(n_loop):
            vo = outer_fascia_loop[idx].co
            xs, zs = stadium_xz[idx]
            x = 0.0 if (idx == 0 or idx == n_loop - 1) else (vo.x + frac * (xs - vo.x))
            z = vo.z + frac * (zs - vo.z)
            y = S.body_y_cap_offset(C.Y_TAIL, x, z, is_rear=True) + y_push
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

    # Deep recessed grille opening bezel & cavity wall
    recess_steps = [
        (-0.008, 0.994, 0),  # crisp rolled orange rim
        (-0.022, 0.985, 0),  # painted inner return
        (-0.034, 0.978, 1),  # satin black surround bezel
        (-0.105, 0.968, 2),  # deep matte dark cavity wall
    ]
    prev_r = fascia_rings[-1]
    for dy, sc, mat_idx in recess_steps:
        nxt = []
        for idx in range(n_loop):
            v0 = fascia_rings[-1][idx].co
            nx = 0.0 if (idx == 0 or idx == n_loop - 1) else v0.x * sc
            nz = z_g_ctr + (v0.z - z_g_ctr) * sc
            nxt.append(bm.verts.new((nx, v0.y + dy, nz)))
        for idx in range(n_loop - 1):
            f = bm.faces.new((prev_r[idx], prev_r[idx + 1], nxt[idx + 1], nxt[idx]))
            f.material_index = mat_idx
        prev_r = nxt

    for k in range(12):
        f = bm.faces.new((prev_r[k], prev_r[k + 1], prev_r[n_loop - 2 - k], prev_r[n_loop - 1 - k]))
        f.material_index = 2
    f_tip = bm.faces.new((prev_r[12], prev_r[13], prev_r[14]))
    f_tip.material_index = 2

    # Crisp inward return lip along bottom bumper arch meeting the diffuser bezel
    prev_b = [right_tail_verts[-1]] + bot_tail_verts
    for dy, dz in [(-0.012, -0.004), (-0.045, -0.008)]:
        nxt = []
        for j, v in enumerate(prev_b):
            nx = 0.0 if j == len(prev_b) - 1 else v.co.x
            nxt.append(bm.verts.new((nx, v.co.y + dy, v.co.z + dz)))
        for j in range(len(prev_b) - 1):
            f = bm.faces.new((prev_b[j], prev_b[j + 1], nxt[j + 1], nxt[j]))
            f.material_index = 0
        prev_b = nxt

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("RearQuarter_Fascia")
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()

    body_obj = bpy.data.objects.new("RearQuarter_Fascia", me)
    col.objects.link(body_obj)
    body_obj.data.materials.append(mats["paint"])
    body_obj.data.materials.append(mats["trim"])
    body_obj.data.materials.append(mats["cavity"])
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))

    if mirror:
        m = body_obj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
        m.merge_threshold = 0.002

    sd = body_obj.modifiers.new("Subsurf", "SUBSURF")
    sd.levels = 2
    sd.render_levels = 2
    sd.use_limit_surface = True
    objs["body"] = body_obj

    # =========================================================================
    # 3. FULL-WIDTH DENSE HORIZONTAL SLATTED GRILLE (continuous beneath lamps!)
    # =========================================================================
    # Lamp occupies ONLY the upper outer corner (z > z_lamp_bot, slanted inner edge):
    # Below z_lamp_bot, horizontal slats extend ALL THE WAY across to the outer stadium edge!
    # Above z_lamp_bot, horizontal slats run smoothly up to the slanted inner edge of the lamp!
    z_lamp_bot = z_g_ctr - 0.018    # Lamp spans upper ~57% of recess (z = 0.647 .. 0.778)
    z_lamp_top = C.REAR_GRILLE_Z1 - 0.010

    def lamp_inner_x(z):
        """Diagonally slanted inner edge of upper-corner tail lamp (wider at top, tapers outward at bottom)."""
        tz = max(0.0, min(1.0, (z - z_lamp_bot) / max(0.01, z_lamp_top - z_lamp_bot)))
        # Top inner edge at x=0.395, bottom inner edge slants outward to x=0.495!
        return 0.495 - 0.100 * tz

    gbm = bmesh.new()
    n_slats = 12
    z_s0 = C.REAR_GRILLE_Z0 + 0.012
    z_s1 = C.REAR_GRILLE_Z1 - 0.012
    for s_idx in range(n_slats):
        z_slat = z_s0 + (z_s1 - z_s0) * (s_idx / float(n_slats - 1))
        x_outer_stad = _stadium_max_x(z_slat, g_hw - 0.008, z_g_ctr, z_g_hh - 0.008, g_cr)
        if z_slat >= z_lamp_bot - 0.004:
            x_end = min(x_outer_stad, lamp_inner_x(z_slat) + 0.004)
        else:
            x_end = x_outer_stad

        xs_s = [x_end * (k / 10.0) for k in range(11)]
        h_half = 0.0035
        rings_s = []
        for x in xs_s:
            y_surf = S.body_y_cap_offset(C.Y_TAIL, x, z_slat, is_rear=True)
            y_f = y_surf - 0.034
            y_b = y_surf - 0.088
            pts = [
                (x, y_f, z_slat + h_half),
                (x, y_f, z_slat - h_half),
                (x, y_b, z_slat - h_half),
                (x, y_b, z_slat + h_half),
            ]
            rings_s.append([gbm.verts.new(p) for p in pts])
        for i in range(len(rings_s) - 1):
            for j in range(4):
                jn = (j + 1) % 4
                gbm.faces.new((rings_s[i][j], rings_s[i + 1][j], rings_s[i + 1][jn], rings_s[i][jn]))
        gbm.faces.new(rings_s[-1])

    bmesh.ops.recalc_face_normals(gbm, faces=gbm.faces)
    gme = bpy.data.meshes.new("Rear_GrilleSlats")
    gbm.to_mesh(gme)
    gbm.free()
    gobj = bpy.data.objects.new("Rear_GrilleSlats", gme)
    col.objects.link(gobj)
    gobj.data.materials.append(mats["trim"])
    if mirror:
        m = gobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
    objs["grille"] = gobj

    # =========================================================================
    # 4. UPPER-CORNER SLANTED REAR LAMP ASSEMBLY (zero gaps, zero occlusion!)
    # =========================================================================
    objs["lamp"] = build_rear_lamp_assembly(col, mats, z_lamp_bot, z_lamp_top, lamp_inner_x, mirror=mirror)

    # =========================================================================
    # 5. SCULPTED FRAMED REAR DIFFUSER (arched lip + central trapezoid + 4 slim fins)
    # =========================================================================
    objs["diffuser"] = build_rear_diffuser(col, mats, mirror=mirror)

    return objs


def build_rear_lamp_assembly(col, mats, z_lamp_bot, z_lamp_top, lamp_inner_x, mirror=True):
    """Upper-corner slanted rear lamp assembly tightly contoured to the stadium recess.

    - Deep recessed dark housing (no protruding inner wall that blocks oblique 3/4 views!)
    - 3 crisp compact deep-crimson horizontal LED light blades positioned right behind lens
    - Smoothly curved smoked polycarbonate outer lens matching the exact stadium curve
    """
    z_g_ctr = 0.5 * (C.REAR_GRILLE_Z0 + C.REAR_GRILLE_Z1)
    z_g_hh = 0.5 * (C.REAR_GRILLE_Z1 - C.REAR_GRILLE_Z0)
    g_hw = C.REAR_GRILLE_HALF_W - 0.004  # tight zero-gap fit into recessed surround!
    g_cr = 0.095

    def outer_x(z):
        return _stadium_max_x(z, g_hw, z_g_ctr, z_g_hh - 0.004, g_cr)

    created = []

    # --- 4A. Recessed Dark Lamp Housing Backplane + Subtle Thin Surround Frame ---
    # Sits BEHIND the LED blades (-46 mm to -88 mm) so it NEVER occludes the LEDs at 3/4 angles!
    hbm = bmesh.new()
    n_u, n_v = 10, 10
    back_grid = []
    for iv in range(n_v + 1):
        tv = iv / float(n_v)
        z = z_lamp_bot + tv * (z_lamp_top - z_lamp_bot)
        x0 = lamp_inner_x(z)
        x1 = outer_x(z)
        row = []
        for iu in range(n_u + 1):
            tu = iu / float(n_u)
            x = x0 + tu * (x1 - x0)
            ys = S.body_y_cap_offset(C.Y_TAIL, x, z, is_rear=True)
            row.append(hbm.verts.new((x, ys - 0.052, z)))
        back_grid.append(row)

    for iv in range(n_v):
        for iu in range(n_u):
            hbm.faces.new((back_grid[iv][iu], back_grid[iv][iu + 1], back_grid[iv + 1][iu + 1], back_grid[iv + 1][iu]))

    # Perimeter rim extending slightly forward around the slanted bottom & inner edge to cleanly frame lamp vs grille
    perim_verts = (
        [back_grid[0][iu] for iu in range(n_u + 1)]
        + [back_grid[iv][-1] for iv in range(1, n_v + 1)]
        + [back_grid[-1][iu] for iu in range(n_u - 1, -1, -1)]
        + [back_grid[iv][0] for iv in range(n_v - 1, 0, -1)]
    )
    front_rim = [hbm.verts.new((v.co.x, v.co.y + 0.024, v.co.z)) for v in perim_verts]
    n_p = len(perim_verts)
    for i in range(n_p):
        inext = (i + 1) % n_p
        hbm.faces.new((perim_verts[i], perim_verts[inext], front_rim[inext], front_rim[i]))

    bmesh.ops.recalc_face_normals(hbm, faces=hbm.faces)
    hme = bpy.data.meshes.new("RearLamp_Housing")
    hbm.to_mesh(hme)
    hbm.free()
    hobj = bpy.data.objects.new("RearLamp_Housing", hme)
    col.objects.link(hobj)
    hobj.data.materials.append(mats["gloss_black"])
    if mirror:
        m = hobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
    created.append(hobj)

    # --- 4B. Three Compact Deep-Crimson Horizontal LED Blades (unobstructed right behind lens!) ---
    # Positioned at y = y_surf - 0.028 (just 6 mm behind the smoked lens -> crisp visibility from ALL angles!)
    lbm = bmesh.new()
    h_lamp = z_lamp_top - z_lamp_bot
    blade_fracs = [
        (0.76, 0.0062, 0.010, 0.018),  # Top crimson blade (widest inner reach)
        (0.50, 0.0065, 0.010, 0.012),  # Middle crimson blade (reaches farthest outer)
        (0.24, 0.0058, 0.010, 0.016),  # Bottom crimson blade (shortest inner reach due to slant!)
    ]
    for fz, hh, in_pad, out_pad in blade_fracs:
        z_b = z_lamp_bot + fz * h_lamp
        x0 = lamp_inner_x(z_b) + in_pad
        x1 = outer_x(z_b) - out_pad
        xs = [x0 + (x1 - x0) * (k / 12.0) for k in range(13)]
        b_rings = []
        for idx, x in enumerate(xs):
            ys = S.body_y_cap_offset(C.Y_TAIL, x, z_b, is_rear=True)
            taper = 0.82 if (idx == 0 or idx == len(xs) - 1) else 1.0
            y_f = ys - 0.027
            y_m = ys - 0.032
            y_b = ys - 0.050
            pts = [
                (x, y_f, z_b + hh * 0.72 * taper),
                (x, y_m, z_b + hh * taper),
                (x, y_b, z_b + hh * taper),
                (x, y_b, z_b - hh * taper),
                (x, y_m, z_b - hh * taper),
                (x, y_f, z_b - hh * 0.72 * taper),
            ]
            b_rings.append([lbm.verts.new(p) for p in pts])
        for i in range(len(b_rings) - 1):
            for j in range(6):
                jn = (j + 1) % 6
                lbm.faces.new((b_rings[i][j], b_rings[i + 1][j], b_rings[i + 1][jn], b_rings[i][jn]))
        lbm.faces.new(b_rings[0][::-1])
        lbm.faces.new(b_rings[-1])

    bmesh.ops.recalc_face_normals(lbm, faces=lbm.faces)
    lme = bpy.data.meshes.new("RearLamp_LEDBlades")
    lbm.to_mesh(lme)
    lbm.free()
    lobj = bpy.data.objects.new("RearLamp_LEDBlades", lme)
    col.objects.link(lobj)
    lobj.data.materials.append(mats["led_red"])
    lme.polygons.foreach_set("use_smooth", [True] * len(lme.polygons))
    if mirror:
        m = lobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
    created.append(lobj)

    # --- 4C. Smooth Curved Smoked Polycarbonate Outer Lens (high-res smooth outer arc, ZERO corner gap!) ---
    cbm = bmesh.new()
    n_lu, n_lv = 12, 16
    c_grid = []
    for iv in range(n_lv + 1):
        tv = iv / float(n_lv)
        z = z_lamp_bot + tv * (z_lamp_top - z_lamp_bot)
        x0 = lamp_inner_x(z)
        x1 = outer_x(z) + 0.004  # tuck 4 mm cleanly behind orange stadium bezel rim -> zero gap!
        row = []
        for iu in range(n_lu + 1):
            tu = iu / float(n_lu)
            x = x0 + tu * (x1 - x0)
            ys = S.body_y_cap_offset(C.Y_TAIL, x, z, is_rear=True)
            row.append(cbm.verts.new((x, ys - 0.020, z)))
        c_grid.append(row)
    for iv in range(n_lv):
        for iu in range(n_lu):
            cbm.faces.new((c_grid[iv][iu], c_grid[iv][iu + 1], c_grid[iv + 1][iu + 1], c_grid[iv + 1][iu]))
    bmesh.ops.recalc_face_normals(cbm, faces=cbm.faces)
    cme = bpy.data.meshes.new("RearLamp_LensCover")
    cbm.to_mesh(cme)
    cbm.free()
    cobj = bpy.data.objects.new("RearLamp_LensCover", cme)
    col.objects.link(cobj)
    cobj.data.materials.append(mats["lamp_lens"])
    cme.polygons.foreach_set("use_smooth", [True] * len(cme.polygons))
    # Single thin sheet (no thick double-refraction solidify!) so oblique 3/4 views stay crystal clear!
    if mirror:
        m = cobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
    created.append(cobj)

    return created


def build_rear_diffuser(col, mats, mirror=True):
    """Build sculpted matte-black framed rear diffuser:
    - Clean arched perimeter bezel lip tucked seamlessly beneath lower bumper
    - Raised central trapezoidal bay flanked by sleek twin inner & outer tunnels
    - 4 crisp, trim vertical aero fins (2 per side)
    """
    dbm = bmesh.new()

    nx = 14
    ny = 6
    grid = []
    for iy in range(ny + 1):
        ty = iy / float(ny)
        row = []
        for ix in range(nx + 1):
            tx = ix / float(nx)
            hw = C.REAR_DIFFUSER_HALF_W * (0.93 + 0.07 * ty)
            x = 0.0 if ix == 0 else tx * hw
            # Sculpted floor height: raised central trapezoidal channel (|x| < 0.25) matching 05_rear!
            ctr_lift = 0.042 * (1.0 - S.smoothstep(0.22, 0.30, x)) * S.smoothstep(0.15, 0.95, ty)
            # Outer side tapers up smoothly near bumper corner
            outer_drop = -0.020 * S.smoothstep(0.58, hw, x) * ty
            z_base = C.REAR_DIFFUSER_Z0 + (ty ** 1.25) * (C.REAR_DIFFUSER_Z1 - C.REAR_DIFFUSER_Z0) + ctr_lift + outer_drop
            y_rear = S.body_y_cap_offset(C.Y_TAIL, x, z_base, is_rear=True) - 0.025
            y = 1.66 + ty * (y_rear - 1.66)
            row.append(dbm.verts.new((x, y, z_base)))
        grid.append(row)

    for iy in range(ny):
        for ix in range(nx):
            dbm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))

    # Crisp arched perimeter surround bezel lip framing the entire diffuser opening
    top_edge = grid[-1]
    lip_out = []
    lip_up = []
    lip_in = []
    for ix, v in enumerate(top_edge):
        x = v.co.x
        arch_z = C.REAR_DIFFUSER_Z1 + 0.016 * (1.0 - S.smoothstep(0.56, 0.72, x))
        y_surf = S.body_y_cap_offset(C.Y_TAIL, x, arch_z, is_rear=True)
        lip_out.append(dbm.verts.new((x, y_surf - 0.004, arch_z - 0.004)))
        lip_up.append(dbm.verts.new((x, y_surf - 0.006, arch_z + 0.010)))
        lip_in.append(dbm.verts.new((x, y_surf - 0.048, arch_z + 0.012)))
    for ix in range(nx):
        dbm.faces.new((top_edge[ix], lip_out[ix], lip_out[ix + 1], top_edge[ix + 1]))
        dbm.faces.new((lip_out[ix], lip_up[ix], lip_up[ix + 1], lip_out[ix + 1]))
        dbm.faces.new((lip_up[ix], lip_in[ix], lip_in[ix + 1], lip_up[ix + 1]))

    # Side outer cheek walls closing diffuser cleanly behind rear tires (no gaps!)
    side_edge = [grid[iy][-1] for iy in range(ny + 1)]
    side_top = [dbm.verts.new((v.co.x + 0.065, v.co.y - 0.015, C.REAR_DIFFUSER_Z1 + 0.025)) for v in side_edge]
    for iy in range(ny):
        dbm.faces.new((side_edge[iy], side_edge[iy + 1], side_top[iy + 1], side_top[iy]))

    # 4 crisp, trim vertical aero fins (2 per side: framing the wide central trapezoidal bay + outer tunnel)
    for xf, fin_w, z_lo, y_ext in [
        (0.255, 0.014, C.REAR_DIFFUSER_Z0 + 0.004, -0.002),  # inner fin framing center bay
        (0.545, 0.014, C.REAR_DIFFUSER_Z0 + 0.006, -0.008),  # outer fin
    ]:
        y_top = S.body_y_cap_offset(C.Y_TAIL, xf, C.REAR_DIFFUSER_Z1, is_rear=True) + y_ext
        y_bot = S.body_y_cap_offset(C.Y_TAIL, xf, z_lo, is_rear=True) - 0.075
        y_fwd = 1.72
        p_side = [
            (xf - fin_w * 0.5, y_fwd, z_lo + 0.018),
            (xf - fin_w * 0.5, y_bot, z_lo),
            (xf - fin_w * 0.5, y_top, C.REAR_DIFFUSER_Z1 - 0.008),
            (xf - fin_w * 0.5, y_fwd, C.REAR_DIFFUSER_Z1 - 0.012),
        ]
        f0 = dbm.faces.new([dbm.verts.new(p) for p in p_side])
        res = bmesh.ops.extrude_face_region(dbm, geom=[f0])
        ext_verts = [e for e in res["geom"] if isinstance(e, bmesh.types.BMVert)]
        bmesh.ops.translate(dbm, verts=ext_verts, vec=(fin_w, 0.0, 0.0))

    bmesh.ops.recalc_face_normals(dbm, faces=dbm.faces)
    dme = bpy.data.meshes.new("Rear_Diffuser")
    dbm.to_mesh(dme)
    dbm.free()
    dobj = bpy.data.objects.new("Rear_Diffuser", dme)
    col.objects.link(dobj)
    dobj.data.materials.append(mats["trim"])
    dme.polygons.foreach_set("use_smooth", [True] * len(dme.polygons))
    bv = dobj.modifiers.new("Bevel", "BEVEL")
    bv.width = 0.003
    bv.segments = 2
    bv.limit_method = "ANGLE"
    bv.angle_limit = math.radians(32.0)
    bv.use_clamp_overlap = True
    if mirror:
        m = dobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
    return dobj


def build_rear_poc(mats):
    col = get_or_create_collection("Rear_POC")
    build_rear_quarter_and_fascia(col, mats, mirror=True, y_front_seam=0.58)
    wheels.build_wheel_assembly(
        col, mats, "Rear",
        C.Y_REAR_AXLE, C.WHEEL_REAR_RADIUS, C.RIM_REAR_RADIUS,
        C.WHEEL_REAR_WIDTH, C.WHEEL_REAR_OUTER_X, mirror=True,
    )
    studio.add_closeup_camera("poc_34",   (3.25, 4.45, 1.25), (0.42, 1.65, 0.60), lens=85.0)
    studio.add_closeup_camera("poc_rear", (0.52, 5.45, 0.72), (0.36, 2.05, 0.62), lens=95.0)
    studio.add_closeup_camera("poc_side", (4.85, 1.48, 0.60), (0.85, 1.48, 0.56), lens=105.0)
    return col
