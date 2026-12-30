export type WindowMode = 'windowed' | 'fullscreen';

export type WindowedResolution = 'fluid' | '1280x720' | '1600x900' | '1920x1080';

export type GraphicsProfile = 'auto' | 'integrated-hd' | 'ultra-hd';

export type ResolvedGraphicsMode = 'integrated-hd' | 'ultra-hd';

export type HdSharpness = 'native' | 'crisp';

export type GpuHardwareTier = 'integrated' | 'dedicated' | 'software' | 'unknown';

export interface DetectedGpuInfo {
  renderer: string;
  vendor: string;
  shortName: string;
  tier: GpuHardwareTier;
  webglSupported: boolean;
  hardwareConcurrency: number;
  devicePixelRatio: number;
}

export interface DisplaySettings {
  windowedResolution: WindowedResolution;
  graphicsProfile: GraphicsProfile;
  hdSharpness: HdSharpness;
}

export interface WindowedResolutionSpec {
  id: WindowedResolution;
  label: string;
  shortLabel: string;
  width: number | null;
  height: number | null;
  badge: string;
}

export const WINDOWED_RESOLUTION_SPECS: ReadonlyArray<WindowedResolutionSpec> = [
  {
    id: 'fluid',
    label: 'Auto',
    shortLabel: 'Auto',
    width: null,
    height: null,
    badge: 'Auto',
  },
];

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  windowedResolution: 'fluid',
  graphicsProfile: 'ultra-hd',
  hdSharpness: 'crisp',
};

const STORAGE_KEY = 'rig_display_settings_v3';

const DEDICATED_GPU_RE =
  /nvidia|geforce|\brtx\b|\bgtx\b|quadro|tesla|radeon\s+rx|radeon\s+pro|radeon\s+r9|radeon\s+r7|firepro|intel.*arc\s+a\d/i;

const SOFTWARE_GPU_RE =
  /swiftshader|llvmpipe|softpipe|microsoft basic render|mesa.*offscreen|software/i;

const INTEGRATED_GPU_RE =
  /intel|uhd|iris|hd graphics|radeon\(tm\)\s+graphics|radeon\s+vega|radeon\s+780m|radeon\s+680m|radeon\s+610m|amd\s+radeon\s+graphics|apple\s+m\d|apple\s+gpu|adreno|mali|powervr|mesa\s+intel|amd\s+ryzen/i;

function formatGpuShortName(rawRenderer: string, rawVendor: string): string {
  const cleaned = rawRenderer
    .replace(/^ANGLE\s*\([^,]+,\s*/i, '')
    .replace(/\s*\(0x[0-9a-f]+\)/gi, '')
    .replace(/\s*Direct3D\d+.*$/i, '')
    .replace(/\s*vs_\d+_\d+.*$/i, '')
    .replace(/\s*OpenGL.*$/i, '')
    .replace(/\s*Vulkan.*$/i, '')
    .replace(/\s*Metal.*$/i, '')
    .replace(/\)+$/g, '')
    .trim();

  if (cleaned && cleaned.length >= 3 && !/^webgl/i.test(cleaned)) {
    return cleaned.length > 40 ? `${cleaned.slice(0, 39).trim()}…` : cleaned;
  }

  if (rawVendor && !/google inc/i.test(rawVendor)) {
    return rawVendor.slice(0, 36);
  }

  return 'Standard System Graphics';
}

export function detectGpuHardware(): DetectedGpuInfo {
  const hardwareConcurrency =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 4;
  const devicePixelRatio =
    typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number'
      ? Math.round(window.devicePixelRatio * 100) / 100
      : 1;

  if (typeof document === 'undefined') {
    return {
      renderer: 'Unknown',
      vendor: 'Unknown',
      shortName: 'Integrated Graphics',
      tier: 'integrated',
      webglSupported: false,
      hardwareConcurrency,
      devicePixelRatio,
    };
  }

  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2', { powerPreference: 'low-power', failIfMajorPerformanceCaveat: false }) as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl', { powerPreference: 'low-power', failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null);

    if (!gl) {
      return {
        renderer: 'Canvas 2D / Software',
        vendor: 'System',
        shortName: 'Integrated / 2D Graphics',
        tier: 'software',
        webglSupported: false,
        hardwareConcurrency,
        devicePixelRatio,
      };
    }

    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(
      debugInfo
        ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER) || 'WebGL Graphics'
    );
    const vendor = String(
      debugInfo
        ? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL)
        : gl.getParameter(gl.VENDOR) || 'System'
    );

    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();

    const combined = `${vendor} ${renderer}`;
    let tier: GpuHardwareTier = 'unknown';
    if (SOFTWARE_GPU_RE.test(combined)) {
      tier = 'software';
    } else if (DEDICATED_GPU_RE.test(combined)) {
      tier = 'dedicated';
    } else if (INTEGRATED_GPU_RE.test(combined)) {
      tier = 'integrated';
    } else if (hardwareConcurrency <= 6) {
      tier = 'integrated';
    }

    return {
      renderer,
      vendor,
      shortName: formatGpuShortName(renderer, vendor),
      tier,
      webglSupported: true,
      hardwareConcurrency,
      devicePixelRatio,
    };
  } catch {
    return {
      renderer: 'Integrated Graphics',
      vendor: 'System',
      shortName: 'Integrated Graphics',
      tier: 'integrated',
      webglSupported: false,
      hardwareConcurrency,
      devicePixelRatio,
    };
  }
}

export function resolveGraphicsMode(
  profile: GraphicsProfile,
  gpu: DetectedGpuInfo
): ResolvedGraphicsMode {
  if (profile === 'integrated-hd') return 'integrated-hd';
  if (profile === 'ultra-hd') return 'ultra-hd';
  // Auto: use low-overhead Integrated HD on integrated/software GPUs so Web Audio stays glitch-free
  if (gpu.tier === 'integrated' || gpu.tier === 'software' || !gpu.webglSupported) {
    return 'integrated-hd';
  }
  return 'ultra-hd';
}

export function loadDisplaySettings(): DisplaySettings {
  if (typeof window === 'undefined') return DEFAULT_DISPLAY_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_DISPLAY_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<DisplaySettings>;
    const validProfiles: GraphicsProfile[] = ['auto', 'integrated-hd', 'ultra-hd'];
    const validSharpness: HdSharpness[] = ['native', 'crisp'];
    return {
      windowedResolution: 'fluid',
      graphicsProfile: validProfiles.includes(parsed.graphicsProfile as GraphicsProfile)
        ? (parsed.graphicsProfile as GraphicsProfile)
        : DEFAULT_DISPLAY_SETTINGS.graphicsProfile,
      hdSharpness: validSharpness.includes(parsed.hdSharpness as HdSharpness)
        ? (parsed.hdSharpness as HdSharpness)
        : DEFAULT_DISPLAY_SETTINGS.hdSharpness,
    };
  } catch {
    return DEFAULT_DISPLAY_SETTINGS;
  }
}

export function saveDisplaySettings(settings: DisplaySettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function getResolutionSpec(res: WindowedResolution): WindowedResolutionSpec {
  return (
    WINDOWED_RESOLUTION_SPECS.find((s) => s.id === res) ?? WINDOWED_RESOLUTION_SPECS[0]
  );
}
