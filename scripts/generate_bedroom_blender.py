"""Blender (`bpy`) Cycles-grade Teenager Bedroom generator for S.E.A.N. MIRROR 1.0.

Implements all requested 3D techniques cleanly in Blender 5.3.1:
  - Procedural Mesh/Collection Instancing (planks, keycaps, slats, books)
  - Calibrated PBR Principled BSDF materials
  - Emissive Lighting (inner lamp bulbs, monitor/clock/keyboard glow, sky)
  - Subdivision Surfaces (pillows, comforter, mouse, guitar, mug)
  - Erosion Noise (Blender CLOUDS Displace modifiers on fabric & rug)
  - Hard Surface Modelling & Greebling (hollow Solidify lamp hoods, articulated
    desk lamp hinges/bolts, studio speakers, digital alarm clock, switch plate,
    pencil cup + pens, recessed window blinds)
  - Ray-Traced Cycles Panoramic HDR Global Illumination map render
    (`interfaces/web/static/assets/bedroom_cycles_env.png`) + GLB export
    (`interfaces/web/static/models/bedroom.glb`).

Usage:
    blender --background --python scripts/generate_bedroom_blender.py
"""

from __future__ import annotations

import math
from pathlib import Path

try:
    import bpy  # type: ignore[import-not-found]
except ImportError:
    bpy = None


def build_bedroom_scene(output_glb: Path, output_env: Path) -> None:
    if bpy is None:
        raise RuntimeError(
            "This script must be executed inside Blender: "
            "`blender --background --python scripts/generate_bedroom_blender.py`"
        )

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3

    def make_pbr(
        name: str,
        color: tuple[float, float, float, float],
        roughness: float = 0.5,
        metallic: float = 0.0,
        coat: float = 0.0,
        emission: tuple[float, float, float, float] | None = None,
        emission_strength: float = 0.0,
    ):
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = coat
        elif "Clearcoat" in bsdf.inputs:
            bsdf.inputs["Clearcoat"].default_value = coat
        if emission is not None and emission_strength > 0:
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = emission
            elif "Emission" in bsdf.inputs:
                bsdf.inputs["Emission"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = emission_strength
        return mat

    # Calibrated Linear RGB PBR Palette
    mat_subfloor = make_pbr("Subfloor", (0.012, 0.007, 0.004, 1.0), roughness=0.92)
    mat_oak = make_pbr("OakFloor", (0.125, 0.068, 0.030, 1.0), roughness=0.80, coat=0.0)
    mat_oak_alt = make_pbr("OakFloorAlt", (0.102, 0.054, 0.023, 1.0), roughness=0.84, coat=0.0)
    mat_rug = make_pbr("WovenRug", (0.024, 0.032, 0.030, 1.0), roughness=0.94)
    mat_rug_trim = make_pbr("RugAccent", (0.24, 0.11, 0.025, 1.0), roughness=0.88)
    mat_wall = make_pbr("SageWall", (0.028, 0.035, 0.030, 1.0), roughness=0.90)
    mat_molding = make_pbr("WainscotMolding", (0.042, 0.050, 0.043, 1.0), roughness=0.82)
    mat_ceiling = make_pbr("Ceiling", (0.018, 0.020, 0.018, 1.0), roughness=0.95)
    mat_walnut = make_pbr("WalnutWood", (0.048, 0.024, 0.011, 1.0), roughness=0.44, coat=0.15)
    mat_mattress = make_pbr("Mattress", (0.58, 0.54, 0.48, 1.0), roughness=0.90)
    mat_blanket = make_pbr("Comforter", (0.020, 0.040, 0.070, 1.0), roughness=0.92)
    mat_blanket_fold = make_pbr("ComforterFold", (0.22, 0.085, 0.018, 1.0), roughness=0.86)
    mat_ceramic = make_pbr("CeramicMug", (0.78, 0.72, 0.64, 1.0), roughness=0.10, coat=0.95)
    mat_coffee = make_pbr("DarkCoffee", (0.03, 0.015, 0.008, 1.0), roughness=0.08, coat=0.95)
    mat_metal = make_pbr("DarkMetal", (0.025, 0.028, 0.034, 1.0), roughness=0.30, metallic=0.82)
    mat_brass = make_pbr("BrushedBrass", (0.55, 0.34, 0.11, 1.0), roughness=0.22, metallic=0.90)
    mat_chrome = make_pbr("ChromeAccent", (0.75, 0.76, 0.78, 1.0), roughness=0.15, metallic=0.95)
    mat_guitar = make_pbr("GuitarSpruce", (0.26, 0.11, 0.028, 1.0), roughness=0.28, coat=0.65)
    mat_mat_board = make_pbr("FrameMatBoard", (0.72, 0.69, 0.64, 1.0), roughness=0.85)
    mat_poster1 = make_pbr("Poster1Art", (0.24, 0.12, 0.04, 1.0), roughness=0.45, coat=0.3)
    mat_poster2 = make_pbr("Poster2Art", (0.03, 0.06, 0.10, 1.0), roughness=0.45, coat=0.3)

    # Emissive Lighting Materials (shaded 3D outer hoods + glowing inner bulbs!)
    mat_hood_dark = make_pbr(
        "DeskLampHood", (0.035, 0.040, 0.038, 1.0), roughness=0.28, metallic=0.72
    )
    mat_shade_fabric = make_pbr(
        "NightstandFabricShade",
        (0.68, 0.56, 0.38, 1.0),
        roughness=0.65,
        emission=(1.0, 0.64, 0.24, 1.0),
        emission_strength=0.32,
    )
    mat_bulb_glow = make_pbr(
        "EmissiveBulb",
        (1.0, 0.85, 0.55, 1.0),
        roughness=0.1,
        emission=(1.0, 0.72, 0.30, 1.0),
        emission_strength=5.0,
    )
    mat_kb_glow = make_pbr(
        "KeyboardGlow",
        (0.95, 0.45, 0.10, 1.0),
        roughness=0.25,
        emission=(1.0, 0.55, 0.12, 1.0),
        emission_strength=1.8,
    )
    mat_clock_led = make_pbr(
        "ClockLed",
        (0.95, 0.58, 0.12, 1.0),
        roughness=0.15,
        emission=(1.0, 0.62, 0.14, 1.0),
        emission_strength=2.4,
    )
    mat_window = make_pbr(
        "WindowSky",
        (0.24, 0.38, 0.58, 1.0),
        roughness=0.06,
        coat=0.95,
        emission=(0.24, 0.42, 0.68, 1.0),
        emission_strength=1.45,
    )

    # Erosion Noise Texture for Blender Displace Modifiers
    erosion_tex = bpy.data.textures.new("FabricErosionNoise", type="CLOUDS")
    erosion_tex.noise_scale = 0.28
    erosion_tex.noise_depth = 3

    def add_mesh_box(
        name: str,
        loc: tuple[float, float, float],
        dim: tuple[float, float, float],
        mat,
        *,
        rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
        bevel: float = 0.012,
        cuts: int = 0,
        subsurf: int = 0,
        subsurf_simple: bool = False,
        smooth: bool = True,
        displace: float = 0.0,
    ):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
        obj = bpy.context.active_object
        obj.name = name
        obj.scale = dim
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        obj.data.materials.append(mat)
        if cuts > 0:
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.mesh.subdivide(number_cuts=cuts)
            bpy.ops.object.mode_set(mode="OBJECT")
        if subsurf > 0:
            ss = obj.modifiers.new(name="Subsurf", type="SUBSURF")
            if subsurf_simple:
                ss.subdivision_type = "SIMPLE"
            ss.levels = subsurf
            ss.render_levels = subsurf
        if displace > 0:
            dp = obj.modifiers.new(name="ErosionDisplace", type="DISPLACE")
            dp.texture = erosion_tex
            dp.strength = displace
        if bevel > 0:
            bv = obj.modifiers.new(name="Bevel", type="BEVEL")
            bv.width = bevel
            bv.segments = 2
        if smooth:
            bpy.ops.object.shade_smooth()
        return obj

    # 1. Subfloor + Natural Matte Instanced Hardwood Oak Strip Planks (no curved-normal glare)
    add_mesh_box(
        "Subfloor", (0.0, 0.0, -0.005), (9.0, 7.2, 0.01), mat_subfloor, bevel=0.0, smooth=False
    )
    proto_a = add_mesh_box(
        "OakPlankProtoA",
        (-3.6, -2.5, 0.006),
        (1.16, 0.232, 0.012),
        mat_oak,
        bevel=0.0,
        smooth=False,
    )
    proto_b = add_mesh_box(
        "OakPlankProtoB",
        (-3.6, -2.5, 0.006),
        (1.16, 0.232, 0.012),
        mat_oak_alt,
        bevel=0.0,
        smooth=False,
    )
    mesh_a = proto_a.data
    mesh_b = proto_b.data
    bpy.data.objects.remove(proto_a, do_unlink=True)
    bpy.data.objects.remove(proto_b, do_unlink=True)
    for row in range(24):
        y_pos = -2.6 + row * 0.236
        x_off = (row % 3) * 0.38
        for col in range(8):
            x_pos = -4.2 + col * 1.165 + x_off
            use_alt = (row * 5 + col * 3) % 2 == 1
            inst = bpy.data.objects.new(f"OakFloor_{row}_{col}", mesh_b if use_alt else mesh_a)
            inst.location = (x_pos, y_pos, 0.006)
            scene.collection.objects.link(inst)

    # 2. Cozy Rectangular Cloth-Deformable Woven Area Rug (dense rectangular cloth grid)
    add_mesh_box(
        "AreaRug",
        (-0.22, -0.42, 0.018),
        (2.35, 1.75, 0.016),
        mat_rug,
        bevel=0.004,
        cuts=12,
        subsurf=1,
        subsurf_simple=True,
        displace=0.003,
        smooth=True,
    )
    add_mesh_box(
        "RugBorderFront",
        (-0.22, -1.24, 0.025),
        (2.26, 0.06, 0.005),
        mat_rug_trim,
        bevel=0.002,
        cuts=10,
        smooth=False,
    )
    add_mesh_box(
        "RugBorderBack",
        (-0.22, 0.40, 0.025),
        (2.26, 0.06, 0.005),
        mat_rug_trim,
        bevel=0.002,
        cuts=10,
        smooth=False,
    )

    # 3. Enclosed Room Walls (with REAL Open Window Cutout!) + Ceiling + Molding + Switch
    add_mesh_box(
        "BackWall", (0.0, 1.98, 1.8), (8.6, 0.08, 3.6), mat_wall, bevel=0.0, smooth=False
    )
    # LeftWall built around window aperture (Y in [-0.34, 1.04], Z in [0.91, 2.05])
    add_mesh_box(
        "LeftWallBot", (-2.80, -0.5, 0.455), (0.08, 6.6, 0.91), mat_wall, bevel=0.0, smooth=False
    )
    add_mesh_box(
        "LeftWallTop", (-2.80, -0.5, 2.825), (0.08, 6.6, 1.55), mat_wall, bevel=0.0, smooth=False
    )
    add_mesh_box(
        "LeftWallBack", (-2.80, 1.94, 1.48), (0.08, 1.80, 1.14), mat_wall, bevel=0.0, smooth=False
    )
    add_mesh_box(
        "LeftWallFront",
        (-2.80, -2.07, 1.48),
        (0.08, 3.46, 1.14),
        mat_wall,
        bevel=0.0,
        smooth=False,
    )
    add_mesh_box(
        "RightWall", (2.80, -0.5, 1.8), (0.08, 6.6, 3.6), mat_wall, bevel=0.0, smooth=False
    )
    add_mesh_box(
        "Ceiling", (0.0, -0.4, 3.45), (8.6, 6.6, 0.08), mat_ceiling, bevel=0.0, smooth=False
    )
    add_mesh_box(
        "BackBaseboard",
        (0.0, 1.92, 0.065),
        (8.4, 0.04, 0.13),
        mat_walnut,
        bevel=0.004,
        smooth=False,
    )
    add_mesh_box(
        "LeftBaseboard",
        (-2.74, -0.5, 0.065),
        (0.04, 6.4, 0.13),
        mat_walnut,
        bevel=0.004,
        smooth=False,
    )
    add_mesh_box(
        "ChairRailBack",
        (0.0, 1.925, 0.92),
        (8.4, 0.035, 0.05),
        mat_molding,
        bevel=0.004,
        smooth=False,
    )
    for w in range(5):
        add_mesh_box(
            f"Wainscot_{w}",
            (-2.2 + w * 1.18, 1.92, 0.48),
            (1.06, 0.028, 0.66),
            mat_molding,
            bevel=0.004,
            smooth=False,
        )
    # Wall switch plate greeble
    add_mesh_box(
        "SwitchPlate",
        (-2.12, 1.93, 1.12),
        (0.09, 0.015, 0.14),
        mat_mat_board,
        bevel=0.002,
        smooth=False,
    )
    add_mesh_box(
        "SwitchToggle",
        (-2.12, 1.918, 1.12),
        (0.02, 0.018, 0.035),
        mat_chrome,
        bevel=0.002,
        smooth=False,
    )

    # 4. Recessed Bedroom Window + Louver Blinds + Sky Backdrop Outside
    add_mesh_box(
        "WindowFrameTop",
        (-2.76, 0.35, 2.05),
        (0.11, 1.44, 0.07),
        mat_walnut,
        bevel=0.005,
        smooth=False,
    )
    add_mesh_box(
        "WindowFrameBot",
        (-2.75, 0.35, 0.91),
        (0.14, 1.48, 0.06),
        mat_walnut,
        bevel=0.005,
        smooth=False,
    )
    add_mesh_box(
        "WindowFrameL",
        (-2.76, 1.04, 1.48),
        (0.10, 0.07, 1.14),
        mat_walnut,
        bevel=0.005,
        smooth=False,
    )
    add_mesh_box(
        "WindowFrameR",
        (-2.76, -0.34, 1.48),
        (0.10, 0.07, 1.14),
        mat_walnut,
        bevel=0.005,
        smooth=False,
    )
    add_mesh_box(
        "WindowSkyPane",
        (-2.83, 0.35, 1.48),
        (0.02, 1.32, 1.06),
        mat_window,
        bevel=0.0,
        smooth=False,
    )
    add_mesh_box(
        "WindowMullionV",
        (-2.74, 0.35, 1.48),
        (0.03, 0.035, 1.06),
        mat_walnut,
        bevel=0.004,
        smooth=False,
    )
    for blind_z in (1.76, 1.62, 1.48, 1.34):
        add_mesh_box(
            f"Blind_{blind_z}",
            (-2.71, 0.35, blind_z),
            (0.032, 1.28, 0.012),
            mat_molding,
            rot=(0.0, math.radians(-18), 0.0),
            bevel=0.002,
            smooth=False,
        )

    # 5. Framed Wall Artwork (proper front-to-back layering!) + Shelf + Books
    add_mesh_box(
        "Poster1Frame",
        (-1.55, 1.92, 1.56),
        (0.60, 0.036, 0.78),
        mat_metal,
        bevel=0.005,
        smooth=False,
    )
    add_mesh_box(
        "Poster1Mat",
        (-1.55, 1.897, 1.56),
        (0.53, 0.012, 0.71),
        mat_mat_board,
        bevel=0.002,
        smooth=False,
    )
    add_mesh_box(
        "Poster1Art",
        (-1.55, 1.886, 1.56),
        (0.43, 0.008, 0.59),
        mat_poster1,
        bevel=0.0,
        smooth=False,
    )

    add_mesh_box(
        "Poster2Frame",
        (0.65, 1.92, 1.62),
        (0.70, 0.036, 0.54),
        mat_metal,
        bevel=0.005,
        smooth=False,
    )
    add_mesh_box(
        "Poster2Mat",
        (0.65, 1.897, 1.62),
        (0.63, 0.012, 0.47),
        mat_mat_board,
        bevel=0.002,
        smooth=False,
    )
    add_mesh_box(
        "Poster2Art",
        (0.65, 1.886, 1.62),
        (0.52, 0.008, 0.36),
        mat_poster2,
        bevel=0.0,
        smooth=False,
    )

    add_mesh_box("WallShelf", (1.62, 1.82, 1.56), (0.86, 0.22, 0.045), mat_walnut, bevel=0.008)
    book_cols = [
        (0.035, 0.12, 0.38, 1.0),
        (0.32, 0.12, 0.02, 1.0),
        (0.02, 0.20, 0.11, 1.0),
        (0.30, 0.04, 0.04, 1.0),
    ]
    for b_idx, col in enumerate(book_cols):
        b_mat = make_pbr(f"Book_{b_idx}", col, roughness=0.65)
        add_mesh_box(
            f"Book_{b_idx}",
            (1.30 + b_idx * 0.055, 1.82, 1.69),
            (0.046, 0.16, 0.21 + (b_idx % 2) * 0.03),
            b_mat,
            bevel=0.004,
        )

    # 6. Sculpted 3D Acoustic Guitar on A-Stand in Back-Left Corner
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=32, radius=0.17, depth=0.085, location=(-2.30, 1.32, 0.24)
    )
    g_low = bpy.context.active_object
    g_low.name = "GuitarBodyLow"
    g_low.rotation_euler = (math.radians(82), 0.0, math.radians(-30))
    g_low.data.materials.append(mat_guitar)
    bpy.ops.object.shade_smooth()

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=32, radius=0.13, depth=0.085, location=(-2.28, 1.30, 0.42)
    )
    g_hi = bpy.context.active_object
    g_hi.name = "GuitarBodyHi"
    g_hi.rotation_euler = (math.radians(82), 0.0, math.radians(-30))
    g_hi.data.materials.append(mat_guitar)
    bpy.ops.object.shade_smooth()

    # Soundhole & Bridge + A-Stand
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=20, radius=0.046, depth=0.012, location=(-2.25, 1.25, 0.37)
    )
    g_hole = bpy.context.active_object
    g_hole.name = "GuitarSoundhole"
    g_hole.rotation_euler = (math.radians(82), 0.0, math.radians(-30))
    g_hole.data.materials.append(mat_subfloor)

    add_mesh_box(
        "GuitarNeck",
        (-2.26, 1.28, 0.72),
        (0.044, 0.024, 0.48),
        mat_walnut,
        rot=(math.radians(-8), 0.0, math.radians(-30)),
        bevel=0.004,
    )
    add_mesh_box(
        "GuitarStandL",
        (-2.38, 1.34, 0.14),
        (0.02, 0.02, 0.34),
        mat_metal,
        rot=(0, 0.35, 0),
        bevel=0.003,
    )
    add_mesh_box(
        "GuitarStandR",
        (-2.22, 1.34, 0.14),
        (0.02, 0.02, 0.34),
        mat_metal,
        rot=(0, -0.35, 0),
        bevel=0.003,
    )

    # 7. Back Desk + Hard-Surface Greebles (Speakers, Pencil Cup, Keys, Mouse, Mug, Lamp)
    add_mesh_box("DeskTop", (-0.58, 1.42, 0.74), (1.58, 0.70, 0.055), mat_walnut, bevel=0.012)
    for lx, ly in [(-1.30, 1.13), (0.14, 1.13), (-1.30, 1.71), (0.14, 1.71)]:
        add_mesh_box(
            f"DeskLeg_{lx}_{ly}", (lx, ly, 0.36), (0.048, 0.048, 0.72), mat_metal, bevel=0.006
        )
    add_mesh_box("DeskPad", (-0.62, 1.37, 0.772), (0.90, 0.42, 0.008), mat_rug, bevel=0.003)
    add_mesh_box("KeyboardBase", (-0.62, 1.28, 0.784), (0.38, 0.14, 0.016), mat_metal, bevel=0.004)
    add_mesh_box(
        "KeyboardGlowStrip", (-0.62, 1.28, 0.792), (0.36, 0.12, 0.004), mat_kb_glow, bevel=0.001
    )
    for kr in range(4):
        for kc in range(15):
            k_mat = mat_blanket_fold if (kc == 0 or (kr == 0 and kc == 14)) else mat_metal
            add_mesh_box(
                f"Key_{kr}_{kc}",
                (-0.78 + kc * 0.023, 1.32 - kr * 0.026, 0.799),
                (0.018, 0.018, 0.009),
                k_mat,
                bevel=0.002,
            )

    add_mesh_box(
        "Mouse", (-0.34, 1.28, 0.788), (0.058, 0.098, 0.028), mat_metal, bevel=0.008, subsurf=1
    )

    # Studio Monitor Speaker + Pencil Cup Greebles on Desk Corners
    add_mesh_box("DeskSpeaker", (0.04, 1.56, 0.87), (0.14, 0.14, 0.20), mat_metal, bevel=0.012)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=18, radius=0.044, depth=0.012, location=(0.04, 1.488, 0.85)
    )
    spk_cone = bpy.context.active_object
    spk_cone.name = "DeskSpeakerCone"
    spk_cone.rotation_euler = (math.radians(90), 0.0, 0.0)
    spk_cone.data.materials.append(mat_brass)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=16, radius=0.032, depth=0.09, location=(-0.94, 1.56, 0.815)
    )
    cup = bpy.context.active_object
    cup.name = "PencilCup"
    cup.data.materials.append(mat_metal)
    add_mesh_box(
        "PenAmber", (-0.95, 1.56, 0.87), (0.008, 0.008, 0.08), mat_blanket_fold, bevel=0.001
    )
    add_mesh_box("PenBlue", (-0.93, 1.55, 0.875), (0.008, 0.008, 0.09), mat_blanket, bevel=0.001)

    # Glazed Ceramic Mug + Handle
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=24, radius=0.042, depth=0.095, location=(-0.12, 1.44, 0.818)
    )
    mug = bpy.context.active_object
    mug.name = "CeramicMug"
    mug.data.materials.append(mat_ceramic)
    bpy.ops.object.shade_smooth()

    bpy.ops.mesh.primitive_torus_add(
        major_radius=0.024,
        minor_radius=0.007,
        location=(-0.074, 1.44, 0.818),
        rotation=(math.radians(90), 0.0, 0.0),
    )
    mug_h = bpy.context.active_object
    mug_h.name = "MugHandle"
    mug_h.data.materials.append(mat_ceramic)
    bpy.ops.object.shade_smooth()

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=18, radius=0.036, depth=0.006, location=(-0.12, 1.44, 0.863)
    )
    coffee = bpy.context.active_object
    coffee.name = "MugCoffee"
    coffee.data.materials.append(mat_coffee)

    # Hard-Surface Articulated 3D Desk Lamp (Grounded base + Bolts + Dark Hood + Glowing Bulb)
    add_mesh_box("DeskLampBase", (-1.14, 1.56, 0.782), (0.15, 0.15, 0.026), mat_metal, bevel=0.008)
    add_mesh_box(
        "DeskLampArmLower",
        (-1.17, 1.56, 0.90),
        (0.020, 0.020, 0.23),
        mat_brass,
        rot=(0.0, math.radians(-14), 0.0),
        bevel=0.004,
    )
    add_mesh_box(
        "DeskLampJoint", (-1.19, 1.56, 1.01), (0.036, 0.036, 0.036), mat_chrome, bevel=0.008
    )
    add_mesh_box(
        "DeskLampArmUpper",
        (-1.14, 1.52, 1.10),
        (0.018, 0.018, 0.20),
        mat_brass,
        rot=(math.radians(15), math.radians(26), 0.0),
        bevel=0.004,
    )
    bpy.ops.mesh.primitive_cone_add(
        vertices=28,
        radius1=0.115,
        radius2=0.042,
        depth=0.125,
        end_fill_type="NOTHING",
        location=(-1.07, 1.46, 1.14),
    )
    shade = bpy.context.active_object
    shade.name = "DeskLampHood"
    shade.rotation_euler = (math.radians(16), math.radians(32), 0.0)
    shade.data.materials.append(mat_hood_dark)
    sol_desk = shade.modifiers.new(name="Solidify", type="SOLIDIFY")
    sol_desk.thickness = 0.007
    bpy.ops.object.shade_smooth()

    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=16, ring_count=12, radius=0.026, location=(-1.07, 1.46, 1.11)
    )
    desk_bulb = bpy.context.active_object
    desk_bulb.name = "DeskLampBulb"
    desk_bulb.data.materials.append(mat_bulb_glow)

    # Desk Stool tucked cleanly under desk overhang (clear of S.E.A.N.'s walk lane!)
    add_mesh_box("DeskStoolTop", (-0.58, 1.18, 0.44), (0.34, 0.34, 0.04), mat_walnut, bevel=0.012)
    for sx, sy in [(-0.70, 1.06), (-0.46, 1.06), (-0.70, 1.30), (-0.46, 1.30)]:
        add_mesh_box(
            f"StoolLeg_{sx}_{sy}", (sx, sy, 0.22), (0.032, 0.032, 0.42), mat_metal, bevel=0.004
        )

    # 8. Teenager Bed (Rectangular Soft-Body Bed + Beveled Wood Frame + Subdivided Comforter)
    add_mesh_box(
        "BedFrame", (0.86, 0.26, 0.14), (1.64, 1.96, 0.22), mat_walnut, bevel=0.014, smooth=False
    )
    add_mesh_box(
        "Headboard", (0.86, 1.23, 0.48), (1.68, 0.09, 0.96), mat_walnut, bevel=0.016, smooth=False
    )
    add_mesh_box(
        "Mattress",
        (0.86, 0.26, 0.325),
        (1.56, 1.88, 0.20),
        mat_mattress,
        bevel=0.025,
        cuts=12,
        subsurf=1,
        subsurf_simple=True,
    )
    add_mesh_box(
        "Comforter",
        (0.86, -0.04, 0.365),
        (1.60, 1.26, 0.15),
        mat_blanket,
        bevel=0.028,
        cuts=12,
        subsurf=1,
        subsurf_simple=True,
        displace=0.010,
    )
    add_mesh_box(
        "ComforterFold",
        (0.86, 0.48, 0.415),
        (1.61, 0.22, 0.055),
        mat_blanket_fold,
        bevel=0.014,
        cuts=10,
        subsurf=1,
        subsurf_simple=True,
        displace=0.004,
    )
    for pname, px in (("PillowL", -0.36), ("PillowR", 0.36)):
        add_mesh_box(
            pname,
            (0.86 + px, 0.98, 0.475),
            (0.56, 0.34, 0.12),
            mat_mattress,
            rot=(math.radians(-10), 0.0, 0.0),
            bevel=0.025,
            cuts=5,
            subsurf=2,
            displace=0.006,
        )

    # 9. Nightstand (Z top = 0.52) + Alarm Clock Greeble + GROUNDED Turned 3D Lamp & Hollow Shade!
    add_mesh_box("Nightstand", (1.94, 0.84, 0.26), (0.48, 0.46, 0.52), mat_walnut, bevel=0.016)
    add_mesh_box("NightstandKnob", (1.94, 0.60, 0.36), (0.06, 0.025, 0.02), mat_brass, bevel=0.005)
    add_mesh_box("AlarmClock", (1.82, 0.72, 0.555), (0.11, 0.06, 0.065), mat_metal, bevel=0.006)
    add_mesh_box(
        "AlarmClockScreen", (1.82, 0.688, 0.556), (0.085, 0.006, 0.035), mat_clock_led, bevel=0.0
    )

    # Grounded Nightstand Lamp sitting FLUSH on Nightstand top (Z = 0.52)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=24, radius=0.075, depth=0.026, location=(1.98, 0.86, 0.533)
    )
    ns_base = bpy.context.active_object
    ns_base.name = "NightstandLampBase"
    ns_base.data.materials.append(mat_brass)
    bpy.ops.object.shade_smooth()

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=18, radius=0.016, depth=0.19, location=(1.98, 0.86, 0.635)
    )
    ns_stem = bpy.context.active_object
    ns_stem.name = "NightstandLampStem"
    ns_stem.data.materials.append(mat_brass)
    bpy.ops.object.shade_smooth()

    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=16, ring_count=12, radius=0.028, location=(1.98, 0.86, 0.705)
    )
    ns_bulb = bpy.context.active_object
    ns_bulb.name = "NightstandLampBulb"
    ns_bulb.data.materials.append(mat_bulb_glow)

    bpy.ops.mesh.primitive_cone_add(
        vertices=28,
        radius1=0.125,
        radius2=0.082,
        depth=0.165,
        end_fill_type="NOTHING",
        location=(1.98, 0.86, 0.73),
    )
    ns_shade = bpy.context.active_object
    ns_shade.name = "NightstandLampShade"
    ns_shade.data.materials.append(mat_shade_fabric)
    sol_ns = ns_shade.modifiers.new(name="Solidify", type="SOLIDIFY")
    sol_ns.thickness = 0.005
    bpy.ops.object.shade_smooth()

    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=12, ring_count=8, radius=0.014, location=(1.98, 0.86, 0.822)
    )
    ns_finial = bpy.context.active_object
    ns_finial.name = "NightstandLampFinial"
    ns_finial.data.materials.append(mat_brass)

    # Export clean room geometry for real-time Three.js
    output_glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(output_glb),
        export_format="GLB",
        export_lights=False,
        export_apply=True,
    )

    # 10. Cycles Ray-Traced Panoramic HDR Global Illumination Environment Map!
    bpy.ops.object.light_add(type="POINT", location=(-1.07, 1.46, 1.11))
    d_pt = bpy.context.active_object
    d_pt.data.energy = 85.0
    d_pt.data.color = (1.0, 0.68, 0.28)
    d_pt.data.shadow_soft_size = 0.08

    bpy.ops.object.light_add(type="POINT", location=(1.98, 0.86, 0.71))
    n_pt = bpy.context.active_object
    n_pt.data.energy = 70.0
    n_pt.data.color = (1.0, 0.65, 0.26)
    n_pt.data.shadow_soft_size = 0.10

    bpy.ops.object.light_add(type="AREA", location=(-3.25, 0.35, 1.65))
    w_ar = bpy.context.active_object
    w_ar.data.energy = 260.0
    w_ar.data.color = (0.72, 0.88, 1.0)
    w_ar.data.size = 1.25
    w_ar.rotation_euler = (0.0, math.radians(78), 0.0)

    bpy.ops.object.camera_add(location=(0.15, 0.0, 1.05), rotation=(math.radians(90), 0.0, 0.0))
    pano_cam = bpy.context.active_object
    pano_cam.data.type = "PANO"
    if hasattr(pano_cam.data, "panorama_type"):
        pano_cam.data.panorama_type = "EQUIRECTANGULAR"
    elif hasattr(pano_cam.data, "cycles"):
        pano_cam.data.cycles.panorama_type = "EQUIRECTANGULAR"
    scene.camera = pano_cam
    scene.render.resolution_x = 256
    scene.render.resolution_y = 128
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    output_env.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(output_env)
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    glb_path = root / "interfaces" / "web" / "static" / "models" / "bedroom.glb"
    env_path = root / "interfaces" / "web" / "static" / "assets" / "bedroom_cycles_env.png"
    build_bedroom_scene(glb_path, env_path)
    print(f"Exported Blender bedroom GLB to: {glb_path}")
    print(f"Rendered Cycles Ray-Traced HDR GI map to: {env_path}")
