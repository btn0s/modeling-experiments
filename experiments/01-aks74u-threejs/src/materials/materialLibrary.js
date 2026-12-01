import * as THREE from 'three';

/**
 * AAA Gunsmith Tactical PBR Material Palette (glTF 2.0 Packed ORM + Vertex Cavity/Wear):
 *   1. Mat_CoatedSteel      — Russian dark charcoal-olive nigrosine/phosphate steel + oiled/scuffed ORM
 *   2. Mat_AnodizedAluminum — Dark graphite-slate Type III hard-coat anodized CNC aluminum + ORM
 *   3. Mat_DarkPolymer      — Charcoal-plum-black EDM-stippled glass-filled polyamide + satin ORM
 *   4. Mat_BakeliteAndWood  — Rich Soviet AG-4S swirled amber-oxblood phenolic bakelite & laminated wood
 *   5. Mat_ExposedMetal     — Burnished gunmetal steel fasteners, plungers & wear accents
 *   6. Mat_OpticGlass       — Blue-emerald anti-reflective dichroic optic reflector glass
 *   7. Mat_TacticalMarkings — Warm off-white laser-ablated markings (`#d8d5cc`)
 */
export function createMaterialLibrary({ pass = 5, clay = false, textureLoader = null, texturesMap = null } = {}) {
  const clayMat = new THREE.MeshStandardMaterial({
    name: 'Mat_ClayInspection',
    color: 0x767a80,
    roughness: 0.64,
    metalness: 0.05,
    vertexColors: false,
  });

  if (clay || pass < 4) {
    return {
      clay: clayMat,
      coatedSteel: clayMat,
      anodizedAluminum: clayMat,
      darkPolymer: clayMat,
      bakeliteWood: clayMat,
      exposedMetal: clayMat,
      opticGlass: new THREE.MeshStandardMaterial({
        name: 'Mat_ClayGlass',
        color: 0x626b73,
        roughness: 0.25,
        metalness: 0.08,
        transparent: true,
        opacity: pass === 1 ? 0.85 : 0.38,
        vertexColors: false,
      }),
      decals: clayMat,
      collision: new THREE.MeshStandardMaterial({
        name: 'Mat_CollisionProxy',
        color: 0x38bdf8,
        roughness: 0.5,
        metalness: 0.0,
        transparent: true,
        opacity: 0.35,
        vertexColors: false,
      }),
    };
  }

  const getTex = (key, srgb = false, repeat = [1, 1], clamp = false) => {
    let tex = null;
    if (texturesMap && texturesMap[key]) {
      tex = texturesMap[key];
    } else if (textureLoader) {
      tex = textureLoader.load(`./textures/${key}.png`);
    }
    if (tex) {
      tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      tex.repeat.set(repeat[0], repeat[1]);
      tex.channel = 0; // Use UV0 for glTF 2.0 packed ORM (R=AO, G=Roughness, B=Metalness)
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.needsUpdate = true;
    }
    return tex;
  };

  // 1. Dark Charcoal-Olive Nigrosine / Phosphate Coated Steel
  const steelAlbedo = getTex('steel_albedo', true);
  const steelOrm = getTex('steel_roughness', false);
  const steelNormal = getTex('steel_normal', false);
  const coatedSteel = new THREE.MeshStandardMaterial({
    name: 'Mat_CoatedSteel',
    color: 0xffffff,
    map: steelAlbedo,
    roughnessMap: steelOrm,
    metalnessMap: steelOrm,
    aoMap: steelOrm,
    aoMapIntensity: 0.45,
    normalMap: steelNormal,
    normalScale: new THREE.Vector2(0.14, 0.14),
    roughness: steelOrm ? 1.0 : 0.62,
    metalness: steelOrm ? 1.0 : 0.18,
    envMapIntensity: 0.85,
    vertexColors: true,
  });
  if (!coatedSteel.map) coatedSteel.color.setHex(0x272a27);

  // 2. Dark Graphite-Slate Type III Hard-Coat Anodized Aluminum
  const aluAlbedo = getTex('alu_albedo', true);
  const aluOrm = getTex('alu_roughness', false);
  const aluNormal = getTex('alu_normal', false);
  const anodizedAluminum = new THREE.MeshStandardMaterial({
    name: 'Mat_AnodizedAluminum',
    color: 0xffffff,
    map: aluAlbedo,
    roughnessMap: aluOrm,
    metalnessMap: aluOrm,
    aoMap: aluOrm,
    aoMapIntensity: 0.45,
    normalMap: aluNormal,
    normalScale: new THREE.Vector2(0.11, 0.11),
    roughness: aluOrm ? 1.0 : 0.52,
    metalness: aluOrm ? 1.0 : 0.24,
    envMapIntensity: 0.88,
    vertexColors: true,
  });
  if (!anodizedAluminum.map) anodizedAluminum.color.setHex(0x23262b);

  // 3. Charcoal-Plum-Black Glass-Filled Tactical Polymer & Rubber
  const polyAlbedo = getTex('polymer_albedo', true);
  const polyOrm = getTex('polymer_roughness', false);
  const polyNormal = getTex('polymer_normal', false);
  const darkPolymer = new THREE.MeshStandardMaterial({
    name: 'Mat_DarkPolymer',
    color: 0xffffff,
    map: polyAlbedo,
    roughnessMap: polyOrm,
    metalnessMap: polyOrm,
    aoMap: polyOrm,
    aoMapIntensity: 0.45,
    normalMap: polyNormal,
    normalScale: new THREE.Vector2(0.15, 0.15),
    roughness: polyOrm ? 1.0 : 0.64,
    metalness: polyOrm ? 1.0 : 0.02,
    envMapIntensity: 0.65,
    vertexColors: true,
  });
  if (!darkPolymer.map) darkPolymer.color.setHex(0x18191c);

  // 4. Soviet AG-4S Amber-Oxblood Bakelite & Laminated Wood Inset
  const bakMap = getTex('bakelite_albedo', true, [1, 1], true);
  const bakOrm = getTex('bakelite_roughness', false, [1, 1], true);
  const bakNorm = getTex('bakelite_normal', false, [1, 1], true);
  const bakeliteWood = new THREE.MeshStandardMaterial({
    name: 'Mat_BakeliteAndWood',
    color: 0xffffff,
    map: bakMap,
    roughnessMap: bakOrm,
    metalnessMap: bakOrm,
    aoMap: bakOrm,
    aoMapIntensity: 0.45,
    normalMap: bakNorm,
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughness: bakOrm ? 1.0 : 0.48,
    metalness: bakOrm ? 1.0 : 0.02,
    envMapIntensity: 0.72,
    vertexColors: true,
  });
  if (!bakeliteWood.map) bakeliteWood.color.setHex(0x5b3426);

  // 5. Burnished Gunmetal Steel Fasteners, Cam Levers & Plungers
  const exposedMetal = new THREE.MeshStandardMaterial({
    name: 'Mat_ExposedMetal',
    color: 0x626870,
    aoMap: steelOrm,
    aoMapIntensity: 0.45,
    normalMap: steelNormal,
    normalScale: new THREE.Vector2(0.08, 0.08),
    roughness: 0.72,
    metalness: 0.88,
    envMapIntensity: 0.90,
    vertexColors: true,
  });

  // 6. Blue-Emerald Anti-Reflective Dichroic Optic Glass
  const opticGlass = new THREE.MeshStandardMaterial({
    name: 'Mat_OpticGlass',
    color: 0x183430,
    emissive: 0x051310,
    emissiveIntensity: 0.24,
    roughness: 0.06,
    metalness: 0.18,
    envMapIntensity: 1.15,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    vertexColors: false,
  });

  // 7. Warm Off-White Laser-Ablated Tactical Markings (`#d8d5cc`)
  const decalMap = getTex('markings_albedo', true, [1, 1], true);
  const decals = new THREE.MeshStandardMaterial({
    name: 'Mat_TacticalMarkings',
    color: decalMap ? 0xffffff : 0xd8d5cc,
    map: decalMap,
    transparent: true,
    alphaTest: 0.05,
    opacity: 0.90,
    roughness: 0.62,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexColors: false,
  });

  const collision = new THREE.MeshStandardMaterial({
    name: 'Mat_CollisionProxy',
    color: 0x38bdf8,
    roughness: 0.5,
    metalness: 0.0,
    transparent: true,
    opacity: 0.35,
    vertexColors: false,
  });

  return {
    clay: clayMat,
    coatedSteel,
    anodizedAluminum,
    darkPolymer,
    bakeliteWood,
    exposedMetal,
    opticGlass,
    decals,
    collision,
  };
}
