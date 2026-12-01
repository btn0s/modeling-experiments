import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { WEAPON_CONFIG } from './config/weaponConfig.js';
import { assembleWeapon, computeAssetStats, COMPONENT_ORDER } from './assembleWeapon.js';

const params = new URLSearchParams(window.location.search);

const state = {
  pass: Number(params.get('pass') || 5),
  detailLevel: params.get('lod') || 'high',
  clay: params.get('clay') === '1',
  wireframe: params.get('wire') === '1',
  exploded: params.get('exploded') === '1',
  lighting: params.get('light') || 'studio', // 'studio' | 'game'
  view: params.get('view') || 'quarter',
  hideUi: params.get('ui') === '0',
  isolate: params.get('isolate') || null,
  selectedComponent: null,
  visibility: {},
};

COMPONENT_ORDER.forEach((c) => {
  state.visibility[c.id] = state.isolate ? (c.id === state.isolate || c.parentId === state.isolate) : true;
  if (state.isolate === 'UpperCover' && c.id === 'MainBody') {
    // Allow UpperCover to be seen if MainBody group stays visible while hiding MainBody's own mesh
    state.visibility.MainBody = true;
  }
});

const container = document.getElementById('viewport');
const hud = document.getElementById('hud');
if (state.hideUi) hud.classList.add('hidden');

const STUDIO_DEFAULT_BG = '#16191e';
const GAME_DEFAULT_BG = '#1c242e';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.10;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(params.get('bg') ? `#${params.get('bg')}` : STUDIO_DEFAULT_BG);

/**
 * Builds a dark gunsmith studio HDRI with negative-fill walls (#080a0d) and positioned
 * longitudinal softbox strips on both +Z and -Z/top so oiled steel & anodized aluminum
 * retain deep dark core reflections between crisp cylindrical highlights in all views.
 */
function buildGunsmithStudioEnv(pmremGen) {
  const envScene = new THREE.Scene();
  const disposables = [];

  const boxGeo = new THREE.BoxGeometry(16, 12, 16);
  const boxMat = new THREE.MeshBasicMaterial({ color: 0x080a0d, side: THREE.BackSide, toneMapped: false });
  envScene.add(new THREE.Mesh(boxGeo, boxMat));
  disposables.push(boxGeo, boxMat);

  const addPanel = (w, h, hex, intensity, pos, target = [0, 0, 0]) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.lookAt(...target);
    envScene.add(mesh);
    disposables.push(geo, mat);
  };

  // Overhead-front warm-ivory key softbox (+Z/top) + soft outer diffuser skirt
  addPanel(9.4, 3.0, 0xfff3e2, 0.85, [-0.4, 5.35, 4.65]);
  addPanel(7.4, 1.75, 0xfff6ea, 3.55, [-0.4, 5.15, 4.45]);

  // Cool-slate high rim softbox (-Z/top-rear) so -Z FPS & Left views get sleek cylindrical rim highlights
  addPanel(9.6, 2.9, 0xd4e2f6, 0.78, [-0.45, 5.15, -4.75]);
  addPanel(7.6, 1.65, 0xdceaf9, 3.20, [-0.45, 4.95, -4.50]);

  // Narrow overhead crown strip for top rails, EOTech arch, and Perst-4 top controls
  addPanel(8.2, 0.85, 0xf4f7fc, 2.35, [0.0, 5.85, 0.15]);

  // Restrained muzzle/butt side accent cards for bevel & endcap separation
  addPanel(3.2, 2.5, 0xe4edf8, 1.25, [5.9, 1.35, 3.1]);
  addPanel(3.0, 2.3, 0xd6e2f2, 1.05, [-5.9, 1.75, -2.9]);

  // Subtle warm-amber lower bounce card so undersides aren't crushed to pure black
  addPanel(8.8, 5.6, 0x2c241d, 1.30, [0.0, -5.5, 0.0]);

  const rt = pmremGen.fromScene(envScene, 0.028);
  disposables.forEach((d) => d.dispose());
  return rt.texture;
}

const pmrem = new THREE.PMREMGenerator(renderer);
const studioEnv = buildGunsmithStudioEnv(pmrem);
scene.environment = studioEnv;
scene.environmentIntensity = 0.78;

const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.015, 25);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;

function configureWeaponShadow(light, mapRes = 2048, halfExtent = 0.56) {
  light.castShadow = true;
  light.shadow.mapSize.set(mapRes, mapRes);
  light.shadow.camera.near = 0.2;
  light.shadow.camera.far = 4.5;
  light.shadow.camera.left = -halfExtent;
  light.shadow.camera.right = halfExtent;
  light.shadow.camera.top = halfExtent;
  light.shadow.camera.bottom = -halfExtent;
  light.shadow.bias = -0.00015;
  light.shadow.normalBias = 0.0032;
  light.shadow.radius = 2.0;
}

// Viewer-only Lighting Rigs (kept completely outside exported weapon root!)
const studioLights = new THREE.Group();
studioLights.name = 'Viewer_StudioLights';
const keyLight = new THREE.DirectionalLight(0xfff6ea, 2.05);
keyLight.position.set(-0.45, 1.38, 1.52);
configureWeaponShadow(keyLight, 2048, 0.56);
studioLights.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xdce6f5, 0.52);
fillLight.position.set(1.20, 0.28, 1.15);
studioLights.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xd8e6f8, 1.48);
rimLight.position.set(-0.35, 1.25, -1.35);
studioLights.add(rimLight);

const underFill = new THREE.HemisphereLight(0xd8e0ec, 0x1c1917, 0.22);
studioLights.add(underFill);
scene.add(studioLights);

const gameLights = new THREE.Group();
gameLights.name = 'Viewer_GameLights';
const sunLight = new THREE.DirectionalLight(0xfff1dc, 2.55);
sunLight.position.set(0.9, 1.8, 0.85);
configureWeaponShadow(sunLight, 2048, 0.56);
gameLights.add(sunLight);
const skyHemi = new THREE.HemisphereLight(0x9ec5fe, 0x26211c, 0.42);
gameLights.add(skyHemi);
gameLights.visible = false;
scene.add(gameLights);

// Subtle shadow catcher plane outside exported asset
const groundGeo = new THREE.PlaneGeometry(4, 4);
const groundMat = new THREE.ShadowMaterial({ opacity: 0.30 });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.name = 'Viewer_GroundShadowCatcher';
ground.rotation.x = -Math.PI * 0.5;
ground.position.y = -0.255;
ground.receiveShadow = true;
scene.add(ground);

const textureLoader = new THREE.TextureLoader();
let currentBuild = null;

function applyExplodedAndVisibility() {
  if (!currentBuild || !currentBuild.root) return;
  const { components } = currentBuild;
  for (const c of COMPONENT_ORDER) {
    const obj = components[c.id];
    if (!obj) continue;
    obj.visible = state.visibility[c.id] !== false;
    if (state.isolate === 'UpperCover' && c.id === 'MainBody') {
      obj.children.forEach((ch) => {
        if (ch.isMesh) ch.visible = false;
      });
    }
    const rest = obj.userData.restPosition || new THREE.Vector3();
    const off = WEAPON_CONFIG.explodedOffsets[c.id] || [0, 0, 0];
    if (state.exploded) {
      obj.position.set(rest.x + off[0], rest.y + off[1], rest.z + off[2]);
    } else {
      obj.position.copy(rest);
    }
  }

  currentBuild.root.traverse((o) => {
    if (o.isMesh && o.material) {
      o.material.wireframe = state.wireframe;
    }
  });
}

function applyLightingMode() {
  const isStudio = state.lighting === 'studio';
  studioLights.visible = isStudio;
  gameLights.visible = !isStudio;
  scene.environmentIntensity = isStudio ? 0.78 : 0.44;
  scene.background.set(params.get('bg') ? `#${params.get('bg')}` : (isStudio ? STUDIO_DEFAULT_BG : GAME_DEFAULT_BG));
  const btn = document.getElementById('btn-lighting');
  if (btn) btn.textContent = isStudio ? 'Studio Light' : 'Game Light';
}

function rebuildAsset() {
  if (currentBuild && currentBuild.root) {
    scene.remove(currentBuild.root);
    currentBuild.root.traverse((o) => {
      if (o.isMesh && o.geometry) o.geometry.dispose();
    });
  }
  currentBuild = assembleWeapon({
    config: WEAPON_CONFIG,
    pass: state.pass,
    detailLevel: state.detailLevel,
    clay: state.clay,
    textureLoader,
  });
  scene.add(currentBuild.root);
  applyExplodedAndVisibility();
  applyLightingMode();
  updateStatsUI();
  renderComponentList();
}

function updateFrustumOffset() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!state.hideUi && w > 860 && state.view !== 'fps') {
    // Optically center the weapon in the open canvas to the right of the left control panel.
    // FPS keeps a true-centre frustum so the sight line stays on screen centre (viewmodel sits bottom-right).
    camera.setViewOffset(w, h, -122, 0, w, h);
  } else {
    camera.clearViewOffset();
  }
}
export function setCameraPreset(preset) {
  state.view = preset;
  controls.up?.set?.(0, 1, 0);
  camera.up.set(0, 1, 0);
  camera.fov = 36;

  if (preset === 'reference') {
    // Landmark-calibrated comparison camera locked via 50% overlay onto reference.jpg (2000x1721):
    // Matches receiver corners, dust cover crest, RP-1 knob, and bore axis perspective & scale.
    const roll = THREE.MathUtils.degToRad(35.3);
    camera.fov = 30.6;
    camera.position.set(-0.245, 0.148, 1.325);
    controls.target.set(-0.036, -0.062, 0.0);
    ground.visible = false;
    controls.update();
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(controls.target);
    camera.updateProjectionMatrix();
    updateFrustumOffset();
    document.querySelectorAll('#camera-buttons button').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === preset);
    });
    return;
  } else if (preset === 'closeup_grip') {
    const roll = THREE.MathUtils.degToRad(24.0);
    camera.fov = 24;
    camera.position.set(-0.26, -0.02, 0.44);
    controls.target.set(-0.192, -0.092, 0.0);
    ground.visible = false;
    controls.update();
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(controls.target);
    camera.updateProjectionMatrix();
    return;
  } else if (preset === 'closeup_grip_oblique') {
    camera.fov = 26;
    camera.position.set(-0.35, -0.03, 0.34);
    controls.target.set(-0.192, -0.092, 0.0);
    ground.visible = false;
  } else if (preset === 'closeup_handguard') {
    const roll = THREE.MathUtils.degToRad(30.0);
    camera.fov = 24;
    camera.position.set(-0.02, 0.07, 0.46);
    controls.target.set(0.068, 0.002, 0.0);
    ground.visible = false;
    controls.update();
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(controls.target);
    camera.updateProjectionMatrix();
    return;
  } else if (preset === 'closeup_handguard_oblique') {
    camera.fov = 26;
    camera.position.set(-0.17, 0.11, 0.36);
    controls.target.set(0.068, 0.002, 0.0);
    ground.visible = false;
  } else if (preset === 'closeup_stock') {
    const roll = THREE.MathUtils.degToRad(33.0);
    camera.fov = 24.5;
    camera.position.set(-0.45, 0.06, 0.58);
    controls.target.set(-0.365, -0.045, 0.0);
    ground.visible = false;
    controls.update();
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(controls.target);
    camera.updateProjectionMatrix();
    return;
  } else if (preset === 'closeup_optic') {
    const roll = THREE.MathUtils.degToRad(31.0);
    camera.fov = 23.5;
    camera.position.set(-0.19, 0.13, 0.44);
    controls.target.set(-0.072, -0.068 + 0.136, 0.0);
    ground.visible = false;
    controls.update();
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(controls.target);
    camera.updateProjectionMatrix();
    return;
  } else if (preset === 'right') {
    camera.fov = 26;
    camera.position.set(-0.040, -0.025, 1.76);
    controls.target.set(-0.040, -0.025, 0.0);
    ground.visible = false;
  } else if (preset === 'left') {
    camera.fov = 26;
    camera.position.set(-0.040, -0.025, -1.76);
    controls.target.set(-0.040, -0.025, 0.0);
    ground.visible = false;
  } else if (preset === 'top') {
    // Frames v2 bounds [-0.497..+0.420] cleanly with -110 px viewOffset compensation.
    camera.fov = 28;
    camera.position.set(0.045, 1.62, 0.001);
    camera.up.set(0, 0, -1);
    controls.target.set(0.045, 0.0, 0.0);
    ground.visible = false;
  } else if (preset === 'fps') {
    // Right-handed first-person viewmodel. With +X forward and +Y up, screen-right is +Z, so the eye
    // sits on -Z (left of the bore) and the carbine reads in the RIGHT shoulder, entering bottom-right,
    // angled forward-left toward screen centre, showing the -Z side and the EOTech rear window.
    camera.fov = 54;
    camera.position.set(-0.47, 0.1, -0.12);
    controls.target.set(0.34, 0.035, -0.015);
    // No ground plane in FPS: a floor ~0.25 m under the viewmodel casts a stray floating shadow.
    ground.visible = false;
  } else {
    // 3/4 inspection hero view (centered cleanly even when HUD sidebars are visible)
    camera.fov = 35;
    const mult = state.exploded ? 1.28 : state.hideUi ? 1.0 : 1.22;
    camera.position.set(-0.48 * mult, 0.23 * mult, 0.96 * mult);
    controls.target.set(-0.04, -0.02, 0.0);
    ground.visible = !state.exploded;
  }

  camera.updateProjectionMatrix();
  updateFrustumOffset();
  controls.update();

  document.querySelectorAll('#camera-buttons button').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === preset);
  });
}

function updateStatsUI() {
  if (!currentBuild) return;
  const stats = computeAssetStats(currentBuild.root);
  document.getElementById('stat-tris').textContent = stats.triangles.toLocaleString();
  document.getElementById('stat-meshes').textContent = String(stats.meshes);
  document.getElementById('stat-mats').textContent = String(stats.materials);
  document.getElementById('stat-draws').textContent = `${stats.meshes} (mesh pass)`;

  const lodLabel = state.detailLevel === 'high' ? 'High Detail' : state.detailLevel === 'lod1' ? 'LOD 1' : 'Collision Proxy';
  document.getElementById('subtitle-status').textContent = `Pass ${state.pass} · ${lodLabel}`;
}

function renderComponentList() {
  const list = document.getElementById('comp-list');
  if (!list) return;
  list.innerHTML = '';
  for (const comp of COMPONENT_ORDER) {
    const row = document.createElement('div');
    row.className = 'comp-row' + (state.selectedComponent === comp.id ? ' selected' : '');
    const label = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = state.visibility[comp.id] !== false;
    cb.disabled = state.detailLevel === 'collision';
    cb.addEventListener('change', () => {
      state.visibility[comp.id] = cb.checked;
      applyExplodedAndVisibility();
      updateStatsUI();
    });
    const span = document.createElement('span');
    span.textContent = comp.parentId ? `↳ ${comp.label}` : comp.label;
    label.appendChild(cb);
    label.appendChild(span);
    row.appendChild(label);
    list.appendChild(row);
  }
}

// Wire UI Controls
document.querySelectorAll('#camera-buttons button').forEach((btn) => {
  btn.addEventListener('click', () => setCameraPreset(btn.dataset.view));
});

document.querySelectorAll('#lod-buttons button').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.detailLevel = btn.dataset.lod;
    document.querySelectorAll('#lod-buttons button').forEach((b) => b.classList.toggle('active', b === btn));
    rebuildAsset();
  });
});

document.querySelectorAll('#pass-buttons button[data-pass]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.pass = Number(btn.dataset.pass);
    document.querySelectorAll('#pass-buttons button[data-pass]').forEach((b) => b.classList.toggle('active', b === btn));
    rebuildAsset();
  });
});

document.getElementById('btn-clay').addEventListener('click', (e) => {
  state.clay = !state.clay;
  e.currentTarget.classList.toggle('active', state.clay);
  rebuildAsset();
});

document.getElementById('btn-wire').addEventListener('click', (e) => {
  state.wireframe = !state.wireframe;
  e.currentTarget.classList.toggle('active', state.wireframe);
  applyExplodedAndVisibility();
});

document.getElementById('btn-lighting').addEventListener('click', () => {
  state.lighting = state.lighting === 'studio' ? 'game' : 'studio';
  applyLightingMode();
});

document.getElementById('btn-exploded').addEventListener('click', (e) => {
  state.exploded = !state.exploded;
  e.currentTarget.classList.toggle('active', state.exploded);
  applyExplodedAndVisibility();
});

document.getElementById('btn-ref-thumb').addEventListener('click', (e) => {
  const ref = document.getElementById('ref-overlay');
  ref.classList.toggle('visible');
  e.currentTarget.classList.toggle('active', ref.classList.contains('visible'));
});

document.getElementById('btn-export-glb').addEventListener('click', () => {
  if (!currentBuild || !currentBuild.root) return;
  const exporter = new GLTFExporter();
  // Ensure exported asset is in non-exploded rest pose and wireframe=false
  const prevExploded = state.exploded;
  const prevWire = state.wireframe;
  state.exploded = false;
  state.wireframe = false;
  applyExplodedAndVisibility();

  exporter.parse(
    currentBuild.root,
    (glbBuffer) => {
      const blob = new Blob([glbBuffer], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tactical_aks74u_${state.detailLevel}.glb`;
      a.click();
      URL.revokeObjectURL(url);
      state.exploded = prevExploded;
      state.wireframe = prevWire;
      applyExplodedAndVisibility();
    },
    (err) => console.error('GLTF export failed:', err),
    { binary: true }
  );
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  updateFrustumOffset();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Expose deterministic inspection hook for automated multi-angle pass renders
window.__WEAPON_VIEWER__ = {
  configure(overrides = {}) {
    let needRebuild = false;
    if (overrides.pass !== undefined && overrides.pass !== state.pass) {
      state.pass = overrides.pass;
      needRebuild = true;
    }
    if (overrides.detailLevel !== undefined && overrides.detailLevel !== state.detailLevel) {
      state.detailLevel = overrides.detailLevel;
      needRebuild = true;
    }
    if (overrides.clay !== undefined && overrides.clay !== state.clay) {
      state.clay = overrides.clay;
      needRebuild = true;
    }
    if (overrides.isolate !== undefined) {
      state.isolate = overrides.isolate;
      COMPONENT_ORDER.forEach((c) => {
        state.visibility[c.id] = state.isolate ? (c.id === state.isolate || c.parentId === state.isolate) : true;
        if (state.isolate === 'UpperCover' && c.id === 'MainBody') state.visibility.MainBody = true;
      });
      needRebuild = true;
    }
    state.wireframe = Boolean(overrides.wireframe);
    state.exploded = Boolean(overrides.exploded);
    document.getElementById('btn-wire')?.classList.toggle('active', state.wireframe);
    document.getElementById('btn-exploded')?.classList.toggle('active', state.exploded);
    if (overrides.lighting !== undefined) state.lighting = overrides.lighting;
    if (overrides.hideUi !== undefined) hud.classList.toggle('hidden', overrides.hideUi);
    if (overrides.bg !== undefined) scene.background.set(overrides.bg);

    if (needRebuild) rebuildAsset();
    else {
      applyExplodedAndVisibility();
      applyLightingMode();
    }
    if (overrides.view) setCameraPreset(overrides.view);
    renderer.render(scene, camera);
    return computeAssetStats(currentBuild.root);
  },
  getRenderCalls() {
    return renderer.info.render.calls;
  },
};

// Initial boot
document.querySelectorAll('#pass-buttons button[data-pass]').forEach((b) => {
  b.classList.toggle('active', Number(b.dataset.pass) === state.pass);
});
document.getElementById('btn-clay').classList.toggle('active', state.clay);
document.getElementById('btn-wire').classList.toggle('active', state.wireframe);
document.getElementById('btn-exploded').classList.toggle('active', state.exploded);

rebuildAsset();
setCameraPreset(state.view);

function animate() {
  requestAnimationFrame(animate);
  if (state.view !== 'reference' && !state.view.startsWith('closeup_')) {
    controls.update();
  }
  renderer.render(scene, camera);
  const el = document.getElementById('stat-total-draws');
  if (el) el.textContent = `${renderer.info.render.calls} (incl. shadows)`;
}
animate();
