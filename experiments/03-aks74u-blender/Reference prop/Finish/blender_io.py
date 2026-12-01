"""Blender-side geometry transfer and packed image I/O for bake.py."""

import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

mode, workspace, low_file = sys.argv[sys.argv.index("--") + 1 :]
work = Path(workspace)
low_file = Path(low_file)


def collect():
    points, faces, owners, names, materials = [], [], [], [], []
    edge_points, edge_owners, band_bounds = [], [], {}
    deps = bpy.context.evaluated_depsgraph_get()
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH" or not obj.active_material:
            continue
        oid = len(names)
        names.append(obj.name)
        materials.append(obj.active_material.name)
        evaluated = obj.evaluated_get(deps)
        mesh = evaluated.to_mesh()
        mesh.calc_loop_triangles()
        if "textured band" in obj.name:
            xs = [(obj.matrix_world @ v.co).x for v in mesh.vertices]
            band_bounds[oid] = min(xs), max(xs)
        offset = len(points)
        points.extend(obj.matrix_world @ v.co for v in mesh.vertices)
        for tri in mesh.loop_triangles:
            faces.append(tuple(offset + v for v in tri.vertices))
            owners.append(oid)
        evaluated.to_mesh_clear()

        # Sample convex design edges before bevel tessellation. Coplanar
        # triangulation and concave slots do not generate exposed substrate.
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bm.transform(obj.matrix_world)
        bm.normal_update()
        for edge in bm.edges:
            if not edge.is_manifold or edge.calc_face_angle_signed() < 0.32:
                continue
            a, b = (v.co for v in edge.verts)
            count = max(2, int((a - b).length / 0.005) + 1)
            edge_points.extend(np.linspace(a[:], b[:], count))
            edge_owners.extend([oid] * count)
        bm.free()
    reference = bpy.data.images["surface.png"]
    (work / "print-source.png").write_bytes(reference.packed_file.data)
    tree = BVHTree.FromPolygons(points, faces, all_triangles=True)
    bpy.ops.wm.open_mainfile(filepath=str(low_file))
    master = bpy.data.images.get("Finish source relief") or bpy.data.images["Tangent normal"]
    (work / "source-normal.png").write_bytes(master.packed_file.data)
    (work / "source-orm.png").write_bytes(bpy.data.images["Satin surface"].packed_file.data)
    xyz, uvs, ids = [], [], []
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH" or not obj.data.uv_layers.active:
            continue
        mesh = obj.data
        mesh.calc_loop_triangles()
        for tri in mesh.loop_triangles:
            if mesh.materials[tri.material_index].name != "Baked prop finish":
                continue
            vertices = [obj.matrix_world @ mesh.vertices[v].co for v in tri.vertices]
            center = sum(vertices, Vector((0, 0, 0))) / 3
            ids.append(owners[tree.find_nearest(center)[2]])
            xyz.append([p[:] for p in vertices])
            uvs.append([mesh.uv_layers.active.data[i].uv[:] for i in tri.loops])
    np.savez(
        work / "guide.npz",
        xyz=xyz,
        uv=uvs,
        ids=ids,
        names=names,
        materials=materials,
        edge_points=edge_points,
        edge_owners=edge_owners,
        band_bounds=[(oid, *limits) for oid, limits in band_bounds.items()],
    )


def pack():
    if not bpy.data.images.get("Finish source relief"):
        master = bpy.data.images["Tangent normal"].copy()
        master.name = "Finish source relief"
        master.use_fake_user = True
        master.pack(
            data=(work / "source-normal.png").read_bytes(),
            data_len=(work / "source-normal.png").stat().st_size,
        )
    old_masks = bpy.data.images.get("Finish masks · exposure, polish, edge rub")
    if old_masks:
        bpy.data.images.remove(old_masks)
    mask_image = bpy.data.images.load(str(work / "masks.png"))
    mask_image.name = "Finish masks · exposure, polish, edge rub"
    mask_image.colorspace_settings.name = "Non-Color"
    mask_image.use_fake_user = True
    mask_image.pack()
    for name, filename in [
        ("Base color", "color.jpg"),
        ("Satin surface", "orm.png"),
        ("Tangent normal", "normal.png"),
    ]:
        old = bpy.data.images[name]
        image = bpy.data.images.load(str(work / filename))
        image.colorspace_settings.name = old.colorspace_settings.name
        image.pack()
        old.user_remap(image)
        bpy.data.images.remove(old)
        image.name = name
    bpy.ops.wm.save_as_mainfile(filepath=str(work / "finished.blend"), compress=True)


if mode == "guide":
    collect()
elif mode == "pack":
    pack()
