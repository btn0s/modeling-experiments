import * as THREE from 'three';
import {
  createFilletedPolygonShape,
  extrudeCenteredZ,
  createBeveledBox,
  computeAngleWeightedNormals,
  applyCylindricalXUVs,
  ensureCleanGeometry,
  buildMergedMeshes,
} from '../utils/geometryHelpers.js';

function createCleanLatheAlongX(profilePoints, radialSegments = 24, creaseDeg = 36, uvScale = 4.5) {
  const lathePts = profilePoints.map(([x, r]) => new THREE.Vector2(Math.max(0, r), x));
  const raw = new THREE.LatheGeometry(lathePts, radialSegments);
  raw.rotateZ(-Math.PI * 0.5);
  const nonIdx = raw.index ? raw.toNonIndexed() : raw;

  const pos = nonIdx.getAttribute('position');
  const keptPos = [];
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
    if (ab.cross(ac).lengthSq() > 1e-16) {
      keptPos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  }
  nonIdx.dispose();

  const filtered = new THREE.BufferGeometry();
  filtered.setAttribute('position', new THREE.Float32BufferAttribute(keptPos, 3));
  const clean = computeAngleWeightedNormals(filtered, creaseDeg);
  filtered.dispose();
  applyCylindricalXUVs(clean, uvScale);
  return clean;
}

/**
 * Helper to create a clockwise (hole-winding) filleted 2D polygon `THREE.Path`
 * for clean negative-space cutouts inside `THREE.Shape`.
 */
function createFilletedHolePath(ccwPoints, radius = 0.001, arcSegs = 3) {
  const tempShape = createFilletedPolygonShape(ccwPoints, radius, arcSegs);
  const pts = tempShape.getPoints(arcSegs).reverse(); // CW winding for hole
  const hole = new THREE.Path();
  hole.setFromPoints(pts);
  hole.closePath();
  return hole;
}

/**
 * Builds the Russian AKS-74U (6P26) combo front sight & gas block (`Zone F` — exact `v2` geometry
 * + protruding spring-loaded muzzle-device detent plunger pin above the M24 collar):
 *   - Exposed barrel neck + barrel-clamp sleeve + stepped M24x1.5 threaded front muzzle collar (~3 mm peeking out).
 *   - Pinned lower split-ear barrel clamp lug with rounded bottom boss & real through cross-pin hole
 *     peeking out right underneath the rear face of the suppressor.
 *   - Upper gas chamber with clean angled front gas-block step, horizontal booster-detent housing shelf,
 *     and protruding spring-loaded muzzle-device detent plunger pin clearly visible above the M24 collar.
 *   - Crisp forged/machined protective U-shaped sight ears with a sunken rectangular side recess
 *     framing the large flat circular windage drum on `+Z` (and `-Z`), plus centered vertical sight post.
 */
export function buildFrontSightAndGasBlock(config, materials, { pass = 5, detailLevel = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'FrontSightAndGasBlock';
  const fsc = config.frontSection;
  group.position.set(...fsc.pivot); // [0.138, 0.000, 0.0]

  if (pass <= 2) {
    const barrel = createCleanLatheAlongX(
      [
        [-0.003, 0.0],
        [-0.003, fsc.barrelRadius],
        [0.007, fsc.barrelRadius],
        [0.0075, 0.0124],
        [0.0180, 0.0124],
        [0.0184, 0.0114],
        [0.0230, 0.0114],
        [0.0230, 0.0],
      ],
      16,
      40
    );
    const gasBlock = ensureCleanGeometry(new THREE.BoxGeometry(0.015, 0.024, 0.018));
    gasBlock.translate(0.011, 0.017, 0);
    const lowerLug = ensureCleanGeometry(new THREE.BoxGeometry(0.009, 0.010, 0.008));
    lowerLug.translate(0.0136, -0.015, 0);
    const sightTower = ensureCleanGeometry(new THREE.BoxGeometry(0.012, 0.032, 0.016));
    sightTower.translate(0.0055, 0.043, 0);
    buildMergedMeshes(
      { coatedSteel: [barrel, gasBlock, lowerLug, sightTower] },
      materials,
      'FrontSightAndGasBlock'
    ).forEach((m) => group.add(m));
    return group;
  }

  const isHigh = detailLevel === 'high';
  const steelParts = [];
  const exposedParts = [];
  const darkParts = [];

  // ============================================================================
  // 1. LATHE-TURNED BARREL NECK, CLAMP SLEEVE & M24x1.5 THREADED FRONT COLLAR
  // ============================================================================
  const barrelLathePts = isHigh
    ? [
        [-0.0040, 0.0],
        [-0.0040, fsc.barrelRadius + 0.0002],
        [0.0066, fsc.barrelRadius + 0.0002],
        // Crisp rear step up to main barrel-clamp sleeve
        [0.0072, 0.0125],
        [0.0178, 0.0125],
        [0.0182, 0.0115],
        // Exposed M24x1.5 right-hand front threads (`x = 0.0182 .. 0.0212`)
        [0.0188, 0.0115],
        [0.0191, 0.01105],
        [0.0195, 0.0115],
        [0.0199, 0.0115],
        [0.0202, 0.01105],
        [0.0206, 0.0115],
        [0.0232, 0.0114],
        [0.0232, 0.0],
      ]
    : [
        [-0.0040, 0.0],
        [-0.0040, fsc.barrelRadius + 0.0002],
        [0.0068, fsc.barrelRadius + 0.0002],
        [0.0073, 0.0125],
        [0.0180, 0.0125],
        [0.0183, 0.0114],
        [0.0232, 0.0114],
        [0.0232, 0.0],
      ];
  steelParts.push(createCleanLatheAlongX(barrelLathePts, isHigh ? 22 : 14, 36, 4.5));

  // ============================================================================
  // 2. PINNED LOWER SPLIT-EAR BARREL CLAMP LUG (`F_front_supp_ref.jpg`!)
  // ============================================================================
  const lugCx = 0.0136;
  const lugHoleY = -0.0160;
  const lugR = 0.0043;
  const holeR = 0.00135;

  const lugPts = [];
  lugPts.push([lugCx - lugR - 0.0005, -0.0092]);
  const arcSegs = isHigh ? 8 : 5;
  for (let i = 0; i <= arcSegs; i++) {
    const a = Math.PI + (Math.PI * i) / arcSegs;
    lugPts.push([lugCx + Math.cos(a) * lugR, lugHoleY + Math.sin(a) * lugR]);
  }
  lugPts.push([lugCx + lugR + 0.0004, -0.0092]);

  const lugShape = new THREE.Shape(lugPts.map(([x, y]) => new THREE.Vector2(x, y)));
  lugShape.closePath();

  const holeSegs = isHigh ? 12 : 8;
  const holePts = [];
  for (let i = 0; i < holeSegs; i++) {
    const a = -(Math.PI * 2 * i) / holeSegs; // CW winding
    holePts.push(new THREE.Vector2(lugCx + Math.cos(a) * holeR, lugHoleY + Math.sin(a) * holeR));
  }
  const pinHole = new THREE.Path(holePts);
  pinHole.closePath();
  lugShape.holes.push(pinHole);

  for (const sign of [1, -1]) {
    const earLug = extrudeCenteredZ(lugShape, 0.0030, {
      bevel: isHigh ? 0.00045 : 0.0002,
      bevelSegments: 1,
      curveSegments: 1,
    });
    earLug.translate(0, 0, sign * 0.0024); // Leaves crisp 1.8 mm central split slot at Z=0!
    steelParts.push(earLug);
  }

  const lowerPinLiner = ensureCleanGeometry(
    new THREE.CylinderGeometry(holeR * 0.86, holeR * 0.86, 0.0064, isHigh ? 10 : 6)
  );
  lowerPinLiner.rotateX(Math.PI * 0.5);
  lowerPinLiner.translate(lugCx, lugHoleY, 0);
  darkParts.push(lowerPinLiner);

  // ============================================================================
  // 3. UPPER GAS CHAMBER, ANGLED FRONT GAS-BLOCK STEP & DETENT PLUNGER PIN
  // ============================================================================
  const gasY = fsc.gasTubeY; // 0.021
  const gasChamber = createCleanLatheAlongX(
    [
      [-0.0020, 0.0],
      [-0.0020, 0.0093],
      [0.0036, 0.0093],
      [0.0042, 0.0099],
      [0.0164, 0.0099],
      // Clean angled front gas-block chamfer step!
      [0.0182, 0.0068],
      [0.0185, 0.0062],
      [0.0185, 0.0],
    ],
    isHigh ? 20 : 12,
    36,
    4.5
  );
  gasChamber.translate(0, gasY, 0);
  steelParts.push(gasChamber);

  const neckPts = [
    [0.0056, 0.0060, 0.0012],
    [0.0180, 0.0060, 0.0012],
    [0.0166, gasY + 0.0045, 0.0015],
    [0.0038, gasY + 0.0045, 0.0015],
  ];
  const neckWeb = extrudeCenteredZ(createFilletedPolygonShape(neckPts, 0.0012, 2), 0.0136, {
    bevel: 0.0008,
    bevelSegments: 1,
    curveSegments: 1,
  });
  steelParts.push(neckWeb);

  // Crisp horizontal booster-detent housing shelf/step between barrel ring & gas cylinder
  const detentShelf = createBeveledBox(0.0120, 0.0058, 0.0148, 0.0008, {
    cx: 0.0130,
    cy: 0.0110,
    cz: 0,
  });
  steelParts.push(detentShelf);

  // Small protruding spring-loaded muzzle-device detent plunger pin + collar boss seated at
  // `Y = +13.7 mm` clearly ABOVE the `r = 11.5 mm` M24 collar up to the suppressor rear lip!
  const plungerY = 0.0137;
  const plungerZ = 0.0022;
  const plungerBoss = createCleanLatheAlongX(
    [
      [0.0160, 0.0],
      [0.0160, 0.0029],
      [0.0186, 0.0029],
      [0.0189, 0.0024],
      [0.0189, 0.0],
    ],
    isHigh ? 12 : 8,
    38,
    6.0
  );
  plungerBoss.translate(0, plungerY, plungerZ);
  steelParts.push(plungerBoss);

  const detentPin = createCleanLatheAlongX(
    [
      [0.0182, 0.0],
      [0.0182, 0.00195],
      [0.0205, 0.00195],
      [0.0214, 0.00110],
      [0.0216, 0.00075],
      [0.0216, 0.0],
    ],
    isHigh ? 12 : 8,
    38,
    8.0
  );
  detentPin.translate(0, plungerY, plungerZ);
  exposedParts.push(detentPin);

  if (isHigh) {
    // Small dark gas-block / barrel retaining cross-pin dimples (`E_hg_perst_ref.jpg`!)
    const crossPin = ensureCleanGeometry(new THREE.CylinderGeometry(0.0013, 0.0013, 0.0156, 8));
    crossPin.rotateX(Math.PI * 0.5);
    crossPin.translate(0.0052, 0.0162, 0);
    darkParts.push(crossPin);
  }

  // ============================================================================
  // 4. FORGED SIGHT TOWER WITH SUNKEN RECTANGULAR SIDE RECESS, LARGE FLAT
  //    CIRCULAR WINDAGE DRUM & OPEN U-SHAPED PROTECTIVE SIGHT EARS (EXACT v2)
  // ============================================================================
  const yBase = 0.0255;
  const yTopRear = 0.0595;
  const yTopFront = 0.0588;
  const xRearAt = (y) => 0.0026 - 0.0060 * ((y - yBase) / (yTopRear - yBase));
  const xFrontAt = (y) => 0.0158 - 0.0074 * ((y - yBase) / (yTopFront - yBase));

  const yBridgeTop = 0.0462;
  const corePts = [
    [xRearAt(yBase), yBase, 0.0008],
    [xFrontAt(yBase), yBase, 0.0008],
    [xFrontAt(yBridgeTop), yBridgeTop, 0.0010],
    [xRearAt(yBridgeTop), yBridgeTop, 0.0010],
  ];
  const towerCore = extrudeCenteredZ(createFilletedPolygonShape(corePts, 0.0008, 1), 0.0122, {
    bevel: 0.0005,
    bevelSegments: 1,
    curveSegments: 1,
  });
  steelParts.push(towerCore);

  const yPocketBot = 0.0310;
  const yPocketTop = 0.0428;
  const borderInsetX = 0.00185;

  const sideWallPts = [
    [xRearAt(0.0272), 0.0272, 0.0010],
    [xFrontAt(0.0272), 0.0272, 0.0010],
    [xFrontAt(yTopFront), yTopFront, 0.0014],
    [xRearAt(yTopRear), yTopRear, 0.0014],
  ];
  const sideWallShape = createFilletedPolygonShape(sideWallPts, 0.0012, isHigh ? 2 : 1);

  const pocketCCW = [
    [xRearAt(yPocketBot) + borderInsetX, yPocketBot],
    [xFrontAt(yPocketBot) - borderInsetX, yPocketBot],
    [xFrontAt(yPocketTop) - borderInsetX, yPocketTop],
    [xRearAt(yPocketTop) + borderInsetX, yPocketTop],
  ];
  sideWallShape.holes.push(createFilletedHolePath(pocketCCW, 0.0010, isHigh ? 2 : 1));

  for (const sign of [1, -1]) {
    const earWall = extrudeCenteredZ(sideWallShape, 0.0024, {
      bevel: isHigh ? 0.00045 : 0.0002,
      bevelSegments: 1,
      curveSegments: 1,
    });
    earWall.translate(0, 0, sign * 0.0069); // Spans z = ±0.0057 .. ±0.0081 (1.9 mm proud of ±0.0062 pocket!)
    steelParts.push(earWall);
  }

  const drumX =
    0.25 *
    (pocketCCW[0][0] + pocketCCW[1][0] + pocketCCW[2][0] + pocketCCW[3][0]);
  const drumY = (yPocketBot + yPocketTop) * 0.5;
  const drumR = 0.00395;

  const drumGapCollar = ensureCleanGeometry(
    new THREE.CylinderGeometry(drumR + 0.00042, drumR + 0.00042, 0.0127, isHigh ? 16 : 10)
  );
  drumGapCollar.rotateX(Math.PI * 0.5);
  drumGapCollar.translate(drumX, drumY, 0);
  darkParts.push(drumGapCollar);

  const drumHalfZ = 0.00805;
  const windageDrum = createCleanLatheAlongX(
    [
      [-drumHalfZ, 0.0],
      [-drumHalfZ, drumR - 0.00035],
      [-drumHalfZ + 0.00035, drumR],
      [drumHalfZ - 0.00035, drumR],
      [drumHalfZ, drumR - 0.00035],
      [drumHalfZ, 0.0],
    ],
    isHigh ? 20 : 12,
    36,
    6.0
  );
  windageDrum.rotateY(-Math.PI * 0.5); // Align lathe X axis along Z!
  windageDrum.translate(drumX, drumY, 0);
  steelParts.push(windageDrum);

  // Threaded vertical front sight post & elevation collar centered inside the open U-ears (`Z = 0`)
  const postX = (xRearAt(0.052) + xFrontAt(0.052)) * 0.5;
  const postCollar = ensureCleanGeometry(
    new THREE.CylinderGeometry(0.0024, 0.0026, 0.0036, isHigh ? 12 : 8)
  );
  postCollar.translate(postX, yBridgeTop + 0.0012, 0);
  steelParts.push(postCollar);

  const sightPost = ensureCleanGeometry(
    new THREE.CylinderGeometry(0.00115, 0.00145, 0.0105, isHigh ? 10 : 6)
  );
  sightPost.translate(postX, yBridgeTop + 0.0072, 0);
  exposedParts.push(sightPost);

  buildMergedMeshes(
    {
      coatedSteel: steelParts,
      exposedMetal: exposedParts,
      darkPolymer: darkParts,
    },
    materials,
    'FrontSightAndGasBlock'
  ).forEach((m) => group.add(m));

  return group;
}
