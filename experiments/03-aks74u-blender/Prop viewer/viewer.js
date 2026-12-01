import * as THREE from 'three/webgpu';
import { Fn, If, float, mix, pass, perspectiveDepthToViewZ, screenCoordinate, screenSize, screenUV, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import stage from './stage.json';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

import modelURL from './web-assets/reference-prop.glb?url';
import setURL from './web-assets/serrana.glb?url';
import sunURL from './web-assets/window.hdr?url';
import mistURL from './web-assets/courtyard.hdr?url';
import sunBake from './public/assets/serrana-studio.jpg?url';
import mistBake from './public/assets/serrana-courtyard.jpg?url';

const splash = document.querySelector('#splash');
const phase = document.querySelector('#phase');
const progress = document.querySelector('progress');
const canvas = document.querySelector('#viewport');
const errorMessage = document.querySelector('#error');
const presets = {
  studio: { file: sunURL, bake: sunBake, intensity: .41, rotation: 0, key: 680, direction: [-4, 5, -3], tint: 0xffdfbc, exposure: 1.16 },
  courtyard: { file: mistURL, bake: mistBake, intensity: .83, rotation: 2.0, key: 380, direction: [3, 8, -4], tint: 0xeaf2ff, exposure: 1.07 }
};

async function start() {
  const renderer = new THREE.WebGPURenderer({canvas, antialias: true, alpha: false});
  await renderer.init();
  // Grade in display-linear space; the renderer applies the sRGB transfer last.
  const luma = vec3(.2126, .7152, .0722);
  const agx = renderer.library.getToneMappingFunction(THREE.AgXToneMapping);
  const film = Fn(([radiance, exposure]) => {
    const offset = screenUV.sub(.5).mul(2);
    const transmission = offset.dot(offset).mul(.16).add(1).reciprocal();
    const display = agx(radiance.mul(transmission), exposure);
    const density = display.dot(luma);
    const shadows = density.smoothstep(.015, .23).oneMinus();
    const sunlight = density.smoothstep(.16, .62);
    const print = mix(vec3(density), display, .88)
      .mul(vec3(1).add(vec3(-.09, .005, .10).mul(shadows)).add(vec3(.11, .018, -.105).mul(sunlight)))
      .pow(1.11).add(vec3(.0016, .0020, .0028).mul(shadows));
    // A stable monochrome grain keeps still frames quiet and the small handwriting readable.
    const pixel = screenCoordinate.xy.floor();
    const grain = pixel.dot(vec2(.06711056, .00583715)).fract().mul(52.9829189).fract()
      .add(pixel.dot(vec2(.01357, .07931)).fract().mul(39.3468).fract()).sub(1);
    return print.add(grain.mul(density.mul(density.oneMinus()).sqrt()).mul(.014)).clamp();
  });
  renderer.library.addToneMapping(film, THREE.CustomToneMapping);
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(31, 1, 0.02, 160);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.minPolarAngle = THREE.MathUtils.degToRad(24);
  controls.maxPolarAngle = THREE.MathUtils.degToRad(40);
  controls.rotateSpeed = .43;
  controls.zoomSpeed = .63;
  controls.enablePan = false;

  const key = new THREE.SpotLight(0xffedda, 470, 0, .80, .85, 2);
  key.position.set(-4, 9, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.autoUpdate = false;
  Object.assign(key.shadow.camera, { near: .3, far: 36 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = .009;
  key.shadow.radius = 2.25;
  key.shadow.bias = -.00015;
  scene.add(key, key.target);
  const textureLoader = new THREE.TextureLoader();
  const gltf = new GLTFLoader();
  const irradiance = new Map();
  // The worktop and canvas share a second UV set. Each preset contains
  // path-traced diffuse illumination for the complete tabletop arrangement.
  const receivers = [];
  const shutters = [];
  function setIrradiance(map) {
    for (const sample of receivers) sample.value = map;
  }

  // A single gather models a finite aperture. Depth rejects distant color at
  // silhouettes, and pixels in focus skip the surrounding samples.
  const focus = uniform(12);
  const beauty = pass(scene, camera);
  const rgb = beauty.getTextureNode();
  const depth = beauty.getTextureNode('depth');
  const cameraDistance = value => perspectiveDepthToViewZ(value, camera.near, camera.far).negate();
  const lens = new THREE.RenderPipeline(renderer);
  lens.outputNode = Fn(() => {
    const dist = cameraDistance(depth.sample(screenUV).r);
    const radius = focus.div(dist).sub(1).abs().mul(screenSize.y).mul(.015).min(5.5);
    const sum = rgb.sample(screenUV).rgb.toVar();
    const weight = float(1).toVar();
    If(radius.greaterThan(.55), () => {
      for (let i = 0; i < 8; i++) {
        const angle = i * 2.399963;
        const ring = Math.sqrt((i + .5) / 8);
        const offset = vec2(Math.cos(angle) * ring, Math.sin(angle) * ring);
        const at = screenUV.add(offset.mul(radius).div(screenSize));
        const delta = cameraDistance(depth.sample(at).r).sub(dist).abs();
        const contribution = delta.smoothstep(.28, 1.15).oneMinus();
        sum.addAssign(rgb.sample(at).rgb.mul(contribution));
        weight.addAssign(contribution);
      }
    });
    // Gather bright neighbors before tone mapping so the brass catches
    // a small halo while the black ink and the cloth stay crisp.
    const glow = vec3(0).toVar();
    const spread = screenSize.y.mul(.0022).clamp(1, 2.6).div(screenSize);
    for (const [x, y] of [[.92, .38], [-.38, .92], [-.92, -.38], [.38, -.92]]) {
      const nearby = rgb.sample(screenUV.add(spread.mul(vec2(x, y)))).rgb;
      const brightness = nearby.dot(luma);
      glow.addAssign(nearby.mul(brightness.smoothstep(.44, 1.6)));
    }
    return vec4(sum.div(weight).add(glow.mul(.046)), 1);
  })();

  let ready = false;
  let frame = 0;
  function invalidate() {
    if (!ready || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      controls.update();
      focus.value = controls.getDistance();
      lens.render();
    });
  }
  controls.addEventListener('change', invalidate);

  const environments = new Map();
  const loader = new HDRLoader();
  let activeEnvironment;
  async function light(name) {
    activeEnvironment = name;
    if (!environments.has(name)) {
      environments.set(name, loader.loadAsync(presets[name].file).catch(error => {
        environments.delete(name); throw error;
      }));
    }
    if (!irradiance.has(name)) {
      irradiance.set(name, textureLoader.loadAsync(presets[name].bake).then(map => {
        // The standalone atlas uses the same glTF UV origin as the embedded maps.
        map.flipY = false;
        return map;
      }).catch(error => { irradiance.delete(name); throw error; }));
    }
    const [texture, baked] = await Promise.all([environments.get(name), irradiance.get(name)]);
    if (activeEnvironment !== name) return;
    setIrradiance(baked);
    for (const slat of shutters) slat.visible = name === 'studio';
    texture.mapping = THREE.EquirectangularReflectionMapping;
    const preset = presets[name];
    scene.environment = texture;
    scene.environmentRotation.y = preset.rotation;
    scene.environmentIntensity = preset.intensity;
    scene.background = texture;
    scene.backgroundRotation.y = preset.rotation;
    scene.backgroundIntensity = preset.intensity;
    scene.backgroundBlurriness = .48;
    renderer.toneMappingExposure = preset.exposure;
    key.position.fromArray(preset.direction).multiplyScalar(1.55);
    key.shadow.needsUpdate = true;
    invalidate();
    key.color.setHex(preset.tint);
    key.intensity = preset.key;
  }

  const transfers = new Map();
  function track(url) {
    return event => {
      if (!event.lengthComputable || !event.total) return;
      transfers.set(url, event);
      if (transfers.size !== 2) return;
      const events = [...transfers.values()];
      progress.max = events.reduce((sum, e) => sum + e.total, 0);
      progress.value = events.reduce((sum, e) => sum + e.loaded, 0);
    };
  }
  const [asset, dressing] = await Promise.all([
    gltf.loadAsync(modelURL, track(modelURL)),
    gltf.loadAsync(setURL, track(setURL)),
    light('studio')
  ]);
  const studioBake = await irradiance.get('studio');
  dressing.scene.traverse(obj => {
    if (!obj.isMesh) return;
    const source = obj.material;
    if (obj.name.startsWith('Shutter')) {
      source.colorWrite = false;
      source.depthWrite = false;
      obj.castShadow = true;
      shutters.push(obj);
      return;
    }
    for (const map of [source.map, source.normalMap, source.roughnessMap]) {
      if (map) map.anisotropy = Math.min(8, renderer.getMaxAnisotropy());
    }
    if (obj.name === 'Worktop' || obj.name === 'Canvas') {
      const baked = texture(studioBake, uv(1));
      const material = new THREE.MeshStandardNodeMaterial();
      material.colorNode = vec3(0);
      material.emissiveNode = texture(source.map).rgb.mul(baked.rgb.pow(2).mul(6));
      material.roughness = obj.name === 'Canvas' ? .97 : .82;
      obj.material = material;
      receivers.push(baked);
    } else {
      obj.castShadow = true;
    }
    obj.receiveShadow = true;
  });
  scene.add(dressing.scene);
  const model = asset.scene;
  model.quaternion.fromArray(stage.rotation);
  model.position.fromArray(stage.position);
  const bounds = new THREE.Box3().setFromObject(model, true);
  scene.add(model);
  model.traverse(obj => {
    if (!obj.isMesh) return;
    obj.castShadow = !obj.material.transparent;
    obj.receiveShadow = true;
    obj.material.fog = false;
    for (const map of [obj.material.map, obj.material.normalMap, obj.material.roughnessMap, obj.material.aoMap]) {
      if (map) map.anisotropy = Math.min(8, renderer.getMaxAnisotropy());
    }
  });
  let framing = 'table';
  let inspectionPoint = null;
  const views = { table: bounds };
  const pickable = [];
  model.traverse(obj => { if (obj.isMesh) pickable.push(obj); });
  dressing.scene.traverse(obj => {
    if (!obj.isMesh) return;
    if (!obj.name.startsWith('Shutter')) pickable.push(obj);
    const view = /Serrana_passage|Three_arches|Suspension_ring|Waxed_lanyard|Cord_whipping/i.test(obj.name) ? 'chart'
      : /Field_notes|Waystation|Journal_cover|Leaf_block|Leaf_deckle|Print_corner_tape/i.test(obj.name) ? 'journal' : null;
    if (!view) return;
    obj.userData.shot = view;
    (views[view] ??= new THREE.Box3()).expandByObject(obj, true);
  });
  let homeDistance = 1;
  function home() {
    const chosen = views[framing] ?? bounds;
    const detail = chosen !== bounds;
    const target = chosen.getCenter(new THREE.Vector3());
    if (inspectionPoint) {
      target.copy(inspectionPoint);
    } else if (!detail) {
      // Keep both ends of the route in frame on the tabletop.
      target.lerp(views.chart.clone().union(views.journal).getCenter(new THREE.Vector3()), .35);
      target.z -= .22;
    }
    const corners = [];
    for (const x of [chosen.min.x, chosen.max.x]) {
      for (const y of [chosen.min.y, chosen.max.y]) {
        for (const z of [chosen.min.z, chosen.max.z]) corners.push(new THREE.Vector3(x, y, z).sub(target));
      }
    }
    const halfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const portrait = camera.aspect < .85;
    const axis = (detail ? new THREE.Vector3(framing === 'chart' ? .09 : -.14, 2.85, 1)
      : portrait ? new THREE.Vector3(1.04, 1.95, .43) : new THREE.Vector3(.35, 1.86, 1)).normalize();
    controls.minPolarAngle = THREE.MathUtils.degToRad(detail ? 12 : 24);
    controls.maxPolarAngle = THREE.MathUtils.degToRad(detail ? 32 : 40);
    const right = new THREE.Vector3().crossVectors(camera.up, axis).normalize();
    const up = new THREE.Vector3().crossVectors(axis, right);
    // A wide, shallow frame otherwise leaves the table small in a field of wood.
    const wide = THREE.MathUtils.smoothstep(camera.aspect, 1.65, 2.25);
    const tabletopScale = portrait ? .83 : THREE.MathUtils.lerp(.87, .71, wide);
    const distance = inspectionPoint ? (portrait ? 3.45 : 3.05) : (detail ? 1.03 : tabletopScale) * Math.max(...corners.map(v => v.dot(axis) + Math.max(
      Math.abs(v.dot(right)) / (halfFov * camera.aspect * .84),
      Math.abs(v.dot(up)) / (halfFov * (detail ? .82 : portrait ? .71 : .66))
    )));
    homeDistance = distance;
    const heading = Math.atan2(axis.x, axis.z);
    const arc = inspectionPoint ? .58 : portrait ? .16 : .24;
    controls.minAzimuthAngle = heading - arc;
    controls.maxAzimuthAngle = heading + arc;
    controls.minDistance = inspectionPoint ? 1.05 : distance * (detail ? .6 : .70);
    controls.maxDistance = inspectionPoint ? 5.4 : distance * 1.065;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    controls.target.copy(target);
    camera.position.copy(target).addScaledVector(axis, distance);
    camera.lookAt(target); controls.update(); invalidate();
  }
  function resize() {
    const {width, height} = canvas.getBoundingClientRect();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt((1600 * 900) / (width * height))));
    renderer.setSize(width, height, false);
    camera.aspect = width / height; camera.updateProjectionMatrix();
  }
  resize(); home();
  new ResizeObserver(() => {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const oldAspect = camera.aspect;
    const offset = camera.position.clone().sub(controls.target);
    const zoom = offset.length() / homeDistance;
    resize();
    if (Math.abs(camera.aspect - oldAspect) > .0001) {
      home();
      if ((camera.aspect < .85) === (oldAspect < .85)) {
        camera.position.copy(controls.target).add(offset.setLength(zoom * homeDistance));
        controls.update();
      }
    }
    invalidate();
  }).observe(canvas);
  window.addEventListener('keydown', event => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape') {
      framing = 'table';
      inspectionPoint = null;
      home();
    } else if (event.key.toLowerCase() === 'l') {
      light(activeEnvironment === 'studio' ? 'courtyard' : 'studio').catch(showError);
    }
  });
  const picker = new THREE.Raycaster();
  let gesture;
  canvas.addEventListener('pointerdown', event => {
    gesture = event.isPrimary ? [event.clientX, event.clientY] : null;
  });
  canvas.addEventListener('pointercancel', () => { gesture = null; });
  canvas.addEventListener('pointerup', event => {
    const start = gesture;
    gesture = null;
    if (!start || event.button !== 0 || Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 5) return;
    const rect = canvas.getBoundingClientRect();
    picker.setFromCamera(new THREE.Vector2(
      (event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2
    ), camera);
    const hit = picker.intersectObjects(pickable, false)[0];
    const shot = hit?.object.userData.shot;
    if (!hit || hit.object.name === 'Canvas' || hit.object.name === 'Worktop') {
      if (!inspectionPoint && framing === 'table') return;
      inspectionPoint = null;
      framing = 'table';
    } else if (shot && shot !== framing) {
      inspectionPoint = null;
      framing = shot;
    } else {
      inspectionPoint = hit.point.clone();
      framing = shot ?? 'table';
    }
    home();
  });
  phase.textContent = 'Preparing lighting';
  progress.removeAttribute('value');
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  focus.value = controls.getDistance();
  key.shadow.needsUpdate = true;
  lens.render();
  await renderer.backend.device?.queue.onSubmittedWorkDone();
  performance.mark('viewer-ready');
  splash.classList.add('ready');
  setTimeout(() => splash.remove(), 620);
  ready = true;
  invalidate();
}
function showError(error) {
  console.error(error);
  errorMessage.hidden = false;
  document.querySelector('#load-state')?.setAttribute('hidden', '');
}
start().catch(showError);
