import * as THREE from 'three';
import {
  createFilletedPolygonShape,
  createSweptGeometry,
  extrudeCenteredZ,
  createBeveledBox,
  createFastener,
  ensureCleanGeometry,
  buildMergedMeshes,
} from '../utils/geometryHelpers.js';

export function buildTriggerGuardAndControls(config, materials, { pass = 5, detailLevel = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'TriggerGuardAndControls';
  const cc = config.controls;

  if (pass <= 2) {
    const tgLen = cc.triggerGuardEndX - cc.triggerGuardStartX;
    const tgCx = (cc.triggerGuardStartX + cc.triggerGuardEndX) * 0.5;
    const bottomBar = ensureCleanGeometry(new THREE.BoxGeometry(tgLen, 0.0018, cc.triggerGuardWidthZ));
    bottomBar.translate(tgCx, cc.triggerGuardBottomY, 0);
    const frontLeg = ensureCleanGeometry(new THREE.BoxGeometry(0.0018, 0.031, cc.triggerGuardWidthZ));
    frontLeg.translate(cc.triggerGuardEndX, -0.058, 0);
    const rearLeg = ensureCleanGeometry(new THREE.BoxGeometry(0.0018, 0.031, cc.triggerGuardWidthZ));
    rearLeg.translate(cc.triggerGuardStartX + 0.004, -0.058, 0);
    const trig = ensureCleanGeometry(new THREE.BoxGeometry(0.007, 0.022, 0.007));
    trig.rotateZ(0.28);
    trig.translate(cc.triggerPivot[0] - 0.003, -0.056, 0);
    const magPaddle = ensureCleanGeometry(new THREE.BoxGeometry(0.012, 0.024, 0.013));
    magPaddle.rotateZ(-0.25);
    magPaddle.translate(cc.magCatchPivot[0], -0.058, 0);
    const selector = ensureCleanGeometry(new THREE.BoxGeometry(cc.selectorLength, 0.015, 0.004));
    selector.translate(cc.selectorLength * 0.5 - 0.008, 0, 0);
    selector.rotateZ(0.20);
    selector.translate(...cc.selectorPivot);
    const rp1 = ensureCleanGeometry(new THREE.CylinderGeometry(cc.rp1Radius, cc.rp1Radius, cc.rp1LengthZ, 16));
    rp1.rotateX(Math.PI * 0.5);
    rp1.translate(cc.boltCarrierX, 0.012, 0.026);

    buildMergedMeshes(
      { coatedSteel: [bottomBar, frontLeg, rearLeg, trig, magPaddle, selector], anodizedAluminum: [rp1] },
      materials,
      'TriggerGuardAndControls'
    ).forEach((m) => group.add(m));
    return group;
  }

  const isHigh = detailLevel === 'high';
  const steelParts = [];
  const aluParts = [];
  const exposedParts = [];
  const darkParts = [];

  // ============================================================================
  // 1. Thin ~1.7 mm Stamped Curved Steel Trigger Guard Strip (`B_recv_grip_ref.jpg`!)
  // ============================================================================
  const xRear = cc.triggerGuardStartX;
  const xFront = cc.triggerGuardEndX;
  const yTop = -0.043;
  const yBot = cc.triggerGuardBottomY;
  const tBand = 0.0017; // Authentic ~1.7 mm thin stamped sheet-steel strip!

  const loopOuter = createFilletedPolygonShape(
    [
      [xRear - 0.010, yTop + 0.0005, 0.0006],          // Rear mounting tab tucked into pistol grip collar
      [xRear + 0.0025, yTop - 0.0025, 0.0035],
      [xRear + 0.0055, yBot + 0.0005, 0.0072],         // Smooth stamped rear-bottom radius
      [xFront - 0.0022, yBot + 0.0018, 0.0068],        // Smooth stamped front-bottom radius
      [xFront + 0.0012, yTop + 0.0005, 0.0012],
      [xFront + 0.0012 - tBand, yTop + 0.0005, 0.0008],
      [xFront - 0.0022 - tBand * 0.7, yBot + 0.0018 + tBand, 0.0052],
      [xRear + 0.0055 + tBand * 0.85, yBot + 0.0005 + tBand, 0.0056],
      [xRear + 0.0025 + tBand, yTop + 0.0005, 0.0016],
    ],
    0.002,
    isHigh ? 3 : 2
  );
  const guardLoop = extrudeCenteredZ(loopOuter, cc.triggerGuardWidthZ - 0.0012, {
    bevel: 0.00028,
    bevelSegments: 1,
    curveSegments: 1,
  });
  steelParts.push(guardLoop);

  // ============================================================================
  // 2. U-Shaped Stamped Magazine Catch Housing & Longer Curved Flared Release Paddle
  // ============================================================================
  const mx = cc.magCatchPivot[0]; // -0.096
  const hwCatch = 0.0072;
  const catchWallT = 0.0017;

  // Genuine U-shaped stamped steel catch tower: twin side ears + rear web + folded upper receiver flange lips!
  for (const sign of [1, -1]) {
    const earShape = createFilletedPolygonShape(
      [
        [mx - 0.0062, -0.0430, 0.0008],
        [mx + 0.0062, -0.0430, 0.0008],
        [mx + 0.0066, -0.0565, 0.0022],
        [mx + 0.0018, -0.0598, 0.0025],
        [mx - 0.0058, -0.0575, 0.0018],
      ],
      0.0012,
      isHigh ? 2 : 1
    );
    const earWall = extrudeCenteredZ(earShape, catchWallT, { bevel: 0.0003, bevelSegments: 1, curveSegments: 1 });
    earWall.translate(0, 0, sign * (hwCatch - catchWallT * 0.5));
    steelParts.push(earWall);

    // Outward-folded stamped upper mounting flange ear right below receiver (`selector_zoom.png` bottom-right!)
    const topFlange = createBeveledBox(0.0138, 0.0020, 0.0028, 0.0004, {
      cx: mx + 0.0002,
      cy: -0.0436,
      cz: sign * (hwCatch + 0.0007),
    });
    steelParts.push(topFlange);
  }

  // Rear bridge web of U-shaped catch housing
  const catchRearWeb = createBeveledBox(0.0022, 0.0155, hwCatch * 2 - catchWallT, 0.0004, {
    cx: mx - 0.0050,
    cy: -0.0505,
    cz: 0,
  });
  steelParts.push(catchRearWeb);

  // Cross-pin rivet visible on catch housing cheek (`B_recv_grip_ref.jpg`!)
  const catchPin = ensureCleanGeometry(
    new THREE.CylinderGeometry(0.0017, 0.0017, hwCatch * 2 + 0.0014, isHigh ? 10 : 6)
  );
  catchPin.rotateX(Math.PI * 0.5);
  catchPin.translate(mx + 0.0012, -0.0542, 0);
  exposedParts.push(catchPin);

  // Longer, gracefully curved, flared magazine-release paddle (`B_recv_grip_ref.jpg` & `D_mag_ref.jpg`!)
  const paddleSpine = new THREE.CatmullRomCurve3([
    new THREE.Vector3(mx + 0.0008, -0.0485, 0),
    new THREE.Vector3(mx + 0.0022, -0.0575, 0),
    new THREE.Vector3(mx + 0.0044, -0.0655, 0),
    new THREE.Vector3(mx + 0.0076, -0.0718, 0), // Curled forward-flaring thumb tip!
  ]);
  const hwPadBase = 0.0048;
  const paddleRing = [
    new THREE.Vector2(-0.0009, -hwPadBase),
    new THREE.Vector2(0.0009, -hwPadBase * 0.94),
    new THREE.Vector2(0.0009, hwPadBase * 0.94),
    new THREE.Vector2(-0.0009, hwPadBase),
  ].reverse();
  const magPaddle = createSweptGeometry(paddleRing, paddleSpine, {
    tubularSegments: isHigh ? 10 : 6,
    // Flares smoothly from narrow channel fit (0.95x) inside U-housing to wide flared thumb tip (1.42x) below!
    scaleFn: (t) => [t > 0.85 ? 1.15 : 1.0, 0.94 + Math.pow(t, 1.35) * 0.48],
  });
  steelParts.push(magPaddle);

  // ============================================================================
  // 3. Curved Crescent Trigger Blade
  // ============================================================================
  const trigCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(cc.triggerPivot[0], -0.042, 0),
    new THREE.Vector3(cc.triggerPivot[0] - 0.0055, -0.054, 0),
    new THREE.Vector3(cc.triggerPivot[0] - 0.0032, -0.0635, 0),
    new THREE.Vector3(cc.triggerPivot[0] + 0.0042, -0.0675, 0),
  ]);
  const trigRing = [
    new THREE.Vector2(-0.0024, -0.0034),
    new THREE.Vector2(0.0024, -0.0028),
    new THREE.Vector2(0.0024, 0.0028),
    new THREE.Vector2(-0.0024, 0.0034),
  ].reverse();
  const triggerGeo = createSweptGeometry(trigRing, trigCurve, {
    tubularSegments: isHigh ? 10 : 6,
    scaleFn: (t) => [1.0 - 0.25 * t, 1.0],
  });
  steelParts.push(triggerGeo);

  // ============================================================================
  // 4. Stamped AK Safety Selector Lever (`selector_zoom.png`!)
  //    - Deeper 3D spearhead central stamping pocket + bold rounded lower stiffening spine
  //    - Multi-stepped circular rear pivot washer boss
  //    - Bent front operating finger shelf with small circular hole
  // ============================================================================
  const selLen = cc.selectorLength; // 0.114
  const selSteel = [];
  const selDark = [];

  // A) Thin stamped selector base blade with iconic sharp AK-74 upper spearhead shoulder
  const selPts = [
    [-0.0092, -0.0086, 0.0075], // Rounded rear pivot teardrop
    [0.0150, -0.0082, 0.0035],
    [0.0880, -0.0034, 0.0020],
    [selLen - 0.002, -0.0018, 0.0012],
    [selLen, 0.0052, 0.0012],
    [selLen - 0.018, 0.0062, 0.0018],
    [0.0880, 0.0052, 0.0018],
    [0.0265, 0.0098, 0.0012],   // Sharp angled spearhead shoulder (`selector_zoom.png`!)
    [0.0165, 0.0036, 0.0025],   // Narrow curved neck ahead of pivot boss
    [-0.0092, 0.0086, 0.0075],
  ];
  const selBaseShape = createFilletedPolygonShape(selPts, 0.0018, isHigh ? 2 : 1);
  // Small circular hole in flat front neck right behind finger shelf (`selector_zoom.png`!)
  if (isHigh) {
    const neckHole = new THREE.Path();
    neckHole.absarc(selLen - 0.0135, 0.0018, 0.00115, 0, Math.PI * 2, true);
    selBaseShape.holes.push(neckHole);
  }
  const selArm = extrudeCenteredZ(selBaseShape, 0.0015, {
    bevel: 0.00035,
    bevelSegments: 1,
    curveSegments: 2,
  });
  selArm.translate(0, 0, 0.0006);
  selSteel.push(selArm);

  // B) Deeper 3D Spearhead Stamping Frame + Sunken Inner Spearhead Pocket (`selector_zoom.png`!)
  const spearOuterShape = createFilletedPolygonShape(
    [
      [0.0185, -0.0034, 0.0016],
      [0.0895, 0.0004, 0.0012],  // Crisp forward spear tip!
      [0.0895, 0.0030, 0.0012],
      [0.0272, 0.0084, 0.0010],  // Sharp upper spearhead shoulder!
      [0.0195, 0.0022, 0.0016],
    ],
    0.0012,
    isHigh ? 2 : 1
  );
  // Carve deep sunken spearhead pocket inside the upper stamping!
  const spearPocketHole = createFilletedPolygonShape(
    [
      [0.0242, -0.0002, 0.0008],
      [0.0815, 0.0016, 0.0006],
      [0.0282, 0.0064, 0.0008],
    ],
    0.0008,
    2
  );
  const pocketPath = new THREE.Path(spearPocketHole.getPoints(isHigh ? 8 : 4));
  spearOuterShape.holes.push(pocketPath);

  const spearRim = extrudeCenteredZ(spearOuterShape, 0.0024, {
    bevel: 0.00075,
    bevelSegments: 1,
    curveSegments: 2,
  });
  spearRim.translate(0, 0, 0.0017);
  selSteel.push(spearRim);

  // Darkened sunken pocket floor inside the spearhead stamping so raking light reads deep 3D relief
  const pocketFloorShape = createFilletedPolygonShape(
    [
      [0.0235, -0.0006, 0.0008],
      [0.0830, 0.0015, 0.0006],
      [0.0278, 0.0068, 0.0008],
    ],
    0.0008,
    1
  );
  const pocketFloor = extrudeCenteredZ(pocketFloorShape, 0.0006, { bevel: 0.0001, bevelSegments: 1 });
  pocketFloor.translate(0, 0, 0.0013);
  selDark.push(pocketFloor);

  // Bold rounded tubular central stiffening spine running from pivot boss to spear tip (`selector_zoom.png`!)
  const spineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0085, -0.0022, 0.0018),
    new THREE.Vector3(0.0480, -0.0004, 0.0022),
    new THREE.Vector3(0.0890, 0.0013, 0.0019),
  ]);
  const spineRing = [
    new THREE.Vector2(-0.0021, -0.0006),
    new THREE.Vector2(0.0021, -0.0006),
    new THREE.Vector2(0.0014, 0.0014),
    new THREE.Vector2(0.0, 0.0019),
    new THREE.Vector2(-0.0014, 0.0014),
  ].reverse();
  const selSpine = createSweptGeometry(spineRing, spineCurve, {
    tubularSegments: isHigh ? 8 : 4,
    scaleFn: (t) => [1.0 - 0.36 * t, 1.0 - 0.30 * t],
  });
  selSteel.push(selSpine);

  // C) Bent-Outward Front Operating Finger Shelf (`selector_zoom.png` upper-right!)
  const fingerBend = createBeveledBox(0.0175, 0.0022, 0.0056, 0.00045, {
    cx: selLen - 0.010,
    cy: 0.0054,
    cz: 0.0032,
  });
  fingerBend.rotateZ(-0.04);
  const frontLip = createBeveledBox(0.0022, 0.0076, 0.0038, 0.0004, {
    cx: selLen - 0.0012,
    cy: 0.0018,
    cz: 0.0022,
  });
  selSteel.push(fingerBend, frontLip);

  // D) Multi-Stepped Circular Rear Pivot Washer Boss (`selector_zoom.png` bottom-left!)
  // Step 1: Outer stamped raised annular collar rim
  const outerRingShape = new THREE.Shape();
  outerRingShape.absarc(0, 0, 0.0076, 0, Math.PI * 2, false);
  const outerRingHole = new THREE.Path();
  outerRingHole.absarc(0, 0, 0.0057, 0, Math.PI * 2, true);
  outerRingShape.holes.push(outerRingHole);
  const outerPivotCollar = extrudeCenteredZ(outerRingShape, 0.0019, {
    bevel: 0.00045,
    bevelSegments: 1,
    curveSegments: isHigh ? 14 : 8,
  });
  outerPivotCollar.translate(0, 0, 0.0016);
  selSteel.push(outerPivotCollar);

  // Recessed dark annular moat inside the outer collar
  const pivotMoat = ensureCleanGeometry(new THREE.CylinderGeometry(0.0058, 0.0058, 0.0008, isHigh ? 14 : 8));
  pivotMoat.rotateX(Math.PI * 0.5);
  pivotMoat.translate(0, 0, 0.0015);
  selDark.push(pivotMoat);

  // Step 2: Raised circular pivot washer step
  const midWasher = ensureCleanGeometry(new THREE.CylinderGeometry(0.0046, 0.0051, 0.0022, isHigh ? 16 : 8));
  midWasher.rotateX(Math.PI * 0.5);
  midWasher.translate(0, 0, 0.0022);
  selSteel.push(midWasher);

  // Step 3: Central domed/chamfered selector axis stud
  const innerStud = ensureCleanGeometry(new THREE.CylinderGeometry(0.0031, 0.0036, 0.0016, isHigh ? 12 : 8));
  innerStud.rotateX(Math.PI * 0.5);
  innerStud.translate(0, 0, 0.0034);
  selSteel.push(innerStud);

  for (const g of selSteel) {
    g.rotateZ(0.22);
    g.translate(...cc.selectorPivot);
    steelParts.push(g);
  }
  for (const g of selDark) {
    g.rotateZ(0.22);
    g.translate(...cc.selectorPivot);
    darkParts.push(g);
  }

  // ============================================================================
  // 5. Internal Bolt Carrier + Extended Zenitco `РП-1` Charging Handle Knob
  // ============================================================================
  const carrierBody = createBeveledBox(0.082, 0.016, 0.024, 0.0018, {
    cx: cc.boltCarrierX - 0.018,
    cy: 0.015,
    cz: 0.002,
  });
  exposedParts.push(carrierBody);

  const stem = ensureCleanGeometry(new THREE.CylinderGeometry(0.0045, 0.0052, 0.014, isHigh ? 12 : 8));
  stem.rotateX(Math.PI * 0.5);
  stem.translate(cc.boltCarrierX, 0.013, 0.018);
  steelParts.push(stem);

  const rp1Body = ensureCleanGeometry(
    new THREE.CylinderGeometry(cc.rp1Radius, cc.rp1Radius * 0.96, cc.rp1LengthZ, isHigh ? 20 : 12)
  );
  rp1Body.rotateX(Math.PI * 0.5);
  rp1Body.translate(cc.boltCarrierX, 0.013, 0.022 + cc.rp1LengthZ * 0.5);
  aluParts.push(rp1Body);

  if (isHigh) {
    const grooveRing = ensureCleanGeometry(new THREE.TorusGeometry(cc.rp1Radius * 0.99, 0.0009, 5, 18));
    grooveRing.translate(cc.boltCarrierX, 0.013, 0.022 + cc.rp1LengthZ * 0.52);
    aluParts.push(grooveRing);
  }

  buildMergedMeshes(
    {
      coatedSteel: steelParts,
      anodizedAluminum: aluParts,
      exposedMetal: exposedParts,
      darkPolymer: darkParts,
    },
    materials,
    'TriggerGuardAndControls'
  ).forEach((m) => group.add(m));

  if (pass >= 4 && materials.decals && materials.decals !== materials.clay) {
    const rpGeo = new THREE.PlaneGeometry(cc.rp1Radius * 1.85, cc.rp1Radius * 1.85);
    const uv = rpGeo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * 0.25, 0.50 + uv.getY(i) * 0.25);
    }
    rpGeo.translate(cc.boltCarrierX, 0.013, 0.022 + cc.rp1LengthZ + 0.0003);
    const rpMesh = new THREE.Mesh(rpGeo, materials.decals);
    rpMesh.name = 'TriggerGuardAndControls_RP1Label';
    group.add(rpMesh);
  }

  return group;
}
