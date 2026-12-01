# Adding a New Modeling Experiment (`experiments/NN-<slug>/`)

Every experiment in `modeling-experiments` is a self-contained folder under `experiments/` that documents **both the final 3D asset and the honest engineering loop** that produced it—including failed hypotheses, clay/macro diagnostics, and reproducible headless verification commands.

---

## 1. Directory Layout Convention

Name the directory `experiments/NN-<kebab-slug>/` (two-digit zero-padded sequence number):

```text
experiments/NN-<slug>/
├── README.md              # Illustrated engineering narrative & reproducible CLI commands
├── src/ or <builder>/     # Modular procedural builders, Blender bpy scripts, or scene graphs
├── scripts/               # Deterministic texture generators, exporters, overlay/zoom auditors, verifiers
├── ref_views/ or reference.jpg   # Primary visual authority (orthographic sheets, photos, keyframes)
├── public/ or assets/     # Runtime/exported .glb, .blend, .hdr, or packed PBR texture maps
└── renders/               # Progressive pass stills (blockout -> clay -> macro audits -> final)
```

---

## 2. Modeling & Verification Loop Checklist

Before marking an experiment complete, run through these five gates:

1. **Progressive Coarse-to-Fine Passes**:
   - Capture an early volumetric blockout render (`Pass 1` / `blockout`) under locked reference and 3/4 cameras before adding bevels, louvers, or fasteners.
2. **Neutral-Gray Clay Surfacing Gate**:
   - Strip away forgiving albedo/metallic textures and render every sub-assembly in neutral satin clay (`roughness ~0.45–0.55`) to expose pinching, facet creases, boolean artifacts, or panel discontinuities.
3. **1:1 Macro Crop & Uniform-Scale Overlay Audits**:
   - Slice high-resolution renders into `1:1` or `4×` side-by-side macro comparison pairs against the reference.
   - Use **uniform-scale silhouette overlays** on orthographic views; avoid forcing 3D CAD dimensions to match perspectively foreshortened 2D pixels from tilted close-range photographs.
4. **Geometric & Material Hygiene**:
   - `0` `NaN` or degenerate normals, `0` unintended non-manifold boundary slits, and strictly positive signed volumes (`vol > 0`) on closed solid meshes.
   - Separate dielectric coatings (rubber, polymer, dry phosphate/anodizing) from metallic edge wear using packed ORM (`R = AO`, `G = Roughness`, `B = Metalness`) and curvature-gated wear masks (`COLOR_0` or object-space bakes).
   - Reopen exported `.glb` / `.blend` files in a clean external engine scene (`GLTFLoader` + headless `blender -b`) to verify portability.
5. **Repository & File-Size Hygiene**:
   - **Every tracked file must be `< 45 MB`** (`find experiments/NN-<slug> -type f -size +45M` must return empty). Omit raw video dumps (`*.zip`), `node_modules/`, `dist/`, `*.blend1`, `__pycache__/`, and `.DS_Store`.
   - Zero hardcoded local user paths (e.g. hardcoded host home directories) or credentials anywhere in scripts or docs.
   - Every Markdown link and image (`%20`-encoded if any path contains spaces) must resolve cleanly on disk.

---

## 3. Experiment `README.md` Template

```markdown
# Experiment NN — <Title & Primary Stack>

![Hero Comparison](<relative-path-to-hero-render>)

One-paragraph summary of the target subject, modeling stack (`Three.js` / `Blender bpy` / `WebGPU`), polygon & draw-call metrics, and what the experiment set out to test.

## 1. Architecture & Component Breakdown
- Coordinate system, scale (`1 unit = 1 m`), and modular sub-assembly hierarchy.
- Triangle, mesh, material, and file-size table.

## 2. Iterative Modeling Loop & Failure Modes
- Pass 1 blockout -> neutral-gray clay diagnostics -> 1:1 macro zone audits.
- Candid post-mortem of what went wrong in intermediate passes and the root-cause geometric or shader fix.

## 3. Surfacing, Wear & Lighting Pipeline
- How roughness/metalness separation, cavity AO, edge wear, and studio/stage lighting are authored.

## 4. How to Run, Rebuild & Verify
Exact copy-pasteable CLI commands to regenerate textures/geometry, export `.glb`/`.blend`, run headless verification, and launch any interactive viewer.
```
