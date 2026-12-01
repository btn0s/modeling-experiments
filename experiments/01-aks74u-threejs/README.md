# Experiment 01 — Programmatic Tactical AKS-74U in Modular Three.js

A complete game-ready hard-surface weapon asset (**43,945 triangles**, **47 meshes**, **7 shared PBR materials**, **13 embedded 1K/2K PNG maps**, plus **LOD1** and **Collision** `.glb` variants) authored **100% in procedural JavaScript / Three.js** without external 3D modeling software, refined iteratively against a single handheld reference photograph, and verified end-to-end in both Three.js `GLTFLoader` and headless **Blender 5.2 LTS**.

**Live 3D Inspection Viewer:** **[modeling-experiments.pages.dev/01-aks74u-threejs/](https://modeling-experiments.pages.dev/01-aks74u-threejs/)** · [All Experiments Hub](https://modeling-experiments.pages.dev)

| Primary Reference Photograph (`reference.jpg`) | Final Programmatic Three.js Asset (`43,945` tris) |
|---|---|
| ![Primary Reference Photograph](./reference.jpg) | ![Final Refined PBR Asset](./renders/after_final/after_reference.jpg) |

| Pass 1 Gross Blockout (`1,012` tris) | Refined Neutral-Gray Clay (`43,925` tris) |
|---|---|
| ![Pass 1 Gross Proportions](./renders/after_final/pass1_reference.jpg) | ![Refined Neutral-Gray Clay](./renders/after_gray/gray_reference.jpg) |

---

## 1. Goal & Programmatic Architecture

This experiment tests how far pure code-driven hard-surface modeling in **Three.js** can be pushed toward AAA first-person weapon fidelity when guided by deterministic headless inspection renders and strict geometric hygiene gates:

- **11 Modular Component Builders + Hinged Child Group**: Every functional sub-assembly lives in its own module under [`src/components/`](./src/components/), returning a named `THREE.Group` positioned at its true mechanical animation pivot and assembled by [`src/assembleWeapon.js`](./src/assembleWeapon.js) beneath `TacticalCompactCarbine_AKS74U`. Static sub-parts within each component are merged per material (`BufferGeometryUtils.mergeGeometries`) so each assembly stays independently selectable, hideable, explodable, and animatable while keeping single-pass asset draw calls down to **47**.
- **Metric Coordinate Convention & Centralized Config**: `1.0 unit = 1.0 meter` (`0.917 m × 0.370 m × 0.063 m` verified world bounds), `+X` forward along the barrel bore axis, `+Y` upward (`Y = 0` along the bore axis), `+Z` right-hand side (ejection port, selector, `РП-1` charging knob, `Б-12` cantilevered rail), with `(0, 0, 0)` at the front face of the stamped receiver. Proportions, pivots, and exploded offsets live in [`src/config/weaponConfig.js`](./src/config/weaponConfig.js).
- **5 Progressive Modeling Passes & 3 Export Variants**: Every builder supports `pass = 1..5` (from `1,012`-triangle gross blockout boxes up to full beveled, Fastener-populated PBR) and `detailLevel = 'high' | 'lod1' | 'collision'`.
- **Zero-Dependency Procedural Texture & ORM Generator**: [`scripts/generateTextures.mjs`](./scripts/generateTextures.mjs) deterministically synthesizes all 13 PNG maps (1K tileable steel, aluminum, and polymer sets + 2K swirled AG-4S bakelite/wood and 2K laser-ablated markings) using pure Node `zlib` raw PNG encoding—requiring zero native canvas or image binaries.
- **Clean-Scene & External Engine Verification**: [`scripts/exportGlb.mjs`](./scripts/exportGlb.mjs) exports binary `.glb` containers with embedded PNGs, packed glTF 2.0 `metallicRoughnessTexture` (`R = AO`, `G = Roughness`, `B = Metalness`), and `COLOR_0` vertex wear; [`scripts/verifyGlb.mjs`](./scripts/verifyGlb.mjs) reopens `tactical_aks74u.glb` in both Three.js `GLTFLoader` and headless **Blender 5.2 LTS** (`bpy.ops.import_scene.gltf`) to guarantee `0` degenerate normals, `100%` positive signed mesh volumes, and zero leaked viewer lights/cameras.

### Component Hierarchy & Triangle Breakdown

| Node Name | Module | Local Pivot `(x, y, z)` | High Tris | Mechanical Role & Sculpted Hard-Surface Features |
|---|---|---|---:|---|
| `MainBody` | [`mainBody.js`](./src/components/mainBody.js) | `[0.000, 0.000, 0.000]` | 7,763 | Stamped AKS-74U receiver shell, domed trunnion rivets, magwell dimples, serrated recoil-spring guide tang, `-Z` 3-pocket riveted Warsaw Pact dovetail rail + rear-left folding hinge knuckles & pin. |
| `↳ UpperCover` | [`mainBody.js`](./src/components/mainBody.js) | `[0.002, 0.018, 0.000]` | *(in MainBody)* | Hinged top dust cover: analytical smooth arch loft + sharp longitudinal stamped creases, shallow lower rib, `55°` rear slope, watertight `10.8 × 8.3 mm` recoil-tang clearance slot. |
| `StockAssembly` | [`stockAssembly.js`](./src/components/stockAssembly.js) | `[-0.256, -0.011, -0.016]` | 5,608 | Left-folding Zenitco `ПТ-3` telescopic stock: curled C-lip cheek riser, flat `ПТ-3` gusset with 3 open diagonal slots, 8 × `45°` beam flutes, cog-free smooth concentric `ЗЕНИТ` boss, bulbous pin-holed rubber buttpad. |
| `PistolGrip` | [`pistolGrip.js`](./src/components/pistolGrip.js) | `[-0.203, -0.039, 0.000]` | 2,036 | Outward-wound elliptical AG-4S bakelite loft (`11.3°` rake), upper collar band, 4-sided raised checkering border around 2K `11 × 28` diamond pyramids, flat flared pommel lip. |
| `TriggerGuardAndControls` | [`triggerGuardAndControls.js`](./src/components/triggerGuardAndControls.js) | `[0.000, 0.000, 0.000]` | 2,808 | `1.7 mm` stamped trigger guard loop, crescent trigger, U-tower paddle mag catch, 3D spearhead safety selector + 3-step pivot boss, knurled `РП-1` charging handle (`www.zenitco.ru`). |
| `Magazine` | [`magazine.js`](./src/components/magazine.js) | `[-0.015, -0.042, 0.000]` | 1,580 | Rock-and-lock 5.45×39 curved polymer body (`R = 0.61 m`), flush magwell entry + front lug notch, `~0.6 mm` forward mold step band with 9 witness ticks, `2.4 mm` stamped floorplate lip. |
| `HandguardAndRails` | [`handguardAndRails.js`](./src/components/handguardAndRails.js) | `[0.000, 0.000, 0.000]` | 7,772 | Stepped CNC `Б-11` lower chassis (6 tight diagonal louvers + 2 rear cutouts + 8 drilled spine holes) + `Б-12` upper bridge (7 tight louvers + `5.3 mm` open T-slot side-rail undercuts) + crowned AKSU wood gas-tube inset. |
| `OpticAndMount` | [`opticAndMount.js`](./src/components/opticAndMount.js) | `[-0.074, 0.044, 0.000]` | 5,256 | Rounded D-shaped Krinkov rear-sight protector ears + 2-screw black rail clamp + pierced front pivot strut; planar-cheek EOTech hood, teardrop/circular turret wells, dichroic AR glass, sloped trapezoidal battery box. |
| `UpperAccessory` | [`upperAccessory.js`](./src/components/upperAccessory.js) | `[0.058, 0.048, 0.000]` | 3,146 | Stepped CNC `Перст-4` laser module: rear lanyard loop, scalloped 3D split-slot screw boss, sunken `ПР` monogram pocket, front swell + tethered `C` rubber plug, angled knurled turret + wire bail, 3D top fire pad/selector/LED. |
| `ForwardGrip` | [`forwardGrip.js`](./src/components/forwardGrip.js) | `[0.096, -0.046, 0.000]` | 2,180 | Straight Zenitco `РК` vertical shaft (`50 mm`, `~89.7°`), straddle-milled `±13 mm` flat side cheeks, 2 interrupted lathe grooves, 2-bolt counterbored clamp, planar front gusset, `35°` bottom miter cut. |
| `FrontSightAndGasBlock` | [`frontSightAndGasBlock.js`](./src/components/frontSightAndGasBlock.js) | `[0.138, 0.000, 0.000]` | 2,316 | Exposed barrel + M24×1.5 thread sleeve, U-shaped sight ears with rectangular windage-drum recess, protruding spring-loaded muzzle-device detent plunger pin, pinned split-ear lower clamp lug. |
| `Suppressor` | [`suppressor.js`](./src/components/suppressor.js) | `[0.162, 0.000, 0.000]` | 3,480 | Sharp `90°` rear bulkhead + `2.5 mm` stepped lip, conical swell (`0.28–0.36 L`), circumferential lathe groove (`0.44 L`), seam-free cylindrical UVs + thermal `COLOR_0` gradient, flat front face with `2.2 mm` bevel & recessed baffle. |

| Exploded 11-Part Hierarchy | LOD 1 (`26,815` tris) | Collision Proxy (`144` tris) | Interactive Viewer UI |
|---|---|---|---|
| ![Exploded Hierarchy](./renders/after_final/final_exploded.jpg) | ![LOD 1](./renders/after_final/final_lod1.jpg) | ![Collision Proxy](./renders/after_final/final_collision.jpg) | ![Viewer UI](./renders/after_final/final_viewer_ui.jpg) |

| Variant | Exported GLB | File Size | Triangles | Meshes (Asset Draw Calls) | Viewer Render Calls (Studio) | Materials |
|---|---|---:|---:|---:|---:|---:|
| **High Detail** | `public/exports/tactical_aks74u.glb` | 23.58 MB | **43,945** | **47** (`39` clay) | **47–48** (`43` in FPS) | **7** |
| **Reduced Detail (LOD 1)** | `public/exports/tactical_aks74u_lod1.glb` | 21.43 MB | **26,815** | **46** | **47** | **7** |
| **Collision Proxy** | `public/exports/tactical_aks74u_collision.glb` | 18.7 KB | **144** | **9** | **10** | **1** |

---

## 2. Pass 1 → v1 Baseline → v2 7-Zone Forensic Audit

Full-frame renders (`2000×1721`) hide dozens of millimeter-scale silhouette and machining errors. After locking a landmark-calibrated reference camera (`fov = 30.6°`, `roll = 35.3°`) against `reference.jpg` and rendering the `v1` baseline (`36,616` tris), we sliced the `2000×1721` canvas into **seven 1:1 pixel-identical diagnostic zones** (`renders/fg_*_zoom.jpg` and `.audit/{A..F}_{ref,gray,pbr}.jpg`).

Inspecting those 1:1 crops side by side exposed major invented forms in `v1` that were rebuilt across parallel component passes:

1. **Zenitco `РК` Foregrip (`ForwardGrip`)**: `v1` modeled an extruded polygon slab, and an early loft iteration curved the spine into a flared "boot". Measuring vectors directly on `fg_ref_zoom.jpg` proved the grip is a **straight lathe-turned vertical cylinder (`~89.7°` to the rail)** with straddle-milled `±13 mm` flat side cheeks, two lathe grooves interrupted across the flat cheek, a sharp two-bolt counterbored clamp, a planar triangular front gusset, and a flat **`35°` bottom miter cut** (which appears horizontal only because the rifle is tilted `35.3°` in the photo!).
2. **Suppressor & Gas Block (`Zone F`)**: `v1` invented a `9 mm` bulbous rounded front dome and a `10 mm` spanner-notched rear collar. The photo shows a straight cylinder ending in a **flat front face with a tight `2.2 mm` machined radius**, a **sharp `90°` rear face** right against the M24×1.5 threads, a protruding spring-loaded **muzzle-device detent plunger**, and a **pinned split-ear lower gas-block clamp lug**.
3. **`Б-11`/`Б-12` Handguard & `Перст-4` (`Zone E`)**: Replaced 5 sparse slots with **7 upper and 6 lower closely-spaced diagonal louvers** + 2 rear geometric lightening cutouts, punched **8 circular lightening holes** along the bottom Picatinny spine above the foregrip clamp, carved **`5.3 mm` open 3D T-slot recoil undercuts** beneath the 4 `Б-12 "КЛАССИКА"` side-rail teeth, reversed inward wood-inset winding, and sculpted the stepped CNC `Перст-4` housing (rear lanyard loop, scalloped 3D split-slot screw boss, sunken `ПР` pocket, tethered `C` rubber port plug, angled knurled turret with wire bail, and 3D top fire pad/selector/LED).
4. **EOTech & Hinged Krinkov Mount (`Zone C`)**: Replaced `v1`'s glossy black cylindrical battery tube and monolithic olive mount slab with a **sloped-side trapezoidal battery housing**, asymmetric teardrop rear + circular front turret counterbores, 3 countersunk hood screws, a separate 2-screw black rail clamp over **tall rounded D-shaped AKS-74U rear-sight protector ears**, and a right-handed first-person (`fps`) camera preset (`eye` on `-Z` so the carbine sits in the right shoulder).
5. **Receiver, AG-4S Grip, Controls & Magazine (`Zones B & D`)**: Removed the invented rectangular cuff block at the top of the magazine so it enters the magwell flush, added the continuous `~0.6 mm` forward mold step band + 9 witness ticks and thin `2.4 mm` floorplate lip; fixed inside-out swept-ring winding (`signedVol > 0` enforced on every closed mesh); replaced the glare-catching domed grip base with a flat flared bakelite pommel lip and 4-sided raised checkering border; thinned the trigger guard to `1.7 mm`; and built a 3-pocket riveted **Warsaw Pact dovetail side-rail** + folding hinge knuckles on the unseen `-Z` receiver wall for first-person play.
6. **`ПТ-3` Stock (`Zone A`)**: Replaced the faceted cheek crown and cog-toothed hinge dial with a smooth circular-arch cheek saddle + curled front C-lip flowing cleanly into the flat `ПТ-3` side plate (keeping bevel normals strictly separated so flat plates stay razor-flat), 8 × `45°` milled beam flutes, a **smooth lathe-turned concentric `ЗЕНИТ` medallion boss**, and a stepped matte-rubber buttpad tucked below the top-rear notch.

| Foregrip · Photo (`340×310`) | Foregrip · v1 Slab | Foregrip · Refined Clay | Foregrip · Final PBR |
|---|---|---|---|
| ![Ref Foregrip](./renders/fg_ref_zoom.jpg) | ![Before Foregrip](./renders/fg_before_zoom.jpg) | ![Clay Foregrip](./renders/fg_gray_zoom.jpg) | ![Final Foregrip](./renders/fg_after_zoom.jpg) |

---

## 3. Post-Mortem: The 2D Outline-Matching Trap & "Melty" Normals (`v2` vs. `v3`)

During a second self-audit, overlaying cyan render edges onto `reference.jpg` (`overlay_edges.jpg`) showed `50–90 px` of 2D offset on the optic, `Перст-4`, pistol grip, and foregrip relative to the handheld photograph. We ran an experiment (`v3`) that solved exact unprojected 3D `(X, Y)` coordinates for 26 photo landmarks (`< 3.2 px` residual across the entire canvas) and raised `UpperCover` normal smoothing to `creaseDeg = 86°` to eliminate facet lines in first-person view.

| Pre-Alignment Edge Overlay (`50–90 px` offset vs. handheld photo) | Forced 2D Landmark Lock (`v3`, `< 3.2 px` 2D residual) |
|---|---|
| ![v2 Edge Overlay](./renders/audit_v2/overlay_edges.jpg) | ![v3 Edge Overlay](./renders/audit_v3/overlay_edges_v3.jpg) |

Comparing `v2` and `v3` side by side on component-centered crops immediately exposed **two classic 3D modeling traps**:

1. **The Single-Photo Perspective Unprojection Trap**: `reference.jpg` is not an orthographic blueprint—it is a handheld close-range smartphone/camera shot of a rifle resting at an angle on a soft sofa cushion, with lens distortion and unmodeled out-of-plane tilt. Forcing a rigid 3D CAD assembly to hit every 2D pixel corner of a perspectively foreshortened photo **baked camera error into the 3D proportions of the parts themselves**:
   - The sleek waisted `11.3°` AK bakelite pistol grip became a thick, chunky `14.2°` brick (`cmp_pistol_grip.jpg`).
   - Raising the `Б-11` lower rail `+15.5 mm` and dropping the miter toe to hit the photo pixels stretched the compact `50 mm` stubby `РК-6` foregrip to `74 mm` (`+48%` taller, `cmp_foregrip.jpg`).
   - Forcing the EOTech hood crest and dials to hit foreshortened upper-left pixels hunched the hood and narrowed its square holographic window (`cmp_eotech.jpg`).
2. **The Over-Welded "Melty" Normal Trap**: Raising `computeAngleWeightedNormals` to `86°` on `UpperCover` removed FPS facet lines on the curved shoulder, but ALSO welded across the intentional `~42°` stamped longitudinal sheet-metal bends—turning crisp stamped Russian steel into puffy, pillow-shaded plastic (`cmp_fps.jpg`).

| Grip Distortion (`v2` Left vs. `v3` Right) | Foregrip Stretch (`v2` Left vs. `v3` Right) |
|---|---|
| ![Grip v2 vs v3](./renders/compare_v2_v3/cmp_pistol_grip.jpg) | ![Foregrip v2 vs v3](./renders/compare_v2_v3/cmp_foregrip.jpg) |

| EOTech Hood Stretch (`v2` Left vs. `v3` Right) | Over-Welded "Melty" Cover Creases (`v2` Left vs. `v3` Right) |
|---|---|
| ![EOTech v2 vs v3](./renders/compare_v2_v3/cmp_eotech.jpg) | ![FPS v2 vs v3](./renders/compare_v2_v3/cmp_fps.jpg) |

**The Fix**: We restored the **exact `0.917 m` `v2` proportions and crisp `22°–36°` hard-surface split creases**, and surgically ported over *only* the non-distorting 3D mechanical details (`5.3 mm` open `Б-12` T-slots, D-shaped Krinkov rear-sight ears, 3D `Перст-4` top controls, smooth concentric `ЗЕНИТ` boss, muzzle detent plunger, and 3-pocket `-Z` Warsaw Pact dovetail rail).

---

## 4. Solving Dust-Cover Stitching, Packed glTF ORM, 3D Curvature Wear & Dark-Studio HDRI

With proportions and hard creases locked, close inspection of the right-handed First-Person (`-Z`) render revealed three subtle shading/material defects:
1. Diagonal sawtooth **"zipper stitching"** on the curved left shoulder of the `55°` `UpperCover` rear slope.
2. `recoilBtn` poking blindly through an uncut `UpperCover` rear skirt with an awkward `1.6 mm` receiver shelf.
3. Washed-out, uniform chalky-grey metal reflections and a faint cylindrical UV wrap seam on the suppressor.

| Before Materials, Wear & Dust-Cover Pass (`-Z` FPS) | After Analytical Loft, Slotted Tang, ORM & Softbox HDRI |
|---|---|
| ![Before FPS Crop](./renders/materials_pass/before_fps_crop.jpg) | ![After FPS Crop](./renders/materials_pass/after_fps_crop.jpg) |

### How Each Was Solved

- **Analytical Grid Normals + Continuous Sheet-Metal UVs + Stamped Recoil Slot (`mainBody.js`, `geometryHelpers.js`)**:
  - *Why the zipper happened*: On the doubly-curved `55°` rear shoulder, rectangular loft quads twist slightly, causing the two triangles of the same quad to differ by `30°–38°` across their shared diagonal—right on the boundary of `computeAngleWeightedNormals(..., 34)` so alternating quads split and welded in a sawtooth pattern. Worse, `applyTriplanarBoxUVs` jumped discontinuously between `XY`, `XZ`, and `ZY` UV projections where `|nx| ≈ |nz|`, blowing up tangent-space normal-map derivatives.
  - *Solution*: Subdivided the `55°` slope with intermediate X stations, computed **piecewise-smooth analytical grid normals** $(\partial P/\partial s) \times (\partial P/\partial x)$ directly on the `(ix, ip)` loft (`0.0000°` shared-diagonal jump!) while duplicating vertices *only* along intentional stamped longitudinal creases (`42.6°` slope-to-crown bend and mid-cover step-arch), assigned **continuous `(x, cumulativeArchArcLength)` UVs**, unwrapped `-π/+π` seams per triangle in `applyCylindricalXUVs`, extended the rear cover skirt flush to `X = -0.2556`, and carved a **2-manifold `10.8 × 8.3 mm` stamped clearance slot** (`0` open boundary edges) around a 4-ribbed AK recoil-spring tang.
- **True glTF 2.0 Packed ORM (`R = AO`, `G = Roughness`, `B = Metalness`) & 2K Detail Maps (`generateTextures.mjs`, `materialLibrary.js`, `exportGlb.mjs`)**:
  - *Why dark metal looked chalky*: A uniform scalar `metalness = 0.42` sits in physically implausible "pewter mud"—too metallic for matte phosphate/anodizing (`F0` becomes bright grey everywhere), yet too dielectric for bare worn steel edges.
  - *Solution*: Packed true 3-channel ORM PNGs bound simultaneously to `aoMap`, `roughnessMap`, and `metalnessMap` (`roughness: 1.0, metalness: 1.0` in both Three.js and exported `.glb`):
    - **Russian Nigrosine / Phosphate Steel (`steel_*`, 1K)**: `#272a27` charcoal-olive base, dielectric phosphate coat (`B ≈ 0.14–0.18`), gun-oil wipe clouds (`G ≈ 0.41` oiled vs. `0.74` dry), and bare gunmetal handling hairlines (`B ≈ 0.84, G ≈ 0.30`).
    - **Type III Hard-Coat Anodized Aluminum (`alu_*`, 1K)**: `#23262b` graphite-slate CNC finish (`B ≈ 0.22, G ≈ 0.40–0.66`) with silver-slate edge breakthroughs (`B ≈ 0.84, G ≈ 0.27`).
    - **Glass-Filled Polyamide (`polymer_*`, 1K)**: `#18191c` pure dielectric (`B ≈ 0.02`) with EDM mold stipple and satin mold-flow breakup (`G ≈ 0.49–0.76`).
    - **2K Swirled AG-4S Bakelite (`bakelite_*`, 2K) & 2K Laser Markings (`markings_albedo.png`, 2K)**: Rich amber-oxblood phenolic fiber streaks (`G ≈ 0.35` palm-rubbed vs. `0.66` worn collar), crisp `11 × 28` 4-faceted diamond checkering with V-groove AO, warm off-white `#d8d5cc` laser-ablated `ПР` monogram on `Перст-4`, and `РП-1` + `www.zenitco.ru` subtext.
- **Deterministic 3D Curvature & Thermal Vertex Colors (`bakeTacticalVertexColors` → `COLOR_0`)**:
  - Quantized (`0.01 mm`) triangle-edge adjacency across all 37 solid PBR meshes bakes smooth `0.72–0.78` cavity darkening into concave recesses (`> 18°` inward dihedral: louvers, Picatinny T-slots, turret wells, rib roots), `fbm3`-modulated `1.04–1.23` edge-wear highlights onto sharp convex chamfers, and an axial carbon/heat-temper gradient (`0.88–1.03`) along the suppressor.
- **Dark-Studio Softbox HDRI & Clean Shadow Bias (`src/main.js`)**:
  - Replaced `pmrem.fromScene(new RoomEnvironment(), 0.088)` (which blurred a white room into a uniform milky sphere) and `0.78` hemisphere fill with `buildGunsmithStudioEnv(pmrem)`: a `#080a0d` negative-fill studio enclosure with positioned `+Z` warm-ivory key, `-Z` cool-slate high rim, overhead crown, and `#2c241d` warm lower-bounce HDR softbox strips (`0.028` blur, `HemisphereLight` `0.22`), plus tight `±0.56 m` `2048×2048` shadow frustums with `bias = -0.00015` and `normalBias = 0.0032` on both studio and game directional lights.

| 3/4 Hero · Dark-Studio Softbox Lighting | 3/4 Hero · Game Sun & Sky Lighting |
|---|---|
| ![3/4 Studio Light](./renders/after_final/final_quarter_studio.jpg) | ![3/4 Game Light](./renders/after_final/final_quarter_game.jpg) |

| AG-4S Swirled Bakelite & Oiled Phosphate Steel | Slate Anodized `Б-11`/`Б-12`, `Перст-4` `ПР` & `РП-1` |
|---|---|
| ![Grip Closeup](./renders/after_final/after_grip.jpg) | ![Handguard Closeup](./renders/after_final/after_handguard.jpg) |

| Dichroic EOTech Glass, Krink Sight Ears & Mount | `ПТ-3` Stock Anodizing, Smooth `ЗЕНИТ` Boss & Buttpad |
|---|---|
| ![Optic Closeup](./renders/after_final/after_optic.jpg) | ![Stock Closeup](./renders/after_final/after_stock.jpg) |

### Full Inspection Contact Sheet

![Full High-Resolution Inspection Contact Sheet](./renders/contact_sheet_preview.jpg)

---

## 5. How to Run, Build, Export & Verify

```bash
npm install
npm run textures   # Deterministically generates all 13 1K/2K packed-ORM & albedo/normal PNGs in public/textures/
npm run export     # Exports High (43,945 tris), LOD1 (26,815 tris), and Collision (144 tris) .glb files to public/exports/
npm run verify     # Reopens tactical_aks74u.glb in Three.js GLTFLoader + headless Blender 5.2 LTS CLI
npm run dev        # Starts the interactive Three.js gunsmith inspection viewer on http://127.0.0.1:5179
npm run build      # Builds static production bundle into dist/
```
