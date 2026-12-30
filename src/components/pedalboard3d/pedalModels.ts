import * as THREE from 'three';
import type { PhDoomKeyRoot, VitaminDBand } from '../../audio/types';
import {
  createBoardGraffitiTexture,
  createChuginnFaceplateTexture,
  createCMoneyFaceplateTexture,
  createCMoneyLcdTexture,
  createDigitalDelayFaceplateTexture,
  createDimeDFaceplateTexture,
  createElectricMistressFaceplateTexture,
  createPhDoomFaceplateTexture,
  createPhDoomOledTexture,
  createReverbFaceplateTexture,
  createStudioRugTexture,
  createVitaminDFaceplateTexture,
  type SharedPbrResources,
} from './materialsAndTextures';
import {
  BOARD_COLS,
  BOARD_D,
  BOARD_W,
  RAIL_TOP_Y,
  SLOT_W,
  type CrystalJewelHandle,
  type HitTarget,
  type PedalModelHandle,
  type Pedalboard3DState,
  type StompHandle,
  getSlotLocalPosition,
} from './types';

const PH_DOOM_KEYS: ReadonlyArray<PhDoomKeyRoot> = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const VITD_BAND_ANGLES: Record<VitaminDBand, number> = {
  lp: 54,
  bp: 18,
  hp: -18,
  mix: -54,
};

const TONE_MIN_HZ = 1200;
const TONE_MAX_HZ = 8500;
function toneHzToNorm(hz: number): number {
  const clamped = Math.max(TONE_MIN_HZ, Math.min(TONE_MAX_HZ, hz));
  return Math.log(clamped / TONE_MIN_HZ) / Math.log(TONE_MAX_HZ / TONE_MIN_HZ);
}

/** Convert 0..1 knob parameter to Three.js Y rotation (pointer at -Z for 12 o'clock) */
function normToKnobRad(norm: number): number {
  const c = Math.max(0, Math.min(1, norm));
  return THREE.MathUtils.degToRad(135 - c * 270);
}

/** Helper to tag an interactive mesh with its raycast HitTarget */
function attachHit(mesh: THREE.Object3D, hit: HitTarget, list: THREE.Object3D[]): void {
  mesh.userData.hit = hit;
  list.push(mesh);
}

/** Track disposable geometries/materials/textures per pedal */
class ResourceBag {
  geometries: THREE.BufferGeometry[] = [];
  materials: THREE.Material[] = [];
  textures: THREE.Texture[] = [];

  geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }
  mat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }
  tex<T extends THREE.Texture>(t: T): T {
    this.textures.push(t);
    return t;
  }
  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}

/** Create a beveled rounded-rectangle die-cast aluminum enclosure standing on 4 rubber feet */
function buildDieCastEnclosure(
  bag: ResourceBag,
  shared: SharedPbrResources,
  w: number,
  d: number,
  h: number,
  bodyColorHex: number,
  bodyMetalness: number,
  bodyRoughness: number,
  faceplateTex: THREE.Texture,
  jackOffsetZ: number,
  selectionColorHex: number
): {
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  topY: number;
  selectionRing: THREE.LineLoop;
} {
  const root = new THREE.Group();
  const footH = 0.032;
  const bevel = 0.032;
  const bodyCoreH = h - footH - bevel * 2;
  const cornerR = 0.095;

  // Rounded rectangle 2D shape in XY, extruded along Z then rotated -PI/2 around X so extrusion goes +Y
  const hw = w / 2 - bevel;
  const hd = d / 2 - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + cornerR, -hd);
  shape.lineTo(hw - cornerR, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + cornerR);
  shape.lineTo(hw, hd - cornerR);
  shape.quadraticCurveTo(hw, hd, hw - cornerR, hd);
  shape.lineTo(-hw + cornerR, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - cornerR);
  shape.lineTo(-hw, -hd + cornerR);
  shape.quadraticCurveTo(-hw, -hd, -hw + cornerR, -hd);

  const bodyGeo = bag.geo(
    new THREE.ExtrudeGeometry(shape, {
      depth: bodyCoreH,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 8,
    })
  );
  bodyGeo.rotateX(-Math.PI / 2);

  const bodyMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: bodyColorHex,
      metalness: bodyMetalness,
      roughness: bodyRoughness,
      bumpMap: shared.brushedBump,
      bumpScale: 0.0025,
      envMapIntensity: 0.45,
    })
  );

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.position.y = footH + bevel;
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  root.add(bodyMesh);

  const topY = footH + bevel + bodyCoreH + bevel;

  // 4 rubber feet resting flush at y = 0
  const footGeo = bag.geo(new THREE.CylinderGeometry(0.065, 0.072, footH, 12));
  const fx = w / 2 - 0.14;
  const fz = d / 2 - 0.14;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(footGeo, shared.rubberFootMat);
      foot.position.set(sx * fx, footH / 2, sz * fz);
      root.add(foot);
    }
  }

  // Crisp top faceplate decal (low envMapIntensity keeps dark blacks rich & artwork deeply saturated)
  const faceGeo = bag.geo(new THREE.PlaneGeometry(w - bevel * 2.15, d - bevel * 2.15));
  faceGeo.rotateX(-Math.PI / 2);
  const faceMat = bag.mat(
    new THREE.MeshStandardMaterial({
      map: faceplateTex,
      roughness: 0.7,
      metalness: 0.04,
      envMapIntensity: 0.16,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.position.y = topY + 0.002;
  faceMesh.receiveShadow = true;
  root.add(faceMesh);

  // 4 stainless corner screws
  const screwGeo = bag.geo(new THREE.CylinderGeometry(0.024, 0.024, 0.014, 10));
  const sxOff = w / 2 - 0.095;
  const szOff = d / 2 - 0.095;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const screw = new THREE.Mesh(screwGeo, shared.screwMat);
      screw.position.set(sx * sxOff, topY + 0.006, sz * szOff);
      root.add(screw);
    }
  }

  // Side 1/4" chrome jack bushings (Left = OUT, Right = IN)
  const jackY = footH + (h - footH) * 0.48;
  const washerGeo = bag.geo(new THREE.CylinderGeometry(0.088, 0.092, 0.022, 16));
  washerGeo.rotateZ(Math.PI / 2);
  const nutGeo = bag.geo(new THREE.CylinderGeometry(0.072, 0.072, 0.048, 6));
  nutGeo.rotateZ(Math.PI / 2);
  const boreGeo = bag.geo(new THREE.CylinderGeometry(0.036, 0.036, 0.055, 12));
  boreGeo.rotateZ(Math.PI / 2);

  for (const side of [-1, 1]) {
    const jGroup = new THREE.Group();
    jGroup.position.set(side * (w / 2), jackY, jackOffsetZ);
    const washer = new THREE.Mesh(washerGeo, shared.chromeMat);
    washer.position.x = side * 0.01;
    const nut = new THREE.Mesh(nutGeo, shared.chromeMat);
    nut.position.x = side * 0.038;
    const bore = new THREE.Mesh(boreGeo, shared.rubberFootMat);
    bore.position.x = side * 0.044;
    jGroup.add(washer, nut, bore);
    root.add(jGroup);
  }

  // Top-edge 9V DC power jack sleeve
  const dcGeo = bag.geo(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 14));
  dcGeo.rotateX(Math.PI / 2);
  const dcJack = new THREE.Mesh(dcGeo, shared.blackAnodizedMat);
  dcJack.position.set(0, jackY, -d / 2 - 0.012);
  root.add(dcJack);

  // Subtle selection outline frame around base perimeter
  const ringPts = [
    new THREE.Vector3(-w / 2 - 0.055, 0.025, -d / 2 - 0.055),
    new THREE.Vector3(w / 2 + 0.055, 0.025, -d / 2 - 0.055),
    new THREE.Vector3(w / 2 + 0.055, 0.025, d / 2 + 0.055),
    new THREE.Vector3(-w / 2 - 0.055, 0.025, d / 2 + 0.055),
  ];
  const ringGeo = bag.geo(new THREE.BufferGeometry().setFromPoints(ringPts));
  const ringMat = bag.mat(
    new THREE.LineBasicMaterial({
      color: selectionColorHex,
      transparent: true,
      opacity: 0.9,
    })
  );
  const selectionRing = new THREE.LineLoop(ringGeo, ringMat);
  selectionRing.visible = false;
  root.add(selectionRing);

  return { root, bodyMesh, topY, selectionRing };
}

/** Build a true 3D 6-fluted Davies 1510 stompbox knob with pointer ridge & raycast proxy */
function buildFlutedDaviesKnob(
  bag: ResourceBag,
  colorHex: number,
  radius: number,
  height: number,
  indicatorHex = 0xf8fafc
): { group: THREE.Group; hitMesh: THREE.Mesh } {
  const group = new THREE.Group();

  // 6-fluted Davies skirt shape
  const pts = 48;
  const shape = new THREE.Shape();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const flute = Math.cos(a * 6) * (radius * 0.095);
    const r = radius * 0.93 + flute;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }

  const skirtGeo = bag.geo(
    new THREE.ExtrudeGeometry(shape, {
      depth: height * 0.72,
      bevelEnabled: true,
      bevelThickness: height * 0.1,
      bevelSize: radius * 0.04,
      bevelSegments: 2,
    })
  );
  skirtGeo.rotateX(-Math.PI / 2);

  const knobMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: colorHex,
      roughness: 0.34,
      metalness: 0.04,
      clearcoat: 0.28,
      clearcoatRoughness: 0.26,
      envMapIntensity: 0.26,
    })
  );

  const skirt = new THREE.Mesh(skirtGeo, knobMat);
  skirt.position.y = height * 0.1;
  skirt.castShadow = true;
  group.add(skirt);

  // Raised beveled crown cap
  const crownGeo = bag.geo(
    new THREE.CylinderGeometry(radius * 0.68, radius * 0.76, height * 0.26, 20)
  );
  const crown = new THREE.Mesh(crownGeo, knobMat);
  crown.position.y = height * 0.88;
  crown.castShadow = true;
  group.add(crown);

  // Crisp pointer stripe aligned toward -Z (12 o'clock at rotY = 0)
  const ptrGeo = bag.geo(new THREE.BoxGeometry(radius * 0.16, height * 0.16, radius * 0.72));
  const ptrMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: indicatorHex,
      roughness: 0.3,
      metalness: 0.05,
    })
  );
  const ptr = new THREE.Mesh(ptrGeo, ptrMat);
  ptr.position.set(0, height * 0.99, -radius * 0.32);
  group.add(ptr);

  // Generous invisible cylinder proxy for silky drag picking
  const proxyGeo = bag.geo(
    new THREE.CylinderGeometry(radius * 1.18, radius * 1.18, height * 1.25, 14)
  );
  const proxyMat = bag.mat(new THREE.MeshBasicMaterial({ visible: false }));
  const hitMesh = new THREE.Mesh(proxyGeo, proxyMat);
  hitMesh.position.y = height * 0.58;
  group.add(hitMesh);

  return { group, hitMesh };
}

/** Build an authentic EHX / Boutique knurled cylinder knob with brushed aluminum cap */
function buildBoutiqueCylinderKnob(
  bag: ResourceBag,
  shared: SharedPbrResources,
  radius: number,
  height: number,
  bodyHex: number,
  capHex: number,
  indicatorHex = 0xf8fafc
): { group: THREE.Group; hitMesh: THREE.Mesh } {
  const group = new THREE.Group();

  const skirtGeo = bag.geo(new THREE.CylinderGeometry(radius * 0.92, radius, height * 0.86, 24));
  const bodyMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: bodyHex,
      roughness: 0.42,
      metalness: 0.16,
      envMapIntensity: 0.28,
    })
  );
  const body = new THREE.Mesh(skirtGeo, bodyMat);
  body.position.y = height * 0.43;
  body.castShadow = true;
  group.add(body);

  const capGeo = bag.geo(new THREE.CylinderGeometry(radius * 0.76, radius * 0.82, height * 0.18, 24));
  const capMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: capHex,
      roughness: 0.32,
      metalness: 0.65,
      bumpMap: shared.brushedBump,
      bumpScale: 0.002,
      envMapIntensity: 0.55,
    })
  );
  const cap = new THREE.Mesh(capGeo, capMat);
  cap.position.y = height * 0.92;
  group.add(cap);

  // Pointer ridge along -Z
  const ptrGeo = bag.geo(new THREE.BoxGeometry(radius * 0.15, height * 0.28, radius * 0.78));
  const ptrMat = bag.mat(new THREE.MeshStandardMaterial({ color: indicatorHex, roughness: 0.25 }));
  const ptr = new THREE.Mesh(ptrGeo, ptrMat);
  ptr.position.set(0, height * 0.94, -radius * 0.36);
  group.add(ptr);

  const proxyGeo = bag.geo(
    new THREE.CylinderGeometry(radius * 1.18, radius * 1.18, height * 1.25, 14)
  );
  const proxyMat = bag.mat(new THREE.MeshBasicMaterial({ visible: false }));
  const hitMesh = new THREE.Mesh(proxyGeo, proxyMat);
  hitMesh.position.y = height * 0.58;
  group.add(hitMesh);

  return { group, hitMesh };
}

/** Build a true 3D faceted amp-style crystal jewel bubble LED with knurled bezel & bloom halo */
function buildCrystalJewelLed(
  bag: ResourceBag,
  shared: SharedPbrResources,
  radius: number,
  color: 'red' | 'green' | 'blue' | 'cyan',
  bezelFinish: 'chrome' | 'black' = 'chrome'
): { group: THREE.Group; handle: CrystalJewelHandle } {
  const group = new THREE.Group();

  const palette = {
    red: { on: 0xff2424, core: 0xffb4a8, off: 0x3b0c0c },
    green: { on: 0x22ff44, core: 0xd9f99d, off: 0x0c3312 },
    blue: { on: 0x3b82f6, core: 0xbae6fd, off: 0x0d1b3a },
    cyan: { on: 0x22d3ee, core: 0xcffafe, off: 0x0b2d36 },
  }[color];

  // Knurled metal bezel ring
  const bezelGeo = bag.geo(new THREE.CylinderGeometry(radius * 1.14, radius * 1.22, radius * 0.48, 20));
  const bezel = new THREE.Mesh(
    bezelGeo,
    bezelFinish === 'black' ? shared.blackAnodizedMat : shared.chromeMat
  );
  bezel.position.y = radius * 0.24;
  group.add(bezel);

  // Faceted diamond-cut jewel dome (flatShading makes every crystal facet sparkle!)
  const domeGeo = bag.geo(new THREE.IcosahedronGeometry(radius * 0.96, 1));
  const domeMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: palette.off,
      emissive: palette.on,
      emissiveIntensity: 0,
      roughness: 0.1,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      flatShading: true,
    })
  );
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.scale.set(1, 0.72, 1);
  dome.position.y = radius * 0.56;
  group.add(dome);

  // Bright inner filament core visible at center of crystal
  const coreGeo = bag.geo(new THREE.SphereGeometry(radius * 0.4, 12, 10));
  const coreMat = bag.mat(
    new THREE.MeshBasicMaterial({
      color: palette.core,
      transparent: true,
      opacity: 0,
    })
  );
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = radius * 0.74;
  group.add(core);

  // Soft additive glow sprite for luminous stage bloom
  const spriteMat = bag.mat(
    new THREE.SpriteMaterial({
      map: shared.glowSpriteTex,
      color: palette.on,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const haloSprite = new THREE.Sprite(spriteMat);
  haloSprite.position.y = radius * 0.85;
  haloSprite.scale.set(radius * 5.2, radius * 5.2, 1);
  group.add(haloSprite);

  const baseColor = new THREE.Color(palette.on);
  const offColor = new THREE.Color(palette.off);

  const handle: CrystalJewelHandle = {
    domeMat,
    coreMat,
    haloSprite,
    baseColor,
    offColor,
    setLit: (lit: boolean, boost = 1) => {
      const b = lit ? Math.max(0.45, Math.min(1.6, boost)) : 0;
      if (lit) {
        domeMat.color.copy(baseColor);
        domeMat.emissiveIntensity = 1.65 * b;
        coreMat.opacity = Math.min(0.95, 0.72 * b);
        spriteMat.opacity = Math.min(0.92, 0.62 * b);
        const s = radius * (4.4 + 1.6 * b);
        haloSprite.scale.set(s, s, 1);
      } else {
        domeMat.color.copy(offColor);
        domeMat.emissiveIntensity = 0.04;
        coreMat.opacity = 0;
        spriteMat.opacity = 0;
      }
    },
  };

  return { group, handle };
}

/** Build an articulated machined 3PDT stomp footswitch (chrome or black anodized) */
function build3PdtFootswitch(
  bag: ResourceBag,
  shared: SharedPbrResources,
  finish: 'chrome' | 'black' = 'chrome',
  scale = 1
): { group: THREE.Group; hitMesh: THREE.Mesh; handle: StompHandle } {
  const group = new THREE.Group();
  const metal = finish === 'black' ? shared.blackAnodizedMat : shared.chromeMat;
  const trim = finish === 'black' ? shared.darkPowderMat : shared.brushedAlumMat;

  // Flat steel dress washer
  const washerGeo = bag.geo(new THREE.CylinderGeometry(0.165 * scale, 0.175 * scale, 0.02 * scale, 22));
  const washer = new THREE.Mesh(washerGeo, trim);
  washer.position.y = 0.01 * scale;
  group.add(washer);

  // Hex lock nut
  const nutGeo = bag.geo(new THREE.CylinderGeometry(0.128 * scale, 0.128 * scale, 0.052 * scale, 6));
  const nut = new THREE.Mesh(nutGeo, metal);
  nut.position.y = 0.046 * scale;
  nut.castShadow = true;
  group.add(nut);

  // Threaded barrel collar
  const barrelGeo = bag.geo(new THREE.CylinderGeometry(0.088 * scale, 0.092 * scale, 0.065 * scale, 16));
  const barrel = new THREE.Mesh(barrelGeo, trim);
  barrel.position.y = 0.09 * scale;
  group.add(barrel);

  // Spring-loaded clickable stomp plunger
  const plungerGeo = bag.geo(new THREE.CylinderGeometry(0.072 * scale, 0.076 * scale, 0.145 * scale, 18));
  const plunger = new THREE.Mesh(plungerGeo, metal);
  const restY = 0.155 * scale;
  plunger.position.y = restY;
  plunger.castShadow = true;
  group.add(plunger);

  // Invisible hit cylinder
  const proxyGeo = bag.geo(new THREE.CylinderGeometry(0.2 * scale, 0.2 * scale, 0.26 * scale, 14));
  const proxyMat = bag.mat(new THREE.MeshBasicMaterial({ visible: false }));
  const hitMesh = new THREE.Mesh(proxyGeo, proxyMat);
  hitMesh.position.y = 0.13 * scale;
  group.add(hitMesh);

  const handle: StompHandle = {
    plunger,
    restY,
    pressDepth: 0.062 * scale,
    pressAmount: 0,
    triggerPress: () => {
      handle.pressAmount = 1;
    },
  };

  return { group, hitMesh, handle };
}

/** Build a 3D miniature SPDT toggle switch with pivoting bat lever */
function buildMiniToggleSwitch(
  bag: ResourceBag,
  shared: SharedPbrResources,
  finish: 'chrome' | 'black',
  orientation: 'vertical' | 'horizontal',
  tipHex?: number
): { group: THREE.Group; pivot: THREE.Group; hitMesh: THREE.Mesh; setState: (high: boolean) => void } {
  const group = new THREE.Group();
  const mat = finish === 'black' ? shared.blackAnodizedMat : shared.chromeMat;

  const nutGeo = bag.geo(new THREE.CylinderGeometry(0.062, 0.062, 0.036, 6));
  const nut = new THREE.Mesh(nutGeo, mat);
  nut.position.y = 0.018;
  group.add(nut);

  const bushingGeo = bag.geo(new THREE.CylinderGeometry(0.04, 0.042, 0.04, 12));
  const bushing = new THREE.Mesh(bushingGeo, mat);
  bushing.position.y = 0.048;
  group.add(bushing);

  const pivot = new THREE.Group();
  pivot.position.y = 0.056;
  group.add(pivot);

  const batGeo = bag.geo(new THREE.CylinderGeometry(0.025, 0.013, 0.155, 12));
  const bat = new THREE.Mesh(batGeo, mat);
  bat.position.y = 0.075;
  bat.castShadow = true;
  pivot.add(bat);

  if (tipHex !== undefined) {
    const tipGeo = bag.geo(new THREE.SphereGeometry(0.027, 10, 8));
    const tipMat = bag.mat(new THREE.MeshStandardMaterial({ color: tipHex, roughness: 0.3 }));
    const tip = new THREE.Mesh(tipGeo, tipMat);
    tip.position.y = 0.152;
    pivot.add(tip);
  }

  const proxyGeo = bag.geo(new THREE.CylinderGeometry(0.115, 0.115, 0.24, 12));
  const proxyMat = bag.mat(new THREE.MeshBasicMaterial({ visible: false }));
  const hitMesh = new THREE.Mesh(proxyGeo, proxyMat);
  hitMesh.position.y = 0.12;
  group.add(hitMesh);

  const tiltRad = THREE.MathUtils.degToRad(27);
  const setState = (high: boolean) => {
    if (orientation === 'vertical') {
      pivot.rotation.x = high ? -tiltRad : tiltRad;
    } else {
      pivot.rotation.z = high ? -tiltRad : tiltRad;
    }
  };

  return { group, pivot, hitMesh, setState };
}

function tickStompHandles(handles: Record<string, StompHandle>, dt: number): boolean {
  let moving = false;
  for (const key of Object.keys(handles)) {
    const h = handles[key];
    if (h.pressAmount > 0.001) {
      h.pressAmount = Math.max(0, h.pressAmount - dt * 6.5);
      const ease = Math.sin(h.pressAmount * Math.PI);
      h.plunger.position.y = h.restY - ease * h.pressDepth;
      moving = true;
    } else if (h.plunger.position.y !== h.restY) {
      h.plunger.position.y = h.restY;
    }
  }
  return moving;
}

/** ==========================================================================
 *  1. CMONEY TUNER (1-slot, Game Boy DMG-01 Live LCD + Red Faceted Jewel)
 * ========================================================================== */
export function createCMoneyModel(
  shared: SharedPbrResources,
  onAsyncUpdate: () => void
): PedalModelHandle {
  const bag = new ResourceBag();
  const w = 1.18;
  const d = 1.94;
  const h = 0.44;
  const interactiveMeshes: THREE.Object3D[] = [];
  const stompHandles: Record<string, StompHandle> = {};

  const faceTex = bag.tex(createCMoneyFaceplateTexture(shared.maxAnisotropy, onAsyncUpdate));
  const { root, bodyMesh, topY, selectionRing } = buildDieCastEnclosure(
    bag,
    shared,
    w,
    d,
    h,
    0x272d38,
    0.58,
    0.42,
    faceTex,
    -0.02,
    0x34d399
  );
  attachHit(bodyMesh, { kind: 'pedal', pedalId: 'cmoney', label: 'CMoney Tuner' }, interactiveMeshes);

  // Live Game Boy DMG-01 Dot-Matrix LCD screen recessed in a beveled frame
  const lcd = createCMoneyLcdTexture(shared.maxAnisotropy);
  bag.tex(lcd.texture);
  const screenW = 0.84;
  const screenD = 0.62;
  const screenGeo = bag.geo(new THREE.PlaneGeometry(screenW, screenD));
  screenGeo.rotateX(-Math.PI / 2);
  const screenMat = bag.mat(
    new THREE.MeshStandardMaterial({
      map: lcd.texture,
      emissiveMap: lcd.texture,
      emissive: 0x8bac0f,
      emissiveIntensity: 0.22,
      roughness: 0.45,
      metalness: 0.02,
      envMapIntensity: 0.12,
    })
  );
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.set(0, topY + 0.008, -0.34);
  root.add(screenMesh);

  // Subtle low-glare protective glass cover over LCD
  const glassGeo = bag.geo(new THREE.PlaneGeometry(screenW + 0.02, screenD + 0.02));
  glassGeo.rotateX(-Math.PI / 2);
  const glassMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.05,
      roughness: 0.14,
      clearcoat: 0.5,
      envMapIntensity: 0.15,
    })
  );
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  glassMesh.position.set(0, topY + 0.015, -0.34);
  root.add(glassMesh);

  // Tactile MUTE & A4 CAL buttons beneath LCD
  const btnGeo = bag.geo(new THREE.BoxGeometry(0.32, 0.048, 0.11));
  const muteMat = bag.mat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 }));
  const muteBtn = new THREE.Mesh(btnGeo, muteMat);
  muteBtn.position.set(-0.24, topY + 0.024, 0.12);
  attachHit(
    muteBtn,
    { kind: 'button', pedalId: 'cmoney', buttonKey: 'mute', label: 'CMoney Silent Mute' },
    interactiveMeshes
  );
  root.add(muteBtn);

  const calMat = bag.mat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 }));
  const calBtn = new THREE.Mesh(btnGeo, calMat);
  calBtn.position.set(0.24, topY + 0.024, 0.12);
  attachHit(
    calBtn,
    { kind: 'button', pedalId: 'cmoney', buttonKey: 'cal', label: 'CMoney A4 Calibration' },
    interactiveMeshes
  );
  root.add(calBtn);

  // Big faceted Red Crystal Jewel LED at top-center
  const jewel = buildCrystalJewelLed(bag, shared, 0.072, 'red', 'chrome');
  jewel.group.position.set(0, topY, -0.82);
  root.add(jewel.group);

  // Chrome 3PDT stomp footswitch
  const stomp = build3PdtFootswitch(bag, shared, 'chrome', 1.04);
  stomp.group.position.set(0, topY, 0.62);
  attachHit(
    stomp.hitMesh,
    { kind: 'stomp', pedalId: 'cmoney', switchId: 'bypass', label: 'CMoney Tuner Bypass' },
    interactiveMeshes
  );
  stompHandles.bypass = stomp.handle;
  root.add(stomp.group);

  let lastLcdSig = '';

  return {
    id: 'cmoney',
    colSpan: 1,
    width: w,
    depth: d,
    height: h,
    jackOffsetZ: -0.02,
    group: root,
    selectionRing,
    interactiveMeshes,
    stompHandles,
    syncState: (state) => {
      const p = state.cmoneyParams;
      const t = state.tunerSnapshot;
      const lit = !p.bypassed && state.audioRunning;
      jewel.handle.setLit(lit, t.inTune ? 1.35 : 1.0);
      screenMat.emissiveIntensity = !p.bypassed ? 0.24 : 0.04;
      muteMat.color.setHex(p.muted ? 0x65a30d : 0x1e293b);
      selectionRing.visible = state.selectedPedal === 'cmoney';

      const sig = `${p.bypassed}|${p.muted}|${p.referenceHz}|${state.audioRunning}|${t.signalActive}|${t.noteName}|${t.octave}|${Math.round(t.cents)}|${t.inTune}`;
      if (sig !== lastLcdSig) {
        lastLcdSig = sig;
        lcd.draw(p, t, state.audioRunning);
      }
    },
    tick: (dt) => tickStompHandles(stompHandles, dt),
    dispose: () => bag.dispose(),
  };
}

/** ==========================================================================
 *  2. DIMED 6-BAND EQ (1-slot, distressed dark charcoal, 6 green 3D sliders,
 *     black ribbed rubber foot pad, large GREEN faceted crystal jewel LED)
 * ========================================================================== */
export function createDimeDModel(
  shared: SharedPbrResources,
  onAsyncUpdate: () => void
): PedalModelHandle {
  const bag = new ResourceBag();
  const w = 1.18;
  const d = 1.94;
  const h = 0.44;
  const interactiveMeshes: THREE.Object3D[] = [];
  const stompHandles: Record<string, StompHandle> = {};

  const faceTex = bag.tex(createDimeDFaceplateTexture(shared.maxAnisotropy, onAsyncUpdate));
  const { root, bodyMesh, topY, selectionRing } = buildDieCastEnclosure(
    bag,
    shared,
    w,
    d,
    h,
    0x16191d,
    0.52,
    0.55,
    faceTex,
    -0.06,
    0x84cc16
  );
  attachHit(bodyMesh, { kind: 'pedal', pedalId: 'mxr109', label: 'DimeD 6-Band EQ' }, interactiveMeshes);

  // Large faceted GREEN crystal jewel LED (above foot pad, prominent & glowing)
  const jewel = buildCrystalJewelLed(bag, shared, 0.082, 'green', 'black');
  jewel.group.position.set(0, topY, 0.36);
  root.add(jewel.group);

  // 6 interactive 3D neon-green EQ slider faders
  const bandKeys: ReadonlyArray<'band100' | 'band200' | 'band400' | 'band800' | 'band1k6' | 'band3k2'> = [
    'band100',
    'band200',
    'band400',
    'band800',
    'band1k6',
    'band3k2',
  ];
  const bandLabels = ['100 Hz', '200 Hz', '400 Hz', '800 Hz', '1.6 kHz', '3.2 kHz'];
  const sliderTrackTopZ = -0.32;
  const sliderTrackBotZ = 0.2;
  const sliderMidZ = (sliderTrackTopZ + sliderTrackBotZ) / 2;
  const sliderHalfTravel = (sliderTrackBotZ - sliderTrackTopZ) / 2;

  const sliderCaps: Record<string, THREE.Group> = {};
  const capGeo = bag.geo(new THREE.BoxGeometry(0.082, 0.085, 0.115));
  const notchGeo = bag.geo(new THREE.BoxGeometry(0.086, 0.015, 0.018));
  const stemGeo = bag.geo(new THREE.BoxGeometry(0.022, 0.06, 0.026));
  const capMat = bag.mat(
    new THREE.MeshPhysicalMaterial({
      color: 0x65e620,
      emissive: 0x22c55e,
      emissiveIntensity: 0.38,
      roughness: 0.24,
      clearcoat: 0.65,
    })
  );
  const notchMat = bag.mat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 }));
  const proxyGeo = bag.geo(new THREE.BoxGeometry(0.145, 0.16, sliderTrackBotZ - sliderTrackTopZ + 0.14));
  const proxyMat = bag.mat(new THREE.MeshBasicMaterial({ visible: false }));

  for (let i = 0; i < 6; i++) {
    const x = -0.4 + i * 0.16;
    const key = bandKeys[i];

    const sliderGroup = new THREE.Group();
    sliderGroup.position.set(x, topY, sliderMidZ);

    const stem = new THREE.Mesh(stemGeo, shared.blackAnodizedMat);
    stem.position.y = 0.03;
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = 0.072;
    cap.castShadow = true;
    const notch = new THREE.Mesh(notchGeo, notchMat);
    notch.position.y = 0.115;
    sliderGroup.add(stem, cap, notch);
    root.add(sliderGroup);
    sliderCaps[key] = sliderGroup;

    // Dedicated full-track raycast hit strip per band
    const hit = new THREE.Mesh(proxyGeo, proxyMat);
    hit.position.set(x, topY + 0.08, sliderMidZ);
    attachHit(
      hit,
      { kind: 'slider', pedalId: 'mxr109', bandKey: key, label: `DimeD ${bandLabels[i]}` },
      interactiveMeshes
    );
    root.add(hit);
  }

  // Black ribbed rubber stomp foot pad at lower end of DimeD
  const padGroup = new THREE.Group();
  const padRestY = topY + 0.042;
  padGroup.position.set(0, padRestY, 0.69);

  const padBaseGeo = bag.geo(new THREE.BoxGeometry(0.92, 0.076, 0.42));
  const padBase = new THREE.Mesh(padBaseGeo, shared.rubberMat);
  padBase.castShadow = true;
  padBase.receiveShadow = true;
  padGroup.add(padBase);

  // 7 raised horizontal grip ribs on rubber foot pad
  const ribGeo = bag.geo(new THREE.BoxGeometry(0.84, 0.018, 0.024));
  for (let r = 0; r < 7; r++) {
    const rib = new THREE.Mesh(ribGeo, shared.darkPowderMat);
    rib.position.set(0, 0.042, -0.15 + r * 0.05);
    padGroup.add(rib);
  }
  root.add(padGroup);

  const padHitGeo = bag.geo(new THREE.BoxGeometry(0.96, 0.16, 0.46));
  const padHit = new THREE.Mesh(padHitGeo, proxyMat);
  padHit.position.set(0, topY + 0.07, 0.69);
  attachHit(
    padHit,
    { kind: 'stomp', pedalId: 'mxr109', switchId: 'bypass', label: 'DimeD EQ Bypass' },
    interactiveMeshes
  );
  root.add(padHit);

  stompHandles.bypass = {
    plunger: padGroup,
    restY: padRestY,
    pressDepth: 0.036,
    pressAmount: 0,
    triggerPress: () => {
      stompHandles.bypass.pressAmount = 1;
    },
  };

  return {
    id: 'mxr109',
    colSpan: 1,
    width: w,
    depth: d,
    height: h,
    jackOffsetZ: -0.06,
    group: root,
    selectionRing,
    interactiveMeshes,
    stompHandles,
    syncState: (state) => {
      const p = state.mxr109Params;
      const lit = !p.bypassed && state.audioRunning;
      jewel.handle.setLit(lit, 1.15);
      capMat.emissiveIntensity = !p.bypassed ? 0.52 : 0.1;
      for (const k of bandKeys) {
        const db = Math.max(-18, Math.min(18, p[k]));
        // +18 dB = top (-Z), -18 dB = bottom (+Z)
        sliderCaps[k].position.z = sliderMidZ - (db / 18) * sliderHalfTravel;
      }
      selectionRing.visible = state.selectedPedal === 'mxr109';
    },
    tick: (dt) => tickStompHandles(stompHandles, dt),
    dispose: () => bag.dispose(),
  };
}

/** ==========================================================================
 *  3. PH. DOOM HARMONIZER (2-slot wide, Gothic art, live cyan OLED, C-B keys,
 *     3 colored fluted knobs, 3 matte-black toggles, black dual stomps, Red & Blue jewels)
 * ========================================================================== */
export function createPhDoomModel(
  shared: SharedPbrResources,
  onAsyncUpdate: () => void
): PedalModelHandle {
  const bag = new ResourceBag();
  const w = 2.52;
  const d = 1.98;
  const h = 0.46;
  const interactiveMeshes: THREE.Object3D[] = [];
  const stompHandles: Record<string, StompHandle> = {};

  const faceTex = bag.tex(createPhDoomFaceplateTexture(shared.maxAnisotropy, onAsyncUpdate));
  const { root, bodyMesh, topY, selectionRing } = buildDieCastEnclosure(
    bag,
    shared,
    w,
    d,
    h,
    0x13161e,
    0.58,
    0.44,
    faceTex,
    0.04,
    0x38bdf8
  );
  attachHit(bodyMesh, { kind: 'pedal', pedalId: 'phdoom', label: 'Ph. DooM Harmonizer' }, interactiveMeshes);

  // Top Cyan OLED Screen
  const oled = createPhDoomOledTexture(shared.maxAnisotropy);
  bag.tex(oled.texture);
  const oledGeo = bag.geo(new THREE.PlaneGeometry(0.84, 0.38));
  oledGeo.rotateX(-Math.PI / 2);
  const oledMat = bag.mat(
    new THREE.MeshStandardMaterial({
      map: oled.texture,
      emissiveMap: oled.texture,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.75,
      roughness: 0.16,
      metalness: 0.1,
    })
  );
  const oledMesh = new THREE.Mesh(oledGeo, oledMat);
  oledMesh.position.set(0, topY + 0.008, -0.62);
  root.add(oledMesh);

  // C D E F G A B illuminated 3D key selector strip
  const keyMats: Record<string, THREE.MeshStandardMaterial> = {};
  const keyGeo = bag.geo(new THREE.BoxGeometry(0.145, 0.04, 0.11));
  for (let i = 0; i < PH_DOOM_KEYS.length; i++) {
    const keyLetter = PH_DOOM_KEYS[i];
    const km = bag.mat(
      new THREE.MeshStandardMaterial({
        color: 0x181c26,
        emissive: 0x06b6d4,
        emissiveIntensity: 0,
        roughness: 0.35,
      })
    );
    keyMats[keyLetter] = km;
    const kb = new THREE.Mesh(keyGeo, km);
    kb.position.set(-0.525 + i * 0.175, topY + 0.02, -0.36);
    attachHit(
      kb,
      { kind: 'button', pedalId: 'phdoom', buttonKey: 'keyRoot', keyRoot: keyLetter, label: `Ph. DooM Key ${keyLetter}` },
      interactiveMeshes
    );
    root.add(kb);
  }

  // 3 Fluted Davies Knobs (Deeply saturated MIX Blue, TONE Yellow, GLIDE Green)
  const mixKnob = buildFlutedDaviesKnob(bag, 0x0d47d9, 0.175, 0.165);
  mixKnob.group.position.set(-0.5, topY, -0.11);
  attachHit(
    mixKnob.hitMesh,
    { kind: 'knob', pedalId: 'phdoom', paramKey: 'mix', label: 'Ph. DooM MIX', defaultNorm: 0.52 },
    interactiveMeshes
  );
  root.add(mixKnob.group);

  const toneKnob = buildFlutedDaviesKnob(bag, 0xdba000, 0.175, 0.165);
  toneKnob.group.position.set(0, topY, -0.11);
  attachHit(
    toneKnob.hitMesh,
    { kind: 'knob', pedalId: 'phdoom', paramKey: 'toneHz', label: 'Ph. DooM TONE', defaultNorm: toneHzToNorm(4800) },
    interactiveMeshes
  );
  root.add(toneKnob.group);

  const glideKnob = buildFlutedDaviesKnob(bag, 0x0c8f3e, 0.175, 0.165);
  glideKnob.group.position.set(0.5, topY, -0.11);
  attachHit(
    glideKnob.hitMesh,
    { kind: 'knob', pedalId: 'phdoom', paramKey: 'glide', label: 'Ph. DooM GLIDE', defaultNorm: 0.22 },
    interactiveMeshes
  );
  root.add(glideKnob.group);

  // 3 Matte-black Flip Toggle Switches (NAT/HARM, MAJ/MIN, +3RD/-6TH)
  const scaleTog = buildMiniToggleSwitch(bag, shared, 'black', 'vertical');
  scaleTog.group.position.set(-0.34, topY, 0.34);
  attachHit(
    scaleTog.hitMesh,
    { kind: 'toggle', pedalId: 'phdoom', toggleKey: 'scaleMode', label: 'Ph. DooM Scale (NAT/HARM)' },
    interactiveMeshes
  );
  root.add(scaleTog.group);

  const qualTog = buildMiniToggleSwitch(bag, shared, 'black', 'vertical');
  qualTog.group.position.set(0, topY, 0.34);
  attachHit(
    qualTog.hitMesh,
    { kind: 'toggle', pedalId: 'phdoom', toggleKey: 'keyQuality', label: 'Ph. DooM Mode (MAJ/MIN)' },
    interactiveMeshes
  );
  root.add(qualTog.group);

  const voiceTog = buildMiniToggleSwitch(bag, shared, 'black', 'vertical');
  voiceTog.group.position.set(0.35, topY, 0.34);
  attachHit(
    voiceTog.hitMesh,
    { kind: 'toggle', pedalId: 'phdoom', toggleKey: 'voicing', label: 'Ph. DooM Voicing (+3RD/-6TH)' },
    interactiveMeshes
  );
  root.add(voiceTog.group);

  // Left Red & Right Blue Faceted Crystal Jewels
  const redJewel = buildCrystalJewelLed(bag, shared, 0.082, 'red', 'black');
  redJewel.group.position.set(-0.84, topY, 0.34);
  root.add(redJewel.group);

  const blueJewel = buildCrystalJewelLed(bag, shared, 0.082, 'blue', 'black');
  blueJewel.group.position.set(0.84, topY, 0.34);
  root.add(blueJewel.group);

  // Dual Black Anodized 3PDT Stomp Footswitches (Left: BYPASS, Right: MODE)
  const bypassStomp = build3PdtFootswitch(bag, shared, 'black', 1.06);
  bypassStomp.group.position.set(-0.82, topY, 0.69);
  attachHit(
    bypassStomp.hitMesh,
    { kind: 'stomp', pedalId: 'phdoom', switchId: 'bypass', label: 'Ph. DooM Bypass' },
    interactiveMeshes
  );
  stompHandles.bypass = bypassStomp.handle;
  root.add(bypassStomp.group);

  const modeStomp = build3PdtFootswitch(bag, shared, 'black', 1.06);
  modeStomp.group.position.set(0.82, topY, 0.69);
  attachHit(
    modeStomp.hitMesh,
    { kind: 'stomp', pedalId: 'phdoom', switchId: 'mode', label: 'Ph. DooM Test Riff Mode' },
    interactiveMeshes
  );
  stompHandles.mode = modeStomp.handle;
  root.add(modeStomp.group);

  let lastOledSig = '';

  return {
    id: 'phdoom',
    colSpan: 2,
    width: w,
    depth: d,
    height: h,
    jackOffsetZ: 0.04,
    group: root,
    selectionRing,
    interactiveMeshes,
    stompHandles,
    syncState: (state) => {
      const p = state.phDoomParams;
      mixKnob.group.rotation.y = normToKnobRad(p.mix);
      toneKnob.group.rotation.y = normToKnobRad(toneHzToNorm(p.toneHz));
      glideKnob.group.rotation.y = normToKnobRad(p.glide);
      scaleTog.setState(p.scaleMode === 'natural');
      qualTog.setState(p.keyQuality === 'major');
      voiceTog.setState(p.voicing === '+3rd');

      redJewel.handle.setLit(!p.bypassed && state.audioRunning, 1.15);
      blueJewel.handle.setLit(p.testRiffMode, 1.15);

      for (const k of PH_DOOM_KEYS) {
        const active = p.keyRoot === k;
        keyMats[k].color.setHex(active ? 0x0e7490 : 0x181c26);
        keyMats[k].emissiveIntensity = active ? 0.95 : 0;
      }

      const sig = `${p.bypassed}|${p.keyRoot}|${p.keyQuality}|${p.scaleMode}|${p.voicing}|${p.testRiffMode}`;
      if (sig !== lastOledSig) {
        lastOledSig = sig;
        oled.draw(p);
      }
      selectionRing.visible = state.selectedPedal === 'phdoom';
    },
    tick: (dt) => tickStompHandles(stompHandles, dt),
    dispose: () => bag.dispose(),
  };
}

/** ==========================================================================
 *  4. VITAMIN D Q-ENVELOPE FILTER (2-slot wide, Dr. Mario SNES tile & pill art,
 *     4 fluted knobs [Blue, Yellow, Red, Yellow], 4 toggles, BLACK hardware stomp,
 *     envelope-reactive Red faceted crystal jewel + Overload LED)
 * ========================================================================== */
export function createVitaminDModel(
  shared: SharedPbrResources,
  onAsyncUpdate: () => void
): PedalModelHandle {
  const bag = new ResourceBag();
  const w = 2.58;
  const d = 1.94;
  const h = 0.46;
  const interactiveMeshes: THREE.Object3D[] = [];
  const stompHandles: Record<string, StompHandle> = {};

  const face = createVitaminDFaceplateTexture(shared.maxAnisotropy, onAsyncUpdate);
  bag.tex(face.texture);
  const { root, bodyMesh, topY, selectionRing } = buildDieCastEnclosure(
    bag,
    shared,
    w,
    d,
    h,
    0x16316e,
    0.34,
    0.38,
    face.texture,
    -0.06,
    0xfacc15
  );
  attachHit(
    bodyMesh,
    { kind: 'pedal', pedalId: 'vitamind', label: 'Vitamin D Q-Envelope Filter' },
    interactiveMeshes
  );

  // 4 Richly Saturated Fluted Davies Knobs: 1st Blue (MODE), 2nd Yellow (PEAK), 3rd Red (GAIN), 4th Yellow (OUT)
  const knobZ = -0.58;
  const xs = [-0.88, -0.29, 0.29, 0.88];

  const modeKnob = buildFlutedDaviesKnob(bag, 0x0d47d9, 0.175, 0.165);
  modeKnob.group.position.set(xs[0], topY, knobZ);
  attachHit(
    modeKnob.hitMesh,
    { kind: 'knob', pedalId: 'vitamind', paramKey: 'band', label: 'Vitamin D MODE', isSelector: true, defaultNorm: 0.33 },
    interactiveMeshes
  );
  root.add(modeKnob.group);

  const peakKnob = buildFlutedDaviesKnob(bag, 0xdba000, 0.175, 0.165);
  peakKnob.group.position.set(xs[1], topY, knobZ);
  attachHit(
    peakKnob.hitMesh,
    { kind: 'knob', pedalId: 'vitamind', paramKey: 'peak', label: 'Vitamin D PEAK', defaultNorm: 0.62 },
    interactiveMeshes
  );
  root.add(peakKnob.group);

  const gainKnob = buildFlutedDaviesKnob(bag, 0xc81414, 0.175, 0.165);
  gainKnob.group.position.set(xs[2], topY, knobZ);
  attachHit(
    gainKnob.hitMesh,
    { kind: 'knob', pedalId: 'vitamind', paramKey: 'gain', label: 'Vitamin D GAIN', defaultNorm: 0.58 },
    interactiveMeshes
  );
  root.add(gainKnob.group);

  const outKnob = buildFlutedDaviesKnob(bag, 0xdba000, 0.155, 0.155);
  outKnob.group.position.set(xs[3], topY, knobZ);
  attachHit(
    outKnob.hitMesh,
    { kind: 'knob', pedalId: 'vitamind', paramKey: 'output', label: 'Vitamin D OUT', defaultNorm: 0.55 },
    interactiveMeshes
  );
  root.add(outKnob.group);

  // 4 Mini Horizontal Toggle Switches (RESPONSE, RANGE, BOOST, SWEEP)
  const togZ = -0.19;
  const respTog = buildMiniToggleSwitch(bag, shared, 'chrome', 'horizontal', 0x38bdf8);
  respTog.group.position.set(xs[0], topY, togZ);
  attachHit(
    respTog.hitMesh,
    { kind: 'toggle', pedalId: 'vitamind', toggleKey: 'response', label: 'Vitamin D RESPONSE' },
    interactiveMeshes
  );
  root.add(respTog.group);

  const rangeTog = buildMiniToggleSwitch(bag, shared, 'chrome', 'horizontal', 0xfacc15);
  rangeTog.group.position.set(xs[1], topY, togZ);
  attachHit(
    rangeTog.hitMesh,
    { kind: 'toggle', pedalId: 'vitamind', toggleKey: 'range', label: 'Vitamin D RANGE' },
    interactiveMeshes
  );
  root.add(rangeTog.group);

  const boostTog = buildMiniToggleSwitch(bag, shared, 'chrome', 'horizontal', 0xef4444);
  boostTog.group.position.set(xs[2], topY, togZ);
  attachHit(
    boostTog.hitMesh,
    { kind: 'toggle', pedalId: 'vitamind', toggleKey: 'boost', label: 'Vitamin D BOOST' },
    interactiveMeshes
  );
  root.add(boostTog.group);

  const sweepTog = buildMiniToggleSwitch(bag, shared, 'chrome', 'horizontal', 0xef4444);
  sweepTog.group.position.set(xs[3], topY, togZ);
  attachHit(
    sweepTog.hitMesh,
    { kind: 'toggle', pedalId: 'vitamind', toggleKey: 'direction', label: 'Vitamin D SWEEP' },
    interactiveMeshes
  );
  root.add(sweepTog.group);

  // Top-Center Big Faceted Red Crystal Jewel ON/OFF Bubble
  const jewel = buildCrystalJewelLed(bag, shared, 0.086, 'red', 'black');
  jewel.group.position.set(0, topY, -0.82);
  root.add(jewel.group);

  // Small Red OVERLOAD Peak Indicator LED
  const ovlJewel = buildCrystalJewelLed(bag, shared, 0.032, 'red', 'black');
  ovlJewel.group.position.set(0.28, topY, -0.86);
  root.add(ovlJewel.group);

  // Black Anodized 3PDT Stomp Footswitch (matching Ph. DooM black hardware)
  const stomp = build3PdtFootswitch(bag, shared, 'black', 1.08);
  stomp.group.position.set(0.02, topY, 0.65);
  attachHit(
    stomp.hitMesh,
    { kind: 'stomp', pedalId: 'vitamind', switchId: 'bypass', label: 'Vitamin D Bypass' },
    interactiveMeshes
  );
  stompHandles.bypass = stomp.handle;
  root.add(stomp.group);

  let lastFaceSig = '';

  return {
    id: 'vitamind',
    colSpan: 2,
    width: w,
    depth: d,
    height: h,
    jackOffsetZ: -0.06,
    group: root,
    selectionRing,
    interactiveMeshes,
    stompHandles,
    syncState: (state) => {
      const p = state.vitaminDParams;
      modeKnob.group.rotation.y = THREE.MathUtils.degToRad(VITD_BAND_ANGLES[p.band]);
      peakKnob.group.rotation.y = normToKnobRad(p.peak);
      gainKnob.group.rotation.y = normToKnobRad(p.gain);
      outKnob.group.rotation.y = normToKnobRad(p.output);

      respTog.setState(p.response === 'slow');
      rangeTog.setState(p.range === 'hi');
      boostTog.setState(p.boost);
      sweepTog.setState(p.direction === 'down');

      const lit = !p.bypassed && state.audioRunning;
      const envBoost = 0.68 + Math.min(0.9, state.vitaminDEnv * 1.15);
      jewel.handle.setLit(lit, envBoost);
      ovlJewel.handle.setLit(lit && state.vitaminDOverload > 0.08, 0.7 + state.vitaminDOverload);

      const sig = `${p.band}|${p.response}|${p.range}|${p.boost}|${p.direction}`;
      if (sig !== lastFaceSig) {
        lastFaceSig = sig;
        face.draw(p);
      }
      selectionRing.visible = state.selectedPedal === 'vitamind';
    },
    tick: (dt) => tickStompHandles(stompHandles, dt),
    dispose: () => bag.dispose(),
  };
}

/** ==========================================================================
 *  5. CHUGINN DISTORTION (1-slot, user's Celtic raven + full moon art,
 *     2 black fluted knobs [VOLUME, GAIN], big red crystal jewel top-center)
 * ========================================================================== */
export function createChuginnModel(
  shared: SharedPbrResources,
  onAsyncUpdate: () => void
): PedalModelHandle {
  const bag = new ResourceBag();
  const w = 1.18;
  const d = 1.94;
  const h = 0.44;
  const interactiveMeshes: THREE.Object3D[] = [];
  const stompHandles: Record<string, StompHandle> = {};

  const faceTex = bag.tex(createChuginnFaceplateTexture(shared.maxAnisotropy, onAsyncUpdate));
  const { root, bodyMesh, topY, selectionRing } = buildDieCastEnclosure(
    bag,
    shared,
    w,
    d,
    h,
    0x0d111a,
    0.42,
    0.58,
    faceTex,
    0.22,
    0x38bdf8
  );
  attachHit(bodyMesh, { kind: 'pedal', pedalId: 'bossmt2', label: 'Chuginn Distortion' }, interactiveMeshes);

  // VOLUME & GAIN jet-black fluted Davies knobs
  const volKnob = buildFlutedDaviesKnob(bag, 0x0a0c10, 0.165, 0.16, 0xf8fafc);
  volKnob.group.position.set(-0.31, topY, -0.63);
  attachHit(
    volKnob.hitMesh,
    { kind: 'knob', pedalId: 'bossmt2', paramKey: 'level', label: 'Chuginn VOLUME', defaultNorm: 0.54 },
    interactiveMeshes
  );
  root.add(volKnob.group);

  const gainKnob = buildFlutedDaviesKnob(bag, 0x0a0c10, 0.165, 0.16, 0xf8fafc);
  gainKnob.group.position.set(0.31, topY, -0.63);
  attachHit(
    gainKnob.hitMesh,
    { kind: 'knob', pedalId: 'bossmt2', paramKey: 'dist', label: 'Chuginn GAIN', defaultNorm: 0.72 },
    interactiveMeshes
  );
  root.add(gainKnob.group);

  // Large Faceted Red Crystal Jewel ON/OFF Bubble at top-center
  const jewel = buildCrystalJewelLed(bag, shared, 0.084, 'red', 'chrome');
  jewel.group.position.set(0, topY, -0.66);
  root.add(jewel.group);

  // Chrome 3PDT stomp footswitch
  const stomp = build3PdtFootswitch(bag, shared, 'chrome', 1.06);
  stomp.group.position.set(0, topY, 0.67);
  attachHit(
    stomp.hitMesh,
    { kind: 'stomp', pedalId: 'bossmt2', switchId: 'bypass', label: 'Chuginn Bypass' },
    interactiveMeshes
  );
  stompHandles.bypass = stomp.handle;
  root.add(stomp.group);

  return {
    id: 'bossmt2',
    colSpan: 1,
    width: w,
    depth: d,
    height: h,
    jackOffsetZ: 0.22,
    group: root,
    selectionRing,
    interactiveMeshes,
    stompHandles,
    syncState: (state) => {
      const p = state.bossMt2Params;
      volKnob.group.rotation.y = normToKnobRad(p.level);
      gainKnob.group.rotation.y = normToKnobRad(p.dist);
      jewel.handle.setLit(!p.bypassed && state.audioRunning, 1.2);
      selectionRing.visible = state.selectedPedal === 'bossmt2';
    },
    tick: (dt) => tickStompHandles(stompHandles, dt),
    dispose: () => bag.dispose(),
  };
}

/** ==========================================================================
 *  6. MISTRESS STEREO FLANGER / CHORUS (2-slot wide, dark charcoal pirate pin-up art,
 *     3 black pointer knobs, Red STATUS crystal jewel + Cyan MATRIX jewel)
 * ========================================================================== */
export function createElectricMistressModel(
  shared: SharedPbrResources,
  onAsyncUpdate: () => void
): PedalModelHandle {
  const bag = new ResourceBag();
  const w = 2.58;
  const d = 1.94;
  const h = 0.46;
  const interactiveMeshes: THREE.Object3D[] = [];
  const stompHandles: Record<string, StompHandle> = {};

  const faceTex = bag.tex(
    createElectricMistressFaceplateTexture(shared.maxAnisotropy, onAsyncUpdate)
  );
  const { root, bodyMesh, topY, selectionRing } = buildDieCastEnclosure(
    bag,
    shared,
    w,
    d,
    h,
    0x1a1e26,
    0.58,
    0.42,
    faceTex,
    -0.06,
    0x22d3ee
  );
  attachHit(
    bodyMesh,
    { kind: 'pedal', pedalId: 'bosschorus', label: 'MistresS' },
    interactiveMeshes
  );

  // 3 Black pointer knobs aligned dead-center onto the graphic's dial rings: RATE, FLANGER DEPTH, CHORUS DEPTH
  const rateKnob = buildBoutiqueCylinderKnob(bag, shared, 0.21, 0.17, 0x12151b, 0x1f242e, 0x67e8f9);
  rateKnob.group.position.set(-0.733, topY, -0.501);
  attachHit(
    rateKnob.hitMesh,
    { kind: 'knob', pedalId: 'bosschorus', paramKey: 'rate', label: 'MistresS RATE', defaultNorm: 0.34 },
    interactiveMeshes
  );
  root.add(rateKnob.group);

  const flangerKnob = buildBoutiqueCylinderKnob(bag, shared, 0.21, 0.17, 0x12151b, 0x1f242e, 0xf8fafc);
  flangerKnob.group.position.set(0, topY, -0.501);
  attachHit(
    flangerKnob.hitMesh,
    { kind: 'knob', pedalId: 'bosschorus', paramKey: 'flangerDepth', label: 'MistresS FLANGER DEPTH', defaultNorm: 0.58 },
    interactiveMeshes
  );
  root.add(flangerKnob.group);

  const chorusKnob = buildBoutiqueCylinderKnob(bag, shared, 0.21, 0.17, 0x12151b, 0x1f242e, 0xf472b6);
  chorusKnob.group.position.set(0.728, topY, -0.501);
  attachHit(
    chorusKnob.hitMesh,
    { kind: 'knob', pedalId: 'bosschorus', paramKey: 'chorusDepth', label: 'MistresS CHORUS DEPTH', defaultNorm: 0.52 },
    interactiveMeshes
  );
  root.add(chorusKnob.group);

  // Red STATUS Faceted Crystal Jewel + Cyan MATRIX Crystal Jewel seated on the graphic's circles
  const statusJewel = buildCrystalJewelLed(bag, shared, 0.084, 'red', 'chrome');
  statusJewel.group.position.set(-0.444, topY, 0.374);
  root.add(statusJewel.group);

  const matrixJewel = buildCrystalJewelLed(bag, shared, 0.072, 'cyan', 'chrome');
  matrixJewel.group.position.set(0.442, topY, 0.374);
  root.add(matrixJewel.group);

  // Chrome 3PDT stomp footswitch centered on BYPASS ring
  const stomp = build3PdtFootswitch(bag, shared, 'chrome', 1.1);
  stomp.group.position.set(0, topY, 0.561);
  attachHit(
    stomp.hitMesh,
    { kind: 'stomp', pedalId: 'bosschorus', switchId: 'bypass', label: 'MistresS Bypass' },
    interactiveMeshes
  );
  stompHandles.bypass = stomp.handle;
  root.add(stomp.group);

  return {
    id: 'bosschorus',
    colSpan: 2,
    width: w,
    depth: d,
    height: h,
    jackOffsetZ: -0.06,
    group: root,
    selectionRing,
    interactiveMeshes,
    stompHandles,
    syncState: (state) => {
      const p = state.bossChorusParams;
      rateKnob.group.rotation.y = normToKnobRad(p.rate);
      flangerKnob.group.rotation.y = normToKnobRad(p.flangerDepth);
      chorusKnob.group.rotation.y = normToKnobRad(p.chorusDepth);
      const lit = !p.bypassed && state.audioRunning;
      statusJewel.handle.setLit(lit, 1.2);
      matrixJewel.handle.setLit(lit && p.rate < 0.04, 1.25);
      selectionRing.visible = state.selectedPedal === 'bosschorus';
    },
    tick: (dt) => tickStompHandles(stompHandles, dt),
    dispose: () => bag.dispose(),
  };
}

/** ==========================================================================
 *  7. DIGITAL DELAY (1-slot, glacier-white & cobalt boutique, LEVEL & TIME only)
 * ========================================================================== */
export function createDigitalDelayModel(shared: SharedPbrResources): PedalModelHandle {
  const bag = new ResourceBag();
  const w = 1.18;
  const d = 1.94;
  const h = 0.44;
  const interactiveMeshes: THREE.Object3D[] = [];
  const stompHandles: Record<string, StompHandle> = {};

  const faceTex = bag.tex(createDigitalDelayFaceplateTexture(shared.maxAnisotropy));
  const { root, bodyMesh, topY, selectionRing } = buildDieCastEnclosure(
    bag,
    shared,
    w,
    d,
    h,
    0xe8eef6,
    0.26,
    0.3,
    faceTex,
    -0.04,
    0x3b82f6
  );
  attachHit(bodyMesh, { kind: 'pedal', pedalId: 'bossdelay', label: 'Digital Delay' }, interactiveMeshes);

  const levelKnob = buildBoutiqueCylinderKnob(bag, shared, 0.165, 0.16, 0x0f172a, 0xdbeafe, 0x1d4ed8);
  levelKnob.group.position.set(-0.26, topY, -0.5);
  attachHit(
    levelKnob.hitMesh,
    { kind: 'knob', pedalId: 'bossdelay', paramKey: 'level', label: 'Digital Delay LEVEL', defaultNorm: 0.45 },
    interactiveMeshes
  );
  root.add(levelKnob.group);

  const timeKnob = buildBoutiqueCylinderKnob(bag, shared, 0.165, 0.16, 0x0f172a, 0xdbeafe, 0x1d4ed8);
  timeKnob.group.position.set(0.26, topY, -0.5);
  attachHit(
    timeKnob.hitMesh,
    { kind: 'knob', pedalId: 'bossdelay', paramKey: 'time', label: 'Digital Delay TIME', defaultNorm: 0.56 },
    interactiveMeshes
  );
  root.add(timeKnob.group);

  // Large Red Faceted Crystal Jewel LED
  const jewel = buildCrystalJewelLed(bag, shared, 0.08, 'red', 'chrome');
  jewel.group.position.set(0, topY, -0.78);
  root.add(jewel.group);

  // Chrome 3PDT stomp footswitch
  const stomp = build3PdtFootswitch(bag, shared, 'chrome', 1.06);
  stomp.group.position.set(0, topY, 0.62);
  attachHit(
    stomp.hitMesh,
    { kind: 'stomp', pedalId: 'bossdelay', switchId: 'bypass', label: 'Digital Delay Bypass' },
    interactiveMeshes
  );
  stompHandles.bypass = stomp.handle;
  root.add(stomp.group);

  return {
    id: 'bossdelay',
    colSpan: 1,
    width: w,
    depth: d,
    height: h,
    jackOffsetZ: -0.04,
    group: root,
    selectionRing,
    interactiveMeshes,
    stompHandles,
    syncState: (state) => {
      const p = state.bossDelayParams;
      levelKnob.group.rotation.y = normToKnobRad(p.level);
      timeKnob.group.rotation.y = normToKnobRad(p.time);
      jewel.handle.setLit(!p.bypassed && state.audioRunning, 1.2);
      selectionRing.visible = state.selectedPedal === 'bossdelay';
    },
    tick: (dt) => tickStompHandles(stompHandles, dt),
    dispose: () => bag.dispose(),
  };
}

/** ==========================================================================
 *  8. REVERB (1-slot, anodized dark twilight-slate boutique, LEVEL & TIME only)
 * ========================================================================== */
export function createReverbModel(shared: SharedPbrResources): PedalModelHandle {
  const bag = new ResourceBag();
  const w = 1.18;
  const d = 1.94;
  const h = 0.44;
  const interactiveMeshes: THREE.Object3D[] = [];
  const stompHandles: Record<string, StompHandle> = {};

  const faceTex = bag.tex(createReverbFaceplateTexture(shared.maxAnisotropy));
  const { root, bodyMesh, topY, selectionRing } = buildDieCastEnclosure(
    bag,
    shared,
    w,
    d,
    h,
    0x1e2534,
    0.72,
    0.34,
    faceTex,
    -0.04,
    0x94a3b8
  );
  attachHit(bodyMesh, { kind: 'pedal', pedalId: 'bossreverb', label: 'Reverb' }, interactiveMeshes);

  const levelKnob = buildBoutiqueCylinderKnob(bag, shared, 0.165, 0.16, 0x0f141e, 0xcbd5e1, 0x0f172a);
  levelKnob.group.position.set(-0.26, topY, -0.5);
  attachHit(
    levelKnob.hitMesh,
    { kind: 'knob', pedalId: 'bossreverb', paramKey: 'level', label: 'Reverb LEVEL', defaultNorm: 0.38 },
    interactiveMeshes
  );
  root.add(levelKnob.group);

  const timeKnob = buildBoutiqueCylinderKnob(bag, shared, 0.165, 0.16, 0x0f141e, 0xcbd5e1, 0x0f172a);
  timeKnob.group.position.set(0.26, topY, -0.5);
  attachHit(
    timeKnob.hitMesh,
    { kind: 'knob', pedalId: 'bossreverb', paramKey: 'time', label: 'Reverb TIME', defaultNorm: 0.48 },
    interactiveMeshes
  );
  root.add(timeKnob.group);

  // Large Red Faceted Crystal Jewel LED
  const jewel = buildCrystalJewelLed(bag, shared, 0.08, 'red', 'chrome');
  jewel.group.position.set(0, topY, -0.78);
  root.add(jewel.group);

  // Chrome 3PDT stomp footswitch
  const stomp = build3PdtFootswitch(bag, shared, 'chrome', 1.06);
  stomp.group.position.set(0, topY, 0.62);
  attachHit(
    stomp.hitMesh,
    { kind: 'stomp', pedalId: 'bossreverb', switchId: 'bypass', label: 'Reverb Bypass' },
    interactiveMeshes
  );
  stompHandles.bypass = stomp.handle;
  root.add(stomp.group);

  return {
    id: 'bossreverb',
    colSpan: 1,
    width: w,
    depth: d,
    height: h,
    jackOffsetZ: -0.04,
    group: root,
    selectionRing,
    interactiveMeshes,
    stompHandles,
    syncState: (state) => {
      const p = state.bossReverbParams;
      levelKnob.group.rotation.y = normToKnobRad(p.level);
      timeKnob.group.rotation.y = normToKnobRad(p.time);
      jewel.handle.setLit(!p.bypassed && state.audioRunning, 1.2);
      selectionRing.visible = state.selectedPedal === 'bossreverb';
    },
    tick: (dt) => tickStompHandles(stompHandles, dt),
    dispose: () => bag.dispose(),
  };
}

/** ==========================================================================
 *  TOURING PEDALBOARD DECK + STUDIO CHUGGO RUG + INTERACTIVE RAIL SLOTS
 * ========================================================================== */
export interface PedalboardStageHandle {
  floorGroup: THREE.Group;
  boardGroup: THREE.Group;
  slotMeshes: THREE.Mesh[];
  setHoveredSlot: (row: number, col: number, valid: boolean) => void;
  clearHoveredSlot: () => void;
  dispose: () => void;
}

export function createPedalboardStage(
  shared: SharedPbrResources,
  onAsyncUpdate: () => void
): PedalboardStageHandle {
  const bag = new ResourceBag();
  const floorGroup = new THREE.Group();
  const boardGroup = new THREE.Group();

  // Studio Floor Rug (woven Chuggo metal rug seated beneath pedalboard & cabinet front)
  const rugTex = bag.tex(createStudioRugTexture(shared.maxAnisotropy, onAsyncUpdate));
  const floorGeo = bag.geo(new THREE.PlaneGeometry(24, 17));
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = bag.mat(
    new THREE.MeshStandardMaterial({
      map: rugTex,
      roughness: 0.92,
      metalness: 0.04,
      envMapIntensity: 0.16,
    })
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(0, 0, 1.25);
  floorMesh.receiveShadow = true;
  floorGroup.add(floorMesh);

  // Angled Touring Aluminum Pedalboard Chassis (4 structural rails + graffiti deck + side rails + power brick)
  const graffitiTex = bag.tex(createBoardGraffitiTexture(shared.maxAnisotropy, onAsyncUpdate));

  // Left & Right heavy-duty wedge side cheeks
  const sideCheekGeo = bag.geo(new THREE.BoxGeometry(0.32, 0.34, BOARD_D + 0.12));
  const leftCheek = new THREE.Mesh(sideCheekGeo, shared.blackAnodizedMat);
  leftCheek.position.set(-BOARD_W / 2 - 0.12, RAIL_TOP_Y - 0.12, 0);
  leftCheek.castShadow = true;
  leftCheek.receiveShadow = true;
  boardGroup.add(leftCheek);

  const rightCheek = new THREE.Mesh(sideCheekGeo, shared.blackAnodizedMat);
  rightCheek.position.set(BOARD_W / 2 + 0.12, RAIL_TOP_Y - 0.12, 0);
  rightCheek.castShadow = true;
  rightCheek.receiveShadow = true;
  boardGroup.add(rightCheek);

  // Top & Bottom aluminum frame lips
  const lipGeo = bag.geo(new THREE.BoxGeometry(BOARD_W + 0.56, 0.24, 0.24));
  const backLip = new THREE.Mesh(lipGeo, shared.blackAnodizedMat);
  backLip.position.set(0, RAIL_TOP_Y - 0.09, -BOARD_D / 2 - 0.08);
  backLip.castShadow = true;
  boardGroup.add(backLip);

  const frontLip = new THREE.Mesh(lipGeo, shared.blackAnodizedMat);
  frontLip.position.set(0, RAIL_TOP_Y - 0.12, BOARD_D / 2 + 0.08);
  frontLip.castShadow = true;
  boardGroup.add(frontLip);

  // 4 horizontal extruded aluminum touring rails with custom neon-graffiti artwork skin
  const railZs = [-1.85, -0.6, 0.6, 1.85];
  const railGeo = bag.geo(new THREE.BoxGeometry(BOARD_W, 0.12, 0.88));
  const railMat = bag.mat(
    new THREE.MeshStandardMaterial({
      color: 0x222630,
      metalness: 0.72,
      roughness: 0.36,
      bumpMap: shared.brushedBump,
      bumpScale: 0.003,
    })
  );
  for (const rz of railZs) {
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.set(0, RAIL_TOP_Y - 0.06, rz);
    rail.castShadow = true;
    rail.receiveShadow = true;
    boardGroup.add(rail);

    // Dual Velcro mounting strips on top of each rail
    const stripGeo = bag.geo(new THREE.BoxGeometry(BOARD_W - 0.3, 0.014, 0.68));
    const strip = new THREE.Mesh(stripGeo, shared.velcroMat);
    strip.position.set(0, RAIL_TOP_Y - 0.002, rz);
    strip.receiveShadow = true;
    boardGroup.add(strip);
  }

  // Graffiti deck under-plate visible cleanly between rails
  const deckGeo = bag.geo(new THREE.PlaneGeometry(BOARD_W + 0.15, BOARD_D));
  deckGeo.rotateX(-Math.PI / 2);
  const deckMat = bag.mat(
    new THREE.MeshStandardMaterial({
      map: graffitiTex,
      roughness: 0.44,
      metalness: 0.24,
      transparent: true,
      opacity: 0.94,
    })
  );
  const deckPlate = new THREE.Mesh(deckGeo, deckMat);
  deckPlate.position.y = RAIL_TOP_Y - 0.095;
  deckPlate.receiveShadow = true;
  boardGroup.add(deckPlate);

  // Under-board isolated 9V DC touring power brick + green power indicator
  const psuGeo = bag.geo(new THREE.BoxGeometry(2.6, 0.34, 1.0));
  const psu = new THREE.Mesh(psuGeo, shared.darkPowderMat);
  psu.position.set(0, RAIL_TOP_Y - 0.32, -1.0);
  psu.castShadow = true;
  boardGroup.add(psu);

  // 4 thick touring rubber risers beneath the frame
  const riserGeo = bag.geo(new THREE.CylinderGeometry(0.22, 0.26, 0.32, 16));
  const riserPos: Array<[number, number, number]> = [
    [-BOARD_W / 2 + 0.4, RAIL_TOP_Y - 0.32, -BOARD_D / 2 + 0.3],
    [BOARD_W / 2 - 0.4, RAIL_TOP_Y - 0.32, -BOARD_D / 2 + 0.3],
    [-BOARD_W / 2 + 0.4, RAIL_TOP_Y - 0.22, BOARD_D / 2 - 0.3],
    [BOARD_W / 2 - 0.4, RAIL_TOP_Y - 0.22, BOARD_D / 2 - 0.3],
  ];
  for (const [rx, ry, rz] of riserPos) {
    const riser = new THREE.Mesh(riserGeo, shared.rubberFootMat);
    riser.position.set(rx, ry, rz);
    boardGroup.add(riser);
  }

  // 16 clickable open slot pads (8 cols × 2 rows) for relocating pedals in 3D
  const slotMeshes: THREE.Mesh[] = [];
  const slotPadGeo = bag.geo(new THREE.PlaneGeometry(SLOT_W - 0.16, 2.0));
  slotPadGeo.rotateX(-Math.PI / 2);

  for (const row of [0, 1] as const) {
    for (let col = 0; col < BOARD_COLS; col++) {
      const { x, z } = getSlotLocalPosition({ row, col }, 1);
      const slotMat = bag.mat(
        new THREE.MeshBasicMaterial({
          color: row === 0 ? 0x34d399 : 0xf59e0b,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      const pad = new THREE.Mesh(slotPadGeo, slotMat);
      pad.position.set(x, RAIL_TOP_Y + 0.006, z);
      pad.userData.hit = {
        kind: 'slot',
        row,
        col,
        label: `${row === 0 ? 'Pre-Amp' : 'FX Loop'} Slot ${col + 1}`,
      } satisfies HitTarget;
      pad.userData.row = row;
      pad.userData.col = col;
      boardGroup.add(pad);
      slotMeshes.push(pad);
    }
  }

  const clearHoveredSlot = () => {
    for (const m of slotMeshes) {
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = 0;
    }
  };

  const setHoveredSlot = (row: number, col: number, valid: boolean) => {
    for (const m of slotMeshes) {
      const mat = m.material as THREE.MeshBasicMaterial;
      if (m.userData.row === row && m.userData.col === col) {
        mat.color.setHex(valid ? (row === 0 ? 0x34d399 : 0xfbbf24) : 0xef4444);
        mat.opacity = 0.28;
      } else {
        mat.opacity = 0;
      }
    }
  };

  return {
    floorGroup,
    boardGroup,
    slotMeshes,
    setHoveredSlot,
    clearHoveredSlot,
    dispose: () => bag.dispose(),
  };
}
