# Experiment 03 — Multi-Part Blender AKS-74U & *Serrana Passage* WebGPU Stage

![Serrana Passage — Late Sun WebGPU Tabletop](./renders/serrana-late-sun.jpg)

An end-to-end weapon-prop modeling, procedural high-to-low texture baking, and real-time WebGPU look-development experiment. Starting from a 17,339-frame study of a traditional polygon-modeling timelapse, this project reconstructs a modernized tactical AKS-74U (`1П87` holographic optic, knurled multi-band suppressor shroud, slotted Zenitco-style furniture, and 5.45×39mm plum magazine) as **52 separate functional parts in Blender**, bakes an object-space procedural finish onto a **13,164-triangle** game mesh, and stages the asset inside ***Serrana Passage*** — an interactive Three.js WebGPU + TSL coastal-expedition diorama.

**Live WebGPU Tabletop Stage:** **[modeling-experiments.pages.dev/03-aks74u-blender/](https://modeling-experiments.pages.dev/03-aks74u-blender/)** · [All Experiments Hub](https://modeling-experiments.pages.dev)

---

## 1. Overview & Pipeline Arc

| Stage | Artifact / Tooling | Output Metrics |
| :--- | :--- | :--- |
| **1. Video Process Study** | `ffmpeg` frame extraction + [`AKs-74u-contact-sheet.jpg`](./AKs-74u-contact-sheet.jpg) | 17,339 frames (`24 fps`, `480×272`) distilled into a 26-frame step-by-step sheet |
| **2. Multi-Part High-Poly Build** | [`Reference prop/Reference prop.blend`](./Reference%20prop/Reference%20prop.blend) + [`Match.html`](./Reference%20prop/Match.html) | **52 editable meshes** across **7 collections** (`62,818` tris) |
| **3. Game-Ready Retopo & Object-Space Bake** | [`Reference prop/Finish/bake.py`](./Reference%20prop/Finish/bake.py) + [`blender_io.py`](./Reference%20prop/Finish/blender_io.py) → [`Game prop.blend`](./Reference%20prop/Game%20prop.blend) | **`13,164` tris**, `2048×2048` Base Color, Tangent Normal & Packed ORM |
| **4. Narrative Set & Lightmap Bakes** | [`Serrana Passage.blend`](./Reference%20prop/Serrana%20Passage.blend) (+ earlier [`Photographers bench.blend`](./Reference%20prop/Photographers%20bench.blend)) | **`27,802` scene tris** + dual Cycles `uv1` diffuse irradiance bakes (`studio` & `courtyard`) |
| **5. Real-Time WebGPU + TSL Stage** | [`Prop viewer/viewer.js`](./Prop%20viewer/viewer.js) + [`optimize-assets.py`](./Prop%20viewer/optimize-assets.py) | `EXT_texture_webp` GLBs (**`4.9 MB`** cold-start payload, **`5.6 s`** ready @ 8 Mbps) |

---

## 2. Video Reference Deconstruction & Multi-Part Blender Build

### Studying Traditional Polygon Blockout Order
Before building geometry, all 17,339 frames of a classic polygon-modeling timelapse were extracted to study how an experienced hard-surface artist sequences sub-assemblies over a single side-view reference photograph:

![26-Frame Modeling Process Contact Sheet](./AKs-74u-contact-sheet.jpg)

1. **0:00–2:00** — Blocking the lower fore-end contour and tracing the angled pistol grip with minimal cross-sectional edge loops.
2. **2:00–5:30** — Establishing upper handguard depth in perspective, outlining both inner and outer walls of the stamped trigger guard, and lofting the curved magazine arc in radial sections.
3. **5:30–7:25** — Adding stepped front barrel cylinders and rear stock struts, then rotating nearly end-on to tune lateral widths invisible in the 2D side projection.
4. **7:25–12:02** — Fitting the front sight post, curved trigger shoe, top dust-cover profile, and riveted receiver hardware.

### Reconstructing the Tactical AKS-74U in Seven Collections
Following that exact sub-assembly sequence, the tactical carbine was constructed in [`Reference prop/Reference prop.blend`](./Reference%20prop/Reference%20prop.blend) as **52 discrete, non-merged meshes organized into 7 functional Blender collections** (`62,818` high-poly triangles):

1. **Body shell & rounded upper cover** (stamped receiver, selector plate, pressed dust-cover ribs, rivets, and side rail)
2. **Lower silhouettes** (curved 5.45 plum polyamide magazine, trigger guard & magazine catch, stippled pistol grip)
3. **Fore-end & vertical grip** (slotted lower railed handguard, ribbed upper wooden/resin gas-tube cover, stubby vertical foregrip)
4. **Front shroud & fluted cap** (stepped suppressor body, dual diamond-knurled collar bands, scalloped front cap)
5. **Slotted rear frame** (folding skeletonized stock beam, adjustable cheek riser, rubberized recoil buttpad, sling loop)
6. **Raised optic housing** (`1П87` holographic sight body, continuous protective hood surround, rotary brightness dial, translucent lens)
7. **Surface details** (fasteners, witness pins, molded ribs, and reverse-side hardware inferred symmetrically/mechanically from the single side reference)

![8-Stage Multi-Part Blender Build Progression](./Reference%20prop/Build%20stages.jpg)

![Exploded Seven-Collection Sub-Assemblies](./Reference%20prop/Parts.png)

### Iterative Silhouette & Relief Auditing (`Match.html`)
Rather than trusting a single pass, [`Reference prop/Match.html`](./Reference%20prop/Match.html) paired 6 regional crops (*Fore-end*, *Rear frame*, *Textured bands*, *Full profile*, *Magazine*, and a coral *Outline* trace) with a `Show previous` toggle. Across three targeted geometry revisions, this exposed and fixed:
- **Fore-end lower vents**: converted flat raised oval pads into recessed cavities with crisp upper rim highlights, and softened the front triangular cutout's lower lip bevel.
- **Stock diagonal slots & buttpad seam**: rounded overly sharp interior slot tips and replaced a dark rear wedge with the vertical seam + curved relief groove ahead of the rubber buttpad.
- **Reverse-side & grazing orbit integrity**: added inferred right-side fasteners/vents, translucent `1П87` glass, and a continuous recessed front suppressor face (`9,238` → **`13,164` game-ready triangles** in [`Reference prop/Game prop.blend`](./Reference%20prop/Game%20prop.blend)).

---

## 3. Physically Motivated Object-Space Baking Pipeline (`Finish/bake.py`)

Early high-to-low bakes suffered from two classic real-time material traps:
1. **Single flat sheen**: similar roughness across the rubber buttpad, molded polymer grip, and coated steel receiver made the entire weapon reflect studio softboxes as one uniform plastic coat.
2. **Unmotivated noise wear**: applying uniform procedural edge wear across every part looked cheap because protected recesses and unhandled surfaces aged identically to high-contact points.

To solve both reproducibly from code, [`Reference prop/Finish/bake.py`](./Reference%20prop/Finish/bake.py) and [`Reference prop/Finish/blender_io.py`](./Reference%20prop/Finish/blender_io.py) implement a hybrid **Blender `BVHTree`/`bmesh` + NumPy/SciPy 3D object-space baker**:

1. **High-to-Low 3D Guide & Convex Edge Extraction (`blender_io.py`)**:
   - Evaluates the 52 high-poly meshes in headless Blender, builds a world-space `BVHTree` to map every low-poly UV triangle in `Game prop.blend` back to its originating high-poly part ID (`owner`), and samples **only manifold convex design edges** (`edge.calc_face_angle_signed() >= 0.32`) via `bmesh` before bevel tessellation so coplanar triangulation and concave slots never trigger false metal wear.
2. **Ten Calibrated Factory Substrates (`FINISH`)**:
   - Assigns distinct sRGB albedo, perceptual roughness, and metallic baselines per part role: matte scattered `rubber` (`R = 0.85`), `recess` (`0.74`), stippled `grip` (`0.69`), `cheek` (`0.65`), satin `enamel` / `anodized` (`0.49`), swirled `plum` polyamide (`0.48`), phenolic `resin` (`0.40`), oiled `knurl` (`0.43, M = 0.48`), and `oxide` steel (`0.34, M = 0.48`), with smoother rolling offsets (`-0.07`) on the stamped upper dust cover.
3. **Object-Space Hand Polish vs. KD-Tree Edge Chipping (`POLISH` & `EDGE_CONTACT`)**:
   - **`POLISH` capsules** (cyan in the diagnostic mask render below) wrap around palm-contact zones on the pistol grip, vertical foregrip, cheek riser, and magazine body — smoothing micro-stipple amplitude and lowering roughness through hand oil/friction *without* exposing metal.
   - **`EDGE_CONTACT` lobes** (amber highlights along 5 exposed convex runs on the receiver, dust cover, fore-end, stock frame, and optic hood) gate a `scipy.spatial.cKDTree` distance field to real convex edges, chipping coating to `[157, 155, 149]` metallic steel only where the rifle rubs against gear or tabletops.
4. **Triangle-Independent Knurling & Narrow-Band Photo Relief**:
   - Reassigns suppressor band ownership per texel from world-space `X` bounds (`band_bounds`) so analytical helical diamond knurling (`cos(274x ± 52θ)`) wraps cleanly across decimated triangle seams without jagged stair-stepping.
   - Extracts a narrow spatial band (`gaussian_filter(0.55) - gaussian_filter(6.5)`) from the reference photo (`surface.png`) to transfer stamped receiver dimples and the `1П87` housing label without baking photographed lighting, then packs `color.jpg`, `orm.png`, and seam-guarded `normal.png` directly into `reference-prop.glb` and `Game prop.blend`.

![Object-Space Wear Placement Masks — Cyan: Hand Contact Polish, Amber: Convex Edge Metal Exposure](./renders/wear-placement-masks.jpg)

| Three-Quarter Studio Render (`Three-quarter.png`) | Orthographic Side Render (`Side.png`) |
| :---: | :---: |
| ![Finished Three-Quarter Studio Render](./Reference%20prop/Three-quarter.png) | ![Finished Side Profile Render](./Reference%20prop/Side.png) |

---

## 4. Art-Direction Evolution: From Photographer's Bench to *Serrana Passage*

### Iteration 1 — The "Archival Catalog" Critique (`Photographers bench.blend`)
Dropping a 13K-triangle game prop onto an empty floor plane with unconstrained orbit controls immediately broke photorealism whenever the camera dipped to low grazing angles. The first set build ([`Reference prop/Photographers bench.blend`](./Reference%20prop/Photographers%20bench.blend), `27,802` total triangles) constrained polar orbit angles (`50°–66°` above the table), baked vertex-color occlusion/bounce, and baked path-traced diffuse illumination into `uv1` of the wood worktop and olive canvas.

However, pairing a modernized tactical AKS-74U with a vintage folding bellows camera, an old clothbound novel, and reference prints of the gun itself created an unintended **"antique-shop flat lay"** — narrative props chosen backward to justify an archival theme rather than telling a coherent story:

![Intermediate Iteration — Photographer's Bench Set with Vintage Folding Camera](./renders/photographers-bench.jpg)

### Iteration 2 — *Serrana Passage* WebGPU Diorama (`Serrana Passage.blend` & `viewer.js`)
Removing the anachronistic folding camera and leaning into a 7th-gen/PS4 *Uncharted*-inspired coastal expedition story transformed the scene into ***Serrana Passage*** ([`Reference prop/Serrana Passage.blend`](./Reference%20prop/Serrana%20Passage.blend) + [`Prop viewer/viewer.js`](./Prop%20viewer/viewer.js)):

- **Cohesive Environmental Storytelling & Raycast Inspection**:
  - The suppressed AKS-74U rests across an olive canvas field mat between a penciled hydrographic chart of **Serrana Passage**, a patinated **three-arch brass seal** on a twisted waxed lanyard, and an open surveyor's **field journal** with a taped coastal scouting photograph (*"Same mark on the seal. Try the middle steps at ebb."*).
  - Clicking the **chart**, **journal**, or **any surface on the weapon** smoothly reframes `OrbitControls` and tightens azimuth/polar bounds onto that exact 3D hit point (`Escape` or clicking bare tabletop pulls back; `L` toggles lighting).
- **Dual HDR + Path-Traced `uv1` Irradiance Switching**:
  - **Studio / Late Sun (`window.hdr` + `serrana-studio.jpg`)**: warm `0xffdfbc` key spotlight (`470–680` intensity) casting slatted venetian-blind shadows through invisible `colorWrite: false` `Shutter` meshes, paired with path-traced warm bounce on `Worktop` and `Canvas`.
  - **Courtyard / Sea Mist (`courtyard.hdr` + `serrana-courtyard.jpg`)**: cool overcast `0xeaf2ff` sky illumination with shutter slats hidden and matching cool diffuse tabletop bounce.
- **Custom Three.js WebGPU + TSL (`three/tsl`) Post-Processing**:
  - **Depth-Gated Aperture DoF & Highlight Halation**: an 8-tap golden-angle disc gather in `THREE.RenderPipeline` blurs out-of-focus foreground/background while rejecting silhouette bleed via view-space depth deltas, followed by a pre-tonemap 4-tap highlight glow that gives sunlit paper and brass a subtle halo.
  - **Split-Toned Console Film Grade**: custom TSL `AgXToneMapping` node (`film`) with `cos⁴`-style edge vignette, cool slate-blue shadow lift (`[-0.09, +0.005, +0.10]`), warm amber sunlight roll-off (`[+0.11, +0.018, -0.105]`), and pixel-locked monochrome film grain that stays quiet on still frames so small handwritten notes remain legible.
  - **Zero-Idle GPU Budget & `4.9 MB` Fast Startup**: pixel ratio auto-caps to a `1600×900` pixel budget and `invalidate()` halts rendering as soon as camera damping settles. [`Prop viewer/optimize-assets.py`](./Prop%20viewer/optimize-assets.py) transcodes embedded GLB textures to `EXT_texture_webp` (`cwebp -sharp_yuv`, `q=92` normal/ORM, `q=85` albedo), cutting initial transfer from **`13.3 MB` to `4.9 MB`** (`14.2 s` → **`5.6 s`** on throttled 8 Mbps) behind a full-bleed `100dvh` safe-area splash screen (`passage-cover.webp`).

| Late Sun Window Preset (`studio`) | Overcast Sea Mist Preset (`courtyard`) |
| :---: | :---: |
| ![Serrana Passage — Late Sun Preset](./renders/serrana-late-sun.jpg) | ![Serrana Passage — Sea Mist Preset](./renders/serrana-sea-mist.jpg) |

| Full-Bleed Splash Cover — Three-Arch Brass Seal (`passage-cover.webp`) | Raycast Inspection — Surveyor's Field Journal |
| :---: | :---: |
| ![Patinated Brass Seal and Serrana Chart](./Prop%20viewer/web-assets/passage-cover.webp) | ![Open Field Journal Close-Up](./renders/serrana-journal-detail.jpg) |

---

## 5. Directory Layout

```text
03-aks74u-blender/
├── AKs-74u-contact-sheet.jpg          # 26-frame modeling timelapse breakdown (from 17,339-frame study)
├── Reference prop/
│   ├── Reference prop.blend           # Editable 52-mesh high-poly model in 7 collections (62,818 tris)
│   ├── Game prop.blend                # 13,164-tri game asset with packed 2K procedural finish & masks
│   ├── Photographers bench.blend      # Iteration 1 tabletop scene (27,802 tris)
│   ├── Serrana Passage.blend          # Final coastal-expedition set, props & Cycles lightmap setup
│   ├── Build stages.jpg               # 8-step progressive assembly render sheet
│   ├── Parts.png                      # Exploded 7-collection view
│   ├── Three-quarter.png              # Studio three-quarter prop render
│   ├── Side.png                       # Orthographic side profile render
│   ├── Preview.html                   # Interactive 4-mode prop render switcher
│   ├── Match.html                     # 6-region reference vs. model comparison & outline overlay
│   └── Finish/
│       ├── bake.py                    # Object-space FINISH / POLISH / EDGE_CONTACT texture & GLB baker
│       └── blender_io.py              # Headless Blender BVHTree guide & bmesh convex-edge extractor
├── Prop viewer/
│   ├── index.html                     # Full-bleed 100dvh WebGPU canvas + safe-area splash loader
│   ├── style.css                      # Responsive typography, safe-area insets & dissolve transitions
│   ├── viewer.js                      # Three.js 0.187 WebGPU + TSL DoF, AgX film grade & raycast framing
│   ├── stage.json                     # Prop tabletop placement quaternion & translation
│   ├── optimize-assets.py             # Repacks GLB textures into EXT_texture_webp (13.3 MB -> 4.9 MB)
│   ├── vite.config.js                 # Aliases `three` -> `three/webgpu`
│   ├── package.json                   # Vite + Three.js 0.187 scripts
│   ├── public/assets/                 # Source uncompressed GLBs, HDRIs & UV1 diffuse lightmap bakes
│   └── web-assets/                    # WebP-compressed runtime GLBs, HDRIs & splash covers
└── renders/                           # Captured look-dev & wear-mask progression stills
```

*(Note: The raw 17,339-frame video dump archive `AKs-74u-frames.zip` at 218 MB is intentionally omitted from Git tracking to stay well within GitHub file-size limits; [`AKs-74u-contact-sheet.jpg`](./AKs-74u-contact-sheet.jpg) preserves the timestamped keyframes.)*

---

## 6. How to Run & Rebuild

### Run the Interactive WebGPU Prop Viewer
Requires a WebGPU-capable browser (Chrome, Edge, or Safari 18+):

```bash
cd "Prop viewer"
npm install
npm run dev
```

- **Orbit / Zoom**: Drag to orbit within curated tabletop angles; scroll or pinch to zoom (aperture focus tracks camera distance automatically).
- **Click-to-Inspect**: Click the **chart**, **field journal**, or **any part of the AKS-74U** to reframe onto that detail; click bare tabletop or press **`Esc`** to pull back.
- **Toggle Lighting**: Press **`L`** to switch between **Late Sun** (`window.hdr` + slatted shutter shadows) and **Sea Mist** (`courtyard.hdr`).

### Re-Bake the Procedural Prop Finish Headless
Requires Python (`numpy`, `scipy`, `Pillow`) and `blender` on `PATH`:

```bash
python3 "Reference prop/Finish/bake.py" \
  --high "Reference prop/Reference prop.blend" \
  --low "Reference prop/Game prop.blend" \
  --glb "Prop viewer/public/assets/reference-prop.glb" \
  --out /tmp/aks74u-rebake
```

Edit the `FINISH`, `POLISH`, and `EDGE_CONTACT` dictionaries at the top of [`Reference prop/Finish/bake.py`](./Reference%20prop/Finish/bake.py) to art-direct substrate roughness, hand-polish capsules, or convex edge chipping, then run [`Prop viewer/optimize-assets.py`](./Prop%20viewer/optimize-assets.py) (requires `cwebp`) to refresh `Prop viewer/web-assets/`.
