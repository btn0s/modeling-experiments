import * as THREE from 'three';
import {
  computeAngleWeightedNormals,
  buildMergedMeshes,
} from '../utils/geometryHelpers.js';

/**
 * Builds a clean lathe geometry along +X with:
 *   - Cumulative 2D profile arc-length `u = arcLen(x, r) * uvScale` so vertical muzzle faces,
 *     chamfer bevels, and cylindrical walls ALL have uniform non-degenerate texel density (`Δu > 0`!).
 *   - Native monotonic circumferential `v = lathePhiFrac * vCircumference` (integer repeat count
 *     around `2π * maxRadius`) preserved directly from `LatheGeometry` (`0.0 -> 1.0` with ZERO
 *     `-π/+π` `atan2` wrap seam and ZERO pole twist!).
 */
function createCleanLatheAlongX(profilePoints, radialSegments = 48, creaseDeg = 36, uvScale = 4.0) {
  let maxRadius = 0.01;
  const cumProfileArc = [0];
  const lathePts = profilePoints.map(([x, r], idx) => {
    const rc = Math.max(0, r);
    if (rc > maxRadius) maxRadius = rc;
    if (idx > 0) {
      const dx = x - profilePoints[idx - 1][0];
      const dr = rc - Math.max(0, profilePoints[idx - 1][1]);
      cumProfileArc.push(cumProfileArc[idx - 1] + Math.hypot(dx, dr));
    }
    return new THREE.Vector2(rc, x);
  });

  // Build explicit indexed rings so `phi = 0` and `phi = 2π` weld at exact identical 3D coords
  // while keeping monotonic per-triangle circumferential UVs (`s / radialSegments` -> `(s + 1) / radialSegments`)!
  const vCircumference = Math.max(1.0, Math.round(maxRadius * Math.PI * 2 * uvScale));
  const ringCount = lathePts.length;
  const ring3D = [];
  for (let p = 0; p < ringCount; p++) {
    const r = lathePts[p].x;
    const x = lathePts[p].y;
    const row = [];
    for (let s = 0; s < radialSegments; s++) {
      const phi = (s / radialSegments) * Math.PI * 2;
      // Matches `LatheGeometry` + `rotateZ(-Math.PI * 0.5)`: x' = x, y' = -r * sin(phi), z' = r * cos(phi)
      row.push(r <= 1e-8 ? [x, 0, 0] : [x, -r * Math.sin(phi), r * Math.cos(phi)]);
    }
    ring3D.push(row);
  }

  const keptPos = [];
  const keptUv = [];
  const pushTri = (pA, uvA, pB, uvB, pC, uvC) => {
    const abx = pB[0] - pA[0], aby = pB[1] - pA[1], abz = pB[2] - pA[2];
    const acx = pC[0] - pA[0], acy = pC[1] - pA[1], acz = pC[2] - pA[2];
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    if (cx * cx + cy * cy + cz * cz <= 1e-18) return;
    keptPos.push(pA[0], pA[1], pA[2], pB[0], pB[1], pB[2], pC[0], pC[1], pC[2]);
    keptUv.push(uvA[0], uvA[1], uvB[0], uvB[1], uvC[0], uvC[1]);
  };

  for (let p = 0; p < ringCount - 1; p++) {
    const r0 = lathePts[p].x;
    const r1 = lathePts[p + 1].x;
    const u0 = cumProfileArc[p] * uvScale;
    const u1 = cumProfileArc[p + 1] * uvScale;

    for (let s = 0; s < radialSegments; s++) {
      const sn = (s + 1) % radialSegments;
      const v0 = (s / radialSegments) * vCircumference;
      const v1 = ((s + 1) / radialSegments) * vCircumference;
      const vMid = ((s + 0.5) / radialSegments) * vCircumference;

      const p00 = ring3D[p][s];
      const p10 = ring3D[p][sn];
      const p01 = ring3D[p + 1][s];
      const p11 = ring3D[p + 1][sn];

      if (r0 <= 1e-8 && r1 > 1e-8) {
        // Pole fan from r0 = 0 outward to r1 (outward normal matches LatheGeometry winding)
        pushTri(p00, [u0, vMid], p11, [u1, v1], p01, [u1, v0]);
      } else if (r1 <= 1e-8 && r0 > 1e-8) {
        // Pole fan from r0 inward to r1 = 0
        pushTri(p00, [u0, v0], p10, [u0, v1], p01, [u1, vMid]);
      } else if (r0 > 1e-8 && r1 > 1e-8) {
        pushTri(p00, [u0, v0], p10, [u0, v1], p01, [u1, v0]);
        pushTri(p10, [u0, v1], p11, [u1, v1], p01, [u1, v0]);
      }
    }
  }

  const filtered = new THREE.BufferGeometry();
  filtered.setAttribute('position', new THREE.Float32BufferAttribute(keptPos, 3));
  filtered.setAttribute('uv', new THREE.Float32BufferAttribute(keptUv, 2));
  const clean = computeAngleWeightedNormals(filtered, creaseDeg);
  filtered.dispose();
  return clean;
}

/**
 * Builds the cylindrical stepped tactical suppressor (`Zone F` — exact `v2` geometry):
 *   - Flush rear M24x1.5 mount interface: thin ~2.5 mm stepped rear lip ring (`x = -0.0030..-0.0005`)
 *     against the AKS-74U front sight/gas block threads + sharp 90° flat rear tube face.
 *   - Rear cylindrical section (`0..0.28 L`), subtle conical swell (`0.28..0.36 L`), and crisp
 *     circumferential mid-body lathe groove at `0.44 L`.
 *   - Straight forward cylinder all the way to the muzzle, ending in a nearly flat front face
 *     with a tight `~2.2 mm` machined outer bevel/radius rolling into a recessed darkened muzzle bore
 *     and stepped internal blast baffle lip.
 */
export function buildSuppressor(config, materials, { pass = 5, detailLevel = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'Suppressor';
  const sp = config.suppressor;
  group.position.set(...sp.pivot);

  const L = sp.totalLength;
  const rRear = sp.rearBodyRadius;
  const rFront = sp.frontBodyRadius;
  const rBore = sp.boreRadius;
  const rLip = 0.0150; // Thin ~2.5 mm stepped rear thread-collar lip ring

  if (pass === 1) {
    const profile = [
      [-0.0030, 0.0],
      [-0.0030, rLip],
      [-0.0005, rLip],
      [-0.0005, rRear],
      [L * 0.28, rRear],
      [L * 0.36, rFront],
      [L - 0.0022, rFront],
      [L, rFront - 0.0022],
      [L, 0.0],
    ];
    const can = createCleanLatheAlongX(profile, 24, 38);
    buildMergedMeshes({ coatedSteel: [can] }, materials, 'Suppressor').forEach((m) => group.add(m));
    return group;
  }

  if (pass === 2) {
    const profile = [
      [-0.0030, 0.0],
      [-0.0030, rLip],
      [-0.0005, rLip],
      [0.0003, rLip + 0.0003],
      [0.0003, rRear - 0.0015],
      [-0.0005, rRear - 0.0014],
      [-0.0005, rRear - 0.0004],
      [0.0000, rRear],
      [L * 0.28, rRear],
      [L * 0.36, rFront],
      [L - 0.0022, rFront],
      [L - 0.0009, rFront - 0.0008],
      [L, rFront - 0.0022],
      [L - 0.0004, rBore + 0.0030],
      [L - 0.016, rBore],
      [L - 0.016, 0.0],
    ];
    const can = createCleanLatheAlongX(profile, detailLevel === 'high' ? 32 : 20, 36);
    buildMergedMeshes({ coatedSteel: [can] }, materials, 'Suppressor').forEach((m) => group.add(m));
    return group;
  }

  const isHigh = detailLevel === 'high';
  const radialSegs = isHigh ? 44 : 22;
  const swellStart = L * 0.28;
  const swellEnd = L * 0.36;
  const seamX = L * 0.44;
  const frontBevelR = 0.0022; // Tight ~2.2 mm machined outer muzzle corner bevel/radius

  // Watertight outer machined steel suppressor body
  const profile = [
    // Closed rear mounting cap & thin ~2.5 mm stepped thread-mount lip ring (`x = -0.0030 .. -0.0005`)
    [-0.0030, 0.0],
    [-0.0030, 0.0085],
    [-0.0030, rLip - 0.00035],
    [-0.00265, rLip],
    [-0.0005, rLip],
    // Slightly recessed 90° flat rear bulkhead inside crisp 90° outer tube rim
    [0.0004, rLip + 0.0003],
    [0.0004, rRear - 0.0016],
    [-0.0005, rRear - 0.0015],
    [-0.0005, rRear - 0.00045],
    [0.0000, rRear],

    // Rear cylindrical chamber (`0 .. 0.28 L`)
    [swellStart - 0.0035, rRear],
    [swellStart, rRear],

    // Subtle smooth conical swell (`0.28 L .. 0.36 L`)
    [(swellStart + swellEnd) * 0.5, (rRear + rFront) * 0.5],
    [swellEnd, rFront],
    [swellEnd + 0.0035, rFront],

    // Crisp mid-body circumferential lathe groove (`0.44 L`)
    [seamX - 0.00115, rFront],
    [seamX - 0.00090, rFront - 0.00025],
    [seamX - 0.00075, rFront - 0.00130],
    [seamX + 0.00075, rFront - 0.00130],
    [seamX + 0.00090, rFront - 0.00025],
    [seamX + 0.00115, rFront],

    // Straight cylindrical forward chamber all the way to the front bevel (NO 0.89 L seam!)
    [L - 0.0055, rFront],
    [L - frontBevelR, rFront],

    // Crisp, tight ~2.2 mm quarter-round machined outer bevel rolling onto nearly flat front face
    [L - frontBevelR * 0.707, rFront - frontBevelR * 0.049],
    [L - frontBevelR * 0.500, rFront - frontBevelR * 0.134],
    [L - frontBevelR * 0.293, rFront - frontBevelR * 0.293],
    [L - frontBevelR * 0.134, rFront - frontBevelR * 0.500],
    [L - frontBevelR * 0.049, rFront - frontBevelR * 0.707],
    [L, rFront - frontBevelR],

    // Nearly flat front face with crisp inner bore lip rolling into watertight muzzle bore pocket
    [L, rFront - frontBevelR - 0.0018],
    [L - 0.00025, rBore + 0.0038],
    [L - 0.00095, rBore + 0.0027],
    [L - 0.00220, rBore + 0.0021],
    [L - 0.02620, rBore + 0.0021],
    [L - 0.02620, 0.0],
  ];

  const mainCan = createCleanLatheAlongX(profile, radialSegs, 34, 3.5);
  const steelParts = [mainCan];

  // Watertight recessed darkened muzzle bore & stepped internal blast baffle cone/lip
  const boreProfile = isHigh
    ? [
        [L - 0.02560, 0.0],
        [L - 0.02560, rBore + 0.0020],
        [L - 0.00220, rBore + 0.0020],
        [L - 0.00220, rBore + 0.0019],
        [L - 0.00420, rBore + 0.0019],
        [L - 0.00460, rBore + 0.0003],
        [L - 0.00720, rBore],
        [L - 0.01100, rBore],
        [L - 0.01450, rBore * 0.90],
        [L - 0.02500, rBore * 0.86],
        [L - 0.02500, 0.0],
      ]
    : [
        [L - 0.02060, 0.0],
        [L - 0.02060, rBore + 0.0020],
        [L - 0.00220, rBore + 0.0020],
        [L - 0.00220, rBore + 0.0019],
        [L - 0.00480, rBore],
        [L - 0.02000, rBore * 0.90],
        [L - 0.02000, 0.0],
      ];

  const darkBore = createCleanLatheAlongX(boreProfile, isHigh ? 32 : 16, 38, 4.0);

  buildMergedMeshes(
    {
      coatedSteel: steelParts,
      darkPolymer: [darkBore],
    },
    materials,
    'Suppressor'
  ).forEach((m) => group.add(m));

  return group;
}
