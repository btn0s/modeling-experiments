"""Stage 1: Complete vehicle proportion blockout built from the master continuous surface.

Used to verify overall silhouette, stance, wheel placement, wheelbase, overhangs,
body width, hood length, cabin proportions, roofline, louvers, and wing before
developing detailed region topology.
"""

import math
import bpy
import bmesh
from mathutils import Vector
from . import config as C
from . import surface as S
from .studio import get_or_create_collection


def _make_mesh_obj(name, bm, col, mat=None, mirror=False, subdiv=0, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    col.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if mirror:
        m = obj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
        m.merge_threshold = 0.002
    if subdiv > 0:
        sd = obj.modifiers.new("Subsurf", "SUBSURF")
        sd.levels = subdiv
        sd.render_levels = subdiv
    return obj


def build_body_blockout(col, mats):
    """Build smooth continuous lower body envelope + greenhouse from master surface."""
    # Lower body shell (right half, X >= 0, mirrored)
    bm = bmesh.new()
    y_stations = [
        -2.15, -2.04, -1.88, -1.68, -1.48, -1.27, -1.04, -0.82,
        -0.55, -0.20, 0.15, 0.50, 0.85, 1.12, 1.38, 1.64, 1.88, 2.04, 2.15
    ]
    n_side = 8   # bottom to shoulder
    n_top = 6    # shoulder to centerline

    rings = []
    for y in y_stations:
        ring = []
        # Bottom centerline (0, y, z_bot) -> bottom outer edge
        p = S.eval_lower_body_params(y)
        # Apply nose/tail plan curvature at front & rear ends
        def adjust_y(x, z):
            if y < -1.85:
                w = S.smoothstep(-1.85, C.Y_NOSE, y)
                return y + w * (S.body_y_cap_offset(C.Y_NOSE, x, z, is_rear=False) - C.Y_NOSE)
            elif y > 1.85:
                w = S.smoothstep(1.85, C.Y_TAIL, y)
                return y + w * (S.body_y_cap_offset(C.Y_TAIL, x, z, is_rear=True) - C.Y_TAIL)
            return y

        # Bottom flat centerline -> rocker
        for k in range(3):
            f = k / 3.0
            x = f * (p["x_bot"] - 0.02)
            z = p["z_bot"]
            ring.append(bm.verts.new((x, adjust_y(x, z), z)))

        # Side flank bottom -> shoulder
        for k in range(n_side + 1):
            v = k / float(n_side)
            x, z = S.eval_side_profile(y, v)
            ring.append(bm.verts.new((x, adjust_y(x, z), z)))

        # Top deck shoulder -> centerline
        for k in range(1, n_top + 1):
            s = 1.0 - k / float(n_top)
            x, z = S.eval_top_deck(y, s)
            if k == n_top:
                x = 0.0
            ring.append(bm.verts.new((x, adjust_y(x, z), z)))
        rings.append(ring)

    # Loft quads
    n_ring = len(rings[0])
    for i in range(len(rings) - 1):
        for j in range(n_ring - 1):
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]))

    # Cap front & rear ends cleanly (leaving X=0 open so Mirror merges into a closed solid)
    def cap_end(ring, reverse=False):
        m = len(ring)
        z0, z1 = ring[0].co.z, ring[-1].co.z
        y0, y1 = ring[0].co.y, ring[-1].co.y
        # Create a matching column of centerline verts on X=0 (skip first and last which are already on X=0)
        mid_z = 0.5 * (z0 + z1)
        mid_y = 0.5 * (y0 + y1)
        cv = bm.verts.new((0.0, mid_y, mid_z))
        for j in range(m - 1):
            a, b = ring[j], ring[j + 1]
            # Avoid zero-area if a or b coincides with cv
            verts = (a, b, cv) if not reverse else (b, a, cv)
            try:
                bm.faces.new(verts)
            except ValueError:
                pass

    cap_end(rings[0], reverse=False)
    cap_end(rings[-1], reverse=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    body_obj = _make_mesh_obj("BLK_LowerBody", bm, col, mats["paint"], mirror=True, subdiv=1)

    # Boolean wheel-well cutouts for blockout stance verification
    cut_col = get_or_create_collection("Blockout_Cutters")
    rot_y90 = Vector((0, 0, 1)).rotation_difference(Vector((1, 0, 0))).to_matrix()
    for wname, wy, wz, wr in [
        ("Cut_FrontArch", C.Y_FRONT_AXLE, C.ARCH_FRONT_Z, C.ARCH_FRONT_RADIUS),
        ("Cut_RearArch", C.Y_REAR_AXLE, C.ARCH_REAR_Z, C.ARCH_REAR_RADIUS),
    ]:
        cbm = bmesh.new()
        bmesh.ops.create_cone(
            cbm, cap_ends=True, cap_tris=False, segments=48,
            radius1=wr, radius2=wr, depth=0.65,
        )
        bmesh.ops.rotate(cbm, verts=cbm.verts, cent=(0, 0, 0), matrix=rot_y90)
        bmesh.ops.translate(cbm, verts=cbm.verts, vec=(0.82, wy, wz))
        bmesh.ops.recalc_face_normals(cbm, faces=cbm.faces)
        cobj = _make_mesh_obj(wname, cbm, cut_col, mirror=True, smooth=False)
        cobj.display_type = "WIRE"
        cobj.hide_render = True
        cobj.hide_viewport = True
        bm_mod = body_obj.modifiers.new(f"Bool_{wname}", "BOOLEAN")
        bm_mod.operation = "DIFFERENCE"
        bm_mod.solver = "FLOAT"
        bm_mod.object = cobj

    # Greenhouse & fastback sail panels blockout
    gbm = bmesh.new()
    gy_stations = [-0.66, -0.48, -0.22, 0.06, 0.30, 0.56, 0.85, 1.18, 1.52, 1.82, 2.00]
    g_rings = []
    for y in gy_stations:
        ring = []
        # Side glass/pillar from base to roof rail (5 steps)
        for k in range(5):
            v = k / 4.0
            x, z = S.eval_greenhouse_side(y, v)
            ring.append(gbm.verts.new((x, y, z)))
        # Roof cap from rail to centerline (4 steps)
        for k in range(1, 5):
            s = 1.0 - k / 4.0
            x, z = S.eval_roof_cap(y, s)
            if k == 4:
                x = 0.0
            ring.append(gbm.verts.new((x, y, z)))
        g_rings.append(ring)

    for i in range(len(g_rings) - 1):
        for j in range(len(g_rings[0]) - 1):
            gbm.faces.new((g_rings[i][j], g_rings[i + 1][j], g_rings[i + 1][j + 1], g_rings[i][j + 1]))
    bmesh.ops.recalc_face_normals(gbm, faces=gbm.faces)
    gh_obj = _make_mesh_obj("BLK_Greenhouse", gbm, col, mats["glass"], mirror=True, subdiv=1)

    return body_obj, gh_obj


def build_wheels_blockout(col, mats):
    """Build placeholder tires + dark multi-spoke rims at exact stance coordinates."""
    objs = []
    for label, wy, rad, width, outer_x, rim_r in [
        ("Front", C.Y_FRONT_AXLE, C.WHEEL_FRONT_RADIUS, C.WHEEL_FRONT_WIDTH, C.WHEEL_FRONT_OUTER_X, C.RIM_FRONT_RADIUS),
        ("Rear", C.Y_REAR_AXLE, C.WHEEL_REAR_RADIUS, C.WHEEL_REAR_WIDTH, C.WHEEL_REAR_OUTER_X, C.RIM_REAR_RADIUS),
    ]:
        cx = outer_x - width * 0.5
        # Tire
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=48,
            radius1=rad, radius2=rad, depth=width,
        )
        t_obj = _make_mesh_obj(f"BLK_Tire_{label}", bm, col, mats["tire"], mirror=True, smooth=True)
        t_obj.location = (cx, wy, rad)
        t_obj.rotation_euler = (0.0, math.radians(90.0), 0.0)
        # Apply rot/loc into mesh before mirror? Better: transform mesh verts so mirror works at X=0!
        bpy.context.view_layer.update()
        # Recreate with baked transform around origin for clean X mirror
        t_obj.location = (0, 0, 0)
        t_obj.rotation_euler = (0, 0, 0)
        bm2 = bmesh.new()
        bm2.from_mesh(t_obj.data)
        bmesh.ops.rotate(bm2, verts=bm2.verts, cent=(0, 0, 0), matrix=Vector((0, 0, 1)).rotation_difference(Vector((1, 0, 0))).to_matrix())
        bmesh.ops.translate(bm2, verts=bm2.verts, vec=(cx, wy, rad))
        bm2.normal_update()
        bm2.to_mesh(t_obj.data)
        bm2.free()
        objs.append(t_obj)

        # Rim face
        rbm = bmesh.new()
        bmesh.ops.create_cone(
            rbm, cap_ends=True, cap_tris=False, segments=40,
            radius1=rim_r, radius2=rim_r, depth=width + 0.012,
        )
        bmesh.ops.rotate(rbm, verts=rbm.verts, cent=(0, 0, 0), matrix=Vector((0, 0, 1)).rotation_difference(Vector((1, 0, 0))).to_matrix())
        bmesh.ops.translate(rbm, verts=rbm.verts, vec=(cx, wy, rad))
        r_obj = _make_mesh_obj(f"BLK_Rim_{label}", rbm, col, mats["rim"], mirror=True, smooth=True)
        objs.append(r_obj)
    return objs


def build_aero_and_openings_blockout(col, mats):
    """Build blockout rear wing, pylons, louvers, front lip, front/rear openings, and mirrors."""
    objs = []

    # 1. Rear Wing blade (thin cambered airfoil spanning X in [0, WING_HALF_SPAN])
    bm = bmesh.new()
    n_span = 8
    xs = [C.WING_HALF_SPAN * (i / float(n_span)) for i in range(n_span + 1)]
    rings = []
    for x in xs:
        # Slight upward curve/taper toward tips? Reference wing is very flat and crisp
        y0, y1 = C.WING_Y_LE, C.WING_Y_TE
        z0, z1 = C.WING_Z_LE, C.WING_Z_TE
        t = 0.022
        pts = [
            (x, y0, z0),
            (x, y0 + 0.35 * (y1 - y0), z0 + 0.30 * (z1 - z0) + t * 0.55),
            (x, y1, z1 + 0.005),
            (x, y1, z1 - 0.006),
            (x, y0 + 0.40 * (y1 - y0), z0 + 0.32 * (z1 - z0) - t * 0.45),
        ]
        rings.append([bm.verts.new(p) for p in pts])
    for i in range(len(rings) - 1):
        for j in range(len(rings[0])):
            jn = (j + 1) % len(rings[0])
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    objs.append(_make_mesh_obj("BLK_WingBlade", bm, col, mats["trim"], mirror=True))

    # Endplates
    ep = bmesh.new()
    ep_pts = [
        (C.WING_HALF_SPAN, C.WING_Y_LE - 0.03, C.WING_Z_LE - 0.055),
        (C.WING_HALF_SPAN, C.WING_Y_TE + 0.02, C.WING_Z_TE - 0.030),
        (C.WING_HALF_SPAN, C.WING_Y_TE + 0.02, C.WING_Z_TE + 0.022),
        (C.WING_HALF_SPAN, C.WING_Y_LE - 0.01, C.WING_Z_LE + 0.018),
    ]
    f0 = ep.faces.new([ep.verts.new(p) for p in ep_pts])
    bmesh.ops.solidify(ep, geom=[f0], thickness=0.014)
    bmesh.ops.recalc_face_normals(ep, faces=ep.faces)
    objs.append(_make_mesh_obj("BLK_WingEndplate", ep, col, mats["trim"], mirror=True, smooth=False))

    # Wing pylons (2 swept supports)
    py = bmesh.new()
    px = C.WING_PYLON_X
    py_pts = [
        (px, 1.72, 0.94),
        (px, 1.92, 0.93),
        (px, 2.15, C.WING_Z_TE - 0.015),
        (px, 1.98, C.WING_Z_LE + 0.005),
    ]
    fp = py.faces.new([py.verts.new(p) for p in py_pts])
    bmesh.ops.solidify(py, geom=[fp], thickness=0.032)
    bmesh.ops.recalc_face_normals(py, faces=py.faces)
    objs.append(_make_mesh_obj("BLK_WingPylon", py, col, mats["trim"], mirror=True, smooth=False))

    # 2. Rear louver bay blockout (7 slats)
    lbm = bmesh.new()
    for i in range(C.LOUVER_COUNT):
        f = i / float(C.LOUVER_COUNT - 1)
        y_a = C.LOUVER_Y0 + f * (C.LOUVER_Y1 - C.LOUVER_Y0)
        y_b = y_a + 0.11
        w = C.LOUVER_HALF_W_TOP + f * (C.LOUVER_HALF_W_BOT - C.LOUVER_HALF_W_TOP)
        za = S.eval_greenhouse_params(y_a)["z_ctr"] + 0.006
        zb = S.eval_greenhouse_params(y_b)["z_ctr"] - 0.010
        v0 = lbm.verts.new((0.0, y_a, za))
        v1 = lbm.verts.new((w, y_a, za - 0.015))
        v2 = lbm.verts.new((w, y_b, zb - 0.015))
        v3 = lbm.verts.new((0.0, y_b, zb))
        face = lbm.faces.new((v0, v1, v2, v3))
        bmesh.ops.solidify(lbm, geom=[face], thickness=0.012)
    bmesh.ops.recalc_face_normals(lbm, faces=lbm.faces)
    objs.append(_make_mesh_obj("BLK_Louvers", lbm, col, mats["trim"], mirror=True, smooth=False))

    # 3. Front lip & dark front strip + rear grille + rear diffuser blockouts (just to verify silhouette/placement)
    def add_box(name, x0, x1, y0, y1, z0, z1, mat):
        bb = bmesh.new()
        bmesh.ops.create_cube(bb, size=1.0)
        for v in bb.verts:
            v.co.x = x0 if v.co.x < 0 else x1
            v.co.y = y0 if v.co.y < 0 else y1
            v.co.z = z0 if v.co.z < 0 else z1
        return _make_mesh_obj(name, bb, col, mat, mirror=True, smooth=False)

    objs.append(add_box("BLK_FrontLip", 0.0, 0.87, -2.17, -1.96, C.Z_FRONT_LIP, 0.140, mats["trim"]))
    objs.append(add_box("BLK_FrontStrip", 0.0, 0.86, -2.16, -2.02, C.FRONT_STRIP_Z0, C.FRONT_STRIP_Z1, mats["gloss_black"]))
    objs.append(add_box("BLK_FrontIntake", 0.0, 0.43, -2.16, -2.00, C.FRONT_INTAKE_Z0, C.FRONT_INTAKE_Z1, mats["cavity"]))
    objs.append(add_box("BLK_RearGrille", 0.0, C.REAR_GRILLE_HALF_W, 2.00, 2.155, C.REAR_GRILLE_Z0, C.REAR_GRILLE_Z1, mats["cavity"]))
    objs.append(add_box("BLK_RearDiffuser", 0.0, C.REAR_DIFFUSER_HALF_W, 1.92, 2.13, C.REAR_DIFFUSER_Z0, C.REAR_DIFFUSER_Z1, mats["trim"]))

    # 4. Compact side mirrors
    mbm = bmesh.new()
    bmesh.ops.create_uvsphere(mbm, u_segments=16, v_segments=10, radius=1.0)
    for v in mbm.verts:
        v.co.x = 0.99 + v.co.x * 0.095
        v.co.y = -0.52 + v.co.y * 0.065
        v.co.z = 0.92 + v.co.z * 0.042
    objs.append(_make_mesh_obj("BLK_Mirror", mbm, col, mats["paint"], mirror=True))

    return objs


def build_all_blockout(mats):
    col = get_or_create_collection("Car_Blockout")
    build_body_blockout(col, mats)
    build_wheels_blockout(col, mats)
    build_aero_and_openings_blockout(col, mats)
    return col
