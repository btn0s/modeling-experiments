#!/usr/bin/env node
/**
 * Deterministic Portable AAA Gunsmith PBR Texture Generator (`public/textures/*.png`).
 * Produces glTF 2.0 standard-compliant Albedo, Packed ORM (`R = micro-AO`, `G = roughness`,
 * `B = metalness`), and Tangent-Space Normal PNG maps:
 *   - 1024x1024 tileable maps for Coated Steel, Anodized Aluminum, and Dark Tactical Polymer
 *   - 2048x2048 high-definition clamped maps for Soviet AG-4S Bakelite/Wood and RGBA Laser Markings
 * Pure Node.js (`node:zlib`) with zero native dependencies for 100% reproducible portability.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve('public/textures');
fs.mkdirSync(outDir, { recursive: true });

// --- Minimal Pure-JS PNG Encoder (RGB / RGBA) ---
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, crcInput, crcBuf]);
}
function writePng(filePath, width, height, rgba, channels = 4) {
  const colorType = channels === 4 ? 6 : 2;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowStride = width * channels + 1;
  const raw = Buffer.alloc(rowStride * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * rowStride;
    raw[rowOff] = 0; // Filter type 0
    const srcRow = y * width * 4;
    if (channels === 4) {
      for (let x = 0; x < width; x++) {
        const src = srcRow + x * 4;
        const dst = rowOff + 1 + x * 4;
        raw[dst] = rgba[src];
        raw[dst + 1] = rgba[src + 1];
        raw[dst + 2] = rgba[src + 2];
        raw[dst + 3] = rgba[src + 3];
      }
    } else {
      for (let x = 0; x < width; x++) {
        const src = srcRow + x * 4;
        const dst = rowOff + 1 + x * 3;
        raw[dst] = rgba[src];
        raw[dst + 1] = rgba[src + 1];
        raw[dst + 2] = rgba[src + 2];
      }
    }
  }
  const compressed = zlib.deflateSync(raw, { level: 4 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(filePath, png);
}

// --- Tileable Hash & Value Noise ---
function hash2(x, y, seed = 1) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function smoothNoiseTile(u, v, periodX, periodY, seed) {
  const x = u * periodX;
  const y = v * periodY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const ix0 = ((x0 % periodX) + periodX) % periodX;
  const iy0 = ((y0 % periodY) + periodY) % periodY;
  const ix1 = (ix0 + 1) % periodX;
  const iy1 = (iy0 + 1) % periodY;

  const n00 = hash2(ix0, iy0, seed);
  const n10 = hash2(ix1, iy0, seed);
  const n01 = hash2(ix0, iy1, seed);
  const n11 = hash2(ix1, iy1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}
function fbmTile(u, v, basePeriodX, basePeriodY, octaves = 4, seed = 1) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = basePeriodX;
  let py = basePeriodY;
  for (let i = 0; i < octaves; i++) {
    sum += smoothNoiseTile(u, v, px, py, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}
function smoothStep(e0, e1, t) {
  const k = Math.max(0, Math.min(1, (t - e0) / (e1 - e0)));
  return k * k * (3 - 2 * k);
}

function heightToNormalMap(heightField, size, strength = 2.0, clampEdges = false) {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = clampEdges ? Math.max(0, y - 1) : (y - 1 + size) % size;
    const yp = clampEdges ? Math.min(size - 1, y + 1) : (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = clampEdges ? Math.max(0, x - 1) : (x - 1 + size) % size;
      const xp = clampEdges ? Math.min(size - 1, x + 1) : (x + 1) % size;
      const dx = (heightField[y * size + xp] - heightField[y * size + xm]) * strength;
      const dy = (heightField[yp * size + x] - heightField[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      const idx = (y * size + x) * 4;
      out[idx] = clampByte(((nx / len) * 0.5 + 0.5) * 255);
      out[idx + 1] = clampByte(((ny / len) * 0.5 + 0.5) * 255);
      out[idx + 2] = clampByte(((nz / len) * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  return out;
}

/**
 * Rasterizes seamlessly tileable, tapered sub-pixel gunsmith handling hairlines
 * into a `Float32Array(size * size)` mask in `[0..1]`.
 */
function bakeTileableHairlines(size, count, seed, { minLen = 14, maxLen = 58, maxRadius = 0.85 } = {}) {
  const field = new Float32Array(size * size);
  for (let i = 0; i < count; i++) {
    const x0 = hash2(i, 1, seed) * size;
    const y0 = hash2(i, 2, seed) * size;
    // Favor shallow longitudinal/handling angles with occasional cross-wipes
    const mode = hash2(i, 3, seed);
    const baseAngle = mode < 0.72
      ? (hash2(i, 4, seed) - 0.5) * 0.68
      : (hash2(i, 4, seed) - 0.5) * Math.PI;
    const len = minLen + hash2(i, 5, seed) * (maxLen - minLen);
    const bend = (hash2(i, 6, seed) - 0.5) * len * 0.16;
    const radius = 0.48 + hash2(i, 7, seed) * (maxRadius - 0.48);
    const peak = 0.55 + hash2(i, 8, seed) * 0.45;

    const dx = Math.cos(baseAngle) * len;
    const dy = Math.sin(baseAngle) * len;
    const nx = -Math.sin(baseAngle);
    const ny = Math.cos(baseAngle);

    const steps = Math.max(16, Math.ceil(len * 1.6));
    const pad = Math.ceil(radius + 1.5);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const taper = Math.sin(Math.PI * t);
      if (taper <= 0.02) continue;
      const arc = 4 * t * (1 - t) * bend;
      const cx = x0 + dx * t + nx * arc;
      const cy = y0 + dy * t + ny * arc;
      const effR = radius * (0.35 + 0.65 * taper);

      const ixMin = Math.floor(cx - pad);
      const ixMax = Math.ceil(cx + pad);
      const iyMin = Math.floor(cy - pad);
      const iyMax = Math.ceil(cy + pad);
      for (let py = iyMin; py <= iyMax; py++) {
        const wy = ((py % size) + size) % size;
        for (let px = ixMin; px <= ixMax; px++) {
          const wx = ((px % size) + size) % size;
          const dist = Math.hypot(px - cx, py - cy);
          const cov = Math.max(0, Math.min(1, effR + 0.55 - dist)) * taper * peak;
          if (cov > field[wy * size + wx]) {
            field[wy * size + wx] = cov;
          }
        }
      }
    }
  }
  return field;
}

const SIZE_1K = 1024;
const SIZE_2K = 2048;

// ============================================================================
// 1. Coated Steel (`1024x1024` Tileable Albedo + Packed ORM + Normal)
//    Russian dark charcoal-olive nigrosine/phosphate steel (#272a27 base) with
//    oil-wipe clouds, micro-pitting grain, directional draw/lathe micro-grooves,
//    and sparse burnished gunmetal handling hairlines/scuffs.
// ============================================================================
{
  const S = SIZE_1K;
  const albedo = new Uint8Array(S * S * 4);
  const orm = new Uint8Array(S * S * 4);
  const height = new Float32Array(S * S);
  const hairlines = bakeTileableHairlines(S, 58, 505, { minLen: 16, maxLen: 64, maxRadius: 0.88 });

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;

      // Broad gun-oil wipe clouds (oiled thumb-rubbed zones vs dry matte phosphate)
      const oilCloud = fbmTile(u, v, 5, 5, 4, 101) * 0.65 + fbmTile(u, v, 9, 7, 3, 107) * 0.35;
      const oiled = smoothStep(0.30, 0.72, oilCloud);

      // Crystalline manganese-phosphate micro-pitting & fine axial draw/lathe micro-grooves
      const pit = fbmTile(u, v, 80, 80, 3, 202);
      const fineGrain = smoothNoiseTile(u, v, 256, 256, 211);
      const latheAxial = fbmTile(u, v, 8, 208, 2, 303);
      const latheCross = fbmTile(u, v, 64, 64, 2, 309);
      const drawGroove = latheAxial * 0.72 + latheCross * 0.28;

      // Subtle handling burnish rub clouds + razor-thin tapered gunmetal hairlines
      const rubCluster = smoothStep(0.64, 0.84, fbmTile(u, v, 6, 6, 3, 404));
      const rubDetail = smoothStep(0.56, 0.82, fbmTile(u, v, 20, 20, 3, 541));
      const rubScuff = rubCluster * rubDetail * 0.34;
      const scratch = hairlines[y * S + x];
      const scuff = Math.min(1.0, Math.max(scratch, rubScuff));

      const h = (pit - 0.5) * 0.42 + (fineGrain - 0.5) * 0.24 + (drawGroove - 0.5) * 0.30 - scratch * 0.42;
      height[y * S + x] = h;

      // Dark charcoal-olive nigrosine/phosphate (#272a27 = [39, 42, 39])
      // Albedo stays restrained and natural on hairlines (+15..20 RGB) while ORM drives metallic glint!
      const microVar = (pit - 0.5) * 5.2 + (fineGrain - 0.5) * 2.6 + (drawGroove - 0.5) * 2.4;
      const oilDarken = (oiled - 0.5) * -5.8;
      const baseR = 39.0 + oilDarken + microVar + rubScuff * 8.0 + scratch * 17.0;
      const baseG = 42.0 + oilDarken + microVar * 1.04 + rubScuff * 8.5 + scratch * 18.5;
      const baseB = 38.5 + oilDarken + microVar + rubScuff * 10.0 + scratch * 22.0;

      // ORM:
      //   R = micro-AO (phosphate micro-pits & hairline valleys)
      //   G = physical roughness: 105..188 (0.41 oiled -> 0.74 dry phosphate), dropping to ~76 (0.30) on bare steel hairlines
      //   B = physical metalness: 33..46 (0.13..0.18 matte phosphate coating), spiking to ~215 (0.84) on bare steel hairlines!
      const aoR = 236 + (pit - 0.5) * 32 + (fineGrain - 0.5) * 14 - scratch * 20;
      const coatRough = 188 - oiled * 82 + (pit - 0.5) * 14 + (drawGroove - 0.5) * 10;
      const roughG = coatRough * (1.0 - scuff) + 76.0 * scuff;
      const coatMetal = 38.0 + oiled * 7.0 + (pit - 0.5) * 6.0;
      const metalB = coatMetal * (1.0 - scuff) + 215.0 * scuff;

      const idx = (y * S + x) * 4;
      albedo[idx] = clampByte(baseR);
      albedo[idx + 1] = clampByte(baseG);
      albedo[idx + 2] = clampByte(baseB);
      albedo[idx + 3] = 255;

      orm[idx] = clampByte(aoR);
      orm[idx + 1] = clampByte(roughG);
      orm[idx + 2] = clampByte(metalB);
      orm[idx + 3] = 255;
    }
  }
  writePng(path.join(outDir, 'steel_albedo.png'), S, S, albedo, 3);
  writePng(path.join(outDir, 'steel_roughness.png'), S, S, orm, 3);
  writePng(path.join(outDir, 'steel_normal.png'), S, S, heightToNormalMap(height, S, 0.90), 3);
}

// ============================================================================
// 2. Anodized Machined Aluminum (`1024x1024` Tileable Albedo + Packed ORM + Normal)
//    Rich dark graphite-slate Type III hard-coat anodizing (#23262b / RGB ~35-43),
//    fine bead-blast + CNC endmill toolpath micro-normals, ceramic-oxide metalness
//    (~0.22) with sparse silver-slate edge/handling breakthroughs (B=0.86, G=0.26).
// ============================================================================
{
  const S = SIZE_1K;
  const albedo = new Uint8Array(S * S * 4);
  const orm = new Uint8Array(S * S * 4);
  const height = new Float32Array(S * S);
  const hairlines = bakeTileableHairlines(S, 38, 619, { minLen: 12, maxLen: 44, maxRadius: 0.78 });

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;

      const oilCloud = fbmTile(u, v, 6, 6, 4, 601);
      const oiled = smoothStep(0.30, 0.72, oilCloud);
      const beadFine = smoothNoiseTile(u, v, 256, 256, 602);
      const beadMed = fbmTile(u, v, 112, 112, 2, 605);
      const bead = beadFine * 0.62 + beadMed * 0.38;

      // Subtle periodic CNC endmill micro-striations
      const warpCnc = fbmTile(u, v, 6, 6, 2, 609) * 0.8;
      const cncWave = Math.sin((u * 128.0 + v * 16.0 + warpCnc) * Math.PI * 2) * 0.5 + 0.5;

      // Sparse microscopic silver-slate handling breakthroughs
      const wearCluster = smoothStep(0.68, 0.86, fbmTile(u, v, 8, 8, 3, 613));
      const wearRub = smoothStep(0.62, 0.86, fbmTile(u, v, 28, 28, 2, 629)) * wearCluster * 0.28;
      const scratch = hairlines[y * S + x];
      const scuff = Math.min(1.0, Math.max(scratch, wearRub));

      height[y * S + x] = (bead - 0.5) * 0.36 + (cncWave - 0.5) * 0.14 - scratch * 0.30;

      // Rich dark graphite-slate Type III hard-coat (#23262b = [35, 38, 43])
      const shade = (oiled - 0.5) * -4.4 + (bead - 0.5) * 3.8 + (cncWave - 0.5) * 1.4;
      const r = 36.5 + shade + wearRub * 7.0 + scratch * 16.0;
      const g = 39.0 + shade + wearRub * 8.0 + scratch * 18.0;
      const b = 43.5 + shade + wearRub * 9.5 + scratch * 21.5;

      const aoR = 238 + (bead - 0.5) * 28 - scratch * 16;
      const baseRough = 168.0 - oiled * 66.0 + (bead - 0.5) * 12.0; // G: 0.40..0.66
      const roughG = baseRough * (1.0 - scuff) + 66.0 * scuff;      // -> 0.26 on scuff
      const baseMetal = 56.0 + (oiled - 0.5) * 6.0;                 // B: ~0.22 ceramic oxide
      const metalB = baseMetal * (1.0 - scuff) + 219.0 * scuff;     // -> 0.86 on scuff

      const idx = (y * S + x) * 4;
      albedo[idx] = clampByte(r);
      albedo[idx + 1] = clampByte(g);
      albedo[idx + 2] = clampByte(b);
      albedo[idx + 3] = 255;

      orm[idx] = clampByte(aoR);
      orm[idx + 1] = clampByte(roughG);
      orm[idx + 2] = clampByte(metalB);
      orm[idx + 3] = 255;
    }
  }
  writePng(path.join(outDir, 'alu_albedo.png'), S, S, albedo, 3);
  writePng(path.join(outDir, 'alu_roughness.png'), S, S, orm, 3);
  writePng(path.join(outDir, 'alu_normal.png'), S, S, heightToNormalMap(height, S, 0.85), 3);
}

// ============================================================================
// 3. Dark Tactical Polymer & Rubber (`1024x1024` Tileable Albedo + Packed ORM + Normal)
//    Deep charcoal-plum-black (#18191c), crisp EDM mold-stipple micro-bump,
//    pure dielectric metalness (B=0.02), and satin glass-filled polyamide
//    roughness breakup (G: 0.50-0.74 with fiberglass flow clouds & satin rubs).
// ============================================================================
{
  const S = SIZE_1K;
  const albedo = new Uint8Array(S * S * 4);
  const orm = new Uint8Array(S * S * 4);
  const height = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;

      const flowCloud = fbmTile(u, v, 5, 14, 4, 701) * 0.65 + fbmTile(u, v, 10, 10, 3, 703) * 0.35;
      const stippleFine = smoothNoiseTile(u, v, 320, 320, 702);
      const stippleMed = fbmTile(u, v, 128, 128, 2, 707);
      const stipple = stippleFine * 0.65 + stippleMed * 0.35;

      // Subtle handling rub streaks on polyamide magazine/grip flanks
      const rubMask = smoothStep(0.64, 0.84, fbmTile(u, v, 8, 8, 3, 711));
      const rubStreak = smoothStep(0.72, 0.90, fbmTile(u, v, 48, 8, 2, 719)) * rubMask;

      height[y * S + x] = (stipple - 0.5) * 0.44 + (flowCloud - 0.5) * 0.14 - rubStreak * 0.16;

      // Deep charcoal-plum-black (#18191c = [24, 25, 28])
      const mod = (flowCloud - 0.5) * 5.0 + (stipple - 0.5) * 3.0 + rubStreak * 5.5;
      const idx = (y * S + x) * 4;
      albedo[idx] = clampByte(24.5 + mod);
      albedo[idx + 1] = clampByte(25.0 + mod * 0.96);
      albedo[idx + 2] = clampByte(28.0 + mod * 1.05);
      albedo[idx + 3] = 255;

      const aoR = 236 + (stipple - 0.5) * 34;
      const flowT = smoothStep(0.25, 0.78, flowCloud);
      const roughG = 188.0 - flowT * 58.0 + (stipple - 0.5) * 14.0 - rubStreak * 20.0; // 0.46..0.74 satin polyamide

      orm[idx] = clampByte(aoR);
      orm[idx + 1] = clampByte(roughG);
      orm[idx + 2] = 5; // Pure dielectric B ≈ 0.02
      orm[idx + 3] = 255;
    }
  }
  writePng(path.join(outDir, 'polymer_albedo.png'), S, S, albedo, 3);
  writePng(path.join(outDir, 'polymer_roughness.png'), S, S, orm, 3);
  writePng(path.join(outDir, 'polymer_normal.png'), S, S, heightToNormalMap(height, S, 0.95), 3);
}

// ============================================================================
// 4. Soviet AG-4S Bakelite & Laminated Wood (`2048x2048` Clamped Albedo + ORM + Normal)
//    - Left half (u < 0.49): deep rich amber-oxblood swirled phenolic glass-fiber
//      resin streaks, glossy palm-rubbed zones (G≈0.34) vs fibrous pale-amber worn
//      collar/pommel edges (G≈0.66), B=0.02.
//    - Right half (u >= 0.52): razor-sharp 11 x 28 4-faceted diamond checkering
//      with deep V-groove AO & normal crispness.
// ============================================================================
{
  const S = SIZE_2K;
  const albedo = new Uint8Array(S * S * 4);
  const orm = new Uint8Array(S * S * 4);
  const height = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    const vPng = y / S;
    const vUv = 1.0 - vPng;

    for (let x = 0; x < S; x++) {
      const u = x / S;

      // Deep swirled AG-4S phenolic glass-fiber & laminated wood streaks
      const warp = fbmTile(u, vPng, 6, 6, 3, 801) * 0.072;
      const swirlMacro = fbmTile(u + warp, vPng * 0.75, 5, 10, 3, 805);
      const fineFiber = fbmTile(u + warp * 0.7, vPng * 0.6, 24, 72, 4, 802);
      const lamBand = Math.sin((u * 13.0 + vPng * 2.4 + warp * 19.0) * Math.PI * 2) * 0.5 + 0.5;
      const lamFine = Math.sin((u * 40.0 - vPng * 3.8 + fineFiber * 2.8) * Math.PI * 2) * 0.5 + 0.5;
      const glassRibbon = Math.pow(lamBand, 1.8) * 0.58 + Math.pow(lamFine, 1.4) * 0.24 + fineFiber * 0.18;
      const oxbloodPool = smoothStep(0.22, 0.75, swirlMacro);
      const mix = glassRibbon * 0.62 + oxbloodPool * 0.38;

      // Palm-rubbed glossy zone across mid-grip / wood crown vs worn fibrous collar & pommel edges
      let mottle = 0;
      let palmGloss = 0;
      if (u < 0.49) {
        const collarZone = 1.0 - smoothStep(0.06, 0.21, vUv);
        const pommelZone = smoothStep(0.79, 0.93, vUv);
        const frontBias = 0.35 + 0.65 * Math.max(1.0 - smoothStep(0.04, 0.16, u), smoothStep(0.32, 0.44, u));
        const endMask = Math.max(collarZone, pommelZone) * frontBias;

        const mottleCluster = Math.max(0, fbmTile(u, vPng, 18, 18, 3, 811) - 0.52) * 2.3;
        const mottleSpeck = Math.max(0, smoothNoiseTile(u, vPng, 128, 128, 817) - 0.46) * 1.9;
        const baseFleck = Math.max(0, fbmTile(u, vPng, 32, 32, 3, 823) - 0.74) * 1.5;
        mottle = Math.min(1.0, endMask * mottleCluster * mottleSpeck * 1.35 + baseFleck * 0.30);

        const midGrip = smoothStep(0.18, 0.38, vUv) * (1.0 - smoothStep(0.65, 0.86, vUv));
        palmGloss = midGrip * (0.55 + 0.45 * oxbloodPool) * (1.0 - mottle);
      }

      let checkHeight = 0;
      let checkR = 0;
      let checkG = 0;
      let checkB = 0;
      let checkRough = 0;
      let aoVal = 242 + (fineFiber - 0.5) * 20;

      if (u >= 0.52) {
        const cu = (u - 0.55) / 0.40;
        const cv = (vUv - 0.06) / 0.88;

        // Exact 11 x 28 4-faceted planar diamond checkering
        const g1 = cu * 11.0 + cv * 28.0;
        const g2 = cu * 11.0 - cv * 28.0;
        const f1 = g1 - Math.floor(g1);
        const f2 = g2 - Math.floor(g2);

        const t1 = 1.0 - Math.abs(2.0 * f1 - 1.0);
        const t2 = 1.0 - Math.abs(2.0 * f2 - 1.0);
        const rawPyr = Math.min(t1, t2);
        const pyr = Math.min(0.94, rawPyr) / 0.94;
        const groove = Math.pow(1.0 - pyr, 2.2);
        const crest = smoothStep(0.52, 0.95, pyr);
        const cellJitter = (hash2(Math.floor(g1) + 500, Math.floor(g2) + 500, 829) - 0.5) * 5.0;

        // Scaled 2x for 2048px grid spacing so finite-difference slopes stay razor-sharp!
        checkHeight = pyr * 8.4;

        checkR = -groove * 34 + crest * 18 + cellJitter;
        checkG = -groove * 20 + crest * 11 + cellJitter * 0.60;
        checkB = -groove * 15 + crest * 7 + cellJitter * 0.45;
        checkRough = groove * 62 - crest * 22 + 18;
        aoVal = 255 - groove * 106; // Deep V-groove micro-AO down to ~149!
      }

      const smoothH = (fineFiber - 0.5) * 0.20 + (glassRibbon - 0.5) * 0.14 - mottle * 0.16;
      height[y * S + x] = u >= 0.52 ? checkHeight + (fineFiber - 0.5) * 0.12 : smoothH;

      // Rich Soviet AG-4S amber-oxblood phenolic palette (#381810 deep oxblood -> #984b28 glowing amber glass fibers)
      const amberGlow = Math.pow(glassRibbon, 1.35);
      const r = 58.0 + mix * 64.0 + amberGlow * 22.0 + (1.0 - oxbloodPool) * -6.0 + mottle * 40.0 + checkR;
      const g = 26.0 + mix * 34.0 + amberGlow * 11.0 + mottle * 31.0 + checkG;
      const b = 17.0 + mix * 18.0 + amberGlow * 4.0 + mottle * 21.0 + checkB;

      // Glossy palm-rubbed phenolic resin (G≈87 = 0.34) -> satin grain (G≈124 = 0.49) -> fibrous worn edges (G≈168 = 0.66)
      const baseRough = 128.0 - palmGloss * 41.0 + (1.0 - mix) * 22.0 + mottle * 40.0 + checkRough;

      const idx = (y * S + x) * 4;
      albedo[idx] = clampByte(r);
      albedo[idx + 1] = clampByte(g);
      albedo[idx + 2] = clampByte(b);
      albedo[idx + 3] = 255;

      orm[idx] = clampByte(aoVal);
      orm[idx + 1] = clampByte(baseRough);
      orm[idx + 2] = 5; // Dielectric B ≈ 0.02
      orm[idx + 3] = 255;
    }
  }
  writePng(path.join(outDir, 'bakelite_albedo.png'), S, S, albedo, 3);
  writePng(path.join(outDir, 'bakelite_roughness.png'), S, S, orm, 3);
  writePng(path.join(outDir, 'bakelite_normal.png'), S, S, heightToNormalMap(height, S, 1.45, true), 3);
}

// ============================================================================
// 5. 2K RGBA Laser-Ablated Tactical Markings Atlas (`markings_albedo.png`, 2048x2048)
//    - Warm off-white laser-ablated anodizing (#d8d5cc) with micro-wear alpha variation
//    - Slot D (РП-1): bold `РП-1` + `www.zenitco.ru` subtext (no outer circle ring!)
//    - Slot F (Перст-4): authentic tall vertical Cyrillic `ПР` geometric monogram
//      inside the sunken pocket (`z2_perst_hg_pair.jpg`)!
// ============================================================================
{
  const S = SIZE_2K;
  const K = S / 1024; // 2.0x resolution multiplier
  const atlas = new Uint8Array(S * S * 4);

  const LASER_WARM = [216, 213, 204, 0.86];
  const LASER_BRIGHT = [220, 217, 208, 0.92];
  const LASER_SUBDUED = [208, 206, 198, 0.74];

  const blendPixel = (px, py, r, g, b, alpha) => {
    if (px < 0 || px >= S || py < 0 || py >= S || alpha <= 0) return;
    // Subtle laser-ablation micro-grain & handling wear variation
    const u = px / S;
    const v = py / S;
    const wearGrain = 0.88 + 0.12 * smoothNoiseTile(u, v, 192, 192, 911);
    const wearMacro = 0.90 + 0.10 * smoothNoiseTile(u, v, 32, 32, 929);
    const a = Math.min(1, alpha * wearGrain * wearMacro);
    const idx = (py * S + px) * 4;
    const prevA = atlas[idx + 3] / 255;
    const outA = a + prevA * (1 - a);
    if (outA > 1e-4) {
      atlas[idx] = clampByte((r * a + atlas[idx] * prevA * (1 - a)) / outA);
      atlas[idx + 1] = clampByte((g * a + atlas[idx + 1] * prevA * (1 - a)) / outA);
      atlas[idx + 2] = clampByte((b * a + atlas[idx + 2] * prevA * (1 - a)) / outA);
      atlas[idx + 3] = clampByte(outA * 255);
    }
  };

  const drawRectBar = (x0, y0, x1, y1, halfWidth, color = LASER_BRIGHT) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 1e-5) return;
    const ux = dx / len;
    const uy = dy / len;
    const pad = Math.ceil(halfWidth + 2);
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - pad));
    const maxX = Math.min(S - 1, Math.ceil(Math.max(x0, x1) + pad));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - pad));
    const maxY = Math.min(S - 1, Math.ceil(Math.max(y0, y1) + pad));

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const rx = px - x0;
        const ry = py - y0;
        const along = rx * ux + ry * uy;
        const perp = Math.abs(-rx * uy + ry * ux);
        const dAlong = along < 0 ? -along : along > len ? along - len : 0;
        const dPerp = Math.max(0, perp - halfWidth);
        const dist = Math.hypot(dAlong, dPerp);
        const cov = Math.max(0, Math.min(1, 0.90 - dist));
        if (cov > 0) blendPixel(px, py, color[0], color[1], color[2], cov * color[3]);
      }
    }
  };

  const drawSegment = (x0, y0, x1, y1, radius, color = LASER_WARM) => {
    const pad = Math.ceil(radius + 2);
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - pad));
    const maxX = Math.min(S - 1, Math.ceil(Math.max(x0, x1) + pad));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - pad));
    const maxY = Math.min(S - 1, Math.ceil(Math.max(y0, y1) + pad));
    const dx = x1 - x0;
    const dy = y1 - y0;
    const lenSq = dx * dx + dy * dy;

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        let t = lenSq > 1e-6 ? ((px - x0) * dx + (py - y0) * dy) / lenSq : 0;
        t = Math.max(0, Math.min(1, t));
        const dist = Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
        const cov = Math.max(0, Math.min(1, radius + 0.75 - dist));
        if (cov > 0) blendPixel(px, py, color[0], color[1], color[2], cov * color[3]);
      }
    }
  };

  const drawRing = (cx, cy, rRing, strokeRadius, aStart = 0, aEnd = Math.PI * 2, color = LASER_WARM) => {
    const steps = Math.max(32, Math.ceil(rRing * Math.abs(aEnd - aStart) * 0.6));
    for (let i = 0; i < steps; i++) {
      const a0 = aStart + ((aEnd - aStart) * i) / steps;
      const a1 = aStart + ((aEnd - aStart) * (i + 1)) / steps;
      drawSegment(
        cx + Math.cos(a0) * rRing,
        cy + Math.sin(a0) * rRing,
        cx + Math.cos(a1) * rRing,
        cy + Math.sin(a1) * rRing,
        strokeRadius,
        color
      );
    }
  };

  const GLYPHS = {
    'П': [[0, 1, 0, 0], [0, 0, 1, 0], [1, 0, 1, 1]],
    'Т': [[0, 0, 1, 0], [0.5, 0, 0.5, 1]],
    '-': [[0.15, 0.5, 0.85, 0.5]],
    '.': [[0.45, 0.88, 0.55, 0.98]],
    '3': [[0.1, 0.15, 0.5, 0], [0.5, 0, 0.9, 0.22], [0.9, 0.22, 0.4, 0.48], [0.4, 0.48, 0.92, 0.76], [0.92, 0.76, 0.5, 1], [0.5, 1, 0.1, 0.85]],
    '1': [[0.2, 0.25, 0.58, 0], [0.58, 0, 0.58, 1], [0.22, 1, 0.9, 1]],
    '2': [[0.1, 0.22, 0.5, 0], [0.5, 0, 0.9, 0.22], [0.9, 0.22, 0.1, 1], [0.1, 1, 0.95, 1]],
    '4': [[0.72, 0, 0.08, 0.68], [0.08, 0.68, 0.95, 0.68], [0.72, 0, 0.72, 1]],
    'Р': [[0.1, 1, 0.1, 0], [0.1, 0, 0.75, 0], [0.75, 0, 0.92, 0.26], [0.92, 0.26, 0.75, 0.52], [0.75, 0.52, 0.1, 0.52]],
    'Б': [[0.1, 0, 0.88, 0], [0.1, 0, 0.1, 1], [0.1, 0.48, 0.78, 0.48], [0.78, 0.48, 0.92, 0.74], [0.92, 0.74, 0.78, 1], [0.78, 1, 0.1, 1]],
    'К': [[0.1, 0, 0.1, 1], [0.9, 0, 0.15, 0.5], [0.25, 0.45, 0.92, 1]],
    'Л': [[0.08, 1, 0.42, 0], [0.42, 0, 0.92, 0], [0.92, 0, 0.92, 1]],
    'А': [[0.06, 1, 0.5, 0], [0.5, 0, 0.94, 1], [0.22, 0.66, 0.78, 0.66]],
    'С': [[0.9, 0.18, 0.5, 0], [0.5, 0, 0.12, 0.25], [0.12, 0.25, 0.12, 0.75], [0.12, 0.75, 0.5, 1], [0.5, 1, 0.9, 0.82]],
    'И': [[0.1, 0, 0.1, 1], [0.1, 0.95, 0.9, 0.05], [0.9, 0, 0.9, 1]],
    'Е': [[0.9, 0, 0.1, 0], [0.1, 0, 0.1, 1], [0.1, 0.48, 0.78, 0.48], [0.1, 1, 0.9, 1]],
    'О': [[0.5, 0, 0.9, 0.22], [0.9, 0.22, 0.9, 0.78], [0.9, 0.78, 0.5, 1], [0.5, 1, 0.1, 0.78], [0.1, 0.78, 0.1, 0.22], [0.1, 0.22, 0.5, 0]],
    'З': [[0.12, 0.15, 0.55, 0], [0.55, 0, 0.9, 0.24], [0.9, 0.24, 0.42, 0.48], [0.42, 0.48, 0.9, 0.76], [0.9, 0.76, 0.55, 1], [0.55, 1, 0.12, 0.85]],
    'Н': [[0.1, 0, 0.1, 1], [0.1, 0.5, 0.9, 0.5], [0.9, 0, 0.9, 1]],
    'В': [[0.1, 0, 0.1, 1], [0.1, 0, 0.75, 0], [0.75, 0, 0.88, 0.24], [0.88, 0.24, 0.72, 0.48], [0.1, 0.48, 0.78, 0.48], [0.78, 0.48, 0.92, 0.75], [0.92, 0.75, 0.76, 1], [0.76, 1, 0.1, 1]],
    'Д': [[0.24, 0.82, 0.38, 0], [0.38, 0, 0.82, 0], [0.82, 0, 0.82, 0.82], [0.06, 0.82, 0.95, 0.82], [0.06, 0.82, 0.06, 1], [0.95, 0.82, 0.95, 1]],
    '"': [[0.28, 0, 0.22, 0.34], [0.72, 0, 0.66, 0.34]],
    'E': [[0.9, 0, 0.1, 0], [0.1, 0, 0.1, 1], [0.1, 0.48, 0.78, 0.48], [0.1, 1, 0.9, 1]],
    'O': [[0.5, 0, 0.9, 0.22], [0.9, 0.22, 0.9, 0.78], [0.9, 0.78, 0.5, 1], [0.5, 1, 0.1, 0.78], [0.1, 0.78, 0.1, 0.22], [0.1, 0.22, 0.5, 0]],
    'T': [[0, 0, 1, 0], [0.5, 0, 0.5, 1]],
    'C': [[0.9, 0.18, 0.5, 0], [0.5, 0, 0.12, 0.25], [0.12, 0.25, 0.12, 0.75], [0.12, 0.75, 0.5, 1], [0.5, 1, 0.9, 0.82]],
    'H': [[0.1, 0, 0.1, 1], [0.1, 0.5, 0.9, 0.5], [0.9, 0, 0.9, 1]],
    'A': [[0.06, 1, 0.5, 0], [0.5, 0, 0.94, 1], [0.22, 0.66, 0.78, 0.66]],
    // Lowercase Latin glyphs for `www.zenitco.ru`
    'w': [[0.04, 0.30, 0.26, 1], [0.26, 1, 0.50, 0.46], [0.50, 0.46, 0.74, 1], [0.74, 1, 0.96, 0.30]],
    'z': [[0.12, 0.30, 0.88, 0.30], [0.88, 0.30, 0.12, 1], [0.12, 1, 0.88, 1]],
    'e': [[0.12, 0.64, 0.88, 0.64], [0.88, 0.64, 0.84, 0.38], [0.84, 0.38, 0.50, 0.28], [0.50, 0.28, 0.14, 0.44], [0.14, 0.44, 0.14, 0.84], [0.14, 0.84, 0.52, 1], [0.52, 1, 0.84, 0.88]],
    'n': [[0.15, 0.30, 0.15, 1], [0.15, 0.46, 0.52, 0.30], [0.52, 0.30, 0.85, 0.44], [0.85, 0.44, 0.85, 1]],
    'i': [[0.50, 0.06, 0.50, 0.14], [0.50, 0.32, 0.50, 1]],
    't': [[0.20, 0.32, 0.82, 0.32], [0.48, 0.08, 0.48, 0.88], [0.48, 0.88, 0.76, 1]],
    'c': [[0.86, 0.42, 0.52, 0.28], [0.52, 0.28, 0.16, 0.46], [0.16, 0.46, 0.16, 0.82], [0.16, 0.82, 0.52, 1], [0.52, 1, 0.86, 0.86]],
    'o': [[0.50, 0.28, 0.86, 0.45], [0.86, 0.45, 0.86, 0.82], [0.86, 0.82, 0.50, 1], [0.50, 1, 0.14, 0.82], [0.14, 0.82, 0.14, 0.45], [0.14, 0.45, 0.50, 0.28]],
    'r': [[0.20, 0.30, 0.20, 1], [0.20, 0.50, 0.56, 0.30], [0.56, 0.30, 0.86, 0.38]],
    'u': [[0.15, 0.30, 0.15, 0.84], [0.15, 0.84, 0.50, 1], [0.50, 1, 0.85, 0.84], [0.85, 0.30, 0.85, 1]],
  };

  const drawText = (str, startX, startY, charW, charH, spacing, strokeR, color = LASER_WARM) => {
    let cx = startX;
    for (const ch of str) {
      if (ch === ' ') {
        cx += charW * 0.65;
        continue;
      }
      const wMul = ch === '.' || ch === 'i' ? 0.42 : ch === 'w' ? 1.18 : 1.0;
      const segs = GLYPHS[ch];
      if (segs) {
        for (const [x0, y0, x1, y1] of segs) {
          drawSegment(cx + x0 * charW * wMul, startY + y0 * charH, cx + x1 * charW * wMul, startY + y1 * charH, strokeR, color);
        }
      }
      cx += charW * wMul + spacing;
    }
  };

  const uvRect = (u0, v0, u1, v1) => ({
    x: u0 * S,
    y: (1 - v1) * S,
    w: (u1 - u0) * S,
    h: (v1 - v0) * S,
  });

  // A) [0.00..0.25, 0.75..1.00]: Bold Stylized Geometric `ЗЕНИТ` Block Monogram
  {
    const r = uvRect(0.0, 0.75, 0.25, 1.0);
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.5;
    const col = [216, 213, 204, 1.0];
    const hw = 6.8 * K;

    const mapBar = (mx0, my0, mx1, my1, halfW = hw) => {
      drawRectBar(cx + my0 * K, cy - mx0 * K, cx + my1 * K, cy - mx1 * K, halfW, col);
    };

    const yTop = -72;
    const yMid = 2;
    const yBot = 74;
    const xLeftBar = -80;
    const xStem1 = -22;
    const xStem2 = 14;
    const xStem3 = 76;

    mapBar(xLeftBar, yTop, xStem3 + 4.1, yTop, hw);
    mapBar(xStem1, yTop, xStem1, yBot, hw);
    mapBar(xStem2, yTop, xStem2, yBot, hw);
    mapBar(xStem3, yTop, xStem3, yBot, hw);
    mapBar(xStem1 - 14, yMid, xStem2 + 12, yMid, hw * 0.90);
    mapBar(xStem2 + 2, yTop + 6, xStem3 - 2, yBot - 6, hw * 0.94);

    const drawHalfArcSDF = (arcCx, arcCy, arcR, halfW) => {
      const pad = Math.ceil(arcR + halfW + 2);
      for (let py = Math.max(0, Math.floor(arcCy - 1)); py <= Math.min(S - 1, Math.ceil(arcCy + pad)); py++) {
        for (let px = Math.max(0, Math.floor(arcCx - pad)); px <= Math.min(S - 1, Math.ceil(arcCx + pad)); px++) {
          const dy = py - arcCy;
          if (dy < 0) continue;
          const distR = Math.abs(Math.hypot(px - arcCx, dy) - arcR);
          const cov = Math.max(0, Math.min(1, halfW + 0.75 - distR));
          if (cov > 0) blendPixel(px, py, col[0], col[1], col[2], cov * col[3]);
        }
      }
    };

    const rUp = (yMid - (yTop + 18)) * 0.5 * K;
    const cUpMy = (yTop + 18 + yMid) * 0.5 * K;
    mapBar(xStem1 - 18, yTop + 18, xStem1, yTop + 18, hw * 0.88);
    drawHalfArcSDF(cx + cUpMy, cy - (xStem1 - 18) * K, rUp, hw * 0.88);
    mapBar(xStem1 - 22, yMid, xStem1, yMid, hw * 0.88);

    const rLow = (yBot - 4 - yMid) * 0.5 * K;
    const cLowMy = (yMid + yBot - 4) * 0.5 * K;
    drawHalfArcSDF(cx + cLowMy, cy - (xStem1 - 22) * K, rLow, hw * 0.90);
    mapBar(xStem1 - 22, yBot - 4, xStem1 + 2, yBot - 4, hw * 0.90);
  }

  // B) [0.25..0.50, 0.75..1.00]: "ПТ-3" + underline spec bar
  {
    const r = uvRect(0.25, 0.75, 0.50, 1.0);
    drawText('ПТ-3', r.x + 36 * K, r.y + 62 * K, 38 * K, 58 * K, 10 * K, 4.5 * K, LASER_BRIGHT);
    drawSegment(r.x + 34 * K, r.y + 142 * K, r.x + 216 * K, r.y + 142 * K, 3.4 * K, LASER_BRIGHT);
  }

  // C) [0.50..1.00, 0.75..0.90]: "Б-12 "КЛАССИКА"" for right-side rail
  {
    const r = uvRect(0.50, 0.75, 1.00, 0.90);
    drawText('Б-12 "КЛАССИКА"', r.x + 24 * K, r.y + 44 * K, 23 * K, 44 * K, 6.5 * K, 3.2 * K, LASER_WARM);
  }

  // D) [0.00..0.25, 0.50..0.75]: "РП-1" + "www.zenitco.ru" subtext (NO invented outer circle ring!)
  {
    const r = uvRect(0.0, 0.50, 0.25, 0.75);
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.5;
    drawText('РП-1', cx - 72 * K, cy - 38 * K, 30 * K, 46 * K, 8.5 * K, 4.4 * K, LASER_BRIGHT);
    drawSegment(cx - 78 * K, cy + 18 * K, cx + 78 * K, cy + 18 * K, 1.8 * K, LASER_SUBDUED);
    drawText('www.zenitco.ru', cx - 78 * K, cy + 28 * K, 9.2 * K, 16 * K, 2.2 * K, 1.45 * K, LASER_WARM);
  }

  // E) [0.25..0.50, 0.50..0.75]: EOTech Hood Emblem + "EOTECH"
  {
    const r = uvRect(0.25, 0.50, 0.50, 0.75);
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.44;
    const bw = 52 * K;
    const bh = 38 * K;
    drawSegment(cx - bw, cy - bh, cx + bw, cy - bh, 5.5 * K, LASER_WARM);
    drawSegment(cx - bw, cy + bh, cx + bw, cy + bh, 5.5 * K, LASER_WARM);
    drawSegment(cx - bw, cy - bh, cx - bw, cy + bh, 5.5 * K, LASER_WARM);
    drawSegment(cx - bw + 18 * K, cy, cx + bw - 8 * K, cy, 5.5 * K, LASER_WARM);
    drawSegment(cx + bw, cy - bh, cx + bw, cy - 12 * K, 4.5 * K, LASER_WARM);
    drawSegment(cx + bw, cy + 12 * K, cx + bw, cy + bh, 4.5 * K, LASER_WARM);
    drawText('EOTECH', cx - 54 * K, cy + 54 * K, 14 * K, 20 * K, 4.5 * K, 2.1 * K, LASER_WARM);
  }

  // F) [0.50..1.00, 0.45..0.75]: Perst-4 ("Перст-4" spec block + tall vertical `ПР` monogram + rotary C arrow)
  {
    const r = uvRect(0.50, 0.45, 1.00, 0.75);
    // 1) Rear spec plateau (`u ∈ [0.512..0.720], v ∈ [0.580..0.710]`)
    drawText('"ПЕРСТ-4"', r.x + 22 * K, r.y + 56 * K, 17 * K, 28 * K, 4.5 * K, 2.5 * K, LASER_BRIGHT);
    drawSegment(r.x + 34 * K, r.y + 98 * K, r.x + 180 * K, r.y + 98 * K, 2.0 * K, LASER_WARM);
    drawText('ООО "ЗЕНИТ"', r.x + 22 * K, r.y + 114 * K, 14 * K, 23 * K, 4.0 * K, 2.1 * K, LASER_WARM);
    drawSegment(r.x + 26 * K, r.y + 150 * K, r.x + 190 * K, r.y + 150 * K, 1.8 * K, LASER_SUBDUED);

    // 2) Sunken middle pocket (`u ∈ [0.748..0.832], v ∈ [0.598..0.672]` -> center `(r.x + 297*K, r.y + 118*K)`):
    //    Authentic tall vertical Cyrillic `ПР` architectural geometric monogram (`z2_perst_hg_pair.jpg`)!
    const mCx = r.x + 297 * K;
    const mCy = r.y + 118 * K;
    const mCol = [220, 217, 208, 0.98];
    const sw = 2.75 * K;
    const xL = mCx - 23 * K;
    const xM1 = mCx - 10 * K;
    const xM2 = mCx + 5 * K;
    const xR = mCx + 23 * K;
    const yT = mCy - 32 * K;
    const yLoopB = mCy - 2 * K;
    const yB = mCy + 32 * K;

    // Outer `П` top cap & full-height left stem
    drawRectBar(xL, yT, xR, yT, sw, mCol);
    drawRectBar(xL, yT, xL, yB, sw, mCol);
    // Inner `П`/`Р` central full-height spine
    drawRectBar(xM1, yT + 10 * K, xM1, yB, sw, mCol);
    drawRectBar(xM1, yT + 10 * K, xR - 9 * K, yT + 10 * K, sw * 0.92, mCol);
    // Upper-right closed `Р` loop
    drawRectBar(xR, yT, xR, yLoopB, sw, mCol);
    drawRectBar(xM2, yT + 10 * K, xM2, yLoopB, sw * 0.90, mCol);
    drawRectBar(xM2, yLoopB, xR, yLoopB, sw, mCol);
    // Lower architectural Zenitco parallel return stems & stepped foot
    drawRectBar(xM2, yLoopB + 9 * K, xM2, yB, sw * 0.92, mCol);
    drawRectBar(xM2, yLoopB + 9 * K, xR, yLoopB + 9 * K, sw * 0.92, mCol);
    drawRectBar(xR, yLoopB + 9 * K, xR, yB - 11 * K, sw * 0.92, mCol);
    drawRectBar(xM2, yB, xR, yB, sw, mCol);

    // 3) Rotary port plug `C` arrow (`u ∈ [0.863..0.948], v ∈ [0.595..0.680]`)
    const capX = r.x + 415 * K;
    const capY = r.y + 115 * K;
    drawRing(capX, capY, 33 * K, 3.6 * K, 0.5, Math.PI * 1.82, LASER_BRIGHT);
    drawSegment(capX + 23 * K, capY - 23 * K, capX + 37 * K, capY - 8 * K, 3.2 * K, LASER_BRIGHT);
    drawSegment(capX + 23 * K, capY - 23 * K, capX + 11 * K, capY - 9 * K, 3.2 * K, LASER_BRIGHT);
    drawSegment(capX, capY, capX, capY, 4.2 * K, LASER_WARM);
  }

  // G) [0.75..1.00, 0.00..0.25]: Stamped Receiver Selector Markings (`АВ` / `ОД` + faint scratch arc)
  {
    const r = uvRect(0.75, 0.00, 1.00, 0.25);
    drawText('АВ', r.x + 115 * K, r.y + 58 * K, 18 * K, 26 * K, 5 * K, 2.0 * K, [202, 200, 194, 0.62]);
    drawText('ОД', r.x + 115 * K, r.y + 148 * K, 18 * K, 26 * K, 5 * K, 2.0 * K, [202, 200, 194, 0.62]);
    drawRing(r.x - 190 * K, r.y + 130 * K, 285 * K, 1.8 * K, -0.32, 0.28, [185, 188, 190, 0.44]);
  }

  writePng(path.join(outDir, 'markings_albedo.png'), S, S, atlas, 4);
}

console.log(`[generateTextures] Wrote 13 portable glTF 2.0 ORM PBR PNG maps (1K tileable + 2K Bakelite & Markings) to ${outDir}`);
