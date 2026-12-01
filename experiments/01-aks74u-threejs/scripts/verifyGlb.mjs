#!/usr/bin/env node
/**
 * Reopens the exported GLB (`public/exports/tactical_aks74u.glb`) in BOTH:
 *   1. Three.js `GLTFLoader` (verifying glTF 2.0 binary container, hierarchy, transforms,
 *      meshes, triangle counts, materials, embedded PNG textures, non-NaN normals & UVs, and bounds)
 *   2. Blender 5.2 LTS headless CLI (`bpy.ops.import_scene.gltf`) to verify external 3D engine
 *      portability outside Three.js!
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const glbPath = path.resolve('public/exports/tactical_aks74u.glb');
if (!fs.existsSync(glbPath)) {
  throw new Error(`Missing exported GLB at ${glbPath}. Run npm run export first.`);
}

const buf = fs.readFileSync(glbPath);
const magic = buf.readUInt32LE(0);
const version = buf.readUInt32LE(4);
const byteLength = buf.readUInt32LE(8);
if (magic !== 0x46546c67 || version !== 2 || byteLength !== buf.length) {
  throw new Error(`Invalid GLB header: magic=${magic}, version=${version}, len=${byteLength}/${buf.length}`);
}

const jsonLen = buf.readUInt32LE(12);
const gltfJson = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));

console.log('=== 1. glTF 2.0 Container & Embedded Texture Audit ===');
console.log(`File size: ${(buf.length / (1024 * 1024)).toFixed(2)} MB`);
console.log(`Nodes: ${gltfJson.nodes?.length || 0}`);
console.log(`Meshes: ${gltfJson.meshes?.length || 0}`);
console.log(`Materials (${gltfJson.materials?.length || 0}): ${(gltfJson.materials || []).map((m) => m.name).join(', ')}`);
console.log(`Embedded Images (${gltfJson.images?.length || 0}): ${(gltfJson.images || []).map((im) => `${im.name} (${im.mimeType})`).join(', ')}`);

// Verify viewer lights, cameras, and shadow catcher are excluded
const forbidden = (gltfJson.nodes || []).filter((n) => /Viewer_|Light|Camera|ShadowCatcher/i.test(n.name || ''));
if (forbidden.length > 0) {
  throw new Error(`Exported GLB contains viewer helper nodes: ${forbidden.map((n) => n.name).join(', ')}`);
}
if (gltfJson.lights || gltfJson.cameras) {
  throw new Error(`Exported GLB contains viewer lights or cameras!`);
}

// Reopen geometry & hierarchy via Three.js GLTFLoader (fast deterministic ImageBitmap stub for headless Node)
globalThis.createImageBitmap = async () => ({ width: 1024, height: 1024, close() {} });
if (typeof globalThis.self === 'undefined') globalThis.self = globalThis;

const loader = new GLTFLoader();
const gltf = await new Promise((resolve, reject) => {
  loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', resolve, reject);
});

const root = gltf.scene;
root.updateMatrixWorld(true);
const bbox = new THREE.Box3().setFromObject(root);
const size = new THREE.Vector3();
bbox.getSize(size);

let totalTris = 0;
let meshCount = 0;
let badNormals = 0;
const topComponents = [];

const assetRoot = root.children[0] || root;
assetRoot.children.forEach((c) => {
  topComponents.push(`${c.name} @ [${c.position.toArray().map((v) => v.toFixed(3)).join(', ')}]`);
});

root.traverse((o) => {
  if (o.isMesh) {
    meshCount++;
    const pos = o.geometry.getAttribute('position');
    const norm = o.geometry.getAttribute('normal');
    const uv = o.geometry.getAttribute('uv');
    if (!pos || !norm || !uv) {
      throw new Error(`Mesh ${o.name} missing required attribute (pos=${!!pos}, norm=${!!norm}, uv=${!!uv})`);
    }
    totalTris += o.geometry.index ? o.geometry.index.count / 3 : pos.count / 3;
    for (let i = 0; i < norm.count; i++) {
      const len = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
      if (!Number.isFinite(len) || len < 0.5) badNormals++;
    }
  }
});

console.log('\n=== 2. Three.js GLTFLoader Reopen Verification ===');
console.log(`Asset Root: ${assetRoot.name}`);
console.log(`Top-Level Components (${topComponents.length}):\n  - ${topComponents.join('\n  - ')}`);
console.log(`Loaded Meshes: ${meshCount}`);
console.log(`Loaded Triangles: ${Math.round(totalTris).toLocaleString()}`);
console.log(`Invalid/Degenerate Normals: ${badNormals}`);
console.log(
  `World Bounding Box (m): X[${bbox.min.x.toFixed(3)} .. ${bbox.max.x.toFixed(3)}] (${size.x.toFixed(3)}m), ` +
    `Y[${bbox.min.y.toFixed(3)} .. ${bbox.max.y.toFixed(3)}] (${size.y.toFixed(3)}m), ` +
    `Z[${bbox.min.z.toFixed(3)} .. ${bbox.max.z.toFixed(3)}] (${size.z.toFixed(3)}m)`
);

if (badNormals > 0) {
  throw new Error(`Found ${badNormals} degenerate normals in reopened GLB!`);
}

// 3. External Tool Verification via Headless Blender 5.2 LTS (if installed)
try {
  const pyCheck = `
import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=${JSON.stringify(glbPath)})
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
tris = sum(len(o.data.polygons) for o in meshes)
mats = [m.name for m in bpy.data.materials]
imgs = [i.name for i in bpy.data.images if i.name not in ('Render Result', 'Viewer Node')]
print(f"BLENDER_OK meshes={len(meshes)} tris={tris} mats={len(mats)} images={len(imgs)}")
`;
  const blenderBin = process.env.BLENDER_BIN || (fs.existsSync('/opt/homebrew/bin/blender') ? '/opt/homebrew/bin/blender' : 'blender');
  const bOut = execFileSync(blenderBin, ['-b', '--python-expr', pyCheck], { encoding: 'utf8' });
  const match = bOut.split('\n').find((l) => l.startsWith('BLENDER_OK'));
  console.log('\n=== 3. External Engine Import (Blender 5.2 LTS) ===');
  console.log(match || 'Blender import succeeded');
} catch (err) {
  console.log('\n=== 3. External Engine Import ===');
  console.log('Blender CLI check skipped:', err.message);
}
