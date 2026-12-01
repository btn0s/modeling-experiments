import * as THREE from 'three';
import {
  createFilletedPolygonShape,
  createRoundedRectShape,
  extrudeCenteredZ,
  createBeveledBox,
  createPicatinnyRail,
  createFastener,
  computeAngleWeightedNormals,
  applyTriplanarBoxUVs,
  ensureCleanGeometry,
  buildMergedMeshes,
} from '../utils/geometryHelpers.js';

/**
 * Generates `segs` strictly distinct circle points (no duplicate closing vertex,
 * with half-step phase offset on CW holes to avoid collinear Earcut bridges).
 */
function createDistinctCirclePts(cx, cy, r, segs = 12, clockwise = false) {
  const pts = [];
  const phase = clockwise ? Math.PI / segs : 0.0;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const a = (clockwise ? -t * Math.PI * 2 : t * Math.PI * 2) + phase;
    pts.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
  }
  return pts;
}

function createCircleHolePath(cx, cy, r, segs = 12) {
  const path = new THREE.Path(createDistinctCirclePts(cx, cy, r, segs, true));
  path.closePath();
  return path;
}

function createAnnulusShape(outerR, innerR, outerSegs = 12, innerSegs = 8) {
  const shape = new THREE.Shape(createDistinctCirclePts(0, 0, outerR, outerSegs, false));
  shape.closePath();
  shape.holes.push(createCircleHolePath(0, 0, innerR, innerSegs));
  return shape;
}

function createTranslatedBox(lx, ly, lz, cx, cy, cz) {
  const g = ensureCleanGeometry(new THREE.BoxGeometry(lx, ly, lz));
  g.translate(cx, cy, cz);
  return g;
}

/**
 * Builds a clean, fringe-free recessed socket-head fastener + full-diameter dark counterbore liner
 * oriented along ±Z (`sign = +1` for +Z face, `-1` for -Z face).
 */
function addCountersunkSocketBolt({
  cx,
  cy,
  outerSurfaceZ,
  wallThickness,
  holeR,
  headR,
  sign,
  isHigh,
  polyParts,
  steelParts,
}) {
  const plugDepth = Math.max(0.0018, wallThickness * 0.62);
  const plug = ensureCleanGeometry(new THREE.CylinderGeometry(holeR + 0.0005, holeR + 0.0005, plugDepth, isHigh ? 10 : 6));
  plug.rotateX(Math.PI * 0.5);
  plug.translate(cx, cy, sign * (outerSurfaceZ - wallThickness + plugDepth * 0.5 + 0.0002));
  polyParts.push(plug);

  if (isHigh) {
    const headBase = ensureCleanGeometry(new THREE.CylinderGeometry(headR, headR, 0.0009, 10));
    headBase.rotateX(Math.PI * 0.5);
    headBase.translate(cx, cy, sign * (outerSurfaceZ - 0.00155));
    steelParts.push(headBase);

    const socketFloor = ensureCleanGeometry(new THREE.CylinderGeometry(headR * 0.50, headR * 0.50, 0.0004, 6));
    socketFloor.rotateX(Math.PI * 0.5);
    socketFloor.translate(cx, cy, sign * (outerSurfaceZ - 0.0010));
    polyParts.push(socketFloor);

    const rimShape = createAnnulusShape(headR, headR * 0.48, 10, 6);
    const rimGeo = extrudeCenteredZ(rimShape, 0.0009, { bevel: 0.0, curveSegments: 1 });
    rimGeo.translate(cx, cy, sign * (outerSurfaceZ - 0.00095));
    steelParts.push(rimGeo);
  }
}

/**
 * Builds a C1-tangent-continuous CW teardrop hole path between main circle (c1x, c1y, r1)
 * and smaller corner-tip circle (c2x, c2y, r2), with strictly distinct vertices.
 */
function createTeardropHolePath(c1x, c1y, r1, c2x, c2y, r2, segs = 18) {
  const dx = c2x - c1x;
  const dy = c2y - c1y;
  const d = Math.max(1e-5, Math.hypot(dx, dy));
  const alpha = Math.atan2(dy, dx);
  const beta = Math.acos(THREE.MathUtils.clamp((r1 - r2) / d, -0.98, 0.98));

  const bigSweep = Math.PI * 2 - 2 * beta;
  const smallSweep = 2 * beta;
  const bigSegs = Math.max(8, Math.round(segs * 0.68));
  const smallSegs = Math.max(4, Math.round(segs * 0.32));

  const pts = [];
  for (let i = 0; i <= bigSegs; i++) {
    const a = alpha + Math.PI * 2 - beta - (bigSweep * i) / bigSegs;
    pts.push(new THREE.Vector2(c1x + Math.cos(a) * r1, c1y + Math.sin(a) * r1));
  }
  for (let i = 0; i <= smallSegs; i++) {
    const a = alpha + beta - (smallSweep * i) / smallSegs;
    pts.push(new THREE.Vector2(c2x + Math.cos(a) * r2, c2y + Math.sin(a) * r2));
  }

  const cleanPts = [];
  for (const p of pts) {
    if (cleanPts.length === 0 || p.distanceTo(cleanPts[cleanPts.length - 1]) > 1e-4) {
      cleanPts.push(p);
    }
  }
  if (cleanPts.length > 2 && cleanPts[0].distanceTo(cleanPts[cleanPts.length - 1]) <= 1e-4) {
    cleanPts.pop();
  }

  const path = new THREE.Path(cleanPts);
  path.closePath();
  return path;
}

/**
 * Builds a recessed coin-slotted turret adjustment drum (two real semi-cylindrical D-halves
 * flanking a true recessed coin slot).
 */
function createSlottedTurretDrum(radius, height, slotWidth, isHigh) {
  const parts = [];
  const halfGap = slotWidth * 0.5;
  const rInner = Math.max(halfGap + 0.0004, radius);
  const startAngle = Math.asin(THREE.MathUtils.clamp(halfGap / rInner, 0.05, 0.85));
  const arcSegs = isHigh ? 5 : 4;

  for (const side of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= arcSegs; i++) {
      const a = startAngle + ((Math.PI - 2 * startAngle) * i) / arcSegs;
      const ang = side > 0 ? a : a + Math.PI;
      pts.push(new THREE.Vector2(Math.cos(ang) * rInner, Math.sin(ang) * rInner));
    }
    const lobeShape = new THREE.Shape(pts);
    lobeShape.closePath();
    const lobeGeo = extrudeCenteredZ(lobeShape, height, {
      bevel: isHigh ? 0.00022 : 0.0,
      bevelSegments: 1,
      curveSegments: 1,
    });
    lobeGeo.translate(0, 0, height * 0.5);
    parts.push(lobeGeo);
  }

  const baseDisc = ensureCleanGeometry(
    new THREE.CylinderGeometry(radius * 0.98, radius * 0.98, height * 0.40, isHigh ? 8 : 6)
  );
  baseDisc.rotateX(Math.PI * 0.5);
  baseDisc.translate(0, 0, height * 0.20);
  parts.push(baseDisc);

  return parts;
}

/**
 * Builds a single watertight, zero-seam sloped-side trapezoidal EOTech 512/552 battery housing
 * with flat angled side cheeks, gently crowned top, transverse rear cap seam groove,
 * recessed lower +Z cam-lever trough, and a smooth 3D blunt rounded front nose.
 */
function buildWatertightBatteryHousing({
  xStart,
  xSplitGroove,
  xEnd,
  noseLen,
  yBot,
  yTop,
  hwBot,
  hwTop,
  camX0,
  camX1,
  camYTop,
  isHigh,
}) {
  const height = yTop - yBot;
  const rBot = 0.0020;
  const rTop = 0.0032;
  const topSegs = isHigh ? 2 : 1;

  // Strictly monotonic CCW ring in (Z, Y) — flat bottom, flat angled side cheeks, rounded shoulders, gently crowned top!
  const ringPts = [
    new THREE.Vector2(-hwBot, yBot + rBot),
    new THREE.Vector2(-hwBot + rBot, yBot),
    new THREE.Vector2(hwBot - rBot, yBot),
    new THREE.Vector2(hwBot, yBot + rBot),
  ];

  const shCx = hwTop - rTop + 0.0014;
  const shCy = yTop - rTop - 0.0010;
  for (let i = 0; i <= topSegs; i++) {
    const a = 0.24 + (1.16 * i) / topSegs;
    ringPts.push(new THREE.Vector2(shCx + Math.cos(a) * rTop, shCy + Math.sin(a) * rTop));
  }
  ringPts.push(new THREE.Vector2(hwTop * 0.34, yTop - 0.0003));
  ringPts.push(new THREE.Vector2(0.0, yTop));
  ringPts.push(new THREE.Vector2(-hwTop * 0.34, yTop - 0.0003));

  for (let i = 0; i <= topSegs; i++) {
    const a = Math.PI - 1.40 + (1.16 * i) / topSegs;
    ringPts.push(new THREE.Vector2(-shCx + Math.cos(a) * rTop, shCy + Math.sin(a) * rTop));
  }

  const N = ringPts.length;
  const yCenter = yBot + height * 0.46;
  const xNoseStart = xEnd - noseLen;

  const bodyStations = [
    { x: xStart, scaleZ: 0.99, scaleY: 0.99 },
    { x: xSplitGroove - 0.0011, scaleZ: 0.995, scaleY: 0.995 },
    { x: xSplitGroove, scaleZ: 0.955, scaleY: 0.962 },
    { x: xSplitGroove + 0.0011, scaleZ: 1.0, scaleY: 1.0 },
    { x: camX0 - 0.0006, scaleZ: 1.0, scaleY: 1.0 },
    { x: camX0 + 0.0004, scaleZ: 1.0, scaleY: 1.0 },
    { x: camX1 - 0.0004, scaleZ: 0.986, scaleY: 0.992 },
    { x: xNoseStart, scaleZ: 0.982, scaleY: 0.990 },
  ];

  const noseSegs = isHigh ? 5 : 3;
  for (let k = 1; k < noseSegs; k++) {
    const theta = ((Math.PI * 0.5) * k) / noseSegs;
    const c = Math.pow(Math.cos(theta), 0.88);
    const s = Math.pow(Math.sin(theta), 0.96);
    bodyStations.push({
      x: xNoseStart + noseLen * s,
      scaleZ: 0.982 * c,
      scaleY: 0.990 * c,
    });
  }

  const positions = [];
  const indices = [];

  for (let i = 0; i < bodyStations.length; i++) {
    const st = bodyStations[i];
    const inCamRecess = st.x >= camX0 && st.x <= camX1;

    for (let j = 0; j < N; j++) {
      let z = ringPts[j].x * st.scaleZ;
      let y = yCenter + (ringPts[j].y - yCenter) * st.scaleY;

      if (inCamRecess && z > 0.011 && y <= camYTop) {
        const blendY = THREE.MathUtils.clamp((camYTop - y) / 0.0014, 0, 1);
        z -= 0.0021 * blendY;
      }

      positions.push(st.x, y, z);
    }
  }

  const ringCount = bodyStations.length;
  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < N; j++) {
      const jNext = (j + 1) % N;
      const a = i * N + j;
      const b = (i + 1) * N + j;
      const c = (i + 1) * N + jNext;
      const d = i * N + jNext;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // Rear watertight cap at xStart (outward normal = -X)
  const rearCenterIdx = positions.length / 3;
  positions.push(xStart, yCenter, 0);
  for (let j = 0; j < N; j++) {
    const jNext = (j + 1) % N;
    indices.push(rearCenterIdx, j, jNext);
  }

  // Smooth watertight front nose apex at xEnd (outward normal = +X, zero seam!)
  const frontApexIdx = positions.length / 3;
  positions.push(xEnd, yCenter, 0);
  const lastRingOffset = (ringCount - 1) * N;
  for (let j = 0; j < N; j++) {
    const jNext = (j + 1) % N;
    indices.push(frontApexIdx, lastRingOffset + jNext, lastRingOffset + j);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);

  const clean = computeAngleWeightedNormals(geom, 54);
  applyTriplanarBoxUVs(clean, 4.0);
  return clean;
}

/**
 * Hooded Holographic Optic & Two-Part Hinged Krinkov Mount (`v2` exact proportions & creases
 * + rounded semi-circular D-shaped AKS-74U rear-sight protector ear lobes):
 *   1. Authentic matte olive-charcoal (`coatedSteel`) sloped-side trapezoidal EOTech 512/552
 *      battery compartment with flat angled side cheeks, gently crowned top, blunt rounded
 *      watertight 3D front nose (zero seam), subtle longitudinal & transverse split grooves,
 *      and recessed metallic locking cam-lever strip (`exposedMetal`) along lower +Z.
 *   2. Seamless outer aluminum protective hood (`anodizedAluminum`) featuring the curved
 *      thumb-clearance scallop halfway down the rear edge, asymmetric teardrop rear turret
 *      corner pocket + large beveled circular forward counterbore housing graduated collars
 *      and coin-slotted inner drums, crisp flat planar hood cheeks & roof crease, square
 *      holographic window, and 3 dark-oxide Torx screws seated inside countersunk pockets.
 *   3. Distinct multi-part Krinkov hinged sight mount:
 *      a) Twin rounded D-shaped AKS-74U factory rear-sight protector ear lobes & open U-notch
 *         channel + cross-pin (`coatedSteel`),
 *      b) Separate black rectangular Picatinny rail clamp block (`anodizedAluminum`) with
 *         2 small recessed dark hex screws on its +Z side bar,
 *      c) Angled triangular front pivot strut with a recessed circular hollow pivot pin/hole
 *         right behind the gas-tube / front-hinge step.
 */
export function buildOpticAndMount(config, materials, { pass = 5, detailLevel = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'OpticAndMount';
  const oc = config.optic;
  group.position.set(...oc.pivot);

  const px = oc.pivot[0]; // -0.074
  const py = oc.pivot[1]; // +0.044
  const wx = (x) => x - px;
  const wy = (y) => y - py;

  if (pass <= 2) {
    const mLen = oc.mountEndX - oc.mountStartX;
    const mount = ensureCleanGeometry(new THREE.BoxGeometry(mLen, oc.railTopY - py + 0.004, 0.026));
    mount.translate((oc.mountStartX + oc.mountEndX) * 0.5 - px, (oc.railTopY - py) * 0.5, 0);
    const hLen = oc.hoodCrestEndX - oc.hoodStartX + 0.02;
    const hHeight = oc.hoodTopY - oc.railTopY;
    const hood = ensureCleanGeometry(new THREE.BoxGeometry(hLen, hHeight, oc.hoodWidthZ));
    hood.translate((oc.hoodStartX + oc.hoodCrestEndX + 0.02) * 0.5 - px, oc.railTopY - py + hHeight * 0.5, 0);
    const bLen = oc.batteryEndX - oc.hoodCrestEndX;
    const bHeight = oc.batteryTopY - oc.railTopY - 0.004;
    const battery = ensureCleanGeometry(new THREE.BoxGeometry(bLen, bHeight, oc.batteryWidthZ));
    battery.translate((oc.hoodCrestEndX + oc.batteryEndX) * 0.5 - px, oc.railTopY - py + 0.004 + bHeight * 0.5, 0);
    buildMergedMeshes({ anodizedAluminum: [mount, hood], coatedSteel: [battery] }, materials, 'OpticAndMount').forEach(
      (m) => group.add(m)
    );
    return group;
  }

  const isHigh = detailLevel === 'high';
  const aluParts = [];
  const polyParts = [];
  const steelParts = [];
  const exposedParts = [];
  const glassParts = [];

  // ============================================================================
  // 1. MULTI-PART HINGED KRINKOV SIGHT BASE + SEPARATE BLACK CLAMP + FRONT STRUT
  // ============================================================================

  // 1a) Rounded Semi-Circular D-Shaped AKS-74U Factory Rear-Sight Protector Ear Lobes & Open U-Notch (`coatedSteel`)
  {
    const earRearX = wx(-0.1518);
    const earFrontX = wx(-0.1172); // Directly behind the v2 2-screw clamp block at wx(-0.1155)!
    const earMidX = (earRearX + earFrontX) * 0.5;
    const earBaseY = wy(0.0428);
    const earPeakY = wy(0.0596);   // Smooth rounded D-arch tucking cleanly under the v2 EOTech rear overhang!

    steelParts.push(createTranslatedBox(0.032, 0.0052, 0.0238, wx(-0.1345), wy(0.0452), 0));

    const dRadiusX = (earFrontX - earRearX) * 0.5;
    const dHeightY = earPeakY - wy(0.0452);

    for (const sign of [1, -1]) {
      const dArcSegs = isHigh && sign > 0 ? 10 : 6;
      const earPts = [
        [earRearX, earBaseY],
        [earFrontX, earBaseY],
        [earFrontX, wy(0.0495)],
      ];
      for (let i = 1; i < dArcSegs; i++) {
        const a = (Math.PI * i) / dArcSegs; // 0 (front) -> pi (rear)
        earPts.push([earMidX + Math.cos(a) * dRadiusX, wy(0.0456) + Math.sin(a) * dHeightY]);
      }
      earPts.push([earRearX, wy(0.0480)]);

      const earShape = new THREE.Shape(earPts.map(([x, y]) => new THREE.Vector2(x, y)));
      earShape.closePath();

      const earGeo = extrudeCenteredZ(earShape, 0.0038, {
        bevel: 0.0008,
        bevelSegments: 1,
        curveSegments: 1,
      });
      earGeo.translate(0, 0, sign * 0.0112);
      steelParts.push(earGeo);

      // Closed cylindrical cross-pin rivet head on outer D-ear cheek (strictly positive signed volume!)
      if (isHigh) {
        const earPin = ensureCleanGeometry(new THREE.CylinderGeometry(0.0014, 0.0016, 0.0009, 8));
        earPin.rotateX(sign * Math.PI * 0.5);
        earPin.translate(earMidX, wy(0.0495), sign * 0.0134);
        steelParts.push(earPin);
      }
    }

    // Transverse cross-pin axle + nested AKS-74U flip rear-sight leaf with open central U-notch (100% clear FPS sight line!)
    const crossAxle = ensureCleanGeometry(new THREE.CylinderGeometry(0.0015, 0.0015, 0.022, 8));
    crossAxle.rotateX(Math.PI * 0.5);
    crossAxle.translate(earMidX, wy(0.0495), 0);
    steelParts.push(crossAxle);

    const notchLeafShape = new THREE.Shape([
      new THREE.Vector2(-0.0085, wy(0.0475)),
      new THREE.Vector2(0.0085, wy(0.0475)),
      new THREE.Vector2(0.0085, wy(0.0548)),
      new THREE.Vector2(0.0018, wy(0.0548)),
      new THREE.Vector2(0.0014, wy(0.0512)),
      new THREE.Vector2(-0.0014, wy(0.0512)),
      new THREE.Vector2(-0.0018, wy(0.0548)),
      new THREE.Vector2(-0.0085, wy(0.0548)),
    ]);
    notchLeafShape.closePath();
    const notchLeaf = extrudeCenteredZ(notchLeafShape, 0.0042, { bevel: 0.0, curveSegments: 1 });
    notchLeaf.translate(wx(-0.1385), 0, 0);
    steelParts.push(notchLeaf);
  }

  // 1b) Hinged Picatinny Optics Rail + Separate Black Rectangular Rail Clamp Block (`anodizedAluminum`)
  {
    const railLen = 0.098;
    const picRail = createPicatinnyRail(railLen, 4, {
      baseWidth: 0.0172,
      railWidth: 0.0212,
      totalHeight: 0.0072,
      detailLevel: 'lod1',
    });
    picRail.translate(wx(-0.083), wy(0.0505), 0);
    aluParts.push(picRail);

    const opticBase = createBeveledBox(0.094, 0.0068, 0.036, 0.0010, {
      cx: wx(-0.091),
      cy: wy(0.0580),
      cz: 0,
    });
    aluParts.push(opticBase);

    const clampX0 = wx(-0.1155);
    const clampX1 = wx(-0.0685);
    const clampY0 = wy(0.0452);
    const clampY1 = wy(0.0574);
    const clampScrewXs = [wx(-0.1040), wx(-0.0800)];
    const clampScrewY = (clampY0 + clampY1) * 0.5;
    const clampHoleR = 0.0023;

    const clampPts = [
      [clampX0, clampY0, 0.0016],
      [clampX1, clampY0, 0.0016],
      [clampX1, clampY1, 0.0016],
      [clampX0, clampY1, 0.0016],
    ];
    const rightClampShape = createFilletedPolygonShape(clampPts, 0.0016, 1);
    for (const sx of clampScrewXs) {
      rightClampShape.holes.push(createCircleHolePath(sx, clampScrewY, clampHoleR, isHigh ? 9 : 7));
    }
    const rightClampBar = extrudeCenteredZ(rightClampShape, 0.0060, {
      bevel: 0.0009,
      bevelSegments: 1,
      curveSegments: 1,
    });
    rightClampBar.translate(0, 0, 0.0182);
    aluParts.push(rightClampBar);

    const leftClampBar = createBeveledBox(clampX1 - clampX0, clampY1 - clampY0, 0.0050, 0.0008, {
      cx: (clampX0 + clampX1) * 0.5,
      cy: clampScrewY,
      cz: -0.0175,
    });
    aluParts.push(leftClampBar);

    for (const sx of clampScrewXs) {
      addCountersunkSocketBolt({
        cx: sx,
        cy: clampScrewY,
        outerSurfaceZ: 0.0212,
        wallThickness: 0.0052,
        holeR: clampHoleR + 0.0006,
        headR: 0.00165,
        sign: 1,
        isHigh,
        polyParts,
        steelParts,
      });
    }
  }

  // 1c) Angled Triangular Front Pivot Strut with Recessed Circular Pin/Hole (`v2`)
  {
    const pivX = wx(-0.0390);
    const pivY = wy(0.0542);
    const pivHoleR = 0.0034;

    steelParts.push(createTranslatedBox(0.027, 0.0052, 0.0232, wx(-0.041), wy(0.0442), 0));

    const strutPts = [
      [wx(-0.0680), wy(0.0472), 0.0012],
      [wx(-0.0560), wy(0.0472), 0.0018],
      [wx(-0.0475), wy(0.0438), 0.0014],
      [wx(-0.0285), wy(0.0438), 0.0014],
      [wx(-0.0338), wy(0.0588), 0.0024],
      [wx(-0.0445), wy(0.0598), 0.0024],
      [wx(-0.0565), wy(0.0558), 0.0018],
      [wx(-0.0680), wy(0.0558), 0.0012],
    ];

    for (const sign of [1, -1]) {
      const strutShape = createFilletedPolygonShape(strutPts, 0.0016, isHigh && sign > 0 ? 2 : 1);
      strutShape.holes.push(createCircleHolePath(pivX, pivY, pivHoleR, isHigh && sign > 0 ? 10 : 6));
      const strutEar = extrudeCenteredZ(strutShape, 0.0044, {
        bevel: 0.0008,
        bevelSegments: 1,
        curveSegments: 1,
      });
      strutEar.translate(0, 0, sign * 0.0148);
      aluParts.push(strutEar);

      const darkPlug = ensureCleanGeometry(
        new THREE.CylinderGeometry(pivHoleR + 0.0005, pivHoleR + 0.0005, 0.0022, isHigh && sign > 0 ? 10 : 6)
      );
      darkPlug.rotateX(Math.PI * 0.5);
      darkPlug.translate(pivX, pivY, sign * 0.0138);
      polyParts.push(darkPlug);

      const pinRingShape = createAnnulusShape(0.0023, 0.00115, isHigh && sign > 0 ? 10 : 6, 6);
      const pinBushing = extrudeCenteredZ(pinRingShape, 0.0018, {
        bevel: 0.0,
        curveSegments: 1,
      });
      pinBushing.translate(pivX, pivY, sign * 0.0155);
      exposedParts.push(pinBushing);
    }
  }

  // ============================================================================
  // 2. PROTECTIVE OUTER ALUMINUM HOOD (`v2` exact seamless flat cheeks & crisp roof!)
  // ============================================================================
  const hw = oc.hoodWidthZ * 0.5; // 0.0250
  const hThick = 0.0042;
  const hTop = wy(0.1155);

  const t1x = wx(-0.1250);
  const t1y = wy(0.0768);
  const t1TipX = wx(-0.1278);
  const t1TipY = wy(0.0676);
  const t1R = 0.0080;
  const t1TipR = 0.0035;

  const t2x = wx(-0.0982);
  const t2y = wy(0.0808);
  const t2R = 0.0082;

  const hoodScrewSpecs = [
    { x: wx(-0.1152), y: wy(0.0642), holeR: 0.0024, headR: 0.00185 },
    { x: wx(-0.0840), y: wy(0.0644), holeR: 0.0021, headR: 0.00160 },
    { x: wx(-0.0535), y: wy(0.0660), holeR: 0.0024, headR: 0.00185 },
  ];

  const sidePts = [
    [wx(-0.1402), wy(0.0580), 0.0020],
    [wx(-0.0485), wy(0.0588), 0.0018],
    [wx(-0.0465), wy(0.0722), 0.0022],
    [wx(-0.0755), wy(0.0828), 0.0020],
    [wx(-0.0808), wy(0.0852), 0.0000],
    [wx(-0.0845), wy(0.0882), 0.0000],
    [wx(-0.0872), wy(0.0920), 0.0000],
    [wx(-0.0985), hTop, 0.0024],
    [wx(-0.1435), hTop, 0.0022],
    [wx(-0.1440), wy(0.1045), 0.0018],
  ];

  const scallopSegs = isHigh ? 6 : 4;
  for (let i = 1; i < scallopSegs; i++) {
    const t = i / scallopSegs;
    const sy = THREE.MathUtils.lerp(0.1030, 0.0792, t);
    const sx = -0.1438 + Math.sin(Math.PI * t) * 0.0038;
    sidePts.push([wx(sx), wy(sy), 0.0]);
  }
  sidePts.push([wx(-0.1436), wy(0.0775), 0.0020]);

  for (const sign of [1, -1]) {
    const sideShape = createFilletedPolygonShape(sidePts, 0.0020, isHigh && sign > 0 ? 2 : 1);

    if (sign > 0) {
      sideShape.holes.push(createTeardropHolePath(t1x, t1y, t1R, t1TipX, t1TipY, t1TipR, isHigh ? 18 : 12));
      sideShape.holes.push(createCircleHolePath(t2x, t2y, t2R, isHigh ? 14 : 10));
    }

    for (const sc of hoodScrewSpecs) {
      sideShape.holes.push(createCircleHolePath(sc.x, sc.y, sc.holeR, isHigh && sign > 0 ? 9 : 7));
    }

    const wallGeo = extrudeCenteredZ(sideShape, hThick, {
      bevel: 0.0013,
      bevelSegments: 1,
      curveSegments: 1,
    });
    wallGeo.translate(0, 0, sign * (hw - hThick * 0.5));
    aluParts.push(wallGeo);

    polyParts.push(createTranslatedBox(0.076, 0.0060, 0.0014, wx(-0.0845), wy(0.0650), sign * (hw - hThick + 0.0005)));

    for (const sc of hoodScrewSpecs) {
      addCountersunkSocketBolt({
        cx: sc.x,
        cy: sc.y,
        outerSurfaceZ: hw,
        wallThickness: hThick,
        holeR: sc.holeR + 0.0006,
        headR: sc.headR,
        sign,
        isHigh: isHigh && sign > 0,
        polyParts,
        steelParts,
      });
    }
  }

  // Exact v2 Seamless Crisp Top Hood Roof nested cleanly between left & right hood walls
  {
    const roofX0 = wx(-0.1432);
    const roofX1 = wx(-0.0986);
    const roofLen = roofX1 - roofX0;
    const innerZ = hw - hThick + 0.0011;
    const roofCrossPts = [
      [-innerZ, hTop - hThick, 0.0008],
      [innerZ, hTop - hThick, 0.0008],
      [innerZ, hTop - 0.0002, 0.0012],
      [-innerZ, hTop - 0.0002, 0.0012],
    ];
    const roofGeo = extrudeCenteredZ(createFilletedPolygonShape(roofCrossPts, 0.0010, 1), roofLen, {
      bevel: 0.0011,
      bevelSegments: 1,
      curveSegments: 1,
    });
    roofGeo.rotateY(Math.PI * 0.5);
    roofGeo.translate((roofX0 + roofX1) * 0.5, 0, 0);
    aluParts.push(roofGeo);
  }

  // Exact v2 Recessed Graduated Collars & Coin-Slotted Adjustment Drums inside +Z Turret Pockets
  {
    const innerWallZ = hw - hThick - 0.0014;
    polyParts.push(createTranslatedBox(0.048, 0.032, 0.0026, (t1x + t2x) * 0.5 - 0.001, wy(0.0775), innerWallZ - 0.0008));

    for (const [cx, cy, outerR, rot] of [
      [t1x, t1y, t1R, -0.58],
      [t2x, t2y, t2R, 0.36],
    ]) {
      const collarOutR = outerR * 0.88;
      const collarInR = outerR * 0.64;
      const ringShape = createAnnulusShape(collarOutR, collarInR, isHigh ? 12 : 8, isHigh ? 10 : 8);
      const collar = extrudeCenteredZ(ringShape, 0.0026, {
        bevel: 0.0,
        curveSegments: 1,
      });
      collar.translate(cx, cy, innerWallZ + 0.0016);
      polyParts.push(collar);

      if (isHigh) {
        const tickCount = 8;
        const tickProto = ensureCleanGeometry(new THREE.BoxGeometry(0.0014, 0.0006, 0.0008));
        for (let k = 0; k < tickCount; k++) {
          const a = (Math.PI * 2 * k) / tickCount;
          const rMid = (collarOutR + collarInR) * 0.5;
          const tk = tickProto.clone();
          tk.rotateZ(a);
          tk.translate(cx + Math.cos(a) * rMid, cy + Math.sin(a) * rMid, innerWallZ + 0.0027);
          steelParts.push(tk);
        }
        tickProto.dispose();
      }

      const drumParts = createSlottedTurretDrum(collarInR * 0.90, 0.0030, 0.00155, isHigh);
      for (const dp of drumParts) {
        dp.rotateZ(rot);
        dp.translate(cx, cy, innerWallZ + 0.0004);
        steelParts.push(dp);
      }
    }
  }

  // ============================================================================
  // 3. EXACT v2 SQUARE HOLOGRAPHIC WINDOW, REAR KEYPAD & CLEAR FPS VIEWING TUNNEL
  // ============================================================================
  {
    const winOuterW = (hw - hThick - 0.0008) * 2;
    const winOuterH = 0.0382;
    const winCy = wy(0.0918);
    const innerX0 = wx(-0.1390);
    const innerX1 = wx(-0.1000);
    const innerLen = innerX1 - innerX0;
    const innerCx = (innerX0 + innerX1) * 0.5;

    const innerFrameShape = createRoundedRectShape(winOuterW, winOuterH, 0.0036, 0, winCy);
    const innerGlassHole = createRoundedRectShape(winOuterW - 0.0048, winOuterH - 0.0048, 0.0024, 0, winCy);
    innerFrameShape.holes.push(innerGlassHole);
    const innerHousing = extrudeCenteredZ(innerFrameShape, innerLen, {
      bevel: 0.0007,
      bevelSegments: 1,
      curveSegments: 2,
    });
    innerHousing.rotateY(Math.PI * 0.5);
    innerHousing.translate(innerCx, 0, 0);
    polyParts.push(innerHousing);

    const rearDeck = createBeveledBox(0.014, 0.0115, winOuterW * 0.90, 0.0008, {
      cx: wx(-0.1325),
      cy: wy(0.0668),
      cz: 0,
    });
    polyParts.push(rearDeck);

    if (isHigh) {
      for (const bz of [-0.0085, 0.0, 0.0085]) {
        polyParts.push(createTranslatedBox(0.0022, 0.0048, 0.0050, wx(-0.1400), wy(0.0668), bz));
      }
    }

    for (const [lx, tilt] of [
      [wx(-0.1335), 0.0],
      [wx(-0.1055), -0.08],
    ]) {
      const lens = ensureCleanGeometry(new THREE.BoxGeometry(0.0014, winOuterH - 0.0044, winOuterW - 0.0044));
      if (tilt !== 0) lens.rotateZ(tilt);
      lens.translate(lx, winCy, 0);
      glassParts.push(lens);
    }
  }

  // ============================================================================
  // 4. EXACT v2 MATTE OLIVE-CHARCOAL (`coatedSteel`) TRAPEZOIDAL BATTERY HOUSING
  // ============================================================================
  {
    const batStartX = wx(-0.0985);
    const batSplitX = wx(-0.0858);
    const batEndX = wx(0.0028);
    const batYBot = wy(0.0650);
    const batYTop = wy(0.0855);
    const camX0 = wx(-0.0480);
    const camX1 = wx(-0.0055);
    const camYTop = wy(0.0724);

    const batteryBody = buildWatertightBatteryHousing({
      xStart: batStartX,
      xSplitGroove: batSplitX,
      xEnd: batEndX,
      noseLen: 0.0135,
      yBot: batYBot,
      yTop: batYTop,
      hwBot: 0.0176,
      hwTop: 0.0124,
      camX0,
      camX1,
      camYTop,
      isHigh,
    });
    steelParts.push(batteryBody);

    polyParts.push(createTranslatedBox(0.088, 0.0022, 0.0320, wx(-0.046), wy(0.0646), 0));

    const chinSegs = isHigh ? 5 : 3;
    const trayShape = new THREE.Shape();
    trayShape.moveTo(wx(-0.0560), -0.0166);
    trayShape.lineTo(wx(-0.0095), -0.0166);
    for (let i = 1; i < chinSegs; i++) {
      const a = -Math.PI * 0.5 + (Math.PI * i) / chinSegs;
      trayShape.lineTo(wx(-0.0095) + Math.cos(a) * 0.0118, Math.sin(a) * 0.0166);
    }
    trayShape.lineTo(wx(-0.0095), 0.0166);
    trayShape.lineTo(wx(-0.0560), 0.0166);
    trayShape.closePath();

    const lowerTray = extrudeCenteredZ(trayShape, 0.0050, {
      bevel: 0.0008,
      bevelSegments: 1,
      curveSegments: 1,
    });
    lowerTray.rotateX(-Math.PI * 0.5);
    lowerTray.translate(0, wy(0.0618), 0);
    aluParts.push(lowerTray);

    const camBarLen = wx(-0.0135) - camX0;
    const camBar = createBeveledBox(camBarLen, 0.0054, 0.0022, 0.0005, {
      cx: camX0 + camBarLen * 0.5,
      cy: wy(0.0686),
      cz: 0.0164,
    });
    exposedParts.push(camBar);

    const camFrontTab = createBeveledBox(0.0082, 0.0058, 0.0026, 0.0005);
    camFrontTab.rotateY(-0.06);
    camFrontTab.translate(wx(-0.0096), wy(0.0688), 0.0167);
    exposedParts.push(camFrontTab);

    if (isHigh) {
      const camPin = ensureCleanGeometry(new THREE.CylinderGeometry(0.00085, 0.00085, 0.0014, 6));
      camPin.rotateX(Math.PI * 0.5);
      camPin.translate(wx(-0.0086), wy(0.0736), 0.0168);
      exposedParts.push(camPin);
    }
  }

  buildMergedMeshes(
    {
      anodizedAluminum: aluParts,
      darkPolymer: polyParts,
      coatedSteel: steelParts,
      exposedMetal: exposedParts,
      opticGlass: glassParts,
    },
    materials,
    'OpticAndMount'
  ).forEach((m) => group.add(m));

  if (pass >= 4 && materials.decals && materials.decals !== materials.clay) {
    for (const sign of [1, -1]) {
      const eoGeo = new THREE.PlaneGeometry(0.0195, 0.0195);
      const uv = eoGeo.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, 0.25 + uv.getX(i) * 0.25, 0.50 + uv.getY(i) * 0.25);
      }
      if (sign < 0) eoGeo.rotateY(Math.PI);
      eoGeo.translate(wx(-0.1215), wy(0.0990), sign * (hw + 0.00025));
      const eoMesh = new THREE.Mesh(eoGeo, materials.decals);
      eoMesh.name = sign > 0 ? 'OpticAndMount_LogoR' : 'OpticAndMount_LogoL';
      group.add(eoMesh);
    }
  }

  return group;
}
