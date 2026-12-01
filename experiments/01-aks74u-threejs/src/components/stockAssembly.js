import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createFilletedPolygonShape,
  createAngledSlotPath,
  extrudeCenteredZ,
  createBeveledBox,
  computeAngleWeightedNormals,
  ensureCleanGeometry,
  applyTriplanarBoxUVs,
  buildMergedMeshes,
} from '../utils/geometryHelpers.js';

/**
 * Creates a clean polygonal circular hole Path independent of ExtrudeGeometry curveSegments,
 * keeping circular bores round even when straight slot segments use lean tessellation.
 */
function createCirclePath(cx, cy, radius, segments = 14) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = -(i / segments) * Math.PI * 2; // CW for hole winding
    pts.push(new THREE.Vector2(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius));
  }
  const path = new THREE.Path(pts);
  path.closePath();
  return path;
}

/**
 * Strips zero-area triangles produced when snapping a bevel-free join edge or lathe poles,
 * guaranteeing clean unit normals across welded hard-surface transitions.
 */
function stripDegenerateTriangles(geometry) {
  const nonIdx = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = nonIdx.getAttribute('position');
  const uv = nonIdx.getAttribute('uv');
  const outPos = [];
  const outUv = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    if (ab.cross(ac).lengthSq() < 1e-15) continue;
    outPos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    if (uv) {
      outUv.push(
        uv.getX(i), uv.getY(i),
        uv.getX(i + 1), uv.getY(i + 1),
        uv.getX(i + 2), uv.getY(i + 2)
      );
    }
  }

  const clean = new THREE.BufferGeometry();
  clean.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  if (outUv.length > 0) {
    clean.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  }
  return clean;
}

/**
 * Builds the continuous Zenitco PT-3 formed sheet-metal upper cheek saddle + ПТ-3 slotted side bracket (`v2`):
 *   - Multi-segment circular arch crown (`creaseDeg = 68°`, zero longitudinal facet crease, crisp front C-lip rim)
 *   - Deep curled-down front C-lip nose (`A_stock_ref.jpg`)
 *   - Seamless bevel-bleed-free tangent flow into the ПТ-3 side plates (+Z and -Z) with open top-rear stepped U-notch,
 *     upper circular lightening hole, and 3 crisp open diagonal through-slots.
 */
function buildContinuousCheekAndPT3Saddle({ isHigh }) {
  const rOut = 0.0152;
  const wallT = 0.0023;
  const rIn = rOut - wallT; // 0.0129
  const zMid = (rOut + rIn) * 0.5; // 0.01405
  const yJoin = 0.0148; // Exact horizontal tangent plane where circular arch meets vertical side walls
  const xRearArch = -0.2106; // Ends right behind П so the top-rear stepped U-notch is open to sky!

  // Front X profile across the arch s = theta / PI in [0 (+Z) .. 0.5 (crown) .. 1 (-Z)]:
  // Scoops rearward in a smooth C-cutback on +Z while curling forward & down over the crown/-Z nose!
  const xFrontAtS = (s) => {
    if (s <= 0.28) {
      const t = s / 0.28;
      const ease = Math.sin(t * Math.PI * 0.5);
      return -0.1066 - 0.0038 * ease; // -0.1066 -> -0.1104 concave C-scoop on +Z
    }
    if (s <= 0.78) {
      const t = (s - 0.28) / 0.50;
      const ease = t * t * (3 - 2 * t);
      return -0.1104 + 0.0144 * ease; // -0.1104 -> -0.0960 forward overhanging C-lip nose
    }
    const t = (s - 0.78) / 0.22;
    const ease = t * t * (3 - 2 * t);
    return -0.0960 - 0.0024 * ease; // -0.0960 -> -0.0984 at -Z skirt join
  };

  // Deep curled-down front C-lip drop at the forward nose (vanishes at s=0 and s=1 so side joins stay exact)
  const noseCurlDropY = (s, u) => {
    if (s <= 0.28 || s >= 1.0 || u <= 0.68) return 0.0;
    const sBell = Math.sin(((s - 0.28) / 0.72) * Math.PI);
    const uRamp = (u - 0.68) / 0.32;
    return -0.0045 * Math.pow(sBell, 0.82) * uRamp * uRamp;
  };

  const uStations = isHigh
    ? [0.0, 0.36, 0.68, 0.80, 0.89, 0.95, 1.0]
    : [0.0, 0.55, 0.82, 1.0];
  const lenSegs = uStations.length - 1;
  const archSegs = isHigh ? 16 : 8;

  const sampleArchPoint = (radius, iu, is) => {
    const u = uStations[iu];
    const s = is / archSegs;
    const theta = s * Math.PI;
    const xF = xFrontAtS(s);
    const x = xRearArch + (xF - xRearArch) * u;
    const drop = noseCurlDropY(s, u);
    const y = yJoin + radius * Math.sin(theta) + drop;
    const z = radius * Math.cos(theta);
    return [x, y, z];
  };

  const archPos = [];
  const pushTri = (p0, p1, p2) => {
    archPos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
  };

  for (let iu = 0; iu < lenSegs; iu++) {
    for (let is = 0; is < archSegs; is++) {
      // Outer arch skin (CCW outward)
      const o00 = sampleArchPoint(rOut, iu, is);
      const o10 = sampleArchPoint(rOut, iu + 1, is);
      const o11 = sampleArchPoint(rOut, iu + 1, is + 1);
      const o01 = sampleArchPoint(rOut, iu, is + 1);
      pushTri(o00, o10, o11);
      pushTri(o00, o11, o01);

      // Inner arch skin (CCW inward)
      const i00 = sampleArchPoint(rIn, iu, is);
      const i10 = sampleArchPoint(rIn, iu + 1, is);
      const i11 = sampleArchPoint(rIn, iu + 1, is + 1);
      const i01 = sampleArchPoint(rIn, iu, is + 1);
      pushTri(i00, i01, i11);
      pushTri(i00, i11, i10);
    }
  }

  // Crisp v2 front curled C-lip rim cap (u = 1, facing +X) & rear arch rim cap (u = 0, facing -X)
  for (let is = 0; is < archSegs; is++) {
    const fo0 = sampleArchPoint(rOut, lenSegs, is);
    const fo1 = sampleArchPoint(rOut, lenSegs, is + 1);
    const fi0 = sampleArchPoint(rIn, lenSegs, is);
    const fi1 = sampleArchPoint(rIn, lenSegs, is + 1);
    pushTri(fi0, fo1, fo0);
    pushTri(fi0, fi1, fo1);

    const ro0 = sampleArchPoint(rOut, 0, is);
    const ro1 = sampleArchPoint(rOut, 0, is + 1);
    const ri0 = sampleArchPoint(rIn, 0, is);
    const ri1 = sampleArchPoint(rIn, 0, is + 1);
    pushTri(ri0, ro0, ro1);
    pushTri(ri0, ro1, ri1);
  }

  const archRaw = new THREE.BufferGeometry();
  archRaw.setAttribute('position', new THREE.Float32BufferAttribute(archPos, 3));
  applyTriplanarBoxUVs(archRaw, 4.0);
  // Smooth arch crown separately at 68° and pin exact (0, 0, ±1) tangent normals along y = yJoin
  const archSmoothed = computeAngleWeightedNormals(archRaw, 68);
  const aPos = archSmoothed.getAttribute('position');
  const aNorm = archSmoothed.getAttribute('normal');
  for (let i = 0; i < aPos.count; i++) {
    if (Math.abs(aPos.getY(i) - yJoin) < 2e-5 && Math.abs(aNorm.getZ(i)) > 0.92) {
      aNorm.setXYZ(i, 0, 0, aNorm.getZ(i) > 0 ? 1 : -1);
    }
  }

  const pieces = [archSmoothed];

  // Continuous +Z and -Z side skirts & ПТ-3 slotted brackets below yJoin
  for (const sign of [1, -1]) {
    const xFrontJoin = sign > 0 ? xFrontAtS(0.0) : xFrontAtS(1.0);
    const xFrontLobe = sign > 0 ? -0.1026 : -0.0964;
    const xSkirtFrontBottom = sign > 0 ? -0.1135 : -0.1090;

    // CCW polygon with open top-rear stepped U-notch right behind ПТ-3 (`A_stock_ref.jpg`!)
    const sidePts = [
      [xRearArch, yJoin, 0.0],               // Top-rear flush join with arch
      [-0.2100, 0.0028, 0.0018],             // Drops straight into open stepped U-notch behind ПТ-3
      [-0.2146, 0.0016, 0.0018],             // Curved bottom of stepped U-notch
      [-0.2186, 0.0082, 0.0016],             // Freestanding hooked rear bracket lug ear
      [-0.2314, -0.0088, 0.0020],            // Angled upper-rear shoulder above buttpad
      [-0.2286, -0.0225, 0.0020],            // Rear edge behind circular hole
      [-0.2160, -0.0525, 0.0038],            // Lower-rear wrap around ЗЕНИТ medallion
      [-0.1970, -0.0550, 0.0050],            // Rounded lower clamping ear
      [-0.1895, -0.0435, 0.0042],            // Front-lower corner of ПТ-3 gusset
      [-0.1856, -0.0095, 0.0024],            // Angled front edge ahead of the 3 diagonal slots
      [-0.1802, -0.0018, 0.0048],            // Smooth concave interior fillet under cheek saddle
      [xSkirtFrontBottom, -0.0018, 0.0052],  // Bottom edge of cheek skirt above beam flutes
      [xFrontLobe, 0.0066, 0.0050],          // Smoothly rounded convex front cheek lobe
      [xFrontJoin, yJoin, 0.0],              // Top-front flush join with arch
    ];

    // Subdivide top join edge with exact matching uStations so every arch vertex welds 1:1 with the side plate!
    for (let iu = lenSegs - 1; iu >= 1; iu--) {
      const xMid = xRearArch + (xFrontJoin - xRearArch) * uStations[iu];
      sidePts.push([xMid, yJoin, 0.0]);
    }

    const sideShape = createFilletedPolygonShape(sidePts, 0.0018, isHigh ? 2 : 1);

    // Upper circular lightening through-hole right below the stepped notch & ПТ-3
    sideShape.holes.push(createCirclePath(-0.2160, -0.0150, 0.0051, isHigh ? 14 : 8));

    // 3 Crisp Open Diagonal Through-Slots (`A_stock_ref.jpg`)
    if (isHigh) {
      const slotSpecs = [
        [-0.1928, -0.0070, 0.0104, 0.0034],
        [-0.1955, -0.0146, 0.0148, 0.0034],
        [-0.1982, -0.0222, 0.0148, 0.0034],
      ];
      for (const [sx, sy, slen, sw] of slotSpecs) {
        sideShape.holes.push(createAngledSlotPath(slen, sw, -0.72, sx, sy, 2));
      }
    }

    const plate = extrudeCenteredZ(sideShape, wallT, {
      bevel: 0.00036,
      bevelSegments: 1,
      curveSegments: 1,
    });

    // Snap top join edge (y ≈ yJoin) to exact bevel-free wallT thickness so it welds seamlessly into the arch
    const pAttr = plate.getAttribute('position');
    for (let i = 0; i < pAttr.count; i++) {
      const vx = pAttr.getX(i);
      const vy = pAttr.getY(i);
      const vz = pAttr.getZ(i);
      if (vy > yJoin - 0.00085 && vx >= xRearArch - 0.0006 && vx <= xFrontJoin + 0.0006) {
        pAttr.setY(i, yJoin);
        pAttr.setZ(i, (vz >= 0 ? 1 : -1) * (wallT * 0.5));
      }
    }
    const cleanPlate = stripDegenerateTriangles(plate);
    cleanPlate.translate(0, 0, sign * zMid);
    applyTriplanarBoxUVs(cleanPlate, 4.0);
    // Smooth side plate separately at 30° (< 45° bevel) so bevel normals never bleed onto the flat +Z/-Z gusset!
    const plateSmoothed = computeAngleWeightedNormals(cleanPlate, 30);
    pieces.push(plateSmoothed);
  }

  return mergeGeometries(pieces, false);
}

/**
 * Creates a small knurled cylindrical lock nut for the lower length-of-pull clamp.
 */
function buildKnurledLockNut(radius, depth, teethCount = 12) {
  const pts = [];
  const totalPts = teethCount * 2;
  for (let i = 0; i < totalPts; i++) {
    const a = (i / totalPts) * Math.PI * 2;
    const r = i % 2 === 0 ? radius : radius - 0.00065;
    pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  const shape = new THREE.Shape(pts);
  shape.closePath();
  return extrudeCenteredZ(shape, depth, {
    bevel: 0.0004,
    bevelSegments: 1,
    curveSegments: 1,
  });
}

/**
 * Builds the smooth cog-free concentric beveled ЗЕНИТ circular hinge medallion boss + recessed inner disc
 * (`cmp_stock.jpg` — completely smooth circumference, zero gear/cog teeth!).
 */
function buildSmoothConcentricMedallion(outerRadius, radialSegments = 36) {
  const r0 = outerRadius;
  const rChamf = outerRadius - 0.0011;
  const rRimOut = outerRadius * 0.88;
  const rRimIn = outerRadius * 0.76;
  const profile = [
    [0.0, 0.0],
    [0.0, r0],
    [0.0056, r0],          // Smooth cylindrical outer barrel
    [0.0068, rChamf],      // Smooth 45° outer bevel
    [0.0068, rRimOut],     // Step to concentric bezel ring
    [0.0078, rRimOut - 0.0003],
    [0.0078, rRimIn + 0.0003],
    [0.0067, rRimIn],      // Recessed flat inner medallion pocket
    [0.0067, 0.0],
  ];
  const lathePts = profile.map(([x, r]) => new THREE.Vector2(Math.max(0, r), x));
  const rawLathe = new THREE.LatheGeometry(lathePts, radialSegments);
  rawLathe.rotateZ(-Math.PI * 0.5);
  const cleanLathe = computeAngleWeightedNormals(stripDegenerateTriangles(rawLathe), 36);
  applyTriplanarBoxUVs(cleanLathe, 6.0);
  cleanLathe.rotateY(-Math.PI * 0.5);
  return cleanLathe;
}

export function buildStockAssembly(config, materials, { pass = 5, detailLevel = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'StockAssembly';
  const sc = config.stock;
  group.position.set(...sc.pivot);
  const zc = -sc.pivot[2]; // +0.016 -> world Z = 0 centerline

  if (pass === 1) {
    const strut = ensureCleanGeometry(new THREE.BoxGeometry(sc.totalLength - 0.024, sc.strutHeight, sc.strutWidth));
    strut.translate(-sc.totalLength * 0.5, -0.006, zc);
    const butt = ensureCleanGeometry(new THREE.BoxGeometry(0.044, sc.buttHeight, sc.buttWidth * 0.85));
    butt.translate(-sc.totalLength + 0.022, -0.052, zc);
    buildMergedMeshes({ anodizedAluminum: [strut], darkPolymer: [butt] }, materials, 'StockAssembly').forEach((m) =>
      group.add(m)
    );
    return group;
  }

  const isHigh = detailLevel === 'high';
  const aluParts = [];
  const polyParts = [];
  const steelParts = [];

  const placeInStockAxis = (geom, lx = 0, ly = 0, lz = 0) => {
    if (lx !== 0 || ly !== 0 || lz !== 0) geom.translate(lx, ly, lz);
    if (Math.abs(sc.downAngleRad) > 1e-4) geom.rotateZ(sc.downAngleRad);
    return geom;
  };

  // 1. Machined Folding Hinge Adapter & D-Ring Sling Loop (`A_stock_ref.jpg`)
  const hingeBlock = createBeveledBox(0.028, 0.031, 0.0305, 0.0020);
  placeInStockAxis(hingeBlock, -0.014, -0.0065, zc);
  aluParts.push(hingeBlock);

  const hingeCollar = createBeveledBox(0.009, 0.0265, 0.0245, 0.0012);
  placeInStockAxis(hingeCollar, -0.030, -0.0068, zc);
  aluParts.push(hingeCollar);

  const slingBoss = createBeveledBox(0.011, 0.0095, 0.0085, 0.0014);
  placeInStockAxis(slingBoss, -0.016, -0.0235, zc + 0.0128);
  const slingRing = ensureCleanGeometry(
    new THREE.TorusGeometry(0.0106, 0.0021, isHigh ? 7 : 5, isHigh ? 18 : 10)
  );
  slingRing.scale(1.18, 0.86, 1.0);
  slingRing.rotateX(0.32);
  slingRing.rotateY(0.14);
  placeInStockAxis(slingRing, -0.015, -0.0255, zc + 0.0172);
  steelParts.push(slingBoss, slingRing);

  // 2. Telescoping Main Beam with 8 Closely-Spaced ~45° Diagonal Milled Flutes (`\\`) + Lower Rail Step!
  //    Terminates at lx = -0.184 ahead of the ПТ-3 slots so all 3 diagonal slots pass unobstructed daylight!
  const beamLen = 0.152; // lx: -0.032 to -0.184
  const beamCx = -0.108;
  const beamCy = -0.0070;

  // Recessed inner core creating crisp 2.4 mm sunken flute channels on both +Z and -Z
  const innerCore = ensureCleanGeometry(new THREE.BoxGeometry(beamLen, sc.strutHeight - 0.0022, sc.strutWidth - 0.0048));
  placeInStockAxis(innerCore, beamCx, beamCy, zc);
  aluParts.push(innerCore);

  // Perforated outer side skins with 8 tight ~45° (`-0.785 rad` `\`) milled flutes continuing under cheek rest
  for (const sign of [1, -1]) {
    const skinPts = [
      [-beamLen * 0.5, -sc.strutHeight * 0.5, 0.001],
      [beamLen * 0.5, -sc.strutHeight * 0.5, 0.001],
      [beamLen * 0.5, sc.strutHeight * 0.5, 0.001],
      [-beamLen * 0.5, sc.strutHeight * 0.5, 0.001],
    ];
    const skinShape = createFilletedPolygonShape(skinPts, 0.001, 1);
    if (isHigh) {
      for (let i = 0; i < 8; i++) {
        // lx spans -0.055 back to -0.160 (15.0 mm pitch, continuing forward & right under the cheek saddle!)
        const lxFlute = -0.055 - i * 0.0150;
        const sx = lxFlute - beamCx;
        const flute = createAngledSlotPath(0.0208, 0.0061, -0.785, sx, 0.0006, 2);
        skinShape.holes.push(flute);
      }
    }
    const skin = extrudeCenteredZ(skinShape, 0.0024, { bevel: 0.00055, bevelSegments: 1, curveSegments: 1 });
    placeInStockAxis(skin, beamCx, beamCy, zc + sign * (sc.strutWidth * 0.5 - 0.0011));
    aluParts.push(skin);
  }

  // Subtle lower longitudinal rail step along bottom of telescoping beam (`A_stock_ref.jpg`)
  const lowerRailStep = createBeveledBox(beamLen - 0.004, 0.0032, sc.strutWidth + 0.0012, 0.0006);
  placeInStockAxis(lowerRailStep, beamCx, beamCy - sc.strutHeight * 0.5 + 0.0014, zc);
  aluParts.push(lowerRailStep);

  // Lower length-of-pull clamp shoe & knurled cylindrical lock nut underneath
  const lockClamp = createBeveledBox(0.025, 0.0044, 0.0188, 0.0009);
  placeInStockAxis(lockClamp, -0.092, beamCy - sc.strutHeight * 0.5 - 0.0018, zc);
  aluParts.push(lockClamp);

  const lockNut = isHigh
    ? buildKnurledLockNut(0.0055, 0.0068, 12)
    : ensureCleanGeometry(new THREE.CylinderGeometry(0.0055, 0.0052, 0.0068, 10));
  if (isHigh) lockNut.rotateX(Math.PI * 0.5);
  placeInStockAxis(lockNut, -0.092, beamCy - sc.strutHeight * 0.5 - 0.0070, zc);
  steelParts.push(lockNut);

  // 3. Smooth Crease-Free Cheek Saddle + Curled Front C-Lip + Continuous ПТ-3 Side Plate!
  const cheekAndPT3 = buildContinuousCheekAndPT3Saddle({ isHigh });
  placeInStockAxis(cheekAndPT3, 0, 0, zc);
  aluParts.push(cheekAndPT3);

  // 4. Rear Aluminum Spine, Open Through-Slot Reliefs, Stepped Forward Latch Arm & Vertical Fuller!
  const spinePts = [
    [-0.224, -0.004, 0.002],
    [-0.188, 0.001, 0.002],
    [-0.185, -0.022, 0.002],
    [-0.147, -0.016, 0.0018], // Angled forward latch-housing arm under beam flutes
    [-0.149, -0.0265, 0.0018],
    [-0.188, -0.0335, 0.0025],
    [-0.195, -0.048, 0.002],
    [-0.195, -0.104, 0.002],  // Lower aluminum buttstock column
    [-0.226, -0.105, 0.002],
  ];
  const spineShape = createFilletedPolygonShape(spinePts, 0.0016, isHigh ? 2 : 1);

  // Matching circular hole + 3 diagonal slots carved right through innerSpine so open daylight passes straight through!
  spineShape.holes.push(createCirclePath(-0.2160, -0.0150, 0.0053, isHigh ? 14 : 8));

  if (isHigh) {
    const slotSpecs = [
      [-0.1928, -0.0070, 0.0108, 0.0036],
      [-0.1955, -0.0146, 0.0152, 0.0036],
      [-0.1982, -0.0222, 0.0152, 0.0036],
    ];
    for (const [sx, sy, slen, sw] of slotSpecs) {
      spineShape.holes.push(createAngledSlotPath(slen, sw, -0.72, sx, sy, 2));
    }
  }

  const innerSpine = extrudeCenteredZ(spineShape, 0.0210, {
    bevel: 0.0,
    bevelSegments: 1,
    curveSegments: 1,
  });
  placeInStockAxis(innerSpine, 0, 0, zc);
  aluParts.push(innerSpine);

  // Raised front & rear vertical column rails framing the sunken vertical side fuller channel (`A_stock_ref.jpg`)
  for (const sign of [1, -1]) {
    const rearColumnRail = createBeveledBox(0.0085, 0.054, 0.0032, 0.0007);
    placeInStockAxis(rearColumnRail, -0.2215, -0.078, zc + sign * 0.0118);

    const frontColumnRail = createBeveledBox(0.0085, 0.052, 0.0032, 0.0007);
    placeInStockAxis(frontColumnRail, -0.1995, -0.077, zc + sign * 0.0118);

    const latchBarCheek = createBeveledBox(0.043, 0.0102, 0.0026, 0.0007);
    latchBarCheek.rotateZ(0.16);
    placeInStockAxis(latchBarCheek, -0.168, -0.0245, zc + sign * 0.0114);

    aluParts.push(rearColumnRail, frontColumnRail, latchBarCheek);
  }

  // Sculpted Curved Release Latch Lever with J-Curved Stiffening Rib inside open pocket
  const leverPts = [
    [-0.190, -0.030, 0.0015],
    [-0.161, -0.026, 0.0020],
    [-0.164, -0.046, 0.0050],
    [-0.155, -0.063, 0.0038],
    [-0.162, -0.071, 0.0030],
    [-0.191, -0.075, 0.0020],
  ];
  const leverBody = extrudeCenteredZ(
    createFilletedPolygonShape(leverPts, 0.0020, isHigh ? 2 : 1),
    0.0124,
    { bevel: 0.0009, bevelSegments: 1, curveSegments: 1 }
  );
  placeInStockAxis(leverBody, 0, 0, zc);
  polyParts.push(leverBody);

  if (isHigh) {
    const ribPts = [
      [-0.171, -0.032, 0.001],
      [-0.166, -0.032, 0.001],
      [-0.168, -0.048, 0.004],
      [-0.160, -0.064, 0.002],
      [-0.165, -0.066, 0.002],
      [-0.173, -0.049, 0.004],
    ];
    const leverRib = extrudeCenteredZ(createFilletedPolygonShape(ribPts, 0.001, 1), 0.0150, {
      bevel: 0.0004,
      bevelSegments: 1,
      curveSegments: 1,
    });
    placeInStockAxis(leverRib, 0, 0, zc);
    polyParts.push(leverRib);
  }

  // 5. Smooth Cog-Free Concentric Beveled `ЗЕНИТ` Circular Hinge Medallion on +Z (`v2` placement, zero gear teeth!)
  const knobX = -0.210;
  const knobY = -0.040;
  const knobRadius = 0.0165;

  const knobBoss = buildSmoothConcentricMedallion(knobRadius, isHigh ? 36 : 16);
  placeInStockAxis(knobBoss, knobX, knobY, zc + 0.0138);
  aluParts.push(knobBoss);

  const leftCap = ensureCleanGeometry(new THREE.CylinderGeometry(0.0112, 0.0112, 0.0034, isHigh ? 14 : 8));
  leftCap.rotateX(Math.PI * 0.5);
  placeInStockAxis(leftCap, knobX, knobY, zc - 0.0158);
  steelParts.push(leftCap);

  // 6. Contoured Matte-Rubber Buttpad (`darkPolymer`):
  //    - Starts cleanly BELOW the upper-rear ПТ-3 stepped shoulder (`ly = -0.015`, NEVER sticking above top!)
  //    - Sweeps forward at bottom into the plump rounded bulbous lower toe with recessed side pin hole!
  const padPts = [
    [-0.2385, -0.0165, 0.0032], // Tucked cleanly below the upper-rear ПТ-3 bracket lug!
    [-0.2250, -0.0145, 0.0015], // Upper join to aluminum column
    [-0.2250, -0.1025, 0.0015], // Rear spine join along vertical fuller column
    [-0.1955, -0.1025, 0.0015], // Under-column wrap forward to lower toe
    [-0.1955, -0.0755, 0.0018], // Stepped upper-front toe collar under release lever
    [-0.1880, -0.0795, 0.0035], // Stepped transition shelf (`A_stock_ref.jpg`)
    [-0.1795, -0.0935, 0.0075], // Forward-swept rounded bulbous lower toe crest!
    [-0.1815, -0.1045, 0.0075], // Smoothly rounded bulbous lower toe arc
    [-0.1960, -0.1095, 0.0060], // Lower sole curve
    [-0.2315, -0.1105, 0.0065], // Rounded rear heel
    [-0.2375, -0.0620, 0.0080], // Subtle rear shoulder pocket concavity
  ];
  const padShape = createFilletedPolygonShape(padPts, 0.0025, isHigh ? 3 : 2);

  // Small recessed pin hole on the side of the bulbous lower toe (`A_stock_ref.jpg` at [-0.1895, -0.0915])!
  if (isHigh) {
    padShape.holes.push(createCirclePath(-0.1895, -0.0915, 0.0015, 10));
  }

  const buttPadWidth = 0.0268;
  const padGeo = extrudeCenteredZ(padShape, buttPadWidth, {
    bevel: 0.0025,
    bevelSegments: 1,
    curveSegments: 1,
  });
  placeInStockAxis(padGeo, 0, 0, zc);
  polyParts.push(padGeo);

  if (isHigh) {
    // Deep recessed retention pin core inside the bulbous toe hole
    const toePinCore = ensureCleanGeometry(new THREE.CylinderGeometry(0.0013, 0.0013, buttPadWidth - 0.0045, 8));
    toePinCore.rotateX(Math.PI * 0.5);
    placeInStockAxis(toePinCore, -0.1895, -0.0915, zc);
    steelParts.push(toePinCore);

    // Clean recessed anti-slip serrations inside the rear recoil-pad pocket
    for (let g = 0; g < 5; g++) {
      const gy = -0.028 - g * 0.0125;
      const tread = ensureCleanGeometry(new THREE.BoxGeometry(0.0018, 0.0036, buttPadWidth - 0.0065));
      placeInStockAxis(tread, -0.2368, gy, zc);
      polyParts.push(tread);
    }
  }

  buildMergedMeshes(
    {
      anodizedAluminum: aluParts,
      darkPolymer: polyParts,
      coatedSteel: steelParts,
    },
    materials,
    'StockAssembly'
  ).forEach((m) => group.add(m));

  // Pass 4+ laser-etched markings (`StockAssembly_ZenitLogo` & `StockAssembly_PT3Label`) on +Z
  if (pass >= 4 && materials.decals && materials.decals !== materials.clay) {
    const logoGeo = new THREE.PlaneGeometry(knobRadius * 1.32, knobRadius * 1.32);
    const uv1 = logoGeo.getAttribute('uv');
    for (let i = 0; i < uv1.count; i++) {
      // Pure 180° non-mirrored rotation so З sits at 11 o'clock (+Y), Т bar at 2 o'clock (+X), and И at 5 o'clock (-Y)
      uv1.setXY(i, (1.0 - uv1.getX(i)) * 0.25, 1.0 - uv1.getY(i) * 0.25);
    }
    placeInStockAxis(logoGeo, knobX, knobY, zc + 0.02085);

    const pt3Geo = new THREE.PlaneGeometry(0.0195, 0.0175);
    const uv2 = pt3Geo.getAttribute('uv');
    for (let i = 0; i < uv2.count; i++) {
      uv2.setXY(i, 0.25 + uv2.getX(i) * 0.25, 0.75 + uv2.getY(i) * 0.25);
    }
    // Sits clearly visible on the continuous ПТ-3 side plate right above the circular hole & 3 open diagonal slots!
    placeInStockAxis(pt3Geo, -0.2010, 0.0052, zc + 0.01545);

    const m1 = new THREE.Mesh(logoGeo, materials.decals);
    m1.name = 'StockAssembly_ZenitLogo';
    const m2 = new THREE.Mesh(pt3Geo, materials.decals);
    m2.name = 'StockAssembly_PT3Label';
    group.add(m1, m2);
  }

  return group;
}
