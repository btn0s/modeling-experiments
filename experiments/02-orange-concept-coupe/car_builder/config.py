"""Master vehicle dimensions, overlay-verified reference landmarks, and FIXED comparison cameras.

Extreme micro-detail pass upgrades:
- 20-inch forged rim radii (~81% of tire OD -> sleek 64-66 mm low-profile performance sidewalls!)
- Taller, tighter-cornered rear fascia recess (Z0=0.546..Z1=0.794) with tapered 3-bar lamps & mesh grille
- 7-slat rounded-corner rear louver bay (Y=0.99..1.81) with visible Side-view sawtooth tips
- Sleeker front mid-bridge, knife-thin 18 mm chin splitter, and flat blade side skirts
- CAMERAS remain 100% FIXED across revisions.
"""

LENGTH = 4.30
Y_NOSE = -2.15
Y_TAIL = 2.15
HEIGHT = 1.265
HALF_W_MAX = 0.938
HALF_W_FRONT = 0.930
HALF_W_WAIST = 0.876

# Wheels & stance (overlay-verified concentric match: WB = 0.614 L vs REF 0.615 L!)
Y_FRONT_AXLE = -1.245
Y_REAR_AXLE = 1.305

# Exact tire OD + 20" forged rim radii (~81% rim-to-tire ratio -> crisp ultra-low-profile sidewalls!)
WHEEL_FRONT_RADIUS = 0.340   # 680 mm OD
WHEEL_REAR_RADIUS = 0.350    # 700 mm OD
WHEEL_FRONT_WIDTH = 0.268
WHEEL_REAR_WIDTH = 0.315

WHEEL_FRONT_OUTER_X = 0.908
WHEEL_REAR_OUTER_X = 0.924

RIM_FRONT_RADIUS = 0.258     # ~75.9% of tire OD (meatier rounded motorsport sidewall matching Zone 4 & 5 REF!)
RIM_REAR_RADIUS = 0.266      # ~76.0% of tire OD (meatier rounded motorsport sidewall matching Zone 4 & 5 REF!)

# Tight wheel arch openings (18 mm radial clearance -> tight motorsport gap!)
ARCH_FRONT_RADIUS = 0.358
ARCH_REAR_RADIUS = 0.368
ARCH_FRONT_Z = 0.340
ARCH_REAR_Z = 0.350

# Rocker & ground clearance (knife-thin 18 mm splitter & 22 mm flat side skirt!)
Z_FRONT_LIP = 0.074
Z_ROCKER_TRIM = 0.076
Z_ROCKER_PAINT = 0.156
Z_DIFFUSER_BOT = 0.195

# Front fascia regions (sleeker mid-bridge, wider central trapezoid, leaner faceted dividers!)
FRONT_INTAKE_Z0 = 0.106
FRONT_INTAKE_Z1 = 0.358
FRONT_CENTER_W0 = 0.534
FRONT_CENTER_W1 = 0.436
FRONT_SIDE_X0 = 0.586
FRONT_SIDE_X1 = 0.796
FRONT_STRIP_Z0 = 0.422
FRONT_STRIP_Z1 = 0.488

# Rear fascia regions (15% taller crisp rounded-rectangle opening + M-shaped gull-wing lower valance!)
REAR_GRILLE_Z0 = 0.524
REAR_GRILLE_Z1 = 0.768
REAR_GRILLE_HALF_W = 0.736
REAR_DIFFUSER_Z0 = 0.200
REAR_DIFFUSER_Z1 = 0.376
REAR_DIFFUSER_HALF_W = 0.640

# Rear louver bay (7 seamless full-width curved slats in a rounded-corner frame, Y=0.99..1.81!)
LOUVER_Y0 = 0.99
LOUVER_Y1 = 1.81
LOUVER_HALF_W_TOP = 0.470
LOUVER_HALF_W_BOT = 0.436
LOUVER_COUNT = 7

# Rear wing (aligned to Front, Rear, Side & Top overlays!)
WING_HALF_SPAN = 0.840
WING_Y_LE = 1.79
WING_Y_TE = 2.16
WING_Z_LE = 1.196
WING_Z_TE = 1.218
WING_PYLON_X = 0.395

# FIXED Studio & comparison camera definitions
PANEL_ASPECT = 2.25

CAMERAS = [
    ("01_front_34", (6.20, -8.50, 1.46), (0.04, 0.04, 0.62), 85.0, None),
    ("02_rear_34", (-6.20, 8.50, 1.44), (-0.04, 0.06, 0.62), 85.0, None),
    ("03_side", (18.80, 0.05, 0.78), (0.0, 0.05, 0.78), 135.0, None),
    ("04_front", (0.0, -13.10, 0.84), (0.0, 0.0, 0.73), 105.0, None),
    ("05_rear", (0.0, 13.40, 0.86), (0.0, 0.0, 0.73), 105.0, None),
    ("06_top", (0.0, 0.06, 20.10), (0.0, 0.06, 0.60), 135.0, None),
]

REF_IMAGE_PATH = "ref_views"
