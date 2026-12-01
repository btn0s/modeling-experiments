"""Master full-vehicle assembler built around the unified coherent SubD unibody shell."""

from . import unibody_full, cabin, aero, wheels, studio
from .studio import get_or_create_collection


def build_full_vehicle(mats):
    root_col = get_or_create_collection("OrangeConceptCoupe")
    col_body = get_or_create_collection("Body_Unibody", root_col)
    col_cabin = get_or_create_collection("Cabin_Glazing", root_col)
    col_aero = get_or_create_collection("Aero_Trim", root_col)
    col_wheels = get_or_create_collection("Wheels_Brakes", root_col)

    # 1. Unified Monolithic All-Quad SubD Unibody (Front Bumper + Angular Intakes + Light Strip +
    #    Hood + Sealed Bowed Cowl + Front Fenders + Front Arches + Barrel-Curved Doors + Rear Quarters +
    #    Rear Arches + Integrated C-Pillar Arch & Buttress + Rounded Rear Fascia + Stadium Recess + Lower Valance)
    unibody_full.build_complete_unibody(col_body, mats, mirror=True)

    # 2. Coherent Greenhouse (Full Arched Roof, Seated A-Pillars, Bowed Windshield, Sealed Side Glass,
    #    Wide Rounded-Corner 6-Slat Louvers, Cabin Interior, Compact Mirrors, Wipers)
    cabin.build_cabin_and_glazing(col_cabin, mats, mirror=True)

    # 3. Provisional Rear Wing (Height/Angle/Pylons aligned to measured landmarks)
    aero.build_rear_wing(col_aero, mats, mirror=True)

    # 4. Provisional Detailed 10-Spoke Wheels & Brakes (Exact measured wheel/arch radii)
    wheels.build_all_wheels(col_wheels, mats)

    # 5. Close-up inspection cameras (front openings, rear valance/diffuser, AND both cabin/body joins!)
    studio.add_closeup_camera("detail_front",   (2.55, -4.10, 0.86), (0.28, -1.82, 0.36), lens=85.0)
    studio.add_closeup_camera("detail_rear",    (-3.05, 4.30, 1.05), (-0.28, 1.76, 0.56), lens=85.0)
    studio.add_closeup_camera("join_ws_base",   (2.20, -1.95, 1.48), (0.58, -0.70, 0.88), lens=85.0)
    studio.add_closeup_camera("join_rear_win",  (2.45,  0.45, 1.38), (0.64,  0.84, 0.98), lens=85.0)
    studio.add_closeup_camera("detail_wheel",   (3.65, -1.26, 0.44), (0.85, -1.26, 0.38), lens=105.0)

    return root_col
