'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { MotionConfig, motion } from 'motion/react';
import {
  Bath,
  Bookmark,
  CheckCircle2,
  CupSoda,
  Cylinder,
  Droplet,
  Droplets,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  Square,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import ContainerViewport3D from '@/components/ContainerViewport3D';
import {
  CONTAINER_PRESETS,
  CONTAINER_SHAPES,
  ContainerDimensions,
  ContainerPreset,
  ContainerShape,
  DimensionUnit,
  FLOW_PRESETS,
  FlowRateUnit,
  SavedConfiguration,
  calculateVolumeLiters,
  convertFromLitersPerMinute,
  convertToLitersPerMinute,
  formatDurationClock,
  formatDurationHuman,
  formatFinishTime,
  formatVolume,
  playCompletionChime,
  playSoftClick,
} from '@/lib/hydrocalc';

const STORAGE_KEY = 'hydrocalc_saved_configs_v1';

const SHAPE_LIST: {
  id: ContainerShape;
  label: string;
  desc: string;
}[] = [
  { id: 'cup', label: 'Gelas', desc: 'Tapered glass' },
  { id: 'tank', label: 'Tandon Air', desc: 'Silinder' },
  { id: 'bathtub', label: 'Bak Mandi', desc: 'Balok' },
  { id: 'drum', label: 'Drum', desc: 'Tabung berusuk' },
  { id: 'bucket', label: 'Ember', desc: 'Kerucut melebar' },
];

function ShapeIcon({
  shape,
  className,
}: {
  shape: ContainerShape;
  className?: string;
}) {
  switch (shape) {
    case 'cup':
      return <CupSoda className={className} />;
    case 'tank':
      return <Cylinder className={className} />;
    case 'bathtub':
      return <Bath className={className} />;
    case 'drum':
      return <Droplets className={className} />;
    case 'bucket':
      return <Droplet className={className} />;
  }
}

const emptySubscribe = () => () => {};

export default function HydroCalcApp() {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  // Core container state
  const [shape, setShape] = useState<ContainerShape>('cup');
  const [dimensionsCm, setDimensionsCm] = useState<ContainerDimensions>(
    CONTAINER_SHAPES.cup.defaultDimensionsCm,
  );
  const [dimUnit, setDimUnit] = useState<DimensionUnit>('cm');
  const [initialFillPercent, setInitialFillPercent] = useState<number>(25);

  // Flow rate state
  const [flowMode, setFlowMode] = useState<'direct' | 'calibrate'>('direct');
  const [flowLpm, setFlowLpm] = useState<number>(1.5);
  const [flowUnit, setFlowUnit] = useState<FlowRateUnit>('L/min');

  // Calibration helper state
  const [calVolumeLiters, setCalVolumeLiters] = useState<number>(10);
  const [calSeconds, setCalSeconds] = useState<number>(40);
  const [calStopwatchRunning, setCalStopwatchRunning] = useState<boolean>(false);
  const [calElapsedMs, setCalElapsedMs] = useState<number>(0);
  const calStartRef = useRef<number>(0);

  // Countdown timer state
  const [timerStatus, setTimerStatus] = useState<
    'idle' | 'running' | 'paused' | 'completed'
  >('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [simulationSpeed, setSimulationSpeed] = useState<1 | 10 | 60>(1);
  const timerLastTickRef = useRef<number>(0);

  // Audio & 3D controls
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(true);
  const [resetSignal, setResetSignal] = useState<number>(0);

  // Saved configurations (localStorage)
  const [savedConfigs, setSavedConfigs] = useState<SavedConfiguration[]>([]);
  const [saveNameInput, setSaveNameInput] = useState<string>('');
  const [showSaveBar, setShowSaveBar] = useState<boolean>(false);
  const saveInputRef = useRef<HTMLInputElement | null>(null);

  // Load saved configurations on mount
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setSavedConfigs(parsed);
          }
        }
      } catch {
        // ignore storage errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Derived volumes & fill duration
  const totalVolumeLiters = useMemo(
    () => calculateVolumeLiters(shape, dimensionsCm),
    [shape, dimensionsCm],
  );

  const initialVolumeLiters = useMemo(
    () => totalVolumeLiters * (initialFillPercent / 100),
    [totalVolumeLiters, initialFillPercent],
  );

  const remainingToFillAtStartLiters = useMemo(
    () => Math.max(0, totalVolumeLiters - initialVolumeLiters),
    [totalVolumeLiters, initialVolumeLiters],
  );

  const totalSecondsNeeded = useMemo(() => {
    if (flowLpm <= 0 || remainingToFillAtStartLiters <= 0) return 0;
    return (remainingToFillAtStartLiters / flowLpm) * 60;
  }, [flowLpm, remainingToFillAtStartLiters]);

  const remainingSeconds = useMemo(() => {
    if (timerStatus === 'completed') return 0;
    return Math.max(0, totalSecondsNeeded - elapsedSeconds);
  }, [timerStatus, totalSecondsNeeded, elapsedSeconds]);

  const liveFillPercent = useMemo(() => {
    if (timerStatus === 'completed') return 100;
    if (totalVolumeLiters <= 0) return initialFillPercent;
    if (totalSecondsNeeded <= 0) return initialFillPercent >= 100 ? 100 : initialFillPercent;
    const progress = Math.min(1, elapsedSeconds / totalSecondsNeeded);
    return Math.min(
      100,
      initialFillPercent + (100 - initialFillPercent) * progress,
    );
  }, [
    timerStatus,
    totalVolumeLiters,
    totalSecondsNeeded,
    elapsedSeconds,
    initialFillPercent,
  ]);

  const liveVolumeLiters = useMemo(
    () => totalVolumeLiters * (liveFillPercent / 100),
    [totalVolumeLiters, liveFillPercent],
  );

  // Countdown interval loop
  useEffect(() => {
    if (timerStatus !== 'running') return;
    timerLastTickRef.current = performance.now();

    const interval = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - timerLastTickRef.current) / 1000;
      timerLastTickRef.current = now;

      setElapsedSeconds((prev) => {
        const next = prev + dt * simulationSpeed;
        if (totalSecondsNeeded > 0 && next >= totalSecondsNeeded) {
          setTimerStatus('completed');
          playCompletionChime(sfxEnabled);
          return totalSecondsNeeded;
        }
        return next;
      });
    }, 100);

    return () => window.clearInterval(interval);
  }, [timerStatus, totalSecondsNeeded, sfxEnabled, simulationSpeed]);

  // Calibration stopwatch loop
  useEffect(() => {
    if (!calStopwatchRunning) return;
    calStartRef.current = performance.now() - calElapsedMs;
    const id = window.setInterval(() => {
      setCalElapsedMs(performance.now() - calStartRef.current);
    }, 50);
    return () => window.clearInterval(id);
  }, [calStopwatchRunning, calElapsedMs]);

  const resetTimerProgress = useCallback(() => {
    setTimerStatus('idle');
    setElapsedSeconds(0);
  }, []);

  const handleSelectShape = (nextShape: ContainerShape) => {
    playSoftClick(sfxEnabled);
    setShape(nextShape);
    setDimensionsCm(CONTAINER_SHAPES[nextShape].defaultDimensionsCm);
    if (nextShape === 'cup' && flowLpm > 10) {
      setFlowLpm(1.5);
    } else if (nextShape !== 'cup' && flowLpm < 3) {
      setFlowLpm(12);
    }
    resetTimerProgress();
  };

  const handleApplyPreset = (preset: ContainerPreset) => {
    playSoftClick(sfxEnabled);
    setShape(preset.shape);
    setDimensionsCm({
      ...CONTAINER_SHAPES[preset.shape].defaultDimensionsCm,
      ...preset.dimensionsCm,
    });
    if (preset.suggestedFlowLpm) {
      setFlowLpm(preset.suggestedFlowLpm);
    }
    resetTimerProgress();
  };

  const handleDimensionChange = (
    key: keyof ContainerDimensions,
    rawInput: string,
  ) => {
    const parsed = parseFloat(rawInput);
    const valCm = Number.isFinite(parsed)
      ? Math.max(0, dimUnit === 'm' ? parsed * 100 : parsed)
      : 0;
    setDimensionsCm((prev) => ({
      ...prev,
      [key]: valCm,
    }));
    resetTimerProgress();
  };

  const formatDimForInput = (valCm: number): string => {
    const converted = dimUnit === 'm' ? valCm / 100 : valCm;
    return Number(converted.toFixed(3)).toString();
  };

  const handleInitialFillChange = (nextPct: number) => {
    const clamped = Math.max(0, Math.min(99, Math.round(nextPct)));
    setInitialFillPercent(clamped);
    resetTimerProgress();
  };

  const handleFlowInputChange = (rawInput: string) => {
    const val = parseFloat(rawInput);
    const nextLpm = Number.isFinite(val)
      ? convertToLitersPerMinute(val, flowUnit)
      : 0;
    setFlowLpm(Math.max(0, nextLpm));
    resetTimerProgress();
  };

  const flowDisplayValue = useMemo(() => {
    const v = convertFromLitersPerMinute(flowLpm, flowUnit);
    return Number(v.toFixed(3)).toString();
  }, [flowLpm, flowUnit]);

  const calibratedLpm = useMemo(() => {
    if (calVolumeLiters <= 0 || calSeconds <= 0) return 0;
    return (calVolumeLiters / calSeconds) * 60;
  }, [calVolumeLiters, calSeconds]);

  const handleApplyCalibration = () => {
    if (calibratedLpm <= 0) return;
    playSoftClick(sfxEnabled);
    setFlowLpm(Number(calibratedLpm.toFixed(2)));
    setFlowMode('direct');
    resetTimerProgress();
  };

  const handleToggleTimer = () => {
    playSoftClick(sfxEnabled);
    if (totalSecondsNeeded <= 0) return;

    if (timerStatus === 'running') {
      setTimerStatus('paused');
    } else if (timerStatus === 'completed') {
      setElapsedSeconds(0);
      setTimerStatus('running');
    } else {
      setTimerStatus('running');
    }
  };

  const handleResetAll = () => {
    playSoftClick(sfxEnabled);
    setShape('cup');
    setDimensionsCm(CONTAINER_SHAPES.cup.defaultDimensionsCm);
    setDimUnit('cm');
    setInitialFillPercent(25);
    setFlowLpm(1.5);
    setFlowUnit('L/min');
    resetTimerProgress();
    setResetSignal((n) => n + 1);
  };

  const handleOpenSaveBar = () => {
    playSoftClick(sfxEnabled);
    setShowSaveBar(true);
    setSaveNameInput(
      `${CONTAINER_SHAPES[shape].name} ${formatVolume(totalVolumeLiters)}`,
    );
    window.setTimeout(() => saveInputRef.current?.focus(), 60);
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName =
      saveNameInput.trim() ||
      `${CONTAINER_SHAPES[shape].name} ${formatVolume(totalVolumeLiters)}`;
    const newEntry: SavedConfiguration = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      shape,
      dimensionsCm,
      initialFillPercent,
      flowLpm,
      createdAt: Date.now(),
    };
    const nextList = [newEntry, ...savedConfigs].slice(0, 12);
    setSavedConfigs(nextList);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    } catch {
      // ignore storage errors
    }
    playSoftClick(sfxEnabled);
    setShowSaveBar(false);
    setSaveNameInput('');
  };

  const handleLoadSaved = (item: SavedConfiguration) => {
    playSoftClick(sfxEnabled);
    setShape(item.shape);
    setDimensionsCm(item.dimensionsCm);
    setInitialFillPercent(item.initialFillPercent);
    setFlowLpm(item.flowLpm);
    resetTimerProgress();
  };

  const handleDeleteSaved = (id: string) => {
    playSoftClick(sfxEnabled);
    const nextList = savedConfigs.filter((c) => c.id !== id);
    setSavedConfigs(nextList);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
    } catch {
      // ignore storage errors
    }
  };

  const shapeMeta = CONTAINER_SHAPES[shape];

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#FAF7F2] text-[#18181B]">
        {/* Top Bar (Strict 3-zone contract) */}
        <header className="border-b-2 border-[#18181B] bg-[#FAF7F2]">
          <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-4 py-4 sm:px-6 lg:px-8">
            <a
              href="#"
              className="font-display text-xl font-extrabold tracking-tight text-[#18181B] whitespace-nowrap shrink-0"
            >
              HydroCalc
            </a>

            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600">
              <a
                href="#wadah-3d"
                className="hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0"
              >
                Wadah 3D
              </a>
              <a
                href="#konfigurasi"
                className="hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0"
              >
                Konfigurasi
              </a>
              <a
                href="#countdown"
                className="hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0"
              >
                Countdown
              </a>
              <a
                href="#tersimpan"
                className="hover:text-[#18181B] transition-colors whitespace-nowrap shrink-0"
              >
                Tersimpan
              </a>
            </nav>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleOpenSaveBar}
                className="inline-flex items-center gap-2 rounded-xl border-2 border-[#18181B] bg-white px-4 py-2 text-sm font-semibold text-[#18181B] shadow-[0_2px_0_#18181B] transition-transform hover:-translate-y-0.5 active:translate-y-0 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Bookmark className="h-4 w-4" />
                Simpan Wadah
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
          {/* Compact Hero Intro */}
          <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1
                className="font-display text-2xl font-extrabold tracking-tight text-[#18181B] sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                Kalkulator &amp; Simulasi 3D Pengisian Air
              </h1>
              <p className="mt-1 text-sm text-zinc-600">
                Pilih bentuk wadah, atur isi awal serta debit air, dan pantau
                simulasi pengisian secara real-time.
              </p>
            </div>
            <div className="text-xs font-medium text-zinc-500 whitespace-nowrap shrink-0">
              Rumus aktif: <span className="font-mono text-[#18181B]">{shapeMeta.formulaLabel}</span>
            </div>
          </div>

          {/* Primary 2-Column Split */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
            {/* LEFT PANEL: 3D Container Showcase */}
            <section
              id="wadah-3d"
              className="flex flex-col justify-between rounded-3xl border-2 border-[#18181B] bg-[#D9F0F7] p-4 sm:p-5 lg:col-span-5"
            >
              {/* Top Helper & Shape Label */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="rounded-xl border-2 border-[#18181B] bg-white px-3 py-1.5 text-xs font-medium text-[#18181B]">
                  Seret untuk putar 360° · Scroll untuk zoom
                </div>
                <span className="text-xs font-semibold text-zinc-700">
                  {shapeMeta.name} · {shapeMeta.subtitle}
                </span>
              </div>

              {/* 3D Canvas Container */}
              <div className="relative my-3 h-[340px] w-full sm:h-[400px] lg:min-h-[420px] lg:flex-1">
                <ContainerViewport3D
                  shape={shape}
                  dimensionsCm={dimensionsCm}
                  fillPercent={liveFillPercent}
                  isRunning={timerStatus === 'running'}
                  resetSignal={resetSignal}
                />
              </div>

              {/* 3D Quick Action Buttons */}
              <div className="mb-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    playSoftClick(sfxEnabled);
                    setResetSignal((n) => n + 1);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#18181B] bg-white px-3.5 py-2 text-xs font-semibold text-[#18181B] transition-colors hover:bg-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Sudut
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playSoftClick(sfxEnabled);
                    handleInitialFillChange(0);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#18181B] bg-white px-3.5 py-2 text-xs font-semibold text-[#18181B] transition-colors hover:bg-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Droplet className="h-3.5 w-3.5" />
                  Kosongkan (0%)
                </button>
                <button
                  type="button"
                  onClick={() => setSfxEnabled((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#18181B] bg-white px-3.5 py-2 text-xs font-semibold text-[#18181B] transition-colors hover:bg-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {sfxEnabled ? (
                    <Volume2 className="h-3.5 w-3.5 text-sky-600" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5 text-zinc-400" />
                  )}
                  {sfxEnabled ? 'Alarm On' : 'Alarm Off'}
                </button>
              </div>

              {/* Bottom Crisp Readout Card */}
              <div className="rounded-2xl border-2 border-[#18181B] bg-white p-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-zinc-500">
                      Status Wadah · Kapasitas {formatVolume(totalVolumeLiters)}
                    </div>
                    <div className="mt-0.5 font-display text-base font-bold text-[#18181B] tabular-nums">
                      Terisi {liveFillPercent.toFixed(1)}% (
                      {formatVolume(liveVolumeLiters)})
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-600 tabular-nums">
                      Sisa ruang:{' '}
                      {formatVolume(
                        Math.max(0, totalVolumeLiters - liveVolumeLiters),
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-medium text-zinc-500">
                      Estimasi Penuh
                    </div>
                    <div className="mt-0.5 font-mono text-xl font-bold text-[#18181B] tabular-nums">
                      {remainingSeconds <= 0
                        ? 'Penuh'
                        : formatDurationClock(remainingSeconds)}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* RIGHT PANEL: Configurator + Countdown Card */}
            <div className="flex flex-col gap-5 lg:col-span-7">
              {/* Top Config Card */}
              <section
                id="konfigurasi"
                className="rounded-3xl border-2 border-[#18181B] bg-white p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-200">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#18181B]">
                      Atur Wadah &amp; Debit Air
                    </h2>
                    <p className="text-xs text-zinc-500">
                      Ubah bentuk wadah, ukuran, isi awal, dan kecepatan aliran
                      air.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetAll}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#18181B] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#18181B] hover:bg-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Default
                  </button>
                </div>

                {/* 1. PILIH BENTUK WADAH */}
                <div className="mt-5">
                  <label className="block text-xs font-bold tracking-wide text-zinc-700">
                    Pilih Bentuk Wadah (Model 3D)
                  </label>
                  <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    {SHAPE_LIST.map((item) => {
                      const active = shape === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectShape(item.id)}
                          className={`flex flex-col items-start gap-1 rounded-2xl border-2 p-3 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-[#18181B] bg-[#18181B] text-white shadow-[0_2px_0_#0284c7]'
                              : 'border-[#18181B] bg-white text-[#18181B] hover:bg-[#FAF7F2]'
                          }`}
                        >
                          <ShapeIcon
                            shape={item.id}
                            className={`h-5 w-5 ${
                              active ? 'text-[#7dd3fc]' : 'text-sky-600'
                            }`}
                          />
                          <span className="mt-1 text-sm font-bold leading-tight whitespace-nowrap">
                            {item.label}
                          </span>
                          <span
                            className={`text-[11px] leading-tight ${
                              active ? 'text-zinc-300' : 'text-zinc-500'
                            }`}
                          >
                            {item.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. PRESET UKURAN CEPAT */}
                <div className="mt-5">
                  <div className="text-xs font-bold tracking-wide text-zinc-700">
                    Preset Ukuran Umum
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {CONTAINER_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleApplyPreset(preset)}
                        className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#18181B] bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#D9F0F7] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>{preset.label}</span>
                        <span className="text-zinc-500 font-mono">
                          ({preset.capacityHint})
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. DIMENSI WADAH */}
                <div className="mt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold tracking-wide text-zinc-700">
                      Dimensi Wadah
                    </span>
                    <div className="flex items-center gap-1 rounded-xl border-2 border-[#18181B] bg-[#FAF7F2] p-0.5">
                      {(['cm', 'm'] as DimensionUnit[]).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => {
                            playSoftClick(sfxEnabled);
                            setDimUnit(u);
                          }}
                          className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            dimUnit === u
                              ? 'bg-[#18181B] text-white'
                              : 'text-zinc-600 hover:text-[#18181B]'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {shape === 'bathtub' && (
                      <>
                        <DimensionField
                          label={`Panjang (${dimUnit})`}
                          value={formatDimForInput(dimensionsCm.length)}
                          onChange={(v) => handleDimensionChange('length', v)}
                        />
                        <DimensionField
                          label={`Lebar (${dimUnit})`}
                          value={formatDimForInput(dimensionsCm.width)}
                          onChange={(v) => handleDimensionChange('width', v)}
                        />
                        <DimensionField
                          label={`Tinggi (${dimUnit})`}
                          value={formatDimForInput(dimensionsCm.height)}
                          onChange={(v) => handleDimensionChange('height', v)}
                        />
                      </>
                    )}

                    {(shape === 'tank' || shape === 'drum') && (
                      <>
                        <DimensionField
                          label={`Diameter (${dimUnit})`}
                          value={formatDimForInput(dimensionsCm.diameter)}
                          onChange={(v) => handleDimensionChange('diameter', v)}
                        />
                        <DimensionField
                          label={`Tinggi (${dimUnit})`}
                          value={formatDimForInput(dimensionsCm.height)}
                          onChange={(v) => handleDimensionChange('height', v)}
                        />
                        <div className="flex flex-col justify-center rounded-2xl border-2 border-dashed border-zinc-300 bg-[#FAF7F2] px-3.5 py-2.5">
                          <span className="text-[11px] font-medium text-zinc-500">
                            Kapasitas Total
                          </span>
                          <span className="font-mono text-base font-bold text-[#18181B] tabular-nums">
                            {formatVolume(totalVolumeLiters)}
                          </span>
                        </div>
                      </>
                    )}

                    {(shape === 'cup' || shape === 'bucket') && (
                      <>
                        <DimensionField
                          label={`Diameter Atas (${dimUnit})`}
                          value={formatDimForInput(dimensionsCm.topDiameter)}
                          onChange={(v) =>
                            handleDimensionChange('topDiameter', v)
                          }
                        />
                        <DimensionField
                          label={`Diameter Bawah (${dimUnit})`}
                          value={formatDimForInput(dimensionsCm.bottomDiameter)}
                          onChange={(v) =>
                            handleDimensionChange('bottomDiameter', v)
                          }
                        />
                        <DimensionField
                          label={`Tinggi (${dimUnit})`}
                          value={formatDimForInput(dimensionsCm.height)}
                          onChange={(v) => handleDimensionChange('height', v)}
                        />
                      </>
                    )}
                  </div>
                </div>

                {/* 4. PENGATURAN ISI AWAL */}
                <div className="mt-5 rounded-2xl border-2 border-[#18181B] bg-[#FAF7F2] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold tracking-wide text-[#18181B]">
                        Pengaturan Isi Awal
                      </span>
                      <p className="text-xs text-zinc-600 tabular-nums">
                        Sudah terisi{' '}
                        <strong className="text-[#18181B]">
                          {formatVolume(initialVolumeLiters)}
                        </strong>{' '}
                        · Sisa untuk penuh{' '}
                        <strong className="text-sky-700">
                          {formatVolume(remainingToFillAtStartLiters)}
                        </strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={initialFillPercent}
                        onChange={(e) =>
                          handleInitialFillChange(Number(e.target.value))
                        }
                        aria-label="Persentase isi awal"
                        className="w-16 rounded-xl border-2 border-[#18181B] bg-white px-2.5 py-1 text-right font-mono text-sm font-bold text-[#18181B] tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <span className="font-mono text-sm font-bold text-[#18181B]">
                        %
                      </span>
                    </div>
                  </div>

                  <div className="mt-3">
                    <input
                      type="range"
                      min={0}
                      max={99}
                      step={1}
                      value={initialFillPercent}
                      onChange={(e) =>
                        handleInitialFillChange(Number(e.target.value))
                      }
                      aria-label="Slider pengaturan isi awal wadah"
                      className="hydro-slider w-full"
                      style={{
                        background: `linear-gradient(to right, #0ea5e9 0%, #0ea5e9 ${initialFillPercent}%, #ffffff ${initialFillPercent}%, #ffffff 100%)`,
                      }}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {[
                      { label: '0% Kosong', val: 0 },
                      { label: '25%', val: 25 },
                      { label: '50% Setengah', val: 50 },
                      { label: '75%', val: 75 },
                      { label: '90% Hampir Penuh', val: 90 },
                    ].map((opt) => {
                      const active = initialFillPercent === opt.val;
                      return (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => {
                            playSoftClick(sfxEnabled);
                            handleInitialFillChange(opt.val);
                          }}
                          className={`rounded-xl border-2 border-[#18181B] px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-[#18181B] text-white'
                              : 'bg-white text-[#18181B] hover:bg-[#D9F0F7]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5. DEBIT AIR MASUK */}
                <div className="mt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Gauge className="h-4 w-4 text-sky-600" />
                      <span className="text-xs font-bold tracking-wide text-zinc-700">
                        Debit Air Masuk
                      </span>
                    </div>
                    <div className="flex items-center gap-1 rounded-xl border-2 border-[#18181B] bg-[#FAF7F2] p-0.5">
                      <button
                        type="button"
                        onClick={() => setFlowMode('direct')}
                        className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          flowMode === 'direct'
                            ? 'bg-[#18181B] text-white'
                            : 'text-zinc-600 hover:text-[#18181B]'
                        }`}
                      >
                        Input Langsung
                      </button>
                      <button
                        type="button"
                        onClick={() => setFlowMode('calibrate')}
                        className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          flowMode === 'calibrate'
                            ? 'bg-[#18181B] text-white'
                            : 'text-zinc-600 hover:text-[#18181B]'
                        }`}
                      >
                        Kalibrasi Ember
                      </button>
                    </div>
                  </div>

                  {flowMode === 'direct' ? (
                    <div className="mt-3 space-y-3">
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                        <div className="relative flex-1">
                          <input
                            type="number"
                            min={0.01}
                            step="any"
                            value={flowDisplayValue}
                            onChange={(e) =>
                              handleFlowInputChange(e.target.value)
                            }
                            aria-label="Nilai debit air"
                            className="w-full rounded-2xl border-2 border-[#18181B] bg-white px-4 py-2.5 font-mono text-base font-bold text-[#18181B] tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                          />
                        </div>
                        <div className="flex items-center gap-1 rounded-2xl border-2 border-[#18181B] bg-[#FAF7F2] p-1">
                          {(
                            [
                              { id: 'L/min', label: 'L/menit' },
                              { id: 'L/sec', label: 'L/detik' },
                              { id: 'm3/h', label: 'm³/jam' },
                            ] as { id: FlowRateUnit; label: string }[]
                          ).map((u) => (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => {
                                playSoftClick(sfxEnabled);
                                setFlowUnit(u.id);
                              }}
                              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                flowUnit === u.id
                                  ? 'bg-[#18181B] text-white'
                                  : 'text-zinc-600 hover:text-[#18181B]'
                              }`}
                            >
                              {u.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {FLOW_PRESETS.map((fp) => {
                          const active = Math.abs(flowLpm - fp.flowLpm) < 0.05;
                          return (
                            <button
                              key={fp.id}
                              type="button"
                              onClick={() => {
                                playSoftClick(sfxEnabled);
                                setFlowLpm(fp.flowLpm);
                                resetTimerProgress();
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-xl border-2 border-[#18181B] px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                active
                                  ? 'bg-[#18181B] text-white'
                                  : 'bg-white text-[#18181B] hover:bg-[#D9F0F7]'
                              }`}
                            >
                              <span>{fp.label}</span>
                              <span
                                className={`font-mono ${
                                  active ? 'text-[#7dd3fc]' : 'text-zinc-500'
                                }`}
                              >
                                {fp.detail}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 rounded-2xl border-2 border-[#18181B] bg-[#FAF7F2] p-4">
                      <p className="text-xs text-zinc-600">
                        Ukur debit nyata keran Anda dengan menampung air ke
                        botol/ember kecil lalu catat waktunya.
                      </p>
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <DimensionField
                          label="Volume Wadah Ukur (Liter)"
                          value={String(calVolumeLiters)}
                          onChange={(v) =>
                            setCalVolumeLiters(Math.max(0.1, parseFloat(v) || 0))
                          }
                        />
                        <DimensionField
                          label="Waktu Sampai Penuh (Detik)"
                          value={String(calSeconds)}
                          onChange={(v) =>
                            setCalSeconds(Math.max(0.1, parseFloat(v) || 0))
                          }
                        />
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (calStopwatchRunning) {
                                setCalStopwatchRunning(false);
                                const secs = Number(
                                  (calElapsedMs / 1000).toFixed(1),
                                );
                                if (secs > 0) setCalSeconds(secs);
                              } else {
                                setCalElapsedMs(0);
                                setCalStopwatchRunning(true);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#18181B] bg-white px-3 py-1.5 text-xs font-bold text-[#18181B] hover:bg-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Timer className="h-3.5 w-3.5" />
                            {calStopwatchRunning
                              ? `Stop (${(calElapsedMs / 1000).toFixed(1)} dtk)`
                              : 'Stopwatch Ukur'}
                          </button>
                          <span className="font-mono text-xs font-bold text-[#18181B] tabular-nums">
                            Hasil: {calibratedLpm.toFixed(2)} L/menit
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleApplyCalibration}
                          className="rounded-xl border-2 border-[#18181B] bg-[#18181B] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Terapkan Debit
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Bottom Countdown Card (Warm Amber matching reference checkout card) */}
              <section
                id="countdown"
                className="rounded-3xl border-2 border-[#18181B] bg-[#FAE39C] p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#18181B]">
                      Countdown Pengisian
                    </h2>
                    <p className="mt-0.5 text-xs font-medium text-zinc-700 tabular-nums">
                      {remainingSeconds <= 0
                        ? 'Wadah sudah terisi penuh'
                        : `Estimasi durasi: ${formatDurationHuman(
                            remainingSeconds,
                          )}${
                            isClient
                              ? ` · Selesai pukul ${formatFinishTime(remainingSeconds)}`
                              : ''
                          }`}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-3xl font-extrabold tracking-tight text-[#18181B] tabular-nums sm:text-4xl">
                      {formatDurationClock(remainingSeconds)}
                    </div>
                  </div>
                </div>

                {/* Progress Bar & Simulation Speed */}
                <div className="mt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#18181B] tabular-nums">
                    <span>Progres Pengisian ({liveFillPercent.toFixed(1)}%)</span>
                    <div className="flex items-center gap-1 rounded-xl border-2 border-[#18181B] bg-white p-0.5">
                      {([
                        { val: 1, label: '1x Nyata' },
                        { val: 10, label: '10x' },
                        { val: 60, label: '60x' },
                      ] as const).map((sp) => (
                        <button
                          key={sp.val}
                          type="button"
                          onClick={() => {
                            playSoftClick(sfxEnabled);
                            setSimulationSpeed(sp.val);
                          }}
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            simulationSpeed === sp.val
                              ? 'bg-[#18181B] text-white'
                              : 'text-zinc-600 hover:text-[#18181B]'
                          }`}
                        >
                          {sp.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mt-2 h-3.5 w-full overflow-hidden rounded-full border-2 border-[#18181B] bg-white">
                    <div
                      className="h-full bg-[#0ea5e9] transition-all duration-150"
                      style={{ width: `${Math.min(100, liveFillPercent)}%` }}
                    />
                  </div>
                </div>

                {timerStatus === 'completed' && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mt-4 flex items-center gap-2 rounded-2xl border-2 border-[#18181B] bg-white px-4 py-2.5 text-sm font-bold text-emerald-700"
                  >
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                    <span>
                      Pengisian selesai! {shapeMeta.name} sudah penuh (
                      {formatVolume(totalVolumeLiters)}).
                    </span>
                  </motion.div>
                )}

                {/* Action Buttons */}
                <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                  <button
                    type="button"
                    disabled={totalSecondsNeeded <= 0}
                    onClick={handleToggleTimer}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border-2 border-[#18181B] bg-[#18181B] px-5 py-3 text-sm font-bold text-white transition-transform hover:-translate-y-0.5 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {timerStatus === 'running' ? (
                      <>
                        <Pause className="h-4 w-4" />
                        Jeda Hitung Mundur
                      </>
                    ) : timerStatus === 'paused' ? (
                      <>
                        <Play className="h-4 w-4" />
                        Lanjutkan Hitung Mundur
                      </>
                    ) : timerStatus === 'completed' ? (
                      <>
                        <RotateCcw className="h-4 w-4" />
                        Ulangi Simulasi
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        Mulai Hitung Mundur
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playSoftClick(sfxEnabled);
                      resetTimerProgress();
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-[#18181B] bg-white px-5 py-3 text-sm font-bold text-[#18181B] transition-colors hover:bg-zinc-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Square className="h-4 w-4" />
                    Reset Timer
                  </button>
                </div>
              </section>
            </div>
          </div>

          {/* Inline Save Bar (toggled from header button) */}
          {showSaveBar && (
            <motion.form
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              onSubmit={handleSaveConfig}
              className="mt-6 flex flex-col gap-3 rounded-3xl border-2 border-[#18181B] bg-white p-5 sm:flex-row sm:items-center"
            >
              <div className="flex-1">
                <label
                  htmlFor="save-config-name"
                  className="block text-xs font-bold text-zinc-700"
                >
                  Nama Konfigurasi Wadah
                </label>
                <input
                  id="save-config-name"
                  ref={saveInputRef}
                  type="text"
                  value={saveNameInput}
                  onChange={(e) => setSaveNameInput(e.target.value)}
                  placeholder="Contoh: Tandon Rumah Lantai 2"
                  className="mt-1.5 w-full rounded-xl border-2 border-[#18181B] bg-[#FAF7F2] px-3.5 py-2 text-sm font-medium text-[#18181B] focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div className="flex items-center gap-2 sm:pt-5">
                <button
                  type="submit"
                  className="rounded-xl border-2 border-[#18181B] bg-[#18181B] px-4 py-2 text-sm font-bold text-white hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Simpan Sekarang
                </button>
                <button
                  type="button"
                  onClick={() => setShowSaveBar(false)}
                  className="rounded-xl border-2 border-[#18181B] bg-white px-4 py-2 text-sm font-semibold text-[#18181B] hover:bg-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </motion.form>
          )}

          {/* Saved Configurations Strip */}
          <section
            id="tersimpan"
            className="mt-6 rounded-3xl border-2 border-[#18181B] bg-white p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[#18181B]">
                  Konfigurasi Tersimpan
                </h2>
                <p className="text-xs text-zinc-500">
                  Simpan ukuran wadah &amp; debit favorit Anda di browser agar
                  cepat dipakai ulang.
                </p>
              </div>
              {!showSaveBar && (
                <button
                  type="button"
                  onClick={handleOpenSaveBar}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#18181B] bg-[#FAF7F2] px-3.5 py-2 text-xs font-bold text-[#18181B] hover:bg-[#D9F0F7] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  Simpan Konfigurasi Ini
                </button>
              )}
            </div>

            {savedConfigs.length === 0 ? (
              <div className="mt-4 rounded-2xl border-2 border-dashed border-zinc-300 bg-[#FAF7F2] px-4 py-6 text-center text-sm text-zinc-500">
                Belum ada konfigurasi tersimpan. Klik{' '}
                <strong className="text-[#18181B]">Simpan Wadah</strong> di atas
                untuk menyimpan pengaturan wadah Anda saat ini.
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {savedConfigs.map((item) => {
                  const vol = calculateVolumeLiters(
                    item.shape,
                    item.dimensionsCm,
                  );
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[#18181B] bg-[#FAF7F2] p-3.5"
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadSaved(item)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[#18181B] bg-white">
                          <ShapeIcon
                            shape={item.shape}
                            className="h-5 w-5 text-sky-600"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-[#18181B]">
                            {item.name}
                          </div>
                          <div className="text-xs text-zinc-600 tabular-nums">
                            {formatVolume(vol)} · Isi awal{' '}
                            {item.initialFillPercent}% · {item.flowLpm} L/mnt
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSaved(item.id)}
                        aria-label={`Hapus ${item.name}`}
                        className="rounded-lg p-2 text-zinc-500 hover:bg-red-50 hover:text-red-600 transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </main>

        {/* Quiet Footer */}
        <footer className="mt-10 border-t-2 border-[#18181B] bg-white">
          <div className="mx-auto flex max-w-[1280px] flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-zinc-600 sm:flex-row sm:px-6 lg:px-8">
            <span>
              <strong className="text-[#18181B]">HydroCalc</strong> · Kalkulator
              &amp; Simulasi 3D Pengisian Air
            </span>
            <span>Perhitungan volume akurat dalam Liter, mL, dan m³/jam</span>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}

function DimensionField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
}) {
  return (
    <label className="block rounded-2xl border-2 border-[#18181B] bg-[#FAF7F2] px-3.5 py-2.5 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-500">
      <span className="block text-[11px] font-bold text-zinc-600">{label}</span>
      <input
        type="number"
        min={0.1}
        step="any"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-0.5 w-full bg-transparent font-mono text-base font-bold text-[#18181B] tabular-nums focus:outline-none"
      />
    </label>
  );
}
