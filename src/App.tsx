import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Camera,
  Check,
  Clipboard,
  Copy,
  FileImage,
  Layers,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type {
  ImageMetadata,
  OmniSnapAction,
  OmniSnapResult,
  SampleDocument,
  SnapRecord,
} from './types/omnisnap';
import {
  ASSEMBLY_LINES,
  ASSEMBLY_LINE_ORDER,
  SAMPLE_DOCUMENTS,
} from './lib/assemblyLines';
import {
  buildFormattedTasksText,
  fileToDataUrl,
  formatBytes,
  imageUrlToDataUrl,
} from './lib/actionExecutors';
import { LiveCameraModal } from './components/LiveCameraModal';
import { PipelineStepper } from './components/PipelineStepper';
import { ActionCard } from './components/ActionCard';
import { DashboardView } from './components/DashboardView';

type ActiveTab = 'workbench' | 'dashboard';

const STORAGE_KEY = 'omnisnap_factory_records_v1';

function loadSavedRecords(): SnapRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SnapRecord[]) : [];
  } catch {
    return [];
  }
}

function highlightTabularTokens(text: string) {
  const tokenRegex =
    /(\$[\d,.]+(?:\s*USD)?|\d+\.\d{2}|\d{4}-\d{2}-\d{2}|\d{1,2}:\d{2}\s*(?:AM|PM)|[+-]?\d[\d\s()-]{6,}\d)/gi;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      return (
        <span
          key={idx}
          className="font-mono tabular-nums text-[#F4F4F6] bg-[#18181D] px-1.5 py-0.5 rounded border border-[#27272A]"
        >
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('workbench');
  const [factoryOnline, setFactoryOnline] = useState<boolean>(true);

  const [records, setRecords] = useState<SnapRecord[]>(loadSavedRecords);
  const [activeRecordId, setActiveRecordId] = useState<string | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageMeta, setImageMeta] = useState<ImageMetadata | null>(null);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [lastPayload, setLastPayload] = useState<{
    base64: string;
    mimeType: string;
    dataUrl: string;
    metadata: ImageMetadata;
  } | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [pipelineStep, setPipelineStep] = useState<number>(1);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchProgressText, setBatchProgressText] = useState<string | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch {
      // Ignore storage quota errors
    }
  }, [records]);

  const activeRecord = useMemo(
    () => records.find((r) => r.id === activeRecordId) ?? null,
    [records, activeRecordId]
  );

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => {
        if (active) setFactoryOnline(res.ok);
      })
      .catch(() => {
        if (active) setFactoryOnline(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isAnalyzing) {
      setPipelineStep(1);
      return;
    }
    setPipelineStep(1);
    const t1 = window.setTimeout(() => setPipelineStep(2), 950);
    const t2 = window.setTimeout(() => setPipelineStep(3), 2300);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isAnalyzing]);

  const executeAnalyzeRequest = useCallback(
    async (payload: {
      base64: string;
      mimeType: string;
      dataUrl: string;
      metadata: ImageMetadata;
    }): Promise<SnapRecord> => {
      const startedAt = performance.now();
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: payload.base64,
          mimeType: payload.mimeType,
        }),
      });

      const rawText = await res.text();
      let parsed: (OmniSnapResult & { error?: string }) | null = null;
      try {
        parsed = JSON.parse(rawText) as OmniSnapResult & { error?: string };
      } catch {
        throw new Error(
          `Analysis service returned an unexpected response (HTTP ${res.status}). Please retry.`
        );
      }

      if (!res.ok) {
        throw new Error(
          parsed?.error || `Image analysis failed (HTTP ${res.status}).`
        );
      }

      const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));

      return {
        id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
        latencyMs,
        dataUrl: payload.dataUrl,
        metadata: payload.metadata,
        result: parsed,
        firedIndexes: [],
      };
    },
    []
  );

  const runAnalysis = useCallback(
    async (payload: {
      base64: string;
      mimeType: string;
      dataUrl: string;
      metadata: ImageMetadata;
    }) => {
      setIsAnalyzing(true);
      setErrorMessage(null);
      setActiveRecordId(null);
      setPreviewUrl(payload.dataUrl);
      setImageMeta(payload.metadata);
      setLastPayload(payload);
      setActiveTab('workbench');

      try {
        const record = await executeAnalyzeRequest(payload);
        setRecords((prev) => [record, ...prev]);
        setActiveRecordId(record.id);
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to analyze this image. Please try again.';
        setErrorMessage(message);
      } finally {
        setIsAnalyzing(false);
      }
    },
    [executeAnalyzeRequest]
  );

  const handleRunAllPresets = useCallback(async () => {
    if (isBatchRunning || isAnalyzing) return;
    setIsBatchRunning(true);
    let completed = 0;

    try {
      for (let i = 0; i < SAMPLE_DOCUMENTS.length; i++) {
        const preset = SAMPLE_DOCUMENTS[i];
        setBatchProgressText(
          `Running ${i + 1}/${SAMPLE_DOCUMENTS.length}: ${preset.presetButtonLabel}`
        );
        const encoded = await imageUrlToDataUrl(preset.imageUrl, preset.fileName);
        const record = await executeAnalyzeRequest(encoded);
        setRecords((prev) => [record, ...prev]);
        setActiveRecordId(record.id);
        setPreviewUrl(record.dataUrl);
        setImageMeta(record.metadata);
        completed += 1;
      }
      showToast(`Completed ${completed} preset runs across all 4 assembly lines`);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Batch demo run encountered an error.';
      showToast(msg);
    } finally {
      setIsBatchRunning(false);
      setBatchProgressText(null);
    }
  }, [executeAnalyzeRequest, isAnalyzing, isBatchRunning, showToast]);

  const handleFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        setErrorMessage(
          'Unsupported file type. Please provide a PNG, JPG, or WebP image.'
        );
        return;
      }
      setActivePresetId(null);
      try {
        const encoded = await fileToDataUrl(file);
        await runAnalysis(encoded);
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to read image file.'
        );
      }
    },
    [runAnalysis]
  );

  const handlePresetClick = useCallback(
    async (preset: SampleDocument) => {
      if (isAnalyzing || isBatchRunning) return;
      setActivePresetId(preset.id);
      try {
        const encoded = await imageUrlToDataUrl(preset.imageUrl, preset.fileName);
        await runAnalysis(encoded);
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load preset image.'
        );
      }
    },
    [isAnalyzing, isBatchRunning, runAnalysis]
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleFile(
              new File([blob], `clipboard-snap-${Date.now()}.png`, {
                type: blob.type,
              })
            );
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFile]);

  const handleReset = () => {
    setPreviewUrl(null);
    setImageMeta(null);
    setActivePresetId(null);
    setLastPayload(null);
    setActiveRecordId(null);
    setErrorMessage(null);
    setIsAnalyzing(false);
    if (activeTab === 'dashboard') {
      setRecords([]);
      showToast('Dashboard ledger and workspace cleared');
    } else {
      showToast('Workbench cleared');
    }
  };

  const handleUpdateAction = (index: number, updated: OmniSnapAction) => {
    if (!activeRecord) return;
    setRecords((prev) =>
      prev.map((rec) => {
        if (rec.id !== activeRecord.id) return rec;
        return {
          ...rec,
          result: {
            ...rec.result,
            actions: rec.result.actions.map((a, i) => (i === index ? updated : a)),
          },
        };
      })
    );
  };

  const handleActionExecuted = (index: number, toastText: string) => {
    if (!activeRecord) return;
    setRecords((prev) =>
      prev.map((rec) => {
        if (rec.id !== activeRecord.id) return rec;
        if (rec.firedIndexes.includes(index)) return rec;
        return {
          ...rec,
          firedIndexes: [...rec.firedIndexes, index],
        };
      })
    );
    showToast(toastText);
  };

  const handleCopyAllTasks = async () => {
    if (!activeRecord) return;
    const text = buildFormattedTasksText(activeRecord.result);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Formatted tasks copied to clipboard');
    } catch {
      showToast('Unable to access clipboard');
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const result = activeRecord?.result ?? null;
  const firedIndexes = activeRecord?.firedIndexes ?? [];
  const lineMeta = result ? ASSEMBLY_LINES[result.assembly_line] : null;

  return (
    <div
      className="min-h-screen bg-[#09090B] text-[#F4F4F6] relative overflow-x-hidden"
      style={{
        backgroundImage:
          'radial-gradient(ellipse 75% 42% at 50% -8%, rgba(99, 102, 241, 0.16), transparent 72%)',
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const selected = e.target.files?.[0];
          if (selected) void handleFile(selected);
          e.target.value = '';
        }}
      />

      {/* Zone 1: Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#27272A] bg-[#09090B]/85 backdrop-blur-md">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#181824] to-[#111115] border border-[#6366F1]/40 flex items-center justify-center shrink-0 shadow-[0_0_20px_-6px_rgba(99,102,241,0.55)]">
              <svg
                width="24"
                height="24"
                viewBox="0 0 28 28"
                fill="none"
                aria-label="OmniSnap Logo"
              >
                <defs>
                  <linearGradient id="omnisnap-bolt" x1="9" y1="6" x2="19" y2="22" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#818CF8" />
                    <stop offset="55%" stopColor="#6366F1" />
                    <stop offset="100%" stopColor="#10B981" />
                  </linearGradient>
                </defs>
                {/* Optical Viewfinder Corner Brackets */}
                <path
                  d="M4.5 9.5V6.5C4.5 5.39543 5.39543 4.5 6.5 4.5H9.5M18.5 4.5H21.5C22.6046 4.5 23.5 5.39543 23.5 6.5V9.5M23.5 18.5V21.5C23.5 22.6046 22.6046 23.5 21.5 23.5H18.5M9.5 23.5H6.5C5.39543 23.5 4.5 22.6046 4.5 21.5V18.5"
                  stroke="#F4F4F6"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
                {/* Inner Shutter Ring */}
                <circle
                  cx="14"
                  cy="14"
                  r="6.25"
                  stroke="#27272A"
                  strokeWidth="1.4"
                />
                {/* Lightning Snap Bolt */}
                <path
                  d="M15.1 7.8L10.3 14.6H13.8L12.7 20.2L17.7 13.2H14.2L15.1 7.8Z"
                  fill="url(#omnisnap-bolt)"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold tracking-tight text-[#F4F4F6] truncate">
                OmniSnap
              </div>
              <div className="text-[11px] sm:text-xs text-[#A1A1AA] truncate">
                Universal Work-to-Task Factory
              </div>
            </div>
          </div>

          {/* Center Workspace View Switcher */}
          <nav
            aria-label="Workspace views"
            className="hidden md:flex items-center gap-1 p-1 rounded-xl border border-[#27272A] bg-[#111115]"
          >
            <button
              type="button"
              onClick={() => setActiveTab('workbench')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'workbench'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Workbench</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                activeTab === 'dashboard'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Dashboard ({records.length})</span>
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border whitespace-nowrap ${
                factoryOnline
                  ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                  : 'bg-[#F59E0B]/10 border-[#F59E0B]/30 text-[#F59E0B]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  factoryOnline ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                }`}
              />
              <span className="hidden sm:inline">
                {factoryOnline ? 'Factory Online' : 'Reconnecting'}
              </span>
            </div>

            <button
              type="button"
              onClick={handleReset}
              disabled={
                !previewUrl &&
                !result &&
                !errorMessage &&
                !(activeTab === 'dashboard' && records.length > 0)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-[#A1A1AA] bg-[#111115] border border-[#27272A] rounded-lg hover:text-[#F4F4F6] hover:border-[#3F3F46] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear / Reset</span>
            </button>
          </div>
        </div>

        {/* Mobile Sub-Navigation */}
        <div className="md:hidden border-t border-[#27272A] px-4 py-2 flex items-center gap-1.5 overflow-x-auto bg-[#09090B]">
          <button
            type="button"
            onClick={() => setActiveTab('workbench')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              activeTab === 'workbench'
                ? 'bg-[#6366F1] text-white'
                : 'text-[#A1A1AA] bg-[#111115]'
            }`}
          >
            Workbench
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap tabular-nums ${
              activeTab === 'dashboard'
                ? 'bg-[#6366F1] text-white'
                : 'text-[#A1A1AA] bg-[#111115]'
            }`}
          >
            Dashboard ({records.length})
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
        {activeTab === 'workbench' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Zone 2: Left Panel — Universal Visual Dropzone & Demo Presets */}
            <section className="lg:col-span-5 space-y-5">
              <div className="rounded-[14px] border border-[#27272A] bg-[#111115] p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#F4F4F6]">
                      Universal Visual Dropzone
                    </h2>
                    <p className="text-xs text-[#A1A1AA] mt-0.5">
                      Drop, browse, paste (Ctrl+V / Cmd+V), or capture via camera
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isAnalyzing || isBatchRunning}
                    onClick={() => setCameraModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F4F4F6] bg-[#18181D] border border-[#27272A] rounded-lg hover:border-[#6366F1] hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#6366F1]" />
                    <span>Use Live Camera</span>
                  </button>
                </div>

                {!previewUrl ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) void handleFile(file);
                    }}
                    onClick={triggerFileInput}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        triggerFileInput();
                      }
                    }}
                    className={`rounded-[14px] border border-dashed p-8 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] ${
                      isDragging
                        ? 'border-[#6366F1] bg-[#6366F1]/10'
                        : 'border-[#27272A] bg-[#09090B]/70 hover:border-[#6366F1]/70 hover:bg-[#09090B]'
                    }`}
                  >
                    <div className="mx-auto w-11 h-11 rounded-xl border border-[#27272A] bg-[#111115] flex items-center justify-center text-[#6366F1] mb-3.5">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div className="text-sm font-medium text-[#F4F4F6]">
                      Drop receipt, chat, whiteboard, or card
                    </div>
                    <p className="text-xs text-[#A1A1AA] mt-1.5 leading-relaxed">
                      Click to select an image or press{' '}
                      <span className="font-mono text-[#F4F4F6]">Ctrl+V</span> /{' '}
                      <span className="font-mono text-[#F4F4F6]">Cmd+V</span> anywhere
                    </p>
                    <div className="mt-4">
                      <span className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#6366F1] rounded-lg hover:bg-[#5558E6] transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Image</span>
                      </span>
                    </div>
                  </div>
                ) : (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) void handleFile(file);
                    }}
                    className="rounded-[14px] border border-[#27272A] bg-[#09090B] overflow-hidden"
                  >
                    <div className="relative flex items-center justify-center bg-[#09090B] p-3 max-h-80 overflow-hidden">
                      <img
                        src={previewUrl}
                        alt={imageMeta?.fileName || 'Selected workplace image'}
                        referrerPolicy="no-referrer"
                        className="max-h-72 w-auto rounded-lg object-contain border border-[#27272A]"
                      />

                      {isAnalyzing && (
                        <div className="pointer-events-none absolute inset-0 overflow-hidden">
                          <div className="animate-scan-line h-16 w-full bg-gradient-to-b from-transparent via-[#6366F1]/35 to-[#6366F1]/75 border-b-2 border-[#6366F1]" />
                        </div>
                      )}
                    </div>

                    <div className="px-4 py-3 border-t border-[#27272A] bg-[#111115] flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs font-medium text-[#F4F4F6] truncate">
                          <FileImage className="w-3.5 h-3.5 text-[#6366F1] shrink-0" />
                          <span className="truncate">
                            {imageMeta?.fileName || 'uploaded-image.jpg'}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#A1A1AA] mt-0.5 flex flex-wrap items-center gap-1.5">
                          {imageMeta?.width && imageMeta?.height && (
                            <>
                              <span>
                                {imageMeta.width}×{imageMeta.height}px
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          {imageMeta?.fileSizeBytes ? (
                            <>
                              <span>{formatBytes(imageMeta.fileSizeBytes)}</span>
                              <span aria-hidden="true">·</span>
                            </>
                          ) : null}
                          <span>
                            {(imageMeta?.mimeType || 'image/jpeg')
                              .replace('image/', '')
                              .toUpperCase()}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {lastPayload && (
                          <button
                            type="button"
                            disabled={isAnalyzing}
                            onClick={() => void runAnalysis(lastPayload)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] bg-[#18181D] border border-[#27272A] rounded-lg hover:text-[#F4F4F6] disabled:opacity-45 cursor-pointer whitespace-nowrap"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${isAnalyzing ? 'animate-spin' : ''}`}
                            />
                            <span>Re-run</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isAnalyzing}
                          onClick={triggerFileInput}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#F4F4F6] bg-[#6366F1] rounded-lg hover:bg-[#5558E6] disabled:opacity-45 cursor-pointer whitespace-nowrap"
                        >
                          Replace
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-[#27272A] space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#F4F4F6]">
                      One-Click Demo Presets
                    </span>
                    <span className="text-[#A1A1AA] text-[11px]">
                      Instant live Gemini inspection
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {SAMPLE_DOCUMENTS.map((preset) => {
                      const meta = ASSEMBLY_LINES[preset.assemblyLine];
                      const isActive = activePresetId === preset.id;

                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={isAnalyzing || isBatchRunning}
                          onClick={() => void handlePresetClick(preset)}
                          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            isActive
                              ? 'border-[#6366F1] bg-[#6366F1]/12 text-[#F4F4F6]'
                              : 'border-[#27272A] bg-[#09090B]/70 text-[#F4F4F6] hover:border-[#3F3F46] hover:bg-[#18181D]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                            />
                            <span className="text-xs font-medium truncate">
                              {preset.presetButtonLabel}
                            </span>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* Zone 3: Right Panel — AI Pipeline & Action Cards */}
            <section className="lg:col-span-7 space-y-5">
              {isAnalyzing ? (
                <PipelineStepper activeStep={pipelineStep} />
              ) : errorMessage ? (
                <div className="rounded-[14px] border border-red-500/35 bg-[#111115] p-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h2 className="text-sm font-semibold text-[#F4F4F6]">
                        Image Inspection Failed
                      </h2>
                      <p className="text-xs text-red-300 leading-relaxed">
                        {errorMessage}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {lastPayload && (
                      <button
                        type="button"
                        onClick={() => void runAnalysis(lastPayload)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#6366F1] rounded-lg hover:bg-[#5558E6] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry Inspection</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={triggerFileInput}
                      className="px-3.5 py-2 text-xs font-medium text-[#A1A1AA] bg-[#18181D] border border-[#27272A] rounded-lg hover:text-[#F4F4F6] cursor-pointer whitespace-nowrap"
                    >
                      Upload Another Image
                    </button>
                  </div>
                </div>
              ) : result && lineMeta ? (
                <div className="space-y-5">
                  <div className="rounded-[14px] border border-[#27272A] bg-[#111115] p-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium ${lineMeta.badgeClass}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${lineMeta.dotClass}`}
                            />
                            {result.assembly_line}
                          </span>
                          <span className="text-xs text-[#A1A1AA]">
                            {result.detected_type}
                          </span>
                          <span className="text-xs text-[#52525B]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs text-[#A1A1AA]">
                            Assigned:{' '}
                            <span className="text-[#F4F4F6] font-medium">
                              {result.assigned_role}
                            </span>
                          </span>
                        </div>

                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#F4F4F6] text-balance">
                          {result.summary_title}
                        </h1>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleCopyAllTasks()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F4F4F6] bg-[#18181D] border border-[#27272A] rounded-lg hover:border-[#6366F1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5 text-[#6366F1]" />
                        <span>Copy Tasks</span>
                      </button>
                    </div>

                    <div className="border-t border-[#27272A] pt-4 space-y-2.5">
                      <div className="text-xs font-semibold text-[#A1A1AA]">
                        Extracted Key Facts
                      </div>
                      <ul className="space-y-2">
                        {result.extracted_items.map((item, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2.5 text-xs text-[#F4F4F6] leading-relaxed"
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${lineMeta.dotClass}`}
                            />
                            <span>{highlightTabularTokens(item)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between px-1">
                      <h2 className="text-xs font-semibold text-[#A1A1AA]">
                        Ready-to-Fire Action Cards
                      </h2>
                      <span className="text-xs font-mono tabular-nums text-[#A1A1AA]">
                        {firedIndexes.length}/{result.actions.length} executed
                      </span>
                    </div>

                    {result.actions.map((action, idx) => (
                      <ActionCard
                        key={`${activeRecord?.id}-${idx}`}
                        action={action}
                        index={idx}
                        result={result}
                        isFired={firedIndexes.includes(idx)}
                        onUpdateAction={handleUpdateAction}
                        onActionExecuted={handleActionExecuted}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-[14px] border border-[#27272A] bg-[#111115] p-6 sm:p-8 space-y-6">
                  <div className="space-y-2 max-w-xl">
                    <div className="inline-flex items-center gap-2 text-xs font-medium text-[#6366F1]">
                      <Clipboard className="w-3.5 h-3.5" />
                      <span>4-Line Multimodal Routing</span>
                    </div>
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#F4F4F6] text-balance">
                      Turn any screenshot or photo into ready-to-fire work
                    </h1>
                    <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
                      Drop a receipt, client chat, whiteboard photo, or business card on the left—or click any preset—to scan visible facts, route the intent, and forge editable action cards.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                    {ASSEMBLY_LINE_ORDER.map((lineId) => {
                      const meta = ASSEMBLY_LINES[lineId];
                      return (
                        <div
                          key={lineId}
                          className="rounded-xl border border-[#27272A] bg-[#09090B]/70 p-4 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium ${meta.badgeClass}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`}
                              />
                              {meta.id}
                            </span>
                          </div>
                          <div className="text-xs font-medium text-[#F4F4F6]">
                            {meta.acceptedInputs}
                          </div>
                          <div className="text-[11px] text-[#A1A1AA] leading-relaxed">
                            {meta.generatedPayloads}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            records={records}
            isBatchRunning={isBatchRunning}
            batchProgressText={batchProgressText}
            onRunAllPresets={() => void handleRunAllPresets()}
            onOpenRecordInWorkbench={(record) => {
              setActiveRecordId(record.id);
              setPreviewUrl(record.dataUrl);
              setImageMeta(record.metadata);
              setActivePresetId(null);
              setErrorMessage(null);
              setActiveTab('workbench');
            }}
            onDeleteRecord={(id) => {
              setRecords((prev) => prev.filter((r) => r.id !== id));
              if (activeRecordId === id) {
                setActiveRecordId(null);
                setPreviewUrl(null);
                setImageMeta(null);
              }
              showToast('Removed run from ledger');
            }}
            onGoToWorkbench={() => setActiveTab('workbench')}
            onNotify={showToast}
          />
        )}
      </main>

      <LiveCameraModal
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        onCaptureFile={(file) => void handleFile(file)}
        onFallbackFilePick={triggerFileInput}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#10B981]/40 bg-[#111115] text-xs font-medium text-[#F4F4F6] shadow-2xl"
        >
          <Check className="w-4 h-4 text-[#10B981] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
