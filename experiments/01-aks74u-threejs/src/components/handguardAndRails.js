import * as THREE from 'three';
import {
  createFilletedPolygonShape,
  extrudeCenteredZ,
  createBeveledBox,
  createSweptGeometry,
  createPicatinnyRail,
  createFastener,
  createLatheAlongX,
  ensureCleanGeometry,
  buildMergedMeshes,
} from '../utils/geometryHelpers.js';

/**
 * Strips any zero-area degenerate triangles before normal computation so every mesh has 100% unit normals.
 */
function cleanNonDegenerate(geom, creaseDeg = 36) {
  const g = geom.index ? geom.toNonIndexed() : geom.clone();
  const pos = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  const keepPos = [];
  const keepUv = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const cb = new THREE.Vector3();

  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    cb.subVectors(c, b);
    ab.subVectors(a, b);
    cb.cross(ab);
    if (cb.lengthSq() > 1e-16) {
      keepPos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      if (uv) {
        keepUv.push(
          uv.getX(i), uv.getY(i),
          uv.getX(i + 1), uv.getY(i + 1),
          uv.getX(i + 2), uv.getY(i + 2)
        );
      }
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(keepPos, 3));
  if (uv && keepUv.length === (keepPos.length / 3) * 2) {
    out.setAttribute('uv', new THREE.Float32BufferAttribute(keepUv, 2));
  }
  return ensureCleanGeometry(out, creaseDeg);
}

/**
 * Extracts unique non-duplicate 2D points from a `THREE.Shape` created by `createFilletedPolygonShape`.
 */
function extractUniqueShapePoints(shape) {
  const pts = shape.curves.map((c) => c.v1.clone());
  const clean = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = clean.length > 0 ? clean[clean.length - 1] : pts[pts.length - 1];
    if (pts[i].distanceTo(prev) > 1e-5) {
      clean.push(pts[i]);
    }
  }
  return clean;
}

/**
 * Sutherland-Hodgman half-plane clipper keeping points with `nx * x + ny * y >= minVal`.
 */
function clipPolygonHalfPlane(pts, nx, ny, minVal) {
  const out = [];
  const n = pts.length;
  if (n === 0) return out;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const da = nx * a[0] + ny * a[1] - minVal;
    const db = nx * b[0] + ny * b[1] - minVal;
    if (da >= -1e-9) out.push(a);
    if ((da >= -1e-9 && db < -1e-9) || (da < -1e-9 && db >= -1e-9)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/**
 * Clips a convex CCW 2D polygon to the parallel diagonal band `[cCenter - halfW, cCenter + halfW]`
 * along unit normal `(nx, ny)` and returns a clean CW `THREE.Path` hole with filleted CNC corners.
 */
function createClippedLouverHole(windowPoly, nx, ny, cCenter, halfW, filletR = 0.0018, arcSegs = 1) {
  let poly = clipPolygonHalfPlane(windowPoly, nx, ny, cCenter - halfW);
  poly = clipPolygonHalfPlane(poly, -nx, -ny, -(cCenter + halfW));
  if (poly.length < 3) return null;

  const dedup = [];
  for (let i = 0; i < poly.length; i++) {
    const prev = dedup.length > 0 ? dedup[dedup.length - 1] : poly[poly.length - 1];
    if (Math.hypot(poly[i][0] - prev[0], poly[i][1] - prev[1]) > 0.0004) {
      dedup.push(poly[i]);
    }
  }
  if (dedup.length < 3) return null;

  const filleted = createFilletedPolygonShape(dedup, filletR, arcSegs);
  const pts = extractUniqueShapePoints(filleted);
  if (pts.length < 3) return null;
  pts.reverse(); // CW winding for ExtrudeGeometry holes
  const path = new THREE.Path(pts);
  path.closePath();
  return path;
}

/**
 * Converts a CCW polygon array `[[x, y], ...]` into a filleted CW `THREE.Path` hole.
 */
function createFilletedHolePath(ccwPts, filletR = 0.0014, arcSegs = 1) {
  const filleted = createFilletedPolygonShape(ccwPts, filletR, arcSegs);
  const pts = extractUniqueShapePoints(filleted);
  pts.reverse();
  const path = new THREE.Path(pts);
  path.closePath();
  return path;
}

/**
 * Builds the Zenitco B-11 + B-12 "КЛАССИКА" ventilated railed handguard (`v2` proportions & crisp hard-surface creases):
 *   - Upper B-12 stepped over-barrel bridge with 7 closely-spaced parallel diagonal louver slots
 *     separated by thin (~2.5 mm) parallel ribs framing the recessed horizontal wood window.
 *   - Lower B-11 milled aluminum chassis with 6 closely-spaced parallel diagonal louver openings
 *     + 2 sharp geometric triangular/trapezoidal rear lightening cutouts at the receiver-overlap skirt.
 *   - Stepped bottom Picatinny rail spine with 8 circular horizontal lightening holes (~4.0 mm clear dia).
 *   - Crisp-edged open 3D T-slot recoil undercuts beneath the 4 `Б-12 "КЛАССИКА"` side-rail teeth at `v2` position.
 *   - Sculpted crowned AKS-74U laminated wood gas-tube inset (`u in [0.04..0.44], v in [0.05..0.95]`, outward normals)
 *     capped by watertight dark stamped-steel front & rear retainer ferrules.
 */
export function buildHandguardAndRails(config, materials, { pass = 5, detailLevel = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'HandguardAndRails';
  const hc = config.handguard;
  group.position.set(...hc.pivot);

  const x0 = hc.startX;               // -0.006
  const x1 = hc.startX + hc.length;   // +0.138
  const hwLow = hc.lowerWidthZ * 0.5; // 0.0205
  const hwUp = hc.upperWidthZ * 0.5;  // 0.01825
  const wallT = hc.wallThickness;     // 0.0044

  if (pass <= 2) {
    const cx = x0 + hc.length * 0.5;
    if (pass === 1) {
      const hHeight = hc.topBridgeY - hc.bottomY;
      const mainBody = ensureCleanGeometry(new THREE.BoxGeometry(hc.length, hHeight, hc.lowerWidthZ));
      mainBody.translate(cx, (hc.topBridgeY + hc.bottomY) * 0.5, 0);
      buildMergedMeshes({ anodizedAluminum: [mainBody] }, materials, 'HandguardAndRails').forEach((m) => group.add(m));
      return group;
    }
    const lowH = hc.lowerTopY - hc.bottomY;
    const lowBox = ensureCleanGeometry(new THREE.BoxGeometry(hc.length, lowH, hc.lowerWidthZ));
    lowBox.translate(cx, (hc.lowerTopY + hc.bottomY) * 0.5, 0);
    const upH = hc.topBridgeY - 0.024;
    const upBox = ensureCleanGeometry(new THREE.BoxGeometry(hc.length - 0.010, upH, hc.upperWidthZ));
    upBox.translate(cx + 0.002, (hc.topBridgeY + 0.024) * 0.5, 0);
    const woodLen = hc.woodInsetEndX - hc.woodInsetStartX;
    const woodCyl = ensureCleanGeometry(new THREE.CylinderGeometry(hc.woodInsetRadius, hc.woodInsetRadius, woodLen, 12));
    woodCyl.rotateZ(-Math.PI * 0.5);
    woodCyl.translate((hc.woodInsetStartX + hc.woodInsetEndX) * 0.5, hc.woodCenterY, 0);
    buildMergedMeshes(
      { anodizedAluminum: [lowBox, upBox], bakeliteWood: [woodCyl] },
      materials,
      'HandguardAndRails'
    ).forEach((m) => group.add(m));
    return group;
  }

  const isHigh = detailLevel === 'high';
  const aluParts = [];
  const woodParts = [];
  const steelParts = [];
  const polyParts = [];
  const exposedParts = [];

  // ============================================================================
  // 1. LOWER B-11 MILLED CHASSIS (`Z = ±0.0205`, exact `v2` envelope & louvers)
  // ============================================================================
  const thetaLow = -0.64;
  const nxLow = -Math.sin(thetaLow);
  const nyLow = Math.cos(thetaLow);

  const lowWindow = [
    [-0.0010, -0.0145],
    [0.0185, -0.0252],
    [0.0598, -0.0252],
    [0.0598, 0.0046],
    [0.0045, 0.0046],
    [-0.0010, 0.0010],
  ];

  for (const sign of [1, -1]) {
    const b11Pts = [
      [-0.004, -0.0415, 0.0016],
      [0.002, hc.bottomY, 0.0016],
      [0.034, hc.bottomY, 0.0015],
      [0.039, -0.0285, 0.0015],
      [0.131, -0.0285, 0.0015],
      [0.133, -0.0410, 0.0015],
      [x1, -0.0375, 0.0018],
      [x1, 0.0110, 0.0018],
      [0.124, 0.0110, 0.0015],
      [0.121, 0.0085, 0.0015],
      [0.004, 0.0085, 0.0016],
      [-0.005, 0.0035, 0.0018],
      [x0, -0.0180, 0.0018],
    ];
    const b11Shape = createFilletedPolygonShape(b11Pts, 0.0015, 1);

    // 6 closely-spaced parallel diagonal louver openings (5.6 mm slot width, ~2.6 mm parallel ribs)
    for (let i = 0; i < 6; i++) {
      const nCenter = -0.0082 + i * 0.0081;
      const hole = createClippedLouverHole(lowWindow, nxLow, nyLow, nCenter, 0.0028, 0.0019, 1);
      if (hole) b11Shape.holes.push(hole);
    }

    // Small circular lightening hole at `(X ≈ 0.054, Y ≈ -0.019)` right behind `Б-12`
    {
      const rearMidHolePts = [];
      const rmSegs = isHigh ? 12 : 8;
      for (let s = 0; s < rmSegs; s++) {
        const a = -(Math.PI * 2 * s) / rmSegs;
        rearMidHolePts.push(new THREE.Vector2(0.0542 + Math.cos(a) * 0.0032, -0.0192 + Math.sin(a) * 0.0032));
      }
      const rmPath = new THREE.Path(rearMidHolePts);
      rmPath.closePath();
      b11Shape.holes.push(rmPath);
    }

    // 2 sharp geometric triangular/trapezoidal lightening cutouts at rear receiver-overlap skirt
    const rearCutoutA = createFilletedHolePath(
      [
        [-0.0008, -0.0392],
        [0.0132, -0.0392],
        [0.0172, -0.0305],
        [-0.0008, -0.0175],
      ],
      0.0013,
      1
    );
    const rearCutoutB = createFilletedHolePath(
      [
        [0.0163, -0.0392],
        [0.0318, -0.0392],
        [0.0342, -0.0335],
        [0.0203, -0.0305],
      ],
      0.0013,
      1
    );
    b11Shape.holes.push(rearCutoutA, rearCutoutB);

    // Forward Basis lightening slots (visible through B-12 open T-slot undercuts on +Z and directly on -Z)
    for (const fx of [0.078, 0.109]) {
      const basisSlot = createFilletedHolePath(
        [
          [fx - 0.011, -0.0150],
          [fx + 0.011, -0.0150],
          [fx + 0.011, -0.0065],
          [fx - 0.011, -0.0065],
        ],
        0.0022,
        1
      );
      b11Shape.holes.push(basisSlot);
    }

    // Crisp 36-deg creaseDeg keeps flat +Z/-Z plates 100% razor-flat without 45-deg bevel bleed!
    const b11Side = cleanNonDegenerate(
      extrudeCenteredZ(b11Shape, wallT * 0.92, {
        bevel: isHigh ? 0.00075 : 0.0004,
        bevelSegments: 1,
        curveSegments: 1,
      }),
      36
    );
    b11Side.translate(0, 0, sign * (hwLow - wallT * 0.46));
    aluParts.push(b11Side);

    // Stepped-inward bottom Picatinny rail spine cheek (`X = 0.0355..0.1328`, `Y = -0.0434..-0.0280`)
    // with 8 bold circular horizontal lightening holes (~4.0 mm clear dia; 12 segs = 30 deg < 36 deg -> smooth bores, flat cheek!)
    const spineShape = createFilletedPolygonShape(
      [
        [0.0355, -0.0434],
        [0.1328, -0.0434],
        [0.1328, -0.0280],
        [0.0355, -0.0280],
      ],
      0.0012,
      1
    );
    const holeSegs = isHigh ? 12 : 8;
    for (let k = 0; k < 8; k++) {
      const hx = 0.0425 + k * 0.0118;
      const hy = -0.0362;
      const holePts = [];
      for (let s = 0; s < holeSegs; s++) {
        const a = -(Math.PI * 2 * s) / holeSegs; // CW winding
        holePts.push(new THREE.Vector2(hx + Math.cos(a) * 0.0024, hy + Math.sin(a) * 0.0024));
      }
      const cPath = new THREE.Path(holePts);
      cPath.closePath();
      spineShape.holes.push(cPath);
    }
    const spineCheek = cleanNonDegenerate(
      extrudeCenteredZ(spineShape, 0.0030, {
        bevel: isHigh ? 0.0004 : 0.00025,
        bevelSegments: 1,
        curveSegments: 1,
      }),
      isHigh ? 36 : 48
    );
    spineCheek.translate(0, 0, sign * 0.0182);
    aluParts.push(spineCheek);
  }

  const spineDarkCore = ensureCleanGeometry(new THREE.BoxGeometry(0.095, 0.0135, 0.0370), 34);
  spineDarkCore.translate(0.084, -0.0362, 0);
  polyParts.push(spineDarkCore);

  const floorPlate = ensureCleanGeometry(new THREE.BoxGeometry(0.036, 0.0048, hc.lowerWidthZ - wallT * 1.6), 34);
  floorPlate.translate(0.017, hc.bottomY + 0.0024, 0);
  const frontCollar = ensureCleanGeometry(new THREE.BoxGeometry(0.0070, 0.046, hc.lowerWidthZ - 0.005), 34);
  frontCollar.translate(x1 - 0.0038, -0.014, 0);
  const rearInsertBlock = ensureCleanGeometry(new THREE.BoxGeometry(0.0085, 0.042, hc.lowerWidthZ - 0.009), 34);
  rearInsertBlock.translate(x0 + 0.0045, -0.018, 0);
  aluParts.push(floorPlate, frontCollar, rearInsertBlock);

  // ============================================================================
  // 2. UPPER B-12 "КЛАССИКА" STEPPED BRIDGE (`Y = +0.0248` to `+0.0440`, exact `v2`)
  // ============================================================================
  const thetaUp = -0.615;
  const nxUp = -Math.sin(thetaUp);
  const nyUp = Math.cos(thetaUp);
  const upWindow = [
    [0.0065, 0.0278],
    [0.1265, 0.0278],
    [0.1265, 0.0400],
    [0.0065, 0.0400],
  ];

  for (const sign of [1, -1]) {
    const b12Pts = [
      [0.002, 0.0248, 0.0016],
      [0.133, 0.0248, 0.0016],
      [0.135, 0.0385, 0.0020],
      [0.129, hc.topBridgeY, 0.0020],
      [0.004, hc.topBridgeY, 0.0018],
      [0.001, 0.0380, 0.0018],
    ];
    const b12Shape = createFilletedPolygonShape(b12Pts, 0.0014, 1);

    for (let j = 0; j < 7; j++) {
      const nCenter = 0.0355 + j * 0.0099;
      const hole = createClippedLouverHole(upWindow, nxUp, nyUp, nCenter, 0.0037, 0.0019, 1);
      if (hole) b12Shape.holes.push(hole);
    }

    const b12Side = cleanNonDegenerate(
      extrudeCenteredZ(b12Shape, wallT * 0.88, {
        bevel: isHigh ? 0.0007 : 0.00035,
        bevelSegments: 1,
        curveSegments: 1,
      }),
      36
    );
    b12Side.translate(0, -0.034, 0);
    b12Side.rotateX(-sign * 0.135);
    b12Side.translate(0, 0.034, sign * (hwUp - wallT * 0.34));
    aluParts.push(b12Side);

    const frontPillar = cleanNonDegenerate(
      createBeveledBox(0.0078, 0.0175, wallT * 0.88, 0.0008, {
        cx: 0.1318,
        cy: 0.0172,
        cz: sign * (hwUp - wallT * 0.20),
      }),
      34
    );
    aluParts.push(frontPillar);
  }

  const topDeck = ensureCleanGeometry(new THREE.BoxGeometry(hc.length - 0.016, 0.0042, hc.upperWidthZ - 0.008), 34);
  topDeck.translate(0.067, hc.topBridgeY - 0.0021, 0);
  aluParts.push(topDeck);

  // ============================================================================
  // 3. INTERNAL BARREL, HEAT SHIELD & SCULPTED AKSU WOOD GAS-TUBE INSET (`v2` + positive signed volume!)
  // ============================================================================
  const innerBarrel = cleanNonDegenerate(
    new THREE.CylinderGeometry(0.0094, 0.0110, hc.length - 0.006, isHigh ? 14 : 8),
    44
  );
  innerBarrel.rotateZ(-Math.PI * 0.5);
  innerBarrel.translate(x0 + hc.length * 0.5, -0.001, 0);
  steelParts.push(innerBarrel);

  const lowerLiner = cleanNonDegenerate(
    new THREE.CylinderGeometry(0.0142, 0.0142, hc.length - 0.024, isHigh ? 12 : 8, 1, true, Math.PI * 0.6, Math.PI * 1.8),
    44
  );
  lowerLiner.rotateZ(-Math.PI * 0.5);
  lowerLiner.translate(x0 + hc.length * 0.5 + 0.002, -0.006, 0);
  steelParts.push(lowerLiner);

  // Sculpted, gently tapered & crowned AKS-74U laminated upper wood gas-tube cover (`woodRing.reverse()` -> outward normals!)
  const wR = hc.woodInsetRadius; // 0.0146
  const woodProfileShape = createFilletedPolygonShape(
    [
      [-0.0095, -wR * 0.90, 0.0018],
      [-0.0050, -wR * 1.03, 0.0025],
      [0.0035, -wR * 1.01, 0.0035],
      [0.0125, -wR * 0.72, 0.0045],
      [0.0148, 0.0, 0.0050],
      [0.0125, wR * 0.72, 0.0045],
      [0.0035, wR * 1.01, 0.0035],
      [-0.0050, wR * 1.03, 0.0025],
      [-0.0095, wR * 0.90, 0.0018],
    ],
    0.0022,
    isHigh ? 2 : 1
  );
  const woodRing = extractUniqueShapePoints(woodProfileShape);
  woodRing.reverse(); // CW (u, v) ring -> strictly outward normals & positive signed volume!
  const woodSpine = new THREE.LineCurve3(
    new THREE.Vector3(hc.woodInsetStartX + 0.0035, hc.woodCenterY, 0),
    new THREE.Vector3(hc.woodInsetEndX - 0.0015, hc.woodCenterY, 0)
  );
  const woodGeo = cleanNonDegenerate(
    createSweptGeometry(woodRing, woodSpine, {
      tubularSegments: isHigh ? 8 : 4,
      scaleFn: (t) => {
        const endTaper = Math.sin(Math.PI * THREE.MathUtils.clamp(t, 0.0, 1.0));
        const s = 0.93 + 0.08 * Math.pow(endTaper, 0.45);
        return [s, s];
      },
      capStart: true,
      capEnd: true,
      uvScale: 3.2,
    }),
    46
  );

  // Strictly constrain all wood inset UVs inside u in [0.04..0.44], v in [0.05..0.95]
  const wPos = woodGeo.getAttribute('position');
  const wUv = woodGeo.getAttribute('uv');
  const wX0 = hc.woodInsetStartX + 0.0035;
  const wXSpan = Math.max(0.001, hc.woodInsetEndX - 0.0015 - wX0);
  for (let i = 0; i < wUv.count; i++) {
    const wx = wPos.getX(i);
    const wy = wPos.getY(i) - hc.woodCenterY;
    const wz = wPos.getZ(i);
    const tLong = THREE.MathUtils.clamp((wx - wX0) / wXSpan, 0, 1);
    const arc = THREE.MathUtils.clamp((Math.atan2(wz, wy + 0.012) / Math.PI) * 0.5 + 0.5, 0, 1);
    const uMapped = THREE.MathUtils.clamp(0.05 + arc * 0.38, 0.04, 0.44);
    const vMapped = THREE.MathUtils.clamp(0.06 + tLong * 0.88, 0.05, 0.95);
    wUv.setXY(i, uMapped, vMapped);
  }
  woodParts.push(woodGeo);

  // Watertight closed stamped-steel rear & front gas-tube retainer ferrules (`v2` exact positions)
  const rearFerrule = cleanNonDegenerate(
    createLatheAlongX(
      [
        [0.0015, 0.0001],
        [0.0015, 0.0095],
        [0.0022, wR * 0.99],
        [0.0082, wR * 0.99],
        [0.0092, wR * 1.05],
        [0.0106, wR * 1.05],
        [0.0110, wR * 0.93],
        [0.0110, 0.0001],
      ],
      isHigh ? 16 : 8,
      42
    ),
    42
  );
  rearFerrule.translate(0, hc.woodCenterY + 0.0005, 0);
  steelParts.push(rearFerrule);

  const frontFerrule = cleanNonDegenerate(
    createLatheAlongX(
      [
        [0.1195, 0.0001],
        [0.1195, wR * 0.93],
        [0.1200, wR * 1.05],
        [0.1215, wR * 1.05],
        [0.1225, wR * 0.99],
        [0.1285, wR * 0.97],
        [0.1295, 0.0108],
        [0.1380, 0.0108],
        [0.1380, 0.0001],
      ],
      isHigh ? 16 : 8,
      42
    ),
    42
  );
  frontFerrule.translate(0, hc.woodCenterY + 0.0005, 0);
  steelParts.push(frontFerrule);

  // ============================================================================
  // 4. TOP, BOTTOM & CRISP-EDGED 4-TOOTH `Б-12 "КЛАССИКА"` SIDE RAIL (`v2` position!)
  // ============================================================================
  const topRail = cleanNonDegenerate(createPicatinnyRail(hc.length - 0.018, 12, { detailLevel }), 34);
  topRail.translate(0.067, hc.topBridgeY - 0.0005, 0);
  aluParts.push(topRail);

  const botRail = cleanNonDegenerate(createPicatinnyRail(0.098, 10, { detailLevel }), 34);
  botRail.rotateX(Math.PI);
  botRail.translate(0.084, hc.bottomY + 0.0005, 0);
  aluParts.push(botRail);

  // Exact `v2` Right-Side (+Z) B-12 Rail footprint (`X = 0.0635..0.1310`, `sCx = 0.09725`, `cy = -0.0216`)
  // upgraded with crisp-edged open 3D T-slot recoil undercuts beneath 4 standalone Picatinny teeth!
  const sStartX = 0.0635;
  const sLen = 0.0675;
  const sCx = sStartX + sLen * 0.5;

  const lowerClampBar = cleanNonDegenerate(
    createBeveledBox(sLen, 0.0112, 0.0050, 0.0007, {
      cx: sCx,
      cy: -0.0216,
      cz: hwLow + 0.0019, // Exact `v2` outer +Z face at hwLow + 0.0044
    }),
    32
  );
  aluParts.push(lowerClampBar);

  // Deeply recessed dark inner T-slot channel floor (`Z = hwLow + 0.0003`) behind the 4 open undercuts
  const undercutShadowBack = ensureCleanGeometry(new THREE.BoxGeometry(sLen - 0.004, 0.0170, 0.0016), 32);
  undercutShadowBack.translate(sCx, -0.0072, hwLow + 0.0003);
  polyParts.push(undercutShadowBack);

  const toothCount = 4;
  const toothLenX = 0.0116;
  const slotGapX = (sLen - toothCount * toothLenX) / (toothCount - 1); // 0.00703 m crisp open recoil slots

  // Crisp MIL-STD-1913 Picatinny dovetail tooth profile (`creaseDeg = 32` -> razor-sharp planar bevels, zero blobbing!)
  const toothProfile = new THREE.Shape([
    new THREE.Vector2(-0.0086, 0.0),
    new THREE.Vector2(0.0086, 0.0),
    new THREE.Vector2(0.0086, 0.0018),
    new THREE.Vector2(0.0106, 0.0038),
    new THREE.Vector2(0.0090, 0.0058),
    new THREE.Vector2(-0.0090, 0.0058),
    new THREE.Vector2(-0.0106, 0.0038),
    new THREE.Vector2(-0.0086, 0.0018),
  ]);
  toothProfile.closePath();
  const toothProto = cleanNonDegenerate(
    extrudeCenteredZ(toothProfile, toothLenX, {
      bevel: isHigh ? 0.0004 : 0.0002,
      bevelSegments: 1,
      curveSegments: 1,
    }),
    32
  );
  toothProto.rotateZ(Math.PI * 0.5);
  toothProto.rotateY(Math.PI * 0.5);

  // Recessed recoil-slot spine (`Z = hwLow .. hwLow + 0.0022`) leaving ~4.2 mm deep open recoil slots between the 4 teeth
  const recoilSlotSpine = ensureCleanGeometry(new THREE.BoxGeometry(sLen - 0.001, 0.0170, 0.0024), 32);
  recoilSlotSpine.translate(sCx, 0.0116, hwLow + 0.0010);
  aluParts.push(recoilSlotSpine);

  for (let i = 0; i < toothCount; i++) {
    const tx = sStartX + toothLenX * 0.5 + i * (toothLenX + slotGapX);
    const tooth = toothProto.clone();
    tooth.translate(tx, 0.0116, hwLow + 0.0002);
    aluParts.push(tooth);

    // Crisp-edged split upper & lower vertical T-slot mounting reliefs beneath each tooth (`Y = -0.0160..+0.0028`)
    const upperRelief = ensureCleanGeometry(new THREE.BoxGeometry(0.0060, 0.0068, 0.0030), 30);
    upperRelief.translate(tx, -0.0024, hwLow + 0.0014);
    const lowerRelief = ensureCleanGeometry(new THREE.BoxGeometry(0.0060, 0.0068, 0.0030), 30);
    lowerRelief.translate(tx, -0.0122, hwLow + 0.0014);
    aluParts.push(upperRelief, lowerRelief);
  }
  toothProto.dispose();

  const upperSideGusset = ensureCleanGeometry(new THREE.BoxGeometry(sLen - 0.006, 0.0075, 0.0050), 32);
  upperSideGusset.translate(sCx, 0.0232, hwUp + 0.0015);
  aluParts.push(upperSideGusset);

  if (isHigh) {
    const boltProto = cleanNonDegenerate(
      createFastener({ type: 'hex', radius: 0.0018, height: 0.0011, radialSegments: 8 }),
      36
    );
    // Subtle recessed Basis clamping bolts inside the 3 deep open T-slot undercuts (+Z) & left-side bolts (-Z)
    for (let s = 0; s < 3; s++) {
      const sx = sStartX + toothLenX + slotGapX * 0.5 + s * (toothLenX + slotGapX);
      const sb = boltProto.clone();
      sb.translate(sx, -0.0073, hwLow + 0.0008);
      exposedParts.push(sb);
    }
    for (const [bx, by] of [
      [0.018, -0.0368],
      [0.072, -0.0235],
      [0.118, -0.0235],
    ]) {
      const b = boltProto.clone();
      b.rotateY(Math.PI);
      b.translate(bx, by, -hwLow - 0.0001);
      exposedParts.push(b);
    }
    boltProto.dispose();
  }

  buildMergedMeshes(
    {
      anodizedAluminum: aluParts,
      bakeliteWood: woodParts,
      coatedSteel: steelParts,
      darkPolymer: polyParts,
      exposedMetal: exposedParts,
    },
    materials,
    'HandguardAndRails'
  ).forEach((m) => group.add(m));

  // Exact `v2` Pass 4+ "Б-12 "КЛАССИКА"" laser-etched marking flush on the lower clamping bar
  if (pass >= 4 && materials.decals && materials.decals !== materials.clay) {
    const b12Geo = new THREE.PlaneGeometry(0.055, 0.0074);
    const uv = b12Geo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, 0.510 + uv.getX(i) * 0.440, 0.800 + uv.getY(i) * 0.072);
    }
    b12Geo.translate(sCx, -0.0216, hwLow + 0.00465);
    const b12Mesh = new THREE.Mesh(b12Geo, materials.decals);
    b12Mesh.name = 'HandguardAndRails_B12Label';
    group.add(b12Mesh);
  }

  return group;
}
