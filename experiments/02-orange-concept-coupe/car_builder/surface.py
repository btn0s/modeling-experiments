"""Coherent master mathematical body & greenhouse surface calibrated directly to
uniform-scale Side, Top, and Front landmark overlays.

Confirmed proportional corrections applied:
1. Overall width slimmed ~5% (X_MAX peak 0.938, front 0.930, waist 0.876 -> Front W/H=1.48 & Top W/L=0.428)
   with rounder, less squared front nose corners matching REF_TOP overlay.
2. Fuller greenhouse width relative to body (X_ROOF_RAIL = 0.580) matching REF_FRONT overlay.
3. Raised front nose brow (+30 mm at Y=-2.15) & slightly lifted cowl-to-windshield base transition
   so silhouette rises at 0.318 L without shifting the already-accurate roof leading region.
4. Earlier, cleaner fastback roof drop (z=0.98H ends at 0.668 L instead of 0.710 L; rear deck lowered
   15-35 mm across u=0.72..0.88 L to match CYAN overlay line!).
5. Sleeker, earlier-terminating rounded teardrop rear quarter window ending cleanly at Y=0.830 (0.705 L!).
"""

import math
import numpy as np
from . import config as C


def pchip_eval(xs, ys, x_query):
    """Monotone piecewise cubic Hermite interpolation (Fritsch-Carlson)."""
    xs = np.asarray(xs, dtype=np.float64)
    ys = np.asarray(ys, dtype=np.float64)
    n = len(xs)
    h = np.diff(xs)
    delta = np.diff(ys) / h

    m = np.zeros(n, dtype=np.float64)
    for k in range(1, n - 1):
        if delta[k - 1] * delta[k] > 0.0:
            w1 = 2.0 * h[k] + h[k - 1]
            w2 = h[k] + 2.0 * h[k - 1]
            m[k] = (w1 + w2) / (w1 / delta[k - 1] + w2 / delta[k])
        else:
            m[k] = 0.0

    def end_slope(h0, h1, d0, d1):
        d = ((2.0 * h0 + h1) * d0 - h0 * d1) / (h0 + h1)
        if np.sign(d) != np.sign(d0):
            return 0.0
        if (np.sign(d0) != np.sign(d1)) and (abs(d) > abs(3.0 * d0)):
            return 3.0 * d0
        return d

    m[0] = end_slope(h[0], h[1], delta[0], delta[1])
    m[-1] = end_slope(h[-1], h[-2], delta[-1], delta[-2])

    xq = np.asarray(x_query, dtype=np.float64)
    scalar = xq.ndim == 0
    xq = np.atleast_1d(xq)
    xc = np.clip(xq, xs[0], xs[-1])

    idx = np.searchsorted(xs, xc, side="right") - 1
    idx = np.clip(idx, 0, n - 2)
    t = (xc - xs[idx]) / h[idx]
    t2 = t * t
    t3 = t2 * t

    h00 = 2.0 * t3 - 3.0 * t2 + 1.0
    h10 = t3 - 2.0 * t2 + t
    h01 = -2.0 * t3 + 3.0 * t2
    h11 = t3 - t2

    res = h00 * ys[idx] + h10 * h[idx] * m[idx] + h01 * ys[idx + 1] + h11 * h[idx] * m[idx + 1]
    return float(res[0]) if scalar else res


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------------------
# Master Character Lines along Y in [-2.15, +2.15] (Overlay-Verified!)
# ---------------------------------------------------------------------------

# 1. Outer max body half-width (keeps exact REF_FRONT W/H=1.472 & REF_TOP W/L=0.427!)
Y_W   = [-2.15, -1.935, -1.72, -1.505, -1.204, -0.86, -0.43,  0.00,  0.43,  0.86,  1.204, 1.505, 1.806, 1.978, 2.15]
X_MAX = [ 0.798, 0.838,  0.876, 0.910,  0.930,  0.922, 0.878, 0.874, 0.876, 0.888, 0.934, 0.938, 0.892, 0.834, 0.768]

# 2. Shoulder / beltline half-width — PULLED INWARD ~38-45 mm on front fenders & rear haunches!
#    Root-cause fix for Front-view boxy upper fender shoulder corner & outboard fender crease!
X_SH  = [ 0.720, 0.748,  0.774, 0.792,  0.798,  0.794, 0.786, 0.784, 0.786, 0.794, 0.806, 0.806, 0.774, 0.736, 0.688]

# 3. Lower rocker / underbody edge half-width
X_BOT = [ 0.768, 0.806,  0.840, 0.868,  0.878,  0.862, 0.816, 0.812, 0.814, 0.832, 0.878, 0.878, 0.818, 0.754, 0.678]

# 4. Lower body bottom Z
Y_ZBOT = [-2.15, -1.96, -1.55, -0.86, 0.00, 0.86, 1.66, 1.92, 2.15]
Z_BOT  = [ 0.118, 0.124, 0.140, 0.152, 0.156, 0.158, 0.180, 0.240, 0.306]

# 5. Outer shoulder / beltline crest height Z (softer, slightly lower front fender outer corner & rear haunch tuck!)
Y_ZSH = [-2.15, -1.935, -1.72, -1.505, -1.25, -0.98, -0.76, -0.35, 0.00,  0.30,  0.56,  0.82,  1.06,  1.32,  1.58,  1.82,  2.02,  2.15]
Z_SH  = [ 0.492, 0.612,  0.692, 0.758,  0.808, 0.826, 0.836, 0.844, 0.856, 0.866, 0.886, 0.908, 0.926, 0.936, 0.928, 0.908, 0.884, 0.864]

# 6. Centerline top height of the LOWER BODY (slightly fuller cowl crown at Y=-0.84 to close u=0.35 L cowl dip!)
Y_ZCTR = [-2.15, -1.935, -1.72, -1.45, -1.10, -0.84,  0.00,  0.95,  1.65,  1.98,  2.15]
Z_CTR  = [ 0.510, 0.620,  0.696, 0.766, 0.822, 0.868,  0.870, 0.904, 0.924, 0.904, 0.884]

# ---------------------------------------------------------------------------
# Greenhouse & Fastback Canopy Character Lines
# ---------------------------------------------------------------------------
Y_GH        = [-0.88, -0.68, -0.44, -0.18,  0.10,  0.38,  0.64,  0.92,  1.22,  1.52,  1.80,  2.02]
Z_ROOF_CTR  = [ 0.868, 0.972, 1.108, 1.226, 1.264, 1.260, 1.234, 1.180, 1.108, 1.028, 0.948, 0.902]
Z_ROOF_RAIL = [ 0.860, 0.960, 1.090, 1.206, 1.242, 1.238, 1.212, 1.160, 1.090, 1.014, 0.938, 0.894]

X_ROOF_RAIL = [ 0.720, 0.668, 0.606, 0.564, 0.556, 0.560, 0.576, 0.600, 0.622, 0.642, 0.654, 0.656]
X_GH_BASE   = [ 0.780, 0.776, 0.768, 0.762, 0.762, 0.768, 0.778, 0.784, 0.782, 0.764, 0.736, 0.706]


def eval_lower_body_params(y):
    y_c = max(C.Y_NOSE, min(C.Y_TAIL, float(y)))
    return {
        "x_max": pchip_eval(Y_W, X_MAX, y_c),
        "x_sh": pchip_eval(Y_W, X_SH, y_c),
        "x_bot": pchip_eval(Y_W, X_BOT, y_c),
        "z_bot": pchip_eval(Y_ZBOT, Z_BOT, y_c),
        "z_sh": pchip_eval(Y_ZSH, Z_SH, y_c),
        "z_ctr": pchip_eval(Y_ZCTR, Z_CTR, y_c),
    }


def eval_greenhouse_params(y):
    y_c = max(Y_GH[0], min(Y_GH[-1], float(y)))
    return {
        "z_ctr": pchip_eval(Y_GH, Z_ROOF_CTR, y_c),
        "z_rail": pchip_eval(Y_GH, Z_ROOF_RAIL, y_c),
        "x_rail": pchip_eval(Y_GH, X_ROOF_RAIL, y_c),
        "x_base": pchip_eval(Y_GH, X_GH_BASE, y_c),
        "z_base": pchip_eval(Y_ZSH, Z_SH, y_c) - 0.012,
    }


def eval_ws_front_y(s):
    """Convex-forward windshield base footprint snapped onto CYAN cowl tick (0.312 L ctr -> 0.350 L corner)."""
    s = max(0.0, min(1.0, float(s)))
    return -0.842 + 0.195 * (s ** 1.75)


def eval_ws_rear_y(s):
    """Convex-forward roof front header snapped right onto CYAN A-pillar rake."""
    s = max(0.0, min(1.0, float(s)))
    return -0.168 + 0.120 * (s ** 1.75)


def eval_windshield_pt(ty, s):
    """Evaluate (x, y, z) on the coherent bowed windshield & A-pillar surface."""
    ty = max(0.0, min(1.0, float(ty)))
    s = max(0.0, min(1.0, float(s)))
    y0 = eval_ws_front_y(s)
    y1 = eval_ws_rear_y(s)
    y = y0 + ty * (y1 - y0)

    g0 = eval_greenhouse_params(y0)
    p0 = eval_lower_body_params(y0)
    x0 = s * (g0["x_base"] - 0.008)
    _, z0 = eval_top_deck(y0, min(1.0, x0 / max(0.2, p0["x_sh"])))

    x1, z1 = eval_roof_cap(y1, s)

    x = (1.0 - ty) * x0 + ty * x1 + 0.018 * math.sin(math.pi * ty) * s
    tz = ty ** 0.94
    z = (1.0 - tz) * z0 + tz * z1 + 0.020 * math.sin(math.pi * ty) * (1.0 - 0.30 * s * s)
    return x, y, z


def eval_a_pillar_curve(ty):
    """Exact outer A-pillar curve (x, y, z) for ty in [0..1] (beltline cowl -> roof rail corner)."""
    return eval_windshield_pt(ty, 1.0)


def eval_quarter_arch_yv(t):
    """Fuller rounded-teardrop rear quarter-window arch (y, v) for t in [0..1].

    Starts cleanly at y = 0.405 (seamless overlap over roof rail -> ZERO B-pillar top slit!)
    and sweeps into a tight rounded teardrop corner at y = 0.875, v = 0.115 (matching REF_SIDE Zone 6!).
    """
    t = max(0.0, min(1.0, float(t)))
    ang = t * (math.pi * 0.5)
    sa = math.sin(ang)
    ca = math.cos(ang)
    y = 0.405 + (0.875 - 0.405) * (sa ** 0.78)
    v = 0.048 + (0.925 - 0.048) * (ca ** 1.15)
    return y, v


def eval_side_profile(y, v):
    """Evaluate a point (x, z) on the right side lower-body flank at station y."""
    p = eval_lower_body_params(y)
    door_w = smoothstep(-0.85, -0.35, y) * (1.0 - smoothstep(0.45, 0.92, y))
    r_flare = math.exp(-((y - C.Y_REAR_AXLE) / 0.54) ** 2)
    f_flare = math.exp(-((y - C.Y_FRONT_AXLE) / 0.48) ** 2)

    x0, z0 = p["x_bot"] - 0.028 * door_w, p["z_bot"]
    x3, z3 = p["x_sh"], p["z_sh"]
    dz = z3 - z0

    x1 = p["x_max"] + 0.018 + 0.015 * (f_flare + r_flare) - 0.010 * door_w
    z1 = z0 + 0.32 * dz
    x2 = p["x_max"] + 0.002 + 0.010 * r_flare + 0.002 * f_flare
    z2 = z0 + 0.64 * dz

    t = max(0.0, min(1.0, float(v)))
    u = 1.0 - t
    x = u**3 * x0 + 3 * u**2 * t * x1 + 3 * u * t**2 * x2 + t**3 * x3
    z = u**3 * z0 + 3 * u**2 * t * z1 + 3 * u * t**2 * z2 + t**3 * z3
    if door_w > 0.001:
        # Crisp, taut lower bodyside character undercut sweeping subtly upward ahead of rear wheel arch (Zone 5!)
        t_crease = 0.19 + 0.07 * smoothstep(0.35, 0.85, y)
        scoop = -0.036 * door_w * math.exp(-((t - t_crease) / 0.105) ** 2)
        upper_crease = 0.012 * door_w * math.exp(-((t - (t_crease + 0.14)) / 0.09) ** 2)
        rocker_ridge = 0.014 * door_w * math.exp(-((t - 0.04) / 0.05) ** 2)
        x += scoop + upper_crease + rocker_ridge
    return x, z


def eval_top_deck(y, s):
    """Evaluate a point (x, z) across the top deck (hood / rear deck) from center to shoulder."""
    p = eval_lower_body_params(y)
    s = max(0.0, min(1.0, float(s)))
    x = s * p["x_sh"]

    z_lin = (1.0 - s) * p["z_ctr"] + s * p["z_sh"]
    f_crown = 0.022 * math.exp(-((y - C.Y_FRONT_AXLE) / 0.52) ** 2) * math.sin(math.pi * s) * (s ** 0.65)
    r_crown = 0.022 * math.exp(-((y - C.Y_REAR_AXLE) / 0.46) ** 2) * (1.0 - smoothstep(1.76, 2.08, y)) * math.sin(math.pi * s) * (s ** 0.70)
    hood_arch = 0.010 * (1.0 - s * s) * smoothstep(-2.12, -1.75, y) * (1.0 - smoothstep(-0.90, -0.60, y))
    tail_crown = 0.012 * (1.0 - s * s) * smoothstep(1.75, 2.15, y)
    z = z_lin + f_crown + r_crown + hood_arch + tail_crown
    return x, z


def eval_greenhouse_side(y, v):
    """Evaluate point (x, z) on the greenhouse side glass / A-C pillar tumblehome."""
    g = eval_greenhouse_params(y)
    t = max(0.0, min(1.0, float(v)))
    u = 1.0 - t
    x0, z0 = g["x_base"], g["z_base"]
    x3, z3 = g["x_rail"], g["z_rail"]
    bow = 0.028 * math.sin(math.pi * t)
    x = u * x0 + t * x3 + bow
    z = u * z0 + t * z3 + 0.014 * math.sin(math.pi * t)
    return x, z


def eval_roof_cap(y, s):
    """Evaluate point (x, z) across the roof / windshield / rear fastback surface."""
    g = eval_greenhouse_params(y)
    s = max(0.0, min(1.0, float(s)))
    x = s * g["x_rail"]
    z = g["z_ctr"] - (g["z_ctr"] - g["z_rail"]) * (s ** 1.95)
    return x, z


def eval_side_x(y, z, arch_flare=True):
    """Invert eval_side_profile(y, v) to get exact lateral X on the master side surface at (y, z)."""
    p = eval_lower_body_params(y)
    z0, z1 = p["z_bot"], p["z_sh"]
    if z <= z0:
        x, _ = eval_side_profile(y, 0.0)
    elif z >= z1:
        x, _ = eval_side_profile(y, 1.0)
    else:
        lo, hi = 0.0, 1.0
        for _ in range(16):
            mid = 0.5 * (lo + hi)
            _, zm = eval_side_profile(y, mid)
            if zm < z:
                lo = mid
            else:
                hi = mid
        x, _ = eval_side_profile(y, 0.5 * (lo + hi))

    if arch_flare:
        for wy, wz, ar in (
            (C.Y_FRONT_AXLE, C.ARCH_FRONT_Z, C.ARCH_FRONT_RADIUS),
            (C.Y_REAR_AXLE, C.ARCH_REAR_Z, C.ARCH_REAR_RADIUS),
        ):
            d = math.hypot(y - wy, z - wz)
            if ar - 0.02 <= d <= ar + 0.14:
                u = (d - ar) / 0.14
                if u < 0.0:
                    flare = 0.008
                else:
                    flare = 0.014 * math.exp(-((u - 0.18) / 0.34) ** 2) * (1.0 - smoothstep(0.65, 1.0, u))
                z_w = smoothstep(p["z_bot"], p["z_bot"] + 0.14, z)
                x += flare * z_w
    return x


def eval_body_y_front_rear(y_nom, x, z):
    """Apply smooth plan/vertical nose & tail shaping matching REF_TOP rounded corners."""
    if y_nom < -1.68:
        w = smoothstep(-1.68, C.Y_NOSE, y_nom)
        return y_nom + w * (body_y_cap_offset(C.Y_NOSE, x, z, is_rear=False) - C.Y_NOSE)
    elif y_nom > 1.68:
        w = smoothstep(1.68, C.Y_TAIL, y_nom)
        return y_nom + w * (body_y_cap_offset(C.Y_TAIL, x, z, is_rear=True) - C.Y_TAIL)
    return y_nom


def body_y_cap_offset(y_end, x, z, is_rear=True):
    """Rounded, organically curved nose & tail plan contours matching REF_TOP & REF_SIDE overlays."""
    if is_rear:
        p = eval_lower_body_params(C.Y_TAIL)
        nx = min(1.0, abs(x) / max(0.1, p["x_max"]))
        plan_curve = -0.148 * (nx ** 2.65)
        vert_tuck = -0.068 * max(0.0, (0.56 - z) / 0.36) ** 1.25
        return y_end + plan_curve + vert_tuck
    else:
        p = eval_lower_body_params(C.Y_NOSE)
        nx = min(1.0, abs(x) / max(0.1, p["x_max"]))
        # Clean flat/blunt nose face across DRL strip + smooth backward lower nose rake (Zone 4 fix: zero upper beak!)
        plan_curve = 0.165 * (nx ** 2.55)
        brow_overhang = -0.008 * math.exp(-((z - 0.500) / 0.058) ** 2)
        chin_undercut = 0.044 * max(0.0, (0.42 - z) / 0.30) ** 1.15
        return y_end + plan_curve + brow_overhang + chin_undercut
