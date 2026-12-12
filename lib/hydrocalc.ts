export type ContainerShape = 'cup' | 'tank' | 'bathtub' | 'drum' | 'bucket';

export type DimensionUnit = 'cm' | 'm';

export type FlowRateUnit = 'L/min' | 'L/sec' | 'm3/h';

export interface ContainerDimensions {
  // For bathtub (rectangular prism)
  length: number;
  width: number;
  // Shared height
  height: number;
  // For tank / drum (cylinder)
  diameter: number;
  // For cup / bucket (frustum)
  topDiameter: number;
  bottomDiameter: number;
}

export interface ContainerShapeMeta {
  id: ContainerShape;
  name: string;
  subtitle: string;
  formulaLabel: string;
  defaultDimensionsCm: ContainerDimensions;
}

export const CONTAINER_SHAPES: Record<ContainerShape, ContainerShapeMeta> = {
  cup: {
    id: 'cup',
    name: 'Gelas',
    subtitle: 'Kerucut terpancung',
    formulaLabel: 'πh/3 × (R₁² + R₁R₂ + R₂²)',
    defaultDimensionsCm: {
      length: 9,
      width: 9,
      height: 12.5,
      diameter: 8.5,
      topDiameter: 9.2,
      bottomDiameter: 6.4,
    },
  },
  tank: {
    id: 'tank',
    name: 'Tandon Air',
    subtitle: 'Silinder vertikal',
    formulaLabel: 'π × r² × t',
    defaultDimensionsCm: {
      length: 105,
      width: 105,
      height: 120,
      diameter: 103,
      topDiameter: 103,
      bottomDiameter: 103,
    },
  },
  bathtub: {
    id: 'bathtub',
    name: 'Bak Mandi',
    subtitle: 'Balok persegi panjang',
    formulaLabel: 'P × L × T',
    defaultDimensionsCm: {
      length: 100,
      width: 60,
      height: 55,
      diameter: 80,
      topDiameter: 80,
      bottomDiameter: 70,
    },
  },
  drum: {
    id: 'drum',
    name: 'Drum',
    subtitle: 'Silinder berusuk',
    formulaLabel: 'π × r² × t',
    defaultDimensionsCm: {
      length: 58,
      width: 58,
      height: 88,
      diameter: 58,
      topDiameter: 58,
      bottomDiameter: 58,
    },
  },
  bucket: {
    id: 'bucket',
    name: 'Ember',
    subtitle: 'Kerucut melebar',
    formulaLabel: 'πh/3 × (R₁² + R₁R₂ + R₂²)',
    defaultDimensionsCm: {
      length: 32,
      width: 32,
      height: 33,
      diameter: 30,
      topDiameter: 32,
      bottomDiameter: 24,
    },
  },
};

export interface ContainerPreset {
  id: string;
  label: string;
  capacityHint: string;
  shape: ContainerShape;
  dimensionsCm: Partial<ContainerDimensions>;
  suggestedFlowLpm?: number;
}

export const CONTAINER_PRESETS: ContainerPreset[] = [
  {
    id: 'gelas-350',
    label: 'Gelas 480 ml',
    capacityHint: '0.48 L',
    shape: 'cup',
    dimensionsCm: { topDiameter: 9.2, bottomDiameter: 6.4, height: 12.5 },
    suggestedFlowLpm: 1.5,
  },
  {
    id: 'ember-20',
    label: 'Ember 20 L',
    capacityHint: '20 L',
    shape: 'bucket',
    dimensionsCm: { topDiameter: 32, bottomDiameter: 24, height: 33 },
    suggestedFlowLpm: 12,
  },
  {
    id: 'drum-200',
    label: 'Drum 200 L',
    capacityHint: '232 L',
    shape: 'drum',
    dimensionsCm: { diameter: 58, height: 88 },
    suggestedFlowLpm: 15,
  },
  {
    id: 'bak-mandi',
    label: 'Bak Mandi',
    capacityHint: '330 L',
    shape: 'bathtub',
    dimensionsCm: { length: 100, width: 60, height: 55 },
    suggestedFlowLpm: 18,
  },
  {
    id: 'tandon-500',
    label: 'Tandon 500 L',
    capacityHint: '520 L',
    shape: 'tank',
    dimensionsCm: { diameter: 82, height: 99 },
    suggestedFlowLpm: 25,
  },
  {
    id: 'tandon-1000',
    label: 'Tandon 1000 L',
    capacityHint: '1.000 L',
    shape: 'tank',
    dimensionsCm: { diameter: 103, height: 120 },
    suggestedFlowLpm: 25,
  },
];

export interface FlowPreset {
  id: string;
  label: string;
  detail: string;
  flowLpm: number;
}

export const FLOW_PRESETS: FlowPreset[] = [
  { id: 'dispenser', label: 'Dispenser', detail: '1.5 L/mnt', flowLpm: 1.5 },
  { id: 'keran-kecil', label: 'Keran Kecil', detail: '6 L/mnt', flowLpm: 6 },
  { id: 'keran-rumah', label: 'Keran Standar', detail: '12 L/mnt', flowLpm: 12 },
  { id: 'selang-pompa', label: 'Selang Pompa', detail: '25 L/mnt', flowLpm: 25 },
  { id: 'jet-pump', label: 'Jet Pump', detail: '45 L/mnt', flowLpm: 45 },
];

export interface SavedConfiguration {
  id: string;
  name: string;
  shape: ContainerShape;
  dimensionsCm: ContainerDimensions;
  initialFillPercent: number;
  flowLpm: number;
  createdAt: number;
}

/**
 * Computes total container volume in Liters from dimensions in centimeters.
 */
export function calculateVolumeLiters(
  shape: ContainerShape,
  dimsCm: ContainerDimensions,
): number {
  const safe = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);

  if (shape === 'bathtub') {
    const cm3 = safe(dimsCm.length) * safe(dimsCm.width) * safe(dimsCm.height);
    return cm3 / 1000;
  }

  if (shape === 'tank' || shape === 'drum') {
    const r = safe(dimsCm.diameter) / 2;
    const cm3 = Math.PI * r * r * safe(dimsCm.height);
    return cm3 / 1000;
  }

  // cup or bucket (frustum)
  const rTop = safe(dimsCm.topDiameter) / 2;
  const rBot = safe(dimsCm.bottomDiameter) / 2;
  const h = safe(dimsCm.height);
  const cm3 = ((Math.PI * h) / 3) * (rTop * rTop + rTop * rBot + rBot * rBot);
  return cm3 / 1000;
}

/**
 * For frustum shapes (cup/bucket), maps volume fraction [0..1] to physical height fraction [0..1]
 * so the 3D water height reflects the true nonlinear volume of tapered walls.
 */
export function volumeRatioToHeightRatio(
  shape: ContainerShape,
  dimsCm: ContainerDimensions,
  volumeRatio: number,
): number {
  const clamped = Math.max(0, Math.min(1, volumeRatio));
  if (clamped === 0 || clamped === 1) return clamped;

  if (shape !== 'cup' && shape !== 'bucket') {
    return clamped;
  }

  const r1 = Math.max(0.1, dimsCm.bottomDiameter / 2);
  const r2 = Math.max(0.1, dimsCm.topDiameter / 2);
  if (Math.abs(r1 - r2) < 0.05) return clamped;

  // Binary search height ratio t in [0, 1] whose frustum volume equals clamped * fullVolume
  const fullFactor = r1 * r1 + r1 * r2 + r2 * r2;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) * 0.5;
    const rm = r1 + (r2 - r1) * mid;
    const vFactor = mid * (r1 * r1 + r1 * rm + rm * rm);
    if (vFactor / fullFactor < clamped) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) * 0.5;
}

export function convertToLitersPerMinute(value: number, unit: FlowRateUnit): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  switch (unit) {
    case 'L/min':
      return value;
    case 'L/sec':
      return value * 60;
    case 'm3/h':
      return (value * 1000) / 60;
  }
}

export function convertFromLitersPerMinute(lpm: number, unit: FlowRateUnit): number {
  if (!Number.isFinite(lpm) || lpm <= 0) return 0;
  switch (unit) {
    case 'L/min':
      return lpm;
    case 'L/sec':
      return lpm / 60;
    case 'm3/h':
      return (lpm * 60) / 1000;
  }
}

export function formatVolume(liters: number): string {
  if (!Number.isFinite(liters) || liters <= 0) return '0 L';
  if (liters < 1) {
    return `${Math.round(liters * 1000).toLocaleString('id-ID')} ml`;
  }
  if (liters < 10) {
    return `${liters.toLocaleString('id-ID', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    })} L`;
  }
  return `${liters.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  })} L`;
}

export function formatDurationClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '00:00:00';
  const rounded = Math.max(0, Math.ceil(totalSeconds));
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatDurationHuman(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return 'Sudah penuh';
  const rounded = Math.ceil(totalSeconds);
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;

  const parts: string[] = [];
  if (hrs > 0) parts.push(`${hrs} jam`);
  if (mins > 0) parts.push(`${mins} menit`);
  if (secs > 0 || parts.length === 0) parts.push(`${secs} detik`);
  return parts.join(' ');
}

export function formatFinishTime(secondsFromNow: number): string {
  if (!Number.isFinite(secondsFromNow) || secondsFromNow <= 0) return 'Sekarang';
  const target = new Date(Date.now() + secondsFromNow * 1000);
  return target.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

// Synthesized Web Audio helper (zero external MP3/WAV files)
let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playSoftClick(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(580, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  } catch {
    // ignore audio failure
  }
}

export function playCompletionChime(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  } catch {
    // ignore audio failure
  }
}
