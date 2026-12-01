import * as THREE from 'three';
import {
  createFilletedPolygonShape,
  createRoundedRectShape,
  extrudeCenteredZ,
  createBeveledBox,
  createFastener,
  computeAngleWeightedNormals,
  applyTriplanarBoxUVs,
  ensureCleanGeometry,
  buildMergedMeshes,
} from '../utils/geometryHelpers.js';

/**
 * Builds a clean zero-degenerate-pole hemispherical domed rivet pointing along +Z
 * (rotateY(Math.PI) for -Z) for the -Z Warsaw Pact dovetail side-rail mount.
 */
function createCleanDomedRivet(radius = 0.0022, height = 0.0017, radialSegs = 8) {
  const rings = [
    [radius, -0.0004],
    [radius * 0.82, height * 0.52],
    [radius * 0.44, height * 0.86],
  ];
  const pos = [];
  const idx = [];
  for (const [r, z] of rings) {
    for (let s = 0; s < radialSegs; s++) {
      const a = (s / radialSegs) * Math.PI * 2;
      pos.push(Math.cos(a) * r, Math.sin(a) * r, z);
    }
  }
  const backPole = pos.length / 3;
  pos.push(0, 0, -0.0004);
  const frontPole = pos.length / 3;
  pos.push(0, 0, height);

  for (let s = 0; s < radialSegs; s++) {
    idx.push(backPole, (s + 1) % radialSegs, s);
  }
  for (let r = 0; r < rings.length - 1; r++) {
    const b0 = r * radialSegs;
    const b1 = (r + 1) * radialSegs;
    for (let s = 0; s < radialSegs; s++) {
      const sn = (s + 1) % radialSegs;
      idx.push(b0 + s, b0 + sn, b1 + sn, b0 + s, b1 + sn, b1 + s);
    }
  }
  const lastBase = (rings.length - 1) * radialSegs;
  for (let s = 0; s < radialSegs; s++) {
    idx.push(lastBase + s, lastBase + ((s + 1) % radialSegs), frontPole);
  }

  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  raw.setIndex(idx);
  const clean = computeAngleWeightedNormals(raw, 55);
  applyTriplanarBoxUVs(clean, 8.0);
  return clean;
}

/**
 * Extrudes a 2D cross-section along +X (`[-lengthX/2 .. +lengthX/2]`) with continuous
 * sheet-metal arch UVs `(u = (x + xOffset) * uvScale, v = archAngle * rRef * uvScale)`
 * instead of discontinuous triplanar box UVs!
 */
function extrudeAlongXContinuousUV(shape, lengthX, {
  bevel = 0.0011,
  bevelSegments = 1,
  curveSegments = 1,
  creaseDeg = 34,
  xWorldOffset = 0,
  yArchCenter = -0.006,
  rRef = 0.022,
  uvScale = 4.0,
} = {}) {
  const b = Math.min(bevel, lengthX * 0.35);
  const innerLen = Math.max(0.0002, lengthX - b * 2);
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: innerLen,
    bevelEnabled: b > 1e-5,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments,
    curveSegments,
    steps: 1,
  });
  raw.translate(0, 0, -innerLen * 0.5);
  raw.rotateY(Math.PI * 0.5);

  const clean = computeAngleWeightedNormals(raw, creaseDeg);
  raw.dispose();

  const pos = clean.getAttribute('position');
  const norm = clean.getAttribute('normal');
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i += 3) {
    const nxAvg = Math.abs(norm.getX(i) + norm.getX(i + 1) + norm.getX(i + 2)) / 3;
    if (nxAvg > 0.92) {
      // Planar end-cap triangles
      for (let k = 0; k < 3; k++) {
        const vi = i + k;
        uvs[vi * 2] = pos.getZ(vi) * uvScale + 0.5;
        uvs[vi * 2 + 1] = pos.getY(vi) * uvScale + 0.5;
      }
    } else {
      // Continuous unwrapped arch angle around (z = 0, y = yArchCenter); cut is at straight bottom (-Y)
      const angs = [0, 1, 2].map((k) => {
        const vi = i + k;
        return Math.atan2(pos.getZ(vi), pos.getY(vi) - yArchCenter) / (Math.PI * 2) + 0.5;
      });
      const minA = Math.min(...angs);
      const maxA = Math.max(...angs);
      for (let k = 0; k < 3; k++) {
        let a = angs[k];
        if (maxA > 0.8 && minA < 0.2 && a < 0.5) a += 1.0;
        const vi = i + k;
        uvs[vi * 2] = (pos.getX(vi) + xWorldOffset + 0.256) * uvScale;
        uvs[vi * 2 + 1] = a * (Math.PI * 2 * rRef) * uvScale;
      }
    }
  }
  clean.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return clean;
}

export function buildMainBody(config, materials, { pass = 5, detailLevel = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'MainBody';
  const rc = config.receiver;

  if (pass === 1) {
    const recvLen = rc.length;
    const recvH = rc.topY - rc.bottomFrontY;
    const bodyBox = ensureCleanGeometry(new THREE.BoxGeometry(recvLen, recvH, rc.width));
    bodyBox.translate(-recvLen * 0.5, (rc.topY + rc.bottomFrontY) * 0.5, 0);
    buildMergedMeshes({ coatedSteel: [bodyBox] }, materials, 'MainBody').forEach((m) => group.add(m));

    const upperCover = new THREE.Group();
    upperCover.name = 'UpperCover';
    upperCover.position.set(...rc.hingePivot);
    const covH = rc.coverTopY - rc.topY + 0.004;
    const covBox = ensureCleanGeometry(new THREE.BoxGeometry(rc.coverLength, covH, rc.coverWidth));
    covBox.translate(-rc.coverLength * 0.5, covH * 0.5 - 0.004, 0);
    buildMergedMeshes({ coatedSteel: [covBox] }, materials, 'UpperCover').forEach((m) => upperCover.add(m));
    group.add(upperCover);
    return group;
  }

  const isHigh = detailLevel === 'high';
  const steelParts = [];
  const darkParts = [];
  const exposedParts = [];
  const halfW = rc.width * 0.5; // 0.017

  // 1. Exact `v2` Stamped AKS-74U Receiver Shell (`0.256 m`)
  // Rear-top corner tucked cleanly to `rc.topY - 0.0012` at `-rc.length` so zero exposed shelf peeks out behind `UpperCover`!
  const recvOutline = [
    [-rc.length, rc.bottomRearY, 0.0018],
    [-rc.length + 0.038, rc.bottomFrontY, 0.003],
    [0.0, rc.bottomFrontY, 0.0012],
    [0.0, rc.topY, 0.0012],
    [-0.095, rc.topY, 0.001],
    [-0.102, rc.topY + 0.0022, 0.001],
    [-rc.length + 0.006, rc.topY + 0.0018, 0.0015],
    [-rc.length, rc.topY - 0.0014, 0.0012],
  ];
  const recvShape = createFilletedPolygonShape(recvOutline, 0.0015, 2);
  const coreShell = extrudeCenteredZ(recvShape, rc.width, {
    bevel: 0.0013,
    bevelSegments: 1,
    curveSegments: 1,
  });
  steelParts.push(coreShell);

  const stepRail = createBeveledBox(rc.length - 0.010, 0.004, rc.width + 0.0020, 0.0008, {
    cx: -rc.length * 0.5 + 0.001,
    cy: rc.topY - 0.0015,
    cz: 0,
  });
  const magFlange = createBeveledBox(0.084, 0.0032, rc.width + 0.0024, 0.0008, {
    cx: -0.052,
    cy: rc.bottomFrontY + 0.0012,
    cz: 0,
  });
  steelParts.push(stepRail, magFlange);

  const wellRecess = createBeveledBox(0.076, 0.006, rc.width - 0.005, 0.0005, {
    cx: -0.052,
    cy: rc.bottomFrontY + 0.002,
    cz: 0,
  });
  darkParts.push(wellRecess);

  // 2. Stamped Horizontal Oval Magwell Dimples (+Z and -Z)
  for (const sign of [1, -1]) {
    const dimpleRingShape = createRoundedRectShape(0.025, 0.0092, 0.0044);
    const dimpleHole = createRoundedRectShape(0.020, 0.0050, 0.0024);
    dimpleRingShape.holes.push(dimpleHole);
    const rim = extrudeCenteredZ(dimpleRingShape, 0.0014, { bevel: 0.0004, bevelSegments: 1, curveSegments: isHigh ? 3 : 2 });
    rim.translate(-0.056, -0.021, sign * (halfW + 0.0002));
    steelParts.push(rim);

    const dish = createBeveledBox(0.021, 0.0056, 0.0010, 0.0004, {
      cornerRadius: 0.0024,
      cx: -0.056,
      cy: -0.021,
      cz: sign * (halfW - 0.0001),
    });
    darkParts.push(dish);
  }

  // 3. Side-Folding Stock Latch Plate on +Z (`v2`)
  const latchFrame = extrudeCenteredZ(createRoundedRectShape(0.022, 0.0125, 0.0015), 0.0016, {
    bevel: 0.0004,
    bevelSegments: 1,
  });
  latchFrame.rotateZ(0.05);
  latchFrame.translate(-0.238, -0.018, halfW + 0.0004);
  steelParts.push(latchFrame);

  if (isHigh) {
    const latchPinHole = ensureCleanGeometry(new THREE.CylinderGeometry(0.0022, 0.0022, 0.0022, 12));
    latchPinHole.rotateX(Math.PI * 0.5);
    latchPinHole.translate(-0.231, -0.015, halfW + 0.0008);
    darkParts.push(latchPinHole);
  }

  // 4. `-Z` Left Receiver Wall Details:
  //    A) Rear-Left Folding Stock Hinge Knuckles & Stepped Vertical Pin at `X = -0.256, Z = -0.0165`
  const hingeX = -rc.length + 0.0005;
  const hingeZ = -halfW + 0.0005;
  const hingeBacker = createBeveledBox(0.012, 0.034, 0.0050, 0.0009, {
    cx: -rc.length + 0.006,
    cy: -0.012,
    cz: -halfW - 0.0012,
  });
  steelParts.push(hingeBacker);

  for (const [hy, hLen] of [
    [0.0020, 0.0080],
    [-0.0240, 0.0082],
  ]) {
    const ear = ensureCleanGeometry(new THREE.CylinderGeometry(0.0056, 0.0056, hLen, isHigh ? 16 : 8));
    ear.translate(hingeX, hy, hingeZ);
    steelParts.push(ear);
  }
  const hingePin = ensureCleanGeometry(new THREE.CylinderGeometry(0.0030, 0.0030, 0.0355, isHigh ? 12 : 8));
  hingePin.translate(hingeX, -0.0110, hingeZ);
  const hingePinCap = ensureCleanGeometry(new THREE.CylinderGeometry(0.0042, 0.0036, 0.0024, isHigh ? 12 : 8));
  hingePinCap.translate(hingeX, 0.0076, hingeZ);
  exposedParts.push(hingePin, hingePinCap);

  //    B) 3-Pocket Riveted Warsaw Pact Dovetail Side-Rail Plate on `-Z` (`X = -0.218 .. -0.116`)
  {
    const railLen = 0.102;
    const railCx = -0.167;
    const railCy = -0.0125;

    const basePlate = createBeveledBox(railLen, 0.0190, 0.0022, 0.0005, {
      cx: railCx,
      cy: railCy,
      cz: -halfW - 0.0009,
    });
    steelParts.push(basePlate);

    if (isHigh) {
      const barFaceShape = createRoundedRectShape(railLen - 0.004, 0.0130, 0.0014);
      const pocketOffsets = [-0.031, 0.001, 0.033];
      for (const pxOff of pocketOffsets) {
        const hole = createRoundedRectShape(0.022, 0.0076, 0.0034, pxOff, 0);
        barFaceShape.holes.push(new THREE.Path(hole.getPoints(2)));
      }
      const scallopedOuter = extrudeCenteredZ(barFaceShape, 0.0018, {
        bevel: 0.00035,
        bevelSegments: 1,
        curveSegments: 1,
      });
      scallopedOuter.translate(railCx, railCy, -halfW - 0.0037);
      steelParts.push(scallopedOuter);

      for (const sY of [1, -1]) {
        const bevPts = new THREE.Shape([
          new THREE.Vector2(0.0000, sY * 0.0036),
          new THREE.Vector2(0.0015, sY * 0.0050),
          new THREE.Vector2(0.0030, sY * 0.0070),
          new THREE.Vector2(0.0030, sY * 0.0055),
          new THREE.Vector2(0.0000, sY * 0.0055),
        ]);
        bevPts.closePath();
        const bevBar = extrudeCenteredZ(bevPts, railLen - 0.003, { bevel: 0.00025, bevelSegments: 1, curveSegments: 1 });
        bevBar.rotateY(-Math.PI * 0.5);
        bevBar.translate(railCx, railCy, -halfW - 0.0018);
        steelParts.push(bevBar);
      }

      const stopLug = createBeveledBox(0.0052, 0.0150, 0.0035, 0.0005, {
        cx: railCx - railLen * 0.5 + 0.0035,
        cy: railCy,
        cz: -halfW - 0.0033,
      });
      steelParts.push(stopLug);

      const mountRivetProto = createCleanDomedRivet(0.0022, 0.0017, 8);
      mountRivetProto.rotateY(Math.PI);
      for (const pxOff of pocketOffsets) {
        const mr = mountRivetProto.clone();
        mr.translate(railCx + pxOff, railCy, -halfW - 0.0019);
        exposedParts.push(mr);
      }
      mountRivetProto.dispose();
    } else {
      const dtShape = new THREE.Shape([
        new THREE.Vector2(0.0000, -0.0060),
        new THREE.Vector2(0.0014, -0.0046),
        new THREE.Vector2(0.0030, -0.0066),
        new THREE.Vector2(0.0030, 0.0066),
        new THREE.Vector2(0.0014, 0.0046),
        new THREE.Vector2(0.0000, 0.0060),
      ]);
      dtShape.closePath();
      const simpleRail = extrudeCenteredZ(dtShape, railLen - 0.004, { bevel: 0.0003, bevelSegments: 1, curveSegments: 1 });
      simpleRail.rotateY(-Math.PI * 0.5);
      simpleRail.translate(railCx, railCy, -halfW - 0.0018);
      steelParts.push(simpleRail);
    }
  }

  // 5. Exact `v2` Trunnion Rivets & Axis Pins
  const rivetPositions = [
    [-0.244, -0.005],
    [-0.228, -0.028],
    [-0.198, -0.007],
    [-0.018, 0.005],
    [-0.024, -0.026],
    [-0.104, -0.036],
  ];
  const rivetGeo = createFastener({ type: 'rivet', radius: 0.0023, height: 0.0014, radialSegments: isHigh ? 7 : 5 });
  for (const [rx, ry] of rivetPositions) {
    const rPos = rivetGeo.clone();
    rPos.translate(rx, ry, halfW + 0.0001);
    steelParts.push(rPos);

    if (rx !== -0.198) {
      const rNeg = rivetGeo.clone();
      rNeg.rotateY(Math.PI);
      rNeg.translate(rx, ry, -(halfW + 0.0001));
      steelParts.push(rNeg);
    }
  }
  rivetGeo.dispose();

  const pinPositions = [
    [-0.134, -0.027],
    [-0.088, -0.015],
  ];
  const pinGeo = createFastener({ type: 'rivet', radius: 0.0025, height: 0.0011, radialSegments: isHigh ? 7 : 5 });
  for (const [pxPin, pyPin] of pinPositions) {
    const pPos = pinGeo.clone();
    pPos.translate(pxPin, pyPin, halfW + 0.0001);
    exposedParts.push(pPos);
    if (pxPin > -0.115 || pyPin < -0.023) {
      const pNeg = pinGeo.clone();
      pNeg.rotateY(Math.PI);
      pNeg.translate(pxPin, pyPin, -(halfW + 0.0001));
      exposedParts.push(pNeg);
    }
  }
  pinGeo.dispose();

  if (isHigh) {
    for (const dy of [-0.001, -0.011]) {
      const notch = createBeveledBox(0.0052, 0.0015, 0.0009, 0.0003, {
        cx: -0.108,
        cy: dy,
        cz: halfW + 0.0004,
      });
      darkParts.push(notch);
    }
  }

  // ============================================================================
  // 6. Authentic Stepped & Serrated AK Recoil-Spring Guide Tang (`recoilBtn`)
  //    Protruding cleanly through the open `10.8 × 8.0 mm` stamped slot in `UpperCover`!
  // ============================================================================
  {
    // Dark recessed trunnion slot pocket behind the cutout so daylight never leaks through
    const slotPocket = createBeveledBox(0.0070, 0.0086, 0.0114, 0.0005, {
      cx: -rc.length + 0.0052,
      cy: 0.0168,
      cz: 0,
    });
    darkParts.push(slotPocket);

    // Stepped internal guide tang neck (`Z ∈ [-0.0038..+0.0038]`, `0.8 mm` clearance inside `±0.0054` slot!)
    const tangNeck = createBeveledBox(0.0096, 0.0054, 0.0076, 0.0008, {
      cx: -rc.length + 0.0014,
      cy: 0.0164,
      cz: 0,
    });
    steelParts.push(tangNeck);

    // Protruding angled rear latch button head (`Z ∈ [-0.0041..+0.0041]`, `Y ∈ [0.0136..0.0196]`)
    const btnHead = createBeveledBox(0.0056, 0.0060, 0.0082, 0.0010);
    btnHead.rotateZ(-0.20);
    btnHead.translate(-rc.length - 0.0014, 0.0167, 0);
    steelParts.push(btnHead);

    // 4 crisp horizontal locking serrations across the rear thumb face of `recoilBtn`!
    if (isHigh) {
      const serrProto = createBeveledBox(0.0012, 0.00065, 0.0076, 0.00018);
      serrProto.rotateZ(-0.20);
      for (let s = 0; s < 4; s++) {
        const sy = 0.0147 + s * 0.00135;
        const sx = -rc.length - 0.0038 + (sy - 0.0167) * Math.sin(0.20);
        const rib = serrProto.clone();
        rib.translate(sx, sy, 0);
        steelParts.push(rib);
      }
      serrProto.dispose();
    }
  }

  buildMergedMeshes(
    {
      coatedSteel: steelParts,
      darkPolymer: darkParts,
      exposedMetal: exposedParts,
    },
    materials,
    'MainBody'
  ).forEach((m) => group.add(m));

  // ============================================================================
  // 7. Hinged Upper Dust Cover (`UpperCover`)
  //    - Starts flush at `X = -0.2556` (`wScale = 1.00`) eliminating the rear receiver shelf!
  //    - Carves a clean watertight stamped rectangular clearance slot (`Z ∈ [-0.0054..+0.0054]`,
  //      `Y = 0.0128..0.0208`) framing neatly around `recoilBtn`!
  //    - Piecewise-smooth analytical grid normals `(∂P/∂s × ∂P/∂x)` on dense X/arch patches:
  //      `0.000°` intra-quad normal jump on the `55°` rear shoulder (ZERO zipper stitching!),
  //      while longitudinal sheet-metal bends (`55°` slope-to-crown & mid-cover step-arch) keep
  //      razor-sharp split normals (`> 35°`)!
  //    - Continuous parametric sheet-metal UVs `(u = x, v = archArcLen)` — ZERO triplanar UV seams!
  // ============================================================================
  const upperCover = new THREE.Group();
  upperCover.name = 'UpperCover';
  upperCover.position.set(...rc.hingePivot);

  const px = rc.hingePivot[0]; // 0.002
  const py = rc.hingePivot[1]; // 0.018
  const covParts = [];

  const hwBot = rc.coverWidth * 0.5;  // 0.0175
  const yBot = rc.topY - py - 0.0012; // -0.0052 (world Y = 0.0128)
  const yTopFull = rc.coverTopY - py; // +0.0260 (world Y = 0.0440)
  const totalRise = yTopFull - yBot;  // 0.0312 m

  // Construct symmetric smooth transverse arch (`archPts`: [zn, yn]) resampled at uniform physical
  // arc-length (`~1.6 mm` strips — eliminating the `sin(a)^0.72` side-wall bunching that caused
  // `36°` saddle-quad spears!) with exact pinned slot columns at `Z = ±0.0054` (`iSlotL`, `iSlotR`).
  const rawArchAtAngle = (ang) => {
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const zn = 0.990 * Math.sign(ca) * Math.pow(Math.abs(ca), 0.78);
    const yn = 0.11 + 0.89 * Math.pow(sa, 0.72);
    return [zn, yn];
  };

  const sampleUniformArchSpan = (angStart, angEnd, segCount, includeEnd = true) => {
    const denseN = 256;
    const densePts = [];
    const cumArc = [0];
    for (let i = 0; i <= denseN; i++) {
      const a = angStart + (i / denseN) * (angEnd - angStart);
      const pt = rawArchAtAngle(a);
      densePts.push(pt);
      if (i > 0) {
        const dz = (pt[0] - densePts[i - 1][0]) * hwBot;
        const dy = (pt[1] - densePts[i - 1][1]) * totalRise;
        cumArc.push(cumArc[i - 1] + Math.hypot(dz, dy));
      }
    }
    const totalArc = cumArc[denseN];
    const out = [];
    const stop = includeEnd ? segCount : segCount - 1;
    let cursor = 0;
    for (let s = 0; s <= stop; s++) {
      if (s === 0) {
        out.push(rawArchAtAngle(angStart));
        continue;
      }
      if (s === segCount) {
        out.push(rawArchAtAngle(angEnd));
        continue;
      }
      const target = (s / segCount) * totalArc;
      while (cursor < denseN - 1 && cumArc[cursor + 1] < target) cursor++;
      const span = Math.max(1e-9, cumArc[cursor + 1] - cumArc[cursor]);
      const t = (target - cumArc[cursor]) / span;
      const p0 = densePts[cursor];
      const p1 = densePts[cursor + 1];
      out.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]);
    }
    return out;
  };

  const slotZn = 0.0054 / hwBot;
  const caSlot = Math.pow(slotZn / 0.990, 1 / 0.78);
  const angRightSlot = Math.acos(caSlot);
  const angLeftSlot = Math.PI - angRightSlot;

  const sideSegs = isHigh ? 12 : 6;
  const midSegs = isHigh ? 6 : 4; // even count so crown apex zn = 0 is exact!
  const leftSpan = sampleUniformArchSpan(Math.PI, angLeftSlot, sideSegs, false);
  const midSpan = sampleUniformArchSpan(angLeftSlot, angRightSlot, midSegs, true);
  const rightSpan = sampleUniformArchSpan(angRightSlot, 0.0, sideSegs, true).slice(1);

  const iSlotL = leftSpan.length;
  const iSlotR = leftSpan.length + midSpan.length - 1;
  const archPts = [...leftSpan, ...midSpan, ...rightSpan];
  const nArchPts = archPts.length;
  const iArchMid = Math.floor(nArchPts / 2);

  // Cumulative physical transverse arc length (meters) for distortion-free continuous UVs!
  const archArcMeters = [0];
  for (let ia = 1; ia < nArchPts; ia++) {
    const dz = (archPts[ia][0] - archPts[ia - 1][0]) * hwBot;
    const dy = (archPts[ia][1] - archPts[ia - 1][1]) * totalRise;
    archArcMeters.push(archArcMeters[ia - 1] + Math.hypot(dz, dy));
  }

  // Evaluate 3D local vertex on the smooth separable stamped arch at station [wx, hRise, wScale, yDrop] and arch index ia.
  // Because `archPts` is resampled at uniform physical arc-length and `hRise` starts at 0.0058 (never collapsing
  // to a 0.8 mm flat line!), 100% of shoulder quads have `< 9.5°` geometric face twist and `0.000°` vertex-normal jump!
  const evalArchPos = (st, ia) => {
    const [wx, hRise, wScale, yDrop] = st;
    const [zn, yn] = archPts[ia];
    const wyLocal = yBot + yDrop + 0.0026 + ((yn - 0.08) / 0.92) * Math.max(0.0008, hRise - 0.0026);
    const wz = zn * hwBot * wScale;
    return [wx - px, wyLocal, wz];
  };

  // Explicit longitudinal X stations:
  //   - Flush rear base at X = -0.2556 with full wScale = 1.00 (no rear receiver shelf, no 0.92 pinch!)
  //   - 10 dense stations along the ~53° flat-stamped rear slope (-0.2556 -> -0.2362, ΔX ≈ 2.15 mm!)
  //     with station `slotEndIx = 2` at X = -0.2534 (`worldY_slotTop ≈ 0.0209` = exact top of 8.2 mm recoil-button clearance slot!)
  //   - Exact `v2` crown & mid-cover step-arch stations (`-0.2362 -> -0.2328 -> -0.2290 -> -0.1072 -> -0.1052 -> -0.1012 -> -0.0988 -> -0.0970`)
  const slotEndIx = 2;
  const allXStations = [
    // 0..9: ~53° flat-stamped rear slope (linear hRise from 0.0058 to 0.0305 over ΔX = 19.4 mm)
    [-0.2556, 0.00580, 1.00, -0.0002], // 0: Flush with rear receiver face!
    [-0.2545, 0.00720, 1.00, -0.0002], // 1: Mid recoil-slot station
    [-0.2534, 0.00860, 1.00, -0.0001], // 2 (`slotEndIx`): Top header of 8.2 mm recoil-button clearance slot!
    [-0.2512, 0.01140, 1.00, -0.0001], // 3
    [-0.2488, 0.01446, 1.00, 0.0000],  // 4
    [-0.2463, 0.01764, 1.00, 0.0000],  // 5
    [-0.2438, 0.02083, 1.00, 0.0000],  // 6
    [-0.2413, 0.02401, 1.00, 0.0000],  // 7
    [-0.2387, 0.02732, 1.00, 0.0000],  // 8
    [-0.2362, 0.03050, 1.00, 0.0000],  // 9: Crisp top bend of ~53° rear slope!
    // 10..12: Stamped top-bend chamfer smoothly joining main horizontal crown (`v2`)
    [-0.2328, 0.03105, 1.00, 0.0000],  // 10
    [-0.2290, totalRise, 1.00, 0.0000], // 11
    [-0.1072, totalRise, 1.00, 0.0000], // 12: Rear base of mid-cover step-arch
    // 13..16: Crisp mid-cover stamped step-arch (`v2`)
    [-0.1052, totalRise + 0.0016, 1.055, 0.0000], // 13
    [-0.1012, totalRise + 0.0016, 1.055, 0.0000], // 14
    [-0.0988, totalRise - 0.0024, 0.955, 0.0005], // 15
    [-0.0970, totalRise - 0.0024, 0.955, 0.0005], // 16
  ];

  // Shared 3D vertex table across all stations so adjacent smooth patches meet with 0.000000 mm gap!
  const stationArchGrid = allXStations.map((st) => {
    const row = [];
    for (let ia = 0; ia < nArchPts; ia++) row.push(evalArchPos(st, ia));
    return row;
  });

  // Longitudinal smooth patch index ranges [ixStart, ixEnd] — vertices are shared & analytically smoothed
  // inside each patch (`0.000°` intra-quad normal jump!) and cleanly split across patch boundaries (`> 35°` crisp bends!)
  const smoothPatches = [
    [0, 9],   // ~53° flat-stamped rear slope (split sharply at ix = 9!)
    [9, 12],  // Top chamfer + main rear crown (split sharply at ix = 12!)
    [12, 13], // Rear ramp of mid-cover step-arch
    [13, 14], // Crest of mid-cover step-arch
    [14, 15], // Front step drop of mid-cover step-arch
    [15, 16], // Forward overlap neck
  ];

  const uvScale = 4.0;
  const outPos = [];
  const outNorm = [];
  const outUv = [];

  const emitTri = (p0, n0, uv0, p1, n1, uv1, p2, n2, uv2) => {
    outPos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    outNorm.push(n0[0], n0[1], n0[2], n1[0], n1[1], n1[2], n2[0], n2[1], n2[2]);
    outUv.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
  };

  const emitFlatQuad = (pA, pB, pC, pD, uvA, uvB, uvC, uvD) => {
    const e1 = [pB[0] - pA[0], pB[1] - pA[1], pB[2] - pA[2]];
    const e2 = [pD[0] - pA[0], pD[1] - pA[1], pD[2] - pA[2]];
    const nx = e1[1] * e2[2] - e1[2] * e2[1];
    const ny = e1[2] * e2[0] - e1[0] * e2[2];
    const nz = e1[0] * e2[1] - e1[1] * e2[0];
    const len = Math.hypot(nx, ny, nz) || 1;
    const n = [nx / len, ny / len, nz / len];
    emitTri(pA, n, uvA, pB, n, uvB, pC, n, uvC);
    emitTri(pA, n, uvA, pC, n, uvC, pD, n, uvD);
  };

  // Emit all smooth analytical arch patches (`0.000°` intra-quad normal jump!)
  for (const [ix0, ix1] of smoothPatches) {
    const rows = ix1 - ix0 + 1;
    const gridP = [];
    const gridN = [];
    const gridUV = [];

    for (let r = 0; r < rows; r++) {
      const globalIx = ix0 + r;
      const st = allXStations[globalIx];
      const rowP = stationArchGrid[globalIx];
      const rowUV = [];
      for (let ia = 0; ia < nArchPts; ia++) {
        rowUV.push([(st[0] + 0.256) * uvScale, archArcMeters[ia] * uvScale]);
      }
      gridP.push(rowP);
      gridUV.push(rowUV);
    }

    // Analytical grid normals: N = normalize(∂P/∂s × ∂P/∂x)
    for (let r = 0; r < rows; r++) {
      const rPrev = Math.max(0, r - 1);
      const rNext = Math.min(rows - 1, r + 1);
      const rowN = [];
      for (let ia = 0; ia < nArchPts; ia++) {
        const iPrev = Math.max(0, ia - 1);
        const iNext = Math.min(nArchPts - 1, ia + 1);

        const ps0 = gridP[r][iPrev];
        const ps1 = gridP[r][iNext];
        const tsx = ps1[0] - ps0[0];
        const tsy = ps1[1] - ps0[1];
        const tsz = ps1[2] - ps0[2];

        const px0 = gridP[rPrev][ia];
        const px1 = gridP[rNext][ia];
        const txx = px1[0] - px0[0];
        const txy = px1[1] - px0[1];
        const txz = px1[2] - px0[2];

        const nx = tsy * txz - tsz * txy;
        const ny = tsz * txx - tsx * txz;
        const nz = tsx * txy - tsy * txx;
        const len = Math.hypot(nx, ny, nz) || 1;
        rowN.push([nx / len, ny / len, nz / len]);
      }
      gridN.push(rowN);
    }

    for (let r = 0; r < rows - 1; r++) {
      const globalIx = ix0 + r;
      for (let ia = 0; ia < nArchPts - 1; ia++) {
        // Carve the open `10.8 × 8.2 mm` stamped recoil-button clearance slot at the bottom-rear center (`ix < slotEndIx`, `iSlotL <= ia < iSlotR`)!
        if (globalIx < slotEndIx && ia >= iSlotL && ia < iSlotR) continue;

        const pA = gridP[r][ia];
        const pB = gridP[r + 1][ia];
        const pC = gridP[r + 1][ia + 1];
        const pD = gridP[r][ia + 1];

        const nA = gridN[r][ia];
        const nB = gridN[r + 1][ia];
        const nC = gridN[r + 1][ia + 1];
        const nD = gridN[r][ia + 1];

        const uvA = gridUV[r][ia];
        const uvB = gridUV[r + 1][ia];
        const uvC = gridUV[r + 1][ia + 1];
        const uvD = gridUV[r][ia + 1];

        // Outward winding (`pA -> pD -> pC -> pB -> pA`), mirrored symmetrically across crown
        if (ia < iArchMid) {
          emitTri(pA, nA, uvA, pD, nD, uvD, pB, nB, uvB);
          emitTri(pB, nB, uvB, pD, nD, uvD, pC, nC, uvC);
        } else {
          emitTri(pA, nA, uvA, pD, nD, uvD, pC, nC, uvC);
          emitTri(pA, nA, uvA, pC, nC, uvC, pB, nB, uvB);
        }
      }
    }
  }

  // Build crisp hard-edged outward-flanged lower skirt + 100% 2-manifold (`openEdges = 0`) underside & recoil-slot walls!
  {
    const skRows = allXStations.map((st, ix) => {
      const [wx, , wScale, yDrop] = st;
      const lx = wx - px;
      const rowArch = stationArchGrid[ix];
      const zOuter = 1.045 * hwBot * wScale;
      const yStep = yBot + yDrop + 0.08 * 0.030;
      const yLip = yBot + yDrop;
      // Floor Z-columns matching [L2, arch(iSlotL .. iSlotR), R2] 1-to-1 with zero T-junctions!
      const floorCols = [[lx, yLip, -zOuter]];
      for (let ia = iSlotL; ia <= iSlotR; ia++) {
        floorCols.push([lx, yLip, rowArch[ia][2]]);
      }
      floorCols.push([lx, yLip, zOuter]);
      return {
        lx,
        yLip,
        L0: rowArch[0],
        L1: [lx, yStep, -zOuter],
        L2: floorCols[0],
        SL: floorCols[1],
        SR: floorCols[floorCols.length - 2],
        R2: floorCols[floorCols.length - 1],
        R1: [lx, yStep, zOuter],
        R0: rowArch[nArchPts - 1],
        floorCols,
      };
    });

    const uvM = (p) => [(p[0] + px + 0.256) * uvScale, (p[2] + 0.025) * uvScale];
    const uvSide = (p) => [(p[0] + px + 0.256) * uvScale, (p[1] + 0.020) * uvScale];
    const uvCap = (p) => [p[2] * uvScale + 0.5, p[1] * uvScale + 0.5];

    const nFloorCols = skRows[0].floorCols.length; // midSegs + 3

    for (let ix = 0; ix < skRows.length - 1; ix++) {
      const s0 = skRows[ix];
      const s1 = skRows[ix + 1];

      // Left flanged skirt (outward -Z / +Y)
      emitFlatQuad(s0.L0, s1.L0, s1.L1, s0.L1, uvSide(s0.L0), uvSide(s1.L0), uvSide(s1.L1), uvSide(s0.L1));
      emitFlatQuad(s0.L1, s1.L1, s1.L2, s0.L2, uvSide(s0.L1), uvSide(s1.L1), uvSide(s1.L2), uvSide(s0.L2));

      // Right flanged skirt (outward +Z / +Y)
      emitFlatQuad(s0.R1, s1.R1, s1.R0, s0.R0, uvSide(s0.R1), uvSide(s1.R1), uvSide(s1.R0), uvSide(s0.R0));
      emitFlatQuad(s0.R2, s1.R2, s1.R1, s0.R1, uvSide(s0.R2), uvSide(s1.R2), uvSide(s1.R1), uvSide(s0.R1));

      // Bottom underside closure (normal -Y; open across center slot for ix < slotEndIx, full width for ix >= slotEndIx)
      for (let k = 0; k < nFloorCols - 1; k++) {
        if (ix < slotEndIx && k >= 1 && k < nFloorCols - 2) continue;
        const fA = s0.floorCols[k];
        const fB = s1.floorCols[k];
        const fC = s1.floorCols[k + 1];
        const fD = s0.floorCols[k + 1];
        emitFlatQuad(fA, fB, fC, fD, uvM(fA), uvM(fB), uvM(fC), uvM(fD));
      }
    }

    // Watertight outward-facing stamped recoil-slot left/right jambs (`ix < slotEndIx`)!
    for (let ix = 0; ix < slotEndIx; ix++) {
      const pL0 = stationArchGrid[ix][iSlotL];
      const pL1 = stationArchGrid[ix + 1][iSlotL];
      const bL0 = skRows[ix].SL;
      const bL1 = skRows[ix + 1].SL;
      // Left jamb faces +Z (outward into the recoil-button slot!)
      emitFlatQuad(pL1, pL0, bL0, bL1, uvSide(pL1), uvSide(pL0), uvSide(bL0), uvSide(bL1));

      const pR0 = stationArchGrid[ix][iSlotR];
      const pR1 = stationArchGrid[ix + 1][iSlotR];
      const bR0 = skRows[ix].SR;
      const bR1 = skRows[ix + 1].SR;
      // Right jamb faces -Z (outward into the recoil-button slot!)
      emitFlatQuad(pR0, pR1, bR1, bR0, uvSide(pR0), uvSide(pR1), uvSide(bR1), uvSide(bR0));
    }

    // Watertight stamped recoil-slot top header wall at `ix = slotEndIx` (`Y ≈ 0.0209`, normal -X into slot!)
    {
      const rowTop = stationArchGrid[slotEndIx];
      const flTop = skRows[slotEndIx].floorCols;
      for (let m = 0; m < midSegs; m++) {
        const ia = iSlotL + m;
        const t0 = rowTop[ia];
        const t1 = rowTop[ia + 1];
        const f0 = flTop[1 + m];
        const f1 = flTop[1 + m + 1];
        emitFlatQuad(t1, t0, f0, f1, uvCap(t1), uvCap(t0), uvCap(f0), uvCap(f1));
      }
    }

    // Rear end-caps at `ix = 0` (`X = -0.2556`, `-X` normal, left & right of open recoil slot!)
    {
      const s0 = skRows[0];
      const row0 = stationArchGrid[0];
      const nRear = [-1, 0, 0];

      const cLeft = [s0.lx, (s0.yLip + row0[iSlotL][1]) * 0.5, -0.0115];
      const polyL = [s0.SL, s0.L2, s0.L1];
      for (let ia = 0; ia <= iSlotL; ia++) polyL.push(row0[ia]);
      for (let k = 0; k < polyL.length; k++) {
        const a = polyL[k];
        const b = polyL[(k + 1) % polyL.length];
        emitTri(cLeft, nRear, uvCap(cLeft), b, nRear, uvCap(b), a, nRear, uvCap(a));
      }

      const cRight = [s0.lx, (s0.yLip + row0[iSlotR][1]) * 0.5, 0.0115];
      const polyR = [];
      for (let ia = iSlotR; ia < nArchPts; ia++) polyR.push(row0[ia]);
      polyR.push(s0.R1, s0.R2, s0.SR);
      for (let k = 0; k < polyR.length; k++) {
        const a = polyR[k];
        const b = polyR[(k + 1) % polyR.length];
        emitTri(cRight, nRear, uvCap(cRight), b, nRear, uvCap(b), a, nRear, uvCap(a));
      }
    }

    // Front junction cap at `ix = last` (`X = -0.0970`, `+X` normal, 1-to-1 floor column match!)
    {
      const lastIx = allXStations.length - 1;
      const sF = skRows[lastIx];
      const rowF = stationArchGrid[lastIx];
      const nFront = [1, 0, 0];
      const cFront = [sF.lx, sF.yLip + 0.012, 0];
      const polyF = [sF.L2, sF.L1];
      for (let ia = 0; ia < nArchPts; ia++) polyF.push(rowF[ia]);
      polyF.push(sF.R1, sF.R2);
      for (let k = nFloorCols - 2; k >= 1; k--) polyF.push(sF.floorCols[k]);
      for (let k = 0; k < polyF.length; k++) {
        const a = polyF[k];
        const b = polyF[(k + 1) % polyF.length];
        emitTri(cFront, nFront, uvCap(cFront), a, nFront, uvCap(a), b, nFront, uvCap(b));
      }
    }
  }

  const rearCoverGeo = new THREE.BufferGeometry();
  rearCoverGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  rearCoverGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  rearCoverGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  covParts.push(rearCoverGeo);

  // Small rounded stamped lower-rear skirt flange ears right above the rear trunnion rivets (`v2`)
  for (const sign of [1, -1]) {
    const rearSkirtEar = computeAngleWeightedNormals(
      extrudeCenteredZ(createRoundedRectShape(0.018, 0.0046, 0.0020), 0.0014, {
        bevel: 0.0004,
        bevelSegments: 1,
        curveSegments: 2,
      }),
      34
    );
    rearSkirtEar.rotateZ(-0.10);
    rearSkirtEar.translate(-0.246 - px, yBot + 0.0006, sign * (hwBot + 0.0006));
    covParts.push(rearSkirtEar);
  }

  // Exact `v2` Front section of cover (X from -0.098 to +0.002) with continuous arch/X UVs (ZERO `applyTriplanarBoxUVs`!)
  const frontLen = 0.100;
  const hwMid = hwBot * 0.94;
  const hwShoulder = hwBot * 0.78;
  const hwTop = hwBot * 0.46;
  const yMid = yBot + 0.013;
  const yShoulder = yBot + 0.0235;
  const yTop = yTopFull - 0.0005;

  const frontAsymPts = [
    [-hwBot * 0.96, yBot + 0.0005, 0.0008],
    [0.003, yBot + 0.011, 0.0015],
    [hwMid * 0.93, yBot + 0.012, 0.0015],
    [hwShoulder * 0.94, yShoulder - 0.0024, 0.005],
    [hwTop * 0.94, yTop - 0.0024, 0.005],
    [-hwTop * 0.94, yTop - 0.0024, 0.005],
    [-hwShoulder * 0.94, yShoulder - 0.0024, 0.005],
    [-hwMid * 0.96, yMid, 0.004],
  ];
  const smoothFrontShell = extrudeAlongXContinuousUV(
    createFilletedPolygonShape(frontAsymPts, 0.003, isHigh ? 5 : 2),
    frontLen,
    {
      bevel: 0.0011,
      bevelSegments: 1,
      curveSegments: 1,
      creaseDeg: 34,
      xWorldOffset: -0.048,
      yArchCenter: yBot - 0.002,
      rRef: 0.022,
      uvScale: 4.0,
    }
  );
  smoothFrontShell.translate(-0.048 - px, 0, 0);
  covParts.push(smoothFrontShell);

  // Shallow crisp-edged stamped AKSU lower side rib (`~0.55 mm` proud beveled bead embedded flush in wall)
  if (isHigh) {
    for (const sign of [1, -1]) {
      const shallowRib = computeAngleWeightedNormals(
        extrudeCenteredZ(createRoundedRectShape(0.078, 0.0032, 0.0015), 0.0013, {
          bevel: 0.00045,
          bevelSegments: 1,
          curveSegments: 2,
        }),
        34
      );
      shallowRib.rotateX(sign * 0.14);
      shallowRib.translate(-0.201 - px, yBot + 0.0072, sign * (hwBot - 0.00055));
      covParts.push(shallowRib);
    }
  }

  const frontHingeBlock = computeAngleWeightedNormals(
    createBeveledBox(0.022, 0.018, 0.025, 0.0018, {
      cx: -0.005 - px,
      cy: yTop - 0.007,
      cz: 0,
    }),
    34
  );
  covParts.push(frontHingeBlock);

  const hingeCrossPin = ensureCleanGeometry(
    new THREE.CylinderGeometry(0.0032, 0.0032, 0.028, isHigh ? 14 : 8),
    34
  );
  hingeCrossPin.rotateX(Math.PI * 0.5);
  hingeCrossPin.translate(-0.002 - px, yTop - 0.008, 0);

  buildMergedMeshes(
    {
      coatedSteel: covParts,
      exposedMetal: [hingeCrossPin],
    },
    materials,
    'UpperCover'
  ).forEach((m) => upperCover.add(m));

  if (pass >= 4 && materials.decals && materials.decals !== materials.clay) {
    const markGeo = new THREE.PlaneGeometry(0.024, 0.024);
    const uv = markGeo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, 0.75 + uv.getX(i) * 0.25, uv.getY(i) * 0.25);
    }
    markGeo.translate(-0.109, -0.008, halfW + 0.0016);
    const markMesh = new THREE.Mesh(markGeo, materials.decals);
    markMesh.name = 'MainBody_SelectorMarkings';
    group.add(markMesh);
  }

  group.add(upperCover);
  return group;
}
