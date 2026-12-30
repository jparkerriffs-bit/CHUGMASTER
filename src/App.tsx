import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Camera, Check, ChevronDown, ChevronRight, Download, Eye, Focus, Layers, Loader2, Mic, RefreshCw, Save, Trash2, Upload, X } from 'lucide-react';
import { AudioPipelineEngine, type PedalRoutingConfig } from './audio/AudioPipelineEngine';
import { IDLE_TUNER_SNAPSHOT } from './audio/pitchDetector';
import type {
  Amp4140Params,
  AudioDeviceInfo,
  BossChorusParams,
  BossDelayParams,
  BossMt2Params,
  BossReverbParams,
  CMoneyParams,
  LatencyMetrics,
  LewittLct240Params,
  LiveInputChannel,
  Mxr109Params,
  PedalId,
  PhDoomParams,
  PhDoomTelemetry,
  PipelineConfig,
  ShureSm57Params,
  SilencerParams,
  SlimeDParams,
  TelemetrySnapshot,
  TunerSnapshot,
  UploadedRiffState,
  VitaminDParams,
} from './audio/types';
import { AmpHead4140 } from './components/AmpHead4140';
import { CabinetRoom } from './components/CabinetRoom';
import { DisplaySubmenuPanel } from './components/DisplayGraphicsMenu';
import { InputSignalMeter } from './components/InputSignalMeter';
import { PedalKnob } from './components/PedalKnob';
import { PEDALBOARD_COLS, Pedalboard, type BoardSlot, type CameraPresetId } from './components/Pedalboard';
import { IDLE_PH_DOOM_TELEMETRY } from './components/PhDoomPedal';
import { RiffTesterBar } from './components/RiffTesterBar';
import {
  SnesAccentPixels,
  SnesAmpHeadIcon,
  SnesCabinetIcon,
  SnesCartridgeIcon,
  SnesDisplayIcon,
  SnesPedalIcon,
} from './components/SnesIcons';
import {
  detectGpuHardware,
  getResolutionSpec,
  loadDisplaySettings,
  resolveGraphicsMode,
  saveDisplaySettings,
  type DisplaySettings,
  type WindowMode,
} from './graphics/displaySettings';
import {
  clonePresetData,
  createPresetId,
  loadPresetsFromStorage,
  writePresetsToStorage,
  type PedalSlotsMap,
  type RigPreset,
  type RigPresetData,
} from './presets/presetStorage';

import {
  DEFAULT_BOSS_CHORUS_PARAMS,
  DEFAULT_BOSS_DELAY_PARAMS,
  DEFAULT_BOSS_MT2_PARAMS,
  DEFAULT_BOSS_REVERB_PARAMS,
  DEFAULT_CMONEY_PARAMS,
  DEFAULT_MXR109_PARAMS,
  DEFAULT_PHDOOM_PARAMS,
  DEFAULT_VITAMIND_PARAMS,
} from './pedals/registry';

const DEFAULT_PARAMS: SilencerParams = {
  reductionDb: 0,
  bypassed: false,
};

const DEFAULT_AMP_PARAMS: Amp4140Params = {
  powerOn: true,
  activeChannel: 2,
  channels: {
    1: { gain: 3.5, low: 5.5, mid: 5.0, high: 6.2, volume: 6.0 },
    2: { gain: 8.2, low: 6.8, mid: 4.6, high: 7.2, volume: 5.4 },
  },
  masterVolume: 7.0,
  presence: 6.5,
  resonance: 6.4,
};

const DEFAULT_SLIMED_PARAMS: SlimeDParams = {
  powerOn: true,
  bypassed: true,
  mode: 'doubler',
  manual: 0.42,
  width: 0.45,
  speed: 0.25,
  mix: 0.5,
  invert: false,
  regen: 0.3,
  waveform: 'sine',
  powerAmpOn: true,
  powerAmpLevel: 0.85,
};

const DEFAULT_SM57_PARAMS: ShureSm57Params = {
  enabled: true,
  irPosition: 'mesa-pos1',
  level: 0.86,
  posX: 0.295,
  posY: 0.26,
  axis: 0.22,
  distance: 0.14,
  pan: 0,
};

const DEFAULT_LCT440_PARAMS: ShureSm57Params = {
  enabled: true,
  irPosition: 'mesa-pos1',
  level: 0.82,
  posX: 0.705,
  posY: 0.26,
  axis: 0.22,
  distance: 0.14,
  pan: 0,
};

const DEFAULT_ROOM_MIC_PARAMS: LewittLct240Params = {
  enabled: true,
  mix: 0.35,
  distanceFt: 7.5,
  roomSizeSqFt: 115,
  polarPattern: 'wide-cardioid',
  posX: 0.25,
  posY: 0.52,
  lateral: 0.72,
};

const DEFAULT_CONFIG: PipelineConfig = {
  inputSource: 'uploaded',
  inputGainDb: 0,
  outputGainDb: 0,
  loopMode: 'crunch-hum',
  loopDrive: 0.55,
  pickupNoiseFloorDb: -52,
  riffPattern: 'djent-chug',
  monitorEnabled: true,
};

const EMPTY_WAVE = new Float32Array(128);

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  prePeakDb: -90,
  postPeakDb: -90,
  sidechainDb: -90,
  gainReductionDb: 0,
  gateState: 'closed',
  waveformPre: EMPTY_WAVE,
  waveformPost: EMPTY_WAVE,
};

const INITIAL_UPLOADED_RIFF: UploadedRiffState = {
  fileName: null,
  durationSec: 0,
  playing: false,
  loop: true,
  currentTimeSec: 0,
  error: null,
};

const DEFAULT_PEDAL_SLOTS: PedalSlotsMap = {
  cmoney: { row: 0, col: 0 },
  mxr109: { row: 0, col: 1 },
  phdoom: { row: 0, col: 2 },
  vitamind: { row: 0, col: 4 },
  bossmt2: { row: 0, col: 6 },
  bosschorus: { row: 1, col: 0 },
  bossdelay: { row: 1, col: 2 },
  bossreverb: { row: 1, col: 3 },
};

const DEFAULT_PRESET_DATA: RigPresetData = {
  inputGainDb: DEFAULT_CONFIG.inputGainDb,
  outputGainDb: DEFAULT_CONFIG.outputGainDb,
  hushmoney: DEFAULT_PARAMS,
  cmoney: DEFAULT_CMONEY_PARAMS,
  mxr109: DEFAULT_MXR109_PARAMS,
  phdoom: DEFAULT_PHDOOM_PARAMS,
  vitamind: DEFAULT_VITAMIND_PARAMS,
  bossmt2: DEFAULT_BOSS_MT2_PARAMS,
  bosschorus: DEFAULT_BOSS_CHORUS_PARAMS,
  bossdelay: DEFAULT_BOSS_DELAY_PARAMS,
  bossreverb: DEFAULT_BOSS_REVERB_PARAMS,
  amp: DEFAULT_AMP_PARAMS,
  slots: DEFAULT_PEDAL_SLOTS,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<'pedalboard' | '4140' | 'cabinet'>('pedalboard');
  const [params, setParams] = useState<SilencerParams>(DEFAULT_PARAMS);
  const [cmoneyParams, setCMoneyParams] = useState<CMoneyParams>(DEFAULT_CMONEY_PARAMS);
  const [mxr109Params, setMxr109Params] = useState<Mxr109Params>(DEFAULT_MXR109_PARAMS);
  const [phDoomParams, setPhDoomParams] = useState<PhDoomParams>(DEFAULT_PHDOOM_PARAMS);
  const [vitaminDParams, setVitaminDParams] = useState<VitaminDParams>(DEFAULT_VITAMIND_PARAMS);
  const [bossMt2Params, setBossMt2Params] = useState<BossMt2Params>(DEFAULT_BOSS_MT2_PARAMS);
  const [bossChorusParams, setBossChorusParams] = useState<BossChorusParams>(
    DEFAULT_BOSS_CHORUS_PARAMS
  );
  const [bossDelayParams, setBossDelayParams] = useState<BossDelayParams>(
    DEFAULT_BOSS_DELAY_PARAMS
  );
  const [bossReverbParams, setBossReverbParams] = useState<BossReverbParams>(
    DEFAULT_BOSS_REVERB_PARAMS
  );
  const [ampParams, setAmpParams] = useState<Amp4140Params>(DEFAULT_AMP_PARAMS);
  const [slimeDParams, setSlimeDParams] = useState<SlimeDParams>(DEFAULT_SLIMED_PARAMS);
  const [sm57Params, setSm57Params] = useState<ShureSm57Params>(DEFAULT_SM57_PARAMS);
  const [lct440Params, setLct440Params] = useState<ShureSm57Params>(DEFAULT_LCT440_PARAMS);
  const [roomMicParams, setRoomMicParams] = useState<LewittLct240Params>(
    DEFAULT_ROOM_MIC_PARAMS
  );
  const [pipelineConfig, setPipelineConfig] = useState<PipelineConfig>(DEFAULT_CONFIG);

  const [audioRunning, setAudioRunning] = useState(false);
  const [gateState, setGateState] = useState<TelemetrySnapshot['gateState']>('closed');
  const [tunerSnapshot, setTunerSnapshot] = useState<TunerSnapshot>(IDLE_TUNER_SNAPSHOT);
  const [phDoomTelemetry, setPhDoomTelemetry] = useState<PhDoomTelemetry>(IDLE_PH_DOOM_TELEMETRY);
  const [vitaminDEnv, setVitaminDEnv] = useState(0);
  const [vitaminDOverload, setVitaminDOverload] = useState(0);
  const [uploadedRiff, setUploadedRiff] = useState<UploadedRiffState>(INITIAL_UPLOADED_RIFF);
  const [exportingMp3, setExportingMp3] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportStatusTimerRef = useRef<number | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [inputMenuOpen, setInputMenuOpen] = useState(false);
  const [displayMenuOpen, setDisplayMenuOpen] = useState(false);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [pedalboardViewMode, setPedalboardViewMode] = useState<'3d' | '2d'>('3d');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('studio');
  const [cameraPresetTrigger, setCameraPresetTrigger] = useState(0);
  const [audioInputDevices, setAudioInputDevices] = useState<AudioDeviceInfo[]>([]);
  const [scanningDrivers, setScanningDrivers] = useState(false);
  const [selectedInputDeviceId, setSelectedInputDeviceId] = useState<string | undefined>(undefined);
  const [liveInputLabel, setLiveInputLabel] = useState<string | null>(null);
  const [liveInputChannel, setLiveInputChannel] = useState<LiveInputChannel>('ch1');
  const [audioMetrics, setAudioMetrics] = useState<LatencyMetrics | null>(null);
  const [presets, setPresets] = useState<RigPreset[]>(() =>
    loadPresetsFromStorage(DEFAULT_PRESET_DATA)
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [savePresetModalOpen, setSavePresetModalOpen] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [presetStatusText, setPresetStatusText] = useState<string | null>(null);
  const fileMenuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const presetNameInputRef = useRef<HTMLInputElement | null>(null);

  const [cmoneySlot, setCMoneySlot] = useState<BoardSlot>(DEFAULT_PEDAL_SLOTS.cmoney);
  const [mxr109Slot, setMxr109Slot] = useState<BoardSlot>(DEFAULT_PEDAL_SLOTS.mxr109);
  const [phDoomSlot, setPhDoomSlot] = useState<BoardSlot>(DEFAULT_PEDAL_SLOTS.phdoom);
  const [vitaminDSlot, setVitaminDSlot] = useState<BoardSlot>(DEFAULT_PEDAL_SLOTS.vitamind);
  const [bossMt2Slot, setBossMt2Slot] = useState<BoardSlot>(DEFAULT_PEDAL_SLOTS.bossmt2);
  const [bossChorusSlot, setBossChorusSlot] = useState<BoardSlot>(DEFAULT_PEDAL_SLOTS.bosschorus);
  const [bossDelaySlot, setBossDelaySlot] = useState<BoardSlot>(DEFAULT_PEDAL_SLOTS.bossdelay);
  const [bossReverbSlot, setBossReverbSlot] = useState<BoardSlot>(DEFAULT_PEDAL_SLOTS.bossreverb);

  const gpuInfo = useMemo(() => detectGpuHardware(), []);
  const [displaySettings, setDisplaySettings] = useState<DisplaySettings>(() =>
    loadDisplaySettings()
  );
  const [windowMode, setWindowMode] = useState<WindowMode>('windowed');
  const [nativeFullscreenActive, setNativeFullscreenActive] = useState(false);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1440, h: 900 }
  );

  const resolvedGraphicsMode = useMemo(
    () => resolveGraphicsMode(displaySettings.graphicsProfile, gpuInfo),
    [displaySettings.graphicsProfile, gpuInfo]
  );
  const isIntegratedGpuMode = resolvedGraphicsMode === 'integrated-hd';
  const isIntegratedGpuRef = useRef(isIntegratedGpuMode);
  isIntegratedGpuRef.current = isIntegratedGpuMode;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.gfx = resolvedGraphicsMode;
    root.dataset.hdSharpness = displaySettings.hdSharpness;
    root.dataset.displayMode = windowMode;
  }, [resolvedGraphicsMode, displaySettings.hdSharpness, windowMode]);

  useEffect(() => {
    const onResize = () => {
      setViewportSize({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      const isNativeFs = Boolean(document.fullscreenElement);
      setNativeFullscreenActive(isNativeFs);
      if (!isNativeFs) {
        setWindowMode('windowed');
      } else {
        setWindowMode('fullscreen');
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const handleChangeDisplaySettings = useCallback((next: Partial<DisplaySettings>) => {
    setDisplaySettings((prev) => {
      const merged = { ...prev, ...next };
      saveDisplaySettings(merged);
      return merged;
    });
  }, []);

  const handleSetWindowMode = useCallback((nextMode: WindowMode) => {
    setWindowMode(nextMode);
    if (nextMode === 'fullscreen') {
      const rootEl = document.documentElement;
      if (rootEl.requestFullscreen && !document.fullscreenElement) {
        rootEl.requestFullscreen().catch(() => {
          // Fallback gracefully to edge-to-edge Full Screen viewport inside sandboxed iframes
        });
      }
    } else if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {
        // Ignore exit errors
      });
    }
  }, []);

  const routing = useMemo<PedalRoutingConfig>(() => {
    const entries: Array<{ id: PedalId; slot: BoardSlot }> = [
      { id: 'cmoney', slot: cmoneySlot },
      { id: 'mxr109', slot: mxr109Slot },
      { id: 'phdoom', slot: phDoomSlot },
      { id: 'vitamind', slot: vitaminDSlot },
      { id: 'bossmt2', slot: bossMt2Slot },
      { id: 'bosschorus', slot: bossChorusSlot },
      { id: 'bossdelay', slot: bossDelaySlot },
      { id: 'bossreverb', slot: bossReverbSlot },
    ];
    return {
      preOrder: entries
        .filter((e) => e.slot.row === 0)
        .sort((a, b) => a.slot.col - b.slot.col)
        .map((e) => e.id),
      postOrder: entries
        .filter((e) => e.slot.row === 1)
        .sort((a, b) => a.slot.col - b.slot.col)
        .map((e) => e.id),
    };
  }, [
    bossChorusSlot,
    bossDelaySlot,
    bossMt2Slot,
    bossReverbSlot,
    cmoneySlot,
    mxr109Slot,
    phDoomSlot,
    vitaminDSlot,
  ]);

  const engineRef = useRef<AudioPipelineEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new AudioPipelineEngine(
      DEFAULT_PARAMS,
      DEFAULT_CMONEY_PARAMS,
      DEFAULT_MXR109_PARAMS,
      DEFAULT_PHDOOM_PARAMS,
      DEFAULT_AMP_PARAMS,
      DEFAULT_SM57_PARAMS,
      DEFAULT_LCT440_PARAMS,
      DEFAULT_ROOM_MIC_PARAMS,
      DEFAULT_CONFIG,
      routing,
      DEFAULT_VITAMIND_PARAMS,
      {
        bossmt2: DEFAULT_BOSS_MT2_PARAMS,
        bosschorus: DEFAULT_BOSS_CHORUS_PARAMS,
        bossdelay: DEFAULT_BOSS_DELAY_PARAMS,
        bossreverb: DEFAULT_BOSS_REVERB_PARAMS,
      }
    );
  }

  useEffect(() => {
    engineRef.current?.updatePedalRouting(routing);
  }, [routing]);

  useEffect(() => {
    const engine = engineRef.current!;
    let lastUiUpdate = 0;

    const unsubscribe = engine.subscribeTelemetry((snapshot) => {
      const now = performance.now();
      const minIntervalMs = isIntegratedGpuRef.current ? 70 : 45;
      if (now - lastUiUpdate >= minIntervalMs) {
        lastUiUpdate = now;
        setGateState(snapshot.gateState);
        if (snapshot.phDoom) {
          setPhDoomTelemetry(snapshot.phDoom);
        }
        if (typeof snapshot.vitaminDEnv === 'number') {
          setVitaminDEnv(snapshot.vitaminDEnv);
        }
        if (typeof snapshot.vitaminDOverload === 'number') {
          setVitaminDOverload(snapshot.vitaminDOverload);
        }
      }
    });

    return () => {
      unsubscribe();
      engine.dispose();
    };
  }, []);

  // Keep the audio engine always running: start immediately and resume on first gesture if browser suspends autoplay
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    let active = true;

    const wakeEngine = async () => {
      try {
        const running = await engine.ensureRunning();
        if (active && running) {
          setAudioError(null);
          setAudioRunning(true);
          setAudioMetrics(engine.getLatencyMetrics());
        }
      } catch (err) {
        if (active) {
          setAudioError(
            err instanceof Error ? err.message : 'Unable to initialize Web Audio worklet.'
          );
        }
      }
    };

    void wakeEngine();

    const onFirstGesture = () => {
      void wakeEngine();
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });

    return () => {
      active = false;
      window.removeEventListener('pointerdown', onFirstGesture, { capture: true });
      window.removeEventListener('keydown', onFirstGesture, { capture: true });
      window.removeEventListener('touchstart', onFirstGesture, { capture: true });
    };
  }, []);

  // Close File, Input, Preset, View & Display menus on outside click or Escape
  useEffect(() => {
    if (!fileMenuOpen) {
      setPresetMenuOpen(false);
      setInputMenuOpen(false);
      setDisplayMenuOpen(false);
      setViewMenuOpen(false);
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      if (fileMenuRef.current && !fileMenuRef.current.contains(e.target as Node)) {
        setFileMenuOpen(false);
        setPresetMenuOpen(false);
        setInputMenuOpen(false);
        setDisplayMenuOpen(false);
        setViewMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFileMenuOpen(false);
        setPresetMenuOpen(false);
        setInputMenuOpen(false);
        setDisplayMenuOpen(false);
        setViewMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [fileMenuOpen]);

  const refreshAudioInputDevices = useCallback(async (authorize = false) => {
    const engine = engineRef.current;
    if (!engine) return;
    setScanningDrivers(true);
    try {
      const list = authorize
        ? await engine.authorizeAndListAudioInputs()
        : await engine.getAudioInputDevices();
      setAudioInputDevices(list);
      if (authorize) {
        setAudioError(null);
      }
    } catch (err) {
      if (authorize) {
        setAudioError(
          err instanceof Error
            ? `PC audio driver access denied: ${err.message}`
            : 'Unable to access PC audio input drivers.'
        );
      }
    } finally {
      setScanningDrivers(false);
    }
  }, []);

  useEffect(() => {
    void refreshAudioInputDevices(false);
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const onDeviceChange = () => {
      void refreshAudioInputDevices(false);
    };
    md.addEventListener('devicechange', onDeviceChange);
    return () => {
      md.removeEventListener('devicechange', onDeviceChange);
    };
  }, [refreshAudioInputDevices]);

  useEffect(() => {
    if (inputMenuOpen) {
      void refreshAudioInputDevices(false);
      const engine = engineRef.current;
      if (engine) {
        setAudioMetrics(engine.getLatencyMetrics());
      }
    }
  }, [inputMenuOpen, refreshAudioInputDevices]);

  // Focus & select preset name input when Save Preset modal opens, and close on Escape
  useEffect(() => {
    if (!savePresetModalOpen) return;
    const raf = window.requestAnimationFrame(() => {
      presetNameInputRef.current?.focus();
      presetNameInputRef.current?.select();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSavePresetModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [savePresetModalOpen]);

  // Auto-clear transient preset confirmation text
  useEffect(() => {
    if (!presetStatusText) return;
    const id = window.setTimeout(() => setPresetStatusText(null), 2400);
    return () => window.clearTimeout(id);
  }, [presetStatusText]);

  // Poll CMoney chromatic tuner pitch & uploaded clean riff playback position while audio runs
  useEffect(() => {
    if (!audioRunning) {
      setTunerSnapshot(IDLE_TUNER_SNAPSHOT);
      return;
    }

    let rafId = 0;
    let lastPoll = 0;

    const tick = (now: number) => {
      const pollIntervalMs = isIntegratedGpuRef.current ? 68 : 45;
      if (now - lastPoll >= pollIntervalMs) {
        lastPoll = now;
        const engine = engineRef.current;
        if (engine) {
          setTunerSnapshot(engine.readTunerSnapshot());
          if (engine.getUploadedRiffState().fileName) {
            setUploadedRiff((prev) => ({
              ...engine.getUploadedRiffState(),
              error: prev.error,
            }));
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [audioRunning]);

  const handleChangeParams = useCallback((next: Partial<SilencerParams>) => {
    setParams((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateSilencerParams(next);
      return merged;
    });
  }, []);

  const handleChangeInputTrimDb = useCallback((inputGainDb: number) => {
    const clampedDb = Math.max(-12, Math.min(12, Math.round(inputGainDb * 10) / 10));
    setPipelineConfig((prev) => ({ ...prev, inputGainDb: clampedDb }));
    engineRef.current?.updateConfig({ inputGainDb: clampedDb });
  }, []);

  const handleChangeOutputTrimDb = useCallback((outputGainDb: number) => {
    const clampedDb = Math.max(-12, Math.min(12, Math.round(outputGainDb * 10) / 10));
    setPipelineConfig((prev) => ({ ...prev, outputGainDb: clampedDb }));
    engineRef.current?.updateConfig({ outputGainDb: clampedDb });
  }, []);

  const handleToggleMonitor = useCallback(() => {
    setPipelineConfig((prev) => {
      const next = !prev.monitorEnabled;
      engineRef.current?.updateConfig({ monitorEnabled: next });
      return { ...prev, monitorEnabled: next };
    });
  }, []);

  const handleChangeCMoneyParams = useCallback((next: Partial<CMoneyParams>) => {
    setCMoneyParams((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateCMoneyParams(next);
      return merged;
    });
  }, []);

  const handleChangeMxr109Params = useCallback((next: Partial<Mxr109Params>) => {
    setMxr109Params((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateMxr109Params(next);
      return merged;
    });
  }, []);

  const handleChangePhDoomParams = useCallback((next: Partial<PhDoomParams>) => {
    setPhDoomParams((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updatePhDoomParams(next);
      return merged;
    });
  }, []);

  const handleChangeVitaminDParams = useCallback((next: Partial<VitaminDParams>) => {
    setVitaminDParams((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateVitaminDParams(next);
      return merged;
    });
  }, []);

  const handleChangeBossMt2Params = useCallback((next: Partial<BossMt2Params>) => {
    setBossMt2Params((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateBossMt2Params(next);
      return merged;
    });
  }, []);

  const handleChangeBossChorusParams = useCallback((next: Partial<BossChorusParams>) => {
    setBossChorusParams((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateBossChorusParams(next);
      return merged;
    });
  }, []);

  const handleChangeBossDelayParams = useCallback((next: Partial<BossDelayParams>) => {
    setBossDelayParams((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateBossDelayParams(next);
      return merged;
    });
  }, []);

  const handleChangeBossReverbParams = useCallback((next: Partial<BossReverbParams>) => {
    setBossReverbParams((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateBossReverbParams(next);
      return merged;
    });
  }, []);

  const handleTogglePhDoomMode = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const nextEnabled = !phDoomParams.testRiffMode;
    setPhDoomParams((prev) => ({ ...prev, testRiffMode: nextEnabled }));
    void (async () => {
      try {
        setAudioError(null);
        const result = await engine.setPhDoomTestRiffMode(nextEnabled);
        setAudioRunning(true);
        setAudioMetrics(engine.getLatencyMetrics());
        if (result.mode === 'synth') {
          setUploadedRiff((prev) => ({ ...prev, playing: false }));
          setLiveInputLabel(null);
          setPipelineConfig((prev) => ({ ...prev, inputSource: 'uploaded' }));
        } else if (result.mode === 'live') {
          setPipelineConfig((prev) => ({ ...prev, inputSource: 'live' }));
          setLiveInputLabel(result.liveLabel ?? 'Live Guitar / Mic Input');
          setUploadedRiff((prev) => ({ ...prev, playing: false }));
        } else {
          setPipelineConfig((prev) => ({ ...prev, inputSource: 'uploaded' }));
          setLiveInputLabel(null);
        }
      } catch (err) {
        setPhDoomParams((prev) => ({ ...prev, testRiffMode: false }));
        setAudioError(
          err instanceof Error ? err.message : 'Unable to switch Ph. DooM input mode.'
        );
      }
    })();
  }, [phDoomParams.testRiffMode]);

  const handleChangeAmpParams = useCallback((next: Amp4140Params) => {
    setAmpParams(next);
    engineRef.current?.updateAmpParams(next);
  }, []);

  const handleChangeSlimeDParams = useCallback((next: Partial<SlimeDParams>) => {
    setSlimeDParams((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateSlimeDParams(next);
      return merged;
    });
  }, []);

  const handleChangeSm57Params = useCallback((next: Partial<ShureSm57Params>) => {
    setSm57Params((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateSm57Params(next);
      return merged;
    });
  }, []);

  const handleChangeLct440Params = useCallback((next: Partial<ShureSm57Params>) => {
    setLct440Params((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateLct440Params(next);
      return merged;
    });
  }, []);

  const handleChangeRoomMicParams = useCallback((next: Partial<LewittLct240Params>) => {
    setRoomMicParams((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateRoomMicParams(next);
      return merged;
    });
  }, []);

  const handleMovePedal = useCallback((pedal: PedalId, slot: BoardSlot) => {
    const singleCol = Math.max(0, Math.min(PEDALBOARD_COLS - 1, slot.col));
    const doubleCol = Math.max(0, Math.min(PEDALBOARD_COLS - 2, slot.col));
    if (pedal === 'cmoney') setCMoneySlot({ row: slot.row, col: singleCol });
    else if (pedal === 'mxr109') setMxr109Slot({ row: slot.row, col: singleCol });
    else if (pedal === 'bossmt2') setBossMt2Slot({ row: slot.row, col: singleCol });
    else if (pedal === 'bosschorus') setBossChorusSlot({ row: slot.row, col: doubleCol });
    else if (pedal === 'bossdelay') setBossDelaySlot({ row: slot.row, col: singleCol });
    else if (pedal === 'bossreverb') setBossReverbSlot({ row: slot.row, col: singleCol });
    else if (pedal === 'vitamind') setVitaminDSlot({ row: slot.row, col: doubleCol });
    else setPhDoomSlot({ row: slot.row, col: doubleCol });
  }, []);

  const handleTogglePedalPlacement = useCallback(
    (pedal: PedalId) => {
      const slots: Record<PedalId, BoardSlot> = {
        cmoney: cmoneySlot,
        mxr109: mxr109Slot,
        phdoom: phDoomSlot,
        vitamind: vitaminDSlot,
        bossmt2: bossMt2Slot,
        bosschorus: bossChorusSlot,
        bossdelay: bossDelaySlot,
        bossreverb: bossReverbSlot,
      };
      const curSlot = slots[pedal];
      const targetRow: 0 | 1 = curSlot.row === 0 ? 1 : 0;
      const usedCols = new Set<number>();
      for (const [id, s] of Object.entries(slots) as Array<[PedalId, BoardSlot]>) {
        if (s.row !== targetRow) continue;
        usedCols.add(s.col);
        if (id === 'phdoom' || id === 'vitamind' || id === 'bosschorus') usedCols.add(s.col + 1);
      }

      if (pedal === 'phdoom' || pedal === 'vitamind' || pedal === 'bosschorus') {
        for (let c = 0; c <= PEDALBOARD_COLS - 2; c++) {
          if (!usedCols.has(c) && !usedCols.has(c + 1)) {
            handleMovePedal(pedal, { row: targetRow, col: c });
            return;
          }
        }
        return;
      }

      for (let c = 0; c < PEDALBOARD_COLS; c++) {
        if (!usedCols.has(c)) {
          handleMovePedal(pedal, { row: targetRow, col: c });
          return;
        }
      }
    },
    [
      bossChorusSlot,
      bossDelaySlot,
      bossMt2Slot,
      bossReverbSlot,
      cmoneySlot,
      handleMovePedal,
      mxr109Slot,
      phDoomSlot,
      vitaminDSlot,
    ]
  );

  const activePreset = useMemo(
    () => presets.find((p) => p.id === activePresetId) ?? null,
    [activePresetId, presets]
  );

  const handleOpenSavePresetModal = useCallback(() => {
    setFileMenuOpen(false);
    setPresetMenuOpen(false);
    setPresetNameInput(activePreset?.name ?? '');
    setSavePresetModalOpen(true);
  }, [activePreset]);

  const handleSavePreset = useCallback(
    (rawName: string) => {
      const trimmed = rawName.trim();
      if (!trimmed) return;

      const snapshot = clonePresetData({
        inputGainDb: pipelineConfig.inputGainDb,
        outputGainDb: pipelineConfig.outputGainDb,
        hushmoney: params,
        cmoney: cmoneyParams,
        mxr109: mxr109Params,
        phdoom: { ...phDoomParams, testRiffMode: false },
        vitamind: vitaminDParams,
        bossmt2: bossMt2Params,
        bosschorus: bossChorusParams,
        bossdelay: bossDelayParams,
        bossreverb: bossReverbParams,
        amp: ampParams,
        slots: {
          cmoney: cmoneySlot,
          mxr109: mxr109Slot,
          phdoom: phDoomSlot,
          vitamind: vitaminDSlot,
          bossmt2: bossMt2Slot,
          bosschorus: bossChorusSlot,
          bossdelay: bossDelaySlot,
          bossreverb: bossReverbSlot,
        },
      });

      const existing = presets.find(
        (p) => p.name.toLowerCase() === trimmed.toLowerCase()
      );
      const savedId = existing ? existing.id : createPresetId();
      const entry: RigPreset = {
        id: savedId,
        name: trimmed,
        updatedAt: Date.now(),
        data: snapshot,
      };

      const nextPresets = [
        entry,
        ...presets.filter((p) => p.id !== savedId),
      ];

      setPresets(nextPresets);
      writePresetsToStorage(nextPresets);
      setActivePresetId(savedId);
      setSavePresetModalOpen(false);
      setPresetStatusText(`Saved "${trimmed}"`);
    },
    [
      ampParams,
      bossChorusParams,
      bossChorusSlot,
      bossDelayParams,
      bossDelaySlot,
      bossMt2Params,
      bossMt2Slot,
      bossReverbParams,
      bossReverbSlot,
      cmoneyParams,
      cmoneySlot,
      mxr109Params,
      mxr109Slot,
      params,
      phDoomParams,
      phDoomSlot,
      pipelineConfig.inputGainDb,
      pipelineConfig.outputGainDb,
      presets,
      vitaminDParams,
      vitaminDSlot,
    ]
  );

  const handleRecallPreset = useCallback((preset: RigPreset) => {
    const cloned = clonePresetData(preset.data);

    setPipelineConfig((prev) => ({
      ...prev,
      inputGainDb: cloned.inputGainDb,
      outputGainDb: cloned.outputGainDb,
    }));
    setParams(cloned.hushmoney);
    setCMoneyParams(cloned.cmoney);
    setMxr109Params(cloned.mxr109);
    setPhDoomParams((prev) => ({ ...cloned.phdoom, testRiffMode: prev.testRiffMode }));
    setVitaminDParams(cloned.vitamind);
    setBossMt2Params(cloned.bossmt2);
    setBossChorusParams(cloned.bosschorus);
    setBossDelayParams(cloned.bossdelay);
    setBossReverbParams(cloned.bossreverb);
    setAmpParams(cloned.amp);

    setCMoneySlot(cloned.slots.cmoney);
    setMxr109Slot(cloned.slots.mxr109);
    setPhDoomSlot(cloned.slots.phdoom);
    setVitaminDSlot(cloned.slots.vitamind);
    setBossMt2Slot(cloned.slots.bossmt2);
    setBossChorusSlot(cloned.slots.bosschorus);
    setBossDelaySlot(cloned.slots.bossdelay);
    setBossReverbSlot(cloned.slots.bossreverb);

    const engine = engineRef.current;
    if (engine) {
      engine.updateConfig({
        inputGainDb: cloned.inputGainDb,
        outputGainDb: cloned.outputGainDb,
      });
      engine.updateSilencerParams(cloned.hushmoney);
      engine.updateCMoneyParams(cloned.cmoney);
      engine.updateMxr109Params(cloned.mxr109);
      engine.updatePhDoomParams({
        bypassed: cloned.phdoom.bypassed,
        mix: cloned.phdoom.mix,
        toneHz: cloned.phdoom.toneHz,
        glide: cloned.phdoom.glide,
        keyRoot: cloned.phdoom.keyRoot,
        keyQuality: cloned.phdoom.keyQuality,
        scaleMode: cloned.phdoom.scaleMode,
        voicing: cloned.phdoom.voicing,
      });
      engine.updateVitaminDParams(cloned.vitamind);
      engine.updateBossMt2Params(cloned.bossmt2);
      engine.updateBossChorusParams(cloned.bosschorus);
      engine.updateBossDelayParams(cloned.bossdelay);
      engine.updateBossReverbParams(cloned.bossreverb);
      engine.updateAmpParams(cloned.amp);
    }

    setActivePresetId(preset.id);
    setFileMenuOpen(false);
    setPresetMenuOpen(false);
    setPresetStatusText(`Loaded "${preset.name}"`);
  }, []);

  const handleDeletePreset = useCallback(
    (presetId: string) => {
      const nextPresets = presets.filter((p) => p.id !== presetId);
      setPresets(nextPresets);
      writePresetsToStorage(nextPresets);
      if (activePresetId === presetId) {
        setActivePresetId(null);
      }
    },
    [activePresetId, presets]
  );


  const handleSelectLiveDriver = useCallback(async (deviceId?: string, fallbackLabel?: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      setAudioError(null);
      await engine.ensureRunning();
      setAudioRunning(true);
      await engine.setInputSource('live', deviceId);
      const info = engine.getLiveInputInfo();
      setPipelineConfig((prev) => ({ ...prev, inputSource: 'live' }));
      setPhDoomParams((prev) => (prev.testRiffMode ? { ...prev, testRiffMode: false } : prev));
      setSelectedInputDeviceId(info.deviceId ?? deviceId);
      setLiveInputLabel(info.label ?? fallbackLabel ?? 'PC Audio Driver');
      setLiveInputChannel(info.channel);
      setAudioMetrics(engine.getLatencyMetrics());
      setUploadedRiff((prev) => ({ ...prev, playing: false }));
      const list = await engine.getAudioInputDevices();
      setAudioInputDevices(list);
      setFileMenuOpen(false);
      setInputMenuOpen(false);
      setPresetMenuOpen(false);
    } catch (err) {
      setAudioError(
        err instanceof Error
          ? `Could not open PC guitar driver: ${err.message}`
          : 'Could not open selected PC audio input driver.'
      );
    }
  }, []);

  const handleChangeLiveChannel = useCallback((channel: LiveInputChannel) => {
    setLiveInputChannel(channel);
    engineRef.current?.setLiveInputChannel(channel);
  }, []);

  const handleDisconnectLiveInput = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    await engine.setInputSource('uploaded');
    setPipelineConfig((prev) => ({ ...prev, inputSource: 'uploaded' }));
    setLiveInputLabel(null);
    setAudioMetrics(engine.getLatencyMetrics());
  }, []);

  const handleUploadRiffFile = useCallback(async (file: File) => {
    const engine = engineRef.current;
    if (!engine) return;

    try {
      setAudioError(null);
      setExportError(null);
      setExportStatus(null);
      setPipelineConfig((prev) => ({ ...prev, inputSource: 'uploaded' }));
      setPhDoomParams((prev) => (prev.testRiffMode ? { ...prev, testRiffMode: false } : prev));
      setLiveInputLabel(null);
      await engine.ensureRunning();
      setAudioRunning(true);
      const nextState = await engine.loadUploadedRiff(file);
      setUploadedRiff({ ...nextState, error: null });
    } catch {
      setUploadedRiff((prev) => ({
        ...prev,
        playing: false,
        error: `Could not decode "${file.name}". Try WAV, MP3, OGG, FLAC, or M4A.`,
      }));
    }
  }, []);

  const handleTogglePlayUploaded = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;

    if (uploadedRiff.playing) {
      engine.pauseUploadedRiff();
      setUploadedRiff({ ...engine.getUploadedRiffState(), error: null });
      return;
    }

    try {
      setAudioError(null);
      setPipelineConfig((prev) => ({ ...prev, inputSource: 'uploaded' }));
      setPhDoomParams((prev) => (prev.testRiffMode ? { ...prev, testRiffMode: false } : prev));
      await engine.ensureRunning();
      setAudioRunning(true);
      await engine.playUploadedRiff();
      setUploadedRiff({ ...engine.getUploadedRiffState(), error: null });
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Unable to play clean riff.');
    }
  }, [uploadedRiff.playing]);

  const handleRestartUploaded = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.restartUploadedRiff();
    setUploadedRiff({ ...engine.getUploadedRiffState(), error: null });
  }, []);

  const handleToggleLoopUploaded = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const nextLoop = !uploadedRiff.loop;
    engine.setUploadedLoop(nextLoop);
    setUploadedRiff({ ...engine.getUploadedRiffState(), error: null });
  }, [uploadedRiff.loop]);

  useEffect(() => {
    return () => {
      if (exportStatusTimerRef.current !== null) {
        window.clearTimeout(exportStatusTimerRef.current);
      }
    };
  }, []);

  const handleExportReampedMp3 = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || exportingMp3) return;
    if (!uploadedRiff.fileName) {
      setExportError('Upload a clean riff first to reamp & export MP3.');
      return;
    }

    if (exportStatusTimerRef.current !== null) {
      window.clearTimeout(exportStatusTimerRef.current);
      exportStatusTimerRef.current = null;
    }

    setExportingMp3(true);
    setExportError(null);
    setExportStatus('Reamping…');

    try {
      const { blob, fileName } = await engine.exportReampedMp3((stage, percent) => {
        if (stage === 'rendering') {
          setExportStatus('Reamping…');
        } else {
          setExportStatus(`MP3 ${Math.min(100, Math.max(0, Math.round(percent)))}%`);
        }
      });

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);

      setExportStatus('Saved MP3');
      exportStatusTimerRef.current = window.setTimeout(() => {
        setExportStatus(null);
        exportStatusTimerRef.current = null;
      }, 2600);
    } catch (err) {
      setExportStatus(null);
      setExportError(
        err instanceof Error ? err.message : 'Unable to export reamped MP3.'
      );
    } finally {
      setExportingMp3(false);
    }
  }, [exportingMp3, uploadedRiff.fileName]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isTextField = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';

      if (e.altKey && e.key === 'Enter' && !isTextField) {
        e.preventDefault();
        handleSetWindowMode(windowMode === 'fullscreen' ? 'windowed' : 'fullscreen');
        return;
      }

      if (
        e.key === 'Escape' &&
        windowMode === 'fullscreen' &&
        !nativeFullscreenActive &&
        !savePresetModalOpen &&
        !fileMenuOpen
      ) {
        handleSetWindowMode('windowed');
        return;
      }

      if (e.code === 'Space') {
        if (isTextField || tag === 'BUTTON') {
          return;
        }
        e.preventDefault();
        handleChangeParams({ bypassed: !params.bypassed });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    fileMenuOpen,
    handleChangeParams,
    handleSetWindowMode,
    nativeFullscreenActive,
    params.bypassed,
    savePresetModalOpen,
    windowMode,
  ]);

  const activeResolutionSpec = getResolutionSpec(displaySettings.windowedResolution);
  const isFixedWindowedHd =
    windowMode === 'windowed' &&
    activeResolutionSpec.width !== null &&
    activeResolutionSpec.height !== null;
  const fixedW = activeResolutionSpec.width ?? 1600;
  const fixedH = activeResolutionSpec.height ?? 900;
  const windowedFitScale = isFixedWindowedHd
    ? Math.min(1, Math.max(320, viewportSize.w - 16) / fixedW, Math.max(240, viewportSize.h - 16) / fixedH)
    : 1;
  const isHdExpanded =
    windowMode === 'fullscreen' ||
    displaySettings.windowedResolution === '1920x1080' ||
    (displaySettings.windowedResolution === 'fluid' && viewportSize.w >= 1180);

  const studioShell = (
    <div
      className={`flex flex-col bg-[#0b0c0f] text-zinc-100 ${
        isFixedWindowedHd ? 'h-full w-full overflow-hidden' : 'h-screen w-screen overflow-hidden'
      }`}
    >
      {/* Nintendo SNES-Styled 16-Bit Studio Top Bar */}
      <header className="snes-topbar w-full shrink-0 border-b-2 border-[#12101a]">
        <div className="flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 py-1">
          {/* Left Group: SNES File Cartridge Menu + Compact Workspace Tabs (zero overlap with right bay) */}
          <div className="flex shrink-0 items-center gap-1.5">
          <div ref={fileMenuRef} className="relative shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aac,.aif,.aiff"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleUploadRiffFile(file);
                }
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => setFileMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={fileMenuOpen}
              className={`${
                fileMenuOpen ? 'snes-btn-active text-white' : 'snes-btn text-[#e4e1f2]'
              } inline-flex cursor-pointer items-center gap-1 rounded-[3px] px-2 py-1 font-snes text-[9px] font-bold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6]`}
            >
              <SnesCartridgeIcon className="h-3.5 w-3.5 shrink-0" />
              <span>File</span>
              <ChevronDown
                className={`h-3 w-3 text-[#c7c2de] transition-transform ${
                  fileMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {fileMenuOpen && (
              <div
                role="menu"
                aria-label="File menu"
                className="absolute top-full left-0 z-50 mt-1.5 w-56 rounded-[4px] border-2 border-[#12101a] bg-[#181622] p-1 shadow-[inset_2px_2px_0_rgba(255,255,255,0.12),inset_-2px_-2px_0_rgba(0,0,0,0.6),0_16px_40px_rgba(0,0,0,0.9)]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onMouseEnter={() => {
                    setPresetMenuOpen(false);
                    setInputMenuOpen(false);
                    setDisplayMenuOpen(false);
                    setViewMenuOpen(false);
                  }}
                  onClick={() => {
                    setFileMenuOpen(false);
                    setPresetMenuOpen(false);
                    setInputMenuOpen(false);
                    setDisplayMenuOpen(false);
                    setViewMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-[2px] px-3 py-2 text-left text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Clean Riff</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={!uploadedRiff.fileName || exportingMp3}
                  onMouseEnter={() => {
                    setPresetMenuOpen(false);
                    setInputMenuOpen(false);
                    setDisplayMenuOpen(false);
                    setViewMenuOpen(false);
                  }}
                  onClick={() => {
                    setFileMenuOpen(false);
                    setPresetMenuOpen(false);
                    setInputMenuOpen(false);
                    setDisplayMenuOpen(false);
                    setViewMenuOpen(false);
                    void handleExportReampedMp3();
                  }}
                  className={`mt-0.5 flex w-full items-center gap-2 rounded-[2px] px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6] ${
                    !uploadedRiff.fileName
                      ? 'cursor-not-allowed text-zinc-500 opacity-65'
                      : exportingMp3
                        ? 'cursor-wait text-amber-300'
                        : 'cursor-pointer text-cyan-300 hover:bg-cyan-500/15'
                  }`}
                >
                  {exportingMp3 ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span className="truncate">
                    {exportingMp3
                      ? exportStatus ?? 'Reamping MP3…'
                      : uploadedRiff.fileName
                        ? 'Export Reamped MP3'
                        : 'Export MP3 (Upload Riff)'}
                  </span>
                </button>

                {/* File > Input (PC Guitar / Audio Interface Drivers) */}
                <div
                  className="relative mt-0.5"
                  onMouseEnter={() => {
                    setInputMenuOpen(true);
                    setPresetMenuOpen(false);
                    setDisplayMenuOpen(false);
                    setViewMenuOpen(false);
                  }}
                  onMouseLeave={() => setInputMenuOpen(false)}
                >
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={inputMenuOpen}
                    onClick={() => {
                      setPresetMenuOpen(false);
                      setDisplayMenuOpen(false);
                      setInputMenuOpen((prev) => !prev);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-[2px] px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6] ${
                      inputMenuOpen
                        ? 'bg-[#5a4a9f] text-white'
                        : 'text-zinc-200 hover:bg-[#2a263a]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Mic
                        className={`h-3.5 w-3.5 ${
                          pipelineConfig.inputSource === 'live'
                            ? 'text-emerald-400'
                            : 'text-zinc-400'
                        }`}
                      />
                      <span>Input</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
                  </button>

                  {inputMenuOpen && (
                    <div className="absolute top-0 left-full z-50 pl-1">
                      <div
                        role="menu"
                        aria-label="PC guitar input drivers"
                        className="w-72 rounded-lg border border-zinc-700/80 bg-[#12151c] p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.9)]"
                      >
                        <div className="flex items-center justify-between px-2 py-1">
                          <span className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                            PC Guitar / Audio Drivers
                          </span>
                          <button
                            type="button"
                            onClick={() => void refreshAudioInputDevices(true)}
                            disabled={scanningDrivers}
                            title="Scan PC audio drivers"
                            className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 transition-colors hover:bg-emerald-500/15 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${scanningDrivers ? 'animate-spin' : ''}`}
                            />
                            <span>Scan</span>
                          </button>
                        </div>

                        <div className="px-2 pb-1 font-mono text-[10px] text-zinc-400">
                          {audioMetrics && audioMetrics.contextState !== 'uninitialized' ? (
                            <>
                              Dedicated Guitar Hi-Z ·{' '}
                              {(audioMetrics.sampleRate / 1000).toFixed(1).replace(/\.0$/, '')} kHz (
                              {audioMetrics.oversamplingFactor}x OS) ·{' '}
                              {audioMetrics.totalLatencyMs.toFixed(1)} ms
                            </>
                          ) : (
                            <>Dedicated Guitar Hi-Z · 48+ kHz (2x OS) · Low-Latency</>
                          )}
                        </div>

                        {(audioInputDevices.length === 0 ||
                          audioInputDevices.every((d) =>
                            d.label.startsWith('Audio Input Driver ')
                          )) && (
                          <button
                            type="button"
                            onClick={() => void refreshAudioInputDevices(true)}
                            disabled={scanningDrivers}
                            className="mt-1 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                          >
                            <Mic className="h-3.5 w-3.5" />
                            <span>
                              {scanningDrivers
                                ? 'Scanning PC Drivers...'
                                : 'Allow & List PC Audio Drivers'}
                            </span>
                          </button>
                        )}

                        <div className="mt-1 max-h-56 overflow-y-auto">
                          {audioInputDevices.length === 0 ? (
                            <div className="px-2.5 py-2 text-xs text-zinc-500">
                              No audio input drivers detected yet
                            </div>
                          ) : (
                            audioInputDevices.map((device) => {
                              const isActive =
                                pipelineConfig.inputSource === 'live' &&
                                (selectedInputDeviceId === device.deviceId ||
                                  (!selectedInputDeviceId && device.isDefault));
                              return (
                                <button
                                  key={device.deviceId}
                                  type="button"
                                  role="menuitem"
                                  onClick={() =>
                                    void handleSelectLiveDriver(device.deviceId, device.label)
                                  }
                                  className={`flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                                    isActive
                                      ? 'bg-emerald-500/15 font-semibold text-emerald-300'
                                      : 'font-medium text-zinc-200 hover:bg-zinc-800/80'
                                  }`}
                                >
                                  <Check
                                    className={`h-3.5 w-3.5 shrink-0 ${
                                      isActive ? 'text-emerald-400' : 'text-transparent'
                                    }`}
                                  />
                                  <span className="truncate" title={device.label}>
                                    {device.label}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>

                        <div className="my-1.5 border-t border-zinc-800" />

                        <div className="flex items-center justify-between px-2 py-1">
                          <span className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                            Driver Channel
                          </span>
                          <div className="inline-flex items-center gap-0.5 rounded bg-zinc-900 p-0.5 ring-1 ring-zinc-800">
                            {(
                              [
                                ['ch1', 'Ch 1'],
                                ['ch2', 'Ch 2'],
                                ['sum', '1+2'],
                              ] as Array<[LiveInputChannel, string]>
                            ).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => handleChangeLiveChannel(val)}
                                className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors ${
                                  liveInputChannel === val
                                    ? 'bg-zinc-800 text-emerald-300'
                                    : 'text-zinc-400 hover:text-zinc-200'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {pipelineConfig.inputSource === 'live' && (
                          <>
                            <div className="my-1 border-t border-zinc-800" />
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                void handleDisconnectLiveInput();
                                setFileMenuOpen(false);
                                setInputMenuOpen(false);
                              }}
                              className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                            >
                              <X className="h-3.5 w-3.5" />
                              <span>Disconnect Live Input</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div
                  className="relative mt-0.5"
                  onMouseEnter={() => {
                    setPresetMenuOpen(true);
                    setInputMenuOpen(false);
                    setDisplayMenuOpen(false);
                    setViewMenuOpen(false);
                  }}
                  onMouseLeave={() => setPresetMenuOpen(false)}
                >
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={presetMenuOpen}
                    onClick={() => {
                      setInputMenuOpen(false);
                      setDisplayMenuOpen(false);
                      setViewMenuOpen(false);
                      setPresetMenuOpen((prev) => !prev);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-[2px] px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6] ${
                      presetMenuOpen
                        ? 'bg-[#5a4a9f] text-white'
                        : 'text-zinc-200 hover:bg-[#2a263a]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Bookmark className="h-3.5 w-3.5 text-zinc-400" />
                      <span>Preset</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
                  </button>

                  {presetMenuOpen && (
                    <div className="absolute top-0 left-full z-50 pl-1">
                      <div
                        role="menu"
                        aria-label="Preset menu"
                        className="w-60 rounded-lg border border-zinc-700/80 bg-[#12151c] p-1 shadow-[0_16px_40px_rgba(0,0,0,0.9)]"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleOpenSavePresetModal}
                          className="flex w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>Save Preset</span>
                        </button>

                        <div className="my-1 border-t border-zinc-800" />

                        <div className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
                          Saved Presets
                        </div>

                        {presets.length === 0 ? (
                          <div className="px-3 py-2 text-xs text-zinc-500">
                            No saved presets yet
                          </div>
                        ) : (
                          <div className="max-h-60 overflow-y-auto">
                            {presets.map((preset) => {
                              const isActive = preset.id === activePresetId;
                              return (
                                <div
                                  key={preset.id}
                                  className="group flex items-center gap-1 rounded-md pr-1 hover:bg-zinc-800/80"
                                >
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => handleRecallPreset(preset)}
                                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-zinc-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                                  >
                                    <Check
                                      className={`h-3.5 w-3.5 shrink-0 ${
                                        isActive ? 'text-emerald-400' : 'text-transparent'
                                      }`}
                                    />
                                    <span className="truncate">{preset.name}</span>
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Delete preset ${preset.name}`}
                                    title={`Delete "${preset.name}"`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeletePreset(preset.id);
                                    }}
                                    className="cursor-pointer rounded p-1 text-zinc-500 opacity-70 transition-colors hover:bg-rose-500/15 hover:text-rose-400 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* File > View (Stage / Top / Low / Focus & 2D Board) */}
                <div
                  className="relative mt-0.5"
                  onMouseEnter={() => {
                    setViewMenuOpen(true);
                    setDisplayMenuOpen(false);
                    setInputMenuOpen(false);
                    setPresetMenuOpen(false);
                  }}
                  onMouseLeave={() => setViewMenuOpen(false)}
                >
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={viewMenuOpen}
                    onClick={() => {
                      setInputMenuOpen(false);
                      setPresetMenuOpen(false);
                      setDisplayMenuOpen(false);
                      setViewMenuOpen((prev) => !prev);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-[2px] px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6] ${
                      viewMenuOpen
                        ? 'bg-[#5a4a9f] text-white'
                        : 'text-zinc-200 hover:bg-[#2a263a]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Eye className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                      <span>View</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
                  </button>

                  {viewMenuOpen && (
                    <div className="absolute top-0 left-full z-50 pl-1">
                      <div
                        role="menu"
                        aria-label="Pedalboard View Options"
                        className="w-48 rounded-[4px] border-2 border-[#12101a] bg-[#181622] p-1 shadow-[inset_2px_2px_0_rgba(255,255,255,0.12),inset_-2px_-2px_0_rgba(0,0,0,0.6),0_16px_40px_rgba(0,0,0,0.9)]"
                      >
                        <div className="px-2.5 py-1 font-mono text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                          3D Studio Camera
                        </div>
                        {(
                          [
                            { id: 'studio', label: 'Full Studio' },
                            { id: 'stage', label: 'Stage (Pedals)' },
                            { id: 'amp', label: 'The Silencer (Cab 1)' },
                            { id: 'slimed', label: 'SlimeD (Cab 2)' },
                            { id: 'cab', label: 'Twin Cabs & Mics' },
                            { id: 'overhead', label: 'Top' },
                            { id: 'hero', label: 'Low' },
                            { id: 'focus', label: 'Focus' },
                          ] as const
                        ).map((cam) => {
                          const active = pedalboardViewMode === '3d' && cameraPreset === cam.id;
                          return (
                            <button
                              key={cam.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={active}
                              onClick={() => {
                                setActiveTab(
                                  cam.id === 'amp' || cam.id === 'slimed'
                                    ? '4140'
                                    : cam.id === 'cab'
                                      ? 'cabinet'
                                      : 'pedalboard'
                                );
                                setPedalboardViewMode('3d');
                                setCameraPreset(cam.id);
                                setCameraPresetTrigger((n) => n + 1);
                                setFileMenuOpen(false);
                                setViewMenuOpen(false);
                              }}
                              className={`flex w-full cursor-pointer items-center justify-between rounded-[2px] px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                                active
                                  ? 'bg-[#5a4a9f] text-white'
                                  : 'text-zinc-200 hover:bg-[#2a263a]'
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                {cam.id === 'focus' ? (
                                  <Focus className="h-3.5 w-3.5 text-cyan-300" />
                                ) : (
                                  <Camera className="h-3.5 w-3.5 text-cyan-300" />
                                )}
                                <span>{cam.label}</span>
                              </span>
                              {active && <Check className="h-3.5 w-3.5 text-emerald-300" />}
                            </button>
                          );
                        })}

                        <div className="my-1 h-px bg-[#2a263a]" />

                        <button
                          type="button"
                          role="menuitemcheckbox"
                          aria-checked={pedalboardViewMode === '2d'}
                          onClick={() => {
                            setPedalboardViewMode((prev) => (prev === '2d' ? '3d' : '2d'));
                            setFileMenuOpen(false);
                            setViewMenuOpen(false);
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between rounded-[2px] px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                            pedalboardViewMode === '2d'
                              ? 'bg-[#5a4a9f] text-white'
                              : 'text-zinc-200 hover:bg-[#2a263a]'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <Layers className="h-3.5 w-3.5 text-amber-300" />
                            <span>2D Board</span>
                          </span>
                          {pedalboardViewMode === '2d' && (
                            <Check className="h-3.5 w-3.5 text-emerald-300" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* File > Display (Windowed 1080p / Full Screen / Ultra HD / Integrated GPU) */}
                <div
                  className="relative mt-0.5"
                  onMouseEnter={() => {
                    setDisplayMenuOpen(true);
                    setInputMenuOpen(false);
                    setPresetMenuOpen(false);
                    setViewMenuOpen(false);
                  }}
                  onMouseLeave={() => setDisplayMenuOpen(false)}
                >
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={displayMenuOpen}
                    onClick={() => {
                      setInputMenuOpen(false);
                      setPresetMenuOpen(false);
                      setViewMenuOpen(false);
                      setDisplayMenuOpen((prev) => !prev);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-[2px] px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6] ${
                      displayMenuOpen
                        ? 'bg-[#5a4a9f] text-white'
                        : 'text-zinc-200 hover:bg-[#2a263a]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <SnesDisplayIcon className="h-3.5 w-3.5 shrink-0" />
                      <span>Display</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
                  </button>

                  {displayMenuOpen && (
                    <div className="absolute top-0 left-full z-50 pl-1">
                      <DisplaySubmenuPanel
                        windowMode={windowMode}
                        nativeFullscreenActive={nativeFullscreenActive}
                        settings={displaySettings}
                        resolvedGraphicsMode={resolvedGraphicsMode}
                        gpuInfo={gpuInfo}
                        onSetWindowMode={handleSetWindowMode}
                        onChangeSettings={handleChangeDisplaySettings}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Nintendo SNES 16-Bit Workspace Icon Tabs (Smooth 3D Studio Camera Focus in 3D mode / Classic Views in 2D mode) */}
          <nav aria-label="Workspace sections" className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('pedalboard');
                if (pedalboardViewMode === '3d') {
                  setCameraPreset('overhead');
                  setCameraPresetTrigger((n) => n + 1);
                }
              }}
              className={`${
                activeTab === 'pedalboard'
                  ? 'snes-btn-active text-white'
                  : 'snes-btn text-[#c8c4dc] hover:text-white'
              } inline-flex cursor-pointer items-center gap-1 rounded-[3px] px-2 py-1 font-snes text-[9px] font-bold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6]`}
              title="Flat top-down pedalboard view"
            >
              <SnesPedalIcon className="h-3.5 w-3.5 shrink-0" />
              <span>Pedals</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('4140');
                if (pedalboardViewMode === '3d') {
                  setCameraPreset(activeTab === '4140' && cameraPreset === 'amp' ? 'slimed' : 'amp');
                  setCameraPresetTrigger((n) => n + 1);
                }
              }}
              className={`${
                activeTab === '4140'
                  ? 'snes-btn-active text-white'
                  : 'snes-btn text-[#c8c4dc] hover:text-white'
              } inline-flex cursor-pointer items-center gap-1 rounded-[3px] px-2 py-1 font-snes text-[9px] font-bold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6]`}
              title="Click to focus The Silencer (Cab 1) / click again for SlimeD (Cab 2)"
            >
              <SnesAmpHeadIcon className="h-3.5 w-3.5 shrink-0" />
              <span>The Silencer</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('cabinet');
                if (pedalboardViewMode === '3d') {
                  setCameraPreset('cab');
                  setCameraPresetTrigger((n) => n + 1);
                }
              }}
              className={`${
                activeTab === 'cabinet'
                  ? 'snes-btn-active text-white'
                  : 'snes-btn text-[#c8c4dc] hover:text-white'
              } inline-flex cursor-pointer items-center gap-1 rounded-[3px] px-2 py-1 font-snes text-[9px] font-bold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6]`}
            >
              <SnesCabinetIcon className="h-3.5 w-3.5 shrink-0" />
              <span>Cabs &amp; Mics</span>
            </button>
          </nav>
          </div>

          {/* Top-Right SNES Console Control Bay: Preset + In Sig + In Trim + Out Trim + Noise Gate */}
          <div className="flex shrink-0 items-center justify-end gap-1.5">
            {presetStatusText ? (
              <span className="hidden max-w-[104px] truncate rounded-[3px] border-2 border-[#12101a] bg-[#2da35b]/20 px-1.5 py-1 font-snes text-[8.5px] text-emerald-300 2xl:inline-block">
                {presetStatusText}
              </span>
            ) : activePreset ? (
              <span
                title={`Active preset: ${activePreset.name}`}
                className="hidden max-w-[104px] truncate rounded-[3px] border-2 border-[#12101a] bg-[#232030] px-1.5 py-1 font-snes text-[8.5px] text-[#d6d2e8] 2xl:inline-block"
              >
                {activePreset.name}
              </span>
            ) : null}

            <div className="snes-bay flex items-center gap-1.5 rounded-[4px] px-1.5 py-1">
              <SnesAccentPixels className="hidden 2xl:inline-flex" />

              {/* Real-Time Input Signal Monitoring Meter & Monitor Toggle */}
              {engineRef.current && (
                <>
                  <InputSignalMeter
                    engine={engineRef.current}
                    audioRunning={audioRunning}
                    monitorEnabled={pipelineConfig.monitorEnabled}
                    onToggleMonitor={handleToggleMonitor}
                    integratedGpuMode={isIntegratedGpuMode}
                  />
                  <div aria-hidden="true" className="h-5 w-px bg-[#282538]" />
                </>
              )}

              {/* Input Trim Control */}
              <div className="flex items-center gap-1.5">
                <PedalKnob
                  id="header-input-trim"
                  label="Input Trim"
                  size={24}
                  readoutPlacement="bottom"
                  normalized={(pipelineConfig.inputGainDb + 12) / 24}
                  defaultNormalized={0.5}
                  formattedValue={`${pipelineConfig.inputGainDb >= 0 ? '+' : ''}${pipelineConfig.inputGainDb.toFixed(1)} dB`}
                  onChangeNormalized={(norm) => {
                    const db = Math.round((-12 + norm * 24) * 10) / 10;
                    handleChangeInputTrimDb(db);
                  }}
                />
                <div className="flex flex-col leading-none">
                  <span className="font-snes text-[8px] text-[#9b8fd6] whitespace-nowrap">
                    In Trim
                  </span>
                  <span className="mt-0.5 font-mono text-[9.5px] tabular-nums text-[#eceaf6] whitespace-nowrap">
                    {pipelineConfig.inputGainDb >= 0 ? '+' : ''}
                    {pipelineConfig.inputGainDb.toFixed(1)} dB
                  </span>
                </div>
              </div>

              <div aria-hidden="true" className="h-5 w-px bg-[#282538]" />

              {/* Output Trim Control */}
              <div className="flex items-center gap-1.5">
                <PedalKnob
                  id="header-output-trim"
                  label="Output Trim"
                  size={24}
                  readoutPlacement="bottom"
                  normalized={(pipelineConfig.outputGainDb + 12) / 24}
                  defaultNormalized={0.5}
                  formattedValue={`${pipelineConfig.outputGainDb >= 0 ? '+' : ''}${pipelineConfig.outputGainDb.toFixed(1)} dB`}
                  onChangeNormalized={(norm) => {
                    const db = Math.round((-12 + norm * 24) * 10) / 10;
                    handleChangeOutputTrimDb(db);
                  }}
                />
                <div className="flex flex-col leading-none">
                  <span className="font-snes text-[8px] text-[#9b8fd6] whitespace-nowrap">
                    Out Trim
                  </span>
                  <span className="mt-0.5 font-mono text-[9.5px] tabular-nums text-[#eceaf6] whitespace-nowrap">
                    {pipelineConfig.outputGainDb >= 0 ? '+' : ''}
                    {pipelineConfig.outputGainDb.toFixed(1)} dB
                  </span>
                </div>
              </div>

              <div aria-hidden="true" className="h-5 w-px bg-[#282538]" />

              {/* Hushmoney Noise Gate Circuit */}
              <div className="flex items-center gap-1.5">
                <PedalKnob
                  id="header-noise-gate"
                  label="Noise Gate Reduction"
                  size={24}
                  readoutPlacement="bottom"
                  normalized={Math.abs(params.reductionDb) / 70}
                  defaultNormalized={0}
                  formattedValue={`${params.reductionDb.toFixed(0)} dB`}
                  onChangeNormalized={(norm) => {
                    const nextReduction = Math.round(-(norm * 70));
                    handleChangeParams({ reductionDb: nextReduction });
                  }}
                />
                <div className="flex flex-col leading-none">
                  <div className="flex items-center gap-1">
                    <span className="font-snes text-[8px] text-[#9b8fd6]">
                      Gate
                    </span>
                    <button
                      type="button"
                      onClick={() => handleChangeParams({ bypassed: !params.bypassed })}
                      aria-pressed={!params.bypassed}
                      title={
                        params.bypassed
                          ? 'Noise Gate bypassed (click or press Space to enable)'
                          : gateState === 'closed' && audioRunning
                            ? 'Noise Gate clamped (click or press Space to bypass)'
                            : 'Noise Gate active (click or press Space to bypass)'
                      }
                      className={`${
                        params.bypassed ? 'snes-btn text-zinc-400' : 'snes-btn-active text-white'
                      } inline-flex cursor-pointer items-center gap-1 rounded-[2px] px-1 py-0.5 font-snes text-[7.5px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9b8fd6]`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full transition-all duration-75"
                        style={
                          params.bypassed
                            ? {
                                background:
                                  'radial-gradient(circle at 38% 35%, #ff8d8d 0%, #f02828 45%, #8f0808 100%)',
                                boxShadow: '0 0 6px rgba(255,40,40,0.85)',
                              }
                            : audioRunning && gateState === 'closed'
                              ? {
                                  background:
                                    'radial-gradient(circle at 38% 35%, #ff9b9b 0%, #ef2323 48%, #7f0707 100%)',
                                  boxShadow: '0 0 6px rgba(255,35,35,0.85)',
                                }
                              : {
                                  background:
                                    'radial-gradient(circle at 38% 35%, #ecffd0 0%, #84ff1a 45%, #2b9900 100%)',
                                  boxShadow: '0 0 7px rgba(132,255,26,0.9)',
                                }
                        }
                      />
                      <span>{params.bypassed ? 'Off' : 'On'}</span>
                    </button>
                  </div>
                  <span className="mt-0.5 font-mono text-[9.5px] tabular-nums text-zinc-200 whitespace-nowrap">
                    {params.bypassed ? 'Bypass' : `${params.reductionDb.toFixed(0)} dB`}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Loaded Clean Riff / Live PC Guitar Driver Bar */}
      <RiffTesterBar
        uploadedRiff={uploadedRiff}
        liveInputActive={pipelineConfig.inputSource === 'live'}
        liveInputLabel={liveInputLabel}
        liveInputChannel={liveInputChannel}
        tunerMuted={!cmoneyParams.bypassed && cmoneyParams.muted}
        exportingMp3={exportingMp3}
        exportStatus={exportStatus}
        exportError={exportError}
        onTogglePlayUploaded={handleTogglePlayUploaded}
        onRestartUploaded={handleRestartUploaded}
        onToggleLoopUploaded={handleToggleLoopUploaded}
        onExportMp3={() => void handleExportReampedMp3()}
        onChangeLiveChannel={handleChangeLiveChannel}
        onDisconnectLiveInput={() => void handleDisconnectLiveInput()}
      />

      {/* Main Stage (Unified Interactive 3D Recording Studio in 3D mode / Classic 2D Views when 2D Board is toggled) */}
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden">
        {pedalboardViewMode === '3d' || activeTab === 'pedalboard' ? (
          <Pedalboard
            cmoneyParams={cmoneyParams}
            mxr109Params={mxr109Params}
            phDoomParams={phDoomParams}
            phDoomTelemetry={phDoomTelemetry}
            vitaminDParams={vitaminDParams}
            vitaminDEnv={vitaminDEnv}
            vitaminDOverload={vitaminDOverload}
            bossMt2Params={bossMt2Params}
            bossChorusParams={bossChorusParams}
            bossDelayParams={bossDelayParams}
            bossReverbParams={bossReverbParams}
            tunerSnapshot={tunerSnapshot}
            audioRunning={audioRunning}
            cmoneySlot={cmoneySlot}
            mxr109Slot={mxr109Slot}
            phDoomSlot={phDoomSlot}
            vitaminDSlot={vitaminDSlot}
            bossMt2Slot={bossMt2Slot}
            bossChorusSlot={bossChorusSlot}
            bossDelaySlot={bossDelaySlot}
            bossReverbSlot={bossReverbSlot}
            onMovePedal={handleMovePedal}
            onTogglePedalPlacement={handleTogglePedalPlacement}
            onChangeCMoneyParams={handleChangeCMoneyParams}
            onChangeMxr109Params={handleChangeMxr109Params}
            onChangePhDoomParams={handleChangePhDoomParams}
            onChangeVitaminDParams={handleChangeVitaminDParams}
            onChangeBossMt2Params={handleChangeBossMt2Params}
            onChangeBossChorusParams={handleChangeBossChorusParams}
            onChangeBossDelayParams={handleChangeBossDelayParams}
            onChangeBossReverbParams={handleChangeBossReverbParams}
            onTogglePhDoomMode={handleTogglePhDoomMode}
            ampParams={ampParams}
            slimeDParams={slimeDParams}
            sm57Params={sm57Params}
            lct440Params={lct440Params}
            roomMicParams={roomMicParams}
            onChangeAmp={handleChangeAmpParams}
            onChangeSlimeD={handleChangeSlimeDParams}
            onChangeSm57={handleChangeSm57Params}
            onChangeLct440={handleChangeLct440Params}
            onChangeRoomMic={handleChangeRoomMicParams}
            onEqDetentClick={() => engineRef.current?.playUiDetentClick()}
            hdExpanded={isHdExpanded}
            fluidMode={!isFixedWindowedHd}
            viewMode={pedalboardViewMode}
            cameraPreset={cameraPreset}
            cameraPresetTrigger={cameraPresetTrigger}
            onCameraPresetChange={(preset) => {
              setCameraPreset(preset);
              if (preset === 'amp' || preset === 'slimed') setActiveTab('4140');
              else if (preset === 'cab' || preset === 'cab2' || preset === 'mic') setActiveTab('cabinet');
              else setActiveTab('pedalboard');
            }}
          />
        ) : activeTab === '4140' ? (
          <AmpHead4140
            params={ampParams}
            onChange={handleChangeAmpParams}
            integratedGpuMode={isIntegratedGpuMode}
            hdSharpness={displaySettings.hdSharpness}
            fluidMode={!isFixedWindowedHd}
          />
        ) : (
          <CabinetRoom
            ampParams={ampParams}
            sm57Params={sm57Params}
            lct440Params={lct440Params}
            roomMicParams={roomMicParams}
            audioRunning={audioRunning}
            onChangeAmp={handleChangeAmpParams}
            onChangeSm57={handleChangeSm57Params}
            onChangeLct440={handleChangeLct440Params}
            onChangeRoomMic={handleChangeRoomMicParams}
            integratedGpuMode={isIntegratedGpuMode}
            fluidMode={!isFixedWindowedHd}
          />
        )}

        {audioError && (
          <p className="mt-3 text-xs text-rose-400">{audioError}</p>
        )}
      </main>
    </div>
  );

  return (
    <>
      {isFixedWindowedHd ? (
        <div className="hd-windowed-backdrop flex h-screen w-screen flex-col items-center justify-center overflow-hidden p-2">
          <div
            className="relative shrink-0 overflow-hidden rounded-[6px] border-2 border-[#2e2a40] shadow-[0_28px_80px_rgba(0,0,0,0.92)]"
            style={{
              width: `${Math.round(fixedW * windowedFitScale)}px`,
              height: `${Math.round(fixedH * windowedFitScale)}px`,
            }}
          >
            <div
              style={{
                width: `${fixedW}px`,
                height: `${fixedH}px`,
                transform: windowedFitScale < 1 ? `scale(${windowedFitScale})` : undefined,
                transformOrigin: 'top left',
              }}
            >
              {studioShell}
            </div>
          </div>
        </div>
      ) : (
        studioShell
      )}

      {/* Save Preset Modal */}
      {savePresetModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-preset-title"
          onClick={() => setSavePresetModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              handleSavePreset(presetNameInput);
            }}
            className="w-full max-w-md rounded-xl border border-zinc-700/80 bg-[#12151c] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.9)]"
          >
            <div className="flex items-center justify-between">
              <h2
                id="save-preset-title"
                className="text-sm font-semibold text-zinc-100"
              >
                Save Rig Preset
              </h2>
              <button
                type="button"
                aria-label="Close save preset dialog"
                onClick={() => setSavePresetModalOpen(false)}
                className="cursor-pointer rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-1.5 text-xs text-zinc-400">
              Saves Input Trim, Output Trim, Noise Gate, pedal settings, Front/After Amp routing, and amplifier controls to local storage.
            </p>

            <div className="mt-4">
              <label
                htmlFor="preset-name-input"
                className="block text-xs font-medium text-zinc-300"
              >
                Preset Name
              </label>
              <input
                ref={presetNameInputRef}
                id="preset-name-input"
                type="text"
                maxLength={48}
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                placeholder="e.g. Modern Tight Rhythm"
                className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950/90 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/25"
              />
              {presetNameInput.trim() &&
                presets.some(
                  (p) => p.name.toLowerCase() === presetNameInput.trim().toLowerCase()
                ) && (
                  <p className="mt-1.5 text-[11px] text-amber-300/90">
                    A preset with this name already exists and will be overwritten.
                  </p>
                )}
            </div>

            {presets.length > 0 && (
              <div className="mt-4">
                <span className="block text-[11px] font-medium text-zinc-400">
                  Existing Presets (click to overwrite)
                </span>
                <div className="mt-1.5 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                  {presets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setPresetNameInput(preset.name)}
                      className="cursor-pointer rounded-md border border-zinc-700/80 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 transition-colors hover:border-zinc-500 hover:bg-zinc-800 hover:text-zinc-100"
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSavePresetModalOpen(false)}
                className="cursor-pointer rounded-lg border border-zinc-700/80 bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!presetNameInput.trim()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                <Save className="h-3.5 w-3.5" />
                <span>
                  {presetNameInput.trim() &&
                  presets.some(
                    (p) => p.name.toLowerCase() === presetNameInput.trim().toLowerCase()
                  )
                    ? 'Overwrite Preset'
                    : 'Save Preset'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
