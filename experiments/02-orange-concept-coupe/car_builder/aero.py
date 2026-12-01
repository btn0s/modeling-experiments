"""Sculpted Rear Wing — Extreme Micro-Detail Edition (Zones 3 & 8):
- Fuller 34 mm cambered GT airfoil blade with crisp beveled trailing edge
- Taller, smoothly rounded-trapezoidal motorsport endplates (10-point curved silhouette!)
- Sleeker ~130 mm chord swept pylons anchored cleanly onto the rear louver bay rails!
"""

import math
import bpy
import bmesh
from . import config as C


def _airfoil_section(chord, thick, n_pts=10):
    """Return closed inverted-camber GT wing airfoil (y_local, z_local) in [0..chord]."""
    pts = []
    for i in range(n_pts + 1):
        t = i / float(n_pts)
        xc = 0.5 * (1.0 - math.cos(math.pi * t))
        yt = thick * (1.45 * math.sqrt(max(0.0, xc)) - 0.62 * xc - 0.80 * xc**2 + 0.14 * xc**3)
        camber = -0.014 * math.sin(math.pi * xc)
        pts.append((xc * chord, camber + yt * 0.44))
    for i in range(n_pts - 1, 0, -1):
        t = i / float(n_pts)
        xc = 0.5 * (1.0 - math.cos(math.pi * t))
        yt = thick * (1.45 * math.sqrt(max(0.0, xc)) - 0.62 * xc - 0.80 * xc**2 + 0.14 * xc**3)
        camber = -0.014 * math.sin(math.pi * xc)
        pts.append((xc * chord, camber - yt * 0.56))
    return pts


def build_rear_wing(col, mats, mirror=True):
    objs = {}

    # 1. Fuller 34 mm Cambered Airfoil Blade (bolder read in Front & Rear 3/4 Zones 3 & 8!)
    bm = bmesh.new()
    chord = C.WING_Y_TE - C.WING_Y_LE
    aoa = math.atan2(C.WING_Z_TE - C.WING_Z_LE, chord)
    ca, sa = math.cos(aoa), math.sin(aoa)
    sec = _airfoil_section(chord=chord, thick=0.034, n_pts=8)
    n_sec = len(sec)

    n_span = 12
    rings = []
    for i in range(n_span + 1):
        t = i / float(n_span)
        x = 0.0 if i == 0 else C.WING_HALF_SPAN * t
        y_sweep = 0.010 * (t ** 2)
        z_dihedral = 0.004 * (t ** 2)
        ring = []
        for yl, zl in sec:
            yr = C.WING_Y_LE + y_sweep + yl * ca - zl * sa
            zr = C.WING_Z_LE + z_dihedral + yl * sa + zl * ca
            ring.append(bm.verts.new((x, yr, zr)))
        rings.append(ring)

    for i in range(n_span):
        for j in range(n_sec):
            jn = (j + 1) % n_sec
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    wme = bpy.data.meshes.new("Aero_WingBlade")
    bm.to_mesh(wme)
    bm.free()
    wobj = bpy.data.objects.new("Aero_WingBlade", wme)
    col.objects.link(wobj)
    wobj.data.materials.append(mats["trim"])
    wme.polygons.foreach_set("use_smooth", [True] * len(wme.polygons))
    if mirror:
        m = wobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
        m.use_clip = True
        m.use_mirror_merge = True
    objs["blade"] = wobj

    # 2. Deep Downward-Hanging Swept-Trapezoidal Motorsport Endplates (Zones 3 & 8: ~2x deeper lower drop!)
    ebm = bmesh.new()
    x_ep = C.WING_HALF_SPAN - 0.014
    ep_thick = 0.018
    ep_yz = [
        (C.WING_Y_LE - 0.040, C.WING_Z_LE - 0.072),  # deep rounded lower-front nose
        (C.WING_Y_LE + 0.032, C.WING_Z_LE - 0.138),  # deep downward-hanging motorsport trapezoid corner!
        (C.WING_Y_LE + 0.155, C.WING_Z_LE - 0.128),  # angled lower sweep
        (C.WING_Y_TE - 0.050, C.WING_Z_TE - 0.088),  # rising rear under-cut
        (C.WING_Y_TE + 0.026, C.WING_Z_TE - 0.056),  # lower-rear corner
        (C.WING_Y_TE + 0.036, C.WING_Z_TE + 0.008),  # rear vertical edge
        (C.WING_Y_TE + 0.026, C.WING_Z_TE + 0.032),  # rounded upper-rear corner
        (C.WING_Y_LE + 0.045, C.WING_Z_LE + 0.036),  # upper crown
        (C.WING_Y_LE - 0.022, C.WING_Z_LE + 0.028),  # rounded upper-front corner
        (C.WING_Y_LE - 0.044, C.WING_Z_LE - 0.016),  # smooth leading curve
    ]
    v_in = [ebm.verts.new((x_ep, y, z)) for y, z in ep_yz]
    v_out = [ebm.verts.new((x_ep + ep_thick, y, z)) for y, z in ep_yz]
    ebm.faces.new(v_in[::-1])
    ebm.faces.new(v_out)
    n_e = len(ep_yz)
    for i in range(n_e):
        inext = (i + 1) % n_e
        ebm.faces.new((v_in[i], v_in[inext], v_out[inext], v_out[i]))
    bmesh.ops.recalc_face_normals(ebm, faces=ebm.faces)

    eme = bpy.data.meshes.new("Aero_WingEndplate")
    ebm.to_mesh(eme)
    ebm.free()
    eobj = bpy.data.objects.new("Aero_WingEndplate", eme)
    col.objects.link(eobj)
    eobj.data.materials.append(mats["trim"])
    bv = eobj.modifiers.new("Bevel", "BEVEL")
    bv.width = 0.0035
    bv.segments = 2
    bv.limit_method = "ANGLE"
    bv.angle_limit = math.radians(32.0)
    bv.use_clamp_overlap = True
    if mirror:
        m = eobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
    objs["endplate"] = eobj

    # 3. Wider Flat-Sided Swept Blade Pylons (~175 mm chord, top cleanly tucked INSIDE lower airfoil -> ZERO Zone 7 bleed-through!)
    pbm = bmesh.new()
    px = C.WING_PYLON_X - 0.025
    n_pz = 6
    p_rings = []
    for i in range(n_pz + 1):
        t = i / float(n_pz)
        # Top stops strictly at WING_Z_LE - 0.001 (cleanly inside lower skin, NEVER poking through upper wing surface!)
        z = 0.900 + t * ((C.WING_Z_LE - 0.001) - 0.900)
        y_le = 1.71 + (t ** 1.06) * ((C.WING_Y_LE + 0.042) - 1.71)
        y_te = 1.89 + (t ** 1.04) * ((C.WING_Y_TE - 0.145) - 1.89)
        hw = 0.017 - 0.002 * t + 0.008 * max(0.0, 1.0 - t * 4.5)
        pts = [
            (px,             y_le,          z),
            (px + hw,        y_le + 0.026,  z),
            (px + hw * 0.92, y_te - 0.020,  z),
            (px,             y_te,          z),
            (px - hw * 0.92, y_te - 0.020,  z),
            (px - hw,        y_le + 0.026,  z),
        ]
        p_rings.append([pbm.verts.new(p) for p in pts])

    for i in range(n_pz):
        for j in range(6):
            jn = (j + 1) % 6
            pbm.faces.new((p_rings[i][j], p_rings[i + 1][j], p_rings[i + 1][jn], p_rings[i][jn]))
    pbm.faces.new(p_rings[0][::-1])
    pbm.faces.new(p_rings[-1])
    bmesh.ops.recalc_face_normals(pbm, faces=pbm.faces)

    pme = bpy.data.meshes.new("Aero_WingPylon")
    pbm.to_mesh(pme)
    pbm.free()
    pobj = bpy.data.objects.new("Aero_WingPylon", pme)
    col.objects.link(pobj)
    pobj.data.materials.append(mats["trim"])
    pme.polygons.foreach_set("use_smooth", [True] * len(pme.polygons))
    if mirror:
        m = pobj.modifiers.new("Mirror", "MIRROR")
        m.use_axis = (True, False, False)
    objs["pylon"] = pobj

    return objs
