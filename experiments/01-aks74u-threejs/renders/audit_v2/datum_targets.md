# Stage 1 datum targets (locked reference camera)

These are photo landmark targets, solved by unprojecting `reference.jpg` pixels through the exact locked `reference` camera.

- Camera: fov 30.6, roll 35.3°, pos (-0.245, 0.148, 1.325), target (-0.036, -0.062, 0), 2000×1721.
- The viewer's hidden view offset is included: `setViewOffset(w, h, -110, 0, w, h)`. Scripted renders always carry it because `configure()` never sets `state.hideUi`, and the baseline renders carry it too.
- Scale: 2.29 px/mm along X and 2.31 px/mm along Y at the bore origin.
- Pixel readings come from 2–2.5× gridded crops (±3 px). Where a model point was available, the camera replica was checked against it: Перст-4 plug, screw and muzzle project within 1–4 px of the render.

Each part must place the listed feature at the **Target (X, Y)** world position, in metres × 1000. Columns:

- **Before px**: residual in the current renders.
- **Datum px**: predicted residual if the part honours the new `WEAPON_CONFIG` datums as a rigid shift.
- **Build px**: residual of the build as it stands right now.

| Landmark (plane z) | Target X, Y (mm) | Before px | Datum px | Build px | Owner / note |
|---|---|---:|---:|---:|---|
| EOTech rear dial (z 26) | -104.8, 104.8 | 90.6 | 40.4 | 90.6 | optic. **Geometry is world-space via `wx/wy`, so the optic did not move with the config.** The hood is also taller and longer than a rigid shift allows. |
| EOTech front dial (z 26) | -67.7, 94.1 | 84.9 | 7.5 | 84.9 | optic |
| EOTech hood rear-top corner (z 25) | -70.6, 139.7 | 97.7 | 28.1 | 97.7 | optic (hood crest about 11 mm taller than `hoodTopY` 0.128) |
| EOTech battery nose (z 10) | 32.9, 75.2 | 72.1 | 2.1 | 72.1 | optic |
| РП-1 knob face (z 37) | -29.5, 18.9 | 42.4 | 14.4 | 14.4 | controls (`boltCarrierX` −0.029; the remaining offset is +6 mm Y) |
| Перст-4 C-plug (z 27) | 130.4, 83.3 | 88.6 | 6.8 | 6.8 | upperAccessory |
| Перст-4 slotted screw (z 24) | 74.4, 68.6 | 71.8 | 10.7 | 10.7 | upperAccessory (plug-to-screw spacing is 56 mm in the photo vs 49 mm in the model) |
| Front-sight windage drum (z 20) | 175.9, 49.7 | 82.1 | 0.8 | 28.5 | frontSection (`sightEarTopY` +12 mm is not consumed yet) |
| Suppressor rear face (z 0) | 201.5, -2.0 | 87.9 | 3.2 | 3.2 | suppressor |
| Suppressor seam groove (z 22) | 297.4, 12.6 | 65.0 | 19.4 | 20.4 | suppressor (`midSeamFraction` 0.385 is not consumed; the seam is hard-coded) |
| Muzzle face centre (z 0) | 450.3, 3.0 | 63.8 | 6.0 | 6.0 | suppressor |
| Б-12 "КЛАССИКА" lower bar label (z 30) | 117.6, -15.5 | 105.4 | ~2 | 68.9 | handguard. **Resolved: `bottomY` −0.043 → −0.0275.** Б-11 steps up 15.5 mm above the receiver floor; rail bottom ≈ −0.029, Б-12 bar ≈ −0.0155. |
| Foregrip rear clamp screw (z 16) | 87.0, -30.5 | 53.6 | ~3 | 47.5 | forwardGrip. **Resolved: `pivot` [0.106, −0.029, 0].** The clamp top sits on the Б-11 rail bottom. |
| Foregrip front clamp screw (z 16) | 125.6, -31.1 | 56.1 | 47.4 | 47.4 | forwardGrip |
| Foregrip miter toe, front (z 0) | 128.1, -118.8 | 52.0 | ~3 | 29.1 | forwardGrip. **`gripLengthY` 0.050 → 0.074** (+24 mm shaft); still not consumed, so the worker must use it. |
| Foregrip miter heel, rear (z 0) | 99.7, -98.1 | 56.0 | ~3 | 34.3 | forwardGrip (miter cut ≈ 35°: toe-to-heel ΔX 28.4 mm, ΔY 20.7 mm) |
| Grip top-front (z 0) | -209.2, -39.6 | 63.7 | 0.1 | 11.3 | pistolGrip |
| Grip top-rear (z 0) | -271.7, -41.4 | 96.8 | 0.3 | 10.1 | pistolGrip |
| Grip pommel front (z 0) | -248.8, -163.9 | 111.8 | 0.5 | 24.9 | pistolGrip (`topDepthX`/`bottomDepthX` are not consumed) |
| Grip pommel rear (z 0) | -291.0, -149.7 | 99.2 | 0.4 | 14.7 | pistolGrip |
| Dust-cover rear-top corner (z 0) | -254.7, 44.5 | 47.4 | 0.9 | 2.5 | mainBody |
| Stock cheek crown rear (z 0) | -480.9, 28.7 | 43.4 | 18.4 | 34.6 | stock (`cheekRise` is not consumed) |
| Stock cheek C-lip front (z 0) | -358.9, 24.6 | 29.2 | 50.6 | 57.7 | stock: **keep this point where it is**, so the cheek grows about 20 mm forward relative to the pivot |
| Stock ЗЕНИТ medallion (z 30) | -490.2, -31.7 | 77.0 | 47.2 | 47.2 | stock: medallion sits 28 mm behind the ПТ-3 label and +18 mm higher |
| Stock buttpad toe (z 0) | -510.9, -117.8 | 55.0 | 0.9 | 11.0 | stock |
| Stock ПТ-3 label (z 17) | -461.9, 0.5 | 12.4 | 42.2 | 42.2 | stock: label stays put; move it about +16 mm relative to the new pivot |

## Stock re-proportioning (decided in #35)

The stock hinge pivot follows the receiver rear (−0.275). Inside the stock, the targets below are absolute world positions in mm. The stock is not a rigid shift: the C-lip and ПТ-3 label stay where they are while the butt grows rearward.

| Feature | Target X, Y (mm) | Relative to new pivot (−275, −11) |
|---|---|---|
| Cheek C-lip front | −358.9, 24.6 | −83.9, +35.6 |
| ПТ-3 label | −461.9, 0.5 | −186.9, +11.5 |
| Cheek crown rear | −480.9, 28.7 | −205.9, +39.7 |
| ЗЕНИТ medallion centre | −490.2, −31.7 | −215.2, −20.7 |
| Buttpad toe (lowest) | −510.9, −117.8 | −235.9, −106.8 |

Other solved values: receiver bottom at the magwell is −42.3 mm in the photo, so `bottomFrontY` −0.043 is unchanged. Overall solved length is 0.966 m, and the viewer readout now says 0.97 m.

## Config fields that the components ignore today (component workers must consume them)

- `optic.*`: all geometry is authored in world space through `wx/wy`, so changing `pivot` or the X/Y fields does not move it.
- `stock.cheekRise` and `stock.cheekLength`.
- `forwardGrip.gripLengthY`, `clampLengthX`, `forwardRakeRad`.
- `frontSection.sightEarTopY`, `sightBlockStartX/EndX`.
- `suppressor.midSeamFraction`.
- `pistolGrip.topDepthX` and `bottomDepthX`.
