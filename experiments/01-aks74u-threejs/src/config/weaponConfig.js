export const WEAPON_CONFIG = {
  meta: {
    name: 'TacticalCompactCarbine_AKS74U',
    unitScaleMeters: 1.0,
    forwardAxis: '+X',
    upAxis: '+Y',
    rightAxis: '+Z',
  },

  // 1. Stamped Receiver & Hinged Ribbed Upper Cover (verified against 50% photo overlay)
  receiver: {
    length: 0.256,        // X: -0.256 (rear trunnion) to 0.000 (front face)
    width: 0.034,         // Stamped steel shell width (Z: -0.017 to +0.017)
    topY: 0.014,          // Top edge of stamped receiver wall
    bottomFrontY: -0.043, // Bottom face at magwell
    bottomRearY: -0.036,  // Angled rear bottom edge ahead of stock hinge
    wallThickness: 0.0022,
    bevel: 0.0014,
    coverLength: 0.258,   // X: -0.254 to +0.004
    coverTopY: 0.044,     // True arched AKS-74U stamped cover height
    coverWidth: 0.0350,
    hingePivot: [0.002, 0.018, 0.0],
  },

  // 2. Telescopic Folding Stock Assembly (Zenitco PT-3 — overlay-verified length & drop)
  stock: {
    pivot: [-0.256, -0.011, -0.016],
    totalLength: 0.236,              // Extends back to X ≈ -0.492 matching photo overlay
    downAngleRad: 0.018,             // ~1.0° inline with receiver
    strutWidth: 0.021,
    strutHeight: 0.024,
    cheekLength: 0.120,
    cheekWidth: 0.0295,
    cheekRise: 0.022,
    buttHeight: 0.114,               // Compact athletic PT-3 butt height matching photo
    buttPadThickness: 0.019,
    buttWidth: 0.033,
    knobRadius: 0.0178,
  },

  // 3. Reddish-Brown Bakelite Pistol Grip (overlay-verified position, rake & fuller 3D volume)
  pistolGrip: {
    pivot: [-0.203, -0.039, 0.0],    // Exact photo-overlay grip attachment datum
    sweepAngleRad: 0.198,            // ~11.3° rearward rake matching 50% overlay
    length: 0.112,
    topDepthX: 0.052,
    midDepthX: 0.0415,               // Substantial 41.5 mm rounded chord matching photo
    bottomDepthX: 0.043,
    widthZ: 0.0315,                  // Plump 31.5 mm rounded elliptical cross-section
    bevel: 0.005,
  },

  // 4. Trigger Guard, Mag Catch, Selector & RP-1 Charging Handle
  controls: {
    triggerGuardStartX: -0.168,
    triggerGuardEndX: -0.102,
    triggerGuardBottomY: -0.075,
    triggerGuardWidthZ: 0.0145,
    triggerPivot: [-0.136, -0.042, 0.0],
    magCatchPivot: [-0.096, -0.045, 0.0],
    selectorPivot: [-0.212, -0.014, 0.0180],
    selectorLength: 0.114,
    boltCarrierX: -0.046,
    rp1Radius: 0.0118,
    rp1LengthZ: 0.015,
  },

  // 5. Curved 30-Round 5.45x39 Polymer Magazine (overlay-calibrated 5.45 arc curvature)
  magazine: {
    pivot: [-0.015, -0.042, 0.0],
    wellStartX: -0.091,
    wellEndX: -0.014,
    arcRadius: 0.610,                // Authentic 5.45x39 curvature (matches photo overlay!)
    startAngleRad: 0.060,
    endAngleRad: 0.405,
    topDepth: 0.071,
    bottomDepth: 0.066,
    topWidthZ: 0.0255,
    bodyWidthZ: 0.0285,
    ribCount: 10,
  },

  // 6. Stepped Ventilated Handguard (B-11 lower + B-12 Klassika upper + recessed wood inset)
  handguard: {
    pivot: [0.000, 0.000, 0.0],
    startX: -0.006,
    length: 0.144,                   // X: -0.006 to +0.138
    lowerWidthZ: 0.041,              // Stepped wider B-11 lower body
    upperWidthZ: 0.0365,             // Stepped narrower B-12 upper bridge
    bottomY: -0.043,
    lowerTopY: 0.010,
    topBridgeY: 0.044,
    wallThickness: 0.0044,           // Convincing 4.4 mm machined aluminum wall depth
    slotAngleRad: -0.63,
    slotCount: 5,
    sideRailStartX: 0.062,
    sideRailLength: 0.070,
    woodInsetStartX: 0.006,
    woodInsetEndX: 0.122,
    woodInsetRadius: 0.0146,         // Clearly recessed beneath surrounding aluminum frame
    woodCenterY: 0.020,
  },

  // 7. Hooded Holographic Optic & Hinged Rail Mount (EOTech 552 S-curve hood + mount)
  optic: {
    pivot: [-0.074, 0.044, 0.0],
    mountStartX: -0.152,
    mountEndX: -0.038,
    railTopY: 0.056,
    totalLength: 0.144,              // X: -0.142 to +0.002
    hoodStartX: -0.142,
    hoodCrestEndX: -0.092,           // Rear hood crest before S-curve transition
    hoodCheekEndX: -0.048,           // Forward-sweeping protective hood cheeks
    hoodTopY: 0.116,
    hoodWidthZ: 0.050,
    hoodWallThickness: 0.0045,
    batteryEndX: 0.002,
    batteryTopY: 0.088,
    batteryWidthZ: 0.036,
  },

  // 8. Compact Upper Laser Accessory (Zenitco Perst-4 style)
  upperAccessory: {
    pivot: [0.058, 0.048, 0.0],
    startX: 0.008,
    endX: 0.112,
    bottomY: 0.049,
    topY: 0.088,
    widthZ: 0.045,
    dialRadius: 0.0102,
  },

  // 9. Sculpted Angled Forward Grip
  forwardGrip: {
    pivot: [0.096, -0.046, 0.0],
    clampLengthX: 0.058,
    clampHeight: 0.013,
    clampWidthZ: 0.030,
    gripLengthY: 0.050,              // Overlay-verified compact stubby height
    forwardRakeRad: 0.28,
    toeForwardProjection: 0.013,
    widthZ: 0.0275,
  },

  // 10. Front Sight & Combo Gas Block Section
  frontSection: {
    pivot: [0.138, 0.000, 0.0],
    exposedLength: 0.026,
    barrelRadius: 0.0086,
    gasTubeY: 0.021,
    sightBlockStartX: 0.139,
    sightBlockEndX: 0.160,
    sightEarTopY: 0.062,
  },

  // 11. Long Cylindrical Stepped Suppressor (overlay-verified length & profile)
  suppressor: {
    pivot: [0.162, 0.000, 0.0],
    startX: 0.162,
    totalLength: 0.258,              // Extends to X = +0.420 matching photo muzzle tip!
    collarLength: 0.010,
    collarRadius: 0.0174,
    rearBodyRadius: 0.0232,
    frontBodyRadius: 0.0245,
    midSeamFraction: 0.46,
    boreRadius: 0.0058,
  },

  explodedOffsets: {
    MainBody: [0.0, 0.0, 0.0],
    UpperCover: [0.0, 0.075, 0.0],
    StockAssembly: [-0.11, -0.01, 0.0],
    PistolGrip: [-0.03, -0.085, 0.0],
    TriggerGuardAndControls: [0.0, -0.045, 0.055],
    Magazine: [0.025, -0.115, 0.0],
    HandguardAndRails: [0.055, 0.0, 0.065],
    OpticAndMount: [-0.02, 0.135, 0.0],
    UpperAccessory: [0.055, 0.115, 0.0],
    ForwardGrip: [0.065, -0.095, 0.0],
    FrontSightAndGasBlock: [0.095, 0.02, 0.0],
    Suppressor: [0.165, 0.0, 0.0],
  },
};
