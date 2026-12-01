#!/usr/bin/env node
/**
 * Exports assembled GLB game assets (`tactical_aks74u.glb`, `tactical_aks74u_lod1.glb`,
 * and `tactical_aks74u_collision.glb`) directly from the modular Three.js builders in Node.js,
 * embedding the portable `public/textures/*.png` glTF 2.0 ORM + Albedo + Normal maps losslessly
 * into the GLB binary chunk.
 */
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { WEAPON_CONFIG } from '../src/config/weaponConfig.js';
import { assembleWeapon, computeAssetStats } from '../src/assembleWeapon.js';

// Polyfill FileReader for Three.js GLTFExporter in Node.js
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReader {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((ab) => {
        this.result = ab;
        if (this.onloadend) this.onloadend();
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((ab) => {
        const b64 = Buffer.from(ab).toString('base64');
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
        if (this.onloadend) this.onloadend();
      });
    }
  };
}

const texDir = path.resolve('public/textures');
const outDir = path.resolve('public/exports');
fs.mkdirSync(outDir, { recursive: true });

// Material-to-PNG texture binding spec synced 1:1 with `src/materials/materialLibrary.js`
const MATERIAL_TEXTURE_SPEC = {
  Mat_CoatedSteel: {
    baseColorTexture: { file: 'steel_albedo.png', repeat: [1, 1] },
    metallicRoughnessTexture: { file: 'steel_roughness.png', repeat: [1, 1] },
    occlusionStrength: 0.45,
    roughnessFactor: 1.0,
    metallicFactor: 1.0,
    normalTexture: { file: 'steel_normal.png', scale: 0.14, repeat: [1, 1] },
  },
  Mat_AnodizedAluminum: {
    baseColorTexture: { file: 'alu_albedo.png', repeat: [1, 1] },
    metallicRoughnessTexture: { file: 'alu_roughness.png', repeat: [1, 1] },
    occlusionStrength: 0.45,
    roughnessFactor: 1.0,
    metallicFactor: 1.0,
    normalTexture: { file: 'alu_normal.png', scale: 0.11, repeat: [1, 1] },
  },
  Mat_DarkPolymer: {
    baseColorTexture: { file: 'polymer_albedo.png', repeat: [1, 1] },
    metallicRoughnessTexture: { file: 'polymer_roughness.png', repeat: [1, 1] },
    occlusionStrength: 0.45,
    roughnessFactor: 1.0,
    metallicFactor: 1.0,
    normalTexture: { file: 'polymer_normal.png', scale: 0.15, repeat: [1, 1] },
  },
  Mat_BakeliteAndWood: {
    baseColorTexture: { file: 'bakelite_albedo.png', clamp: true },
    metallicRoughnessTexture: { file: 'bakelite_roughness.png', clamp: true },
    occlusionStrength: 0.45,
    roughnessFactor: 1.0,
    metallicFactor: 1.0,
    normalTexture: { file: 'bakelite_normal.png', scale: 0.22, clamp: true },
  },
  Mat_ExposedMetal: {
    occlusionTexture: { file: 'steel_roughness.png', strength: 0.45, repeat: [1, 1] },
    roughnessFactor: 0.72,
    metallicFactor: 0.88,
    normalTexture: { file: 'steel_normal.png', scale: 0.08, repeat: [1, 1] },
  },
  Mat_TacticalMarkings: {
    baseColorTexture: { file: 'markings_albedo.png', clamp: true },
  },
};

function createGlbFromGltfJsonAndBin(gltfJson, binChunk, embedTextures = true) {
  const binParts = [binChunk];
  let byteOffset = binChunk.byteLength;

  const pad4 = (buf, padByte = 0x00) => {
    const rem = buf.length % 4;
    if (rem === 0) return buf;
    return Buffer.concat([buf, Buffer.alloc(4 - rem, padByte)]);
  };

  if (embedTextures && gltfJson.materials) {
    gltfJson.bufferViews = gltfJson.bufferViews || [];
    gltfJson.images = gltfJson.images || [];
    gltfJson.textures = gltfJson.textures || [];
    gltfJson.samplers = gltfJson.samplers || [];

    const repeatSamplerIdx = gltfJson.samplers.length;
    gltfJson.samplers.push({
      magFilter: 9729, // LINEAR
      minFilter: 9987, // LINEAR_MIPMAP_LINEAR
      wrapS: 10497,    // REPEAT
      wrapT: 10497,
    });
    const clampSamplerIdx = gltfJson.samplers.length;
    gltfJson.samplers.push({
      magFilter: 9729,
      minFilter: 9987,
      wrapS: 33071,    // CLAMP_TO_EDGE
      wrapT: 33071,
    });

    const texCache = new Map();
    const ensureEmbeddedPng = (fileName, clamp = false) => {
      const key = `${fileName}:${clamp}`;
      if (texCache.has(key)) return texCache.get(key);
      const full = path.join(texDir, fileName);
      if (!fs.existsSync(full)) return null;
      const pngBytes = fs.readFileSync(full);
      const padded = pad4(pngBytes, 0x00);

      const bvIdx = gltfJson.bufferViews.length;
      gltfJson.bufferViews.push({
        buffer: 0,
        byteOffset,
        byteLength: pngBytes.length,
      });
      binParts.push(padded);
      byteOffset += padded.length;

      const imgIdx = gltfJson.images.length;
      gltfJson.images.push({
        name: fileName.replace(/\.png$/, ''),
        bufferView: bvIdx,
        mimeType: 'image/png',
      });

      const texIdx = gltfJson.textures.length;
      gltfJson.textures.push({
        sampler: clamp ? clampSamplerIdx : repeatSamplerIdx,
        source: imgIdx,
      });
      texCache.set(key, texIdx);
      return texIdx;
    };

    for (const mat of gltfJson.materials) {
      const spec = MATERIAL_TEXTURE_SPEC[mat.name];
      if (!spec) continue;
      mat.pbrMetallicRoughness = mat.pbrMetallicRoughness || {};

      if (spec.baseColorTexture) {
        const tid = ensureEmbeddedPng(spec.baseColorTexture.file, Boolean(spec.baseColorTexture.clamp));
        if (tid !== null) {
          mat.pbrMetallicRoughness.baseColorTexture = { index: tid };
          const prevAlpha = mat.pbrMetallicRoughness.baseColorFactor?.[3] ?? 1.0;
          mat.pbrMetallicRoughness.baseColorFactor = [1, 1, 1, prevAlpha];
        }
      }
      if (spec.normalTexture) {
        const tid = ensureEmbeddedPng(spec.normalTexture.file, Boolean(spec.normalTexture.clamp));
        if (tid !== null) {
          mat.normalTexture = { index: tid, scale: spec.normalTexture.scale ?? 1.0 };
        }
      }
      if (spec.metallicRoughnessTexture) {
        const tid = ensureEmbeddedPng(spec.metallicRoughnessTexture.file, Boolean(spec.metallicRoughnessTexture.clamp));
        if (tid !== null) {
          mat.pbrMetallicRoughness.metallicRoughnessTexture = { index: tid };
          mat.pbrMetallicRoughness.roughnessFactor = spec.roughnessFactor ?? 1.0;
          mat.pbrMetallicRoughness.metallicFactor = spec.metallicFactor ?? 1.0;
          if (spec.occlusionStrength !== undefined) {
            mat.occlusionTexture = { index: tid, strength: spec.occlusionStrength };
          }
        }
      } else if (spec.roughnessFactor !== undefined || spec.metallicFactor !== undefined) {
        if (spec.roughnessFactor !== undefined) mat.pbrMetallicRoughness.roughnessFactor = spec.roughnessFactor;
        if (spec.metallicFactor !== undefined) mat.pbrMetallicRoughness.metallicFactor = spec.metallicFactor;
      }
      if (spec.occlusionTexture) {
        const tid = ensureEmbeddedPng(spec.occlusionTexture.file, Boolean(spec.occlusionTexture.clamp));
        if (tid !== null) {
          mat.occlusionTexture = { index: tid, strength: spec.occlusionTexture.strength ?? 0.45 };
        }
      }
    }
  }

  const fullBin = pad4(Buffer.concat(binParts), 0x00);
  if (gltfJson.buffers && gltfJson.buffers[0]) {
    gltfJson.buffers[0].byteLength = fullBin.length;
  }

  const jsonBytes = pad4(Buffer.from(JSON.stringify(gltfJson), 'utf8'), 0x20);
  const totalLen = 12 + 8 + jsonBytes.length + 8 + fullBin.length;

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4);          // version 2
  header.writeUInt32LE(totalLen, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBytes.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(fullBin.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  return Buffer.concat([header, jsonHeader, jsonBytes, binHeader, fullBin]);
}

async function exportVariant(detailLevel, fileName, embedTextures = true) {
  const { root } = assembleWeapon({
    config: WEAPON_CONFIG,
    pass: 5,
    detailLevel,
    clay: false,
  });

  if (detailLevel !== 'collision') {
    const baseBuild = assembleWeapon({ config: WEAPON_CONFIG, pass: 5, detailLevel, clay: false });
    const stats = computeAssetStats(baseBuild.root);

    const exporter = new GLTFExporter();
    const rawGlb = await new Promise((resolve, reject) => {
      exporter.parse(
        baseBuild.root,
        (res) => resolve(Buffer.from(res)),
        (err) => reject(err),
        { binary: true }
      );
    });

    const jsonLen = rawGlb.readUInt32LE(12);
    const gltfJson = JSON.parse(rawGlb.subarray(20, 20 + jsonLen).toString('utf8'));
    const binStart = 20 + jsonLen + 8;
    const binLen = rawGlb.readUInt32LE(20 + jsonLen);
    const binChunk = rawGlb.subarray(binStart, binStart + binLen);

    const finalGlb = createGlbFromGltfJsonAndBin(gltfJson, binChunk, embedTextures);
    const outPath = path.join(outDir, fileName);
    fs.writeFileSync(outPath, finalGlb);
    console.log(
      `[exportGlb] Wrote ${fileName} (${(finalGlb.length / 1024).toFixed(1)} KB) — ` +
        `tris: ${stats.triangles}, meshes: ${stats.meshes}, mats: ${stats.materials}`
    );
    return;
  }

  const stats = computeAssetStats(root);
  const exporter = new GLTFExporter();
  const rawGlb = await new Promise((resolve, reject) => {
    exporter.parse(root, (res) => resolve(Buffer.from(res)), (err) => reject(err), { binary: true });
  });
  const outPath = path.join(outDir, fileName);
  fs.writeFileSync(outPath, rawGlb);
  console.log(
    `[exportGlb] Wrote ${fileName} (${(rawGlb.length / 1024).toFixed(1)} KB) — ` +
      `tris: ${stats.triangles}, meshes: ${stats.meshes}, mats: ${stats.materials}`
  );
}

await exportVariant('high', 'tactical_aks74u.glb', true);
await exportVariant('lod1', 'tactical_aks74u_lod1.glb', true);
await exportVariant('collision', 'tactical_aks74u_collision.glb', false);
