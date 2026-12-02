import { useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Cpu,
  Crown,
  FileText,
  Film,
  Loader2,
  Scissors,
  Send,
  Settings,
  Sparkles,
  XCircle,
  Zap,
} from "lucide-react";
import type {
  EmployeeRole,
  TaskStatus,
  WorkTask,
} from "../../agents/agent-types.ts";
import {
  getAutoPilotDefaultsSnapshot,
  getRawAssetSourceLabel,
  saveAutoPilotDefaults,
  subscribeAutoPilotDefaults,
} from "../../agents/autopilot-defaults.ts";
import {
  CONTENT_PRESETS,
  CONTENT_PRESET_CATEGORIES,
  getContentPresetById,
  type ContentPresetCategoryId,
  type ContentPresetId,
} from "../../agents/content-presets.ts";
import {
  LLM_PROVIDER_OPTIONS,
  getMultiLlmStatusSnapshot,
  setActiveLlmProvider,
  subscribeMultiLlmConfig,
  type LlmProviderId,
} from "../../agents/multi-llm-client.ts";
import {
  getVideoStyleCategoryById,
  studioReferenceStore,
} from "../../agents/reference-style-dna.ts";
import {
  BRIEF_DURATIONS,
  BRIEF_FORMATS,
  TaskOrchestrator,
  formatDurationShort,
  taskOrchestrator,
  validateProductionBrief,
  type BriefDurationSeconds,
  type BriefFormat,
  type BriefTone,
} from "../../agents/task-orchestrator.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import { getExpectedSceneCount } from "../../agents/workers/scriptwriter.worker.ts";

export interface CeoCommandCenterProps {
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  stepDelayMs?: number;
  activeProjectId?: string | null;
  onProjectStarted?: (
    projectId: string,
    meta?: { autoPilotRender?: boolean },
  ) => void;
  onOpenEditor?: (projectId: string, autoProduce?: boolean) => void;
  onOpenSettings?: () => void;
  onOpenAutoPilotSettings?: () => void;
}

const ROLE_LABELS: Record<EmployeeRole, string> = {
  manager: "Manager Produksi",
  researcher: "Peneliti",
  scriptwriter: "Penulis Naskah",
  animator: "Animator AI",
  creative_director: "Creative Director",
  visual_designer: "Desainer Visual",
  voice_artist: "Pengisi Suara",
  video_editor: "Editor Video",
  thumbnail_designer: "Desainer Thumbnail",
  quality_control: "Quality Control",
  social_publisher: "Social Publisher",
};

const TONE_OPTIONS: readonly { value: BriefTone; label: string }[] = [
  { value: "edukatif", label: "Edukatif" },
  { value: "santai", label: "Santai" },
  { value: "profesional", label: "Profesional" },
  { value: "energik", label: "Energik" },
  { value: "storytelling", label: "Storytelling" },
];

const FORMAT_OPTIONS: readonly {
  value: BriefFormat;
  label: string;
  description: string;
}[] = [
  { value: "voice", label: "Voice", description: "Narasi suara + visual" },
  { value: "text", label: "Text", description: "Teks layar + visual" },
];

const QUICK_PROMPTS: readonly {
  label: string;
  topic: string;
  styleId:
    | "motion_graph"
    | "cartoon_2d"
    | "illustration_3d"
    | "hybrid_talking"
    | "whiteboard_doodle";
  duration: BriefDurationSeconds;
  presetId?: ContentPresetId;
  refPresetId?: string;
}[] = [
  {
    label: "Gaya Paper-Cutout (Ala Gegara)",
    topic: "Kenapa begitu masuk kamar kita langsung lupa mau ngapain",
    styleId: "motion_graph",
    duration: 60,
    presetId: "paper_cutout_explainer",
    refPresetId: "paper_cutout_gegara",
  },
  {
    label: "Gaya Stickman 3D Low-Poly (Sejarah)",
    topic: "Asal usul sambal Nusantara ternyata cabai bukan asli Indonesia",
    styleId: "cartoon_2d",
    duration: 60,
    presetId: "stickman_lowpoly_story",
    refPresetId: "stickman_lowpoly_sejarah",
  },
  {
    label: "Visualisasi investasi pakai Ilustrasi 3D",
    topic: "Strategi investasi pemula yang sering dilewatkan anak muda",
    styleId: "illustration_3d",
    duration: 45,
  },
  {
    label: "Edit video pribadi jadi Reels viral",
    topic: "Cara membangun rutinitas produktif dalam 5 menit tiap pagi",
    styleId: "hybrid_talking",
    duration: 30,
  },
];

const STATUS_BADGE_MAP: Record<
  TaskStatus,
  { label: string; className: string; dotClassName: string }
> = {
  queued: {
    label: "Antrean",
    className: "border-slate-500/25 bg-slate-500/10 text-slate-300",
    dotClassName: "bg-slate-400",
  },
  ready: {
    label: "Siap",
    className: "border-violet-400/25 bg-violet-400/10 text-violet-200",
    dotClassName: "bg-violet-300",
  },
  running: {
    label: "Berjalan",
    className: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
    dotClassName: "bg-emerald-300",
  },
  waiting_user: {
    label: "Perlu Persetujuan",
    className: "border-amber-400/30 bg-amber-400/10 text-amber-200",
    dotClassName: "bg-amber-300",
  },
  blocked: {
    label: "Terhambat",
    className: "border-rose-400/30 bg-rose-400/10 text-rose-200",
    dotClassName: "bg-rose-400",
  },
  failed: {
    label: "Gagal",
    className: "border-rose-400/30 bg-rose-400/10 text-rose-200",
    dotClassName: "bg-rose-400",
  },
  cancelled: {
    label: "Dibatalkan",
    className: "border-slate-500/25 bg-slate-500/10 text-slate-400",
    dotClassName: "bg-slate-500",
  },
  completed: {
    label: "Selesai",
    className: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
    dotClassName: "bg-emerald-300",
  },
};

function renderStatusIcon(status: TaskStatus) {
  switch (status) {
    case "running":
      return <Loader2 size={13} className="animate-spin text-emerald-300" />;
    case "completed":
      return <CheckCircle2 size={13} className="text-emerald-300" />;
    case "waiting_user":
      return <Clock3 size={13} className="text-amber-300" />;
    case "blocked":
    case "failed":
      return <AlertCircle size={13} className="text-rose-300" />;
    case "cancelled":
      return <XCircle size={13} className="text-slate-400" />;
    default:
      return (
        <span
          className={`size-1.5 rounded-full ${STATUS_BADGE_MAP[status].dotClassName}`}
        />
      );
  }
}

export function CeoCommandCenter({
  store = taskStore,
  orchestrator = taskOrchestrator,
  stepDelayMs = 600,
  activeProjectId: controlledProjectId,
  onProjectStarted,
  onOpenEditor,
  onOpenSettings,
  onOpenAutoPilotSettings,
}: CeoCommandCenterProps) {
  const savedDefaults = useSyncExternalStore(
    (listener) => subscribeAutoPilotDefaults(listener),
    () => getAutoPilotDefaultsSnapshot(),
    () => getAutoPilotDefaultsSnapshot(),
  );
  const [topic, setTopic] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<
    ContentPresetCategoryId | "all"
  >("all");
  const [contentPresetId, setContentPresetId] = useState<ContentPresetId | "">(
    "",
  );
  const [showPresets, setShowPresets] = useState(false);
  const [durationSeconds, setDurationSeconds] = useState<BriefDurationSeconds>(
    () => savedDefaults.durationSeconds,
  );
  const [tone, setTone] = useState<BriefTone>(() => savedDefaults.tone);
  const [format, setFormat] = useState<BriefFormat>(BRIEF_FORMATS[0]);
  const [autoPilotEnabled, setAutoPilotEnabled] = useState<boolean>(
    () => savedDefaults.autoPilotEnabled,
  );
  const [autoRenderWebm, setAutoRenderWebm] = useState<boolean>(
    () => savedDefaults.autoRenderWebm,
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [localProjectId, setLocalProjectId] = useState<string | null>(null);

  const refState = useSyncExternalStore(
    (listener) => studioReferenceStore.subscribe(listener),
    () => studioReferenceStore.getSnapshot(),
    () => studioReferenceStore.getSnapshot(),
  );

  const llmStatus = useSyncExternalStore(
    (listener) => subscribeMultiLlmConfig(listener),
    () => getMultiLlmStatusSnapshot(),
    () => getMultiLlmStatusSnapshot(),
  );

  const activeStyleMeta = getVideoStyleCategoryById(
    refState.selectedStyleCategoryId,
  );
  const effectivePresetId: ContentPresetId =
    (contentPresetId || undefined) ?? activeStyleMeta.contentPresetId;
  const activePreset = getContentPresetById(effectivePresetId);
  const visiblePresets =
    selectedCategory === "all"
      ? CONTENT_PRESETS
      : CONTENT_PRESETS.filter((item) => item.category === selectedCategory);

  const handleSelectPreset = (nextId: ContentPresetId | "") => {
    setContentPresetId(nextId);
    const chosen = getContentPresetById(nextId || undefined);
    if (chosen) {
      setDurationSeconds(chosen.recommendedDurationSeconds);
      setTone(chosen.recommendedTone);
      studioReferenceStore.setAspectRatio(chosen.recommendedAspectRatio);
    }
  };

  const snapshot = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.getSnapshot(),
    () => store.getSnapshot(),
  );

  const resolvedProjectId =
    controlledProjectId !== undefined
      ? controlledProjectId
      : (localProjectId ??
        snapshot.tasks[snapshot.tasks.length - 1]?.projectId ??
        null);

  const activeTasks: readonly WorkTask[] = resolvedProjectId
    ? snapshot.tasks.filter((task) => task.projectId === resolvedProjectId)
    : [];

  const waitingApprovalTask = activeTasks.find(
    (task) => task.status === "waiting_user",
  );

  const hasActivePipeline = activeTasks.some(
    (task) =>
      task.status === "queued" ||
      task.status === "ready" ||
      task.status === "running" ||
      task.status === "waiting_user",
  );

  const isCompleted =
    activeTasks.length > 0 &&
    activeTasks.every((task) => task.status === "completed");

  const expectedScenes = getExpectedSceneCount(durationSeconds);
  const isLongFormSelected = durationSeconds >= 180;

  const launchProduction = (
    overrideTopic?: string,
    overrideDuration?: BriefDurationSeconds,
    overrideStyleId?: typeof refState.selectedStyleCategoryId,
    overridePresetId?: ContentPresetId,
  ) => {
    const chosenTopic = (overrideTopic ?? topic).trim();
    const chosenDuration = overrideDuration ?? durationSeconds;
    const chosenStyleId = overrideStyleId ?? refState.selectedStyleCategoryId;
    const chosenStyleMeta = getVideoStyleCategoryById(chosenStyleId);
    const chosenPresetId =
      overridePresetId ?? (contentPresetId || undefined) ?? chosenStyleMeta.contentPresetId;
    const chosenPresetObj = getContentPresetById(chosenPresetId);
    const liveRefState = studioReferenceStore.getSnapshot();

    const validation = validateProductionBrief({
      topic: chosenTopic,
      durationSeconds: chosenDuration,
      tone: overridePresetId && chosenPresetObj ? chosenPresetObj.recommendedTone : tone,
      format,
      contentPresetId: chosenPresetId,
      videoStyleCategory: chosenStyleId,
      productionMode: liveRefState.productionMode,
      aspectRatio: liveRefState.aspectRatio,
      referenceStyleDna: liveRefState.activeReferenceDna,
      autoPilot: autoPilotEnabled,
      llmProvider: llmStatus.activeProvider,
    });

    if (!validation.valid) {
      setFormError(validation.errors[0] ?? "Periksa kembali input brief Anda.");
      return;
    }

    setFormError(null);
    const plan = orchestrator.startProduction(validation.normalized, {
      stepDelayMs,
    });
    setLocalProjectId(plan.projectId);
    onProjectStarted?.(plan.projectId, {
      autoPilotRender: autoPilotEnabled && autoRenderWebm,
    });
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    launchProduction();
  };

  const handleApprove = () => {
    if (!waitingApprovalTask) {
      return;
    }
    orchestrator.approveTask(waitingApprovalTask.id, undefined, { stepDelayMs });
  };

  const handleCancelProject = () => {
    if (!resolvedProjectId) {
      return;
    }
    orchestrator.cancelProject(resolvedProjectId);
  };

  const isSelectedProviderReady =
    llmStatus.activeProvider === "claude"
      ? llmStatus.hasClaudeKey
      : llmStatus.activeProvider === "openai_compatible"
        ? llmStatus.hasOpenAiCompatKey
        : llmStatus.hasGeminiKey;

  return (
    <section
      aria-labelledby="ceo-command-center-title"
      className="rounded-2xl border border-[#252D54] bg-[#13182B] text-slate-100 shadow-xl"
    >
      {/* Header matching Reference CEO Command Center */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#252D54] px-4 py-3.5">
        <div className="flex items-center gap-2">
          <Crown size={16} className="text-amber-400" aria-hidden="true" />
          <h2
            id="ceo-command-center-title"
            className="text-sm font-bold text-white"
          >
            CEO Command Center
          </h2>
          {autoPilotEnabled && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[9.5px] font-bold text-emerald-200">
              <Zap size={10} aria-hidden="true" />
              AUTO-PILOT ON
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
          <span
            title={refState.activeReferenceDna.label}
            className="inline-flex items-center gap-1 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/15 px-2.5 py-1 text-fuchsia-200"
          >
            <Film size={11} aria-hidden="true" />
            Ref: {refState.activeReferenceDna.fileName} (Cut{" "}
            {refState.activeReferenceDna.avgCutDurationSec}s)
          </span>
          {refState.productionMode === "hybrid" && refState.personalFootage ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-cyan-200">
              <Scissors size={11} aria-hidden="true" />
              Pribadi: {refState.personalFootage.fileName}
            </span>
          ) : (
            <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-1 text-violet-200">
              Style: {activeStyleMeta.shortLabel} ({refState.aspectRatio})
            </span>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-3.5 p-4">
        {/* Primary Prompt Input Row (matches Reference!) */}
        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Sparkles
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-amber-400"
            />
            <label htmlFor="ceo-brief-topic" className="sr-only">
              Topik Video
            </label>
            <input
              id="ceo-brief-topic"
              name="topic"
              type="text"
              required
              maxLength={180}
              value={topic}
              onChange={(event) => {
                setTopic(event.target.value);
                if (formError) {
                  setFormError(null);
                }
              }}
              placeholder="Masukkan tema konten untuk tim AI (otomatis selaras dengan Video Referensi & Style)..."
              aria-invalid={formError !== null}
              aria-describedby={formError ? "ceo-brief-topic-error" : undefined}
              className="w-full rounded-xl border border-[#2A3366] bg-[#0B0E1A] py-2.5 pl-10 pr-4 text-xs text-white placeholder-slate-500 outline-none transition focus:border-violet-500 focus:ring-1 focus:ring-violet-500 sm:text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={hasActivePipeline}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-[0_0_20px_rgba(124,58,237,0.45)] transition hover:from-violet-500 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {autoPilotEnabled ? <Zap size={14} /> : <Send size={14} />}
            <span>
              {autoPilotEnabled ? "Jalankan Auto-Pilot" : "Mulai Produksi"}
            </span>
          </button>
        </div>

        {formError && (
          <p
            id="ceo-brief-topic-error"
            role="alert"
            className="flex items-center gap-1.5 text-[11px] text-rose-300"
          >
            <AlertCircle size={13} />
            {formError}
          </p>
        )}

        {/* Quick Prompts matching Reference */}
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_PROMPTS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={hasActivePipeline}
              onClick={() => {
                setTopic(preset.topic);
                setDurationSeconds(preset.duration);
                if (preset.presetId) {
                  setContentPresetId(preset.presetId);
                  const chosen = getContentPresetById(preset.presetId);
                  if (chosen) {
                    setTone(chosen.recommendedTone);
                  }
                }
                if (preset.refPresetId) {
                  studioReferenceStore.setReferencePreset(preset.refPresetId);
                }
                studioReferenceStore.setStyleCategory(preset.styleId);
                launchProduction(
                  preset.topic,
                  preset.duration,
                  preset.styleId,
                  preset.presetId,
                );
              }}
              className={`rounded-full border px-3 py-1 text-[11px] transition disabled:opacity-45 ${
                preset.presetId
                  ? "border-amber-400/45 bg-amber-500/10 font-semibold text-amber-100 hover:bg-amber-500/25 hover:text-white"
                  : "border-[#283160] bg-[#0B0E1A] text-slate-300 hover:border-violet-400/50 hover:bg-violet-600/25 hover:text-white"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Auto-Pilot + Multi-AI Model Controls */}
        <div className="grid gap-3 rounded-xl border border-[#252D54] bg-[#0B0E1A] p-3 lg:grid-cols-2">
          {/* Multi-AI Provider Selector (Gemini / Claude / OpenAI-Compatible) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                <Cpu size={13} className="text-cyan-400" aria-hidden="true" />
                Model AI Produksi
              </span>
              {!isSelectedProviderReady && onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="text-[10px] font-semibold text-amber-300 underline hover:text-amber-200"
                >
                  Atur API Key
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {LLM_PROVIDER_OPTIONS.map((opt) => {
                const selected = llmStatus.activeProvider === opt.id;
                const keyReady =
                  opt.id === "claude"
                    ? llmStatus.hasClaudeKey
                    : opt.id === "openai_compatible"
                      ? llmStatus.hasOpenAiCompatKey
                      : llmStatus.hasGeminiKey;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setActiveLlmProvider(opt.id as LlmProviderId)}
                    title={opt.description}
                    className={`rounded-lg border px-2 py-1.5 text-left transition ${
                      selected
                        ? "border-cyan-400/60 bg-cyan-500/15 text-white"
                        : "border-[#252D54] bg-[#13182B] text-slate-400 hover:border-slate-500 hover:text-slate-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[11px] font-bold">
                        {opt.shortLabel}
                      </span>
                      <span
                        className={`size-1.5 shrink-0 rounded-full ${
                          keyReady ? "bg-emerald-400" : "bg-slate-600"
                        }`}
                        title={keyReady ? "API Key aktif" : "API Key belum diisi"}
                      />
                    </div>
                    <span className="block truncate text-[9px] text-slate-400">
                      {keyReady ? "Siap" : "Perlu Key"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Auto-Pilot Switches */}
          <div className="flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-[11px] font-semibold text-white">
                    Auto-Pilot Penuh ({getRawAssetSourceLabel(savedDefaults.rawAssetSource)})
                  </p>
                  {onOpenAutoPilotSettings && (
                    <button
                      type="button"
                      onClick={onOpenAutoPilotSettings}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-cyan-300 underline hover:text-cyan-200"
                    >
                      <Settings size={10} aria-hidden="true" />
                      Setel Default
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-slate-400">
                  {savedDefaults.holdForReviewBeforePublish
                    ? "Otomatis ACC naskah, rakit video, lalu simpan & tunggu cek Anda (Gate 2)."
                    : "Otomatis ACC naskah, sinkron DNA referensi, Animator AI & QC."}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoPilotEnabled}
                onClick={() => {
                  const next = !autoPilotEnabled;
                  setAutoPilotEnabled(next);
                  saveAutoPilotDefaults({ autoPilotEnabled: next });
                }}
                className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                  autoPilotEnabled
                    ? "justify-end bg-emerald-500"
                    : "justify-start bg-slate-700"
                }`}
                aria-label="Aktifkan Auto-Pilot Penuh"
              >
                <span className="block size-5 rounded-full bg-white shadow" />
              </button>
            </div>

            {autoPilotEnabled && (
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-1.5 text-[10.5px] font-medium text-violet-100">
                <input
                  type="checkbox"
                  checked={autoRenderWebm}
                  onChange={(event) => {
                    const next = event.target.checked;
                    setAutoRenderWebm(next);
                    saveAutoPilotDefaults({ autoRenderWebm: next });
                  }}
                  className="rounded border-violet-400 bg-[#0B0E1A] text-violet-500"
                />
                <span>
                  Lanjut otomatis ke Editor → {getRawAssetSourceLabel(savedDefaults.rawAssetSource)} → Suara → Render .webm &amp; Simpan
                </span>
              </label>
            )}
          </div>
        </div>

        {/* Compact Duration / Tone / Format Row */}
        <div className="grid gap-3 sm:grid-cols-3">
          <fieldset className="sm:col-span-2">
            <div className="mb-1 flex items-center justify-between gap-2">
              <legend className="text-[11px] font-semibold text-slate-300">
                Durasi Video
              </legend>
              <span className="font-mono text-[10px] text-cyan-300">
                {expectedScenes} scene ·{" "}
                {isLongFormSelected ? "YouTube Panjang" : "Short-form"}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {BRIEF_DURATIONS.map((seconds) => {
                const selected = durationSeconds === seconds;
                const isLongForm = seconds >= 180;
                const shortLabel = formatDurationShort(seconds);
                return (
                  <button
                    key={seconds}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setDurationSeconds(seconds);
                      if (seconds >= 180) {
                        studioReferenceStore.setAspectRatio("16:9");
                      }
                    }}
                    className={`rounded-lg border px-1.5 py-1.5 text-xs font-semibold transition-colors ${
                      selected
                        ? isLongForm
                          ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-100"
                          : "border-violet-400/60 bg-violet-500/25 text-violet-100"
                        : "border-[#252D54] bg-[#0B0E1A] text-slate-400 hover:border-slate-500 hover:text-white"
                    }`}
                  >
                    {shortLabel}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="ceo-brief-tone"
                className="mb-1 block text-[11px] font-semibold text-slate-300"
              >
                Gaya Bahasa
              </label>
              <select
                id="ceo-brief-tone"
                name="tone"
                value={tone}
                onChange={(event) => setTone(event.target.value as BriefTone)}
                className="w-full rounded-lg border border-[#252D54] bg-[#0B0E1A] px-2 py-1.5 text-xs text-white outline-none focus:border-violet-400"
              >
                {TONE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="ceo-brief-format"
                className="mb-1 block text-[11px] font-semibold text-slate-300"
              >
                Format
              </label>
              <select
                id="ceo-brief-format"
                name="format"
                value={format}
                onChange={(event) => setFormat(event.target.value as BriefFormat)}
                className="w-full rounded-lg border border-[#252D54] bg-[#0B0E1A] px-2 py-1.5 text-xs text-white outline-none focus:border-violet-400"
              >
                {FORMAT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Collapsible 13 Content Presets Drawer */}
        <div className="rounded-xl border border-[#252D54] bg-[#0B0E1A]">
          <button
            type="button"
            onClick={() => setShowPresets((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-semibold text-slate-200 hover:text-white"
          >
            <span className="flex items-center gap-2">
              <FileText size={13} className="text-violet-400" />
              Preset Niche Detail (13 Jenis · Rp 0):{" "}
              <span className="font-mono text-cyan-300">
                {activePreset?.shortLabel ?? "Otomatis dari Style"}
              </span>
            </span>
            {showPresets ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {showPresets && (
            <div className="space-y-2 border-t border-[#1E2547] p-3">
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory("all")}
                  className={`rounded-md border px-2 py-1 text-[10px] font-medium ${
                    selectedCategory === "all"
                      ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100"
                      : "border-[#252D54] bg-[#13182B] text-slate-400 hover:text-white"
                  }`}
                >
                  Semua ({CONTENT_PRESETS.length})
                </button>
                {CONTENT_PRESET_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`rounded-md border px-2 py-1 text-[10px] font-medium ${
                      selectedCategory === cat.id
                        ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100"
                        : "border-[#252D54] bg-[#13182B] text-slate-400 hover:text-white"
                    }`}
                  >
                    {cat.shortLabel}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {visiblePresets.map((preset) => {
                  const selected = effectivePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-left transition ${
                        selected
                          ? "border-violet-400/60 bg-violet-500/20 text-white"
                          : "border-[#252D54] bg-[#13182B] text-slate-300 hover:border-slate-500"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[11px] font-semibold">
                          {preset.shortLabel}
                        </span>
                        <span className="shrink-0 font-mono text-[9px] text-cyan-300">
                          {preset.recommendedAspectRatio}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[9px] text-slate-400">
                        {preset.recommendedTtsRate.toFixed(2)}x ·{" "}
                        {preset.voiceEmotions[0]}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </form>

      {/* Active Pipeline Tracker */}
      {activeTasks.length > 0 && (
        <div className="border-t border-[#252D54] px-4 py-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-white">
                Status Pipeline Aktif{" "}
                <span className="font-mono text-[10px] font-normal text-slate-400">
                  ({resolvedProjectId})
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {isCompleted
                  ? "Seluruh tahap produksi selesai — siap diputar & dirender ke .webm."
                  : waitingApprovalTask
                    ? "Pipeline berhenti sementara di Gate 1 menunggu ACC CEO."
                    : "Tim AI sedang memproses tahapan produksi sesuai Reference DNA."}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {isCompleted && onOpenEditor && resolvedProjectId && (
                <button
                  type="button"
                  onClick={() => onOpenEditor(resolvedProjectId, true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-cyan-500 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 transition hover:from-emerald-400 hover:to-cyan-400"
                >
                  <Zap size={12} />
                  Auto-Render .webm
                </button>
              )}
              {hasActivePipeline && (
                <button
                  type="button"
                  onClick={handleCancelProject}
                  className="rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20"
                >
                  Batalkan
                </button>
              )}
            </div>
          </div>

          <ol className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-5">
            {activeTasks.map((task) => {
              const badge = STATUS_BADGE_MAP[task.status];
              return (
                <li
                  key={task.id}
                  className="rounded-xl border border-[#252D54] bg-[#0B0E1A] p-2.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[11px] font-bold text-white">
                      {ROLE_LABELS[task.role]}
                    </span>
                    {renderStatusIcon(task.status)}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[10px] leading-tight text-slate-400">
                    {task.currentStep ?? task.title}
                  </p>
                  <span
                    className={`mt-1.5 inline-flex rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </li>
              );
            })}
          </ol>

          {waitingApprovalTask && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-400/40 bg-amber-500/10 p-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-200">
                  Gate 1: Persetujuan Hook &amp; Naskah Diperlukan
                </p>
                <p className="mt-0.5 text-[11px] text-amber-100/80">
                  {waitingApprovalTask.title} siap ditinjau sebelum lanjut ke Animator AI, Editor &amp; QC.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleApprove}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <CheckCircle2 size={14} />
                  Setujui &amp; Lanjut
                </button>
                {onOpenEditor && resolvedProjectId && (
                  <button
                    type="button"
                    onClick={() => onOpenEditor(resolvedProjectId, false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25"
                  >
                    <Film size={14} />
                    Tinjau di Editor
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default CeoCommandCenter;
