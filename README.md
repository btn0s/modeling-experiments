# Modeling Experiments — Programmatic & Agentic 3D Asset Pipelines

An open engineering notebook exploring **code-driven and agent-verified 3D modeling, surfacing, and real-time staging** across three complementary technical stacks: pure procedural **Three.js** geometry + glTF 2.0 ORM generation, pure-quad Catmull-Clark SubD automotive surfacing in headless **Blender `bpy`**, and multi-part polygon modeling + `BVHTree` object-space texture baking staged in **Three.js WebGPU + TSL**.

**Live Interactive Showcase:** **[modeling-experiments.pages.dev](https://modeling-experiments.pages.dev)** — [01 · Three.js AKS-74U Viewer](https://modeling-experiments.pages.dev/01-aks74u-threejs/) · [02 · SubD Coupe Viewer](https://modeling-experiments.pages.dev/02-orange-concept-coupe/) · [03 · *Serrana Passage* WebGPU Stage](https://modeling-experiments.pages.dev/03-aks74u-blender/)

| [01 · Programmatic AKS-74U (`Three.js`)](./experiments/01-aks74u-threejs/README.md) | [02 · Orange Concept Coupe (`Blender bpy` SubD)](./experiments/02-orange-concept-coupe/README.md) | [03 · Multi-Part AKS-74U & *Serrana Passage* (`Blender` + `WebGPU`)](./experiments/03-aks74u-blender/README.md) |
| :---: | :---: | :---: |
| ![Experiment 01 Three.js AKS-74U](./experiments/01-aks74u-threejs/renders/after_final/after_reference.jpg) | ![Experiment 02 Blender SubD Coupe](./experiments/02-orange-concept-coupe/renders/prop_final/full_clay_side_by_side.png) | ![Experiment 03 Serrana Passage WebGPU](./experiments/03-aks74u-blender/renders/serrana-late-sun.jpg) |
| **43,945 tris** · 11 JS builders · Packed ORM + `COLOR_0` | **33 objects** · PCHIP master curves · All-quad SubD unibody | **52 high-poly → 13,164 game tris** · `BVHTree` baker · TSL DoF |

---

## Thesis: Why Document the Process (Including the Traps)?

Generating a plausible 3D render from a distance is easy; building a **clean, animatable, game-ready 3D asset** whose silhouettes, shutlines, hard creases, and material roughness hold up at `4×` macro zoom and first-person grazing angles is an iterative feedback problem.

Rather than publishing only finished `.glb` and `.blend` files, this repository preserves the **diagnostic tooling, clay passes, 1:1 macro audits, and post-mortems** behind each build—showing where autonomous and procedural 3D workflows break down and the exact geometric or rendering math required to unstick them.

---

## Experiments at a Glance

| # | Experiment | Stack & Representation | Geometry & Surfacing Highlights | Output Artifacts |
|---|---|---|---|---|
| **[01](./experiments/01-aks74u-threejs/README.md)** | **Tactical AKS-74U Custom Build** | Pure modular ES modules (`Three.js`) + zero-dependency Node `zlib` PNG/ORM synthesizer | 11 pivoted `THREE.Group` builders, analytical dust-cover loft normals, continuous sheet-metal UVs, packed glTF ORM (`AO/R/M`), dihedral `COLOR_0` wear, dark-studio softbox PMREM | `High` (`43,945` tris), `LOD1` (`26,815`), `Collision` (`144`) `.glb` + Vite viewer |
| **[02](./experiments/02-orange-concept-coupe/README.md)** | **Orange Concept Coupe** | Headless **Blender `bpy` + `bmesh`** procedural Python package (`car_builder/`) | Monotone `PCHIP` character curves, radial-to-grid pure-quad wheel-arch stitching, holding-loop SubD aperture extrusions, uniform-scale flood-fill overlays, 12-zone `4×` zoom audit | `orange_concept_coupe.blend` (`33` meshes, `0` manifold errors) + Cycles sheets |
| **[03](./experiments/03-aks74u-blender/README.md)** | **Multi-Part AKS-74U & *Serrana Passage*** | **Blender** (`52` high-poly parts) + Python `BVHTree`/`scipy` baker + **Three.js WebGPU / TSL** | 17,339-frame modeling study, high-to-low `bmesh` convex-edge `cKDTree` chipping vs. hand-polish capsules, dual Cycles `uv1` lightmaps, TSL aperture DoF & AgX split-tone grade | `Game prop.blend` (`13,164` tris), `EXT_texture_webp` stage (`4.9 MB` startup) |

---

## Head-to-Head: Two Ways to Build a Tactical AKS-74U (`01` vs. `03`)

Experiments **01** and **03** tackle variations of a customized AKS-74U from opposite ends of the 3D pipeline:

| Dimension | [Experiment 01 — Code-First Procedural `Three.js`](./experiments/01-aks74u-threejs/README.md) | [Experiment 03 — Multi-Part `Blender` + High-to-Low Bake](./experiments/03-aks74u-blender/README.md) |
|---|---|---|
| **Authoring Primitive** | Parametric extrusions, lathes, swept rings & analytical `(ix, ip)` lofts directly in JS | 52 discrete polygon-modeled high-poly parts (`62,818` tris) baked onto a `13,164`-tri game mesh |
| **Detail Carrier** | Real 3D mid-poly bevels/louvers/fasteners (`43,945` tris) + tileable 1K/2K ORM + `COLOR_0` | Baked `2048×2048` tangent-space normal, albedo & ORM (`Finish/bake.py`) keep runtime tris `3.3×` lower |
| **Wear Placement** | Mesh-topology dihedral angle adjacency (`bakeTacticalVertexColors`: concave AO + `fbm3` convex rims) | 3D spatial `POLISH` hand-contact capsules vs. `cKDTree` distance to high-poly `bmesh` convex edges |
| **Presentation Stage** | Dedicated gunsmith inspection HUD (5 passes, clay/wireframe/exploded, right-handed FPS, GLB export) | Narrative WebGPU diorama (***Serrana Passage***: slatted blind shadows, raycast focus, TSL DoF & film grade) |

| Exp 01 · Three.js Macro (`Б-11`/`Б-12`, `Перст-4` `ПР` & `РП-1`) | Exp 03 · Blender Object-Space Wear Masks (`POLISH` vs. `EDGE_CONTACT`) |
| :---: | :---: |
| ![Exp 01 Handguard Macro](./experiments/01-aks74u-threejs/renders/after_final/after_handguard.jpg) | ![Exp 03 Wear Masks](./experiments/03-aks74u-blender/renders/wear-placement-masks.jpg) |

| Exp 03 · 8-Stage Multi-Part Blender Progression | Exp 03 · Exploded 7-Collection Sub-Assemblies |
| :---: | :---: |
| ![Exp 03 Build Stages](./experiments/03-aks74u-blender/Reference%20prop/Build%20stages.jpg) | ![Exp 03 Exploded Parts](./experiments/03-aks74u-blender/Reference%20prop/Parts.png) |

---

## Hard-Won Process Lessons Across All Three Experiments

### 1. Shaded Paint Lies Early — Enforce a Neutral-Gray Clay Gate
In **Experiment 02**, jumping quickly from blockout into glossy metallic orange paint (`comparison_side_by_side.jpg` below left) masked disconnected panel highlights, slab-sided doors, and dark triangular notches at the A-pillar base (`ws_base.png`). Locking all 33 objects to a single neutral satin clay shader while rewriting the separate panels into one **stitched all-quad PCHIP Catmull-Clark unibody** made surface continuity and cowl seating verifiable before paint ever returned.

| Exp 02 · Early Separate-Panel Glossy Pass (Hides Flaws) | Exp 02 · A-Pillar Notch Caught in Clay → Seated Pure-Quad Cowl |
| :---: | :---: |
| ![Early Shaded Pass](./experiments/02-orange-concept-coupe/renders/final/comparison_side_by_side.jpg) | ![Repaired Windshield Base Join](./experiments/02-orange-concept-coupe/renders/geo_final/full_clay_join_ws_base.jpg) |

### 2. Uniform-Scale Orthographic Overlays Work; Single-Photo Perspective Unprojection Is a Trap
Comparing **Experiment 02** and **Experiment 01** revealed a crucial distinction in reference-matching math:
- **When you have multi-view orthographic/long-lens sheets (`Experiment 02`)**: aligning renders by **uniform scale only** (body length + ground line via border flood-fill masks) cleanly separates proportion drift from camera FOV, locking wheelbase (`0.616 L` vs. `0.615 L`) and roofline within millimeters.
- **When you only have a single tilted handheld photo (`Experiment 01` `v2` → `v3` post-mortem)**: unprojecting 2D pixel landmarks from a close-range sofa photo (`overlay_edges_v3.jpg`) forced the 3D CAD assembly to absorb perspective foreshortening and cushion tilt—turning a sleek `11.3°` bakelite grip into a chunky slab (`cmp_pistol_grip.jpg`) and stretching a `50 mm` stubby foregrip by `+48%` (`cmp_foregrip.jpg`). **Lesson**: use 1:1 crops to read *mechanical structure* (e.g., straight vertical cylinder + `35°` miter cut vs. curved boot), never to warp true metric part proportions to fit single-photo perspective!

| Exp 02 · Uniform-Scale Top & Front Silhouette Lock | Exp 01 · Single-Photo Unprojection Trap (`v2` Sleek vs. `v3` Stretched) |
| :---: | :---: |
| ![Exp 02 Top Front Overlay](./experiments/02-orange-concept-coupe/renders/prop_pass/overlay_top_front_final.jpg) | ![Exp 01 Grip v2 vs v3](./experiments/01-aks74u-threejs/renders/compare_v2_v3/cmp_pistol_grip.jpg) |

### 3. Hard-Surface Shading Requires Analytical Loft Normals & Continuous UVs
Across curved-to-flat transitions like the AKS-74U stamped `UpperCover` (`55°` rear slope rolling into an arched roof), generic angle-threshold normal welding fails in both directions:
- Setting `creaseDeg = 86°` welds across intentional stamped sheet-metal bends, producing puffy "pillow-shaded" plastic.
- Setting `creaseDeg = 34°` on slightly non-planar twisted loft quads splits half the quads across their own diagonal and welds the other half—creating diagonal **sawtooth zipper stitching** (`before_fps_crop.jpg`), compounded by discontinuous `applyTriplanarBoxUVs` normal-map tangents.
- **Solution (`Experiment 01`)**: evaluate $(\partial P/\partial s) \times (\partial P/\partial x)$ **analytical grid normals** directly on the loft (`0.000°` intra-quad seam), duplicate vertices *only* at intentional stamped longitudinal creases, assign continuous `(x, arcLength)` UVs, and carve real 2-manifold clearance slots (`recoilBtn`) instead of intersecting solid meshes.

| Exp 01 FPS Before · Shoulder Zipper, Uncut Tang & Milky Room HDRI | Exp 01 FPS After · Analytical Loft, Slotted Tang & Dark Softbox HDRI |
| :---: | :---: |
| ![Before FPS](./experiments/01-aks74u-threejs/renders/materials_pass/before_fps_crop.jpg) | ![After FPS](./experiments/01-aks74u-threejs/renders/materials_pass/after_fps_crop.jpg) |

### 4. Kill "Pewter Mud" with Dielectric/Metallic Separation & Negative-Fill Studio HDRIs
Dark firearms and automotive trim look washed-out when assigned uniform mid-metallic values (`metalness ~0.4`) under bright uniform environment maps (`RoomEnvironment` blurred into a white sphere). Both weapon experiments converged on the same physical fix:
- **Dielectric Coatings vs. Metallic Breakthroughs**: Phosphate/nigrosine steel, Type III anodizing, plum polyamide, and rubber are **dielectric or low-metallic oxides** (`B ≈ 0.02–0.22`) whose visual richness comes from **roughness variation** (gun-oil wipe clouds & palm polish `G ≈ 0.35–0.41` vs. dry bead-blasted matte `G ≈ 0.66–0.85`), reserving high metalness (`B ≈ 0.84`) strictly for handling hairlines and convex edge chips.
- **Negative-Fill Lighting**: Surrounding the asset with a `#080a0d` dark enclosure and discrete `+Z` warm key / `-Z` cool rim softbox strips preserves deep gunmetal core reflections between crisp cylindrical highlights.
- **Cohesive Narrative Staging (`Experiment 03`)**: When moving beyond studio inspection, environmental props must share one world—replacing an accidental "antique-shop folding camera" flat lay (`photographers-bench.jpg`) with a cohesive coastal-expedition narrative (***Serrana Passage***).

| Exp 03 · Iteration 1 ("Antique Flat Lay" Critique) | Exp 03 · Final *Serrana Passage* Sea Mist Preset |
| :---: | :---: |
| ![Photographers Bench](./experiments/03-aks74u-blender/renders/photographers-bench.jpg) | ![Serrana Sea Mist](./experiments/03-aks74u-blender/renders/serrana-sea-mist.jpg) |

---

## Repository Structure & Quickstart

```text
modeling-experiments/
├── README.md                          # Cross-experiment process thesis, comparisons & lessons learned
├── LICENSE                            # MIT License
├── package.json                       # Static site build entry (`npm run build` -> `_site/`)
├── site/
│   └── index.html                     # Public showcase hub deployed to modeling-experiments.pages.dev
├── scripts/
│   ├── buildPagesSite.mjs             # Multi-viewer Cloudflare Pages bundler & <25 MiB verifier
│   └── verifyPagesOnDevbox.mjs        # Remote headless WebGL/WebGPU route & asset verifier
├── docs/
│   └── EXPERIMENT_TEMPLATE.md         # Checklist & README template for new modeling experiments
└── experiments/
    ├── 01-aks74u-threejs/             # Procedural Three.js AKS-74U + 1K/2K packed ORM + inspection viewer
    ├── 02-orange-concept-coupe/       # Headless Blender bpy PCHIP + pure-quad SubD coupe + studio viewer
    └── 03-aks74u-blender/             # Multi-part Blender AKS-74U + BVHTree baker + WebGPU TSL stage
```

### Run Experiment 01 — Three.js Tactical AKS-74U
```bash
cd experiments/01-aks74u-threejs
npm install
npm run textures   # Synthesize 13 1K/2K packed-ORM & PBR PNGs via pure Node zlib
npm run export     # Export High (43,945 tris), LOD1 (26,815), and Collision (144) .glb files
npm run verify     # Reopen & audit tactical_aks74u.glb in Three.js GLTFLoader + Blender CLI
npm run dev        # Launch interactive gunsmith inspection viewer (http://127.0.0.1:5179)
```

### Run Experiment 02 — Headless Blender SubD Concept Coupe
```bash
cd experiments/02-orange-concept-coupe
blender -b --factory-startup --python-exit-code 1 -P build_car.py -- \
  --stage full --clay --samples 96 --res 1260 560 \
  --save orange_concept_coupe.blend --out renders/prop_final
```

### Run Experiment 03 — Blender Multi-Part AKS-74U & *Serrana Passage* WebGPU Viewer
```bash
cd "experiments/03-aks74u-blender/Prop viewer"
npm install
npm run dev        # Launch Three.js WebGPU + TSL coastal-expedition stage (L toggles sun/mist)
```

---

## Adding New Experiments

See [`docs/EXPERIMENT_TEMPLATE.md`](./docs/EXPERIMENT_TEMPLATE.md) for the standard folder structure, progressive clay/macro verification gates, `< 45 MB` per-file GitHub budget, and README template.

## License

Released under the [MIT License](./LICENSE).
