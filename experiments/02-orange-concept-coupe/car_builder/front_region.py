"""Coherent Front Fender, Integrated Front Wheel Arch, Hood, Closed Headlamp Panels,
Sculpted Front Bumper Fascia, Narrow Dark Light Strip with Dual White LEDs,
Central & Side Recessed Intakes, Slim Black Front Lip, and Nose Emblem.

Uses the exact same proven all-quad master-surface SubD methodology as rear_region.py.
"""

import math
import bpy
import bmesh
from . import config as C
from . import surface as S


def build_front_region(col, mats, y_rear_seam=-0.76, mirror=True):
    """Build complete coherent front end inheriting from car_builder.surface."""
    objs = {}

    # =========================================================================
    # 1. FRONT FENDER + INTEGRATED FRONT WHEEL ARCH (All-Quad Radial SubD)
    # =========================================================================
    bm = bmesh.new()
    # Material slots: 0=paint, 1=trim, 2=cavity

    yc, zc = C.Y_FRONT_AXLE, C.ARCH_FRONT_Z
    r0 = C.ARCH_FRONT_RADIUS

    n_front = 6   # front flank of arch -> front nose corner (Y = Y_NOSE)
    n_top = 12    # top of arch -> front fender upper shoulder
    n_rear = 6    # rear flank of arch -> door front shutline (Y = y_rear_seam)
    n_ang = n_front + n_top + n_rear  # 24

    phi_start = -0.58             # front lower arch meets lower nose corner (z ~ 0.145)
    phi_mid1 = 0.62               # nose shoulder corner
    phi_mid2 = math.pi - 0.60     # cowl / door top corner
    phi_end = math.pi + 0.56      # rear lower arch meets rocker at door seam

    phis = []
    for i in range(n_front):
        phis.append(phi_start + (phi_mid1 - phi_start) * (i / float(n_front)))
    for i in range(n_top):
        phis.append(phi_mid1 + (phi_mid2 - phi_mid1) * (i / float(n_top)))
    for i in range(n_rear + 1):
        phis.append(phi_mid2 + (phi_end - phi_mid2) * (i / float(n_rear)))

    perim_yz = []
    p_nose = S.eval_lower_body_params(C.Y_NOSE)
    p_door = S.eval_lower_body_params(y_rear_seam)

    # Edge 0..n_front: UP the front nose corner at Y = Y_NOSE from z_bot to z_sh
    for i in range(n_front):
        t = i / float(n_front)
        z_nc = p_nose["z_bot"] + t * (p_nose["z_sh"] - p_nose["z_bot"])
        perim_yz.append((C.Y_NOSE, z_nc))

    # Edge n_front..n_front+n_top: ALONG upper front fender shoulder from Y_NOSE to y_rear_seam
    for i in range(n_top):
        t = i / float(n_top)
        y_sh = C.Y_NOSE + t * (y_rear_seam - C.Y_NOSE)
        z_sh = S.eval_lower_body_params(y_sh)["z_sh"]
        perim_yz.append((y_sh, z_sh))

    # Edge n_front+n_top..n_ang: DOWN the door front shutline at y_rear_seam from z_sh to z_bot
    for i in range(n_rear + 1):
        t = i / float(n_rear)
        z_dc = p_door["z_sh"] - t * (p_door["z_sh"] - p_door["z_bot"])
        perim_yz.append((y_rear_seam, z_dc))

    ring_fracs = [0.0, 0.08, 0.22, 0.46, 0.73, 1.0]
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

            x = S.eval_side_x(y_nom, z_nom, arch_flare=True)
            if r_idx == 1:
                p_loc = S.eval_lower_body_params(y_nom)
                x += 0.007 * S.smoothstep(p_loc["z_bot"], p_loc["z_bot"] + 0.14, z_nom)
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

    # Inner front wheel-arch lip & deep dark wheel-well tub
    arch_lip_steps = [
        (-0.005, -0.003, 0),
        (-0.022, -0.005, 0),
        (-0.048,  0.010, 2),
        (-0.340,  0.030, 2),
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

    # --- Upper Front Fender Crown Strip (wraps inward from shoulder to hood/headlamp outer seam) ---
    # Outer edge of headlamp/hood seam runs cleanly at X = x_seam_outer (~0.80 at nose -> 0.78 at cowl)
    shoulder_verts = side_grid[-1][n_front:n_front + n_top + 1]
    n_fender_top = 3
    ftop_grid = [shoulder_verts]
    for f_idx in range(1, n_fender_top + 1):
        frac = f_idx / float(n_fender_top)
        row = []
        for k in range(n_top + 1):
            t = k / float(n_top)
            y_nom = C.Y_NOSE + t * (y_rear_seam - C.Y_NOSE)
            p = S.eval_lower_body_params(y_nom)
            # Fender top stays ~105 mm wide outside the headlamp lid & hood edge
            x_inner = p["x_sh"] - 0.115
            s_min = x_inner / max(0.2, p["x_sh"])
            s = 1.0 - frac * (1.0 - s_min)
            x, z = S.eval_top_deck(y_nom, s)
            y = S.eval_body_y_front_rear(y_nom, x, z)
            row.append(bm.verts.new((x, y, z)))
        ftop_grid.append(row)

    for f_idx in range(n_fender_top):
        for k in range(n_top):
            f = bm.faces.new((
                ftop_grid[f_idx][k],
                ftop_grid[f_idx + 1][k],
                ftop_grid[f_idx + 1][k + 1],
                ftop_grid[f_idx][k + 1],
            ))
            f.material_index = 0

    # Physical inward return flanges on door shutline & inner fender-to-hood seam
    def _flange(verts, steps, reverse=False):
        prev = verts
        for dx, dy, dz in steps:
            nxt = [bm.verts.new((v.co.x + dx, v.co.y + dy, v.co.z + dz)) for v in prev]
            for j in range(len(prev) - 1):
                vs = (prev[j], prev[j + 1], nxt[j + 1], nxt[j]) if not reverse else (prev[j + 1], prev[j], nxt[j], nxt[j + 1])
                f = bm.faces.new(vs)
                f.material_index = 0
            prev = nxt

    # Rear shutline (meets door front edge)
    door_edge = [ftop_grid[d][-1] for d in range(n_fender_top, 0, -1)] + [side_grid[-1][n_front + n_top + k] for k in range(n_rear + 1)]
    _flange(door_edge, [(-0.004, -0.002, 0.0), (-0.016, -0.006, 0.0)], reverse=False)
    # Inner hood/headlamp seam return downward
    _flange(ftop_grid[-1], [(0.0, 0.0, -0.004), (-0.004, 0.0, -0.016)], reverse=True)
    # Lower front edge tuck inward behind front bumper/lip
    _flange([side_grid[r][0] for r in range(len(side_grid))], [(-0.015, 0.010, -0.004), (-0.065, 0.025, 0.005)], reverse=False)

    # =========================================================================
    # 2. CONTINUOUS UPPER NOSE BRIDGE + SCULPTED FRONT BUMPER FASCIA
    #    (All-quad continuous wrap around nose corner -> strip -> intakes!)
    # =========================================================================
    # Build the seamless painted front nose & bumper frame as a clean, coordinated all-quad SubD assembly
    # inheriting exact boundary curves from surface.py!
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    fme = bpy.data.meshes.new("Body_FrontFender")
    bm.normal_update()
    bm.to_mesh(fme)
    bm.free()
    fobj = bpy.data.objects.new("Body_FrontFender", fme)
    col.objects.link(fobj)
    fobj.data.materials.append(mats["paint"])
    fobj.data.materials.append(mats["trim"])
    fobj.data.materials.append(mats["cavity"])
    fme.polygons.foreach_set("use_smooth", [True] * len(fme.polygons))
    if mirror:
        m = fobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
    sd = fobj.modifiers.new("Subsurf", "SUBSURF")
    sd.levels = 2
    sd.render_levels = 2
    sd.use_limit_surface = True
    objs["fender"] = fobj

    # =========================================================================
    # 3. UPPER NOSE PANEL, CLOSED HEADLAMP LIDS, AND HOOD (Inherited from eval_top_deck!)
    # =========================================================================
    objs["hood_panels"] = _build_hood_and_headlamps(col, mats, y_cowl=-0.66, mirror=mirror)

    # =========================================================================
    # 4. FRONT BUMPER FASCIA, DARK RUNNING-LIGHT STRIP + DUAL WHITE LEDs,
    #    CENTRAL & SIDE RECESSED INTAKES, SLIM BLACK FRONT LIP, AND BADGE
    # =========================================================================
    objs["front_fascia"] = _build_front_fascia(col, mats, mirror=mirror)

    return objs


def _make_surface_panel(name, col, mat, y0, y1, x0_fn, x1_fn, ny, nx, mirror=True, gap=0.003,
                        mirror_merge=False, flange_depth=0.014, edge_z_bias=0.0):
    """Build a crisp SubD body panel evaluated strictly on S.eval_top_deck with physical return flanges."""
    bm = bmesh.new()
    grid = []
    for iy in range(ny + 1):
        ty = iy / float(ny)
        y_nom = (y0 + gap) + ty * ((y1 - gap) - (y0 + gap))
        p = S.eval_lower_body_params(y_nom)
        xa = x0_fn(y_nom)
        xb = x1_fn(y_nom)
        if xa > 0.001:
            xa += gap
        xb -= gap
        row = []
        for ix in range(nx + 1):
            tx = ix / float(nx)
            x = 0.0 if (ix == 0 and xa <= 0.001) else (xa + tx * (xb - xa))
            s = min(1.0, x / max(0.2, p["x_sh"]))
            _, z = S.eval_top_deck(y_nom, s)
            z += edge_z_bias
            y = S.eval_body_y_front_rear(y_nom, x, z)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)

    for iy in range(ny):
        for ix in range(nx):
            bm.faces.new((grid[iy][ix], grid[iy + 1][ix], grid[iy + 1][ix + 1], grid[iy][ix + 1]))

    # Add tight physical downward return flanges around every non-symmetry edge
    def add_rim(edge_verts, reverse=False):
        prev = edge_verts
        for dz in (-0.003, -flange_depth):
            nxt = [bm.verts.new((v.co.x, v.co.y, v.co.z + dz)) for v in prev]
            for k in range(len(prev) - 1):
                vs = (prev[k], prev[k + 1], nxt[k + 1], nxt[k]) if not reverse else (prev[k + 1], prev[k], nxt[k], nxt[k + 1])
                bm.faces.new(vs)
            prev = nxt

    add_rim(grid[0], reverse=False)   # front edge
    add_rim(grid[-1], reverse=True)   # rear edge
    add_rim([grid[iy][-1] for iy in range(ny + 1)], reverse=False)  # outer edge
    if not mirror_merge:
        add_rim([grid[iy][0] for iy in range(ny + 1)], reverse=True)  # inner edge

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    col.objects.link(obj)
    obj.data.materials.append(mat)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if mirror:
        m = obj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = mirror_merge
        m.use_mirror_merge = mirror_merge
        m.merge_threshold = 0.002
    sd = obj.modifiers.new("Subsurf", "SUBSURF")
    sd.levels = 2
    sd.render_levels = 2
    sd.use_limit_surface = True
    return obj


def _build_hood_and_headlamps(col, mats, y_cowl=-0.64, mirror=True):
    """Build seamless unified hood/fender-top crown, discrete rectangular closed headlamp
    lids (NO full-length vertical seams!), curved recessed front hood vent, seamless cowl
    bridge sealing A-pillar bases 100%, and nose badge.
    """
    created = []

    def fender_inner_x(y):
        return S.eval_lower_body_params(y)["x_sh"] - 0.115

    # Discrete headlamp lid inner boundary (only exists between Y=-1.95 and Y=-1.54!)
    x_hl_in = 0.500

    # 1. Unified Smooth Upper Nose & Hood Panel (Y = -2.15 .. -0.64) — ONE continuous surface!
    #    We build it as:
    #    - Front nose header strip (Y = -2.15 .. -1.95, X = 0 .. fender_inner_x)
    #    - Center hood between headlamp lids (Y = -1.95 .. -1.54, X = 0 .. x_hl_in) WITH curved recessed hood vent!
    #    - Discrete rectangular closed pop-up headlamp lids (Y = -1.95 .. -1.54, X = x_hl_in .. fender_inner_x)
    #    - Unified seamless rear hood + upper cowl deck (Y = -1.54 .. -0.64, full width X = 0 .. x_sh)
    #      so there are ZERO longitudinal creases running back to the windshield AND ZERO A-pillar base holes!

    # A. Front Nose Header Strip (Y = -2.15 .. -1.95)
    created.append(_make_surface_panel(
        "Body_NoseHeader", col, mats["paint"],
        y0=C.Y_NOSE, y1=-1.95,
        x0_fn=lambda y: 0.0, x1_fn=fender_inner_x,
        ny=4, nx=10, mirror=mirror, gap=0.002, mirror_merge=True, flange_depth=0.016,
    ))

    # B. Unified Continuous Center + Rear Hood / Cowl Deck (Y = -1.95 .. -0.64)
    #    Built as a single all-quad mesh that widens seamlessly behind the headlamp lids (Y > -1.54)
    #    all the way to the outer shoulder at the cowl (sealing A-pillar base 100%!) AND includes
    #    a subtle curved recessed aerodynamic hood vent across Y = -1.90 .. -1.78 (matching 06_top.png)!
    hbm = bmesh.new()
    # Front section between headlamps (Y = -1.95 .. -1.54, X = 0 .. x_hl_in - 0.003)
    ys_front = [-1.947, -1.895, -1.845, -1.785, -1.710, -1.625, -1.540]
    nx_c = 8
    f_grid = []
    for iy, y_nom in enumerate(ys_front):
        p = S.eval_lower_body_params(y_nom)
        row = []
        for ix in range(nx_c + 1):
            tx = ix / float(nx_c)
            x = 0.0 if ix == 0 else tx * (x_hl_in - 0.003)
            s = min(1.0, x / max(0.2, p["x_sh"]))
            _, z = S.eval_top_deck(y_nom, s)
            # Subtle curved recessed front hood vent scoop (matching 06_top.png!)
            y_vent_ctr = -1.835 + 0.035 * (tx ** 2)
            v_y = math.exp(-((y_nom - y_vent_ctr) / 0.042) ** 2)
            v_x = 1.0 - S.smoothstep(0.36, 0.46, x)
            z -= 0.014 * v_y * v_x
            y = S.eval_body_y_front_rear(y_nom, x, z)
            row.append(hbm.verts.new((x, y, z)))
        f_grid.append(row)
    for iy in range(len(ys_front) - 1):
        for ix in range(nx_c):
            hbm.faces.new((f_grid[iy][ix], f_grid[iy + 1][ix], f_grid[iy + 1][ix + 1], f_grid[iy][ix + 1]))

    # Rear unified hood + upper fender deck behind headlamps (Y = -1.54 .. -0.60)
    # Stays cleanly 4 mm INSIDE fender_inner_x along the front fender (Y < -0.76) and 4 mm INSIDE
    # door/cowl shoulder behind Y = -0.76 -> ZERO coplanar overlap (z-fighting) with fender or door!
    ys_rear = [-1.540, -1.40, -1.24, -1.06, -0.90, -0.764, -0.752, -0.60]
    nx_out = 4
    r_grid = []
    for iy, y_nom in enumerate(ys_rear):
        p = S.eval_lower_body_params(y_nom)
        if y_nom <= -0.762:
            x_lim = fender_inner_x(y_nom) - 0.009
        else:
            # Behind front fender shutline (-0.76): meet door beltline inner edge cleanly with clearance!
            g = S.eval_greenhouse_params(max(-0.66, y_nom))
            x_lim = min(p["x_sh"] - 0.018, g["x_base"] - 0.008)
        row = []
        for ix in range(nx_c + 1):
            if iy == 0:
                row.append(f_grid[-1][ix])
            else:
                tx = ix / float(nx_c)
                x = 0.0 if ix == 0 else tx * (x_hl_in - 0.003)
                s = min(1.0, x / max(0.2, p["x_sh"]))
                _, z = S.eval_top_deck(y_nom, s)
                row.append(hbm.verts.new((x, y_nom, z)))
        for io in range(1, nx_out + 1):
            to = io / float(nx_out)
            x = (x_hl_in - 0.003) + to * (x_lim - (x_hl_in - 0.003))
            s = min(1.0, x / max(0.2, p["x_sh"]))
            _, z = S.eval_top_deck(y_nom, s)
            if iy == len(ys_rear) - 1:
                z -= 0.004
            row.append(hbm.verts.new((x, y_nom, z)))
        r_grid.append(row)

    for iy in range(len(ys_rear) - 1):
        for ix in range(nx_c + nx_out):
            hbm.faces.new((r_grid[iy][ix], r_grid[iy + 1][ix], r_grid[iy + 1][ix + 1], r_grid[iy][ix + 1]))

    # Add physical downward return flanges along front, headlamp-side, and outer edges
    def _hflange(edge, dz=-0.015, rev=False):
        prev = edge
        for d in (-0.003, dz):
            nxt = [hbm.verts.new((0.0 if v.co.x < 1e-4 else v.co.x, v.co.y, v.co.z + d)) for v in prev]
            for k in range(len(prev) - 1):
                vs = (prev[k], prev[k + 1], nxt[k + 1], nxt[k]) if not rev else (prev[k + 1], prev[k], nxt[k], nxt[k + 1])
                hbm.faces.new(vs)
            prev = nxt

    _hflange(f_grid[0], rev=False)
    _hflange([f_grid[iy][-1] for iy in range(len(ys_front))], rev=False)
    _hflange(r_grid[0][nx_c:], rev=False)
    _hflange([r_grid[iy][-1] for iy in range(len(ys_rear))], rev=False)
    _hflange(r_grid[-1], dz=-0.024, rev=True)

    bmesh.ops.recalc_face_normals(hbm, faces=hbm.faces)
    hme = bpy.data.meshes.new("Body_Hood")
    hbm.normal_update()
    hbm.to_mesh(hme)
    hbm.free()
    hobj = bpy.data.objects.new("Body_Hood", hme)
    col.objects.link(hobj)
    hobj.data.materials.append(mats["paint"])
    hme.polygons.foreach_set("use_smooth", [True] * len(hme.polygons))
    if mirror:
        m = hobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
        m.merge_threshold = 0.002
    sd = hobj.modifiers.new("Subsurf", "SUBSURF")
    sd.levels = 2
    sd.render_levels = 2
    sd.use_limit_surface = True
    created.append(hobj)

    # C. Discrete Rectangular Closed Pop-Up Headlamp Lids (Y = -1.95 .. -1.54, X = x_hl_in .. fender_inner_x)
    created.append(_make_surface_panel(
        "Body_HeadlampLid", col, mats["paint"],
        y0=-1.95, y1=-1.54,
        x0_fn=lambda y: x_hl_in, x1_fn=fender_inner_x,
        ny=6, nx=5, mirror=mirror, gap=0.003, mirror_merge=False, flange_depth=0.014,
    ))

    # D. Dark Recessed Front Hood Vent Slot (sits cleanly inside the curved scoop at Y = -1.84)
    vbm = bmesh.new()
    n_vx = 10
    vr_f, vr_b = [], []
    for ix in range(n_vx + 1):
        tx = ix / float(n_vx)
        x = 0.0 if ix == 0 else tx * 0.42
        y_nom = -1.845 + 0.035 * (tx ** 2)
        p = S.eval_lower_body_params(y_nom)
        _, z = S.eval_top_deck(y_nom, min(1.0, x / max(0.2, p["x_sh"])))
        vr_f.append(vbm.verts.new((x, y_nom - 0.014, z - 0.009)))
        vr_b.append(vbm.verts.new((x, y_nom + 0.018, z - 0.014)))
    for ix in range(n_vx):
        vbm.faces.new((vr_f[ix], vr_b[ix], vr_b[ix + 1], vr_f[ix + 1]))
    bmesh.ops.recalc_face_normals(vbm, faces=vbm.faces)
    vme = bpy.data.meshes.new("Detail_HoodVent")
    vbm.to_mesh(vme)
    vbm.free()
    vobj = bpy.data.objects.new("Detail_HoodVent", vme)
    col.objects.link(vobj)
    vobj.data.materials.append(mats["cavity"])
    if mirror:
        m = vobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
    created.append(vobj)

    # E. Dark Recessed Panel-Gap Backing Sheet underneath hood & headlamp seams
    bbm = bmesh.new()
    b_grid = []
    for iy in range(10):
        y_nom = -2.02 + (iy / 9.0) * (y_cowl - (-2.02))
        p = S.eval_lower_body_params(y_nom)
        row = []
        for ix in range(9):
            x = 0.0 if ix == 0 else (ix / 8.0) * (p["x_sh"] - 0.05)
            s = min(1.0, x / max(0.2, p["x_sh"]))
            _, z = S.eval_top_deck(y_nom, s)
            y = S.eval_body_y_front_rear(y_nom, x, z)
            row.append(bbm.verts.new((x, y, z - 0.018)))
        b_grid.append(row)
    for iy in range(9):
        for ix in range(8):
            bbm.faces.new((b_grid[iy][ix], b_grid[iy + 1][ix], b_grid[iy + 1][ix + 1], b_grid[iy][ix + 1]))
    bmesh.ops.recalc_face_normals(bbm, faces=bbm.faces)
    bme = bpy.data.meshes.new("Body_HoodSeamBacking")
    bbm.to_mesh(bme)
    bbm.free()
    bobj = bpy.data.objects.new("Body_HoodSeamBacking", bme)
    col.objects.link(bobj)
    bobj.data.materials.append(mats["cavity"])
    if mirror:
        m = bobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
    created.append(bobj)

    # F. Small Centered Rectangular Nose Emblem / Badge
    ebm = bmesh.new()
    y_em = -2.060
    _, z_em = S.eval_top_deck(y_em, 0.0)
    bmesh.ops.create_cube(ebm, size=1.0)
    for v in ebm.verts:
        v.co.x *= 0.032
        v.co.y = y_em + v.co.y * 0.036
        v.co.z = z_em + 0.002 + v.co.z * 0.004
    bmesh.ops.recalc_face_normals(ebm, faces=ebm.faces)
    eme = bpy.data.meshes.new("Detail_NoseBadge")
    ebm.to_mesh(eme)
    ebm.free()
    eobj = bpy.data.objects.new("Detail_NoseBadge", eme)
    col.objects.link(eobj)
    eobj.data.materials.append(mats["badge"])
    created.append(eobj)

    return created


def _build_front_fascia(col, mats, mirror=True):
    """Build sculpted coherent front bumper fascia:
    - Upper orange nose brow -> narrow full-width dark running-light strip + 2 white LED bars/side
    - Slim orange mid-bumper bridge
    - Shaped central trapezoidal intake + angled orange dividers + outer side intakes
    - Recessed dark radiator slats & cavities
    - Slim satin-black front splitter / lip
    """
    created = []

    def nose_y(x, z):
        return S.body_y_cap_offset(C.Y_NOSE, x, z, is_rear=False)

    # =========================================================================
    # 4A. PAINTED FRONT BUMPER SHELL (upper lip, mid-bridge, angled dividers, outer cheeks)
    # =========================================================================
    # Construct clean, sharp-edged SubD front bumper with exact contours matching 01_front_34 & 04_front!
    bm = bmesh.new()

    # Helper to build a curved painted bar/strip conforming seamlessly to nose_y(x,z) & tucking cleanly at corners
    def add_curved_bar(x0_fn, x1_fn, z0, z1, nx, nz, depth=0.065, y_bias=0.0, mat_idx=0, merge_center=False, tuck_outer=False):
        front_g = []
        back_g = []
        for iz in range(nz + 1):
            tz = iz / float(nz)
            z = z0 + tz * (z1 - z0)
            xa = x0_fn(tz)
            xb = x1_fn(tz)
            rf, rb = [], []
            for ix in range(nx + 1):
                tx = ix / float(nx)
                x = 0.0 if (merge_center and ix == 0) else (xa + tx * (xb - xa))
                # Slight forward crown at middle of bar; tuck cleanly rearward at outer corner to blend into fender!
                crown = -0.004 * math.sin(math.pi * tz)
                outer_tuck = 0.014 * (max(0.0, (tx - 0.78) / 0.22) ** 2) if tuck_outer else 0.0
                yf = nose_y(x, z) + y_bias + crown + outer_tuck
                rf.append(bm.verts.new((x, yf, z)))
                rb.append(bm.verts.new((x, yf + depth, z)))
            front_g.append(rf)
            back_g.append(rb)

        for iz in range(nz):
            for ix in range(nx):
                f1 = bm.faces.new((front_g[iz][ix], front_g[iz][ix + 1], front_g[iz + 1][ix + 1], front_g[iz + 1][ix]))
                f1.material_index = mat_idx
                f2 = bm.faces.new((back_g[iz][ix + 1], back_g[iz][ix], back_g[iz + 1][ix], back_g[iz + 1][ix + 1]))
                f2.material_index = mat_idx
        for ix in range(nx):
            ft = bm.faces.new((front_g[-1][ix], front_g[-1][ix + 1], back_g[-1][ix + 1], back_g[-1][ix]))
            ft.material_index = mat_idx
            fb = bm.faces.new((back_g[0][ix], back_g[0][ix + 1], front_g[0][ix + 1], front_g[0][ix]))
            fb.material_index = mat_idx
        for iz in range(nz):
            fo = bm.faces.new((front_g[iz][-1], back_g[iz][-1], back_g[iz + 1][-1], front_g[iz + 1][-1]))
            fo.material_index = mat_idx
            if not merge_center:
                fi = bm.faces.new((back_g[iz][0], front_g[iz][0], front_g[iz + 1][0], back_g[iz + 1][0]))
                fi.material_index = mat_idx

    # 1. Upper Nose Brow Lip (tucks cleanly into rounded front fender corners -> zero overhanging shelf!)
    add_curved_bar(
        x0_fn=lambda tz: 0.0,
        x1_fn=lambda tz: S.eval_side_x(C.Y_NOSE, C.FRONT_STRIP_Z1 + tz * 0.032, arch_flare=False) - 0.012,
        z0=C.FRONT_STRIP_Z1, z1=0.506, nx=16, nz=3, depth=0.075, y_bias=0.000, mat_idx=0, merge_center=True, tuck_outer=True,
    )

    # 2. Mid-Bumper Orange Bridge (tucks seamlessly into front fender cheek)
    add_curved_bar(
        x0_fn=lambda tz: 0.0,
        x1_fn=lambda tz: S.eval_side_x(C.Y_NOSE, C.FRONT_INTAKE_Z1 + tz * (C.FRONT_STRIP_Z0 - C.FRONT_INTAKE_Z1), arch_flare=False) - 0.010,
        z0=C.FRONT_INTAKE_Z1, z1=C.FRONT_STRIP_Z0, nx=16, nz=3, depth=0.095, y_bias=0.000, mat_idx=0, merge_center=True, tuck_outer=True,
    )

    # 3. Slimmer Angled Orange Intake Divider Pillar (crisp tapered sports bumper divider!)
    add_curved_bar(
        x0_fn=lambda tz: C.FRONT_CENTER_W0 + tz * (C.FRONT_CENTER_W1 - C.FRONT_CENTER_W0),
        x1_fn=lambda tz: (C.FRONT_CENTER_W0 + 0.072) + tz * ((C.FRONT_CENTER_W1 + 0.068) - (C.FRONT_CENTER_W0 + 0.072)),
        z0=C.FRONT_INTAKE_Z0 - 0.012, z1=C.FRONT_INTAKE_Z1 + 0.008, nx=3, nz=6, depth=0.115, y_bias=0.000, mat_idx=0, merge_center=False,
    )

    # 4. Outer Bumper Side Cheek (tucks seamlessly into front fender lower flank!)
    add_curved_bar(
        x0_fn=lambda tz: C.FRONT_SIDE_X1 - 0.025 * (1.0 - tz),
        x1_fn=lambda tz: S.eval_side_x(C.Y_NOSE, C.FRONT_INTAKE_Z0 + tz * (C.FRONT_INTAKE_Z1 - C.FRONT_INTAKE_Z0), arch_flare=False) - 0.009,
        z0=C.FRONT_INTAKE_Z0 - 0.014, z1=C.FRONT_INTAKE_Z1 + 0.008, nx=4, nz=6, depth=0.145, y_bias=0.004, mat_idx=0, merge_center=False, tuck_outer=True,
    )

    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bme = bpy.data.meshes.new("Body_FrontBumper")
    bm.to_mesh(bme)
    bm.free()
    bobj = bpy.data.objects.new("Body_FrontBumper", bme)
    col.objects.link(bobj)
    bobj.data.materials.append(mats["paint"])
    bme.polygons.foreach_set("use_smooth", [True] * len(bme.polygons))
    bv = bobj.modifiers.new("Bevel", "BEVEL")
    bv.width = 0.008
    bv.segments = 3
    bv.limit_method = "ANGLE"
    bv.angle_limit = math.radians(30.0)
    bv.use_clamp_overlap = True
    if mirror:
        m = bobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
    created.append(bobj)

    # =========================================================================
    # 4B. NARROW DARK FULL-WIDTH FRONT LIGHT STRIP + DUAL WHITE LED RUNNING LIGHTS
    # =========================================================================
    sbm = bmesh.new()
    # Gloss-black recessed full-width strip housing spanning Z = 0.405 .. 0.478 across full nose width
    nx_s = 16
    x_strip_max = S.eval_side_x(C.Y_NOSE, 0.44, arch_flare=False) - 0.004
    f_top, f_bot, b_top, b_bot = [], [], [], []
    for ix in range(nx_s + 1):
        x = 0.0 if ix == 0 else x_strip_max * (ix / float(nx_s))
        y_t = nose_y(x, C.FRONT_STRIP_Z1) + 0.012
        y_b = nose_y(x, C.FRONT_STRIP_Z0) + 0.012
        f_top.append(sbm.verts.new((x, y_t, C.FRONT_STRIP_Z1 + 0.002)))
        f_bot.append(sbm.verts.new((x, y_b, C.FRONT_STRIP_Z0 - 0.002)))
        b_top.append(sbm.verts.new((x, y_t + 0.065, C.FRONT_STRIP_Z1 + 0.002)))
        b_bot.append(sbm.verts.new((x, y_b + 0.065, C.FRONT_STRIP_Z0 - 0.002)))
    for ix in range(nx_s):
        sbm.faces.new((f_bot[ix], f_bot[ix + 1], f_top[ix + 1], f_top[ix]))
        sbm.faces.new((f_top[ix], f_top[ix + 1], b_top[ix + 1], b_top[ix]))
        sbm.faces.new((b_bot[ix], b_bot[ix + 1], f_bot[ix + 1], f_bot[ix]))
    sbm.faces.new((f_bot[-1], b_bot[-1], b_top[-1], f_top[-1]))
    bmesh.ops.recalc_face_normals(sbm, faces=sbm.faces)

    sme = bpy.data.meshes.new("Front_LightStrip")
    sbm.to_mesh(sme)
    sbm.free()
    sobj = bpy.data.objects.new("Front_LightStrip", sme)
    col.objects.link(sobj)
    sobj.data.materials.append(mats["gloss_black"])
    sme.polygons.foreach_set("use_smooth", [True] * len(sme.polygons))
    if mirror:
        m = sobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
    created.append(sobj)

    # Dual Thin Horizontal White LED Running Light Bars at outer ends (X = 0.56 .. 0.85)
    lbm = bmesh.new()
    for z_led in (0.427, 0.456):
        x0, x1 = 0.565, x_strip_max - 0.012
        hh = 0.0052
        xs = [x0 + (x1 - x0) * (k / 10.0) for k in range(11)]
        l_rings = []
        for x in xs:
            ys = nose_y(x, z_led)
            yf = ys + 0.006
            yb = ys + 0.016
            pts = [
                (x, yf, z_led + hh),
                (x, yf, z_led - hh),
                (x, yb, z_led - hh),
                (x, yb, z_led + hh),
            ]
            l_rings.append([lbm.verts.new(p) for p in pts])
        for i in range(len(l_rings) - 1):
            for j in range(4):
                jn = (j + 1) % 4
                lbm.faces.new((l_rings[i][j], l_rings[i + 1][j], l_rings[i + 1][jn], l_rings[i][jn]))
        lbm.faces.new(l_rings[0][::-1])
        lbm.faces.new(l_rings[-1])
    bmesh.ops.recalc_face_normals(lbm, faces=lbm.faces)
    lme = bpy.data.meshes.new("Front_WhiteLEDs")
    lbm.to_mesh(lme)
    lbm.free()
    lobj = bpy.data.objects.new("Front_WhiteLEDs", lme)
    col.objects.link(lobj)
    lobj.data.materials.append(mats["led_white"])
    if mirror:
        m = lobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
    created.append(lobj)

    # =========================================================================
    # 4C. DEEP RECESSED FRONT INTAKE CAVITY & HORIZONTAL RADIATOR SLATS
    # =========================================================================
    ibm = bmesh.new()
    # Dark backing bulkhead behind central & side intakes (recessed 115 mm into nose)
    n_bx = 12
    z_i0, z_i1 = C.FRONT_INTAKE_Z0 - 0.010, C.FRONT_INTAKE_Z1 + 0.015
    x_i_max = S.eval_side_x(C.Y_NOSE, 0.25, arch_flare=False) - 0.015
    r_lo, r_hi = [], []
    for ix in range(n_bx + 1):
        x = 0.0 if ix == 0 else x_i_max * (ix / float(n_bx))
        yb = nose_y(x, 0.25) + 0.115
        r_lo.append(ibm.verts.new((x, yb, z_i0)))
        r_hi.append(ibm.verts.new((x, yb, z_i1)))
    for ix in range(n_bx):
        ibm.faces.new((r_lo[ix], r_lo[ix + 1], r_hi[ix + 1], r_hi[ix]))

    # Fine dark horizontal radiator slats recessed 52 mm inside central & side openings
    for s_idx in range(6):
        z_sl = C.FRONT_INTAKE_Z0 + 0.018 + (s_idx / 5.0) * (C.FRONT_INTAKE_Z1 - C.FRONT_INTAKE_Z0 - 0.036)
        xs = [x_i_max * (k / 12.0) for k in range(13)]
        sr = []
        for x in xs:
            ys = nose_y(x, z_sl)
            pts = [
                (x, ys + 0.055, z_sl + 0.0035),
                (x, ys + 0.055, z_sl - 0.0035),
                (x, ys + 0.112, z_sl - 0.0035),
                (x, ys + 0.112, z_sl + 0.0035),
            ]
            sr.append([ibm.verts.new(p) for p in pts])
        for i in range(len(sr) - 1):
            for j in range(4):
                jn = (j + 1) % 4
                ibm.faces.new((sr[i][j], sr[i + 1][j], sr[i + 1][jn], sr[i][jn]))
        ibm.faces.new(sr[-1])

    bmesh.ops.recalc_face_normals(ibm, faces=ibm.faces)
    ime = bpy.data.meshes.new("Front_IntakeCore")
    ibm.to_mesh(ime)
    ibm.free()
    iobj = bpy.data.objects.new("Front_IntakeCore", ime)
    col.objects.link(iobj)
    iobj.data.materials.append(mats["cavity"])
    if mirror:
        m = iobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
    created.append(iobj)

    # =========================================================================
    # 4D. PROUD WRAPAROUND SATIN-BLACK FRONT LIP / SPLITTER (matches 01_front_34, 03_side, 04_front!)
    # =========================================================================
    pbm = bmesh.new()
    n_lip = 18
    x_lip_max = S.eval_side_x(C.Y_NOSE, 0.14, arch_flare=False) + 0.032
    lip_rings = []
    for ix in range(n_lip + 1):
        t = ix / float(n_lip)
        x = 0.0 if ix == 0 else x_lip_max * t
        # Proud forward splitter overhang (48 mm at center, wrapping crisply around outer corners!)
        yf = nose_y(min(x, 0.85), 0.125) - 0.048 * (1.0 - 0.25 * (t ** 2))
        yb = yf + 0.30
        z0 = 0.098
        z1 = 0.138
        pts = [
            (x, yf, z0 + 0.005),
            (x, yf + 0.008, z1),
            (x, yb, z1 + 0.006),
            (x, yb, z0),
            (x, yf + 0.014, z0),
        ]
        lip_rings.append([pbm.verts.new(p) for p in pts])

    for i in range(n_lip):
        for j in range(5):
            jn = (j + 1) % 5
            pbm.faces.new((lip_rings[i][j], lip_rings[i + 1][j], lip_rings[i + 1][jn], lip_rings[i][jn]))
    pbm.faces.new(lip_rings[-1])
    bmesh.ops.recalc_face_normals(pbm, faces=pbm.faces)

    pme = bpy.data.meshes.new("Aero_FrontLip")
    pbm.to_mesh(pme)
    pbm.free()
    pobj = bpy.data.objects.new("Aero_FrontLip", pme)
    col.objects.link(pobj)
    pobj.data.materials.append(mats["trim"])
    pme.polygons.foreach_set("use_smooth", [True] * len(pme.polygons))
    bv = pobj.modifiers.new("Bevel", "BEVEL")
    bv.width = 0.004
    bv.segments = 2
    bv.limit_method = "ANGLE"
    bv.angle_limit = math.radians(32.0)
    bv.use_clamp_overlap = True
    if mirror:
        m = pobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
    created.append(pobj)

    return created
