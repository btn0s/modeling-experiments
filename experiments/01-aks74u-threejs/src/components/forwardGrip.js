import * as THREE from 'three';
import {
  createRoundedRectShape,
  extrudeCenteredZ,
  computeAngleWeightedNormals,
  ensureCleanGeometry,
  applyTriplanarBoxUVs,
  buildMergedMeshes,
} from '../utils/geometryHelpers.js';

/**
 * Builds the straight vertical Zenitco RK-series (РК-6 / РК-0) CNC-machined foregrip:
 *   1. Straight ~89.6° vertical lathe-turned shaft (R ≈ 15.5 mm) — ZERO curved boot spine or flare —
 *      sliced across the bottom by a flat 35.0° diagonal miter plane (rear wall ~34 mm, front wall ~55 mm)
 *      with a watertight planar cap and crisp 0.8 mm perimeter bevel.
 *   2. Flat straddle-milled side cheeks (Z clamped flat at ±13.0 mm) flanking rounded front/rear arcs,
 *      with 2 crisp circumferential lathe grooves (~1.2 mm wide, ~0.8 mm deep) interrupted cleanly
 *      across the flat milled side cheeks.
 *   3. Sharp-cornered rectangular two-bolt Zenitco Picatinny clamp block sitting flush on the bottom
 *      rail dovetail, featuring two wide flush circular Torx/hex screw heads seated inside dark
 *      annular counterbores on +Z.
 *   4. Crisp planar triangular front neck gusset stepping from under the front screw / front rail lug
 *      down-rearward to the straight front wall of the shaft.
 */
export function buildForwardGrip(config, materials, { pass = 5, detailLevel = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'ForwardGrip';
  const fc = config.forwardGrip;
  group.position.set(...fc.pivot);

  // Key blueprint dimensions in local meters (1.0 unit = 1.0 m, pivot = [0.096, -0.046, 0.0])
  const xClampRear = -0.0250;
  const xClampJawFront = 0.0228;
  const xNoseFront = 0.0280;
  const yClampTop = -0.0002; // World Y = -0.0462: hooks Picatinny dovetail while leaving upper rail spine holes exposed
  const yClampBot = -0.0124; // 12.2 mm sharp-cornered rectangular clamp height

  const xShaft = -0.0058;
  const rTop = 0.0155;
  const rBot = 0.0152; // ~0.3° CNC draft (89.7° straight walls, zero flare/curve)
  const zFlat = 0.0130; // ±13.0 mm flat straddle-milled side cheeks (26.0 mm across flats)
  const rearWallLen = 0.0340; // ~34 mm straight rear wall (-X)
  const miterRad = THREE.MathUtils.degToRad(35.0); // ~55.6 mm straight front wall (+X); horizontal in 35.3° ref camera
  const tanMiter = Math.tan(miterRad);

  if (pass <= 2) {
    const clampLen = xNoseFront - xClampRear;
    const clampH = yClampTop - yClampBot;
    const clamp = ensureCleanGeometry(new THREE.BoxGeometry(clampLen, clampH, fc.clampWidthZ));
    clamp.translate((xClampRear + xNoseFront) * 0.5, (yClampTop + yClampBot) * 0.5, 0);

    const xRear = xShaft - rTop;
    const xFront = xShaft + rTop;
    const yRearBot = yClampBot - rearWallLen;
    const yFrontBot = yRearBot - (xFront - xRear) * tanMiter;
    const shaftShape = new THREE.Shape([
      new THREE.Vector2(xRear, yClampBot + 0.001),
      new THREE.Vector2(xRear, yRearBot),
      new THREE.Vector2(xFront, yFrontBot),
      new THREE.Vector2(xFront, yClampBot - 0.0145),
      new THREE.Vector2(xNoseFront - 0.0005, yClampBot + 0.001),
    ]);
    shaftShape.closePath();
    const shaftBlock = extrudeCenteredZ(shaftShape, zFlat * 2, { bevel: 0.0006, bevelSegments: 1, curveSegments: 1 });
    buildMergedMeshes({ anodizedAluminum: [clamp, shaftBlock] }, materials, 'ForwardGrip').forEach((m) => group.add(m));
    return group;
  }

  const isHigh = detailLevel === 'high';
  const aluParts = [];
  const darkParts = [];
  const exposedParts = [];

  // ============================================================================
  // 1. UPPER TWO-BOLT ZENITCO PICATINNY CLAMP BLOCK & COUNTERBORED SCREWS
  // ============================================================================
  const jawLenX = xClampJawFront - xClampRear; // 47.8 mm
  const jawMidX = (xClampRear + xClampJawFront) * 0.5;
  const jawH = yClampTop - yClampBot; // 12.2 mm
  const jawMidY = (yClampTop + yClampBot) * 0.5;

  // 1A. Main Monoblock Rail Base (-Z fixed jaw + Picatinny dovetail channel + lower bridge)
  const zLeftOuter = -0.0150;
  const zRightBridge = 0.0104; // Leaves crisp clamping gap before +Z jaw bar at z = +0.0112..+0.0152
  const baseZYShape = new THREE.Shape([
    new THREE.Vector2(-zLeftOuter, yClampBot),
    new THREE.Vector2(-zRightBridge, yClampBot),
    new THREE.Vector2(-zRightBridge, -0.0052),
    new THREE.Vector2(0.0094, -0.0052),
    new THREE.Vector2(0.0109, -0.0018), // Wraps -Z Picatinny 45° dovetail ridge cleanly
    new THREE.Vector2(0.0094, yClampTop),
    new THREE.Vector2(-zLeftOuter, yClampTop),
  ]);
  baseZYShape.closePath();
  const clampMainBase = extrudeCenteredZ(baseZYShape, jawLenX, {
    bevel: 0.00045,
    bevelSegments: 1,
    curveSegments: 1,
  });
  clampMainBase.rotateY(Math.PI * 0.5);
  clampMainBase.translate(jawMidX, 0, 0);
  aluParts.push(clampMainBase);

  // Inner backing cheek of the +Z removable clamp jaw (hooks the +Z Picatinny dovetail, solid behind counterbores)
  const rightInnerZY = new THREE.Shape([
    new THREE.Vector2(-0.0134, yClampBot + 0.0003),
    new THREE.Vector2(-0.0111, yClampBot + 0.0003),
    new THREE.Vector2(-0.0111, -0.0052),
    new THREE.Vector2(-0.0095, -0.0052),
    new THREE.Vector2(-0.0109, -0.0018),
    new THREE.Vector2(-0.0095, yClampTop - 0.0002),
    new THREE.Vector2(-0.0134, yClampTop - 0.0002),
  ]);
  rightInnerZY.closePath();
  const rightJawInner = extrudeCenteredZ(rightInnerZY, jawLenX - 0.0006, {
    bevel: 0.0003,
    bevelSegments: 1,
    curveSegments: 1,
  });
  rightJawInner.rotateY(Math.PI * 0.5);
  rightJawInner.translate(jawMidX, 0, 0);
  aluParts.push(rightJawInner);

  // Sharp-cornered outer +Z Clamp Jaw Plate with TWO real punched circular counterbores!
  const screwXs = [xClampRear + 0.0062, xClampJawFront - 0.0062]; // [-0.0188, +0.0166]
  const rCounterbore = 0.00415; // 8.3 mm diameter counterbore (~68% of 12.2 mm clamp height)
  const jawPlateShape = createRoundedRectShape(jawLenX, jawH, 0.00045, jawMidX, jawMidY);
  for (const sx of screwXs) {
    const hole = new THREE.Path();
    hole.absarc(sx, jawMidY, rCounterbore, 0, Math.PI * 2, true);
    jawPlateShape.holes.push(hole);
  }
  const outerJawDepth = 0.0020; // Spans z = +0.0132 .. +0.0152
  const outerJawPlate = extrudeCenteredZ(jawPlateShape, outerJawDepth, {
    bevel: 0.0004,
    bevelSegments: 1,
    curveSegments: isHigh ? 4 : 2,
  });
  outerJawPlate.translate(0, 0, 0.0142);
  aluParts.push(outerJawPlate);

  // Stepped Front Rail Lug Shoulder (x = +0.0222 .. +0.0280, Z = ±0.0130, stepped inward behind front of clamp bar)
  const frontLugLen = xNoseFront - 0.0222;
  const frontLugZY = new THREE.Shape([
    new THREE.Vector2(-zFlat, yClampBot),
    new THREE.Vector2(zFlat, yClampBot),
    new THREE.Vector2(zFlat, yClampTop - 0.0003),
    new THREE.Vector2(0.0095, yClampTop - 0.0003),
    new THREE.Vector2(0.0109, -0.0018),
    new THREE.Vector2(0.0095, -0.0052),
    new THREE.Vector2(-0.0095, -0.0052),
    new THREE.Vector2(-0.0109, -0.0018),
    new THREE.Vector2(-0.0095, yClampTop - 0.0003),
    new THREE.Vector2(-zFlat, yClampTop - 0.0003),
  ]);
  frontLugZY.closePath();
  const frontRailLug = extrudeCenteredZ(frontLugZY, frontLugLen, {
    bevel: 0.00045,
    bevelSegments: 1,
    curveSegments: 1,
  });
  frontRailLug.rotateY(Math.PI * 0.5);
  frontRailLug.translate((0.0222 + xNoseFront) * 0.5, 0, 0);
  aluParts.push(frontRailLug);

  // Two Picatinny Recoil Cross-Bolt Lugs sitting inside rail slots around screw axes (eliminates any slot light leak)
  for (const sx of screwXs) {
    const recoilKey = ensureCleanGeometry(new THREE.BoxGeometry(0.0038, 0.0032, 0.0196));
    recoilKey.translate(sx, -0.0038, 0);
    aluParts.push(recoilKey);
  }

  // 1B. Two Large Flush Circular Torx/Hex Screw Heads inside Dark Annular Counterbores (+Z) + Blind Tips (-Z)
  const rScrewHead = 0.00348; // 6.96 mm wide flat head -> crisp 0.67 mm dark annular ring inside 8.30 mm counterbore!
  const rSocket = 0.00122;    // Crisp dark central drive socket (~2.44 mm diameter)
  const screwSegs = isHigh ? 18 : 10;

  for (const sx of screwXs) {
    // Dark matte floor lining the counterbore & central Torx/hex socket so both read dark and crisp in PBR
    const darkLiner = ensureCleanGeometry(new THREE.CylinderGeometry(rCounterbore - 0.00004, rCounterbore - 0.00004, 0.0005, screwSegs));
    darkLiner.rotateX(Math.PI * 0.5);
    darkLiner.translate(sx, jawMidY, 0.01355);
    darkParts.push(darkLiner);

    // Dark recessed central hex/Torx socket plug slightly proud of liner so socket walls cast dark contrast
    const socketPocket = ensureCleanGeometry(new THREE.CylinderGeometry(rSocket + 0.00008, rSocket + 0.00008, 0.0009, 6));
    socketPocket.rotateX(Math.PI * 0.5);
    socketPocket.translate(sx, jawMidY, 0.01405);
    darkParts.push(socketPocket);

    // Flush wide flat annular screw head (front face at z = +0.01502, seated flush inside +0.0152 clamp jaw!)
    const headShape = new THREE.Shape();
    headShape.absarc(0, 0, rScrewHead - 0.00022, 0, Math.PI * 2, false);
    const socketHole = new THREE.Path();
    for (let k = 0; k < 6; k++) {
      // 6-sided hex socket (CW winding for hole)
      const ang = -(k / 6) * Math.PI * 2;
      const hx = Math.cos(ang) * rSocket;
      const hy = Math.sin(ang) * rSocket;
      if (k === 0) socketHole.moveTo(hx, hy);
      else socketHole.lineTo(hx, hy);
    }
    socketHole.closePath();
    headShape.holes.push(socketHole);

    const screwHead = extrudeCenteredZ(headShape, 0.00135, {
      bevel: 0.00022,
      bevelSegments: 1,
      curveSegments: isHigh ? 4 : 2,
    });
    screwHead.translate(sx, jawMidY, 0.01435);
    exposedParts.push(screwHead);

    if (isHigh) {
      // Subtle threaded screw-end insert flush on -Z jaw face for left-side view authenticity
      const tip = ensureCleanGeometry(new THREE.CylinderGeometry(0.0021, 0.0021, 0.0006, 12));
      tip.rotateX(Math.PI * 0.5);
      tip.translate(sx, jawMidY, zLeftOuter + 0.0001);
      exposedParts.push(tip);
    }
  }

  // ============================================================================
  // 2. CRISP PLANAR TRIANGULAR FRONT NECK GUSSET (anodizedAluminum)
  //    Steps from under the front screw / front rail lug down-rearward to the
  //    straight front wall of the shaft without any coplanar overlap on Z = ±13 mm!
  // ============================================================================
  aluParts.push(buildPlanarFrontGusset({ xShaft, rTop, zFlat, yClampBot, xNoseFront }));

  // ============================================================================
  // 3. STRAIGHT LATHE-TURNED SHAFT WITH FLAT MILLED SIDE CHEEKS, 2 INTERRUPTED
  //    CIRCUMFERENTIAL LATHE GROOVES & WATER-TIGHT 35° MITER BASE + 0.8mm BEVEL
  // ============================================================================
  aluParts.push(
    buildMiteredMachinedShaft({
      xShaft,
      rTop,
      rBot,
      zFlat,
      yClampBot,
      rearWallLen,
      tanMiter,
      isHigh,
    })
  );

  buildMergedMeshes(
    {
      anodizedAluminum: aluParts,
      darkPolymer: darkParts,
      exposedMetal: exposedParts,
    },
    materials,
    'ForwardGrip'
  ).forEach((m) => group.add(m));

  return group;
}

/**
 * Builds a watertight, manifold CNC front neck gusset whose ±Z side cheek extension
 * starts right at the forward edge of the shaft's flat milled cheek (xCheekFront) so
 * there is zero coplanar Z-fighting, and breaks along a sharp diagonal crease from
 * under the front screw into a 100% coplanar triangular chamfer facet down to the
 * straight vertical front wall of the shaft.
 */
function buildPlanarFrontGusset({ xShaft, rTop, zFlat, yClampBot, xNoseFront }) {
  // Exact X where the R=15.5mm shaft cylinder transitions to Z = ±13.0mm flat cheek
  const xCheekFront = xShaft + Math.sqrt(Math.max(0, rTop * rTop - zFlat * zFlat)); // -0.0058 + 0.00844 = +0.00264
  const xAnchorIn = xShaft + 0.0025; // Tucked cleanly inside solid shaft interior
  const zAnchorIn = zFlat - 0.0018;  // Strictly inside ±13.0 mm cheek so zero coplanar overlap
  const yTopIn = yClampBot + 0.0008; // Tucked 0.8 mm into clamp block

  // Define the 3 primary vertices of the planar triangular gusset chamfer on +Z:
  //   D: lower-inner corner flush on the Z=+13.0mm flat cheek boundary
  //   B: upper-inner corner right under the front clamp screw at yClampBot
  //   E: lower-front tip meeting the rounded front wall of the shaft
  const Dx = xCheekFront;
  const Dy = -0.0218;
  const Dz = zFlat;

  const Bx = 0.0150;
  const By = yClampBot;
  const Bz = zFlat;

  const Ex = xShaft + rTop - 0.00055; // +0.00915 (nests seamlessly into rounded front arc at z = ±3.9mm)
  const Ey = -0.0270;
  const Ez = 0.0039;

  // Solve Cx at (Cy = yClampBot, Cz = 0.0044) so quad (D, E, C, B) is 100.000% coplanar!
  const ux = Ex - Dx, uy = Ey - Dy, uz = Ez - Dz;
  const vx = Bx - Dx, vy = By - Dy, vz = Bz - Dz;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const Cy = yClampBot;
  const Cz = 0.0044;
  const Cx = Math.min(xNoseFront - 0.0002, Dx - (ny * (Cy - Dy) + nz * (Cz - Dz)) / nx);

  // Top internal vertices at yTopIn
  const BTopX = Bx, BTopY = yTopIn, BTopZ = zFlat;
  const CTopX = Cx, CTopY = yTopIn, CTopZ = Cz;

  // Internal shaft-embedded vertices at xAnchorIn (watertight back wall inside shaft/clamp)
  const ATopX = xAnchorIn, ATopY = yTopIn, ATopZ = zAnchorIn;
  const DInX = xAnchorIn, DInY = Dy, DInZ = zAnchorIn;
  const EInX = xAnchorIn, EInY = Ey, EInZ = Ez;

  const positions = [];
  const pushTri = (p1, p2, p3) => {
    positions.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
  };
  const pushQuad = (p1, p2, p3, p4) => {
    pushTri(p1, p2, p3);
    pushTri(p1, p3, p4);
  };

  for (const s of [1, -1]) {
    const pATop = [ATopX, ATopY, s * ATopZ];
    const pDIn = [DInX, DInY, s * DInZ];
    const pEIn = [EInX, EInY, s * Ez];
    const pAEdge = [Dx, yTopIn, s * zFlat];
    const pD = [Dx, Dy, s * Dz];
    const pB = [Bx, By, s * Bz];
    const pBTop = [BTopX, BTopY, s * BTopZ];
    const pC = [Cx, Cy, s * Cz];
    const pCTop = [CTopX, CTopY, s * CTopZ];
    const pE = [Ex, Ey, s * Ez];

    // Outward-facing CCW winding for s = +1, flipped for s = -1
    const q = (a, b, c, d) => (s > 0 ? pushQuad(a, b, c, d) : pushQuad(d, c, b, a));

    // 1. Flat Z = ±13.0mm cheek web (x >= xCheekFront -> zero coplanar overlap with shaft!)
    q(pAEdge, pD, pB, pBTop);
    // Internal step into shaft behind xCheekFront
    q(pATop, pDIn, pD, pAEdge);
    // 2. Exact coplanar triangular/trapezoidal front gusset chamfer facet!
    q(pD, pE, pC, pB);
    q(pB, pC, pCTop, pBTop);
    // Bottom tuck into shaft interior
    q(pDIn, pEIn, pE, pD);
  }

  // Front angled spine bridging -Z to +Z (outward normal (+X, -Y, 0))
  pushQuad([Cx, Cy, Cz], [Ex, Ey, Ez], [Ex, Ey, -Ez], [Cx, Cy, -Cz]);
  pushQuad([CTopX, CTopY, CTopZ], [Cx, Cy, Cz], [Cx, Cy, -Cz], [CTopX, CTopY, -CTopZ]);
  // Bottom internal closure inside shaft (outward normal -Y)
  pushQuad([Ex, Ey, Ez], [EInX, EInY, Ez], [EInX, EInY, -Ez], [Ex, Ey, -Ez]);
  // Top internal cap inside clamp
  pushQuad([ATopX, ATopY, -ATopZ], [ATopX, ATopY, ATopZ], [Dx, yTopIn, zFlat], [Dx, yTopIn, -zFlat]);
  pushQuad([Dx, yTopIn, -zFlat], [Dx, yTopIn, zFlat], [BTopX, BTopY, BTopZ], [BTopX, BTopY, -BTopZ]);
  pushQuad([BTopX, BTopY, -BTopZ], [BTopX, BTopY, BTopZ], [CTopX, CTopY, CTopZ], [CTopX, CTopY, -CTopZ]);
  // Rear internal closure inside shaft
  pushQuad([ATopX, ATopY, ATopZ], [ATopX, ATopY, -ATopZ], [DInX, DInY, -DInZ], [DInX, DInY, DInZ]);
  pushQuad([DInX, DInY, DInZ], [DInX, DInY, -DInZ], [EInX, EInY, -Ez], [EInX, EInY, Ez]);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const clean = computeAngleWeightedNormals(geom, 24);
  applyTriplanarBoxUVs(clean, 5.0);
  return clean;
}

/**
 * Builds the straight vertical lathe-turned shaft (R ≈ 15.5 mm) straddle-milled flat at Z = ±13.0 mm,
 * featuring 2 horizontal lathe grooves (~1.2 mm wide, ~0.85 mm deep) that appear on the rounded
 * front/rear arcs and terminate naturally across the flat milled side cheeks, sliced at the bottom
 * by a planar 35° diagonal miter plane with a 0.8 mm perimeter bevel and watertight flat cap.
 */
function buildMiteredMachinedShaft({
  xShaft,
  rTop,
  rBot,
  zFlat,
  yClampBot,
  rearWallLen,
  tanMiter,
  isHigh,
}) {
  const grooveDepth = 0.00085;
  const rGrooveMin = rBot - grooveDepth;

  // Exact critical angles where outer cylinder and deepest groove floor meet Z = ±zFlat
  const thOut = Math.asin(THREE.MathUtils.clamp(zFlat / rBot, 0, 0.98)); // ~58.8°
  const thIn = Math.asin(THREE.MathUtils.clamp(zFlat / rGrooveMin, 0, 0.995)); // ~65.0°

  const arcSegs = isHigh ? 12 : 7;
  const transSegs = isHigh ? 2 : 1;
  const flatSegs = 2;

  const thetas = [];
  const pushSpan = (a0, a1, segs) => {
    for (let s = 0; s < segs; s++) {
      thetas.push(a0 + ((a1 - a0) * s) / segs);
    }
  };
  // Full 360° perimeter starting at -thOut (front-left cheek edge -> front arc -> +Z cheek -> rear arc -> -Z cheek)
  pushSpan(-thOut, thOut, arcSegs);                         // Rounded front arc (+X)
  pushSpan(thOut, thIn, transSegs);                         // Front-right groove crescent exit
  pushSpan(thIn, Math.PI - thIn, flatSegs);                 // Flat milled +Z side cheek
  pushSpan(Math.PI - thIn, Math.PI - thOut, transSegs);     // Rear-right groove crescent exit
  pushSpan(Math.PI - thOut, Math.PI + thOut, arcSegs);      // Rounded rear arc (-X)
  pushSpan(Math.PI + thOut, Math.PI + thIn, transSegs);     // Rear-left groove crescent exit
  pushSpan(Math.PI + thIn, Math.PI * 2 - thIn, flatSegs);   // Flat milled -Z side cheek
  pushSpan(Math.PI * 2 - thIn, Math.PI * 2 - thOut, transSegs); // Front-left groove crescent exit

  const nCols = thetas.length;

  // Helper: evaluate (x, z) on cross-section at given downward distance `d` from yClampBot,
  // radial groove depth `gDepth`, and inward miter-bevel inset `bevelInset`.
  const evalXZ = (theta, dFrac, gDepth, bevelInset = 0) => {
    const rOuter = THREE.MathUtils.lerp(rTop, rBot, dFrac) - bevelInset;
    const r = rOuter - gDepth;
    const zLim = zFlat - bevelInset;
    const ca = Math.cos(theta);
    const sa = Math.sin(theta);
    const xRel = r * ca;
    const z = THREE.MathUtils.clamp(r * sa, -zLim, zLim);
    return [xRel, z];
  };

  // Planar 35.0° bottom miter plane equation: yMiter(xRel)
  const xRearRef = -rBot;
  const yMiter = (xRel) => yClampBot - (rearWallLen + (xRel - xRearRef) * tanMiter);

  // Horizontal lathe stations from top (tucked inside clamp) down through both 1.2 mm lathe grooves:
  // Groove 1 at d = 12.0 mm: exposed on rear arc (cos(theta) < 0), solid on front arc under neck gusset
  // Groove 2 at d = 30.4 mm: wraps both rear and front rounded arcs, interrupted across ±13.0mm flat cheeks!
  const gHalfW = 0.00062; // 1.24 mm total groove width
  const gBev = 0.00020;   // Crisp 45° lathe groove lip chamfer

  const horizStations = [
    { d: -0.0008, g1: 0, g2: 0 }, // Tucked 0.8 mm up inside clamp base (y = -0.0116)
    { d: 0.0000, g1: 0, g2: 0 },
    // Groove 1 (rear rounded arc, d = 12.0 mm)
    { d: 0.0120 - gHalfW, g1: 0, g2: 0 },
    { d: 0.0120 - gHalfW + gBev, g1: grooveDepth, g2: 0 },
    { d: 0.0120 + gHalfW - gBev, g1: grooveDepth, g2: 0 },
    { d: 0.0120 + gHalfW, g1: 0, g2: 0 },
    // Mid land
    { d: 0.0210, g1: 0, g2: 0 },
    // Groove 2 (both front & rear rounded arcs, d = 30.4 mm — strictly above rear miter heel at 34.0 mm!)
    { d: 0.0304 - gHalfW, g1: 0, g2: 0 },
    { d: 0.0304 - gHalfW + gBev, g1: 0, g2: grooveDepth },
    { d: 0.0304 + gHalfW - gBev, g1: 0, g2: grooveDepth },
    { d: 0.0304 + gHalfW, g1: 0, g2: 0 },
  ];

  const rings = []; // Each ring is array of nCols [wx, wy, wz]
  const totalFrontLen = rearWallLen + 2 * rBot * tanMiter; // ~55.3 mm

  for (const st of horizStations) {
    const wy = yClampBot - st.d;
    const dFrac = THREE.MathUtils.clamp(st.d / totalFrontLen, 0, 1);
    const ring = [];
    for (let j = 0; j < nCols; j++) {
      const th = thetas[j];
      const gDepth = (Math.cos(th) < 0 ? st.g1 : 0) + st.g2;
      const [xRel, wz] = evalXZ(th, dFrac, gDepth, 0);
      ring.push([xShaft + xRel, wy, wz]);
    }
    rings.push(ring);
  }

  // Transition smoothly along straight vertical walls from below Groove 2 (d = 31.02 mm)
  // down to the diagonal miter plane's upper bevel edge (0.8 mm perpendicular bevel)!
  const yAfterG2 = yClampBot - (0.0304 + gHalfW);
  const miterBevel = 0.0008;
  const miterBevelYShift = miterBevel * Math.hypot(1, tanMiter); // 0.977 mm vertical offset for 0.80 mm perpendicular chamfer

  // Intermediate straight-wall ring halfway to miter plane so front quads have balanced aspect ratio
  for (const lerpT of isHigh ? [0.5, 1.0] : [1.0]) {
    const ring = [];
    for (let j = 0; j < nCols; j++) {
      const th = thetas[j];
      // Approximate local dFrac along wall
      const xEst = rBot * Math.cos(th);
      const yTarget = yMiter(xEst) + miterBevelYShift;
      const wy = THREE.MathUtils.lerp(yAfterG2, yTarget, lerpT);
      const dLocal = yClampBot - wy;
      const dFrac = THREE.MathUtils.clamp(dLocal / totalFrontLen, 0, 1);
      const [xRel, wz] = evalXZ(th, dFrac, 0, 0);
      const wyExact = lerpT === 1.0 ? yMiter(xRel) + miterBevelYShift : wy;
      ring.push([xShaft + xRel, wyExact, wz]);
    }
    rings.push(ring);
  }

  // Final bottom bevel ring lying 100.000% ON the flat 35.0° miter plane (inset 0.8 mm inward)!
  const miterInnerRing = [];
  for (let j = 0; j < nCols; j++) {
    const th = thetas[j];
    const xEst = (rBot - miterBevel) * Math.cos(th);
    const dLocal = yClampBot - yMiter(xEst);
    const dFrac = THREE.MathUtils.clamp(dLocal / totalFrontLen, 0, 1);
    const [xRel, wz] = evalXZ(th, dFrac, 0, miterBevel);
    miterInnerRing.push([xShaft + xRel, yMiter(xRel), wz]);
  }
  rings.push(miterInnerRing);

  // Stitch quad strips + watertight top & bottom planar caps
  const positions = [];
  const pushTri = (a, b, c) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  for (let r = 0; r < rings.length - 1; r++) {
    const r0 = rings[r];
    const r1 = rings[r + 1];
    for (let j = 0; j < nCols; j++) {
      const jNext = (j + 1) % nCols;
      pushTri(r0[j], r0[jNext], r1[jNext]);
      pushTri(r0[j], r1[jNext], r1[j]);
    }
  }

  // Watertight top cap (inside clamp, normal +Y)
  const topCenter = [xShaft, rings[0][0][1], 0];
  for (let j = 0; j < nCols; j++) {
    const jNext = (j + 1) % nCols;
    pushTri(topCenter, rings[0][jNext], rings[0][j]);
  }

  // Watertight planar 35.0° bottom miter cap (all vertices satisfy y = yMiter(xRel) -> exact flat plane normal (-sin35, -cos35, 0)!)
  const botCenter = [xShaft, yMiter(0), 0];
  const botRing = rings[rings.length - 1];
  for (let j = 0; j < nCols; j++) {
    const jNext = (j + 1) % nCols;
    pushTri(botCenter, botRing[j], botRing[jNext]);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  // creaseDeg = 22° keeps 8°–14° cylinder arcs silky smooth while splitting the ~32° flat-milled cheek crease,
  // ~65° lathe groove lips, and ~45° bottom miter bevel razor-sharp!
  const clean = computeAngleWeightedNormals(geom, 22);
  applyTriplanarBoxUVs(clean, 5.0);
  return clean;
}
