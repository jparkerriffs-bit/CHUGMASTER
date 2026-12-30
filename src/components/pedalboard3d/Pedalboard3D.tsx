import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import type { AmpChannelSettings, PedalId, VitaminDBand } from '../../audio/types';
import { createSharedPbrResources } from './materialsAndTextures';
import {
  createChuginnModel,
  createCMoneyModel,
  createDigitalDelayModel,
  createDimeDModel,
  createElectricMistressModel,
  createPedalboardStage,
  createPhDoomModel,
  createReverbModel,
  createVitaminDModel,
} from './pedalModels';
import { PedalboardCables3D } from './cables3d';
import {
  LCT440_SPEAKER,
  ROOM_MAX_DIST_FT,
  ROOM_MIN_DIST_FT,
  SM57_SPEAKER,
  clampInsideSpeakerCircle,
  createStudioRig,
  worldToBaffleNorm,
  worldZToRoomDistFt,
} from './studioRigModels';
import {
  BOARD_COLS,
  BOARD_D,
  BOARD_TILT_RAD,
  BOARD_W,
  BOARD_WORLD_Z,
  CAB1_X,
  CAB2_X,
  CAB_FRONT_Z,
  HEAD_CENTER_X,
  HEAD_CENTER_Y,
  HEAD_FRONT_Z,
  MIC_LABELS,
  PEDAL_COL_SPAN,
  PEDAL_LABELS,
  RAIL_TOP_Y,
  SLIMED_CENTER_X,
  SLIMED_CENTER_Y,
  SLIMED_CENTER_Z,
  SLIMED_D,
  SLIMED_FRONT_Z,
  type ActiveMicId,
  type BoardSlot3D,
  type CameraPresetId,
  type HitTarget,
  type PedalModelHandle,
  type Pedalboard3DProps,
  getSlotLocalPosition,
} from './types';

const VITD_BANDS: ReadonlyArray<VitaminDBand> = ['lp', 'bp', 'hp', 'mix'];
const TONE_MIN_HZ = 1200;
const TONE_MAX_HZ = 8500;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

function toneHzToNorm(hz: number): number {
  const clamped = Math.max(TONE_MIN_HZ, Math.min(TONE_MAX_HZ, hz));
  return Math.log(clamped / TONE_MIN_HZ) / Math.log(TONE_MAX_HZ / TONE_MIN_HZ);
}

function normToToneHz(norm: number): number {
  const c = Math.max(0, Math.min(1, norm));
  return Math.round(TONE_MIN_HZ * Math.pow(TONE_MAX_HZ / TONE_MIN_HZ, c));
}

function getAllSlots(props: Pedalboard3DProps): Record<PedalId, BoardSlot3D> {
  return {
    cmoney: props.cmoneySlot,
    mxr109: props.mxr109Slot,
    phdoom: props.phDoomSlot,
    vitamind: props.vitaminDSlot,
    bossmt2: props.bossMt2Slot,
    bosschorus: props.bossChorusSlot,
    bossdelay: props.bossDelaySlot,
    bossreverb: props.bossReverbSlot,
  };
}

function readKnobNorm(props: Pedalboard3DProps, pedalId: PedalId, paramKey: string): number {
  if (pedalId === 'phdoom') {
    if (paramKey === 'mix') return props.phDoomParams.mix;
    if (paramKey === 'toneHz') return toneHzToNorm(props.phDoomParams.toneHz);
    if (paramKey === 'glide') return props.phDoomParams.glide;
  } else if (pedalId === 'vitamind') {
    if (paramKey === 'band') return VITD_BANDS.indexOf(props.vitaminDParams.band) / 3;
    if (paramKey === 'peak') return props.vitaminDParams.peak;
    if (paramKey === 'gain') return props.vitaminDParams.gain;
    if (paramKey === 'output') return props.vitaminDParams.output;
  } else if (pedalId === 'bossmt2') {
    if (paramKey === 'level') return props.bossMt2Params.level;
    if (paramKey === 'dist') return props.bossMt2Params.dist;
  } else if (pedalId === 'bosschorus') {
    if (paramKey === 'rate') return props.bossChorusParams.rate;
    if (paramKey === 'flangerDepth') return props.bossChorusParams.flangerDepth;
    if (paramKey === 'chorusDepth') return props.bossChorusParams.chorusDepth;
  } else if (pedalId === 'bossdelay') {
    if (paramKey === 'level') return props.bossDelayParams.level;
    if (paramKey === 'time') return props.bossDelayParams.time;
  } else if (pedalId === 'bossreverb') {
    if (paramKey === 'level') return props.bossReverbParams.level;
    if (paramKey === 'time') return props.bossReverbParams.time;
  }
  return 0.5;
}

function readAmpKnobVal(
  props: Pedalboard3DProps,
  channel: 1 | 2 | 'master',
  paramKey: 'gain' | 'low' | 'mid' | 'high' | 'volume' | 'masterVolume'
): number {
  if (channel === 'master') return props.ampParams.masterVolume;
  return props.ampParams.channels[channel][paramKey as keyof AmpChannelSettings];
}

function commitAmpKnobVal(
  props: Pedalboard3DProps,
  channel: 1 | 2 | 'master',
  paramKey: 'gain' | 'low' | 'mid' | 'high' | 'volume' | 'masterVolume',
  val: number
): void {
  const next = Math.round(clamp(val, 0, 10) * 10) / 10;
  if (channel === 'master') {
    props.onChangeAmp({ ...props.ampParams, masterVolume: next });
  } else {
    props.onChangeAmp({
      ...props.ampParams,
      channels: {
        ...props.ampParams.channels,
        [channel]: {
          ...props.ampParams.channels[channel],
          [paramKey]: next,
        },
      },
    });
  }
}

function formatControlReadout(props: Pedalboard3DProps, hit: HitTarget): string {
  if (hit.kind === 'ampKnob') {
    const val = readAmpKnobVal(props, hit.channel, hit.paramKey);
    return `${hit.label} · ${val.toFixed(1)} / 10`;
  }
  if (hit.kind === 'ampPower') {
    return `The Silencer Power · ${props.ampParams.powerOn ? 'ON' : 'OFF'}`;
  }
  if (hit.kind === 'ampChannel') {
    return `The Silencer Channel · ${props.ampParams.activeChannel === 1 ? 'SHEEN (Ch 1)' : 'FIRE (Ch 2)'}`;
  }
  if (hit.kind === 'slimeDKnob') {
    const norm = props.slimeDParams[hit.paramKey];
    if (hit.paramKey === 'speed') {
      const hz = 0.1 * Math.pow(200, norm);
      return `${hit.label} · ${hz < 10 ? hz.toFixed(2) : hz.toFixed(1)} Hz`;
    }
    return `${hit.label} · ${Math.round(norm * 100)}%`;
  }
  if (hit.kind === 'slimeDToggle') {
    const sd = props.slimeDParams;
    if (hit.toggleKey === 'powerOn') return `SlimeD Power · ${sd.powerOn ? 'ON' : 'OFF'}`;
    if (hit.toggleKey === 'mode') return `SlimeD Sweep · ${sd.mode.toUpperCase()}`;
    if (hit.toggleKey === 'invert') return `SlimeD Phase · ${sd.invert ? 'INVERTED' : 'NORMAL'}`;
    if (hit.toggleKey === 'waveform') return `SlimeD LFO · ${sd.waveform === 'triangle' ? 'TRIANGLE' : 'SINE'}`;
    if (hit.toggleKey === 'bypassed') return `SlimeD FX · ${sd.bypassed ? 'BYPASSED' : 'ACTIVE'}`;
    return `SlimeD 40W Power Amp · ${sd.powerAmpOn ? 'ON (CAB 2 LIVE)' : 'STANDBY'}`;
  }
  if (hit.kind === 'knob') {
    if (hit.pedalId === 'phdoom' && hit.paramKey === 'toneHz') {
      return `${hit.label} · ${(props.phDoomParams.toneHz / 1000).toFixed(1)} kHz`;
    }
    if (hit.pedalId === 'vitamind' && hit.paramKey === 'band') {
      return `${hit.label} · ${props.vitaminDParams.band.toUpperCase()}`;
    }
    if (hit.pedalId === 'bossdelay' && hit.paramKey === 'time') {
      const ms = Math.round(40 * Math.pow(800 / 40, props.bossDelayParams.time));
      return `${hit.label} · ${ms} ms`;
    }
    if (hit.pedalId === 'bossreverb' && hit.paramKey === 'time') {
      const sec = (0.7 + Math.pow(props.bossReverbParams.time, 1.35) * 6.8).toFixed(1);
      return `${hit.label} · ${sec} s`;
    }
    if (hit.pedalId === 'bosschorus' && hit.paramKey === 'rate') {
      return props.bossChorusParams.rate < 0.04
        ? `${hit.label} · FILTER MATRIX`
        : `${hit.label} · ${Math.round(props.bossChorusParams.rate * 100)}%`;
    }
    const norm = readKnobNorm(props, hit.pedalId, hit.paramKey);
    return `${hit.label} · ${Math.round(norm * 100)}%`;
  }
  if (hit.kind === 'slider') {
    const db = props.mxr109Params[hit.bandKey];
    const sign = db > 0 ? '+' : '';
    return `${hit.label} · ${sign}${db.toFixed(1)} dB`;
  }
  return hit.label;
}

function commitKnobNorm(props: Pedalboard3DProps, pedalId: PedalId, paramKey: string, norm: number): void {
  const c = Math.max(0, Math.min(1, norm));
  const rounded = Math.round(c * 100) / 100;
  if (pedalId === 'phdoom') {
    if (paramKey === 'mix') props.onChangePhDoomParams({ mix: rounded });
    else if (paramKey === 'toneHz') props.onChangePhDoomParams({ toneHz: normToToneHz(c) });
    else if (paramKey === 'glide') props.onChangePhDoomParams({ glide: rounded });
  } else if (pedalId === 'vitamind') {
    if (paramKey === 'band') {
      const idx = Math.round(c * (VITD_BANDS.length - 1));
      props.onChangeVitaminDParams({ band: VITD_BANDS[idx] });
    } else if (paramKey === 'peak') props.onChangeVitaminDParams({ peak: rounded });
    else if (paramKey === 'gain') props.onChangeVitaminDParams({ gain: rounded });
    else if (paramKey === 'output') props.onChangeVitaminDParams({ output: rounded });
  } else if (pedalId === 'bossmt2') {
    if (paramKey === 'level') props.onChangeBossMt2Params({ level: rounded });
    else if (paramKey === 'dist') props.onChangeBossMt2Params({ dist: rounded });
  } else if (pedalId === 'bosschorus') {
    if (paramKey === 'rate') props.onChangeBossChorusParams({ rate: rounded });
    else if (paramKey === 'flangerDepth') props.onChangeBossChorusParams({ flangerDepth: rounded });
    else if (paramKey === 'chorusDepth') props.onChangeBossChorusParams({ chorusDepth: rounded });
  } else if (pedalId === 'bossdelay') {
    if (paramKey === 'level') props.onChangeBossDelayParams({ level: rounded });
    else if (paramKey === 'time') props.onChangeBossDelayParams({ time: rounded });
  } else if (pedalId === 'bossreverb') {
    if (paramKey === 'level') props.onChangeBossReverbParams({ level: rounded });
    else if (paramKey === 'time') props.onChangeBossReverbParams({ time: rounded });
  }
}

function togglePedalBypass(props: Pedalboard3DProps, id: PedalId): void {
  props.onEqDetentClick?.();
  switch (id) {
    case 'cmoney':
      props.onChangeCMoneyParams({ bypassed: !props.cmoneyParams.bypassed });
      break;
    case 'mxr109':
      props.onChangeMxr109Params({ bypassed: !props.mxr109Params.bypassed });
      break;
    case 'phdoom':
      props.onChangePhDoomParams({ bypassed: !props.phDoomParams.bypassed });
      break;
    case 'vitamind':
      props.onChangeVitaminDParams({ bypassed: !props.vitaminDParams.bypassed });
      break;
    case 'bossmt2':
      props.onChangeBossMt2Params({ bypassed: !props.bossMt2Params.bypassed });
      break;
    case 'bosschorus':
      props.onChangeBossChorusParams({ bypassed: !props.bossChorusParams.bypassed });
      break;
    case 'bossdelay':
      props.onChangeBossDelayParams({ bypassed: !props.bossDelayParams.bypassed });
      break;
    case 'bossreverb':
      props.onChangeBossReverbParams({ bypassed: !props.bossReverbParams.bypassed });
      break;
  }
}

function resolveMoveTarget(
  props: Pedalboard3DProps,
  moving: PedalId,
  clicked: BoardSlot3D
): BoardSlot3D | null {
  const slots = getAllSlots(props);
  const isOccupiedByOther = (row: 0 | 1, col: number) => {
    for (const id of Object.keys(slots) as PedalId[]) {
      if (id === moving) continue;
      const s = slots[id];
      const span = PEDAL_COL_SPAN[id];
      if (s.row === row && col >= s.col && col < s.col + span) return true;
    }
    return false;
  };

  if (PEDAL_COL_SPAN[moving] === 1) {
    return isOccupiedByOther(clicked.row, clicked.col) ? null : clicked;
  }

  const canPlace2 = (col: number) =>
    col >= 0 &&
    col <= BOARD_COLS - 2 &&
    !isOccupiedByOther(clicked.row, col) &&
    !isOccupiedByOther(clicked.row, col + 1);
  if (canPlace2(clicked.col)) return { row: clicked.row, col: clicked.col };
  if (canPlace2(clicked.col - 1)) return { row: clicked.row, col: clicked.col - 1 };
  return null;
}

function formatInches(distNorm: number): string {
  return `${(0.5 + clamp(distNorm, 0, 1) * 5.5).toFixed(1)}"`;
}

function formatAxisZone(axis: number): string {
  if (axis <= 0.25) return 'Dust Cap';
  if (axis <= 0.58) return 'Cap Edge';
  if (axis <= 0.82) return 'Mid Cone';
  return 'Outer Rim';
}

function formatRoomHeight(posY: number): string {
  if (posY <= 0.25) return 'Overhead';
  if (posY <= 0.45) return 'Cab Top';
  if (posY <= 0.66) return 'Mid Baffle';
  return 'Low Floor';
}

function formatPanLabel(pan: number | undefined): string {
  const p = clamp(pan ?? 0, -1, 1);
  if (Math.abs(p) < 0.04) return 'C';
  const pct = Math.round(Math.abs(p) * 100);
  return p < 0 ? `L${pct}` : `R${pct}`;
}

interface SceneApi {
  syncFromProps: (props: Pedalboard3DProps) => void;
  setCameraPreset: (preset: CameraPresetId, focusPedal?: PedalId, micOverride?: ActiveMicId) => void;
  focusCabinet: (cabIndex: 1 | 2) => void;
  focusSlimeD: (rearView?: boolean) => void;
  enterMicMode: (micId: ActiveMicId) => void;
  exitMicMode: () => void;
  requestRender: () => void;
}

export const Pedalboard3D: React.FC<Pedalboard3DProps> = (props) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef<Pedalboard3DProps>(props);
  propsRef.current = props;

  const sceneApiRef = useRef<SceneApi | null>(null);
  const [hudBadge, setHudBadge] = useState<string | null>(null);
  const [micModeActive, setMicModeActive] = useState(false);
  const [slimeDFocused, setSlimeDFocused] = useState(false);
  const [slimeDRearView, setSlimeDRearView] = useState(false);
  const [activeMic, setActiveMic] = useState<ActiveMicId>('sm57');
  const [mixerOpen, setMixerOpen] = useState(true);

  const micModeRef = useRef(false);
  const slimeDFocusedRef = useRef(false);
  const activeMicRef = useRef<ActiveMicId>('sm57');
  const roomLateralRef = useRef(props.roomMicParams.lateral ?? 0.72);
  roomLateralRef.current = props.roomMicParams.lateral ?? roomLateralRef.current;

  // Sync React state updates into live 3D scene without recreating WebGLRenderer
  useEffect(() => {
    sceneApiRef.current?.syncFromProps(props);
  }, [props]);

  // Respond to File > View / Workspace tab camera preset triggers
  useEffect(() => {
    if (!props.cameraPreset) return;
    if (props.cameraPreset === 'mic') {
      slimeDFocusedRef.current = false;
      setSlimeDFocused(false);
      sceneApiRef.current?.enterMicMode(activeMicRef.current);
    } else if (props.cameraPreset === 'slimed') {
      if (micModeRef.current) {
        micModeRef.current = false;
        setMicModeActive(false);
      }
      slimeDFocusedRef.current = true;
      setSlimeDFocused(true);
      setSlimeDRearView(false);
      sceneApiRef.current?.focusSlimeD(false);
    } else {
      slimeDFocusedRef.current = false;
      setSlimeDFocused(false);
      if (micModeRef.current && props.cameraPreset !== 'cab' && props.cameraPreset !== 'cab2') {
        micModeRef.current = false;
        setMicModeActive(false);
      }
      sceneApiRef.current?.setCameraPreset(props.cameraPreset, propsRef.current.selectedPedal);
    }
  }, [props.cameraPreset, props.cameraPresetTrigger]);

  // Mount unified 3D Studio WebGL scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });

    // Software WebGL guard (SwiftShader / llvmpipe / headless fallback) + Ultra-GPU / Desktop .exe detection
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    const maxTexSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048);
    const isDesktopExe = Boolean(
      (window as unknown as { __SILENCER_DESKTOP__?: { isDesktopExe?: boolean } }).__SILENCER_DESKTOP__
        ?.isDesktopExe
    );
    const isUltraGpu = !isSoftwareGl && (isDesktopExe || maxTexSize >= 8192);
    const maxPixelRatio = isSoftwareGl ? 1 : isUltraGpu ? 3 : 2;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));

    const initW = Math.max(container.clientWidth, 320);
    const initH = Math.max(container.clientHeight, 240);
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05070b);
    scene.fog = new THREE.Fog(0x05070b, 44, 96);

    // Calibrated RoomEnvironment PMREM: keeps chrome hardware gleaming without washing out dark faceplates
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = isUltraGpu ? 0.42 : 0.36;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.15, 140);
    // Default Full Studio view: pedalboard in foreground, isolated twin 4x12 stacks on opposite sides of the room
    camera.position.set(0, 10.6, 24.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.075;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minPolarAngle = 0.06;
    controls.minDistance = 1.9;
    controls.maxDistance = 54;
    controls.target.set(0, 3.8, -1.8);
    controls.update();

    // High-contrast 3-Point Warm/Cool Studio Lighting Rig covering Pedalboard + Opposite-Side Isolated Stacks
    const hemi = new THREE.HemisphereLight(0xaec6e8, 0x0b0a09, 0.28);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff0d8, 1.72);
    keyLight.position.set(9.5, 15.5, 10.0);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = isUltraGpu ? 4096 : 2048;
    keyLight.shadow.mapSize.height = isUltraGpu ? 4096 : 2048;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 58;
    keyLight.shadow.camera.left = -25;
    keyLight.shadow.camera.right = 25;
    keyLight.shadow.camera.top = 16;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.normalBias = 0.022;
    keyLight.shadow.radius = isUltraGpu ? 2.5 : 1.5;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7cc4fa, 0.68);
    rimLight.position.set(-11.0, 9.5, -4.0);
    scene.add(rimLight);

    // Twin warm overhead studio spots aimed at Stack 1 (The Silencer + Cab 1) & Stack 2 (SlimeD + Cab 2)
    const stack1Spot = new THREE.SpotLight(0xfff4e0, 24, 28, Math.PI * 0.36, 0.65, 1.4);
    stack1Spot.position.set(CAB1_X, 13.8, 2.4);
    stack1Spot.target.position.set(CAB1_X, 5.8, CAB_FRONT_Z);
    if (isUltraGpu) {
      stack1Spot.castShadow = true;
      stack1Spot.shadow.mapSize.width = 1024;
      stack1Spot.shadow.mapSize.height = 1024;
      stack1Spot.shadow.camera.near = 2;
      stack1Spot.shadow.camera.far = 30;
      stack1Spot.shadow.bias = -0.0005;
      stack1Spot.shadow.normalBias = 0.024;
      stack1Spot.shadow.radius = 2.4;
    }
    scene.add(stack1Spot);
    scene.add(stack1Spot.target);

    const stack2Spot = new THREE.SpotLight(0xeaffea, 24, 28, Math.PI * 0.36, 0.65, 1.4);
    stack2Spot.position.set(CAB2_X, 13.8, 2.4);
    stack2Spot.target.position.set(CAB2_X, 5.8, CAB_FRONT_Z);
    if (isUltraGpu) {
      stack2Spot.castShadow = true;
      stack2Spot.shadow.mapSize.width = 1024;
      stack2Spot.shadow.mapSize.height = 1024;
      stack2Spot.shadow.camera.near = 2;
      stack2Spot.shadow.camera.far = 30;
      stack2Spot.shadow.bias = -0.0005;
      stack2Spot.shadow.normalBias = 0.024;
      stack2Spot.shadow.radius = 2.4;
    }
    scene.add(stack2Spot);
    scene.add(stack2Spot.target);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const overheadSoftbox = new THREE.RectAreaLight(0xfffaf0, 0.38, 13, 5);
      overheadSoftbox.position.set(0, 8.4, 2.4);
      overheadSoftbox.lookAt(0, 0.4, BOARD_WORLD_Z);
      scene.add(overheadSoftbox);

      if (isUltraGpu) {
        // Dedicated studio softboxes for crisp brushed-chrome specular highlights across both amp stacks
        const stack1Softbox = new THREE.RectAreaLight(0xfff5e4, 0.55, 7.5, 2.6);
        stack1Softbox.position.set(CAB1_X, 9.6, CAB_FRONT_Z + 5.2);
        stack1Softbox.lookAt(CAB1_X, 6.4, CAB_FRONT_Z);
        scene.add(stack1Softbox);

        const stack2Softbox = new THREE.RectAreaLight(0xecffef, 0.55, 7.5, 2.6);
        stack2Softbox.position.set(CAB2_X, 9.6, CAB_FRONT_Z + 5.2);
        stack2Softbox.lookAt(CAB2_X, 6.4, CAB_FRONT_Z);
        scene.add(stack2Softbox);
      }
    }

    const shared = createSharedPbrResources(renderer);

    let renderScheduled = false;
    let disposed = false;
    let rafId = 0;
    let prevTime = performance.now();

    // On-demand render scheduler with software-GL fence pacing
    let fencePending = false;
    const drawFrame = () => {
      if (disposed) return;
      renderer.render(scene, camera);
      if (isSoftwareGl && typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          gl.flush();
          fencePending = true;
          const poll = () => {
            if (disposed) {
              gl.deleteSync(sync);
              return;
            }
            const status = gl.clientWaitSync(sync, 0, 0);
            if (status === gl.TIMEOUT_EXPIRED) {
              setTimeout(poll, 16);
            } else {
              gl.deleteSync(sync);
              fencePending = false;
              if (renderScheduled) {
                renderScheduled = false;
                scheduleTick();
              }
            }
          };
          setTimeout(poll, 0);
        }
      }
    };

    const requestRender = () => {
      if (disposed) return;
      if (fencePending) {
        renderScheduled = true;
        return;
      }
      if (!rafId) {
        rafId = requestAnimationFrame(tick);
      }
    };

    // Build Pedalboard Stage + Floor Rug
    const stage = createPedalboardStage(shared, requestRender);
    scene.add(stage.floorGroup);

    const boardTiltGroup = new THREE.Group();
    boardTiltGroup.position.set(0, 0.42, BOARD_WORLD_Z);
    boardTiltGroup.rotation.x = BOARD_TILT_RAD;
    boardTiltGroup.add(stage.boardGroup);
    scene.add(boardTiltGroup);

    // Build Unified 3D Studio Rig (Padded Room + 4x12 Grim Reaper Cab + Tube Amp Head + 3 Microphones)
    const studioRig = createStudioRig(shared, requestRender);
    scene.add(studioRig.group);

    // Instantiate all 8 articulated 3D stompboxes
    const pedalHandles: Record<PedalId, PedalModelHandle> = {
      cmoney: createCMoneyModel(shared, requestRender),
      mxr109: createDimeDModel(shared, requestRender),
      phdoom: createPhDoomModel(shared, requestRender),
      vitamind: createVitaminDModel(shared, requestRender),
      bossmt2: createChuginnModel(shared, requestRender),
      bosschorus: createElectricMistressModel(shared, requestRender),
      bossdelay: createDigitalDelayModel(shared),
      bossreverb: createReverbModel(shared),
    };

    const controlMeshes: THREE.Object3D[] = [...studioRig.controlMeshes];
    const micMeshes: THREE.Object3D[] = [...studioRig.micMeshes];
    const pedalBodyMeshes: THREE.Object3D[] = [];
    const studioBodyMeshes: THREE.Object3D[] = [...studioRig.bodyMeshes];

    for (const id of Object.keys(pedalHandles) as PedalId[]) {
      const handle = pedalHandles[id];
      boardTiltGroup.add(handle.group);
      for (const m of handle.interactiveMeshes) {
        const hit = m.userData.hit as HitTarget | undefined;
        if (hit?.kind === 'pedal') pedalBodyMeshes.push(m);
        else controlMeshes.push(m);
      }
    }

    const cables = new PedalboardCables3D(shared);
    boardTiltGroup.add(cables.group);

    // Smooth damped camera preset transitions & reusable math vectors (zero GC)
    const camGoalPos = new THREE.Vector3();
    const camGoalTarget = new THREE.Vector3();
    const tmpWorldPos = new THREE.Vector3();
    const tmpForward = new THREE.Vector3();
    const tmpRight = new THREE.Vector3();
    const tmpMove = new THREE.Vector3();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const worldFront = new THREE.Vector3(0, 0, 1);
    const dragPlane = new THREE.Plane();
    const dragIntersect = new THREE.Vector3();
    let camTransitionActive = false;

    const frameMicCamera = (micId: ActiveMicId) => {
      studioRig.getMicWorldPosition(micId, tmpWorldPos);
      if (micId === 'sm57') {
        camGoalTarget.set(tmpWorldPos.x + 0.12, tmpWorldPos.y, CAB_FRONT_Z + 0.25);
        camGoalPos.set(tmpWorldPos.x - 0.65, tmpWorldPos.y + 0.55, CAB_FRONT_Z + 4.35);
      } else if (micId === 'lct440') {
        camGoalTarget.set(tmpWorldPos.x - 0.12, tmpWorldPos.y, CAB_FRONT_Z + 0.25);
        camGoalPos.set(tmpWorldPos.x + 0.65, tmpWorldPos.y + 0.55, CAB_FRONT_Z + 4.35);
      } else {
        // Room mic: frame the tripod stand & twin cabinets together so 2..24 ft distance & lateral cab balance read clearly
        camGoalTarget.set(tmpWorldPos.x * 0.42, clamp(tmpWorldPos.y * 0.85, 2.2, 6.2), tmpWorldPos.z - 1.4);
        camGoalPos.set(
          tmpWorldPos.x + (tmpWorldPos.x >= 0 ? 4.4 : -4.4),
          clamp(tmpWorldPos.y + 2.3, 4.4, 9.6),
          tmpWorldPos.z + 6.8
        );
      }
      camTransitionActive = true;
      requestRender();
    };

    const focusCabinet = (cabIndex: 1 | 2) => {
      const cx = cabIndex === 2 ? CAB2_X : CAB1_X;
      camGoalTarget.set(cx, 5.1, CAB_FRONT_Z + 0.3);
      camGoalPos.set(cx, 5.4, CAB_FRONT_Z + 10.6);
      camTransitionActive = true;
      requestRender();
    };

    const focusSlimeD = (rearView = false) => {
      if (rearView) {
        const rearZ = SLIMED_CENTER_Z - SLIMED_D / 2;
        camGoalTarget.set(SLIMED_CENTER_X, SLIMED_CENTER_Y, rearZ);
        camGoalPos.set(SLIMED_CENTER_X, SLIMED_CENTER_Y + 0.14, rearZ - 3.65);
      } else {
        camGoalTarget.set(SLIMED_CENTER_X, SLIMED_CENTER_Y, SLIMED_FRONT_Z);
        camGoalPos.set(SLIMED_CENTER_X, SLIMED_CENTER_Y + 0.08, SLIMED_FRONT_Z + 3.85);
      }
      camTransitionActive = true;
      requestRender();
    };

    const setCameraPreset = (
      preset: CameraPresetId,
      focusPedal?: PedalId,
      micOverride?: ActiveMicId
    ) => {
      if (preset === 'studio') {
        camGoalPos.set(0, 10.6, 24.4);
        camGoalTarget.set(0, 3.8, -1.8);
      } else if (preset === 'stage') {
        camGoalPos.set(0, 8.4, BOARD_WORLD_Z + 7.9);
        camGoalTarget.set(0, 0.45, BOARD_WORLD_Z);
      } else if (preset === 'amp') {
        camGoalTarget.set(HEAD_CENTER_X, HEAD_CENTER_Y, HEAD_FRONT_Z);
        camGoalPos.set(HEAD_CENTER_X, HEAD_CENTER_Y + 0.08, HEAD_FRONT_Z + 5.25);
      } else if (preset === 'slimed') {
        focusSlimeD(false);
        return;
      } else if (preset === 'cab') {
        camGoalTarget.set(0, 5.1, CAB_FRONT_Z + 0.4);
        camGoalPos.set(0, 6.2, CAB_FRONT_Z + 25.5);
      } else if (preset === 'cab2') {
        focusCabinet(2);
        return;
      } else if (preset === 'mic') {
        frameMicCamera(micOverride ?? activeMicRef.current);
        return;
      } else if (preset === 'overhead') {
        // Exact flat perpendicular top-down view aligned with the pedalboard surface normal
        const boardNormalY = Math.cos(BOARD_TILT_RAD);
        const boardNormalZ = Math.sin(BOARD_TILT_RAD);
        const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
        const distForH = (BOARD_D * 0.68) / tanHalfV;
        const distForW = (BOARD_W * 0.56) / (tanHalfV * Math.max(0.8, camera.aspect));
        const dist = Math.max(9.6, distForH, distForW);
        camGoalTarget.set(0, 0.48, BOARD_WORLD_Z);
        camGoalPos.set(0, 0.48 + dist * boardNormalY, BOARD_WORLD_Z + dist * boardNormalZ);
      } else if (preset === 'hero') {
        camGoalPos.set(-15.5, 6.4, 21.8);
        camGoalTarget.set(0.0, 3.6, -2.0);
      } else if (preset === 'focus') {
        // Exact flat perpendicular top-down close-up over the focused pedal so EQ sliders & knobs control cleanly
        const targetId = focusPedal ?? propsRef.current.selectedPedal;
        const h = pedalHandles[targetId];
        h.group.getWorldPosition(tmpWorldPos);
        const boardNormalY = Math.cos(BOARD_TILT_RAD);
        const boardNormalZ = Math.sin(BOARD_TILT_RAD);
        const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
        const distForH = (h.depth * 0.72) / tanHalfV;
        const distForW = (h.width * 0.74) / (tanHalfV * Math.max(0.8, camera.aspect));
        const dist = Math.max(2.9, distForH, distForW);
        const focusY = tmpWorldPos.y + h.height * 0.5;
        camGoalTarget.set(tmpWorldPos.x, focusY, tmpWorldPos.z);
        camGoalPos.set(
          tmpWorldPos.x,
          focusY + dist * boardNormalY,
          tmpWorldPos.z + dist * boardNormalZ
        );
      }
      camTransitionActive = true;
      requestRender();
    };

    const enterMicMode = (micId: ActiveMicId) => {
      activeMicRef.current = micId;
      micModeRef.current = true;
      slimeDFocusedRef.current = false;
      setSlimeDFocused(false);
      setActiveMic(micId);
      setMicModeActive(true);
      studioRig.syncState(propsRef.current, micId, true, roomLateralRef.current);
      frameMicCamera(micId);
    };

    const exitMicMode = () => {
      micModeRef.current = false;
      slimeDFocusedRef.current = false;
      setMicModeActive(false);
      setSlimeDFocused(false);
      studioRig.syncState(propsRef.current, activeMicRef.current, false, roomLateralRef.current);
      propsRef.current.onCameraPresetChange?.('studio');
      setCameraPreset('studio');
    };

    const syncFromProps = (nextProps: Pedalboard3DProps) => {
      const slots = getAllSlots(nextProps);
      for (const id of Object.keys(pedalHandles) as PedalId[]) {
        const handle = pedalHandles[id];
        const pos = getSlotLocalPosition(slots[id], handle.colSpan);
        handle.group.position.set(pos.x, RAIL_TOP_Y, pos.z);
        handle.syncState(nextProps);
      }
      cables.rebuild(slots, pedalHandles);
      studioRig.syncState(
        nextProps,
        activeMicRef.current,
        micModeRef.current,
        roomLateralRef.current
      );
      requestRender();
    };

    controls.addEventListener('start', () => {
      camTransitionActive = false;
    });
    controls.addEventListener('change', () => {
      requestRender();
    });

    // =========================================================================
    // WASD + Q/E GAME-STYLE KEYBOARD CONTROLLER (Mic Positioning & Studio Walk)
    // =========================================================================
    const keysDown = new Set<string>();
    const MOVE_CODES = new Set([
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'KeyQ',
      'KeyE',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
    ]);

    const isTextInputFocused = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextInputFocused(e.target)) return;

      if (e.code === 'Escape' && (micModeRef.current || slimeDFocusedRef.current)) {
        e.preventDefault();
        exitMicMode();
        return;
      }

      if (micModeRef.current) {
        if (e.code === 'Digit1') {
          e.preventDefault();
          enterMicMode('sm57');
          return;
        }
        if (e.code === 'Digit2') {
          e.preventDefault();
          enterMicMode('lct440');
          return;
        }
        if (e.code === 'Digit3') {
          e.preventDefault();
          enterMicMode('lct240');
          return;
        }
        if (e.code === 'KeyM') {
          e.preventDefault();
          const cur = propsRef.current;
          const m = activeMicRef.current;
          if (m === 'sm57') cur.onChangeSm57({ enabled: !cur.sm57Params.enabled });
          else if (m === 'lct440') cur.onChangeLct440({ enabled: !cur.lct440Params.enabled });
          else cur.onChangeRoomMic({ enabled: !cur.roomMicParams.enabled });
          return;
        }
        if (e.code === 'KeyR') {
          e.preventDefault();
          const cur = propsRef.current;
          const m = activeMicRef.current;
          if (m === 'sm57') {
            cur.onChangeSm57({ posX: SM57_SPEAKER.x + 0.045, posY: SM57_SPEAKER.y, axis: 0.25, distance: 0.14 });
          } else if (m === 'lct440') {
            cur.onChangeLct440({ posX: LCT440_SPEAKER.x - 0.045, posY: LCT440_SPEAKER.y, axis: 0.25, distance: 0.22 });
          } else {
            roomLateralRef.current = 0;
            cur.onChangeRoomMic({
              distanceFt: 16.0,
              posX: Math.round(((16 - ROOM_MIN_DIST_FT) / (ROOM_MAX_DIST_FT - ROOM_MIN_DIST_FT)) * 1000) / 1000,
              posY: 0.52,
              lateral: 0,
            });
          }
          requestRender();
          return;
        }
      }

      if (MOVE_CODES.has(e.code)) {
        e.preventDefault();
        keysDown.add(e.code);
        if (!micModeRef.current) {
          camTransitionActive = false;
        }
        requestRender();
      }
      if (e.key === 'Shift') {
        keysDown.add('Shift');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysDown.delete(e.code);
      if (e.key === 'Shift') {
        keysDown.delete('Shift');
      }
    };

    const onWindowBlur = () => {
      keysDown.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    // =========================================================================
    // RAYCASTING & DIRECT 3D CONTROL MANIPULATION
    // =========================================================================
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const updateNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const pickHit = (clientX: number, clientY: number): HitTarget | null => {
      updateNdc(clientX, clientY);
      raycaster.setFromCamera(ndc, camera);

      const ctrlHits = raycaster.intersectObjects(controlMeshes, false);
      if (ctrlHits.length > 0) {
        return (ctrlHits[0].object.userData.hit as HitTarget) ?? null;
      }

      const micHits = raycaster.intersectObjects(micMeshes, false);
      if (micHits.length > 0) {
        return (micHits[0].object.userData.hit as HitTarget) ?? null;
      }

      const pedalHits = raycaster.intersectObjects(pedalBodyMeshes, false);
      if (pedalHits.length > 0) {
        return (pedalHits[0].object.userData.hit as HitTarget) ?? null;
      }

      const slotHits = raycaster.intersectObjects(stage.slotMeshes, false);
      if (slotHits.length > 0) {
        return (slotHits[0].object.userData.hit as HitTarget) ?? null;
      }

      const studioHits = raycaster.intersectObjects(studioBodyMeshes, false);
      if (studioHits.length > 0) {
        return (studioHits[0].object.userData.hit as HitTarget) ?? null;
      }

      return null;
    };

    let activeDrag:
      | {
          mode: 'control';
          hit: Extract<HitTarget, { kind: 'knob' | 'slider' | 'ampKnob' | 'slimeDKnob' }>;
          startY: number;
          startValue: number;
          moved: boolean;
        }
      | {
          mode: 'mic';
          hit: Extract<HitTarget, { kind: 'mic' }>;
          moved: boolean;
        }
      | null = null;
    let pointerDownHit: HitTarget | null = null;
    let pointerDownPos = { x: 0, y: 0 };
    let lastClickTime = 0;
    let lastClickTag = '';
    let lastHoverRaycastMs = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const hit = pickHit(e.clientX, e.clientY);
      pointerDownHit = hit;
      pointerDownPos = { x: e.clientX, y: e.clientY };

      if (!hit) return;

      if (hit.kind === 'knob') {
        controls.enabled = false;
        renderer.domElement.setPointerCapture(e.pointerId);
        propsRef.current.onSelectPedal(hit.pedalId);
        const startValue = readKnobNorm(propsRef.current, hit.pedalId, hit.paramKey);
        activeDrag = { mode: 'control', hit, startY: e.clientY, startValue, moved: false };
        setHudBadge(formatControlReadout(propsRef.current, hit));
      } else if (hit.kind === 'ampKnob') {
        controls.enabled = false;
        renderer.domElement.setPointerCapture(e.pointerId);
        const startValue = readAmpKnobVal(propsRef.current, hit.channel, hit.paramKey);
        activeDrag = { mode: 'control', hit, startY: e.clientY, startValue, moved: false };
        setHudBadge(formatControlReadout(propsRef.current, hit));
      } else if (hit.kind === 'slimeDKnob') {
        controls.enabled = false;
        renderer.domElement.setPointerCapture(e.pointerId);
        const startValue = propsRef.current.slimeDParams[hit.paramKey];
        activeDrag = { mode: 'control', hit, startY: e.clientY, startValue, moved: false };
        setHudBadge(formatControlReadout(propsRef.current, hit));
      } else if (hit.kind === 'slider') {
        controls.enabled = false;
        renderer.domElement.setPointerCapture(e.pointerId);
        propsRef.current.onSelectPedal('mxr109');
        const startValue = propsRef.current.mxr109Params[hit.bandKey];
        activeDrag = { mode: 'control', hit, startY: e.clientY, startValue, moved: false };
        setHudBadge(formatControlReadout(propsRef.current, hit));
      } else if (hit.kind === 'mic') {
        controls.enabled = false;
        renderer.domElement.setPointerCapture(e.pointerId);
        activeMicRef.current = hit.micId;
        setActiveMic(hit.micId);
        activeDrag = { mode: 'mic', hit, moved: false };
        setHudBadge(`${hit.label} · Drag to position · Double-click to zoom & WASD`);
        studioRig.syncState(
          propsRef.current,
          hit.micId,
          micModeRef.current,
          roomLateralRef.current
        );
        requestRender();
      } else if (
        hit.kind === 'stomp' ||
        hit.kind === 'toggle' ||
        hit.kind === 'button' ||
        hit.kind === 'ampPower' ||
        hit.kind === 'ampChannel' ||
        hit.kind === 'slimeDToggle'
      ) {
        controls.enabled = false;
        if ('pedalId' in hit) propsRef.current.onSelectPedal(hit.pedalId);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activeDrag) {
        if (activeDrag.mode === 'mic') {
          const distPx = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
          if (distPx > 4) activeDrag.moved = true;
          if (!activeDrag.moved) return;

          updateNdc(e.clientX, e.clientY);
          raycaster.setFromCamera(ndc, camera);

          if (activeDrag.hit.micId === 'sm57' || activeDrag.hit.micId === 'lct440') {
            // Intersect front cabinet plane z = CAB_FRONT_Z + 0.5 (Cab 2 for SM57, Cab 1 for LCT 440)
            dragPlane.setFromNormalAndCoplanarPoint(
              worldFront,
              tmpWorldPos.set(0, 0, CAB_FRONT_Z + 0.5)
            );
            if (raycaster.ray.intersectPlane(dragPlane, dragIntersect)) {
              const cabX = activeDrag.hit.micId === 'sm57' ? CAB2_X : CAB1_X;
              const raw = worldToBaffleNorm(dragIntersect.x, dragIntersect.y, cabX);
              const spk = activeDrag.hit.micId === 'sm57' ? SM57_SPEAKER : LCT440_SPEAKER;
              const clamped = clampInsideSpeakerCircle(raw.posX, raw.posY, spk.x, spk.y);
              if (activeDrag.hit.micId === 'sm57') {
                propsRef.current.onChangeSm57(clamped);
                setHudBadge(
                  `SM57 (Cab 2 · V30) · ${formatAxisZone(clamped.axis)} · ${formatInches(propsRef.current.sm57Params.distance)}`
                );
              } else {
                propsRef.current.onChangeLct440(clamped);
                setHudBadge(
                  `LCT 440 (Cab 1 · Jaguar) · ${formatAxisZone(clamped.axis)} · ${formatInches(propsRef.current.lct440Params.distance)}`
                );
              }
            }
          } else {
            // Drag LCT 240 PRO across the studio floor plane y = 0 (2..24 ft deep!)
            dragPlane.setFromNormalAndCoplanarPoint(worldUp, tmpWorldPos.set(0, 0, 0));
            if (raycaster.ray.intersectPlane(dragPlane, dragIntersect)) {
              const nextDistFt = worldZToRoomDistFt(dragIntersect.z);
              const nextLat = Math.round(clamp(dragIntersect.x / 14.2, -0.95, 0.95) * 100) / 100;
              roomLateralRef.current = nextLat;
              propsRef.current.onChangeRoomMic({
                distanceFt: nextDistFt,
                posX:
                  Math.round(
                    ((nextDistFt - ROOM_MIN_DIST_FT) / (ROOM_MAX_DIST_FT - ROOM_MIN_DIST_FT)) * 1000
                  ) / 1000,
                lateral: nextLat,
              });
              setHudBadge(
                `Room LCT 240 · ${nextDistFt.toFixed(1)} ft · ${formatRoomHeight(propsRef.current.roomMicParams.posY)}`
              );
            }
          }
          return;
        }

        const dy = activeDrag.startY - e.clientY;
        if (Math.abs(dy) > 3) activeDrag.moved = true;

        if (activeDrag.hit.kind === 'ampKnob') {
          const sens = e.shiftKey ? 34 : 15;
          const nextVal = clamp(activeDrag.startValue + dy / sens, 0, 10);
          commitAmpKnobVal(propsRef.current, activeDrag.hit.channel, activeDrag.hit.paramKey, nextVal);
          setHudBadge(formatControlReadout(propsRef.current, activeDrag.hit));
        } else if (activeDrag.hit.kind === 'slimeDKnob') {
          const sens = e.shiftKey ? 340 : 135;
          const nextNorm = Math.round(clamp(activeDrag.startValue + dy / sens, 0, 1) * 100) / 100;
          propsRef.current.onChangeSlimeD({ [activeDrag.hit.paramKey]: nextNorm });
          setHudBadge(formatControlReadout(propsRef.current, activeDrag.hit));
        } else if (activeDrag.hit.kind === 'knob') {
          if (activeDrag.hit.isSelector) {
            if (Math.abs(dy) >= 24) {
              const cur = VITD_BANDS.indexOf(propsRef.current.vitaminDParams.band);
              const next = Math.max(0, Math.min(VITD_BANDS.length - 1, cur + (dy > 0 ? 1 : -1)));
              if (next !== cur) {
                propsRef.current.onEqDetentClick?.();
                propsRef.current.onChangeVitaminDParams({ band: VITD_BANDS[next] });
                setHudBadge(`${activeDrag.hit.label} · ${VITD_BANDS[next].toUpperCase()}`);
              }
              activeDrag.startY = e.clientY;
            }
          } else {
            const sens = e.shiftKey ? 360 : 135;
            const nextNorm = Math.max(0, Math.min(1, activeDrag.startValue + dy / sens));
            commitKnobNorm(propsRef.current, activeDrag.hit.pedalId, activeDrag.hit.paramKey, nextNorm);
            setHudBadge(formatControlReadout(propsRef.current, activeDrag.hit));
          }
        } else if (activeDrag.hit.kind === 'slider') {
          const sens = e.shiftKey ? 240 : 95;
          let nextDb = Math.max(-18, Math.min(18, activeDrag.startValue + (dy / sens) * 18));
          if (Math.abs(nextDb) < 0.85) {
            if (Math.abs(propsRef.current.mxr109Params[activeDrag.hit.bandKey]) >= 0.85) {
              propsRef.current.onEqDetentClick?.();
            }
            nextDb = 0;
          }
          nextDb = Math.round(nextDb * 2) / 2;
          propsRef.current.onChangeMxr109Params({ [activeDrag.hit.bandKey]: nextDb });
          const sign = nextDb > 0 ? '+' : '';
          setHudBadge(`${activeDrag.hit.label} · ${sign}${nextDb.toFixed(1)} dB`);
        }
        return;
      }

      // Throttled hover raycast for crisp cursor feedback + open slot highlights
      const now = performance.now();
      if (now - lastHoverRaycastMs < 35) return;
      lastHoverRaycastMs = now;

      const hit = pickHit(e.clientX, e.clientY);
      if (!hit) {
        renderer.domElement.style.cursor = 'grab';
        stage.clearHoveredSlot();
        setHudBadge(null);
        requestRender();
        return;
      }

      if (hit.kind === 'knob' || hit.kind === 'slider' || hit.kind === 'ampKnob' || hit.kind === 'slimeDKnob') {
        renderer.domElement.style.cursor = hit.kind === 'knob' && hit.isSelector ? 'pointer' : 'ns-resize';
        stage.clearHoveredSlot();
        setHudBadge(formatControlReadout(propsRef.current, hit));
      } else if (
        hit.kind === 'stomp' ||
        hit.kind === 'toggle' ||
        hit.kind === 'button' ||
        hit.kind === 'ampPower' ||
        hit.kind === 'ampChannel' ||
        hit.kind === 'slimeDToggle'
      ) {
        renderer.domElement.style.cursor = 'pointer';
        stage.clearHoveredSlot();
        setHudBadge(formatControlReadout(propsRef.current, hit));
      } else if (hit.kind === 'mic') {
        renderer.domElement.style.cursor = 'grab';
        stage.clearHoveredSlot();
        setHudBadge(`${hit.label} · Double-click to zoom & WASD move`);
      } else if (hit.kind === 'ampBody' || hit.kind === 'slimeDBody' || hit.kind === 'cabBody') {
        renderer.domElement.style.cursor = 'pointer';
        stage.clearHoveredSlot();
        setHudBadge(`${hit.label} · Double-click to zoom`);
      } else if (hit.kind === 'slot') {
        const target = resolveMoveTarget(propsRef.current, propsRef.current.selectedPedal, {
          row: hit.row,
          col: hit.col,
        });
        const valid = target !== null;
        renderer.domElement.style.cursor = valid ? 'pointer' : 'not-allowed';
        stage.setHoveredSlot(hit.row, hit.col, valid);
        setHudBadge(
          valid
            ? `Click to move ${PEDAL_LABELS[propsRef.current.selectedPedal]} here`
            : `Needs 2 open slots for ${PEDAL_LABELS[propsRef.current.selectedPedal]}`
        );
        requestRender();
      } else {
        renderer.domElement.style.cursor = 'pointer';
        stage.clearHoveredSlot();
        setHudBadge(`${hit.label} · Double-click to zoom`);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (renderer.domElement.hasPointerCapture(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
      controls.enabled = true;

      if (activeDrag) {
        if (activeDrag.mode === 'mic') {
          const micId = activeDrag.hit.micId;
          const wasMoved = activeDrag.moved;
          activeDrag = null;
          pointerDownHit = null;
          if (!wasMoved) {
            const now = performance.now();
            const tag = `mic:${micId}`;
            if (lastClickTag === tag && now - lastClickTime < 360) {
              propsRef.current.onCameraPresetChange?.('mic');
              enterMicMode(micId);
              lastClickTag = '';
            } else {
              lastClickTag = tag;
              lastClickTime = now;
            }
          }
          return;
        }
        if (activeDrag.hit.kind === 'knob' && activeDrag.hit.isSelector && !activeDrag.moved) {
          const cur = VITD_BANDS.indexOf(propsRef.current.vitaminDParams.band);
          const next = (cur + 1) % VITD_BANDS.length;
          propsRef.current.onEqDetentClick?.();
          propsRef.current.onChangeVitaminDParams({ band: VITD_BANDS[next] });
          setHudBadge(`${activeDrag.hit.label} · ${VITD_BANDS[next].toUpperCase()}`);
        }
        activeDrag = null;
        pointerDownHit = null;
        return;
      }

      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      const hit = pointerDownHit;
      pointerDownHit = null;
      if (!hit || dist > 7) return;

      const curProps = propsRef.current;

      if (hit.kind === 'ampPower') {
        curProps.onEqDetentClick?.();
        curProps.onChangeAmp({ ...curProps.ampParams, powerOn: !curProps.ampParams.powerOn });
      } else if (hit.kind === 'ampChannel') {
        curProps.onEqDetentClick?.();
        curProps.onChangeAmp({
          ...curProps.ampParams,
          activeChannel: curProps.ampParams.activeChannel === 1 ? 2 : 1,
        });
      } else if (hit.kind === 'slimeDToggle') {
        curProps.onEqDetentClick?.();
        const sd = curProps.slimeDParams;
        if (hit.toggleKey === 'powerOn') curProps.onChangeSlimeD({ powerOn: !sd.powerOn });
        else if (hit.toggleKey === 'mode') curProps.onChangeSlimeD({ mode: sd.mode === 'flanger' ? 'doubler' : 'flanger' });
        else if (hit.toggleKey === 'invert') curProps.onChangeSlimeD({ invert: !sd.invert });
        else if (hit.toggleKey === 'waveform') curProps.onChangeSlimeD({ waveform: sd.waveform === 'sine' ? 'triangle' : 'sine' });
        else if (hit.toggleKey === 'bypassed') curProps.onChangeSlimeD({ bypassed: !sd.bypassed });
        else if (hit.toggleKey === 'powerAmpOn') curProps.onChangeSlimeD({ powerAmpOn: !sd.powerAmpOn });
      } else if (hit.kind === 'stomp') {
        const handle = pedalHandles[hit.pedalId];
        const swKey = hit.switchId ?? 'bypass';
        handle.stompHandles[swKey]?.triggerPress();
        if (hit.pedalId === 'phdoom' && swKey === 'mode') {
          curProps.onEqDetentClick?.();
          curProps.onTogglePhDoomMode();
        } else {
          togglePedalBypass(curProps, hit.pedalId);
        }
        requestRender();
      } else if (hit.kind === 'toggle') {
        curProps.onEqDetentClick?.();
        if (hit.pedalId === 'phdoom') {
          if (hit.toggleKey === 'scaleMode') {
            curProps.onChangePhDoomParams({
              scaleMode: curProps.phDoomParams.scaleMode === 'natural' ? 'harmonic' : 'natural',
            });
          } else if (hit.toggleKey === 'keyQuality') {
            curProps.onChangePhDoomParams({
              keyQuality: curProps.phDoomParams.keyQuality === 'major' ? 'minor' : 'major',
            });
          } else if (hit.toggleKey === 'voicing') {
            curProps.onChangePhDoomParams({
              voicing: curProps.phDoomParams.voicing === '+3rd' ? '-6th' : '+3rd',
            });
          }
        } else if (hit.pedalId === 'vitamind') {
          if (hit.toggleKey === 'response') {
            curProps.onChangeVitaminDParams({
              response: curProps.vitaminDParams.response === 'fast' ? 'slow' : 'fast',
            });
          } else if (hit.toggleKey === 'range') {
            curProps.onChangeVitaminDParams({
              range: curProps.vitaminDParams.range === 'lo' ? 'hi' : 'lo',
            });
          } else if (hit.toggleKey === 'boost') {
            curProps.onChangeVitaminDParams({ boost: !curProps.vitaminDParams.boost });
          } else if (hit.toggleKey === 'direction') {
            curProps.onChangeVitaminDParams({
              direction: curProps.vitaminDParams.direction === 'up' ? 'down' : 'up',
            });
          }
        }
      } else if (hit.kind === 'button') {
        curProps.onEqDetentClick?.();
        if (hit.pedalId === 'phdoom' && hit.keyRoot) {
          curProps.onChangePhDoomParams({ keyRoot: hit.keyRoot });
        } else if (hit.pedalId === 'cmoney') {
          if (hit.buttonKey === 'mute') {
            curProps.onChangeCMoneyParams({ muted: !curProps.cmoneyParams.muted });
          } else if (hit.buttonKey === 'cal') {
            const refs = [440, 432, 442, 435];
            const idx = refs.indexOf(curProps.cmoneyParams.referenceHz);
            const nextHz = refs[(idx + 1) % refs.length];
            curProps.onChangeCMoneyParams({ referenceHz: nextHz });
            setHudBadge(`CMoney A4 = ${nextHz} Hz`);
          }
        }
      } else if (hit.kind === 'pedal') {
        curProps.onSelectPedal(hit.pedalId);
        const now = performance.now();
        const tag = `pedal:${hit.pedalId}`;
        if (lastClickTag === tag && now - lastClickTime < 360) {
          if (micModeRef.current) {
            micModeRef.current = false;
            setMicModeActive(false);
          }
          slimeDFocusedRef.current = false;
          setSlimeDFocused(false);
          curProps.onCameraPresetChange?.('focus');
          setCameraPreset('focus', hit.pedalId);
          lastClickTag = '';
        } else {
          lastClickTag = tag;
          lastClickTime = now;
        }
      } else if (hit.kind === 'ampBody') {
        const now = performance.now();
        if (lastClickTag === 'ampBody' && now - lastClickTime < 360) {
          if (micModeRef.current) {
            micModeRef.current = false;
            setMicModeActive(false);
          }
          slimeDFocusedRef.current = false;
          setSlimeDFocused(false);
          curProps.onCameraPresetChange?.('amp');
          setCameraPreset('amp');
          lastClickTag = '';
        } else {
          lastClickTag = 'ampBody';
          lastClickTime = now;
        }
      } else if (hit.kind === 'slimeDBody') {
        const now = performance.now();
        if (lastClickTag === 'slimeDBody' && now - lastClickTime < 360) {
          if (micModeRef.current) {
            micModeRef.current = false;
            setMicModeActive(false);
          }
          slimeDFocusedRef.current = true;
          setSlimeDFocused(true);
          setSlimeDRearView(false);
          curProps.onCameraPresetChange?.('slimed');
          focusSlimeD(false);
          lastClickTag = '';
        } else {
          lastClickTag = 'slimeDBody';
          lastClickTime = now;
        }
      } else if (hit.kind === 'cabBody') {
        const now = performance.now();
        const tag = `cabBody:${hit.cabIndex}`;
        if (lastClickTag === tag && now - lastClickTime < 360) {
          slimeDFocusedRef.current = false;
          setSlimeDFocused(false);
          curProps.onCameraPresetChange?.(hit.cabIndex === 2 ? 'cab2' : 'cab');
          focusCabinet(hit.cabIndex);
          lastClickTag = '';
        } else {
          lastClickTag = tag;
          lastClickTime = now;
        }
      } else if (hit.kind === 'slot') {
        const target = resolveMoveTarget(curProps, curProps.selectedPedal, {
          row: hit.row,
          col: hit.col,
        });
        if (target) {
          curProps.onEqDetentClick?.();
          curProps.onMovePedal(curProps.selectedPedal, target);
          stage.clearHoveredSlot();
        }
      }
    };

    const onDoubleClick = (e: MouseEvent) => {
      const hit = pickHit(e.clientX, e.clientY);
      if (!hit) return;
      if (hit.kind === 'knob' && !hit.isSelector) {
        commitKnobNorm(propsRef.current, hit.pedalId, hit.paramKey, hit.defaultNorm);
        setHudBadge(formatControlReadout(propsRef.current, hit));
      } else if (hit.kind === 'ampKnob') {
        commitAmpKnobVal(propsRef.current, hit.channel, hit.paramKey, hit.defaultVal);
        setHudBadge(formatControlReadout(propsRef.current, hit));
      } else if (hit.kind === 'slimeDKnob') {
        propsRef.current.onChangeSlimeD({ [hit.paramKey]: hit.defaultNorm });
        setHudBadge(formatControlReadout(propsRef.current, hit));
      } else if (hit.kind === 'slider') {
        propsRef.current.onEqDetentClick?.();
        propsRef.current.onChangeMxr109Params({ [hit.bandKey]: 0 });
        setHudBadge(`${hit.label} · 0.0 dB`);
      }
    };

    const onWheel = (e: WheelEvent) => {
      const hit = pickHit(e.clientX, e.clientY);
      if (!hit) return;

      // Wheel over an active mic adjusts grille/room distance smoothly
      if (hit.kind === 'mic') {
        e.preventDefault();
        e.stopPropagation();
        if (hit.micId === 'sm57' || hit.micId === 'lct440') {
          const step = e.shiftKey ? 0.02 : 0.06;
          const delta = e.deltaY < 0 ? -step : step;
          if (hit.micId === 'sm57') {
            const nextD = clamp(propsRef.current.sm57Params.distance + delta, 0, 1);
            propsRef.current.onChangeSm57({ distance: Math.round(nextD * 100) / 100 });
            setHudBadge(`SM57 (Cab 2) Distance · ${formatInches(nextD)}`);
          } else {
            const nextD = clamp(propsRef.current.lct440Params.distance + delta, 0, 1);
            propsRef.current.onChangeLct440({ distance: Math.round(nextD * 100) / 100 });
            setHudBadge(`LCT 440 (Cab 1) Distance · ${formatInches(nextD)}`);
          }
        } else {
          const stepFt = e.shiftKey ? 0.5 : 1.5;
          const deltaFt = e.deltaY < 0 ? -stepFt : stepFt;
          const nextDistFt =
            Math.round(
              clamp(propsRef.current.roomMicParams.distanceFt + deltaFt, ROOM_MIN_DIST_FT, ROOM_MAX_DIST_FT) * 10
            ) / 10;
          propsRef.current.onChangeRoomMic({
            distanceFt: nextDistFt,
            posX:
              Math.round(
                ((nextDistFt - ROOM_MIN_DIST_FT) / (ROOM_MAX_DIST_FT - ROOM_MIN_DIST_FT)) * 1000
              ) / 1000,
          });
          setHudBadge(`Room LCT 240 Distance · ${nextDistFt.toFixed(1)} ft`);
        }
        return;
      }

      if (hit.kind !== 'knob' && hit.kind !== 'slider' && hit.kind !== 'ampKnob' && hit.kind !== 'slimeDKnob') return;
      e.preventDefault();
      e.stopPropagation();

      if (hit.kind === 'ampKnob') {
        const cur = readAmpKnobVal(propsRef.current, hit.channel, hit.paramKey);
        const step = e.shiftKey ? 0.1 : 0.4;
        commitAmpKnobVal(propsRef.current, hit.channel, hit.paramKey, cur + (e.deltaY < 0 ? step : -step));
        setHudBadge(formatControlReadout(propsRef.current, hit));
      } else if (hit.kind === 'slimeDKnob') {
        const cur = propsRef.current.slimeDParams[hit.paramKey];
        const step = e.shiftKey ? 0.015 : 0.05;
        const nextNorm = Math.round(clamp(cur + (e.deltaY < 0 ? step : -step), 0, 1) * 100) / 100;
        propsRef.current.onChangeSlimeD({ [hit.paramKey]: nextNorm });
        setHudBadge(formatControlReadout(propsRef.current, hit));
      } else if (hit.kind === 'knob') {
        if (hit.isSelector) {
          const cur = VITD_BANDS.indexOf(propsRef.current.vitaminDParams.band);
          const next = Math.max(0, Math.min(VITD_BANDS.length - 1, cur + (e.deltaY < 0 ? 1 : -1)));
          if (next !== cur) {
            propsRef.current.onEqDetentClick?.();
            propsRef.current.onChangeVitaminDParams({ band: VITD_BANDS[next] });
            setHudBadge(`${hit.label} · ${VITD_BANDS[next].toUpperCase()}`);
          }
        } else {
          const cur = readKnobNorm(propsRef.current, hit.pedalId, hit.paramKey);
          const step = e.shiftKey ? 0.015 : 0.05;
          commitKnobNorm(propsRef.current, hit.pedalId, hit.paramKey, cur + (e.deltaY < 0 ? step : -step));
          setHudBadge(formatControlReadout(propsRef.current, hit));
        }
      } else if (hit.kind === 'slider') {
        const cur = propsRef.current.mxr109Params[hit.bandKey];
        const step = e.shiftKey ? 0.5 : 1.5;
        const nextDb = Math.max(-18, Math.min(18, Math.round((cur + (e.deltaY < 0 ? step : -step)) * 2) / 2));
        propsRef.current.onChangeMxr109Params({ [hit.bandKey]: nextDb });
        const sign = nextDb > 0 ? '+' : '';
        setHudBadge(`${hit.label} · ${sign}${nextDb.toFixed(1)} dB`);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('dblclick', onDoubleClick);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    // Responsive ResizeObserver (keeps native HiDPI pixel ratio crisp if moved across displays)
    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = Math.max(container.clientWidth, 240);
      const h = Math.max(container.clientHeight, 200);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    // Zero-GC animation tick (runs when damping, camera glides, stomp springs, or WASD keys are active)
    function scheduleTick() {
      if (!disposed && !rafId) {
        rafId = requestAnimationFrame(tick);
      }
    }

    function tick(now: number) {
      rafId = 0;
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      let keepRunning = false;

      // Process WASD + Q/E real-time game controls
      const moveW = keysDown.has('KeyW') || keysDown.has('ArrowUp');
      const moveS = keysDown.has('KeyS') || keysDown.has('ArrowDown');
      const moveA = keysDown.has('KeyA') || keysDown.has('ArrowLeft');
      const moveD = keysDown.has('KeyD') || keysDown.has('ArrowRight');
      const moveQ = keysDown.has('KeyQ');
      const moveE = keysDown.has('KeyE');
      const fine = keysDown.has('Shift');

      if (moveW || moveS || moveA || moveD || moveQ || moveE) {
        keepRunning = true;
        const curProps = propsRef.current;

        if (micModeRef.current) {
          const m = activeMicRef.current;
          const mult = fine ? 0.32 : 1.0;

          if (m === 'sm57' || m === 'lct440') {
            const micP = m === 'sm57' ? curProps.sm57Params : curProps.lct440Params;
            const spk = m === 'sm57' ? SM57_SPEAKER : LCT440_SPEAKER;
            const xySpeed = 0.24 * mult;
            const dSpeed = 0.65 * mult;

            const dx = (Number(moveD) - Number(moveA)) * xySpeed * dt;
            const dy = (Number(moveS) - Number(moveW)) * xySpeed * dt; // W = up (-posY), S = down (+posY)
            const dd = (Number(moveQ) - Number(moveE)) * dSpeed * dt; // Q = pull back (+dist), E = closer (-dist)

            const clamped = clampInsideSpeakerCircle(micP.posX + dx, micP.posY + dy, spk.x, spk.y);
            const nextDist = Math.round(clamp(micP.distance + dd, 0, 1) * 1000) / 1000;

            if (m === 'sm57') {
              curProps.onChangeSm57({ ...clamped, distance: nextDist });
            } else {
              curProps.onChangeLct440({ ...clamped, distance: nextDist });
            }
          } else {
            // Room Mic LCT 240 PRO: W/S = closer/further (2..24 ft), A/D = lateral (-1..+1), Q/E = stand height down/up
            const distSpeed = 6.8 * mult;
            const latSpeed = 0.85 * mult;
            const hSpeed = 0.55 * mult;

            const nextDistFt =
              Math.round(
                clamp(
                  curProps.roomMicParams.distanceFt + (Number(moveS) - Number(moveW)) * distSpeed * dt,
                  ROOM_MIN_DIST_FT,
                  ROOM_MAX_DIST_FT
                ) * 10
              ) / 10;
            const nextLat =
              Math.round(
                clamp(roomLateralRef.current + (Number(moveD) - Number(moveA)) * latSpeed * dt, -0.95, 0.95) *
                  100
              ) / 100;
            const nextPosY =
              Math.round(
                clamp((curProps.roomMicParams.posY ?? 0.52) + (Number(moveQ) - Number(moveE)) * hSpeed * dt, 0.15, 0.85) *
                  1000
              ) / 1000;

            roomLateralRef.current = nextLat;
            const nextRoom = {
              ...curProps.roomMicParams,
              distanceFt: nextDistFt,
              posX:
                Math.round(
                  ((nextDistFt - ROOM_MIN_DIST_FT) / (ROOM_MAX_DIST_FT - ROOM_MIN_DIST_FT)) * 1000
                ) / 1000,
              posY: nextPosY,
              lateral: nextLat,
            };
            curProps.onChangeRoomMic({
              distanceFt: nextRoom.distanceFt,
              posX: nextRoom.posX,
              posY: nextRoom.posY,
              lateral: nextRoom.lateral,
            });
            // Immediately sync 3D stand and smoothly track camera with LCT 240 as it backs deep into the live room
            studioRig.syncState(
              { ...curProps, roomMicParams: nextRoom },
              'lct240',
              true,
              nextLat
            );
            frameMicCamera('lct240');
          }
        } else {
          // Free Studio Walk-Around Mode (WASD moves camera + orbit target smoothly across the studio!)
          const speed = (fine ? 3.2 : 7.8) * dt;
          camera.getWorldDirection(tmpForward);
          tmpForward.y = 0;
          if (tmpForward.lengthSq() > 1e-4) tmpForward.normalize();
          else tmpForward.set(0, 0, -1);

          tmpRight.crossVectors(tmpForward, worldUp).normalize();
          tmpMove.set(0, 0, 0);

          if (moveW) tmpMove.addScaledVector(tmpForward, speed);
          if (moveS) tmpMove.addScaledVector(tmpForward, -speed);
          if (moveD) tmpMove.addScaledVector(tmpRight, speed);
          if (moveA) tmpMove.addScaledVector(tmpRight, -speed);
          if (moveE) tmpMove.y += speed * 0.72;
          if (moveQ) tmpMove.y -= speed * 0.72;

          camera.position.add(tmpMove);
          controls.target.add(tmpMove);

          // Keep camera comfortably inside the widened opposite-side acoustic studio walls
          camera.position.x = clamp(camera.position.x, -23.0, 23.0);
          camera.position.y = clamp(camera.position.y, 1.4, 14.2);
          camera.position.z = clamp(camera.position.z, -2.5, 36.0);
          controls.target.x = clamp(controls.target.x, -19.0, 19.0);
          controls.target.y = clamp(controls.target.y, 0.2, 12.5);
          controls.target.z = clamp(controls.target.z, -8.5, 18.0);
        }
      }

      if (camTransitionActive) {
        const lambda = isSoftwareGl ? 14 : 7.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, camGoalPos.x, lambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, camGoalPos.y, lambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, camGoalPos.z, lambda, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, camGoalTarget.x, lambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, camGoalTarget.y, lambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, camGoalTarget.z, lambda, dt);

        const posErr = camera.position.distanceTo(camGoalPos);
        const tgtErr = controls.target.distanceTo(camGoalTarget);
        if (posErr < 0.015 && tgtErr < 0.015) {
          camera.position.copy(camGoalPos);
          controls.target.copy(camGoalTarget);
          camTransitionActive = false;
        } else {
          keepRunning = true;
        }
      }

      if (controls.update()) {
        keepRunning = true;
      }

      for (const id of Object.keys(pedalHandles) as PedalId[]) {
        if (pedalHandles[id].tick(dt)) {
          keepRunning = true;
        }
      }

      drawFrame();

      if (keepRunning && !fencePending) {
        rafId = requestAnimationFrame(tick);
      } else if (keepRunning && fencePending) {
        renderScheduled = true;
      }
    }

    sceneApiRef.current = {
      syncFromProps,
      setCameraPreset,
      focusCabinet,
      focusSlimeD,
      enterMicMode,
      exitMicMode,
      requestRender,
    };

    // Pre-warm WebGL shaders on dedicated GPUs for stutter-free interaction in .exe, then sync & render
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    syncFromProps(propsRef.current);

    return () => {
      disposed = true;
      sceneApiRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('dblclick', onDoubleClick);
      renderer.domElement.removeEventListener('wheel', onWheel);
      controls.dispose();
      cables.dispose();
      stage.dispose();
      studioRig.dispose();
      for (const id of Object.keys(pedalHandles) as PedalId[]) {
        pedalHandles[id].dispose();
      }
      shared.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Derived active microphone readout for the clean Mic Zoom HUD
  const activeMicEnabled =
    activeMic === 'sm57'
      ? props.sm57Params.enabled
      : activeMic === 'lct440'
        ? props.lct440Params.enabled
        : props.roomMicParams.enabled;

  const activeMicLevel =
    activeMic === 'sm57'
      ? props.sm57Params.level
      : activeMic === 'lct440'
        ? props.lct440Params.level
        : props.roomMicParams.mix;

  const activeMicAccent =
    activeMic === 'sm57'
      ? 'text-emerald-300 border-emerald-400/50'
      : activeMic === 'lct440'
        ? 'text-amber-300 border-amber-400/50'
        : 'text-sky-300 border-sky-400/50';

  const activeMicReadout =
    activeMic === 'sm57'
      ? `${formatAxisZone(props.sm57Params.axis)} · ${formatInches(props.sm57Params.distance)}`
      : activeMic === 'lct440'
        ? `${formatAxisZone(props.lct440Params.axis)} · ${formatInches(props.lct440Params.distance)}`
        : `${props.roomMicParams.distanceFt.toFixed(1)} ft · ${formatRoomHeight(props.roomMicParams.posY)}`;

  const handleToggleActiveMic = () => {
    if (activeMic === 'sm57') props.onChangeSm57({ enabled: !props.sm57Params.enabled });
    else if (activeMic === 'lct440') props.onChangeLct440({ enabled: !props.lct440Params.enabled });
    else props.onChangeRoomMic({ enabled: !props.roomMicParams.enabled });
  };

  const handleChangeActiveMicLevel = (val: number) => {
    const v = Math.round(clamp(val, 0, 1) * 100) / 100;
    if (activeMic === 'sm57') props.onChangeSm57({ level: v });
    else if (activeMic === 'lct440') props.onChangeLct440({ level: v });
    else props.onChangeRoomMic({ mix: v });
  };

  const handleRoomDistanceSlider = (distFt: number) => {
    const nextDistFt = Math.round(clamp(distFt, ROOM_MIN_DIST_FT, ROOM_MAX_DIST_FT) * 10) / 10;
    props.onChangeRoomMic({
      distanceFt: nextDistFt,
      posX:
        Math.round(
          ((nextDistFt - ROOM_MIN_DIST_FT) / (ROOM_MAX_DIST_FT - ROOM_MIN_DIST_FT)) * 1000
        ) / 1000,
    });
  };

  const handleCenterRoomBlend = () => {
    const nextDistFt = Math.max(16, Math.round(props.roomMicParams.distanceFt * 10) / 10);
    roomLateralRef.current = 0;
    props.onChangeRoomMic({
      distanceFt: nextDistFt,
      posX:
        Math.round(
          ((nextDistFt - ROOM_MIN_DIST_FT) / (ROOM_MAX_DIST_FT - ROOM_MIN_DIST_FT)) * 1000
        ) / 1000,
      lateral: 0,
    });
  };

  const cab1Pan = clamp(props.lct440Params.pan ?? 0, -1, 1);
  const cab2Pan = clamp(props.sm57Params.pan ?? 0, -1, 1);

  const renderPanRow = (
    panVal: number,
    onSetPan: (next: number) => void,
    accentCls: string
  ) => (
    <div className="mt-1 flex items-center gap-1.5">
      <span className="w-7 text-[9px] font-semibold tracking-wider text-zinc-500">PAN</span>
      <div className="flex items-center gap-0.5">
        {(
          [
            { label: 'L', val: -1 },
            { label: 'C', val: 0 },
            { label: 'R', val: 1 },
          ] as const
        ).map((preset) => {
          const isActive = Math.abs(panVal - preset.val) < 0.05;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => onSetPan(preset.val)}
              className={`cursor-pointer rounded border px-1.5 py-0.5 text-[9px] font-bold transition-colors ${
                isActive
                  ? accentCls
                  : 'border-zinc-800 bg-zinc-950/90 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
      <input
        type="range"
        min={-1}
        max={1}
        step={0.05}
        value={panVal}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          onSetPan(Math.abs(v) < 0.06 ? 0 : Math.round(v * 20) / 20);
        }}
        className="h-1 flex-1 cursor-pointer accent-zinc-300"
        aria-label="Cabinet stereo pan"
      />
      <span className="w-7 text-right text-[9.5px] tabular-nums text-zinc-300">
        {formatPanLabel(panVal)}
      </span>
    </div>
  );

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05070b] select-none">
      {/* Unobstructed Full-Viewport 3D Recording Studio */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Always-Accessible Collapsible 3-Mic Volume & Twin-Cab Stereo Pan Console (Top-Left) */}
      <div className="absolute top-3 left-3 z-20 w-[264px] rounded-md border border-zinc-700/85 bg-[#090d14]/92 font-mono text-[10.5px] text-zinc-100 shadow-[0_14px_34px_rgba(0,0,0,0.88)] backdrop-blur-sm">
        <div className="flex items-center justify-between border-b border-zinc-800/90 px-2.5 py-1.5">
          <button
            type="button"
            onClick={() => setMixerOpen((v) => !v)}
            className="flex cursor-pointer items-center gap-1.5 text-[10px] font-bold tracking-wider text-zinc-200 hover:text-white"
          >
            <span className="text-zinc-400">{mixerOpen ? '▾' : '▸'}</span>
            <span>MIC &amp; CAB MIXER</span>
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                props.onChangeLct440({ pan: -1 });
                props.onChangeSm57({ pan: 1 });
              }}
              title="Hard Pan Cab 1 Left & Cab 2 Right"
              className="cursor-pointer rounded border border-zinc-700/80 bg-zinc-900/90 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-300 transition-colors hover:border-cyan-400/70 hover:text-white"
            >
              L/R
            </button>
            <button
              type="button"
              onClick={() => {
                props.onChangeLct440({ pan: 0 });
                props.onChangeSm57({ pan: 0 });
              }}
              title="Center Both Cabinets"
              className="cursor-pointer rounded border border-zinc-700/80 bg-zinc-900/90 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-300 transition-colors hover:border-cyan-400/70 hover:text-white"
            >
              CTR
            </button>
          </div>
        </div>

        {mixerOpen && (
          <div className="divide-y divide-zinc-800/80 px-2.5 py-1.5">
            {/* CAB 1 · THE SILENCER · LEWITT LCT 440 */}
            <div className="py-1.5 first:pt-0.5">
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => sceneApiRef.current?.enterMicMode('lct440')}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-left font-bold text-amber-300 hover:text-amber-200"
                  title="Zoom & WASD move LCT 440 (Cab 1 · The Silencer)"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  <span>CAB 1 · LCT 440</span>
                </button>
                <button
                  type="button"
                  onClick={() => props.onChangeLct440({ enabled: !props.lct440Params.enabled })}
                  className={`cursor-pointer rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                    props.lct440Params.enabled
                      ? 'border-amber-500/50 bg-amber-950/60 text-amber-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                  }`}
                >
                  {props.lct440Params.enabled ? 'ON' : 'MUTE'}
                </button>
              </div>
              <label className="mt-1 flex items-center gap-1.5">
                <span className="w-7 text-[9px] font-semibold text-zinc-500">VOL</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={props.lct440Params.level}
                  onChange={(e) =>
                    props.onChangeLct440({
                      level: Math.round(clamp(parseFloat(e.target.value), 0, 1) * 100) / 100,
                    })
                  }
                  className="h-1.5 flex-1 cursor-pointer accent-amber-400"
                />
                <span className="w-7 text-right text-[9.5px] tabular-nums text-amber-200">
                  {Math.round(props.lct440Params.level * 100)}%
                </span>
              </label>
              {renderPanRow(
                cab1Pan,
                (pan) => props.onChangeLct440({ pan }),
                'border-amber-400/70 bg-amber-950/70 text-amber-200'
              )}
            </div>

            {/* CAB 2 · SLIMED 40W · SHURE SM57 */}
            <div className="py-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => sceneApiRef.current?.enterMicMode('sm57')}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-left font-bold text-emerald-300 hover:text-emerald-200"
                  title="Zoom & WASD move SM57 (Cab 2 · SlimeD)"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  <span>CAB 2 · SM57</span>
                </button>
                <button
                  type="button"
                  onClick={() => props.onChangeSm57({ enabled: !props.sm57Params.enabled })}
                  className={`cursor-pointer rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                    props.sm57Params.enabled
                      ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                  }`}
                >
                  {props.sm57Params.enabled ? 'ON' : 'MUTE'}
                </button>
              </div>
              <label className="mt-1 flex items-center gap-1.5">
                <span className="w-7 text-[9px] font-semibold text-zinc-500">VOL</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={props.sm57Params.level}
                  onChange={(e) =>
                    props.onChangeSm57({
                      level: Math.round(clamp(parseFloat(e.target.value), 0, 1) * 100) / 100,
                    })
                  }
                  className="h-1.5 flex-1 cursor-pointer accent-emerald-400"
                />
                <span className="w-7 text-right text-[9.5px] tabular-nums text-emerald-200">
                  {Math.round(props.sm57Params.level * 100)}%
                </span>
              </label>
              {renderPanRow(
                cab2Pan,
                (pan) => props.onChangeSm57({ pan }),
                'border-emerald-400/70 bg-emerald-950/70 text-emerald-200'
              )}
            </div>

            {/* ROOM · BOTH CABS · LEWITT LCT 240 */}
            <div className="pt-1.5 pb-0.5">
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => sceneApiRef.current?.enterMicMode('lct240')}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-left font-bold text-sky-300 hover:text-sky-200"
                  title="Zoom & WASD move Room LCT 240 (2..24 ft)"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                  <span>ROOM · LCT 240</span>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleCenterRoomBlend}
                    title="Center LCT 240 back in the room to blend both cabs evenly"
                    className="cursor-pointer rounded border border-sky-500/40 bg-zinc-900 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300 hover:border-sky-400 hover:bg-sky-950/60"
                  >
                    CTR
                  </button>
                  <button
                    type="button"
                    onClick={() => props.onChangeRoomMic({ enabled: !props.roomMicParams.enabled })}
                    className={`cursor-pointer rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                      props.roomMicParams.enabled
                        ? 'border-sky-500/50 bg-sky-950/60 text-sky-300'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                    }`}
                  >
                    {props.roomMicParams.enabled ? 'ON' : 'MUTE'}
                  </button>
                </div>
              </div>
              <label className="mt-1 flex items-center gap-1.5">
                <span className="w-7 text-[9px] font-semibold text-zinc-500">VOL</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={props.roomMicParams.mix}
                  onChange={(e) =>
                    props.onChangeRoomMic({
                      mix: Math.round(clamp(parseFloat(e.target.value), 0, 1) * 100) / 100,
                    })
                  }
                  className="h-1.5 flex-1 cursor-pointer accent-sky-400"
                />
                <span className="w-7 text-right text-[9.5px] tabular-nums text-sky-200">
                  {Math.round(props.roomMicParams.mix * 100)}%
                </span>
              </label>
              <label className="mt-1 flex items-center gap-1.5">
                <span className="w-7 text-[9px] font-semibold text-zinc-500">DIST</span>
                <input
                  type="range"
                  min={ROOM_MIN_DIST_FT}
                  max={ROOM_MAX_DIST_FT}
                  step={0.5}
                  value={clamp(props.roomMicParams.distanceFt, ROOM_MIN_DIST_FT, ROOM_MAX_DIST_FT)}
                  onChange={(e) => handleRoomDistanceSlider(parseFloat(e.target.value))}
                  className="h-1.5 flex-1 cursor-pointer accent-sky-300"
                />
                <span className="w-9 text-right text-[9.5px] tabular-nums text-sky-200">
                  {props.roomMicParams.distanceFt.toFixed(1)}ft
                </span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Live Hover / Drag Value Pill */}
      {hudBadge && (
        <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded border border-zinc-700/90 bg-[#0b0f17]/95 px-3 py-1 font-mono text-[11px] font-semibold tracking-wider text-zinc-100 shadow-[0_6px_18px_rgba(0,0,0,0.85)]">
          {hudBadge}
        </div>
      )}

      {/* SlimeD Focused Quick Bar (Appears only when zoomed into SlimeD on Cabinet 2) */}
      {slimeDFocused && !micModeActive && (
        <div className="absolute bottom-4 left-1/2 z-20 flex max-w-[94vw] -translate-x-1/2 flex-wrap items-center justify-center gap-2.5 rounded-md border border-lime-500/45 bg-[#080d0a]/95 px-3.5 py-2 font-mono text-[11px] text-zinc-100 shadow-[0_14px_34px_rgba(0,0,0,0.92)]">
          <span className="font-bold tracking-wider text-lime-400">SlimeD · CAB 2 (40W)</span>
          <div className="h-4 w-px bg-zinc-700/80" />

          <button
            type="button"
            onClick={() => {
              const nextRear = !slimeDRearView;
              setSlimeDRearView(nextRear);
              sceneApiRef.current?.focusSlimeD(nextRear);
            }}
            className="cursor-pointer rounded border border-lime-500/40 bg-zinc-900 px-2.5 py-1 text-[10px] font-semibold text-lime-300 transition-colors hover:border-lime-400 hover:bg-lime-950/60"
          >
            {slimeDRearView ? 'Front Panel' : 'Rear 40W Amp'}
          </button>

          <button
            type="button"
            onClick={() => {
              props.onEqDetentClick?.();
              props.onChangeSlimeD({ bypassed: !props.slimeDParams.bypassed });
            }}
            className={`cursor-pointer rounded border px-2 py-0.5 text-[10px] font-bold uppercase transition-colors ${
              props.slimeDParams.powerOn && !props.slimeDParams.bypassed
                ? 'border-lime-400/70 bg-lime-950/80 text-lime-300'
                : 'border-zinc-700 bg-zinc-950 text-zinc-400'
            }`}
          >
            FX: {props.slimeDParams.bypassed ? 'BYPASS' : props.slimeDParams.mode.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={() => {
              props.onEqDetentClick?.();
              props.onChangeSlimeD({ powerAmpOn: !props.slimeDParams.powerAmpOn });
            }}
            className={`cursor-pointer rounded border px-2 py-0.5 text-[10px] font-bold uppercase transition-colors ${
              props.slimeDParams.powerOn && props.slimeDParams.powerAmpOn
                ? 'border-emerald-400/70 bg-emerald-950/80 text-emerald-300'
                : 'border-zinc-700 bg-zinc-950 text-zinc-500'
            }`}
          >
            40W AMP: {props.slimeDParams.powerAmpOn ? 'ON' : 'OFF'}
          </button>

          <label className="flex items-center gap-1.5 text-[10px] text-zinc-400">
            <span>40W LVL</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={props.slimeDParams.powerAmpLevel}
              onChange={(e) =>
                props.onChangeSlimeD({ powerAmpLevel: Math.round(parseFloat(e.target.value) * 100) / 100 })
              }
              className="h-1.5 w-20 cursor-pointer accent-lime-400"
            />
            <span className="w-7 text-right tabular-nums text-lime-200">
              {Math.round(props.slimeDParams.powerAmpLevel * 100)}%
            </span>
          </label>

          <button
            type="button"
            onClick={() => sceneApiRef.current?.exitMicMode()}
            className="cursor-pointer rounded border border-zinc-600 bg-zinc-900 px-2.5 py-1 text-[10px] font-semibold text-zinc-200 transition-colors hover:border-lime-400 hover:text-white"
          >
            ESC Rig
          </button>
        </div>
      )}

      {/* Game-Style Microphone Control HUD (Only appears when zoomed into a Microphone) */}
      {micModeActive && (
        <div className="absolute bottom-4 left-1/2 z-20 flex max-w-[94vw] -translate-x-1/2 flex-wrap items-center justify-center gap-2.5 rounded-md border border-zinc-700/90 bg-[#0a0e16]/95 px-3.5 py-2 font-mono text-[11px] text-zinc-100 shadow-[0_14px_34px_rgba(0,0,0,0.92)]">
          {/* Mic Switcher [1] [2] [3] */}
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'sm57', key: '1', label: 'SM57 · Cab 2', dot: 'bg-emerald-400' },
                { id: 'lct440', key: '2', label: 'LCT 440 · Cab 1', dot: 'bg-amber-400' },
                { id: 'lct240', key: '3', label: 'Room', dot: 'bg-sky-400' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => sceneApiRef.current?.enterMicMode(m.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                  activeMic === m.id
                    ? 'bg-zinc-800 text-white ring-1 ring-zinc-500'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />
                <span className="text-zinc-500">[{m.key}]</span>
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          <div className="h-4 w-px bg-zinc-700/80" />

          {/* Active Mic Status + Telemetry */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleActiveMic}
              className={`cursor-pointer rounded border px-2 py-0.5 text-[10px] font-bold uppercase transition-colors ${
                activeMicEnabled
                  ? `${activeMicAccent} bg-zinc-900`
                  : 'border-zinc-700 bg-zinc-950 text-zinc-500'
              }`}
              title="Toggle microphone power (M)"
            >
              {activeMicEnabled ? 'ON' : 'MUTED'}
            </button>
            <span className="text-zinc-200 whitespace-nowrap" title={MIC_LABELS[activeMic]}>
              {activeMicReadout}
            </span>
          </div>

          {/* Volume Fader */}
          <label className="flex items-center gap-1.5 text-[10px] text-zinc-400">
            <span>VOL</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={activeMicLevel}
              onChange={(e) => handleChangeActiveMicLevel(parseFloat(e.target.value))}
              className="h-1.5 w-20 cursor-pointer accent-cyan-400"
            />
            <span className="w-7 text-right tabular-nums text-zinc-200">
              {Math.round(activeMicLevel * 100)}%
            </span>
          </label>

          {/* Quick L / C / R Pan for Close Mics OR Center Blend for Room Mic */}
          {activeMic !== 'lct240' ? (
            <div className="flex items-center gap-1 text-[10px]">
              <span className="text-zinc-400">PAN</span>
              {(
                [
                  { label: 'L', val: -1 },
                  { label: 'C', val: 0 },
                  { label: 'R', val: 1 },
                ] as const
              ).map((p) => {
                const curPan = activeMic === 'sm57' ? cab2Pan : cab1Pan;
                const isSel = Math.abs(curPan - p.val) < 0.05;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() =>
                      activeMic === 'sm57'
                        ? props.onChangeSm57({ pan: p.val })
                        : props.onChangeLct440({ pan: p.val })
                    }
                    className={`cursor-pointer rounded border px-1.5 py-0.5 text-[9.5px] font-bold ${
                      isSel
                        ? `${activeMicAccent} bg-zinc-800`
                        : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                handleCenterRoomBlend();
                sceneApiRef.current?.enterMicMode('lct240');
              }}
              className="cursor-pointer rounded border border-sky-500/50 bg-sky-950/60 px-2 py-0.5 text-[10px] font-semibold text-sky-200 hover:border-sky-400"
              title="Center LCT 240 back in the room for balanced twin-cab mix"
            >
              Center 16ft
            </button>
          )}

          <div className="h-4 w-px bg-zinc-700/80" />

          {/* Game Keycap Controls Legend */}
          <div className="flex items-center gap-2 text-[10px] text-zinc-400">
            <span>
              <kbd className="rounded border border-zinc-600 bg-zinc-900 px-1 py-0.5 text-zinc-200">W A S D</kbd>{' '}
              Move
            </span>
            <span>
              <kbd className="rounded border border-zinc-600 bg-zinc-900 px-1 py-0.5 text-zinc-200">Q / E</kbd>{' '}
              {activeMic === 'lct240' ? 'Height' : 'Dist'}
            </span>
            <span className="hidden sm:inline">
              <kbd className="rounded border border-zinc-600 bg-zinc-900 px-1 py-0.5 text-zinc-200">Shift</kbd>{' '}
              Fine
            </span>
          </div>

          {/* Exit Mic View */}
          <button
            type="button"
            onClick={() => sceneApiRef.current?.exitMicMode()}
            className="cursor-pointer rounded border border-zinc-600 bg-zinc-900 px-2.5 py-1 text-[10px] font-semibold text-zinc-200 transition-colors hover:border-cyan-400 hover:text-white"
          >
            ESC Rig
          </button>
        </div>
      )}
    </div>
  );
};
