# Experiment 02 · Procedural SubD Reconstruction of an Orange Concept Coupe (`bpy`)

Reconstructing a sleek, retro-modern wedge/fastback concept coupe (`4.30 m` overall length, mid-engine louvered fastback, pop-up headlamp lids, recessed 3-opening front fascia, gull-wing M-diffuser, and cambered GT wing) **entirely from code in headless Blender (`bpy` + `bmesh`)** from six 2D concept-art views — evolving from a loose multi-panel first attempt into a **mathematically unified all-quad Catmull-Clark SubD unibody** verified at **4× macro zoom** and **uniform-scale silhouette overlays**.

**Live 3D Studio Viewer:** **[modeling-experiments.pages.dev/02-orange-concept-coupe/](https://modeling-experiments.pages.dev/02-orange-concept-coupe/)** · [All Experiments Hub](https://modeling-experiments.pages.dev)

![Six-View Reference vs. Final Verified Neutral Clay Model](./renders/prop_final/full_clay_side_by_side.png)
*Left: Original 6-view concept art (`./ref_views/`). Right: Final QA-verified (`0` mesh/manifold errors across 33 objects) neutral-clay Blender Cycles reconstruction (`./renders/prop_final/full_clay_side_by_side.png`) rendered under locked cameras and broad-highlight studio lighting.*

---

## 1. Overview & Modeling Goal

Automotive surfacing exposes geometry flaws that hard-surface props can hide: a `3 mm` dip across a fender crest, a pinched triangle at a cowl corner, or a `2%` wheelbase drift immediately breaks continuous specular highlights or throws off the stance across orthogonal views.

Starting from six orthographic/perspective reference panels (`./ref_views/01_front_34.png` through `06_top.png`), this experiment investigates what it takes for an autonomous `bpy` pipeline to match an automotive concept design honestly:

1. **Coherent Master Surface Evaluation (`car_builder/surface.py`)** — Driving the nose, front fenders, doors, rear haunches, bowed cowl, windshield, roof cap, and teardrop quarter windows from shared monotone piecewise cubic Hermite (`PCHIP`) character lines rather than disconnected per-panel splines.
2. **All-Quad Stitched Unibody Topology (`car_builder/unibody_full.py`, `unibody_rear.py`)** — Stitching the front fascia, wheel arches, barrel-curved doors, C-pillar buttresses, and rounded rear fascia vertex-for-vertex into a single watertight Catmull-Clark SubD cage (`Unibody_Shell`) with controlled edge creases and holding loops, while engraving panel shutlines as flush topological channels.
3. **Neutral Satin Clay + Locked Camera Discipline (`car_builder/studio.py`)** — Stripping away forgiving metallic orange paint during structural iterations so broad overhead Cyclorama highlights expose every ripple, gap, or proportion drift under fixed focal-length cameras (`85 mm` 3/4, `105 mm` front/rear, `135 mm` side/top).
4. **Quantitative Uniform-Scale Overlays & 12-Zone 4× Macro Audits (`scripts/`)** — Replacing eyeballed centimeter guesses with flood-fill silhouette overlays (`WB = 0.616 L` vs. `0.615 L` reference; `Front W/H = 1.466` vs. `1.472`) and automated `4×` side-by-side macro crops across all 12 vehicle zones.

### Reference Input Views (`./ref_views/`)

| Front 3/4 | Rear 3/4 | Side Profile |
| :---: | :---: | :---: |
| ![Ref Front 3/4](./ref_views/01_front_34.png) | ![Ref Rear 3/4](./ref_views/02_rear_34.png) | ![Ref Side](./ref_views/03_side.png) |
| **Direct Front** | **Direct Rear** | **Top Planform** |
| ![Ref Front](./ref_views/04_front.png) | ![Ref Rear](./ref_views/05_rear.png) | ![Ref Top](./ref_views/06_top.png) |

---

## 2. Architecture of `build_car.py` & `car_builder/`

The procedural build is organized as a modular Python package executed headlessly by Blender (`build_car.py`), supporting three progressive `--stage` targets (`blockout`, `rear_poc`, and `full`) plus a `--clay` inspection override:

```text
02-orange-concept-coupe/
├── build_car.py                 # CLI entry point (--stage blockout|rear_poc|full, --clay, --save)
├── orange_concept_coupe.blend   # Saved QA-verified 33-mesh Blender scene (290 KB)
├── car_builder/
│   ├── config.py                # Overlay-calibrated dimensions, aperture bounds & 6 locked cameras
│   ├── surface.py               # Master PCHIP character curves (body, shoulder, cowl, roof, glazing)
│   ├── unibody_full.py          # Unified all-quad SubD unibody (front fascia, arches, hood, doors, shutlines)
│   ├── unibody_rear.py          # Rear haunch, C-pillar arch, stadium tail recess, 15-slat grille & M-diffuser
│   ├── cabin.py                 # Arched roof, A/B-pillars, bowed windshield, 7-slat louver bay, mirrors, wipers
│   ├── aero.py                  # Cambered GT airfoil wing, swept blade pylons & deep trapezoidal endplates
│   ├── wheels.py                # Staggered 10-spoke concave rims, 5-lug hubs, low-profile tires & brakes
│   ├── studio.py                # Cycles GPU setup, AgX color, 7-light cyclorama, clay override & sheet stitcher
│   ├── materials.py             # Principled BSDF automotive paint, satin trim, tinted glass, DRL/tail emitters
│   ├── vehicle.py               # Full-vehicle collection assembler + 5 macro/join inspection cameras
│   └── blockout.py              # Early Stage-1 volumetric proportion blockout
│   └── front_region.py / door_rocker.py / rear_region.py  # Early Stage-2 separate-panel builders (superseded)
├── scripts/
│   ├── make_landmark_overlay.py # Uniform-scale body-length silhouette & axle/roof/cowl landmark analyzer
│   └── make_zoom_audit.py       # Automated 12-zone 4x side-by-side macro crop & contact-grid generator
├── viewer/                      # Interactive Three.js studio orbit viewer (Vite + GLB + process boards)
├── ref_views/                   # Six 2D concept-art reference views
└── renders/                     # Curated progression sheets, join diagnostics, overlays & 12-zone audit boards
```

### Key Surfacing & Topological Techniques
- **Monotone PCHIP Character-Line Lofting (`surface.py`)**: Six longitudinal control curves (`X_MAX`, `X_SH`, `X_BOT`, `Z_BOT`, `Z_SH`, `Z_CTR`) and five greenhouse curves (`Z_ROOF_CTR`, `Z_ROOF_RAIL`, `X_ROOF_RAIL`, `X_GH_BASE`, `eval_quarter_arch_yv`) are interpolated via Fritsch–Carlson monotone cubic Hermite splines (`pchip_eval`). Unlike natural cubic splines, PCHIP never overshoots at flat-to-curved transitions (such as the mid-door waist or fastback deck).
- **Radial-to-Grid Pure-Quad Arch Stitching (`unibody_full.py`, `unibody_rear.py`)**: Each wheel arch is parameterized radially (`34` angular stations around `ARCH_FRONT_RADIUS = 0.358 m` and `ARCH_REAR_RADIUS = 0.368 m` for a tight `18 mm` motorsport tire gap) and stitched directly into the rectangular fascia, hood, cowl, and door grids (`rear_hooks`) with **zero triangles** and **zero stray wire edges**.
- **Aperture Extrusion with Holding Loops (`_extrude_opening_grid`)**: Rather than Boolean cuts (which destroy SubD shading on curved fenders), front intakes, the visor DRL slot, the hood air-extractor duct, and the rear stadium grille are recessed directly out of sub-grids of the SubD cage using multi-step tapered extrusions (`3 mm` and `11 mm` holding loops + `lip_crease = 0.84`), preserving flowing curvature across surrounding body borders while holding crisp corner radii inside the openings.
- **Weighted-Normal + Bevel Hardware (`wheels.py`, `aero.py`)**: Hard-machined components (10-spoke concave forged wheels, brake calipers, wiper linkages, and wing endplates) pair angle-limited `Bevel` (`2` segments, `34°`) with `WeightedNormal` instead of `EdgeSplit`, preventing duplicate-vertex disconnects.

---

## 3. Iterative Self-Review, Failure Modes & Root-Cause Fixes

### Pass 1 → Pass 2: Why Early Shaded Renders Lied ("It's Farther Off Than You Think")

The initial build (`blockout_v1` → `blockout_v3` → `renders/final/`) constructed the front clip, doors, rear quarters, and cabin as separate, loosely abutted regional meshes (`front_region.py`, `door_rocker.py`, `rear_region.py`) and jumped quickly into glossy metallic orange paint.

| Stage 1a · Volumetric Blockout (`blockout_v1`) | Stage 1b · Refined Blockout (`blockout_v3`) |
| :---: | :---: |
| ![Blockout v1](./renders/blockout_v1/blockout_sheet_6view.png) | ![Blockout v3](./renders/blockout_v3/blockout_sheet_6view.png) |

When placed directly next to the original concept art across all six angles (`renders/final/comparison_side_by_side.jpg`), the glossy orange paint could no longer hide major structural errors:
- The greenhouse sat too far rearward with an oversized wheelbase and flat, slab-sided doors.
- Separate front/door/rear panels broke highlight continuity at panel boundaries and exaggerated "coke-bottle" pinch and nose wedge beyond the reference's controlled, softly squared proportions.
- The front bumper openings were overly rounded, and the lower rear fascia hid the rear tires instead of sweeping upward into an M-shaped valance.

![Early Separate-Panel Shaded Pass vs. Reference](./renders/final/comparison_side_by_side.jpg)
*Early Pass 2 side-by-side (`./renders/final/comparison_side_by_side.jpg`): glossy paint looked plausible in isolation, but direct 6-view comparison exposed cabin placement, wheelbase, door flatness, rounded front ducts, and disconnected panel transitions.*

**Root-cause architectural pivot (`struct_rear_poc`)**: All materials were locked to a single `M_NeutralSatin` gray clay shader, and the separate body panels were scrapped in favor of a **single coherent SubD unibody**. Before rebuilding the whole car, the new unified construction was proven on one rear quarter flowing continuously into the door flank, C-pillar buttress, and rounded rear fascia:

| Rear-Quarter SubD Proof of Concept (Rear 3/4) | Door-to-Quarter Transition Proof (`poc_dq`) |
| :---: | :---: |
| ![Rear POC 3/4](./renders/struct_rear_poc/rear_poc_clay_poc_34.png) | ![Rear POC Door-Quarter](./renders/struct_rear_poc/rear_poc_clay_poc_dq.png) |

---

### Pass 3: Cabin-to-Body Join Diagnostics (Eliminating Dark Triangular Notches)

Even after unifying the lower body, macro inspection cameras (`Cam_join_ws_base` and `Cam_join_rear_win` at `85 mm` focal length) caught dark triangular notches at the base of the A-pillars and around the rear quarter-window corners (`./renders/diag_joins/`):

| Diagnostic Before · Windshield Base & A-Pillar Hole | Repaired · Seated Pure-Quad Cowl, A-Pillar & Mirror Gusset |
| :---: | :---: |
| ![Before Windshield Base Join](./renders/diag_joins/ws_base.png) | ![After Windshield Base Join](./renders/geo_final/full_clay_join_ws_base.jpg) |
| **Diagnostic Before · Rear Quarter-Window Corner** | **Repaired · Monolithic Teardrop C-Pillar Arch & 360° Molding** |
| ![Before Rear Window Join](./renders/diag_joins/rear_win.png) | ![After Rear Window Join](./renders/geo_final/full_clay_join_rear_win.jpg) |

- **What caused the notch**: The bowed windshield base curve (`eval_ws_front_y`) and tubular A-pillar terminated at estimated offsets above the hood/fender shoulder rather than evaluating the exact `eval_top_deck(y, s)` surface height of the SubD unibody, leaving an open triangular gap under the mirror stalk.
- **How it was solved**: `eval_windshield_pt` was rewritten to sample `eval_top_deck` directly along the convex-forward cowl footprint, rooting an 8-point rounded A-pillar skirt and corner mirror-mount gusset cleanly into the shoulder while wrapping the rear quarter window in a single continuous 360° perimeter seal tucked `-11 mm` beneath the C-pillar arch (`0` pinhead slits, `0` z-fighting).

| Repaired Front Openings & Flat Chin Splitter | Repaired Rear Fascia, Tire Reveal & Diffuser |
| :---: | :---: |
| ![Clay Detail Front](./renders/geo_final/full_clay_detail_front.jpg) | ![Clay Detail Rear](./renders/geo_final/full_clay_detail_rear.jpg) |

---

### Pass 4: Uniform-Scale Landmark Overlays (Separating Camera vs. Geometry Drift)

To stop chasing unverified visual impressions, `scripts/make_landmark_overlay.py` aligned renders to the reference using **uniform image scaling only** — matching exact body-only length (`L_body`, excluding the rear wing) and tire-to-ground contact (`y_ground`), using border flood-fill masks so bright studio highlights never created false interior contour loops.

| Before Proportion Pass (`overlay_side_before.png`) | Final Locked Silhouette (`overlay_side_final.jpg`) |
| :---: | :---: |
| ![Side Overlay Before](./renders/prop_pass/overlay_side_before.png) | ![Side Overlay Final](./renders/prop_pass/overlay_side_final.jpg) |

The side, top, and front overlays isolated four specific geometric root causes and verified their elimination:
1. **Wheelbase & Axle Concentricity**: Locked `Y_FRONT_AXLE = -1.245 m` and `Y_REAR_AXLE = +1.305 m` (`WB = 0.616 L` vs. `0.615 L` reference), bringing both tire circles concentric with the cyan reference rings.
2. **Nose Brow, Cowl & Fastback Trajectory**: Raised the nose brow (`+30 mm` at `Y = -2.15 m`) and cowl crown (`Z_CTR = 0.868 m`) so the windshield rises at `0.318 L` without disturbing the already-accurate roof peak, while starting the fastback drop earlier (`0.668 L`) so the rear louver tips track the cyan roofline within **`0–4 mm`**.
3. **Upper Fender & Haunch Roll-In (`X_SH`)**: Checking Front and Top overlays simultaneously proved the overall track width (`Front W/H = 1.466` vs. `1.472`) was already right, while the upper fender shoulder `X_SH` was `38–45 mm` too boxy outboard below the mirrors. Pulling `X_SH` inward snapped both Top planform and Direct Front fender slopes onto the reference contour.

![Top and Front Uniform-Scale Overlays](./renders/prop_pass/overlay_top_front_final.jpg)
*Uniform-scale Top and Direct Front silhouette overlays (`./renders/prop_pass/overlay_top_front_final.jpg`): cyan = reference concept art, magenta = revised 3D model.*

---

### Pass 5: 12-Zone `4×` Macro Audit (`scripts/make_zoom_audit.py`)

In the final pass, `scripts/make_zoom_audit.py` sliced **12 bounding-box-normalized `4×` macro comparison pairs** across all six views (viewable interactively in [`./renders/zoom_audit/audit.html`](./renders/zoom_audit/audit.html)) to resolve fine industrial-design details:

- **Flush Shutlines & Deepened Hood Extractor (`Zones 1, 2, 12`)**: Replaced proud SubD headlamp pads with `100%` flush pop-up headlamp lids, longitudinal hood-to-fender shutlines, bumper cutlines, door seams, a flush door handle, centered nose emblem, knife-thin `18 mm` chin splitter with corner kicks, and a SubD-creased hood extractor duct.
- **Forward-Leaning B-Pillar, Swept Mirrors & 7-Slat Louver Bay (`Zones 3, 6, 7`)**: Re-angled the flush `64→52 mm` B-pillar to lean forward going up, slid fuller `~24°` swept-back teardrop mirrors `45 mm` forward onto thicker A-pillar pedestals, articulated the cowl wipers, and built 7 overlapping flat Venetian-blind rear louvers inside an `R = 58 mm` rounded bezel.
- **Gull-Wing M-Valance Diffuser, 15-Slat Rear Grille & 10-Spoke Wheels (`Zones 4, 8, 9, 10`)**: Sculpted the downward-dipping center M-tongue valance with 4 chamfered diffuser strakes, separated 2 tapered horizontal LED taillight bars from a recessed 15-slat central rear grille, hung deeper trapezoidal wing endplates on swept pylons (with recessed pylon tops so zero dots poke through the upper airfoil), and built 10-spoke (`36°`) concave rims with a `~30%` 5-lug hub cup and `1.6 mm` rain-grooved tires.

| Zone 1 · Front Fascia, DRLs & 18 mm Splitter | Zone 2 · Flush Headlamp Lids & Hood Extractor |
| :---: | :---: |
| ![Zone 1 Front Fascia](./renders/zoom_audit/01_front_fascia.jpg) | ![Zone 2 Front Corner & Hood](./renders/zoom_audit/02_front_corner_hood.jpg) |
| **Zone 3 · Bowed Cowl, Wipers, Mirrors & Endplates** | **Zone 4 · Nose Profile & 10-Spoke Wheel/Sidewall** |
| ![Zone 3 Cowl & Mirrors](./renders/zoom_audit/03_cowl_pillar_mirror.jpg) | ![Zone 4 Side Front Wheel](./renders/zoom_audit/04_side_front_wheel.jpg) |
| **Zone 6 · Forward-Leaning B-Pillar & Quarter Glass** | **Zone 7 · Rounded 7-Slat Louver Bay & Clean Wing Top** |
| ![Zone 6 Quarter Window](./renders/zoom_audit/06_quarter_window.jpg) | ![Zone 7 Louvers & Roof](./renders/zoom_audit/07_louvers_roof_top.jpg) |
| **Zone 8 · Cambered GT Wing, Endplates & Pylons** | **Zone 9 · Tapered Taillights & 15-Slat Rear Grille** |
| ![Zone 8 Wing Endplate](./renders/zoom_audit/08_wing_endplate_34.jpg) | ![Zone 9 Rear Fascia](./renders/zoom_audit/09_rear_fascia_lamps.jpg) |

![Zone 10 Gull-Wing M-Valance & Rear Diffuser](./renders/zoom_audit/10_rear_diffuser_low.jpg)
*Zone 10 (`./renders/zoom_audit/10_rear_diffuser_low.jpg`): gull-wing M-valance center dip, 4 flush chamfered diffuser strakes, closed behind-tire arch seams, and smooth rain-grooved rear tires.*

---

## 4. Visual Progression Gallery

| Initial Shaded 6-View Studio Sheet (`./renders/final/full_sheet_6view.png`) | Final QA-Verified Neutral Clay 6-View Sheet (`./renders/prop_final/full_clay_sheet_6view.png`) |
| :---: | :---: |
| ![Initial Shaded 6-View Sheet](./renders/final/full_sheet_6view.png) | ![Final Clay 6-View Sheet](./renders/prop_final/full_clay_sheet_6view.png) |

Full 4-row `4×` macro inspection contact sheets:
- [`./renders/zoom_audit/grid_1.png`](./renders/zoom_audit/grid_1.png) (Zones 1–4: Front fascia, hood corner, cowl/mirrors, front wheel)
- [`./renders/zoom_audit/grid_2.png`](./renders/zoom_audit/grid_2.png) (Zones 5–8: Door/skirt, B-pillar/quarter glass, louver bay, rear wing)
- [`./renders/zoom_audit/grid_3.png`](./renders/zoom_audit/grid_3.png) (Zones 9–12: Rear grille/lamps, M-diffuser, rear haunch, top planform)

---

## 5. How to Rebuild & Render Headlessly with Blender CLI

Requires **Blender 4.2+ / 5.x** (`blender` on `PATH` or `/opt/homebrew/bin/blender` on macOS; `numpy` is bundled with Blender's Python). Run all commands from inside `experiments/02-orange-concept-coupe/`:

```bash
# 1. Rebuild the complete 33-mesh coupe from scratch, save the .blend, and render all 6 neutral-clay views + side-by-side sheet:
blender -b --factory-startup --python-exit-code 1 -P build_car.py -- \
  --stage full --clay --samples 96 --res 1260 560 \
  --save orange_concept_coupe.blend \
  --out renders/prop_final

# 2. Render the 6-view shaded automotive paint & glass sheet (omit --clay):
blender -b --factory-startup --python-exit-code 1 -P build_car.py -- \
  --stage full --samples 96 --res 1260 560 \
  --out renders/shaded_out

# 3. Render targeted macro / cabin-join inspection cameras only:
blender -b --factory-startup --python-exit-code 1 -P build_car.py -- \
  --stage full --clay --samples 64 --res 1200 540 \
  --cams detail_front detail_rear join_ws_base join_rear_win detail_wheel \
  --out renders/closeups_out

# 4. Recompute uniform-scale Side / Top / Front silhouette & landmark overlays:
blender -b --factory-startup --python-exit-code 1 -P scripts/make_landmark_overlay.py -- \
  renders/prop_final/full_clay renders/prop_pass/overlay_side_final.png renders/prop_pass/overlay_top_front_final.png

# 5. Regenerate all 12 matched 4x macro zoom pairs & 3 inspection grids:
blender -b --factory-startup --python-exit-code 1 -P scripts/make_zoom_audit.py
```

---

## 6. Interactive 3D Studio Viewer (`./viewer/`)

`./viewer/` packages a lightweight Three.js + Vite studio orbit viewer around `public/orange_concept_coupe.glb` (exported directly from `orange_concept_coupe.blend` with applied Catmull-Clark limit-surface normals) alongside standalone HTML process boards (`./viewer/public/boards/geo_comparison.html` and `./viewer/public/boards/zoom_audit.html`):

- **Camera Views**: `3/4 Front` (default), `Side`, `Front`, `3/4 Rear`, and `Top` — matched to the locked orthographic/perspective reference angles, with full `OrbitControls` inspection.
- **Finish Modes**: Toggle live between **Concept Orange** (metallic tangerine clearcoat `MeshPhysicalMaterial`, dark glazing, gunmetal alloys, satin rubber, and DRL/tail emitters) and **Satin Clay** (neutral gray SubD curvature inspection shader), plus **Wireframe** cage overlay.
- **Deterministic Inspection API**: Exposes `window.__COUPE_VIEWER__` (`ready`, `getStats()`, `setCameraPreset(preset)`, `configure({ view, clay, wireframe, hideUi })`) and URL query parameters (`?view=side&clay=1&wire=1&ui=0`).

```bash
cd viewer
npm install
npm run dev

# Production static bundle (for Cloudflare Pages / subpath hosting):
npx vite build --base=/02-orange-concept-coupe/
```
