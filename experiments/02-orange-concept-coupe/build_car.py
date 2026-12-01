"""Main entry point to build and render the Orange Concept Coupe in Blender.

Usage:
  blender -b --factory-startup --python-exit-code 1 -P build_car.py -- \
      --stage blockout --samples 48 --res 900 400 --out renders/blockout
"""

import argparse
import os
import sys

# Ensure workspace root is importable
ROOT = os.path.dirname(os.path.abspath(__file__))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import bpy
from car_builder import config as C
from car_builder import materials, studio, blockout


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--stage", default="blockout", choices=["blockout", "rear_poc", "full"])
    p.add_argument("--samples", type=int, default=48)
    p.add_argument("--res", type=int, nargs=2, default=[900, 400])
    p.add_argument("--out", default="renders/blockout")
    p.add_argument("--clay", action="store_true")
    p.add_argument("--save", default=None)
    p.add_argument("--cams", nargs="*", default=None)
    return p.parse_args(argv)


def main():
    args = parse_args()
    clear_scene()
    studio.setup_render_engine(samples=args.samples, res_x=args.res[0], res_y=args.res[1])
    studio.build_studio()
    mats = materials.create_materials()

    if args.stage == "blockout":
        blockout.build_all_blockout(mats)
    elif args.stage == "rear_poc":
        from car_builder import unibody_rear
        unibody_rear.build_revised_rear_poc(mats)
    elif args.stage == "full":
        from car_builder import vehicle
        vehicle.build_full_vehicle(mats)

    if args.save:
        os.makedirs(os.path.dirname(os.path.abspath(args.save)), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.save))

    paths = studio.render_six_views(
        args.out,
        prefix=f"{args.stage}_clay" if args.clay else args.stage,
        cam_names=args.cams,
        clay_override=args.clay,
    )
    print("RENDERED:", paths)


if __name__ == "__main__":
    main()
