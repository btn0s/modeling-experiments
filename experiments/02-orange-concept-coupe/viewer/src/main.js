import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const params = new URLSearchParams(window.location.search);

const state = {
  view: params.get('view') || 'front34',
  finish: params.get('clay') === '1' ? 'clay' : (params.get('finish') || 'orange'),
  wireframe: params.get('wire') === '1',
  hideUi: params.get('ui') === '0',
};

const container = document.getElementById('viewport');
const hud = document.getElementById('hud');
if (state.hideUi) hud.classList.add('hidden');

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(params.get('bg') ? `#${params.get('bg')}` : '#14161a');

/**
 * Builds a dark automotive light-tunnel studio environment for PMREM reflections:
 * broad overhead longitudinal softbox + crisp side beltline strips so continuous
 * Catmull-Clark SubD curvature reads cleanly in both Clearcoat Orange and Satin Clay.
 */
function createAutomotiveStudioEnv(pmremGenerator) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b0d11);

  const addPanel = (w, h, color, intensity, pos, lookTarget = [0, 0.5, 0]) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(...pos);
    mesh.lookAt(...lookTarget);
    envScene.add(mesh);
  };

  // Overhead longitudinal studio light bank (flows unbroken from nose -> roof -> fastback)
  addPanel(5.2, 14.0, 0xf8fafc, 3.6, [0, 7.5, 0], [0, 0, 0]);
  // Left & right beltline softbox strips (sculpt shoulder & door barrel curvature)
  addPanel(14.0, 2.2, 0xeef2ff, 2.1, [8.5, 2.3, 0], [0, 0.6, 0]);
  addPanel(14.0, 2.2, 0xfff7ed, 2.0, [-8.5, 2.3, 0], [0, 0.6, 0]);
  // Front & rear low fill strips (reveal splitter, intakes & M-diffuser strakes)
  addPanel(6.5, 1.8, 0xe2e8f0, 1.65, [0, 1.8, 10.0], [0, 0.4, 0]);
  addPanel(6.5, 1.8, 0xe2e8f0, 1.55, [0, 1.9, -10.0], [0, 0.5, 0]);

  const rt = pmremGenerator.fromScene(envScene, 0.035);
  envScene.traverse((o) => {
    if (o.isMesh) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
  return rt.texture;
}

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = createAutomotiveStudioEnv(pmrem);
scene.environmentIntensity = 0.92;
pmrem.dispose();

// Studio directional & hemisphere lights for crisp contact shadows and aperture depth
const keyLight = new THREE.DirectionalLight(0xfffaf4, 1.85);
keyLight.position.set(4.8, 7.6, 5.4);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 1.0;
keyLight.shadow.camera.far = 22.0;
const sc = 3.2;
keyLight.shadow.camera.left = -sc;
keyLight.shadow.camera.right = sc;
keyLight.shadow.camera.top = sc;
keyLight.shadow.camera.bottom = -sc;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.normalBias = 0.012;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xdbeafe, 1.15);
rimLight.position.set(-5.6, 4.4, -6.2);
scene.add(rimLight);

const frontFill = new THREE.DirectionalLight(0xf1f5f9, 0.72);
frontFill.position.set(0.0, 2.2, 7.5);
scene.add(frontFill);

const hemi = new THREE.HemisphereLight(0xdce3ee, 0x1b1e24, 0.55);
scene.add(hemi);

// Subtle studio floor disc + contact shadow catcher
const floorDisc = new THREE.Mesh(
  new THREE.CircleGeometry(7.5, 64),
  new THREE.MeshStandardMaterial({
    color: 0x181b20,
    roughness: 0.88,
    metalness: 0.05,
  })
);
floorDisc.rotation.x = -Math.PI * 0.5;
floorDisc.position.y = -0.002;
floorDisc.receiveShadow = true;
scene.add(floorDisc);

const shadowCatcher = new THREE.Mesh(
  new THREE.PlaneGeometry(12, 12),
  new THREE.ShadowMaterial({ opacity: 0.44 })
);
shadowCatcher.rotation.x = -Math.PI * 0.5;
shadowCatcher.position.y = -0.0005;
shadowCatcher.receiveShadow = true;
scene.add(shadowCatcher);

const camera = new THREE.PerspectiveCamera(26, window.innerWidth / window.innerHeight, 0.08, 60);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.minDistance = 2.6;
controls.maxDistance = 18.0;
controls.maxPolarAngle = Math.PI * 0.495;

function updateFrustumOffset() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!state.hideUi && w > 820) {
    camera.setViewOffset(w, h, -108, 0, w, h);
  } else {
    camera.clearViewOffset();
  }
}

export function setCameraPreset(preset) {
  state.view = preset;
  controls.up?.set?.(0, 1, 0);
  camera.up.set(0, 1, 0);

  if (preset === 'front34') {
    camera.fov = 25;
    camera.position.set(5.35, 1.38, 7.15);
    controls.target.set(0.0, 0.54, 0.02);
  } else if (preset === 'side') {
    camera.fov = 22;
    camera.position.set(10.6, 0.66, -0.04);
    controls.target.set(0.0, 0.58, -0.04);
  } else if (preset === 'front') {
    camera.fov = 23;
    camera.position.set(0.0, 0.76, 9.4);
    controls.target.set(0.0, 0.60, 0.0);
  } else if (preset === 'rear34') {
    camera.fov = 25;
    camera.position.set(-5.35, 1.40, -7.15);
    controls.target.set(0.0, 0.56, -0.04);
  } else if (preset === 'top') {
    camera.fov = 24;
    camera.position.set(0.001, 10.8, -0.03);
    camera.up.set(-1, 0, 0);
    controls.target.set(0.0, 0.45, -0.03);
  }

  controls.update();
  if (preset === 'top') {
    camera.up.set(-1, 0, 0);
    camera.lookAt(controls.target);
  }
  camera.updateProjectionMatrix();
  updateFrustumOffset();

  document.querySelectorAll('#camera-buttons button[data-view]').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === preset);
  });
}

// Upgraded automotive PBR palette for Concept Orange vs. Satin Clay inspection shader
function buildAutomotivePalette() {
  return {
    M_OrangePaint: new THREE.MeshPhysicalMaterial({
      name: 'M_OrangePaint',
      color: 0xd63e0b,
      metalness: 0.28,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.032,
      ior: 1.56,
      sheen: 0.22,
      sheenColor: new THREE.Color(0xff7c2a),
      envMapIntensity: 1.15,
    }),
    M_BlackTrim: new THREE.MeshPhysicalMaterial({
      name: 'M_BlackTrim',
      color: 0x15171b,
      metalness: 0.08,
      roughness: 0.38,
      clearcoat: 0.12,
      clearcoatRoughness: 0.28,
    }),
    M_DarkCavity: new THREE.MeshStandardMaterial({
      name: 'M_DarkCavity',
      color: 0x07080a,
      metalness: 0.0,
      roughness: 0.88,
    }),
    M_GlossBlack: new THREE.MeshPhysicalMaterial({
      name: 'M_GlossBlack',
      color: 0x0a0b0e,
      metalness: 0.06,
      roughness: 0.09,
      clearcoat: 0.9,
      clearcoatRoughness: 0.04,
    }),
    M_Glazing: new THREE.MeshPhysicalMaterial({
      name: 'M_Glazing',
      color: 0x0d1218,
      metalness: 0.04,
      roughness: 0.03,
      transparent: true,
      opacity: 0.78,
      clearcoat: 1.0,
      clearcoatRoughness: 0.01,
      envMapIntensity: 1.45,
    }),
    M_TireRubber: new THREE.MeshStandardMaterial({
      name: 'M_TireRubber',
      color: 0x131518,
      metalness: 0.02,
      roughness: 0.62,
    }),
    M_GunmetalRim: new THREE.MeshPhysicalMaterial({
      name: 'M_GunmetalRim',
      color: 0x454b54,
      metalness: 0.88,
      roughness: 0.26,
      clearcoat: 0.22,
      clearcoatRoughness: 0.14,
    }),
    M_BrakeRotor: new THREE.MeshStandardMaterial({
      name: 'M_BrakeRotor',
      color: 0x5c626c,
      metalness: 0.86,
      roughness: 0.40,
    }),
    M_BrakeCaliper: new THREE.MeshStandardMaterial({
      name: 'M_BrakeCaliper',
      color: 0x1f2228,
      metalness: 0.50,
      roughness: 0.34,
    }),
    M_LED_White: new THREE.MeshStandardMaterial({
      name: 'M_LED_White',
      color: 0xffffff,
      emissive: 0xf0f7ff,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    }),
    M_LED_Red: new THREE.MeshStandardMaterial({
      name: 'M_LED_Red',
      color: 0xff180a,
      emissive: 0xff1606,
      emissiveIntensity: 2.5,
      roughness: 0.15,
    }),
    M_Interior: new THREE.MeshStandardMaterial({
      name: 'M_Interior',
      color: 0x0b0c0f,
      metalness: 0.0,
      roughness: 0.82,
    }),
  };
}

const orangePalette = buildAutomotivePalette();
const clayMaterial = new THREE.MeshPhysicalMaterial({
  name: 'M_SatinClay',
  color: 0x8e939c,
  metalness: 0.02,
  roughness: 0.30,
  clearcoat: 0.30,
  clearcoatRoughness: 0.15,
  envMapIntensity: 0.95,
});

let carRoot = null;
const meshOriginalMats = new Map();
let assetStats = { triangles: 0, meshes: 0, materials: 0 };

function applyFinishAndWireframe() {
  if (!carRoot) return;
  const isClay = state.finish === 'clay';

  carRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    const orig = meshOriginalMats.get(obj);
    if (!orig) return;

    if (isClay) {
      obj.material = Array.isArray(orig) ? orig.map(() => clayMaterial) : clayMaterial;
    } else {
      obj.material = orig;
    }

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (m) m.wireframe = state.wireframe;
    });
  });

  document.querySelectorAll('button[data-finish]').forEach((b) => {
    b.classList.toggle('active', b.dataset.finish === state.finish);
  });
  document.getElementById('btn-wire')?.classList.toggle('active', state.wireframe);
  const sub = document.getElementById('subtitle-status');
  if (sub) {
    sub.textContent = isClay ? 'Satin Clay · Pure-Quad SubD' : 'Concept Orange · 4.30 m';
  }
}

let resolveReady;
const readyPromise = new Promise((r) => {
  resolveReady = r;
});

const loader = new GLTFLoader();
loader.load(
  './orange_concept_coupe.glb',
  (gltf) => {
    carRoot = gltf.scene;
    let tris = 0;
    let meshes = 0;
    const matNames = new Set();

    carRoot.traverse((obj) => {
      if (!obj.isMesh) return;
      meshes++;
      const g = obj.geometry;
      if (g) {
        tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      }
      const mapMat = (m) => {
        const name = m?.name || 'M_BlackTrim';
        matNames.add(name);
        return orangePalette[name] || m;
      };
      const upgraded = Array.isArray(obj.material) ? obj.material.map(mapMat) : mapMat(obj.material);
      meshOriginalMats.set(obj, upgraded);
      obj.material = upgraded;
      obj.castShadow = true;
      obj.receiveShadow = true;
    });

    assetStats = {
      triangles: Math.round(tris),
      meshes,
      materials: matNames.size,
    };

    document.getElementById('stat-tris').textContent = assetStats.triangles.toLocaleString();
    document.getElementById('stat-meshes').textContent = String(assetStats.meshes);
    document.getElementById('stat-mats').textContent = String(assetStats.materials);

    scene.add(carRoot);
    applyFinishAndWireframe();
    setCameraPreset(state.view);
    resolveReady(assetStats);
  },
  undefined,
  (err) => {
    console.error('Failed to load orange_concept_coupe.glb:', err);
  }
);

document.querySelectorAll('#camera-buttons button[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => setCameraPreset(btn.dataset.view));
});

document.querySelectorAll('button[data-finish]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.finish = btn.dataset.finish;
    applyFinishAndWireframe();
  });
});

document.getElementById('btn-wire').addEventListener('click', () => {
  state.wireframe = !state.wireframe;
  applyFinishAndWireframe();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  updateFrustumOffset();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

setCameraPreset(state.view);

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
animate();

// Deterministic inspection & screenshot hook for headless verification
window.__COUPE_VIEWER__ = {
  ready: readyPromise,
  getStats() {
    return { ...assetStats };
  },
  setCameraPreset,
  configure(overrides = {}) {
    if (overrides.clay !== undefined) {
      state.finish = overrides.clay ? 'clay' : 'orange';
    }
    if (overrides.finish !== undefined) {
      state.finish = overrides.finish;
    }
    if (overrides.wireframe !== undefined) {
      state.wireframe = Boolean(overrides.wireframe);
    }
    if (overrides.hideUi !== undefined) {
      state.hideUi = Boolean(overrides.hideUi);
      hud.classList.toggle('hidden', state.hideUi);
    }
    if (overrides.bg !== undefined) {
      scene.background.set(overrides.bg);
    }
    applyFinishAndWireframe();
    if (overrides.view !== undefined) {
      setCameraPreset(overrides.view);
    } else {
      updateFrustumOffset();
    }
    renderer.render(scene, camera);
    return { ...assetStats };
  },
};
