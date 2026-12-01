import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createFilletedPolygonShape,
  extrudeCenteredZ,
  createBeveledBox,
  createLatheAlongX,
  ensureCleanGeometry,
  applyTriplanarBoxUVs,
  buildMergedMeshes,
} from '../utils/geometryHelpers.js';

/**
 * Strips any zero-area degenerate triangles (such as LatheGeometry r=0 poles) before normal computation.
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
 * Builds a circular slotted flathead screw with a real physical 3D recessed screwdriver channel
 * across its face (two closed 2D D-segment extrusions with real inner slot walls), oriented along +Z.
 */
function createTrueSlottedScrew(radius = 0.0050, height = 0.0020, slotHalfGap = 0.00075, arcSegs = 10) {
  const parts = [];
  const bevel = 0.00025;
  const rIn = radius - bevel;
  const gHalf = slotHalfGap + bevel;
  const dAngle = Math.asin(Math.min(0.55, gHalf / rIn));

  for (const sign of [1, -1]) {
    const aStart = sign > 0 ? dAngle : Math.PI + dAngle;
    const aEnd = sign > 0 ? Math.PI - dAngle : Math.PI * 2 - dAngle;
    const pts = [];
    for (let i = 0; i <= arcSegs; i++) {
      const a = aStart + ((aEnd - aStart) * i) / arcSegs;
      pts.push(new THREE.Vector2(Math.cos(a) * rIn, Math.sin(a) * rIn));
    }
    const dShape = new THREE.Shape(pts);
    dShape.closePath();
    const halfCrown = cleanNonDegenerate(
      extrudeCenteredZ(dShape, height, { bevel, bevelSegments: 1, curveSegments: 1 }),
      36
    );
    halfCrown.translate(0, 0, height * 0.5);
    parts.push(halfCrown);
  }

  const merged = mergeGeometries(parts, false);
  applyTriplanarBoxUVs(merged, 10.0);
  return merged;
}

/**
 * Builds the Zenitco Perst-4 ("Перст-4") compact dual-laser upper accessory (`v2` exact dimensions & crisp creases):
 *   - Exact `v2` envelope (`startX: 0.008..0.112`, `bottomY: 0.049`, `topY: 0.088`) & crisp hard-surface shading
 *   - Closed watertight lathe end-caps so 100% of solid meshes have strictly positive signed volumes
 *   - Crisp-edged 3D top controls (recessed ribbed fire pad + CNC bezel, rotary mode switch, LED bezel) on the `v2` top deck
 */
export function buildUpperAccessory(config, materials, { pass = 5, detailLevel = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'UpperAccessory';
  const uc = config.upperAccessory;
  group.position.set(...uc.pivot);

  const px = uc.pivot[0]; // 0.058
  const py = uc.pivot[1]; // 0.048
  const xRear = uc.startX + 0.004 - px; // -0.046 (exact `v2` clean ~4 mm gap ahead of EOTech battery cap!)
  const xFront = uc.endX - px;          // +0.054
  const len = xFront - xRear;           // 0.100
  const h = uc.topY - uc.bottomY;       // 0.039 (local Y: +0.001..+0.040)
  const cx = (xRear + xFront) * 0.5;    // +0.004
  const cy = (uc.topY + uc.bottomY) * 0.5 - py; // +0.0205

  if (pass <= 2) {
    const box = ensureCleanGeometry(new THREE.BoxGeometry(len, h, uc.widthZ));
    box.translate(cx, cy, 0);
    const dial = cleanNonDegenerate(new THREE.CylinderGeometry(uc.dialRadius, uc.dialRadius, 0.008, 14), 44);
    dial.rotateX(Math.PI * 0.5);
    dial.translate(xFront - 0.018, cy + 0.002, uc.widthZ * 0.5 + 0.003);
    buildMergedMeshes({ anodizedAluminum: [box], darkPolymer: [dial] }, materials, 'UpperAccessory').forEach((m) =>
      group.add(m)
    );
    return group;
  }

  const isHigh = detailLevel === 'high';
  const aluParts = [];
  const polyParts = [];
  const steelParts = [];
  const exposedParts = [];
  const glassParts = [];
  const hw = uc.widthZ * 0.5; // 0.0225

  // ============================================================================
  // 1. STEPPED LOWER PICATINNY RAIL CLAMP BASE & MAIN CNC ALUMINUM CHASSIS (`v2`)
  // ============================================================================
  const railClampBase = cleanNonDegenerate(
    createBeveledBox(len - 0.003, 0.0088, 0.033, 0.0010, {
      cx: cx - 0.0005,
      cy: 0.0022,
      cz: 0,
    }),
    34
  );
  aluParts.push(railClampBase);

  const hwCore = hw - 0.0013; // 0.0212
  const bodyH = h - 0.0045;   // 0.0345
  const bodyCy = 0.0227;
  const yTopDeck = bodyCy + bodyH * 0.5; // 0.03995 (`topY = 0.088`)
  const bMain = 0.0018;
  const hwIn = hwCore - bMain;           // 0.0194
  const hhIn = bodyH * 0.5 - bMain;      // 0.01545
  const crossPts = [
    [-hwIn + 0.0022, -hhIn, 0.0012],
    [hwIn - 0.0022, -hhIn, 0.0012],
    [hwIn, -hhIn + 0.0036, 0.0016],
    [hwIn, hhIn - 0.0050, 0.0020],
    [hwIn - 0.0048, hhIn, 0.0020],
    [-(hwIn - 0.0048), hhIn, 0.0020],
    [-hwIn, hhIn - 0.0050, 0.0020],
    [-hwIn, -hhIn + 0.0036, 0.0016],
  ];
  const mainBody = cleanNonDegenerate(
    extrudeCenteredZ(
      createFilletedPolygonShape(crossPts, 0.0016, isHigh ? 2 : 1),
      len - 0.010,
      { bevel: bMain, bevelSegments: 1, curveSegments: 1 }
    ),
    36
  );
  mainBody.rotateY(Math.PI * 0.5);
  mainBody.translate(cx - 0.003, bodyCy, 0);
  aluParts.push(mainBody);

  // Rear saddle lug behind LED & fire pad (leaves top deck open for crisp 3D controls!)
  const topLug = ensureCleanGeometry(new THREE.BoxGeometry(0.0050, 0.0024, 0.026), 34);
  topLug.translate(xRear + 0.0055, yTopDeck + 0.0006, 0);
  aluParts.push(topLug);

  // ============================================================================
  // 2. SCULPTED `+Z` CNC CHEEK (`v2` exact positions & crisp 36-deg hard-surface creases)
  // ============================================================================
  const screwX = -0.0135;
  const screwY = 0.0122;

  const bPlate = 0.0006;
  const specPlatePts = [
    [xRear + 0.0018, 0.0082, 0.0016],
    [screwX - 0.0078, 0.0082, 0.0012],
    [screwX - 0.0062, screwY + 0.0050, 0.0016],
    [screwX, screwY + 0.0074, 0.0020],
    [screwX + 0.0062, screwY + 0.0050, 0.0016],
    [screwX + 0.0078, 0.0082, 0.0012],
    [-0.0005, 0.0082, 0.0015],
    [-0.0005, 0.0366, 0.0018],
    [xRear + 0.0018, 0.0366, 0.0018],
  ];
  const rearSpecPlate = cleanNonDegenerate(
    extrudeCenteredZ(
      createFilletedPolygonShape(specPlatePts, 0.0014, 1),
      0.0030,
      { bevel: bPlate, bevelSegments: 1, curveSegments: 1 }
    ),
    36
  );
  const zSpecFace = hwCore + 0.0026;
  rearSpecPlate.translate(0, 0, zSpecFace - 0.0015);
  aluParts.push(rearSpecPlate);

  const screwBossOuter = cleanNonDegenerate(
    new THREE.CylinderGeometry(0.0068, 0.0074, 0.0028, isHigh ? 16 : 10),
    44
  );
  screwBossOuter.rotateX(Math.PI * 0.5);
  screwBossOuter.translate(screwX, screwY, hwCore + 0.0008);
  aluParts.push(screwBossOuter);

  const screwSlotFloor = cleanNonDegenerate(
    new THREE.CylinderGeometry(0.0054, 0.0054, 0.0012, isHigh ? 14 : 8),
    44
  );
  screwSlotFloor.rotateX(Math.PI * 0.5);
  screwSlotFloor.translate(screwX, screwY, hwCore + 0.0017);
  polyParts.push(screwSlotFloor);

  const flatScrew = createTrueSlottedScrew(0.0050, 0.0020, 0.00075, isHigh ? 10 : 6);
  flatScrew.rotateZ(-0.66);
  flatScrew.translate(screwX, screwY, hwCore + 0.0022);
  exposedParts.push(flatScrew);

  // Sunken rectangular middle `EAC` pocket (`v2` exact position)
  const eacCx = 0.0115;
  const eacCy = 0.0232;
  const midFrameShape = createFilletedPolygonShape(
    [
      [eacCx - 0.0116, 0.0084],
      [eacCx + 0.0116, 0.0084],
      [eacCx + 0.0116, 0.0364],
      [eacCx - 0.0116, 0.0364],
    ],
    0.0018,
    1
  );
  const eacHoleShape = createFilletedPolygonShape(
    [
      [eacCx - 0.0084, eacCy - 0.0094],
      [eacCx + 0.0084, eacCy - 0.0094],
      [eacCx + 0.0084, eacCy + 0.0094],
      [eacCx - 0.0084, eacCy + 0.0094],
    ],
    0.0014,
    1
  );
  const eacHolePts = extractUniqueShapePoints(eacHoleShape);
  eacHolePts.reverse();
  const eacHolePath = new THREE.Path(eacHolePts);
  eacHolePath.closePath();
  midFrameShape.holes.push(eacHolePath);

  const midPocketFrame = cleanNonDegenerate(
    extrudeCenteredZ(midFrameShape, 0.0030, {
      bevel: bPlate,
      bevelSegments: 1,
      curveSegments: 1,
    }),
    36
  );
  const zEacFloor = hwCore;
  midPocketFrame.translate(0, 0, zSpecFace - 0.0015);
  aluParts.push(midPocketFrame);

  // ============================================================================
  // 3. CYLINDRICAL FRONT BARREL SWELL & TETHERED RUBBER PLUG (`v2` + closed watertight caps!)
  // ============================================================================
  const barrelSwell = cleanNonDegenerate(
    createLatheAlongX(
      [
        [0.0220, 0.0001],
        [0.0220, 0.0145],
        [0.0248, 0.0172],
        [0.0455, 0.0172],
        [0.0462, 0.0162],
        [0.0476, 0.0162],
        [0.0484, 0.0174],
        [0.0532, 0.0174],
        [0.0548, 0.0156],
        [0.0548, 0.0001],
      ],
      isHigh ? 16 : 10,
      42
    ),
    42
  );
  barrelSwell.translate(0, 0.0232, 0.0042);
  aluParts.push(barrelSwell);

  const frontLowerBlock = cleanNonDegenerate(
    createBeveledBox(0.031, 0.016, uc.widthZ - 0.003, 0.0016, {
      cx: 0.038,
      cy: 0.0135,
      cz: 0,
    }),
    34
  );
  aluParts.push(frontLowerBlock);

  const capX = 0.0358;
  const capY = 0.0238;
  const portHousingCollar = cleanNonDegenerate(
    new THREE.CylinderGeometry(uc.dialRadius + 0.0018, uc.dialRadius + 0.0024, 0.0048, isHigh ? 16 : 10),
    44
  );
  portHousingCollar.rotateX(Math.PI * 0.5);
  portHousingCollar.translate(capX, capY, hwCore + 0.0014);
  aluParts.push(portHousingCollar);

  // Closed watertight circular rubber port plug (`v2` profile + closed rear cap -> positive signed volume!)
  const plugBaseZ = hwCore + 0.0028;
  const rPlug = uc.dialRadius + 0.0003; // 0.0105
  const plugLathePts = [
    new THREE.Vector2(0.0001, 0.0022),
    new THREE.Vector2(rPlug * 0.68, 0.0022),
    new THREE.Vector2(rPlug * 0.74, 0.0036),
    new THREE.Vector2(rPlug * 0.92, 0.0036),
    new THREE.Vector2(rPlug, 0.0026),
    new THREE.Vector2(rPlug * 1.02, 0.0),
    new THREE.Vector2(0.0001, 0.0),
  ];
  const rawPlug = new THREE.LatheGeometry(plugLathePts, isHigh ? 16 : 10);
  rawPlug.rotateX(Math.PI * 0.5);
  const rubberPlug = cleanNonDegenerate(rawPlug, 42);
  rubberPlug.translate(capX, capY, plugBaseZ);
  polyParts.push(rubberPlug);
  const zPlugInnerFace = plugBaseZ + 0.0022;

  const tetherTab = cleanNonDegenerate(createBeveledBox(0.0105, 0.0046, 0.0024, 0.0006), 34);
  tetherTab.rotateZ(-0.68);
  tetherTab.translate(capX - 0.0076, capY + 0.0104, plugBaseZ + 0.0008);
  polyParts.push(tetherTab);

  const rimPinchTab = cleanNonDegenerate(createBeveledBox(0.0036, 0.0042, 0.0022, 0.0005), 34);
  rimPinchTab.rotateZ(0.62);
  rimPinchTab.translate(capX + 0.0096, capY + 0.0068, plugBaseZ + 0.0012);
  polyParts.push(rimPinchTab);

  // ============================================================================
  // 4. REAR-LEFT (`-X`) WIRE LANYARD LOOP EYELET & REMOTE SWITCH PORT (`v2` + closed cap)
  // ============================================================================
  const rearSwitchCap = cleanNonDegenerate(
    createLatheAlongX(
      [
        [xRear - 0.0048, 0.0001],
        [xRear - 0.0048, 0.0046],
        [xRear - 0.0040, 0.0054],
        [xRear - 0.0012, 0.0054],
        [xRear + 0.0010, 0.0060],
        [xRear + 0.0010, 0.0001],
      ],
      isHigh ? 14 : 8,
      42
    ),
    42
  );
  rearSwitchCap.translate(0, 0.0135, 0.0065);
  polyParts.push(rearSwitchCap);

  const lanyardAnchor = ensureCleanGeometry(new THREE.BoxGeometry(0.0042, 0.0052, 0.0045), 34);
  lanyardAnchor.translate(xRear + 0.0005, 0.0235, hwCore - 0.0055);
  aluParts.push(lanyardAnchor);

  const lanyardEyelet = cleanNonDegenerate(
    new THREE.TorusGeometry(0.0031, 0.00088, isHigh ? 6 : 5, isHigh ? 14 : 10),
    55
  );
  lanyardEyelet.rotateY(0.24);
  lanyardEyelet.translate(xRear - 0.0026, 0.0235, hwCore - 0.0055);
  exposedParts.push(lanyardEyelet);

  // ============================================================================
  // 5. CRISP-EDGED 3D TOP CONTROLS ON `v2` TOP DECK (`topY = 0.088` -> `yTopDeck = 0.03995`)
  //    a) Recessed rectangular ribbed fire-button pad + crisp CNC guard bezel
  //    b) 3-position rotary/toggle mode selector switch (`VIS / OFF / IR`)
  //    c) Countersunk status indicator LED bezel & `opticGlass` lens
  //    d) Exact `v2` angled top-front knurled adjustment turret + thin wire bail
  // ============================================================================
  const padCx = -0.0165;
  const padCz = 0.0010;
  const bezelOuter = createFilletedPolygonShape(
    [
      [padCx - 0.0138, padCz - 0.0088],
      [padCx + 0.0138, padCz - 0.0088],
      [padCx + 0.0138, padCz + 0.0088],
      [padCx - 0.0138, padCz + 0.0088],
    ],
    0.0018,
    1
  );
  const bezelInner = createFilletedPolygonShape(
    [
      [padCx - 0.0110, padCz - 0.0062],
      [padCx + 0.0110, padCz - 0.0062],
      [padCx + 0.0110, padCz + 0.0062],
      [padCx - 0.0110, padCz + 0.0062],
    ],
    0.0012,
    1
  );
  const bezelHolePts = extractUniqueShapePoints(bezelInner);
  bezelHolePts.reverse();
  const bezelHolePath = new THREE.Path(bezelHolePts);
  bezelHolePath.closePath();
  bezelOuter.holes.push(bezelHolePath);

  const fireBezel = cleanNonDegenerate(
    extrudeCenteredZ(bezelOuter, 0.0024, { bevel: 0.0004, bevelSegments: 1, curveSegments: 1 }),
    32
  );
  fireBezel.rotateX(Math.PI * 0.5);
  fireBezel.translate(0, yTopDeck + 0.0011, 0);
  steelParts.push(fireBezel);

  const firePadBoot = ensureCleanGeometry(new THREE.BoxGeometry(0.0208, 0.0018, 0.0114), 32);
  firePadBoot.translate(padCx, yTopDeck + 0.0007, padCz);
  polyParts.push(firePadBoot);

  if (isHigh) {
    for (let r = 0; r < 5; r++) {
      const rx = padCx - 0.0072 + r * 0.0036;
      const rib = ensureCleanGeometry(new THREE.BoxGeometry(0.0014, 0.0011, 0.0092), 32);
      rib.translate(rx, yTopDeck + 0.0020, padCz);
      polyParts.push(rib);
    }
  }

  // Rotary / toggle mode selector switch (`X = +0.0055, Z = -0.0068`)
  const selX = 0.0055;
  const selZ = -0.0068;
  const selectorCollar = cleanNonDegenerate(
    new THREE.CylinderGeometry(0.0052, 0.0058, 0.0022, isHigh ? 14 : 8),
    38
  );
  selectorCollar.translate(selX, yTopDeck + 0.0009, selZ);
  steelParts.push(selectorCollar);

  const selectorDial = cleanNonDegenerate(
    new THREE.CylinderGeometry(0.0038, 0.0042, 0.0024, isHigh ? 12 : 8),
    38
  );
  selectorDial.translate(selX, yTopDeck + 0.0022, selZ);
  polyParts.push(selectorDial);

  const selectorLever = ensureCleanGeometry(new THREE.BoxGeometry(0.0086, 0.0020, 0.0028), 32);
  selectorLever.rotateY(0.42);
  selectorLever.translate(selX + 0.0016, yTopDeck + 0.0030, selZ - 0.0007);
  polyParts.push(selectorLever);

  const selectorPivotPin = cleanNonDegenerate(new THREE.CylinderGeometry(0.0015, 0.0015, 0.0013, 8), 48);
  selectorPivotPin.translate(selX, yTopDeck + 0.0038, selZ);
  exposedParts.push(selectorPivotPin);

  if (isHigh) {
    for (const detAng of [-0.55, 0.0, 0.55]) {
      const tick = ensureCleanGeometry(new THREE.BoxGeometry(0.0016, 0.0007, 0.0007), 32);
      tick.rotateY(-detAng);
      tick.translate(selX + Math.cos(detAng) * 0.0062, yTopDeck + 0.0007, selZ + Math.sin(detAng) * 0.0062);
      exposedParts.push(tick);
    }
  }

  // Countersunk rear-top status indicator LED bezel & `opticGlass` lens (`X = -0.0345, Z = -0.0060`)
  const ledX = -0.0345;
  const ledZ = -0.0060;
  const ledBezel = cleanNonDegenerate(new THREE.CylinderGeometry(0.0025, 0.0029, 0.0018, isHigh ? 12 : 8), 38);
  ledBezel.translate(ledX, yTopDeck + 0.0008, ledZ);
  steelParts.push(ledBezel);

  const ledLens = cleanNonDegenerate(new THREE.CylinderGeometry(0.0016, 0.0016, 0.0012, isHigh ? 10 : 6), 44);
  ledLens.translate(ledX, yTopDeck + 0.0015, ledZ);
  glassParts.push(ledLens);

  // Exact `v2` Angled Top-Front Knurled Adjustment Turret + Thin Wire Bail
  const turretX = 0.0265;
  const turretY = 0.0412;
  const turretZ = 0.0015;
  const turretTiltZ = -0.14;

  const turretSaddle = cleanNonDegenerate(
    new THREE.CylinderGeometry(0.0102, 0.0112, 0.0045, isHigh ? 16 : 10),
    42
  );
  turretSaddle.rotateZ(turretTiltZ);
  turretSaddle.translate(turretX, turretY - 0.0022, turretZ);
  aluParts.push(turretSaddle);

  const topTurret = cleanNonDegenerate(
    new THREE.CylinderGeometry(0.0086, 0.0090, 0.0068, isHigh ? 18 : 10),
    42
  );
  topTurret.rotateZ(turretTiltZ);
  topTurret.translate(turretX, turretY + 0.0018, turretZ);
  aluParts.push(topTurret);

  if (isHigh) {
    const knurlCount = 14;
    const knurlProto = ensureCleanGeometry(new THREE.BoxGeometry(0.0010, 0.0052, 0.0012), 32);
    for (let k = 0; k < knurlCount; k++) {
      const a = (Math.PI * 2 * k) / knurlCount;
      const kn = knurlProto.clone();
      kn.rotateY(-a);
      kn.translate(Math.cos(a) * 0.0087, 0.0018, Math.sin(a) * 0.0087);
      kn.rotateZ(turretTiltZ);
      kn.translate(turretX, turretY, turretZ);
      aluParts.push(kn);
    }
    knurlProto.dispose();

    const turretCenterCap = cleanNonDegenerate(new THREE.CylinderGeometry(0.0052, 0.0058, 0.0018, 12), 42);
    turretCenterCap.rotateZ(turretTiltZ);
    turretCenterCap.translate(turretX + 0.0006, turretY + 0.0056, turretZ);
    exposedParts.push(turretCenterCap);

    const bailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(turretX - 0.0058, turretY + 0.0048, turretZ + 0.0045),
      new THREE.Vector3(turretX + 0.0010, turretY + 0.0082, turretZ + 0.0052),
      new THREE.Vector3(turretX + 0.0098, turretY + 0.0068, turretZ + 0.0050),
      new THREE.Vector3(turretX + 0.0155, turretY - 0.0005, turretZ + 0.0068),
      new THREE.Vector3(turretX + 0.0175, turretY - 0.0058, turretZ + 0.0085),
    ]);
    const wireBail = cleanNonDegenerate(new THREE.TubeGeometry(bailCurve, 12, 0.00065, 5, false), 55);
    exposedParts.push(wireBail);
  }

  // ============================================================================
  // 6. EXACT `v2` DUAL FRONT VISIBLE + IR LASER EMITTER BEZELS & TINTED LENSES (`+X`)
  // ============================================================================
  for (const [lz, rBezel] of [[-0.0095, 0.0056], [0.0075, 0.0062]]) {
    const bezel = cleanNonDegenerate(
      new THREE.CylinderGeometry(rBezel * 0.92, rBezel, 0.0042, isHigh ? 14 : 8),
      44
    );
    bezel.rotateZ(-Math.PI * 0.5);
    bezel.translate(xFront + 0.0016, 0.0232, lz);
    steelParts.push(bezel);

    const lens = cleanNonDegenerate(
      new THREE.CylinderGeometry(rBezel * 0.68, rBezel * 0.68, 0.0012, isHigh ? 12 : 8),
      44
    );
    lens.rotateZ(-Math.PI * 0.5);
    lens.translate(xFront + 0.0034, 0.0232, lz);
    glassParts.push(lens);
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
    'UpperAccessory'
  ).forEach((m) => group.add(m));

  // ============================================================================
  // 7. EXACT `v2` MULTI-DEPTH FLUSH DECAL QUADS (`UpperAccessory_Perst4Markings`)
  // ============================================================================
  if (pass >= 4 && materials.decals && materials.decals !== materials.clay) {
    const makeAtlasSubQuad = (w, hQuad, qx, qy, qz, u0, u1, v0, v1) => {
      const g = new THREE.PlaneGeometry(w, hQuad);
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
      }
      g.translate(qx, qy, qz);
      return g.index ? g.toNonIndexed() : g;
    };

    const specQuad = makeAtlasSubQuad(
      0.038,
      0.0142,
      -0.0228,
      0.0272,
      zSpecFace + 0.00025,
      0.512,
      0.720,
      0.580,
      0.710
    );

    const eacQuad = makeAtlasSubQuad(
      0.0132,
      0.0142,
      eacCx,
      eacCy,
      zEacFloor + 0.00035,
      0.748,
      0.832,
      0.598,
      0.672
    );

    const arrowQuad = makeAtlasSubQuad(
      0.0128,
      0.0128,
      capX,
      capY,
      zPlugInnerFace + 0.00025,
      0.863,
      0.948,
      0.595,
      0.680
    );

    const mergedDecals = mergeGeometries([specQuad, eacQuad, arrowQuad], false);
    const p4Mesh = new THREE.Mesh(mergedDecals, materials.decals);
    p4Mesh.name = 'UpperAccessory_Perst4Markings';
    group.add(p4Mesh);
  }

  return group;
}
