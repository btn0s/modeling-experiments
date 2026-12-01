import * as THREE from 'three';
import {
  createSweptGeometry,
  createBeveledBox,
  ensureCleanGeometry,
  buildMergedMeshes,
} from '../utils/geometryHelpers.js';

export function buildMagazine(config, materials, { pass = 5, detailLevel = 'high' } = {}) {
  const group = new THREE.Group();
  group.name = 'Magazine';
  const mc = config.magazine;
  group.position.set(...mc.pivot);

  const isHigh = detailLevel === 'high' && pass >= 2;
  const r = mc.arcRadius;
  const a0 = mc.startAngleRad;
  const a1 = mc.endAngleRad;
  const xStartLocal = (mc.wellStartX + mc.wellEndX) * 0.5 - mc.pivot[0];

  // True circular forward-curving 5.45x39 magazine spine:
  // At th = a0, spine starts at (xStartLocal, +0.008, 0) inside receiver magwell and sweeps forward & downward.
  const segs = pass === 1 ? 10 : isHigh ? 22 : 12;
  const curvePts = [];
  for (let i = 0; i <= segs; i++) {
    const th = a0 + ((a1 - a0) * i) / segs;
    const x = xStartLocal + r * (Math.cos(a0) - Math.cos(th));
    const y = 0.008 - r * (Math.sin(th) - Math.sin(a0));
    curvePts.push(new THREE.Vector3(x, y, 0));
  }
  const spine = new THREE.CatmullRomCurve3(curvePts);

  const sampleArcCurve = (tStart, tEnd, count) => {
    const pts = [];
    for (let i = 0; i <= count; i++) {
      const t = tStart + ((tEnd - tStart) * i) / count;
      const th = a0 + (a1 - a0) * t;
      const x = xStartLocal + r * (Math.cos(a0) - Math.cos(th));
      const y = 0.008 - r * (Math.sin(th) - Math.sin(a0));
      pts.push(new THREE.Vector3(x, y, 0));
    }
    return new THREE.CatmullRomCurve3(pts);
  };

  if (pass === 1) {
    const hd = mc.topDepth * 0.5;
    const hw = mc.bodyWidthZ * 0.5;
    const ring = [
      new THREE.Vector2(-hd, -hw),
      new THREE.Vector2(hd, -hw * 0.86),
      new THREE.Vector2(hd, hw * 0.86),
      new THREE.Vector2(-hd, hw),
    ].reverse();
    const body = createSweptGeometry(ring, spine, {
      tubularSegments: segs,
      scaleFn: (t) => [1.0 - 0.045 * t, t < 0.04 ? 0.88 : 1.0],
    });
    buildMergedMeshes({ darkPolymer: [body] }, materials, 'Magazine').forEach((m) => group.add(m));
    return group;
  }

  const polyParts = [];
  const steelParts = [];

  // 1. Flush-Entering 5.45x39 Matte Black Polymer Body (NO invented top cuff/collar block!)
  // Clockwise (u, v) rings so `createSweptGeometry` produces strictly outward normals (+vol)!
  const hd = mc.topDepth * 0.5;
  const hw = mc.bodyWidthZ * 0.5;
  const magRing = [
    new THREE.Vector2(-hd, -hw * 0.60),        // Rear spine left bevel
    new THREE.Vector2(-hd * 0.85, -hw),        // Rear flank left
    new THREE.Vector2(hd * 0.50, -hw * 0.95),  // Main smooth flank left (rear ~78% of chord)
    new THREE.Vector2(hd * 0.90, -hw * 0.78),  // Forward flank left
    new THREE.Vector2(hd, -hw * 0.40),         // Front spine left bevel
    new THREE.Vector2(hd, hw * 0.40),          // Front spine right bevel
    new THREE.Vector2(hd * 0.90, hw * 0.78),   // Forward flank right
    new THREE.Vector2(hd * 0.50, hw * 0.95),   // Main smooth flank right (rear ~78% of chord)
    new THREE.Vector2(-hd * 0.85, hw),         // Rear flank right
    new THREE.Vector2(-hd, hw * 0.60),         // Rear spine right bevel
  ].reverse();

  // Feed-lip narrowing stays strictly inside the receiver magwell (t < 0.040, above Y = -0.043)
  // so the polymer body enters the receiver 100% flush with zero collar block!
  const mainBody = createSweptGeometry(magRing, spine, {
    tubularSegments: segs,
    scaleFn: (t) => {
      const neckZ = t < 0.024 ? 0.88 : t < 0.040 ? THREE.MathUtils.lerp(0.88, 1.0, (t - 0.024) / 0.016) : 1.0;
      const depthTaper = 1.0 - 0.045 * t;
      return [depthTaper, neckZ];
    },
    uvScale: 4.5,
  });
  polyParts.push(mainBody);

  // Rear concave spine raised reinforcement rib
  const rearSpineCurve = sampleArcCurve(0.05, 0.985, isHigh ? 16 : 9);
  const rearRibRing = [
    new THREE.Vector2(-hd - 0.0028, -0.0038),
    new THREE.Vector2(-hd + 0.0010, -0.0050),
    new THREE.Vector2(-hd + 0.0010, 0.0050),
    new THREE.Vector2(-hd - 0.0028, 0.0038),
  ].reverse();
  polyParts.push(
    createSweptGeometry(rearRibRing, rearSpineCurve, {
      tubularSegments: isHigh ? 16 : 9,
      scaleFn: (t) => [1.0 - 0.042 * t, 1.0],
    })
  );

  // Rear steel magazine catch locking lug tucked right against the catch tower
  const rearLockTab = createBeveledBox(0.0085, 0.0065, 0.0115, 0.0008, {
    cx: xStartLocal - hd - 0.0022,
    cy: -0.0085,
    cz: 0,
  });
  steelParts.push(rearLockTab);

  // 2. Stepped Upper-Front Locking-Lug Pad & Notch right below receiver (`D_mag_ref.jpg`!)
  // Separated from the continuous forward mold step band by a crisp ~2.0 mm stepped lug notch at t ≈ 0.112!
  const lugCurve = sampleArcCurve(0.018, 0.106, isHigh ? 6 : 4);
  const stepProud = 0.00062; // ~0.6 mm proud longitudinal mold step
  const uRearBand = hd * 0.52;
  const uFrontBand = hd * 0.93;
  const zAtRearBand = hw * 0.948;
  const zAtFrontBand = hw * 0.765;

  const frontLugRing = [
    new THREE.Vector2(uRearBand + 0.0008, -(zAtRearBand + stepProud * 1.15)),
    new THREE.Vector2(hd + 0.0018, -hw * 0.36),
    new THREE.Vector2(hd + 0.0018, hw * 0.36),
    new THREE.Vector2(uRearBand + 0.0008, zAtRearBand + stepProud * 1.15),
  ].reverse();
  polyParts.push(
    createSweptGeometry(frontLugRing, lugCurve, {
      tubularSegments: isHigh ? 6 : 4,
      scaleFn: (t) => {
        const gt = 0.018 + t * (0.106 - 0.018);
        // Subtle chamfer taper at bottom of upper-front lug pad (t -> 1) forming the stepped notch!
        const endTaper = t > 0.78 ? THREE.MathUtils.lerp(1.0, 0.965, (t - 0.78) / 0.22) : 1.0;
        return [(1.0 - 0.045 * gt) * endTaper, endTaper];
      },
      uvScale: 4.5,
    })
  );

  // 3. Continuous ~0.6 mm Proud Longitudinal Mold Step/Band along forward ~22% of both side flanks (`D_mag_ref.jpg`)
  const bandCurve = sampleArcCurve(0.116, 0.990, isHigh ? 18 : 10);
  for (const sign of [1, -1]) {
    const bandRing = (
      sign > 0
        ? [
            new THREE.Vector2(uRearBand, zAtRearBand - 0.0008),
            new THREE.Vector2(uFrontBand, zAtFrontBand - 0.0008),
            new THREE.Vector2(uFrontBand - 0.0004, zAtFrontBand + stepProud),
            new THREE.Vector2(uRearBand + 0.0004, zAtRearBand + stepProud),
          ]
        : [
            new THREE.Vector2(uFrontBand, -(zAtFrontBand - 0.0008)),
            new THREE.Vector2(uRearBand, -(zAtRearBand - 0.0008)),
            new THREE.Vector2(uRearBand + 0.0004, -(zAtRearBand + stepProud)),
            new THREE.Vector2(uFrontBand - 0.0004, -(zAtFrontBand + stepProud)),
          ]
    ).reverse();

    polyParts.push(
      createSweptGeometry(bandRing, bandCurve, {
        tubularSegments: isHigh ? 18 : 10,
        scaleFn: (t) => {
          const gt = 0.116 + t * (0.990 - 0.116);
          return [1.0 - 0.045 * gt, 1.0];
        },
        uvScale: 4.5,
      })
    );
  }

  // 4. 9 Thin, Crisp Horizontal Witness Ticks sitting across the forward step band (`D_mag_ref.jpg`!)
  // Crisp trapezoidal molded prism (`1.05 mm` thin base tapering to `0.65 mm` crest) — razor-sharp & lightweight!
  const tickCount = isHigh ? 9 : 6;
  const tickShape = new THREE.Shape([
    new THREE.Vector2(-0.00055, -0.0003),
    new THREE.Vector2(0.00055, -0.0003),
    new THREE.Vector2(0.00034, 0.00068),
    new THREE.Vector2(-0.00034, 0.00068),
  ]);
  tickShape.closePath();
  const tickRaw = new THREE.ExtrudeGeometry(tickShape, { depth: 0.0086, bevelEnabled: false, steps: 1 });
  tickRaw.translate(0, 0, -0.0043);
  // Orient so length (0.0086) is along +X (normal u), thickness (0.0011) is along Y (tangent), height is along +Z!
  tickRaw.rotateY(Math.PI * 0.5);
  tickRaw.rotateX(Math.PI * 0.5);
  const tickProto = ensureCleanGeometry(tickRaw, 35);
  const zMidBand = (zAtRearBand + zAtFrontBand) * 0.5 + stepProud;

  for (let i = 0; i < tickCount; i++) {
    const t = 0.245 + (i / (tickCount - 1)) * 0.665;
    const th = a0 + (a1 - a0) * t;
    const px = xStartLocal + r * (Math.cos(a0) - Math.cos(th));
    const py = 0.008 - r * (Math.sin(th) - Math.sin(a0));
    const nx = Math.cos(th);
    const ny = Math.sin(th);
    const angle = Math.atan2(ny, nx);
    const depthScale = 1.0 - 0.045 * t;
    const uCenter = hd * 0.725 * depthScale;

    for (const sign of [1, -1]) {
      const tick = tickProto.clone();
      if (sign < 0) tick.scale(1, 1, -1);
      tick.rotateY(-sign * 0.23);
      tick.rotateZ(angle);
      tick.translate(
        px + nx * uCenter,
        py + ny * uCenter,
        sign * (zMidBand - 0.00005)
      );
      // Ensure non-flipped winding when sign < 0
      if (sign < 0) {
        const pos = tick.getAttribute('position');
        for (let k = 0; k < pos.count; k += 3) {
          const x1 = pos.getX(k + 1), y1 = pos.getY(k + 1), z1 = pos.getZ(k + 1);
          pos.setXYZ(k + 1, pos.getX(k + 2), pos.getY(k + 2), pos.getZ(k + 2));
          pos.setXYZ(k + 2, x1, y1, z1);
        }
        polyParts.push(ensureCleanGeometry(tick, 35));
      } else {
        polyParts.push(tick);
      }
    }
  }
  tickProto.dispose();

  // Small front-spine mold witness pip between upper lug notch and 1st tick (`D_mag_ref.jpg`)
  if (isHigh) {
    const thPip = a0 + (a1 - a0) * 0.148;
    const pip = createBeveledBox(0.0014, 0.0028, 0.0045, 0.0003);
    pip.rotateZ(thPip);
    const depthPip = hd * (1.0 - 0.045 * 0.148);
    pip.translate(
      xStartLocal + r * (Math.cos(a0) - Math.cos(thPip)) + Math.cos(thPip) * (depthPip + 0.0004),
      0.008 - r * (Math.sin(thPip) - Math.sin(a0)) + Math.sin(thPip) * (depthPip + 0.0004),
      0
    );
    polyParts.push(pip);
  }

  // 5. Thin ~2.4 mm Stamped Floorplate Lip (`D_mag_ref.jpg` — flush dark rim, ZERO chunky 7.5 mm grey bumper!)
  {
    const thEnd = a1;
    const pxEnd = xStartLocal + r * (Math.cos(a0) - Math.cos(thEnd));
    const pyEnd = 0.008 - r * (Math.sin(thEnd) - Math.sin(a0));
    const nx = Math.cos(thEnd);
    const ny = Math.sin(thEnd);
    const tx = Math.sin(thEnd);
    const ty = -Math.cos(thEnd);
    const endAngle = Math.atan2(ny, nx);
    const endChord = mc.topDepth * (1.0 - 0.045);

    // Main 2.4 mm thin stamped floorplate rim
    const floorLip = createBeveledBox(
      endChord + 0.0022,
      0.0024,
      mc.bodyWidthZ + 0.0012,
      0.00042,
      { bevelSegments: 1 }
    );
    floorLip.rotateZ(endAngle);
    floorLip.translate(
      pxEnd + nx * 0.0004 + tx * 0.0008,
      pyEnd + ny * 0.0004 + ty * 0.0008,
      0
    );
    polyParts.push(floorLip);

    // Subtle thin folded side retention flange lip (~1.4 mm tall) & small front toe tab
    const toeLip = createBeveledBox(0.0020, 0.0034, mc.bodyWidthZ * 0.56, 0.00035);
    toeLip.rotateZ(endAngle);
    toeLip.translate(
      pxEnd + nx * (endChord * 0.5 + 0.0010) - tx * 0.0005,
      pyEnd + ny * (endChord * 0.5 + 0.0010) - ty * 0.0005,
      0
    );
    polyParts.push(toeLip);

    // Recessed floorplate locking button in underside
    const detentBtn = ensureCleanGeometry(new THREE.CylinderGeometry(0.0028, 0.0028, 0.0012, isHigh ? 10 : 6));
    detentBtn.rotateZ(endAngle);
    detentBtn.translate(pxEnd + tx * 0.0016, pyEnd + ty * 0.0016, 0);
    steelParts.push(detentBtn);
  }

  buildMergedMeshes(
    {
      darkPolymer: polyParts,
      coatedSteel: steelParts,
    },
    materials,
    'Magazine'
  ).forEach((m) => group.add(m));

  return group;
}
