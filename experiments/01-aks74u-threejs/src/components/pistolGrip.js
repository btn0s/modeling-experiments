import * as THREE from 'three';
import {
  computeAngleWeightedNormals,
  ensureCleanGeometry,
  buildMergedMeshes,
} from '../utils/geometryHelpers.js';

/**
 * Builds the Soviet reddish-brown bakelite AK-74 / AKS-74U pistol grip (`Zone B`):
 *   - Molded upper collar band running parallel to the stamped receiver bottom
 *   - Flat-bottomed, subtly flared AK bakelite pommel lip (eliminating convex bottom dome glare!)
 *   - Crisp 4-sided stepped raised border frame around a sunken trapezoidal diamond-checkering panel
 */
export function buildPistolGrip(config, materials, { pass = 5, detailLevel = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'PistolGrip';
  const pg = config.pistolGrip;
  group.position.set(...pg.pivot);

  if (pass === 1) {
    const grip = ensureCleanGeometry(new THREE.BoxGeometry(pg.midDepthX, pg.length, pg.widthZ));
    grip.translate(0, -pg.length * 0.5, 0);
    grip.rotateZ(-pg.sweepAngleRad);
    buildMergedMeshes({ bakeliteWood: [grip] }, materials, 'PistolGrip').forEach((m) => group.add(m));
    return group;
  }

  const isHigh = detailLevel === 'high';
  const bakeliteParts = [];
  const steelParts = [];

  const sinA = Math.sin(pg.sweepAngleRad);
  const cosA = Math.cos(pg.sweepAngleRad);
  const tanA = Math.tan(pg.sweepAngleRad);

  const smoothstep = (e0, e1, x) => {
    const k = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
    return k * k * (3 - 2 * k);
  };

  // Evaluate cross-section dimensions at normalized axial parameter sNorm = s / pg.length ∈ [0..1]
  const getSectionProfile = (sNorm) => {
    const topFlare = Math.pow(1 - smoothstep(0.0, 0.22, sNorm), 1.45);
    const midSwell = Math.sin(smoothstep(0.14, 0.86, sNorm) * Math.PI);
    // Authentic subtly flared AK bakelite bottom pommel lip (front toe beak + rear heel lip!)
    const pommelFlare = smoothstep(0.85, 0.965, sNorm);

    const halfFront =
      pg.midDepthX * 0.475 + topFlare * 0.0056 + midSwell * 0.0010 + pommelFlare * 0.0034;
    const halfRear =
      pg.midDepthX * 0.515 + topFlare * 0.0046 + midSwell * 0.0014 + pommelFlare * 0.0018;
    const baseHalfZ =
      pg.widthZ * 0.5 * (0.935 + midSwell * 0.075 + topFlare * 0.045 + pommelFlare * 0.065);
    const tiltOffset = smoothstep(0.78, 1.0, sNorm) * 0.0022;

    return { halfFront, halfRear, baseHalfZ, tiltOffset };
  };

  // Trapezoidal sunken checkering pocket bounds:
  // Top edge parallel to receiver bottom (`s = sTop0 - u * tanA`), bottom edge parallel to flat pommel!
  const uPanelRear = -0.0110;
  const uPanelFront = 0.0108;
  const sTopAtCenter = 0.0238;
  const sBotConst = pg.length * 0.882;

  // ============================================================================
  // 1. Smooth Bakelite Grip Body + Upper Collar Band + Flat-Bottomed Pommel Cap
  // ============================================================================
  const uSteps = isHigh ? 28 : 18;
  // Explicit axial profile stations ending in a crisp 1.8 mm perimeter chamfer & flat bottom plane (ZERO convex dome!)
  const bodyRows = isHigh ? 20 : 12;
  const ringSpecs = [];
  for (let i = 0; i <= bodyRows; i++) {
    const f = i / bodyRows;
    ringSpecs.push({ sNorm: f * 0.978, radScale: 1.0 });
  }
  // Crisp flat-bottomed pommel chamfer -> flat base -> recessed central screw well
  ringSpecs.push({ sNorm: 0.993, radScale: 0.955 });
  ringSpecs.push({ sNorm: 1.000, radScale: 0.885 }); // Outer rim of flat bottom plane
  ringSpecs.push({ sNorm: 1.000, radScale: 0.230 }); // Inner rim of flat bottom plane around screw hole
  ringSpecs.push({ sNorm: 0.962, radScale: 0.215 }); // Recessed vertical screw counterbore wall

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let ir = 0; ir < ringSpecs.length; ir++) {
    const { sNorm, radScale } = ringSpecs[ir];
    const s = sNorm * pg.length;
    const { halfFront, halfRear, baseHalfZ, tiltOffset } = getSectionProfile(Math.min(0.978, sNorm));

    for (let iu = 0; iu <= uSteps; iu++) {
      const frac = iu / uSteps;
      const theta = frac * Math.PI * 2;
      const ca = Math.cos(theta);
      const sa = Math.sin(theta);

      const uShape = Math.sign(ca) * Math.pow(Math.abs(ca), 0.84);
      const zShape = Math.sign(sa) * Math.pow(Math.abs(sa), 0.78);

      const rawU = (uShape >= 0 ? uShape * halfFront : uShape * halfRear) + tiltOffset * ca;
      let localU = rawU * radScale;
      let localZ = zShape * baseHalfZ * radScale;

      // World-local coordinates in PistolGrip space
      let wx = localU * cosA - s * sinA;
      let wy = -localU * sinA - s * cosA;

      // Seat top cleanly into receiver bottom (`wy ≈ -0.003` -> world Y ≈ -0.042)
      if (sNorm < 0.14 && radScale === 1.0) {
        const blendTop = 1 - sNorm / 0.14;
        wy = THREE.MathUtils.lerp(wy, -0.0015 - sNorm * 0.052, blendTop * 0.90);
      }

      // Subtle Molded Upper Collar Band parallel to receiver bottom (`B_recv_grip_ref.jpg`!)
      // Distance perpendicular below receiver bottom (`wy = -0.0035`)
      const distBelowRecv = -0.0025 - wy;
      if (radScale === 1.0 && distBelowRecv < 0.0076) {
        const collarStep = 1 - smoothstep(0.0056, 0.0074, distBelowRecv);
        const stepGroove =
          smoothstep(0.0058, 0.0068, distBelowRecv) * (1 - smoothstep(0.0068, 0.0082, distBelowRecv));
        localZ += Math.sign(sa) * sa * sa * (collarStep * 0.00085 - stepGroove * 0.00035);
        const uCollar = Math.sign(ca) * (collarStep * 0.0010 - stepGroove * 0.0003);
        wx += uCollar * cosA;
        wy -= uCollar * sinA;
      }

      // Carve recessed clearance inside the trapezoidal checkering pocket so checkering panel sits cleanly sunken
      if (radScale === 1.0 && Math.abs(sa) > 0.55) {
        const sTopHere = sTopAtCenter - rawU * tanA;
        const inU = smoothstep(uPanelRear - 0.0006, uPanelRear + 0.0012, rawU) *
          (1 - smoothstep(uPanelFront - 0.0012, uPanelFront + 0.0006, rawU));
        const inS = smoothstep(sTopHere - 0.0006, sTopHere + 0.0014, s) *
          (1 - smoothstep(sBotConst - 0.0014, sBotConst + 0.0006, s));
        const pocketMask = inU * inS * smoothstep(0.58, 0.72, Math.abs(sa));
        if (pocketMask > 0.001) {
          localZ -= Math.sign(sa) * (0.00115 * pocketMask);
        }
      }

      positions.push(wx, wy, localZ);
      // Map smooth grip body strictly into left half [0.04 .. 0.44] of bakelite texture;
      // frac near 0 / 1 is the +X front edge (catching collar & pommel edge-wear mottling!).
      const vTex = THREE.MathUtils.clamp(sNorm, 0, 1);
      uvs.push(0.04 + frac * 0.40, 0.05 + vTex * 0.90);
    }
  }

  const stride = uSteps + 1;
  for (let ir = 0; ir < ringSpecs.length - 1; ir++) {
    for (let iu = 0; iu < uSteps; iu++) {
      const a = ir * stride + iu;
      const b = (ir + 1) * stride + iu;
      const c = (ir + 1) * stride + (iu + 1);
      const d = ir * stride + (iu + 1);
      // Outward winding (`s` runs along -Y while `theta` runs +X -> +Z)
      indices.push(a, d, b, b, d, c);
    }
  }
  // Clean single-vertex triangle fan capping the recessed screw well ceiling (outward normals!)
  {
    const lastRow = (ringSpecs.length - 1) * stride;
    const sCap = 0.962 * pg.length;
    const centerIdx = positions.length / 3;
    positions.push(-sCap * sinA, -sCap * cosA, 0);
    uvs.push(0.24, 0.92);
    for (let iu = 0; iu < uSteps; iu++) {
      indices.push(lastRow + iu, lastRow + iu + 1, centerIdx);
    }
  }

  const rawGrip = new THREE.BufferGeometry();
  rawGrip.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  rawGrip.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  rawGrip.setIndex(indices);
  // 34° crease keeps curved flanks silky-smooth while keeping the flat pommel bottom 100% planar & glare-free!
  bakeliteParts.push(computeAngleWeightedNormals(rawGrip, 34));

  // Helper evaluating untouched outer cheek surface at (u, s) for frame & checkering panel placement
  const evalCheekPoint = (uCoord, sCoord, sign, zOffset = 0) => {
    const sNorm = THREE.MathUtils.clamp(sCoord / pg.length, 0, 0.978);
    const { halfFront, halfRear, baseHalfZ, tiltOffset } = getSectionProfile(sNorm);
    const uNoTilt = uCoord - tiltOffset * Math.sign(uCoord || 1) * 0.5;
    const denom = uNoTilt >= 0 ? halfFront : halfRear;
    const uShape = THREE.MathUtils.clamp(uNoTilt / denom, -0.92, 0.92);
    const ca = Math.sign(uShape) * Math.pow(Math.abs(uShape), 1 / 0.84);
    const sa = Math.sqrt(Math.max(0.04, 1 - ca * ca));
    const zShape = Math.pow(sa, 0.78);

    const wx = uCoord * cosA - sCoord * sinA;
    const wy = -uCoord * sinA - sCoord * cosA;
    const wz = sign * (zShape * baseHalfZ + zOffset);
    return [wx, wy, wz];
  };

  // ============================================================================
  // 2. Crisp 4-Sided Stepped Raised Border Frame + Sunken Diamond-Checkering Panel
  // ============================================================================
  for (const sign of [1, -1]) {
    // A) Contoured Sunken Diamond-Checkering Panel mapped to right half `u ∈ [0.55 .. 0.95]`
    const pRows = isHigh ? 12 : 6;
    const pCols = isHigh ? 8 : 5;
    const pPos = [];
    const pUvs = [];
    const pIdx = [];

    for (let ir = 0; ir <= pRows; ir++) {
      const vr = ir / pRows;
      for (let ic = 0; ic <= pCols; ic++) {
        const uc = ic / pCols;
        const uCoord = THREE.MathUtils.lerp(uPanelRear, uPanelFront, uc);
        const sTopHere = sTopAtCenter - uCoord * tanA;
        const sCoord = THREE.MathUtils.lerp(sTopHere, sBotConst, vr);
        const [wx, wy, wz] = evalCheekPoint(uCoord, sCoord, sign, -0.00082);
        pPos.push(wx, wy, wz);
        pUvs.push(0.55 + uc * 0.40, 0.06 + (1 - vr) * 0.88);
      }
    }

    const pStride = pCols + 1;
    for (let ir = 0; ir < pRows; ir++) {
      for (let ic = 0; ic < pCols; ic++) {
        const a = ir * pStride + ic;
        const b = (ir + 1) * pStride + ic;
        const c = (ir + 1) * pStride + (ic + 1);
        const d = ir * pStride + (ic + 1);
        if (sign > 0) pIdx.push(a, b, d, b, c, d);
        else pIdx.push(a, d, b, b, d, c);
      }
    }

    const panelGeo = new THREE.BufferGeometry();
    panelGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
    panelGeo.setAttribute('uv', new THREE.Float32BufferAttribute(pUvs, 2));
    panelGeo.setIndex(pIdx);
    bakeliteParts.push(computeAngleWeightedNormals(panelGeo, 58));

    // B) Crisp Stepped Raised Border Frame framing all 4 edges of the checkering pocket (`B_recv_grip_ref.jpg`!)
    // Build a closed 2D perimeter loop in (uc, vr) space slightly surrounding [0..1]×[0..1], with 4 cross-section stations:
    //   0: inner floor weld (-0.95 mm) -> 1: sharp inner step crest (+0.42 mm) -> 2: outer raised lip (+0.38 mm) -> 3: cheek weld (-0.25 mm)
    const segPerSide = isHigh ? 5 : 3;
    const loopPts = []; // [uCoord, sCoord, outDu, outDs]
    const corners = [
      [uPanelRear, sTopAtCenter - uPanelRear * tanA],   // Top-rear
      [uPanelFront, sTopAtCenter - uPanelFront * tanA], // Top-front (parallel to receiver bottom!)
      [uPanelFront, sBotConst],                         // Bottom-front
      [uPanelRear, sBotConst],                          // Bottom-rear (parallel to flat pommel!)
    ];
    const uMid = (uPanelRear + uPanelFront) * 0.5;
    const sMid = (sTopAtCenter + sBotConst) * 0.5;

    for (let side = 0; side < 4; side++) {
      const c0 = corners[side];
      const c1 = corners[(side + 1) % 4];
      const nxEdge = c1[1] - c0[1];
      const nyEdge = -(c1[0] - c0[0]);
      // Ensure outward normal in (u, s) points away from panel center
      const mx = (c0[0] + c1[0]) * 0.5 - uMid;
      const my = (c0[1] + c1[1]) * 0.5 - sMid;
      const flip = nxEdge * mx + nyEdge * my < 0 ? -1 : 1;
      const len = Math.hypot(nxEdge, nyEdge) || 1;
      const outU = (flip * nxEdge) / len;
      const outS = (flip * nyEdge) / len;

      for (let k = 0; k < segPerSide; k++) {
        const f = k / segPerSide;
        loopPts.push([
          THREE.MathUtils.lerp(c0[0], c1[0], f),
          THREE.MathUtils.lerp(c0[1], c1[1], f),
          outU,
          outS,
        ]);
      }
    }

    // Smooth corner outward vectors slightly for mitered corners without self-intersection
    const nLoop = loopPts.length;
    const miterLoop = loopPts.map((pt, idx) => {
      const prev = loopPts[(idx - 1 + nLoop) % nLoop];
      const next = loopPts[(idx + 1) % nLoop];
      let mu = prev[2] + pt[2] * 2 + next[2];
      let ms = prev[3] + pt[3] * 2 + next[3];
      const ml = Math.hypot(mu, ms) || 1;
      // Scale miter slightly at corners (`1 / cos(halfAngle)`) so frame width stays uniform
      const cosHalf = THREE.MathUtils.clamp((mu / ml) * pt[2] + (ms / ml) * pt[3], 0.68, 1.0);
      return [pt[0], pt[1], (mu / ml) / cosHalf, (ms / ml) / cosHalf];
    });

    // Cross-section [radialOffsetMeters, zOffsetMeters]
    const frameProfile = [
      [-0.00025, -0.00095], // Sunken inside checkering edge
      [-0.00005, 0.00042],  // Sharp vertical inner pocket step wall!
      [0.00125, 0.00038],   // Crisp raised flat-crowned bakelite border frame
      [0.00175, -0.00028],  // Clean outer step blending into smooth grip border
    ];
    const fPos = [];
    const fUvs = [];
    const fIdx = [];
    const profLen = frameProfile.length;

    for (let i = 0; i <= nLoop; i++) {
      const [bu, bs, mu, ms] = miterLoop[i % nLoop];
      for (let j = 0; j < profLen; j++) {
        const [rOff, zOff] = frameProfile[j];
        const uHere = bu + mu * rOff;
        const sHere = bs + ms * rOff;
        const [wx, wy, wz] = evalCheekPoint(uHere, sHere, sign, zOff);
        fPos.push(wx, wy, wz);
        fUvs.push(0.18 + (j / (profLen - 1)) * 0.14, 0.15 + THREE.MathUtils.clamp(sHere / pg.length, 0, 1) * 0.70);
      }
    }

    for (let i = 0; i < nLoop; i++) {
      for (let j = 0; j < profLen - 1; j++) {
        const a = i * profLen + j;
        const b = (i + 1) * profLen + j;
        const c = (i + 1) * profLen + (j + 1);
        const d = i * profLen + (j + 1);
        if (sign > 0) fIdx.push(a, b, d, b, c, d);
        else fIdx.push(a, d, b, b, d, c);
      }
    }

    const frameGeo = new THREE.BufferGeometry();
    frameGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
    frameGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUvs, 2));
    frameGeo.setIndex(fIdx);
    bakeliteParts.push(computeAngleWeightedNormals(frameGeo, 30));
  }

  // Deeply recessed grip mounting screw tucked UP inside the flat pommel well (never protrudes below flat base!)
  const screwHead = ensureCleanGeometry(new THREE.CylinderGeometry(0.0026, 0.0026, 0.0022, isHigh ? 10 : 6));
  screwHead.rotateZ(-pg.sweepAngleRad);
  const sScrew = pg.length * 0.968;
  screwHead.translate(-sScrew * sinA, -sScrew * cosA, 0);
  steelParts.push(screwHead);

  buildMergedMeshes(
    {
      bakeliteWood: bakeliteParts,
      coatedSteel: steelParts,
    },
    materials,
    'PistolGrip'
  ).forEach((m) => group.add(m));

  return group;
}
