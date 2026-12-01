import * as THREE from 'three';
import { WEAPON_CONFIG } from './config/weaponConfig.js';
import { createMaterialLibrary } from './materials/materialLibrary.js';
import { buildMainBody } from './components/mainBody.js';
import { buildStockAssembly } from './components/stockAssembly.js';
import { buildPistolGrip } from './components/pistolGrip.js';
import { buildTriggerGuardAndControls } from './components/triggerGuardAndControls.js';
import { buildMagazine } from './components/magazine.js';
import { buildHandguardAndRails } from './components/handguardAndRails.js';
import { buildOpticAndMount } from './components/opticAndMount.js';
import { buildUpperAccessory } from './components/upperAccessory.js';
import { buildForwardGrip } from './components/forwardGrip.js';
import { buildFrontSightAndGasBlock } from './components/frontSightAndGasBlock.js';
import { buildSuppressor } from './components/suppressor.js';

export const COMPONENT_ORDER = [
  { id: 'MainBody', label: 'Main Body & Receiver' },
  { id: 'UpperCover', label: 'Upper Dust Cover', parentId: 'MainBody' },
  { id: 'StockAssembly', label: 'PT-3 Stock Assembly' },
  { id: 'PistolGrip', label: 'Bakelite Pistol Grip' },
  { id: 'TriggerGuardAndControls', label: 'Trigger Guard & Controls' },
  { id: 'Magazine', label: 'Curved 30-Rd Magazine' },
  { id: 'HandguardAndRails', label: 'B-11/B-12 Handguard & Wood' },
  { id: 'OpticAndMount', label: 'Hooded Optic & Mount' },
  { id: 'UpperAccessory', label: 'Perst-4 Upper Laser' },
  { id: 'ForwardGrip', label: 'Vertical Forward Grip' },
  { id: 'FrontSightAndGasBlock', label: 'Front Sight & Gas Block' },
  { id: 'Suppressor', label: 'Stepped Suppressor' },
];

/**
 * Builds simple convex-friendly collision proxy boxes matching the major silhouette envelopes.
 */
export function buildCollisionProxy(config = WEAPON_CONFIG, materials = null) {
  const group = new THREE.Group();
  group.name = 'CollisionProxy';
  const mat = (materials && materials.collision) || new THREE.MeshStandardMaterial({
    name: 'Mat_CollisionProxy',
    color: 0x38bdf8,
    roughness: 0.5,
    metalness: 0.0,
    transparent: true,
    opacity: 0.35,
  });

  const addBox = (name, lx, ly, lz, x, y, z, rz = 0) => {
    const g = new THREE.BoxGeometry(lx, ly, lz);
    const m = new THREE.Mesh(g, mat);
    m.name = `Col_${name}`;
    m.position.set(x, y, z);
    m.rotation.z = rz;
    group.add(m);
  };

  addBox('ReceiverAndHandguard', 0.40, 0.088, 0.043, -0.058, 0.000, 0.0);
  addBox('StockBeam', 0.236, 0.046, 0.033, -0.376, -0.010, 0.0, config.stock.downAngleRad);
  addBox('StockButt', 0.052, 0.114, 0.034, -0.468, -0.056, 0.0, config.stock.downAngleRad);
  addBox('PistolGrip', 0.047, 0.113, 0.032, -0.212, -0.093, 0.0, -config.pistolGrip.sweepAngleRad);
  addBox('MagazineUpper', 0.070, 0.108, 0.029, -0.045, -0.094, 0.0, 0.12);
  addBox('MagazineLower', 0.067, 0.108, 0.029, -0.015, -0.184, 0.0, 0.30);
  addBox('OpticAndLaser', 0.254, 0.068, 0.050, -0.015, 0.082, 0.0);
  addBox('ForwardGrip', 0.040, 0.064, 0.028, 0.098, -0.075, 0.0, config.forwardGrip.forwardRakeRad);

  const suppGeo = new THREE.CylinderGeometry(0.0245, 0.0245, config.suppressor.totalLength, 12);
  suppGeo.rotateZ(-Math.PI * 0.5);
  const suppMesh = new THREE.Mesh(suppGeo, mat);
  suppMesh.name = 'Col_Suppressor';
  suppMesh.position.set(config.suppressor.startX + config.suppressor.totalLength * 0.5, 0, 0);
  group.add(suppMesh);

  return group;
}

/**
 * Assembles the complete modular Tactical Compact Carbine asset root (`THREE.Group`).
 */
export function assembleWeapon({
  config = WEAPON_CONFIG,
  pass = 5,
  detailLevel = 'high', // 'high' | 'lod1' | 'collision'
  clay = false,
  materials = null,
  textureLoader = null,
  texturesMap = null,
} = {}) {
  const mats = materials || createMaterialLibrary({ pass, clay, textureLoader, texturesMap });

  if (detailLevel === 'collision') {
    return { root: buildCollisionProxy(config, mats), materials: mats, components: {} };
  }

  const root = new THREE.Group();
  root.name = config.meta.name;

  const opts = { pass, detailLevel };
  const mainBody = buildMainBody(config, mats, opts);
  const stock = buildStockAssembly(config, mats, opts);
  const pistolGrip = buildPistolGrip(config, mats, opts);
  const controls = buildTriggerGuardAndControls(config, mats, opts);
  const magazine = buildMagazine(config, mats, opts);
  const handguard = buildHandguardAndRails(config, mats, opts);
  const optic = buildOpticAndMount(config, mats, opts);
  const upperAcc = buildUpperAccessory(config, mats, opts);
  const forwardGrip = buildForwardGrip(config, mats, opts);
  const frontSight = buildFrontSightAndGasBlock(config, mats, opts);
  const suppressor = buildSuppressor(config, mats, opts);

  const topLevel = [
    mainBody,
    stock,
    pistolGrip,
    controls,
    magazine,
    handguard,
    optic,
    upperAcc,
    forwardGrip,
    frontSight,
    suppressor,
  ];
  topLevel.forEach((part) => {
    part.userData.restPosition = part.position.clone();
    root.add(part);
  });

  const upperCover = mainBody.getObjectByName('UpperCover');
  if (upperCover) {
    upperCover.userData.restPosition = upperCover.position.clone();
  }

  // Safety fallback: ensure any mesh using a `vertexColors === true` material has a valid `color` attribute
  // (e.g. custom sub-meshes not routed through `buildMergedMeshes`) so no surface can ever render black!
  if (!clay) {
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
      const needsVertexColor = matList.some((m) => m && m.vertexColors === true);
      if (needsVertexColor && !obj.geometry.getAttribute('color')) {
        const pos = obj.geometry.getAttribute('position');
        if (pos && pos.count > 0) {
          const neutralColors = new Float32Array(pos.count * 3);
          neutralColors.fill(1.0);
          obj.geometry.setAttribute('color', new THREE.Float32BufferAttribute(neutralColors, 3));
        }
      }
    });
  }

  const components = {
    MainBody: mainBody,
    UpperCover: upperCover,
    StockAssembly: stock,
    PistolGrip: pistolGrip,
    TriggerGuardAndControls: controls,
    Magazine: magazine,
    HandguardAndRails: handguard,
    OpticAndMount: optic,
    UpperAccessory: upperAcc,
    ForwardGrip: forwardGrip,
    FrontSightAndGasBlock: frontSight,
    Suppressor: suppressor,
  };

  return { root, materials: mats, components };
}

/**
 * Computes exact asset triangle, mesh, vertex, and unique material counts on a root group.
 */
export function computeAssetStats(root) {
  let triangles = 0;
  let vertices = 0;
  let meshes = 0;
  const materialSet = new Set();

  root.traverse((obj) => {
    if (obj.isMesh && obj.visible) {
      meshes++;
      const g = obj.geometry;
      if (g) {
        const pos = g.getAttribute('position');
        if (pos) {
          vertices += pos.count;
          triangles += g.index ? g.index.count / 3 : pos.count / 3;
        }
      }
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => materialSet.add(m));
      } else if (obj.material) {
        materialSet.add(obj.material);
      }
    }
  });

  return {
    triangles: Math.round(triangles),
    vertices,
    meshes,
    materials: materialSet.size,
  };
}
