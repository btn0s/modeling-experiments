"""Reusable studio lighting (broad highlights for geometry inspection), aligned comparison
cameras, fixed neutral gray satin material override, and side-by-side comparison sheets.
"""

import math
import os
import bpy
import numpy as np
from mathutils import Vector
from . import config as C


def setup_render_engine(samples=64, res_x=900, res_y=400, use_gpu=True):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.025 if samples >= 96 else 0.045
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
        scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    except Exception:
        pass

    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 6
    scene.cycles.transparent_max_bounces = 6
    scene.cycles.sample_clamp_indirect = 8.0
    scene.cycles.blur_glossy = 0.5
    scene.render.use_persistent_data = True

    if use_gpu:
        prefs = bpy.context.preferences.addons.get("cycles")
        if prefs:
            cp = prefs.preferences
            for backend in ("METAL", "OPTIX", "CUDA", "HIP"):
                try:
                    cp.compute_device_type = backend
                    cp.get_devices()
                    enabled = False
                    for dev in cp.devices:
                        if dev.type == backend:
                            dev.use = True
                            enabled = True
                        else:
                            dev.use = False
                    if enabled:
                        scene.cycles.device = "GPU"
                        break
                except Exception:
                    continue

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"

    scene.display_settings.display_device = "sRGB"
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.05


def get_or_create_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(col)
    return col


def get_neutral_satin_material():
    """Single fixed neutral gray satin material for honest geometry & highlight inspection."""
    mat = bpy.data.materials.get("M_NeutralSatin")
    if mat is None:
        mat = bpy.data.materials.new("M_NeutralSatin")
        bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = (0.34, 0.345, 0.36, 1.0)
        bsdf.inputs["Metallic"].default_value = 0.0
        bsdf.inputs["Roughness"].default_value = 0.28
        bsdf.inputs["Specular IOR Level"].default_value = 0.50
        bsdf.inputs["Coat Weight"].default_value = 0.35
        bsdf.inputs["Coat Roughness"].default_value = 0.14
    return mat


def build_studio():
    """Create a bright white cyclorama studio with simple, broad-highlight automotive lighting."""
    col = get_or_create_collection("Studio")

    world = bpy.data.worlds.get("StudioWorld") or bpy.data.worlds.new("StudioWorld")
    bpy.context.scene.world = world
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg_cam = nt.nodes.new("ShaderNodeBackground")
    bg_cam.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    bg_cam.inputs["Strength"].default_value = 4.2

    # Simple studio dome with smooth vertical gradient so surface curvature reads clearly
    bg_env = nt.nodes.new("ShaderNodeBackground")
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    elems = ramp.color_ramp.elements
    elems[0].position = 0.0
    elems[0].color = (0.04, 0.04, 0.045, 1.0)
    elems[1].position = 0.14
    elems[1].color = (0.14, 0.14, 0.15, 1.0)
    e2 = ramp.color_ramp.elements.new(0.45)
    e2.color = (0.42, 0.42, 0.44, 1.0)
    e3 = ramp.color_ramp.elements.new(0.85)
    e3.color = (0.72, 0.72, 0.74, 1.0)
    bg_env.inputs["Strength"].default_value = 0.72

    lp = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")

    nt.links.new(tex_coord.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg_env.inputs["Color"])
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(bg_env.outputs["Background"], mix.inputs[1])
    nt.links.new(bg_cam.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])

    # Shadow catcher ground plane
    bpy.ops.mesh.primitive_plane_add(size=80.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    floor.name = "Studio_Floor"
    for c in list(floor.users_collection):
        c.objects.unlink(floor)
    col.objects.link(floor)
    floor.is_shadow_catcher = True

    floor_mat = bpy.data.materials.new("M_StudioFloor")
    bsdf = next(n for n in floor_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (0.97, 0.97, 0.97, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.85
    floor.data.materials.append(floor_mat)

    def add_area(name, loc, rot_deg, size_x, size_y, energy, color=(1.0, 1.0, 1.0)):
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.shape = "RECTANGLE"
        ldata.size = size_x
        ldata.size_y = size_y
        ldata.energy = energy
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = loc
        lobj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        col.objects.link(lobj)
        return lobj

    # Simple broad-highlight lighting rig (reveals surface curvature, ripples, and openings cleanly!)
    add_area("Light_OverheadBroad", (0.0, 0.0, 5.4), (0.0, 0.0, 0.0), 4.6, 7.6, 480.0)
    add_area("Light_KeyFL", (-5.8, -4.8, 3.6), (56.0, 0.0, -50.0), 4.8, 2.2, 260.0)
    add_area("Light_KeyRR", (5.8, 4.8, 3.6), (56.0, 0.0, 130.0), 4.8, 2.2, 240.0)
    add_area("Light_SideL", (-6.4, 0.0, 2.1), (72.0, 0.0, -90.0), 6.2, 1.1, 120.0)
    add_area("Light_SideR", (6.4, 0.0, 2.1), (72.0, 0.0, 90.0), 6.2, 1.1, 120.0)
    add_area("Light_FrontFill", (0.0, -7.2, 1.8), (76.0, 0.0, 0.0), 3.6, 1.2, 100.0)
    add_area("Light_RearFill", (0.0, 7.2, 1.8), (76.0, 0.0, 180.0), 3.6, 1.2, 100.0)

    # Aligned comparison cameras
    cams = {}
    for name, loc, target, lens, ortho_scale in C.CAMERAS:
        cdata = bpy.data.cameras.new(f"Cam_{name}")
        if ortho_scale is not None:
            cdata.type = "ORTHO"
            cdata.ortho_scale = ortho_scale
        else:
            cdata.type = "PERSP"
            cdata.lens = lens
        cdata.sensor_width = 36.0
        cdata.clip_start = 0.05
        cdata.clip_end = 100.0

        cobj = bpy.data.objects.new(f"Cam_{name}", cdata)
        cobj.location = Vector(loc)
        direction = Vector(target) - Vector(loc)
        if name == "06_top":
            cobj.rotation_euler = (0.0, 0.0, math.radians(90.0))
        else:
            cobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        col.objects.link(cobj)
        cams[name] = cobj

    return cams


def add_closeup_camera(name, loc, target, lens=85.0):
    col = get_or_create_collection("Studio")
    existing = bpy.data.objects.get(f"Cam_{name}")
    if existing:
        bpy.data.objects.remove(existing, do_unlink=True)
    cdata = bpy.data.cameras.new(f"Cam_{name}")
    cdata.lens = lens
    cdata.sensor_width = 36.0
    cdata.clip_start = 0.02
    cdata.clip_end = 100.0
    cobj = bpy.data.objects.new(f"Cam_{name}", cdata)
    cobj.location = Vector(loc)
    cobj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    col.objects.link(cobj)
    return cobj


def _load_rgba_top(path, target_w=None, target_h=None):
    img = bpy.data.images.load(path, check_existing=False)
    if target_w and target_h and (img.size[0] != target_w or img.size[1] != target_h):
        img.scale(target_w, target_h)
    w, h = img.size
    arr = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1, :, :]
    bpy.data.images.remove(img)
    return arr


def _save_rgba_top(arr_top, path):
    h, w, _ = arr_top.shape
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    out = bpy.data.images.new(os.path.basename(path), width=w, height=h, alpha=False)
    out.pixels.foreach_set(np.clip(arr_top[::-1, :, :], 0.0, 1.0).ravel())
    out.filepath_raw = os.path.abspath(path)
    out.file_format = "PNG"
    out.save()
    bpy.data.images.remove(out)


def render_six_views(out_dir, prefix="render", cam_names=None, clay_override=False, make_side_by_side=True):
    """Render specified views, assemble a 2x3 contact sheet, and optionally a 6-row ref vs render sheet."""
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    names = cam_names or [c[0] for c in C.CAMERAS]

    saved_mats = None
    if clay_override:
        clay = get_neutral_satin_material()
        saved_mats = {}
        for obj in bpy.data.objects:
            if obj.type == "MESH" and obj.name != "Studio_Floor":
                saved_mats[obj.name] = [slot.material for slot in obj.material_slots]
                if len(obj.material_slots) == 0:
                    obj.data.materials.append(clay)
                else:
                    for slot in obj.material_slots:
                        slot.material = clay

    rendered_paths = {}
    try:
        for name in names:
            cam = bpy.data.objects.get(f"Cam_{name}")
            if cam is None:
                continue
            scene.camera = cam
            out_path = os.path.abspath(os.path.join(out_dir, f"{prefix}_{name}.png"))
            scene.render.filepath = out_path
            bpy.ops.render.render(write_still=True)
            rendered_paths[name] = out_path
    finally:
        if saved_mats is not None:
            for obj_name, mats in saved_mats.items():
                obj = bpy.data.objects.get(obj_name)
                if obj:
                    if len(mats) == 0:
                        obj.data.materials.clear()
                    else:
                        for i, m in enumerate(mats):
                            obj.material_slots[i].material = m

    std6 = [c[0] for c in C.CAMERAS]
    if all(n in rendered_paths for n in std6):
        imgs = [_load_rgba_top(rendered_paths[n]) for n in std6]
        ph, pw, _ = imgs[0].shape
        pad = 4
        # 2x3 standard sheet
        sheet = np.full((ph * 3 + pad * 2, pw * 2 + pad, 4), 0.35, dtype=np.float32)
        sheet[:, :, 3] = 1.0
        for idx, arr in enumerate(imgs):
            r, c = idx // 2, idx % 2
            y0, x0 = r * (ph + pad), c * (pw + pad)
            sheet[y0:y0 + ph, x0:x0 + pw, :] = arr
        sheet_path = os.path.abspath(os.path.join(out_dir, f"{prefix}_sheet_6view.png"))
        _save_rgba_top(sheet, sheet_path)
        rendered_paths["sheet"] = sheet_path

        # 6-row direct side-by-side comparison (Left = Reference, Right = Current Render)
        if make_side_by_side:
            ref_dir = os.path.abspath("ref_views")
            if all(os.path.exists(os.path.join(ref_dir, f"{n}.png")) for n in std6):
                sbs = np.full((ph * 6 + pad * 5, pw * 2 + pad, 4), 0.30, dtype=np.float32)
                sbs[:, :, 3] = 1.0
                for idx, (n, ren_arr) in enumerate(zip(std6, imgs)):
                    ref_arr = _load_rgba_top(os.path.join(ref_dir, f"{n}.png"), pw, ph)
                    y0 = idx * (ph + pad)
                    sbs[y0:y0 + ph, 0:pw, :] = ref_arr
                    sbs[y0:y0 + ph, pw + pad:pw * 2 + pad, :] = ren_arr
                sbs_path = os.path.abspath(os.path.join(out_dir, f"{prefix}_side_by_side.png"))
                _save_rgba_top(sbs, sbs_path)
                rendered_paths["side_by_side"] = sbs_path

    return rendered_paths
