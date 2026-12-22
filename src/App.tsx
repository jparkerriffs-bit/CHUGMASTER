import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Check, ChevronDown, ChevronRight, Mic, RefreshCw, Save, Trash2, Upload, X } from 'lucide-react';
import { AudioPipelineEngine, type PedalRoutingConfig } from './audio/AudioPipelineEngine';
import { IDLE_TUNER_SNAPSHOT } from './audio/pitchDetector';
import type {
  Amp4140Params,
  AudioDeviceInfo,
  CMoneyParams,
  LewittLct240Params,
  LiveInputChannel,
  Mxr109Params,
  PedalId,
  PipelineConfig,
  ShureSm57Params,
  SilencerParams,
  TelemetrySnapshot,
  TunerSnapshot,
  UploadedRiffState,
} from './audio/types';
import { AmpHead4140 } from './components/AmpHead4140';
import { CabinetRoom } from './components/CabinetRoom';
import { PedalKnob } from './components/PedalKnob';
import { Pedalboard, type BoardSlot } from './components/Pedalboard';
import { RiffTesterBar } from './components/RiffTesterBar';
import {
  clonePresetData,
  createPresetId,
  loadPresetsFromStorage,
  writePresetsToStorage,
  type PedalSlotsMap,
  type RigPreset,
  type RigPresetData,
} from './presets/presetStorage';

const DEFAULT_PARAMS: SilencerParams = {
  reductionDb: 0,
  bypassed: false,
};

const DEFAULT_CMONEY_PARAMS: CMoneyParams = {
  bypassed: false,
  muted: false,
  referenceHz: 440,
};

const DEFAULT_MXR109_PARAMS: Mxr109Params = {
  bypassed: false,
  band100: 0,
  band200: 0,
  band400: 0,
  band800: 0,
  band1k6: 0,
  band3k2: 0,
};

const DEFAULT_AMP_PARAMS: Amp4140Params = {
  powerOn: true,
  activeChannel: 2,
  channels: {
    1: { gain: 3.5, low: 5.5, mid: 5.0, high: 6.2, volume: 6.0 },
    2: { gain: 7.6, low: 6.2, mid: 4.5, high: 6.4, volume: 5.0 },
  },
  masterVolume: 7.0,
  presence: 5.8,
  resonance: 5.6,
};

const DEFAULT_SM57_PARAMS: ShureSm57Params = {
  enabled: true,
  irPosition: 'mesa-pos1',
  level: 0.85,
  posX: 0.295,
  posY: 0.26,
  axis: 0.22,
  distance: 0.14,
};

const DEFAULT_SM57_JAGUAR_PARAMS: ShureSm57Params = {
  enabled: true,
  irPosition: 'mesa-pos1',
  level: 0.85,
  posX: 0.705,
  posY: 0.26,
  axis: 0.22,
  distance: 0.14,
};

const DEFAULT_LCT440_BL_PARAMS: ShureSm57Params = {
  enabled: true,
  irPosition: 'mesa-pos1',
  level: 0.58,
  posX: 0.30,
  posY: 0.74,
  axis: 0.24,
  distance: 0.16,
};

const DEFAULT_LCT440_BR_PARAMS: ShureSm57Params = {
  enabled: true,
  irPosition: 'mesa-pos1',
  level: 0.58,
  posX: 0.70,
  posY: 0.74,
  axis: 0.24,
  distance: 0.16,
};

const DEFAULT_ROOM_MIC_PARAMS: LewittLct240Params = {
  enabled: true,
  mix: 0.3,
  distanceFt: 5.5,
  roomSizeSqFt: 110,
  polarPattern: 'wide-cardioid',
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
};

const DEFAULT_PRESET_DATA: RigPresetData = {
  inputGainDb: DEFAULT_CONFIG.inputGainDb,
  outputGainDb: DEFAULT_CONFIG.outputGainDb,
  hushmoney: DEFAULT_PARAMS,
  cmoney: DEFAULT_CMONEY_PARAMS,
  mxr109: DEFAULT_MXR109_PARAMS,
  amp: DEFAULT_AMP_PARAMS,
  slots: DEFAULT_PEDAL_SLOTS,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<'pedalboard' | '4140' | 'cabinet'>('pedalboard');
  const [params, setParams] = useState<SilencerParams>(DEFAULT_PARAMS);
  const [cmoneyParams, setCMoneyParams] = useState<CMoneyParams>(DEFAULT_CMONEY_PARAMS);
  const [mxr109Params, setMxr109Params] = useState<Mxr109Params>(DEFAULT_MXR109_PARAMS);
  const [ampParams, setAmpParams] = useState<Amp4140Params>(DEFAULT_AMP_PARAMS);
  const [sm57Params, setSm57Params] = useState<ShureSm57Params>(DEFAULT_SM57_PARAMS);
  const [sm57JaguarParams, setSm57JaguarParams] = useState<ShureSm57Params>(
    DEFAULT_SM57_JAGUAR_PARAMS
  );
  const [lct440BlParams, setLct440BlParams] = useState<ShureSm57Params>(
    DEFAULT_LCT440_BL_PARAMS
  );
  const [lct440BrParams, setLct440BrParams] = useState<ShureSm57Params>(
    DEFAULT_LCT440_BR_PARAMS
  );
  const [roomMicParams, setRoomMicParams] = useState<LewittLct240Params>(
    DEFAULT_ROOM_MIC_PARAMS
  );
  const [pipelineConfig, setPipelineConfig] = useState<PipelineConfig>(DEFAULT_CONFIG);

  const [audioRunning, setAudioRunning] = useState(false);
  const [gateState, setGateState] = useState<TelemetrySnapshot['gateState']>('closed');
  const [tunerSnapshot, setTunerSnapshot] = useState<TunerSnapshot>(IDLE_TUNER_SNAPSHOT);
  const [uploadedRiff, setUploadedRiff] = useState<UploadedRiffState>(INITIAL_UPLOADED_RIFF);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [inputMenuOpen, setInputMenuOpen] = useState(false);
  const [audioInputDevices, setAudioInputDevices] = useState<AudioDeviceInfo[]>([]);
  const [scanningDrivers, setScanningDrivers] = useState(false);
  const [selectedInputDeviceId, setSelectedInputDeviceId] = useState<string | undefined>(undefined);
  const [liveInputLabel, setLiveInputLabel] = useState<string | null>(null);
  const [liveInputChannel, setLiveInputChannel] = useState<LiveInputChannel>('ch1');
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

  const routing = useMemo<PedalRoutingConfig>(() => {
    const entries: Array<{ id: PedalId; slot: BoardSlot }> = [
      { id: 'cmoney', slot: cmoneySlot },
      { id: 'mxr109', slot: mxr109Slot },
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
  }, [cmoneySlot, mxr109Slot]);

  const engineRef = useRef<AudioPipelineEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new AudioPipelineEngine(
      DEFAULT_PARAMS,
      DEFAULT_CMONEY_PARAMS,
      DEFAULT_MXR109_PARAMS,
      DEFAULT_AMP_PARAMS,
      DEFAULT_SM57_PARAMS,
      DEFAULT_SM57_JAGUAR_PARAMS,
      DEFAULT_LCT440_BL_PARAMS,
      DEFAULT_LCT440_BR_PARAMS,
      DEFAULT_ROOM_MIC_PARAMS,
      DEFAULT_CONFIG,
      routing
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
      if (now - lastUiUpdate >= 65) {
        lastUiUpdate = now;
        setGateState(snapshot.gateState);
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

  // Close File, Input & Preset menus on outside click or Escape
  useEffect(() => {
    if (!fileMenuOpen) {
      setPresetMenuOpen(false);
      setInputMenuOpen(false);
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      if (fileMenuRef.current && !fileMenuRef.current.contains(e.target as Node)) {
        setFileMenuOpen(false);
        setPresetMenuOpen(false);
        setInputMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFileMenuOpen(false);
        setPresetMenuOpen(false);
        setInputMenuOpen(false);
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
      if (now - lastPoll >= 45) {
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

  const handleChangeAmpParams = useCallback((next: Amp4140Params) => {
    setAmpParams(next);
    engineRef.current?.updateAmpParams(next);
  }, []);

  const handleChangeSm57Params = useCallback((next: Partial<ShureSm57Params>) => {
    setSm57Params((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateSm57Params(next);
      return merged;
    });
  }, []);

  const handleChangeSm57JaguarParams = useCallback((next: Partial<ShureSm57Params>) => {
    setSm57JaguarParams((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateSm57JaguarParams(next);
      return merged;
    });
  }, []);

  const handleChangeLct440BlParams = useCallback((next: Partial<ShureSm57Params>) => {
    setLct440BlParams((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateLct440BlParams(next);
      return merged;
    });
  }, []);

  const handleChangeLct440BrParams = useCallback((next: Partial<ShureSm57Params>) => {
    setLct440BrParams((prev) => {
      const merged = { ...prev, ...next };
      engineRef.current?.updateLct440BrParams(next);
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
    if (pedal === 'cmoney') setCMoneySlot(slot);
    else setMxr109Slot(slot);
  }, []);

  const handleTogglePedalPlacement = useCallback(
    (pedal: PedalId) => {
      const slots: Record<PedalId, BoardSlot> = {
        cmoney: cmoneySlot,
        mxr109: mxr109Slot,
      };
      const curSlot = slots[pedal];
      const targetRow: 0 | 1 = curSlot.row === 0 ? 1 : 0;
      const usedCols = new Set(
        Object.values(slots)
          .filter((s) => s.row === targetRow)
          .map((s) => s.col)
      );
      for (let c = 0; c < 6; c++) {
        if (!usedCols.has(c)) {
          handleMovePedal(pedal, { row: targetRow, col: c });
          return;
        }
      }
    },
    [cmoneySlot, handleMovePedal, mxr109Slot]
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
        amp: ampParams,
        slots: {
          cmoney: cmoneySlot,
          mxr109: mxr109Slot,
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
      cmoneyParams,
      cmoneySlot,
      mxr109Params,
      mxr109Slot,
      params,
      pipelineConfig.inputGainDb,
      pipelineConfig.outputGainDb,
      presets,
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
    setAmpParams(cloned.amp);

    setCMoneySlot(cloned.slots.cmoney);
    setMxr109Slot(cloned.slots.mxr109);

    const engine = engineRef.current;
    if (engine) {
      engine.updateConfig({
        inputGainDb: cloned.inputGainDb,
        outputGainDb: cloned.outputGainDb,
      });
      engine.updateSilencerParams(cloned.hushmoney);
      engine.updateCMoneyParams(cloned.cmoney);
      engine.updateMxr109Params(cloned.mxr109);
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
      setSelectedInputDeviceId(info.deviceId ?? deviceId);
      setLiveInputLabel(info.label ?? fallbackLabel ?? 'PC Audio Driver');
      setLiveInputChannel(info.channel);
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
  }, []);

  const handleUploadRiffFile = useCallback(async (file: File) => {
    const engine = engineRef.current;
    if (!engine) return;

    try {
      setAudioError(null);
      setPipelineConfig((prev) => ({ ...prev, inputSource: 'uploaded' }));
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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') {
          return;
        }
        e.preventDefault();
        handleChangeParams({ bypassed: !params.bypassed });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleChangeParams, params.bypassed]);

  return (
    <div className="flex min-h-screen flex-col bg-[#0b0c0f] text-zinc-100">
      {/* Studio Top Bar */}
      <header className="border-b border-zinc-800/80 bg-[#0d0f13]">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-6 py-3.5">
          {/* Top-Left File > Menu */}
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
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-700/70 bg-zinc-900/90 px-3 py-1.5 text-xs font-semibold text-zinc-100 transition-colors hover:border-zinc-500 hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <span>File</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${
                  fileMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {fileMenuOpen && (
              <div
                role="menu"
                aria-label="File menu"
                className="absolute top-full left-0 z-50 mt-1.5 w-52 rounded-lg border border-zinc-700/80 bg-[#12151c] p-1 shadow-[0_16px_40px_rgba(0,0,0,0.85)]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onMouseEnter={() => {
                    setPresetMenuOpen(false);
                    setInputMenuOpen(false);
                  }}
                  onClick={() => {
                    setFileMenuOpen(false);
                    setPresetMenuOpen(false);
                    setInputMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Clean Riff</span>
                </button>

                {/* File > Input (PC Guitar / Audio Interface Drivers) */}
                <div
                  className="relative mt-0.5"
                  onMouseEnter={() => {
                    setInputMenuOpen(true);
                    setPresetMenuOpen(false);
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
                      setInputMenuOpen((prev) => !prev);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-md px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      inputMenuOpen
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-200 hover:bg-zinc-800/80'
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
                      setPresetMenuOpen((prev) => !prev);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-md px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      presetMenuOpen
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-200 hover:bg-zinc-800/80'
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
              </div>
            )}
          </div>

          <nav aria-label="Workspace sections" className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('pedalboard')}
              className={`cursor-pointer border-b-2 py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                activeTab === 'pedalboard'
                  ? 'border-emerald-400 text-zinc-100'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Pedals
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('4140')}
              className={`cursor-pointer border-b-2 py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                activeTab === '4140'
                  ? 'border-emerald-400 text-zinc-100'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Amplifier Head
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('cabinet')}
              className={`cursor-pointer border-b-2 py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                activeTab === 'cabinet'
                  ? 'border-emerald-400 text-zinc-100'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Cabinet Room
            </button>
          </nav>

          {/* Top-Right Preset Name + Input Trim + Out Trim + Hushmoney Noise Gate Circuit */}
          <div className="flex shrink-0 items-center justify-end gap-3.5">
            {presetStatusText ? (
              <span className="max-w-[130px] truncate rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-300">
                {presetStatusText}
              </span>
            ) : activePreset ? (
              <span
                title={`Active preset: ${activePreset.name}`}
                className="max-w-[130px] truncate rounded-md border border-zinc-800 bg-zinc-900/80 px-2 py-1 text-[11px] font-medium text-zinc-300"
              >
                {activePreset.name}
              </span>
            ) : null}

            <div className="flex items-center gap-3 rounded-lg border border-zinc-800/90 bg-zinc-950/85 px-2.5 py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
              {/* Input Trim Control */}
              <div className="flex items-center gap-2">
                <PedalKnob
                  id="header-input-trim"
                  label="Input Trim"
                  size={28}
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
                  <span className="font-mono text-[9px] font-bold tracking-wider text-zinc-400 uppercase">
                    In Trim
                  </span>
                  <span className="mt-0.5 font-mono text-[10px] tabular-nums text-zinc-200">
                    {pipelineConfig.inputGainDb >= 0 ? '+' : ''}
                    {pipelineConfig.inputGainDb.toFixed(1)} dB
                  </span>
                </div>
              </div>

              <div aria-hidden="true" className="h-6 w-px bg-zinc-800" />

              {/* Output Trim Control */}
              <div className="flex items-center gap-2">
                <PedalKnob
                  id="header-output-trim"
                  label="Output Trim"
                  size={28}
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
                  <span className="font-mono text-[9px] font-bold tracking-wider text-zinc-400 uppercase">
                    Out Trim
                  </span>
                  <span className="mt-0.5 font-mono text-[10px] tabular-nums text-zinc-200">
                    {pipelineConfig.outputGainDb >= 0 ? '+' : ''}
                    {pipelineConfig.outputGainDb.toFixed(1)} dB
                  </span>
                </div>
              </div>

              <div aria-hidden="true" className="h-6 w-px bg-zinc-800" />

              {/* Hushmoney Noise Gate Circuit */}
              <div className="flex items-center gap-2">
                <PedalKnob
                  id="header-noise-gate"
                  label="Noise Gate Reduction"
                  size={28}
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
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[9px] font-bold tracking-wider text-zinc-400 uppercase">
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
                      className={`inline-flex cursor-pointer items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[8.5px] font-bold tracking-wider uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                        params.bypassed
                          ? 'border-zinc-700/80 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                          : 'border-zinc-700 bg-zinc-900/95 text-zinc-200 hover:border-zinc-500'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full transition-all duration-75"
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
                  <span className="mt-0.5 font-mono text-[10px] tabular-nums text-zinc-200">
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
        onTogglePlayUploaded={handleTogglePlayUploaded}
        onRestartUploaded={handleRestartUploaded}
        onToggleLoopUploaded={handleToggleLoopUploaded}
        onChangeLiveChannel={handleChangeLiveChannel}
        onDisconnectLiveInput={() => void handleDisconnectLiveInput()}
      />

      {/* Main Stage */}
      <main
        className={`flex flex-1 flex-col items-center justify-center ${
          activeTab === 'pedalboard' ? 'px-6 py-8' : ''
        }`}
      >
        {activeTab === 'pedalboard' ? (
          <Pedalboard
            cmoneyParams={cmoneyParams}
            mxr109Params={mxr109Params}
            tunerSnapshot={tunerSnapshot}
            audioRunning={audioRunning}
            cmoneySlot={cmoneySlot}
            mxr109Slot={mxr109Slot}
            onMovePedal={handleMovePedal}
            onTogglePedalPlacement={handleTogglePedalPlacement}
            onChangeCMoneyParams={handleChangeCMoneyParams}
            onChangeMxr109Params={handleChangeMxr109Params}
            onEqDetentClick={() => engineRef.current?.playUiDetentClick()}
          />
        ) : activeTab === '4140' ? (
          <AmpHead4140
            params={ampParams}
            onChange={handleChangeAmpParams}
          />
        ) : (
          <CabinetRoom
            ampParams={ampParams}
            sm57Params={sm57Params}
            sm57JaguarParams={sm57JaguarParams}
            lct440BlParams={lct440BlParams}
            lct440BrParams={lct440BrParams}
            roomMicParams={roomMicParams}
            audioRunning={audioRunning}
            onChangeAmp={handleChangeAmpParams}
            onChangeSm57={handleChangeSm57Params}
            onChangeSm57Jaguar={handleChangeSm57JaguarParams}
            onChangeLct440Bl={handleChangeLct440BlParams}
            onChangeLct440Br={handleChangeLct440BrParams}
            onChangeRoomMic={handleChangeRoomMicParams}
          />
        )}

        {audioError && (
          <p className="mt-3 text-xs text-rose-400">{audioError}</p>
        )}
      </main>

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
    </div>
  );
}
