import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Reusable hard-surface geometry builders for Three.js procedural weapon modeling.
 * Ensures clean bevels, real negative-space perforations, consistent UVs, and
 * intentional smooth/flat normal groups.
 */

/**
 * Creates a 2D rounded rectangle THREE.Shape centered at (cx, cy).
 */
export function createRoundedRectShape(width, height, radius, cx = 0, cy = 0) {
  const r = Math.min(radius, width * 0.48, height * 0.48);
  const hw = width * 0.5;
  const hh = height * 0.5;
  const shape = new THREE.Shape();

  shape.moveTo(cx - hw + r, cy - hh);
  shape.lineTo(cx + hw - r, cy - hh);
  if (r > 1e-5) shape.absarc(cx + hw - r, cy - hh + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(cx + hw, cy + hh - r);
  if (r > 1e-5) shape.absarc(cx + hw - r, cy + hh - r, r, 0, Math.PI / 2, false);
  shape.lineTo(cx - hw + r, cy + hh);
  if (r > 1e-5) shape.absarc(cx - hw + r, cy + hh - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(cx - hw, cy - hh + r);
  if (r > 1e-5) shape.absarc(cx - hw + r, cy - hh + r, r, Math.PI, Math.PI * 1.5, false);
  return shape;
}

/**
 * Creates a 2D rounded slot / pill path (useful as hole path on extruded plates),
 * rotated by `angle` radians around (cx, cy).
 */
export function createAngledSlotPath(length, width, angle, cx, cy, curveSegs = 8) {
  const r = Math.min(width * 0.49, length * 0.49);
  const hl = Math.max(0, length * 0.5 - r);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tx = (lx, ly) => cx + lx * cos - ly * sin;
  const ty = (lx, ly) => cy + lx * sin + ly * cos;

  const pts = [];
  for (let i = 0; i <= curveSegs; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / curveSegs;
    pts.push(new THREE.Vector2(tx(hl + Math.cos(a) * r, Math.sin(a) * r), ty(hl + Math.cos(a) * r, Math.sin(a) * r)));
  }
  for (let i = 0; i <= curveSegs; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / curveSegs;
    pts.push(new THREE.Vector2(tx(-hl + Math.cos(a) * r, Math.sin(a) * r), ty(-hl + Math.cos(a) * r, Math.sin(a) * r)));
  }
  const path = new THREE.Path();
  path.setFromPoints(pts);
  path.closePath();
  return path;
}

/**
 * Creates a polygon THREE.Shape with optional corner filleting in 2D.
 * `points` is an array of [x, y] pairs in CCW order; optional 3rd element [x, y, radius] overrides corner fillet.
 */
export function createFilletedPolygonShape(points, defaultRadius = 0.002, arcSegs = 4) {
  const n = points.length;
  const out = [];

  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];
    const rReq = curr.length >= 3 ? curr[2] : defaultRadius;

    const v1x = prev[0] - curr[0];
    const v1y = prev[1] - curr[1];
    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);

    if (rReq <= 1e-5 || l1 < 1e-5 || l2 < 1e-5) {
      out.push(new THREE.Vector2(curr[0], curr[1]));
      continue;
    }

    const u1x = v1x / l1;
    const u1y = v1y / l1;
    const u2x = v2x / l2;
    const u2y = v2y / l2;
    const dot = THREE.MathUtils.clamp(u1x * u2x + u1y * u2y, -0.999, 0.999);
    const halfAngle = Math.acos(dot) * 0.5;
    const tanHalf = Math.tan(halfAngle);
    if (tanHalf < 1e-4) {
      out.push(new THREE.Vector2(curr[0], curr[1]));
      continue;
    }

    const maxDist = Math.min(l1, l2) * 0.42;
    const tangentDist = Math.min(rReq / tanHalf, maxDist);
    const r = tangentDist * tanHalf;

    const pStartX = curr[0] + u1x * tangentDist;
    const pStartY = curr[1] + u1y * tangentDist;
    const pEndX = curr[0] + u2x * tangentDist;
    const pEndY = curr[1] + u2y * tangentDist;

    let bx = u1x + u2x;
    let by = u1y + u2y;
    const bl = Math.hypot(bx, by);
    if (bl < 1e-5) {
      out.push(new THREE.Vector2(curr[0], curr[1]));
      continue;
    }
    bx /= bl;
    by /= bl;
    const centerDist = r / Math.sin(halfAngle);
    const cx = curr[0] + bx * centerDist;
    const cy = curr[1] + by * centerDist;

    const a1 = Math.atan2(pStartY - cy, pStartX - cx);
    let a2 = Math.atan2(pEndY - cy, pEndX - cx);
    let diff = a2 - a1;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    for (let s = 0; s <= arcSegs; s++) {
      const a = a1 + (diff * s) / arcSegs;
      out.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
  }

  const shape = new THREE.Shape(out);
  shape.closePath();
  return shape;
}

/**
 * Extrudes a 2D shape centered along Z (so Z spans [-depth/2, +depth/2]) with controlled bevels,
 * and normalizes planar/box UVs to meter scale so textures tile uniformly across all components!
 */
export function extrudeCenteredZ(shape, depth, {
  bevel = 0.0012,
  bevelSegments = 1,
  curveSegments = 5,
  steps = 1,
} = {}) {
  const b = Math.min(bevel, depth * 0.35);
  const innerDepth = Math.max(0.0002, depth - b * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: b > 1e-5,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments,
    curveSegments,
    steps,
  });
  geom.translate(0, 0, -innerDepth * 0.5);
  const nonIndexed = ensureCleanGeometry(geom);
  applyTriplanarBoxUVs(nonIndexed, 4.0);
  return nonIndexed;
}

/**
 * Builds a beveled rectangular block centered at (cx, cy, cz) with dimensions (lx, ly, lz).
 */
export function createBeveledBox(lx, ly, lz, bevel = 0.0015, {
  cornerRadius = null,
  bevelSegments = 1,
  curveSegments = 1,
  cx = 0,
  cy = 0,
  cz = 0,
} = {}) {
  const r = cornerRadius !== null ? cornerRadius : bevel * 1.25;
  const b = Math.min(bevel, lx * 0.3, ly * 0.3, lz * 0.3);
  const shape = createRoundedRectShape(
    Math.max(0.0005, lx - b * 2),
    Math.max(0.0005, ly - b * 2),
    Math.max(0.0001, r)
  );
  const g = extrudeCenteredZ(shape, lz, { bevel: b, bevelSegments, curveSegments });
  if (cx !== 0 || cy !== 0 || cz !== 0) g.translate(cx, cy, cz);
  return g;
}

/**
 * Sweeps a 2D closed profile (array of THREE.Vector2 in local [u, v] plane) along a 3D Curve,
 * supporting per-station scale `(t) => [su, sv]` and clean endcaps!
 * Used for the continuous curved Magazine, ergonomic Pistol Grip, angled Forward Grip, and curved Trigger.
 */
export function createSweptGeometry(baseRing2D, spineCurve, {
  tubularSegments = 24,
  scaleFn = null,
  offsetFn = null,
  capStart = true,
  capEnd = true,
  uvScale = 4.0,
} = {}) {
  const ringCount = tubularSegments + 1;
  const ptsPerRing = baseRing2D.length;
  const frames = spineCurve.computeFrenetFrames(tubularSegments, false);

  // Stabilize Frenet frame up/normal vectors for planar XY curves so there is zero sudden flip
  const tangents = frames.tangents;
  const normals = [];
  const binormals = [];
  const refBinormal = new THREE.Vector3(0, 0, 1);

  for (let i = 0; i < ringCount; i++) {
    const tVec = tangents[i].clone().normalize();
    let bVec = refBinormal.clone();
    if (Math.abs(tVec.dot(bVec)) > 0.98) {
      bVec.set(0, 1, 0);
    }
    const nVec = new THREE.Vector3().crossVectors(bVec, tVec).normalize();
    bVec = new THREE.Vector3().crossVectors(tVec, nVec).normalize();
    normals.push(nVec);
    binormals.push(bVec);
  }

  const positions = [];
  const uvs = [];
  const indices = [];

  // Perimeter cumulative arc length for UVs
  const perimDist = [0];
  for (let j = 1; j <= ptsPerRing; j++) {
    const p0 = baseRing2D[j - 1];
    const p1 = baseRing2D[j % ptsPerRing];
    perimDist.push(perimDist[j - 1] + p0.distanceTo(p1));
  }
  const curveLength = spineCurve.getLength();

  const rings3D = [];
  for (let i = 0; i < ringCount; i++) {
    const t = i / tubularSegments;
    const center = spineCurve.getPointAt(t);
    const [su, sv] = scaleFn ? scaleFn(t) : [1, 1];
    const [ou, ov] = offsetFn ? offsetFn(t) : [0, 0];
    const nVec = normals[i];
    const bVec = binormals[i];

    const ringPts = [];
    for (let j = 0; j <= ptsPerRing; j++) {
      const p2 = baseRing2D[j % ptsPerRing];
      const u = p2.x * su + ou;
      const v = p2.y * sv + ov;
      const wx = center.x + nVec.x * u + bVec.x * v;
      const wy = center.y + nVec.y * u + bVec.y * v;
      const wz = center.z + nVec.z * u + bVec.z * v;
      positions.push(wx, wy, wz);
      uvs.push(perimDist[j] * uvScale, t * curveLength * uvScale);
      if (j < ptsPerRing) ringPts.push(new THREE.Vector3(wx, wy, wz));
    }
    rings3D.push({ center, ringPts });
  }

  const stride = ptsPerRing + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < ptsPerRing; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const addCap = (ringInfo, flip) => {
    const cIdx = positions.length / 3;
    const c = ringInfo.center;
    positions.push(c.x, c.y, c.z);
    uvs.push(0.5, 0.5);
    const startIdx = positions.length / 3;
    for (let j = 0; j < ptsPerRing; j++) {
      const p = ringInfo.ringPts[j];
      positions.push(p.x, p.y, p.z);
      uvs.push(0.5 + baseRing2D[j].x * uvScale, 0.5 + baseRing2D[j].y * uvScale);
    }
    for (let j = 0; j < ptsPerRing; j++) {
      const p0 = startIdx + j;
      const p1 = startIdx + ((j + 1) % ptsPerRing);
      if (flip) indices.push(cIdx, p1, p0);
      else indices.push(cIdx, p0, p1);
    }
  };

  if (capStart) addCap(rings3D[0], true);
  if (capEnd) addCap(rings3D[rings3D.length - 1], false);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return computeAngleWeightedNormals(geom, 48);
}

/**
 * Creates a MIL-STD-1913 Picatinny rail running along +X centered at X = startX + length/2,
 * with its base sitting at Y = 0 and rail lugs pointing toward +Y (caller can rotate/translate).
 */
export function createPicatinnyRail(length, slotCount = null, {
  baseWidth = 0.017,
  railWidth = 0.0212,
  totalHeight = 0.0085,
  lugFraction = 0.52,
  detailLevel = 'high',
} = {}) {
  const parts = [];
  // Hexagonal dovetail profile extruded along X (build in ZY then rotate so extrusion is along +X)
  const hw0 = baseWidth * 0.5;
  const hw1 = railWidth * 0.5;
  const hNeck = totalHeight * 0.34;
  const hMid = totalHeight * 0.62;
  const hBaseTop = totalHeight * 0.68;

  const baseShape = new THREE.Shape([
    new THREE.Vector2(-hw0, 0),
    new THREE.Vector2(hw0, 0),
    new THREE.Vector2(hw0, hNeck),
    new THREE.Vector2(hw1, hMid),
    new THREE.Vector2(hw1 * 0.88, hBaseTop),
    new THREE.Vector2(-hw1 * 0.88, hBaseTop),
    new THREE.Vector2(-hw1, hMid),
    new THREE.Vector2(-hw0, hNeck),
  ]);
  baseShape.closePath();
  const spine = extrudeCenteredZ(baseShape, length, { bevel: 0.0004, bevelSegments: 1, curveSegments: 1 });
  spine.rotateY(Math.PI * 0.5); // Z -> +X, X -> -Z
  parts.push(spine);

  if (detailLevel !== 'collision') {
    const count = slotCount || Math.max(3, Math.round(length / 0.010));
    const pitch = (length - 0.004) / count;
    const lugLen = pitch * lugFraction;
    const lugHeight = totalHeight * 0.38;

    const lugShape = new THREE.Shape([
      new THREE.Vector2(-hw1, 0),
      new THREE.Vector2(hw1, 0),
      new THREE.Vector2(hw1 * 0.82, lugHeight),
      new THREE.Vector2(-hw1 * 0.82, lugHeight),
    ]);
    lugShape.closePath();
    const lugProto = extrudeCenteredZ(lugShape, lugLen, {
      bevel: detailLevel === 'high' ? 0.0004 : 0.0,
      bevelSegments: 1,
      curveSegments: 1,
    });
    lugProto.rotateY(Math.PI * 0.5);

    for (let i = 0; i < count; i++) {
      const lx = -length * 0.5 + 0.002 + pitch * (i + 0.5);
      const g = lugProto.clone();
      g.translate(lx, hBaseTop - 0.0005, 0);
      parts.push(g);
    }
    lugProto.dispose();
  }

  return mergeGeometries(parts, false);
}

/**
 * Creates a clean socket-head bolt or domed rivet aligned along +Z (pointing outward at +Z, flip with rotX/Y for -Z).
 */
export function createFastener({
  type = 'rivet', // 'rivet' | 'hex' | 'slotted'
  radius = 0.0028,
  height = 0.0022,
  radialSegments = 12,
} = {}) {
  const parts = [];
  if (type === 'rivet') {
    const sphere = new THREE.SphereGeometry(radius, radialSegments, 6, 0, Math.PI * 2, 0, Math.PI * 0.52);
    sphere.scale(1, height / radius, 1);
    sphere.rotateX(Math.PI * 0.5); // dome points toward +Z
    parts.push(ensureCleanGeometry(sphere));
  } else {
    const cyl = new THREE.CylinderGeometry(radius * 0.92, radius, height, radialSegments, 1);
    cyl.rotateX(Math.PI * 0.5);
    cyl.translate(0, 0, height * 0.5);
    parts.push(ensureCleanGeometry(cyl));

    if (type === 'hex') {
      const socket = new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, height * 0.35, 6, 1);
      socket.rotateX(Math.PI * 0.5);
      socket.translate(0, 0, height * 0.92);
      parts.push(ensureCleanGeometry(socket));
    } else if (type === 'slotted') {
      const bar = new THREE.BoxGeometry(radius * 1.55, radius * 0.28, height * 0.28);
      bar.translate(0, 0, height * 1.02);
      parts.push(ensureCleanGeometry(bar));
    }
  }
  const merged = mergeGeometries(parts, false);
  applyTriplanarBoxUVs(merged, 8.0);
  return merged;
}

/**
 * Generates a LatheGeometry along the +X axis!
 * `profilePoints` is an array of `[x, radius]` pairs from rear to front.
 * Splits normals at sharp steps (> creaseDeg) while keeping cylindrical curves silky smooth!
 */
export function createLatheAlongX(profilePoints, radialSegments = 40, creaseDeg = 42, uvScale = 4.0) {
  const lathePts = profilePoints.map(([x, r]) => new THREE.Vector2(Math.max(0, r), x));
  const raw = new THREE.LatheGeometry(lathePts, radialSegments);
  // In LatheGeometry, Y is the revolution axis and radial is in XZ.
  // Rotate -90° around Z so Y -> +X!
  raw.rotateZ(-Math.PI * 0.5);
  const clean = computeAngleWeightedNormals(raw, creaseDeg);
  applyCylindricalXUVs(clean, uvScale);
  return clean;
}

/**
 * Splits vertices at hard crease angles (`creaseDeg`) while smoothly averaging normals across curved segments.
 * Prevents uniformly faceted cylinders AND prevents mushy bloated shading across flat machined faces!
 */
export function computeAngleWeightedNormals(geometry, creaseDeg = 42) {
  const nonIndexed = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  nonIndexed.deleteAttribute('normal');
  nonIndexed.computeVertexNormals();

  const pos = nonIndexed.getAttribute('position');
  const count = pos.count;
  const faceCount = Math.floor(count / 3);
  const cosThreshold = Math.cos(THREE.MathUtils.degToRad(creaseDeg));

  // Compute per-face normals
  const faceNormals = new Float32Array(faceCount * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();

  for (let f = 0; f < faceCount; f++) {
    const i0 = f * 3;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i0 + 1);
    c.fromBufferAttribute(pos, i0 + 2);
    cb.subVectors(c, b);
    ab.subVectors(a, b);
    cb.cross(ab);
    if (cb.lengthSq() > 1e-18) cb.normalize();
    faceNormals[f * 3] = cb.x;
    faceNormals[f * 3 + 1] = cb.y;
    faceNormals[f * 3 + 2] = cb.z;
  }

  // Bucket vertices by quantized position
  const buckets = new Map();
  for (let i = 0; i < count; i++) {
    const kx = Math.round(pos.getX(i) * 200000);
    const ky = Math.round(pos.getY(i) * 200000);
    const kz = Math.round(pos.getZ(i) * 200000);
    const key = `${kx},${ky},${kz}`;
    let arr = buckets.get(key);
    if (!arr) {
      arr = [];
      buckets.set(key, arr);
    }
    arr.push(i);
  }

  const outNormals = new Float32Array(count * 3);
  for (const verts of buckets.values()) {
    for (let idx = 0; idx < verts.length; idx++) {
      const vi = verts[idx];
      const fi = Math.floor(vi / 3);
      const fnx = faceNormals[fi * 3];
      const fny = faceNormals[fi * 3 + 1];
      const fnz = faceNormals[fi * 3 + 2];

      let sx = fnx;
      let sy = fny;
      let sz = fnz;

      for (let j = 0; j < verts.length; j++) {
        if (j === idx) continue;
        const vj = verts[j];
        const fj = Math.floor(vj / 3);
        if (fj === fi) continue;
        const gnx = faceNormals[fj * 3];
        const gny = faceNormals[fj * 3 + 1];
        const gnz = faceNormals[fj * 3 + 2];
        if (fnx * gnx + fny * gny + fnz * gnz >= cosThreshold) {
          sx += gnx;
          sy += gny;
          sz += gnz;
        }
      }
      const len = Math.hypot(sx, sy, sz) || 1;
      outNormals[vi * 3] = sx / len;
      outNormals[vi * 3 + 1] = sy / len;
      outNormals[vi * 3 + 2] = sz / len;
    }
  }

  nonIndexed.setAttribute('normal', new THREE.BufferAttribute(outNormals, 3));
  nonIndexed.normalizeNormals();
  if (!nonIndexed.getAttribute('uv')) {
    applyTriplanarBoxUVs(nonIndexed, 4.0);
  }
  return nonIndexed;
}

export function ensureCleanGeometry(geom, creaseDeg = 44) {
  return computeAngleWeightedNormals(geom, creaseDeg);
}

/**
 * Applies clean meter-scaled box UVs so normal/roughness/grain textures have uniform texel density.
 */
export function applyTriplanarBoxUVs(geometry, scale = 4.0) {
  const pos = geometry.getAttribute('position');
  let norm = geometry.getAttribute('normal');
  if (!norm) {
    geometry.computeVertexNormals();
    norm = geometry.getAttribute('normal');
  }
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    if (nz >= nx && nz >= ny) {
      uvs[i * 2] = x * scale + 0.5;
      uvs[i * 2 + 1] = y * scale + 0.5;
    } else if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x * scale + 0.5;
      uvs[i * 2 + 1] = z * scale + 0.5;
    } else {
      uvs[i * 2] = z * scale + 0.5;
      uvs[i * 2 + 1] = y * scale + 0.5;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geometry;
}

export function applyCylindricalXUVs(geometry, scale = 4.0) {
  const pos = geometry.getAttribute('position');
  const count = pos.count;
  const uvs = new Float32Array(count * 2);
  const twoPi = Math.PI * 2;

  // Unwrap cylindrical angle per-triangle on non-indexed soup so triangles straddling ±pi never wrap backwards!
  if (!geometry.index && count % 3 === 0) {
    for (let i = 0; i < count; i += 3) {
      const xs = [pos.getX(i), pos.getX(i + 1), pos.getX(i + 2)];
      const ys = [pos.getY(i), pos.getY(i + 1), pos.getY(i + 2)];
      const zs = [pos.getZ(i), pos.getZ(i + 1), pos.getZ(i + 2)];
      const rs = [Math.hypot(ys[0], zs[0]), Math.hypot(ys[1], zs[1]), Math.hypot(ys[2], zs[2])];
      const rawA = [
        Math.atan2(zs[0], ys[0]) / twoPi + 0.5,
        Math.atan2(zs[1], ys[1]) / twoPi + 0.5,
        Math.atan2(zs[2], ys[2]) / twoPi + 0.5,
      ];

      // Stabilize near-axis pole vertices so cap triangles don't trigger false seam wraps
      let validSum = 0;
      let validCnt = 0;
      for (let k = 0; k < 3; k++) {
        if (rs[k] > 2e-4) {
          validSum += rawA[k];
          validCnt++;
        }
      }
      if (validCnt > 0 && validCnt < 3) {
        const avgA = validSum / validCnt;
        for (let k = 0; k < 3; k++) {
          if (rs[k] <= 2e-4) rawA[k] = avgA;
        }
      }

      const minA = Math.min(rawA[0], rawA[1], rawA[2]);
      const maxA = Math.max(rawA[0], rawA[1], rawA[2]);
      if (maxA - minA > 0.5) {
        for (let k = 0; k < 3; k++) {
          if (rawA[k] < 0.5) rawA[k] += 1.0;
        }
      }

      for (let k = 0; k < 3; k++) {
        const vi = i + k;
        uvs[vi * 2] = xs[k] * scale;
        uvs[vi * 2 + 1] = rawA[k] * Math.max(0.08, rs[k] * twoPi * scale);
      }
    }
  } else {
    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const angle = Math.atan2(z, y) / twoPi + 0.5;
      const r = Math.hypot(y, z);
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = angle * Math.max(0.08, r * twoPi * scale);
    }
  }

  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geometry;
}

// --- Deterministic 3D Value Noise & Curvature Vertex-Color Baker (`COLOR_0`) ---
const TACTICAL_VCOLOR_MATS = new Set([
  'coatedSteel',
  'anodizedAluminum',
  'darkPolymer',
  'bakeliteWood',
  'exposedMetal',
]);

function hash3(ix, iy, iz) {
  let h = (ix * 374761393 + iy * 668265263 + iz * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise3(x, y, z) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fy = y - y0;
  const fz = z - z0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const sz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(x0, y0, z0);
  const n100 = hash3(x0 + 1, y0, z0);
  const n010 = hash3(x0, y0 + 1, z0);
  const n110 = hash3(x0 + 1, y0 + 1, z0);
  const n001 = hash3(x0, y0, z0 + 1);
  const n101 = hash3(x0 + 1, y0, z0 + 1);
  const n011 = hash3(x0, y0 + 1, z0 + 1);
  const n111 = hash3(x0 + 1, y0 + 1, z0 + 1);

  const nx00 = n000 + (n100 - n000) * sx;
  const nx10 = n010 + (n110 - n010) * sx;
  const nx01 = n001 + (n101 - n001) * sx;
  const nx11 = n011 + (n111 - n011) * sx;
  const nxy0 = nx00 + (nx10 - nx00) * sy;
  const nxy1 = nx01 + (nx11 - nx01) * sy;
  return nxy0 + (nxy1 - nxy0) * sz;
}

function fbm3(x, y, z, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = x;
  let fy = y;
  let fz = z;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise3(fx, fy, fz) * amp;
    norm += amp;
    amp *= 0.5;
    fx = fx * 2.03 + 13.7;
    fy = fy * 2.03 - 7.9;
    fz = fz * 2.03 + 5.3;
  }
  return sum / norm;
}

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

/**
 * Bakes deterministic 3D cavity occlusion & organic broken-up gunsmith convex edge wear into
 * glTF-standard `COLOR_0` (`color` Float32BufferAttribute, itemSize = 3) for solid PBR meshes.
 */
export function bakeTacticalVertexColors(geometry, matKey, componentPrefix = '') {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.count < 3) return geometry;

  const vertCount = pos.count;
  const faceCount = Math.floor(vertCount / 3);

  // 1. Quantize unique 3D vertex positions (`0.01 mm` grid) & compute face normals / centroids
  const qIds = new Int32Array(vertCount);
  const keyToQId = new Map();
  const qCoords = [];
  for (let i = 0; i < vertCount; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const kx = Math.round(x * 100000);
    const ky = Math.round(y * 100000);
    const kz = Math.round(z * 100000);
    const key = `${kx},${ky},${kz}`;
    let qid = keyToQId.get(key);
    if (qid === undefined) {
      qid = qCoords.length / 3;
      keyToQId.set(key, qid);
      qCoords.push(x, y, z);
    }
    qIds[i] = qid;
  }

  const numUnique = qCoords.length / 3;
  const faceNormals = new Float32Array(faceCount * 3);
  const faceCentroids = new Float32Array(faceCount * 3);
  const faceAreas = new Float32Array(faceCount);
  const edgeMap = new Map();
  const vertFaces = Array.from({ length: numUnique }, () => []);
  const qNeighbors = Array.from({ length: numUnique }, () => []);

  const ax = new THREE.Vector3();
  const bx = new THREE.Vector3();
  const cx = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const nrm = new THREE.Vector3();

  for (let f = 0; f < faceCount; f++) {
    const i0 = f * 3;
    ax.fromBufferAttribute(pos, i0);
    bx.fromBufferAttribute(pos, i0 + 1);
    cx.fromBufferAttribute(pos, i0 + 2);

    faceCentroids[i0] = (ax.x + bx.x + cx.x) / 3;
    faceCentroids[i0 + 1] = (ax.y + bx.y + cx.y) / 3;
    faceCentroids[i0 + 2] = (ax.z + bx.z + cx.z) / 3;

    ab.subVectors(bx, ax);
    ac.subVectors(cx, ax);
    nrm.crossVectors(ab, ac);
    const crossLen = nrm.length();
    faceAreas[f] = crossLen * 0.5;
    if (crossLen > 1e-9) nrm.divideScalar(crossLen);
    faceNormals[i0] = nrm.x;
    faceNormals[i0 + 1] = nrm.y;
    faceNormals[i0 + 2] = nrm.z;

    const q0 = qIds[i0];
    const q1 = qIds[i0 + 1];
    const q2 = qIds[i0 + 2];
    if (q0 === q1 || q1 === q2 || q2 === q0) continue;

    vertFaces[q0].push(f);
    vertFaces[q1].push(f);
    vertFaces[q2].push(f);

    const triQ = [q0, q1, q2];
    for (let e = 0; e < 3; e++) {
      const qa = triQ[e];
      const qb = triQ[(e + 1) % 3];
      const qOpp = triQ[(e + 2) % 3];
      const eKey = qa < qb ? `${qa}_${qb}` : `${qb}_${qa}`;
      let list = edgeMap.get(eKey);
      if (!list) {
        list = [];
        edgeMap.set(eKey, list);
        qNeighbors[qa].push(qb);
        qNeighbors[qb].push(qa);
      }
      list.push({ f, qa, qb, qOpp });
    }
  }

  // 2. Accumulate signed dihedral curvature across shared edges & co-located contact vertices
  const rawConcave = new Float32Array(numUnique);
  const rawConvex = new Float32Array(numUnique);

  const deg18 = THREE.MathUtils.degToRad(18);
  const deg20 = THREE.MathUtils.degToRad(20);
  const deg105 = THREE.MathUtils.degToRad(105);

  for (const inc of edgeMap.values()) {
    if (inc.length < 2) continue;
    const e0 = inc[0];
    const e1 = inc[1];
    const fA = e0.f;
    const fB = e1.f;
    const nAx = faceNormals[fA * 3];
    const nAy = faceNormals[fA * 3 + 1];
    const nAz = faceNormals[fA * 3 + 2];
    const nBx = faceNormals[fB * 3];
    const nBy = faceNormals[fB * 3 + 1];
    const nBz = faceNormals[fB * 3 + 2];

    const dotN = THREE.MathUtils.clamp(nAx * nBx + nAy * nBy + nAz * nBz, -1.0, 1.0);
    const angle = Math.acos(dotN);
    if (angle < deg18) continue;

    // Measure exact signed dihedral direction from the shared edge midpoint into opposite vertex of fB
    const mx = 0.5 * (qCoords[e0.qa * 3] + qCoords[e0.qb * 3]);
    const my = 0.5 * (qCoords[e0.qa * 3 + 1] + qCoords[e0.qb * 3 + 1]);
    const mz = 0.5 * (qCoords[e0.qa * 3 + 2] + qCoords[e0.qb * 3 + 2]);

    const vx = qCoords[e1.qOpp * 3] - mx;
    const vy = qCoords[e1.qOpp * 3 + 1] - my;
    const vz = qCoords[e1.qOpp * 3 + 2] - mz;
    const vLen = Math.hypot(vx, vy, vz);
    if (vLen < 1e-7) continue;

    // Also double-check centroid displacement `(cB - cA) · nA` for robustness
    const cdx = faceCentroids[fB * 3] - faceCentroids[fA * 3];
    const cdy = faceCentroids[fB * 3 + 1] - faceCentroids[fA * 3 + 1];
    const cdz = faceCentroids[fB * 3 + 2] - faceCentroids[fA * 3 + 2];
    const signEdge = (vx * nAx + vy * nAy + vz * nAz) / vLen;
    const signCent = cdx * nAx + cdy * nAy + cdz * nAz;

    if (signEdge > 0.015 || (Math.abs(signEdge) <= 0.015 && signCent > 1e-5)) {
      // Concave crevice (louver root, Picatinny T-slot, turret pocket, witness-rib root, mid-seam groove)
      const w = THREE.MathUtils.clamp((angle - deg18) / 1.22, 0.0, 1.15);
      rawConcave[e0.qa] += w;
      rawConcave[e0.qb] += w;
    } else if ((signEdge < -0.015 || signCent < -1e-5) && angle > deg20 && angle < deg105) {
      // Convex machined / stamped edge (`20 deg .. 105 deg`)
      const normAng = THREE.MathUtils.clamp((angle - deg20) / (deg105 - deg20), 0.0, 1.0);
      const w = Math.sin(normAng * Math.PI * 0.85);
      rawConvex[e0.qa] = Math.max(rawConvex[e0.qa], w);
      rawConvex[e0.qb] = Math.max(rawConvex[e0.qb], w);
    }
  }

  // Also capture vertex-only contact crevices (e.g. rivet domes & Picatinny lugs meeting base plates)
  for (let q = 0; q < numUnique; q++) {
    const faces = vertFaces[q];
    if (faces.length < 2 || faces.length > 28) continue;
    for (let a = 0; a < faces.length; a++) {
      const fA = faces[a];
      const nAx = faceNormals[fA * 3];
      const nAy = faceNormals[fA * 3 + 1];
      const nAz = faceNormals[fA * 3 + 2];
      for (let b = a + 1; b < faces.length; b++) {
        const fB = faces[b];
        const dotN = THREE.MathUtils.clamp(
          nAx * faceNormals[fB * 3] + nAy * faceNormals[fB * 3 + 1] + nAz * faceNormals[fB * 3 + 2],
          -1.0,
          1.0
        );
        const ang = Math.acos(dotN);
        if (ang > 0.40) {
          const cdx = faceCentroids[fB * 3] - faceCentroids[fA * 3];
          const cdy = faceCentroids[fB * 3 + 1] - faceCentroids[fA * 3 + 1];
          const cdz = faceCentroids[fB * 3 + 2] - faceCentroids[fA * 3 + 2];
          if (cdx * nAx + cdy * nAy + cdz * nAz > 2e-5) {
            rawConcave[q] += 0.18 * THREE.MathUtils.clamp((ang - 0.40) / 1.2, 0.0, 1.0);
          }
        }
      }
    }
  }

  // Soft 1-ring feather pass on cavity occlusion so AO transitions smoothly out of tight recesses
  const smoothConcave = new Float32Array(numUnique);
  for (let q = 0; q < numUnique; q++) {
    const nbrs = qNeighbors[q];
    if (nbrs.length === 0) {
      smoothConcave[q] = rawConcave[q];
      continue;
    }
    let sum = rawConcave[q] * 0.68;
    let inv = 0.32 / nbrs.length;
    for (let k = 0; k < nbrs.length; k++) {
      sum += rawConcave[nbrs[k]] * inv;
    }
    smoothConcave[q] = sum;
  }

  // Axial bounds for Suppressor_coatedSteel thermal/soot profile (works in both local & world X!)
  const isSuppressorSteel = componentPrefix === 'Suppressor' && matKey === 'coatedSteel';
  let xMin = Infinity;
  let xMax = -Infinity;
  if (isSuppressorSteel) {
    for (let q = 0; q < numUnique; q++) {
      const x = qCoords[q * 3];
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
    }
  }
  const suppWorldOffset = isSuppressorSteel && xMax < 0.32 ? 0.162 : 0.0;

  // Material-specific convex edge-wear lift amplitudes (0 in unworn patches -> +12%..+26% on high-touch patches!)
  let maxLift = 0.12;
  if (matKey === 'coatedSteel') {
    maxLift = 0.26;
  } else if (matKey === 'anodizedAluminum') {
    maxLift = 0.25;
  } else if (matKey === 'exposedMetal') {
    maxLift = 0.16;
  } else if (matKey === 'darkPolymer' || matKey === 'bakeliteWood') {
    maxLift = 0.055;
  }

  // 3. Evaluate per-unique-vertex cavity & edge-lift components, keeping broad flat interiors at ~1.00 neutral!
  const qCav = new Float32Array(numUnique);
  const qLift = new Float32Array(numUnique);
  for (let q = 0; q < numUnique; q++) {
    const px = qCoords[q * 3];
    const py = qCoords[q * 3 + 1];
    const pz = qCoords[q * 3 + 2];

    const cavFactor = 1.0 - 0.28 * (1.0 - Math.exp(-smoothConcave[q] * 0.75));
    qCav[q] = cavFactor;

    const conv = rawConvex[q];
    if (conv > 1e-4) {
      const nMacro = fbm3(px * 42.0, py * 42.0, pz * 42.0, 3);
      const nFine = fbm3(px * 132.0 + 19.1, py * 132.0 - 11.3, pz * 132.0 + 7.7, 2);
      const wearPatch = smoothstep(0.38, 0.78, nMacro * 0.68 + nFine * 0.32);
      qLift[q] = conv * maxLift * wearPatch * cavFactor;
    }
  }

  const colors = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    const f = Math.floor(i / 3);
    const q = qIds[i];
    const px = qCoords[q * 3];
    const cavFactor = qCav[q];
    // Keep full edge wear on bevel strips / tight rims (`area < 25 mm^2`), tapering off across broad flat plates (`> 90 mm^2`)!
    const flatAtten = 1.0 - 0.78 * smoothstep(0.000025, 0.000095, faceAreas[f]);
    const edgeLift = qLift[q] * flatAtten;

    let r = cavFactor + edgeLift;
    let g = cavFactor + edgeLift;
    let b = cavFactor + edgeLift;

    if (edgeLift > 0.02) {
      if (matKey === 'coatedSteel' || matKey === 'anodizedAluminum') {
        r -= edgeLift * 0.04;
        b += edgeLift * 0.06;
      } else if (matKey === 'bakeliteWood') {
        r += edgeLift * 0.10;
        b -= edgeLift * 0.08;
      }
    }

    if (isSuppressorSteel) {
      const wx = px + suppWorldOffset;
      const muzzleSoot = smoothstep(0.388, 0.419, wx);
      const rearSoot = 1.0 - smoothstep(0.159, 0.176, wx);
      const midHeat = Math.exp(-Math.pow((wx - 0.285) / 0.058, 2));
      const sootMul = (1.0 - 0.12 * muzzleSoot) * (1.0 - 0.11 * rearSoot);
      r = r * sootMul * (1.0 + 0.035 * midHeat);
      g = g * sootMul * (1.0 + 0.028 * midHeat);
      b = b * sootMul * (1.0 + 0.015 * midHeat);
    }

    colors[i * 3] = THREE.MathUtils.clamp(r, 0.68, 1.28);
    colors[i * 3 + 1] = THREE.MathUtils.clamp(g, 0.68, 1.28);
    colors[i * 3 + 2] = THREE.MathUtils.clamp(b, 0.68, 1.28);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

/**
 * Helper to batch static geometry buffers per material key inside a component group,
 * minimizing draw calls while keeping independent component selection and clean mesh names.
 */
export function buildMergedMeshes(buckets, materials, componentPrefix, castShadow = true) {
  const meshes = [];
  for (const [matKey, geomList] of Object.entries(buckets)) {
    if (!geomList || geomList.length === 0) continue;
    const normalized = geomList.map((g) => {
      const ng = g.index ? g.toNonIndexed() : g.clone();
      if (!ng.getAttribute('normal')) ng.computeVertexNormals();
      if (!ng.getAttribute('uv')) applyTriplanarBoxUVs(ng, 4.0);
      // Strip extra attributes like uv1/color before merging so all primitives share identical layout
      for (const attrName of Object.keys(ng.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          ng.deleteAttribute(attrName);
        }
      }
      return ng;
    });
    const merged = normalized.length === 1 ? normalized[0] : mergeGeometries(normalized, false);
    if (TACTICAL_VCOLOR_MATS.has(matKey)) {
      bakeTacticalVertexColors(merged, matKey, componentPrefix);
    }
    const mat = materials[matKey] || materials.coatedSteel || materials.clay;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = `${componentPrefix}_${matKey}`;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
    meshes.push(mesh);
  }
  return meshes;
}
