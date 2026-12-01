"""Coherent door panel, rocker sill, satin-black lower side skirt, and underbody pan.

Inherits its exact outer shape from car_builder.surface so highlights flow unbroken
from front fender -> door -> rear quarter with crisp physical panel gaps.
"""

import math
import bpy
import bmesh
from . import config as C
from . import surface as S


def build_door_and_rocker(col, mats, y_front=-0.76, y_rear=0.58, mirror=True):
    """Build coherent SubD door panel + satin-black side skirt + dark underbody belly pan."""
    objs = {}

    # =========================================================================
    # 1. SCULPTED DOOR PANEL (Y from y_front to y_rear, matching fender & quarter shutlines)
    # =========================================================================
    bm = bmesh.new()
    # Match curved rear door shutline with extra dense vertical steps near bottom so Subsurf stays razor-crisp!
    tz_vals = [0.0, 0.04, 0.14, 0.28, 0.44, 0.60, 0.76, 0.90, 1.0]
    ty_vals = [0.0, 0.04, 0.14, 0.28, 0.42, 0.56, 0.70, 0.84, 0.95, 1.0]
    ny = len(ty_vals) - 1
    nz = len(tz_vals) - 1
    n_top = 3  # narrow beltline shoulder wrap into window sill

    # Subtle 2.5 mm panel gap clearance inward from adjacent shutlines
    gap = 0.0025
    grid = []  # [iy][iz]
    for iy, ty in enumerate(ty_vals):
        row = []
        for iz, tz in enumerate(tz_vals):
            # Match curved rear door shutline (leans 40 mm rearward at bottom)
            y_r_curve = (y_rear - gap) + 0.04 * (1.0 - tz) ** 1.5
            y_f_curve = (y_front + gap)
            y = y_f_curve + ty * (y_r_curve - y_f_curve)
            p = S.eval_lower_body_params(y)
            z = p["z_bot"] + tz * (p["z_sh"] - p["z_bot"])
            x = S.eval_side_x(y, z, arch_flare=True)
            row.append(bm.verts.new((x, y, z)))
        # Continue over upper beltline shoulder roll (3 steps inward toward side glass base)
        y_top = (y_front + gap) + ty * ((y_rear - gap) - (y_front + gap))
        p_top = S.eval_lower_body_params(y_top)
        g_top = S.eval_greenhouse_params(y_top)
        for it in range(1, n_top + 1):
            ft = it / float(n_top)
            s_target = min(0.96, g_top["x_base"] / max(0.2, p_top["x_sh"]))
            s = 1.0 - ft * (1.0 - s_target)
            x, z = S.eval_top_deck(y_top, s)
            row.append(bm.verts.new((x, y_top, z)))
        grid.append(row)

    n_col = len(grid[0])
    for iy in range(ny):
        for j in range(n_col - 1):
            f = bm.faces.new((grid[iy][j], grid[iy + 1][j], grid[iy + 1][j + 1], grid[iy][j + 1]))
            f.material_index = 0

    # Physical 14 mm inward return flanges around front, rear, and bottom door edges for crisp shadow gaps
    def extrude_flange(edge_verts, steps, reverse=False):
        prev = edge_verts
        for dx, dy, dz in steps:
            nxt = [bm.verts.new((v.co.x + dx, v.co.y + dy, v.co.z + dz)) for v in prev]
            for k in range(len(prev) - 1):
                verts = (prev[k], prev[k + 1], nxt[k + 1], nxt[k]) if not reverse else (prev[k + 1], prev[k], nxt[k], nxt[k + 1])
                f = bm.faces.new(verts)
                f.material_index = 0
            prev = nxt

    extrude_flange(grid[0],  [(-0.004, -0.001, 0.0), (-0.016, -0.003, 0.0)], reverse=True)
    extrude_flange(grid[-1], [(-0.004,  0.001, 0.0), (-0.016,  0.003, 0.0)], reverse=False)
    extrude_flange([grid[iy][0] for iy in range(ny + 1)], [(-0.010, 0.0, -0.003), (-0.045, 0.0, -0.006)], reverse=False)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("Body_DoorPanel")
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    door_obj = bpy.data.objects.new("Body_DoorPanel", me)
    col.objects.link(door_obj)
    door_obj.data.materials.append(mats["paint"])
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if mirror:
        m = door_obj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
    sd = door_obj.modifiers.new("Subsurf", "SUBSURF")
    sd.levels = 2
    sd.render_levels = 2
    sd.use_limit_surface = True
    objs["door"] = door_obj

    # =========================================================================
    # 2. DISTINCT SATIN-BLACK SIDE SKIRT / ROCKER BLADE (clearly visible between wheel arches!)
    # =========================================================================
    sbm = bmesh.new()
    y_sk0 = C.Y_FRONT_AXLE + C.ARCH_FRONT_RADIUS - 0.015  # ~ -0.90
    y_sk1 = C.Y_REAR_AXLE - C.ARCH_REAR_RADIUS + 0.015    # ~ +1.01
    n_sk = 14
    sk_rings = []
    for i in range(n_sk + 1):
        y = y_sk0 + (y_sk1 - y_sk0) * (i / float(n_sk))
        p = S.eval_lower_body_params(y)
        x_out = S.eval_side_x(y, p["z_bot"], arch_flare=False)
        z_top = p["z_bot"] + 0.006
        z_bot = 0.108
        pts = [
            (x_out + 0.022, y, z_bot + 0.005),
            (x_out + 0.016, y, z_top - 0.002),
            (x_out - 0.012, y, z_top + 0.010),
            (x_out - 0.160, y, z_top + 0.010),
            (x_out - 0.160, y, z_bot),
            (x_out + 0.008, y, z_bot),
        ]
        sk_rings.append([sbm.verts.new(pt) for pt in pts])

    for i in range(n_sk):
        for j in range(6):
            jn = (j + 1) % 6
            sbm.faces.new((sk_rings[i][j], sk_rings[i + 1][j], sk_rings[i + 1][jn], sk_rings[i][jn]))
    sbm.faces.new(sk_rings[0][::-1])
    sbm.faces.new(sk_rings[-1])
    bmesh.ops.recalc_face_normals(sbm, faces=sbm.faces)

    sme = bpy.data.meshes.new("Trim_SideSkirt")
    sbm.to_mesh(sme)
    sbm.free()
    sobj = bpy.data.objects.new("Trim_SideSkirt", sme)
    col.objects.link(sobj)
    sobj.data.materials.append(mats["trim"])
    sme.polygons.foreach_set("use_smooth", [True] * len(sme.polygons))
    bv = sobj.modifiers.new("Bevel", "BEVEL")
    bv.width = 0.004
    bv.segments = 2
    bv.limit_method = "ANGLE"
    bv.angle_limit = math.radians(35.0)
    bv.use_clamp_overlap = True
    if mirror:
        m = sobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
    objs["skirt"] = sobj

    # =========================================================================
    # 3. FULL UNDERBODY BELLY PAN & WHEEL-WELL INNER BULKHEADS (prevents any light leak!)
    # =========================================================================
    ubm = bmesh.new()
    # Flat dark chassis floor running from behind front splitter (-1.92) to diffuser start (+1.72)
    y_u = [-1.92, -1.65, -0.92, 0.0, 0.98, 1.72]
    x_u = [0.68, 0.50, 0.78, 0.78, 0.52, 0.62]
    z_u = 0.132
    top_row_0 = [ubm.verts.new((0.0, y, z_u)) for y in y_u]
    top_row_1 = [ubm.verts.new((x, y, z_u)) for x, y in zip(x_u, y_u)]
    bot_row_0 = [ubm.verts.new((0.0, y, z_u + 0.045)) for y in y_u]
    bot_row_1 = [ubm.verts.new((x, y, z_u + 0.045)) for x, y in zip(x_u, y_u)]
    for i in range(len(y_u) - 1):
        ubm.faces.new((top_row_0[i], top_row_1[i], top_row_1[i + 1], top_row_0[i + 1]))
        ubm.faces.new((bot_row_0[i + 1], bot_row_1[i + 1], bot_row_1[i], bot_row_0[i]))
        ubm.faces.new((top_row_1[i], bot_row_1[i], bot_row_1[i + 1], top_row_1[i + 1]))
    ubm.faces.new((top_row_0[0], bot_row_0[0], bot_row_1[0], top_row_1[0]))
    ubm.faces.new((top_row_0[-1], top_row_1[-1], bot_row_1[-1], bot_row_0[-1]))
    bmesh.ops.recalc_face_normals(ubm, faces=ubm.faces)

    ume = bpy.data.meshes.new("Chassis_Underbody")
    ubm.to_mesh(ume)
    ubm.free()
    uobj = bpy.data.objects.new("Chassis_Underbody", ume)
    col.objects.link(uobj)
    uobj.data.materials.append(mats["cavity"])
    if mirror:
        m = uobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
    objs["underbody"] = uobj

    return objs
