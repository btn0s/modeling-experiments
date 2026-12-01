"""Physically based automotive materials for the orange concept coupe."""

import bpy


def _get_bsdf(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def create_materials():
    """Create and return dictionary of vehicle PBR materials."""
    mats = {}

    # 1. Deep Saturated Metallic Burnt-Orange Automotive Clearcoat Paint
    m_paint = bpy.data.materials.new("M_OrangePaint")
    nt = m_paint.node_tree
    bsdf = _get_bsdf(m_paint)
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.36
    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    # Rich saturated burnt-copper orange with deep burnt-sienna shadow rolloff (matches reference!)
    mix_col.inputs[6].default_value = (0.58, 0.072, 0.003, 1.0)  # Facing: vibrant burnt orange
    mix_col.inputs[7].default_value = (0.14, 0.011, 0.0005, 1.0) # Grazing: deep burnt sienna
    nt.links.new(lw.outputs["Facing"], mix_col.inputs[0])
    nt.links.new(mix_col.outputs[2], bsdf.inputs["Base Color"])

    bsdf.inputs["Metallic"].default_value = 0.26
    bsdf.inputs["Roughness"].default_value = 0.20
    bsdf.inputs["Specular IOR Level"].default_value = 0.50
    bsdf.inputs["Coat Weight"].default_value = 0.95
    bsdf.inputs["Coat Roughness"].default_value = 0.022
    bsdf.inputs["Coat IOR"].default_value = 1.56
    mats["paint"] = m_paint

    # 2. Satin Black Trim (deep rich automotive satin black: front lip, diffuser, wing, louvers, grille)
    m_trim = bpy.data.materials.new("M_BlackTrim")
    bsdf = _get_bsdf(m_trim)
    bsdf.inputs["Base Color"].default_value = (0.008, 0.008, 0.009, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.04
    bsdf.inputs["Roughness"].default_value = 0.36
    bsdf.inputs["Specular IOR Level"].default_value = 0.28
    bsdf.inputs["Coat Weight"].default_value = 0.10
    bsdf.inputs["Coat Roughness"].default_value = 0.25
    mats["trim"] = m_trim

    # 3. Matte Dark Grille / Interior Cavity (deep light-absorbing black)
    m_cavity = bpy.data.materials.new("M_DarkCavity")
    bsdf = _get_bsdf(m_cavity)
    bsdf.inputs["Base Color"].default_value = (0.003, 0.003, 0.004, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.82
    bsdf.inputs["Specular IOR Level"].default_value = 0.15
    mats["cavity"] = m_cavity

    # 4. Gloss Black Strip / Wing / Mirror Accent
    m_gloss_black = bpy.data.materials.new("M_GlossBlack")
    bsdf = _get_bsdf(m_gloss_black)
    bsdf.inputs["Base Color"].default_value = (0.014, 0.014, 0.016, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.12
    bsdf.inputs["Coat Weight"].default_value = 0.85
    bsdf.inputs["Coat Roughness"].default_value = 0.04
    mats["gloss_black"] = m_gloss_black

    # 5. Glossy Tinted Automotive Glazing (crystal-sharp reflections + readable cabin see-through!)
    m_glass = bpy.data.materials.new("M_Glazing")
    nt = m_glass.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    gloss = nt.nodes.new("ShaderNodeBsdfGlossy")
    gloss.inputs["Color"].default_value = (0.96, 0.98, 1.0, 1.0)
    gloss.inputs["Roughness"].default_value = 0.012
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp.inputs["Color"].default_value = (0.38, 0.41, 0.44, 1.0)
    fres = nt.nodes.new("ShaderNodeFresnel")
    fres.inputs["IOR"].default_value = 1.52
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(fres.outputs["Fac"], mix.inputs["Fac"])
    nt.links.new(transp.outputs["BSDF"], mix.inputs[1])
    nt.links.new(gloss.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    mats["glass"] = m_glass

    # 6. Dark Smoked Lamp Lens Cover (deep smoked polycarbonate over rear lamps & front LEDs)
    m_lens = bpy.data.materials.new("M_LampLens")
    nt = m_lens.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    gloss = nt.nodes.new("ShaderNodeBsdfGlossy")
    gloss.inputs["Color"].default_value = (0.95, 0.95, 0.96, 1.0)
    gloss.inputs["Roughness"].default_value = 0.02
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp.inputs["Color"].default_value = (0.38, 0.34, 0.34, 1.0)
    fres = nt.nodes.new("ShaderNodeFresnel")
    fres.inputs["IOR"].default_value = 1.48
    # Cap grazing Fresnel at 0.45 so oblique 3/4 views still clearly show glowing LEDs behind lens!
    clamp_f = nt.nodes.new("ShaderNodeMath")
    clamp_f.operation = "MINIMUM"
    clamp_f.inputs[1].default_value = 0.42
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(fres.outputs["Fac"], clamp_f.inputs[0])
    nt.links.new(clamp_f.outputs["Value"], mix.inputs["Fac"])
    nt.links.new(transp.outputs["BSDF"], mix.inputs[1])
    nt.links.new(gloss.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    mats["lamp_lens"] = m_lens

    # 7. Tire Rubber (rich deep black rubber with subtle sheen)
    m_tire = bpy.data.materials.new("M_TireRubber")
    bsdf = _get_bsdf(m_tire)
    bsdf.inputs["Base Color"].default_value = (0.011, 0.011, 0.012, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.58
    bsdf.inputs["Specular IOR Level"].default_value = 0.28
    mats["tire"] = m_tire

    # 8. Dark Gunmetal Metallic Wheel Rim
    m_rim = bpy.data.materials.new("M_GunmetalRim")
    bsdf = _get_bsdf(m_rim)
    bsdf.inputs["Base Color"].default_value = (0.11, 0.115, 0.125, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.90
    bsdf.inputs["Roughness"].default_value = 0.25
    bsdf.inputs["Coat Weight"].default_value = 0.20
    bsdf.inputs["Coat Roughness"].default_value = 0.14
    mats["rim"] = m_rim

    # 9. Brake Rotor Steel (dark brushed steel behind spokes so spokes pop boldly)
    m_rotor = bpy.data.materials.new("M_BrakeRotor")
    bsdf = _get_bsdf(m_rotor)
    bsdf.inputs["Base Color"].default_value = (0.085, 0.090, 0.098, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.88
    bsdf.inputs["Roughness"].default_value = 0.44
    mats["rotor"] = m_rotor

    # 10. Brake Caliper (dark charcoal / subtle metallic)
    m_caliper = bpy.data.materials.new("M_BrakeCaliper")
    bsdf = _get_bsdf(m_caliper)
    bsdf.inputs["Base Color"].default_value = (0.03, 0.03, 0.035, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.4
    bsdf.inputs["Roughness"].default_value = 0.35
    mats["caliper"] = m_caliper

    # 11. Front White LED Running Lights
    m_led_w = bpy.data.materials.new("M_LED_White")
    bsdf = _get_bsdf(m_led_w)
    bsdf.inputs["Base Color"].default_value = (0.98, 0.98, 1.0, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.15
    bsdf.inputs["Emission Color"].default_value = (0.98, 0.99, 1.0, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 8.0
    mats["led_white"] = m_led_w

    # 12. Rear Red LED Tail Light Blades (deep crimson red — avoids AgX coral desaturation!)
    m_led_r = bpy.data.materials.new("M_LED_Red")
    bsdf = _get_bsdf(m_led_r)
    bsdf.inputs["Base Color"].default_value = (0.55, 0.004, 0.002, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.15
    bsdf.inputs["Emission Color"].default_value = (1.0, 0.008, 0.002, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 4.2
    mats["led_red"] = m_led_r

    # 13. Cabin Interior Charcoal
    m_int = bpy.data.materials.new("M_Interior")
    bsdf = _get_bsdf(m_int)
    bsdf.inputs["Base Color"].default_value = (0.035, 0.035, 0.038, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.78
    mats["interior"] = m_int

    # 14. Nose Badge (dark bronze/gold emblem)
    m_badge = bpy.data.materials.new("M_Badge")
    bsdf = _get_bsdf(m_badge)
    bsdf.inputs["Base Color"].default_value = (0.28, 0.20, 0.10, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.85
    bsdf.inputs["Roughness"].default_value = 0.25
    mats["badge"] = m_badge

    return mats
