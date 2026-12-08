import { useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Cpu,
  Film,
  Link2,
  Loader2,
  MessageSquareQuote,
  Monitor,
  Music2,
  Palette,
  Plus,
  Send,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import type {
  EmployeeRole,
  TaskStatus,
  WorkTask,
} from "../../agents/agent-types.ts";
import {
  AI_IMAGE_STYLE_GROUPS,
  AI_IMAGE_STYLE_PRESETS,
  getAiImageStylePreset,
  getAiImageStylesByGroup,
  getPreferredAiImageStyle,
  savePreferredAiImageStyle,
  subscribePreferredAiImageStyle,
  type AiImageStyleGroupId,
  type AiImageStyleId,
} from "../../agents/ai-image-client.ts";
import {
  deleteCustomAiImageStyle,
  getCustomAiImageStylesSnapshot,
  subscribeCustomAiImageStyles,
} from "../../agents/custom-image-style-store.ts";
import {
  getAutoPilotDefaultsSnapshot,
  getRawAssetSourceLabel,
  saveAutoPilotDefaults,
  subscribeAutoPilotDefaults,
} from "../../agents/autopilot-defaults.ts";
import {
  BGM_PRESET_OPTIONS,
  type BgmPresetId,
} from "../../agents/cinematic-types.ts";
import {
  SLANG_STYLE_PRESETS,
  getPreferredBgmPreset,
  getPreferredSlangStyle,
  getSlangStylePreset,
  savePreferredBgmPreset,
  savePreferredSlangStyle,
  subscribePreferredBgmPreset,
  subscribePreferredSlangStyle,
  type SlangStyleId,
} from "../../agents/voice-style-presets.ts";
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
  studioReferenceStore,
  type VideoStyleCategoryId,
} from "../../agents/reference-style-dna.ts";
import {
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
import type { ReferenceScriptCloneContext } from "../../agents/script-cloner-client.ts";
import { ReferenceStyleClonerModal } from "./ReferenceStyleClonerModal.tsx";
import { ScriptClonerModal } from "./ScriptClonerModal.tsx";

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

const TONE_LABEL_MAP: Record<BriefTone, string> = {
  edukatif: "Edukatif",
  storytelling: "Storytelling",
  santai: "Santai",
  profesional: "Profesional",
  energik: "Energik",
};

const YOUTUBE_DURATIONS: readonly BriefDurationSeconds[] = [60, 180, 300];
const SHORTS_DURATIONS: readonly BriefDurationSeconds[] = [15, 30, 45, 60];

const QUICK_IDEAS: readonly {
  label: string;
  topic: string;
  aiStyleId: AiImageStyleId;
  aspectRatio: "16:9" | "9:16";
  duration: BriefDurationSeconds;
}[] = [
  {
    label: "Stickman Cozy · Tanpa Sosmed",
    topic: "Hidupmu jika tanpa sosial media selama 1 tahun",
    aiStyleId: "comic_opinion_2d",
    aspectRatio: "16:9",
    duration: 180,
  },
  {
    label: "Stickman Bohlam · Frugal Living",
    topic: "Kerja keras tiap hari tapi kok nggak pernah merasa cukup",
    aiStyleId: "stickman_moody_glow",
    aspectRatio: "16:9",
    duration: 180,
  },
  {
    label: "Stickman Spotlight · Hemat vs Pelit",
    topic: "Cara diam-diam jadi kaya lewat frugal living bukan pelit tapi sadar",
    aiStyleId: "stickman_spotlight",
    aspectRatio: "9:16",
    duration: 60,
  },
  {
    label: "Pixel Art 16-Bit · Eksperimen Tech",
    topic: "30 hari bertahan hidup pakai Linux nyerah atau ketagihan",
    aiStyleId: "pixel_art_cozy",
    aspectRatio: "16:9",
    duration: 180,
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

function mapAiStyleToVideoCategory(styleId: AiImageStyleId): VideoStyleCategoryId {
  switch (styleId) {
    case "stickman":
    case "stickman_moody_glow":
    case "stickman_spotlight":
    case "chalkboard_sketch":
      return "whiteboard_doodle";
    case "comic_opinion_2d":
    case "pixel_art_cozy":
    case "anime_ghibli":
    case "cartoon_2d":
    case "watercolor_book":
    case "paper_cutout_craft":
      return "cartoon_2d";
    case "isometric_3d":
      return "illustration_3d";
    case "editorial_kurzgesagt":
      return "motion_graph";
    default:
      return "cinematic_story";
  }
}

function mapAiStyleToDefaultContentPreset(styleId: AiImageStyleId): ContentPresetId {
  switch (styleId) {
    case "comic_opinion_2d":
    case "stickman_moody_glow":
    case "stickman_spotlight":
    case "stickman":
    case "chalkboard_sketch":
      return "stickman_ai";
    case "paper_cutout_craft":
      return "paper_cutout_explainer";
    case "noir_comic":
      return "bedah_kasus";
    case "cyberpunk_neon":
      return "berita_tech";
    case "cinematic":
      return "motivasi_filosofi";
    case "cartoon_2d":
    case "anime_ghibli":
    case "watercolor_book":
    case "pixel_art_cozy":
    case "editorial_kurzgesagt":
    case "isometric_3d":
    default:
      return "animasi_edukasi";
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
  const preferredStyleId = useSyncExternalStore(
    (listener) => subscribePreferredAiImageStyle(listener),
    () => getPreferredAiImageStyle(),
    () => getPreferredAiImageStyle(),
  );
  const preferredSlangStyleId = useSyncExternalStore(
    (listener) => subscribePreferredSlangStyle(listener),
    () => getPreferredSlangStyle(),
    () => getPreferredSlangStyle(),
  );
  const preferredBgmPreset = useSyncExternalStore(
    (listener) => subscribePreferredBgmPreset(listener),
    () => getPreferredBgmPreset(),
    () => getPreferredBgmPreset(),
  );
  const customStyles = useSyncExternalStore(
    (listener) => subscribeCustomAiImageStyles(listener),
    () => getCustomAiImageStylesSnapshot(),
    () => getCustomAiImageStylesSnapshot(),
  );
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
  const snapshot = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.getSnapshot(),
    () => store.getSnapshot(),
  );

  const [topic, setTopic] = useState("");
  const [selectedStyleGroup, setSelectedStyleGroup] =
    useState<AiImageStyleGroupId>(() => getAiImageStylePreset(preferredStyleId).groupId);
  const [selectedCategory, setSelectedCategory] = useState<
    ContentPresetCategoryId | "all"
  >("all");
  const [contentPresetId, setContentPresetId] = useState<ContentPresetId | "">(
    "",
  );
  const [showStyleGallery, setShowStyleGallery] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [clonerOpen, setClonerOpen] = useState(false);
  const [scriptClonerOpen, setScriptClonerOpen] = useState(false);
  const [durationSeconds, setDurationSeconds] = useState<BriefDurationSeconds>(
    () => (refState.aspectRatio === "16:9" ? 180 : savedDefaults.durationSeconds),
  );
  const [tone, setTone] = useState<BriefTone>(
    () => getSlangStylePreset(preferredSlangStyleId).recommendedTone ?? savedDefaults.tone,
  );
  const [format] = useState<BriefFormat>(BRIEF_FORMATS[0]);
  const [autoPilotEnabled, setAutoPilotEnabled] = useState<boolean>(
    () => savedDefaults.autoPilotEnabled,
  );
  const [autoRenderWebm, setAutoRenderWebm] = useState<boolean>(
    () => savedDefaults.autoRenderWebm,
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [localProjectId, setLocalProjectId] = useState<string | null>(null);

  const activeStylePreset = getAiImageStylePreset(preferredStyleId);
  const activeSlangPreset = getSlangStylePreset(preferredSlangStyleId);
  const activeBgmMeta =
    BGM_PRESET_OPTIONS.find((item) => item.id === preferredBgmPreset) ??
    BGM_PRESET_OPTIONS[0];
  const visibleGroupStyles = getAiImageStylesByGroup(selectedStyleGroup);
  const isYouTubeMode = refState.aspectRatio === "16:9";
  const durationChoices = isYouTubeMode ? YOUTUBE_DURATIONS : SHORTS_DURATIONS;

  const handleSelectSlangStyle = (nextId: SlangStyleId) => {
    savePreferredSlangStyle(nextId);
    const preset = getSlangStylePreset(nextId);
    savePreferredBgmPreset(preset.recommendedBgm);
    setTone(preset.recommendedTone);
  };

  const visiblePresets =
    selectedCategory === "all"
      ? CONTENT_PRESETS
      : CONTENT_PRESETS.filter((item) => item.category === selectedCategory);

  const handleSelectTargetPlatform = (target: "youtube" | "shorts") => {
    if (target === "youtube") {
      studioReferenceStore.setAspectRatio("16:9");
      if (durationSeconds < 60) {
        setDurationSeconds(180);
      }
    } else {
      studioReferenceStore.setAspectRatio("9:16");
      if (durationSeconds > 60) {
        setDurationSeconds(60);
      }
    }
  };

  const handleSelectAiStyle = (styleId: AiImageStyleId) => {
    savePreferredAiImageStyle(styleId);
    const preset = getAiImageStylePreset(styleId);
    setSelectedStyleGroup(preset.groupId);
    studioReferenceStore.setProductionMode("full_ai");
    studioReferenceStore.setStyleCategory(mapAiStyleToVideoCategory(styleId));
  };

  const handleSelectPreset = (nextId: ContentPresetId | "") => {
    setContentPresetId(nextId);
    const chosen = getContentPresetById(nextId || undefined);
    if (chosen) {
      setDurationSeconds(chosen.recommendedDurationSeconds);
      setTone(chosen.recommendedTone);
      studioReferenceStore.setAspectRatio(chosen.recommendedAspectRatio);
    }
  };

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

  const launchProduction = (
    overrideTopic?: string,
    overrideDuration?: BriefDurationSeconds,
    overrideAiStyleId?: AiImageStyleId,
    overrideAspectRatio?: "16:9" | "9:16",
    overrideReferenceScript?: ReferenceScriptCloneContext,
  ) => {
    const chosenTopic = (overrideTopic ?? topic).trim();
    const chosenDuration = overrideDuration ?? durationSeconds;
    const chosenAiStyle = overrideAiStyleId ?? preferredStyleId;
    const chosenAspect = overrideAspectRatio ?? refState.aspectRatio;
    const mappedCategory = mapAiStyleToVideoCategory(chosenAiStyle);

    savePreferredAiImageStyle(chosenAiStyle);
    studioReferenceStore.setProductionMode("full_ai");
    studioReferenceStore.setAspectRatio(chosenAspect);
    studioReferenceStore.setStyleCategory(mappedCategory);

    const validation = validateProductionBrief({
      topic: chosenTopic,
      durationSeconds: chosenDuration,
      tone,
      format,
      contentPresetId:
        (contentPresetId || undefined) ??
        mapAiStyleToDefaultContentPreset(chosenAiStyle),
      videoStyleCategory: mappedCategory,
      aiImageStyle: chosenAiStyle,
      productionMode: "full_ai",
      aspectRatio: chosenAspect,
      referenceStyleDna: studioReferenceStore.getSnapshot().activeReferenceDna,
      ...(overrideReferenceScript
        ? { referenceScriptContext: overrideReferenceScript }
        : {}),
      slangStyleId: preferredSlangStyleId,
      bgmPreset: preferredBgmPreset,
      autoPilot: autoPilotEnabled,
      llmProvider: llmStatus.activeProvider,
    });

    if (!validation.valid) {
      setFormError(validation.errors[0] ?? "Periksa kembali topik video Anda.");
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
    if (!waitingApprovalTask) return;
    orchestrator.approveTask(waitingApprovalTask.id, undefined, { stepDelayMs });
  };

  const handleCancelProject = () => {
    if (!resolvedProjectId) return;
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
      {/* Header bersih & langsung ke inti */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#252D54] px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-cyan-500 text-white shadow">
            <Sparkles size={15} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2
              id="ceo-command-center-title"
              className="text-sm font-bold text-white sm:text-base"
            >
              Buat Video Baru
            </h2>
            <p className="text-[11px] text-slate-400">
              Tulis topik → pilih gaya bahasa &amp; musik → klik Buat Video.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
          <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-1 text-violet-100">
            {isYouTubeMode ? "16:9" : "9:16"} · {formatDurationShort(durationSeconds)}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-1 text-cyan-100">
            <span
              className="inline-flex overflow-hidden rounded-sm border border-white/25"
              aria-hidden="true"
            >
              {activeStylePreset.swatches.map((hex) => (
                <span
                  key={hex}
                  className="h-2.5 w-1.5"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </span>
            {activeStylePreset.shortLabel}
          </span>
          <span className="hidden rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-amber-100 sm:inline-flex">
            {activeSlangPreset.shortLabel}
          </span>
          <span className="hidden rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1 text-emerald-100 md:inline-flex">
            Ardi · {activeBgmMeta.shortLabel}
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4 p-4 sm:p-5">
        {/* LANGKAH 1: TOPIK VIDEO */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="ceo-brief-topic"
              className="text-xs font-bold text-white"
            >
              1. Topik atau Judul Video
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setScriptClonerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 transition hover:bg-cyan-500/25"
              >
                <Link2 size={12} aria-hidden="true" />
                <span>Clone dari Link</span>
              </button>
              <span className="font-mono text-[10px] text-slate-400">
                {expectedScenes} scene · 1 panel/scene
              </span>
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Sparkles
                size={15}
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-amber-400"
              />
              <input
                id="ceo-brief-topic"
                name="topic"
                type="text"
                required
                maxLength={180}
                value={topic}
                onChange={(event) => {
                  setTopic(event.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Contoh: Kenapa gaji selalu habis padahal sudah hemat..."
                aria-invalid={formError !== null}
                aria-describedby={
                  formError ? "ceo-brief-topic-error" : undefined
                }
                className="w-full rounded-xl border border-[#2A3366] bg-[#0B0E1A] py-3 pl-10 pr-4 text-xs text-white placeholder-slate-500 outline-none transition focus:border-violet-500 focus:ring-1 focus:ring-violet-500 sm:text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={hasActivePipeline}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-3 text-xs font-bold text-white shadow-[0_0_20px_rgba(124,58,237,0.45)] transition hover:from-violet-500 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
            >
              {autoPilotEnabled ? <Zap size={15} /> : <Send size={15} />}
              <span>
                {autoPilotEnabled ? "Buat Video Otomatis" : "Mulai Produksi"}
              </span>
            </button>
          </div>

          {formError && (
            <p
              id="ceo-brief-topic-error"
              role="alert"
              className="flex items-center gap-1.5 text-xs text-rose-300"
            >
              <AlertCircle size={14} />
              {formError}
            </p>
          )}

          {/* Ide Cepat (horizontal scroll di mobile agar tetap ringkas) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
            <span className="shrink-0 text-[10.5px] font-medium text-slate-400">
              Coba cepat:
            </span>
            {QUICK_IDEAS.map((idea) => (
              <button
                key={idea.label}
                type="button"
                disabled={hasActivePipeline}
                onClick={() => {
                  setTopic(idea.topic);
                  setDurationSeconds(idea.duration);
                  handleSelectAiStyle(idea.aiStyleId);
                  launchProduction(
                    idea.topic,
                    idea.duration,
                    idea.aiStyleId,
                    idea.aspectRatio,
                  );
                }}
                className="shrink-0 rounded-full border border-[#283160] bg-[#0B0E1A] px-2.5 py-1 text-[10.5px] text-slate-300 transition hover:border-violet-400/60 hover:bg-violet-600/20 hover:text-white disabled:opacity-45"
              >
                {idea.label}
              </button>
            ))}
          </div>
        </div>

        {/* LANGKAH 2: GAYA BAHASA GAUL CIRI KHAS + MUSIK PENGIRING (BGM) */}
        <div className="grid gap-3 rounded-xl border border-[#252D54] bg-[#0B0E1A] p-3.5 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-white">
                <MessageSquareQuote size={14} className="text-amber-300" aria-hidden="true" />
                2. Gaya Bahasa (Naskah + Suara Ardi)
              </p>
              <span className="font-mono text-[10px] text-amber-200">
                {activeSlangPreset.shortLabel} · Nada {TONE_LABEL_MAP[tone]}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SLANG_STYLE_PRESETS.map((preset) => {
                const active = preferredSlangStyleId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectSlangStyle(preset.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      active
                        ? "border-amber-400/80 bg-amber-500/20 text-amber-50 shadow-[0_0_12px_rgba(251,191,36,0.2)]"
                        : "border-[#252D54] bg-[#13182B] text-slate-300 hover:border-slate-500 hover:text-white"
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>
            <p className="rounded-lg border border-white/[0.06] bg-[#13182B]/80 px-3 py-2 text-[11px] leading-relaxed text-slate-300">
              <span className="font-semibold text-amber-200">Contoh gaya: </span>
              <span className="italic text-slate-200">
                &ldquo;{activeSlangPreset.sampleLine}&rdquo;
              </span>
            </p>
          </div>

          <div className="space-y-2 border-t border-[#1E2547] pt-3 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-3.5 lg:pt-0">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="ceo-bgm-preset"
                className="flex items-center gap-1.5 text-xs font-bold text-white"
              >
                <Music2 size={14} className="text-emerald-300" aria-hidden="true" />
                Musik Pengiring (BGM)
              </label>
              <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9.5px] text-emerald-200">
                Suara: Ardi
              </span>
            </div>
            <select
              id="ceo-bgm-preset"
              value={preferredBgmPreset}
              onChange={(event) =>
                savePreferredBgmPreset(event.target.value as BgmPresetId)
              }
              className="w-full rounded-xl border border-[#252D54] bg-[#13182B] px-3 py-2 text-xs font-semibold text-white outline-none transition focus:border-emerald-400"
            >
              {BGM_PRESET_OPTIONS.map((bgm) => (
                <option key={bgm.id} value={bgm.id}>
                  {bgm.label}
                </option>
              ))}
            </select>
            <p className="text-[10.5px] leading-relaxed text-slate-400">
              {activeBgmMeta.description} (Otomatis ducking lembut saat Ardi bicara.)
            </p>
          </div>
        </div>

        {/* LANGKAH 3: FORMAT, DURASI & GAYA VISUAL RINGKAS */}
        <div className="space-y-3 rounded-xl border border-[#252D54] bg-[#0B0E1A] p-3.5">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-white">3. Format &amp; Durasi</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={isYouTubeMode}
                  onClick={() => handleSelectTargetPlatform("youtube")}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition ${
                    isYouTubeMode
                      ? "border-violet-400 bg-violet-500/20 text-white"
                      : "border-[#252D54] bg-[#13182B] text-slate-300 hover:border-slate-500"
                  }`}
                >
                  <Monitor size={15} className="shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold">YouTube 16:9</p>
                    <p className="truncate text-[10px] text-slate-400">Landscape</p>
                  </div>
                </button>

                <button
                  type="button"
                  aria-pressed={!isYouTubeMode}
                  onClick={() => handleSelectTargetPlatform("shorts")}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition ${
                    !isYouTubeMode
                      ? "border-cyan-400 bg-cyan-500/20 text-white"
                      : "border-[#252D54] bg-[#13182B] text-slate-300 hover:border-slate-500"
                  }`}
                >
                  <Smartphone size={15} className="shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold">Shorts 9:16</p>
                    <p className="truncate text-[10px] text-slate-400">Vertikal</p>
                  </div>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-white">Durasi Video</p>
                <span className="font-mono text-[10px] text-cyan-300">
                  {expectedScenes} scene
                </span>
              </div>
              <div
                className={`grid gap-2 ${
                  durationChoices.length === 3 ? "grid-cols-3" : "grid-cols-4"
                }`}
              >
                {durationChoices.map((seconds) => {
                  const selected = durationSeconds === seconds;
                  return (
                    <button
                      key={seconds}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setDurationSeconds(seconds)}
                      className={`rounded-xl border px-2 py-2.5 text-xs font-bold transition ${
                        selected
                          ? isYouTubeMode
                            ? "border-violet-400 bg-violet-500/25 text-white"
                            : "border-cyan-400 bg-cyan-500/20 text-cyan-100"
                          : "border-[#252D54] bg-[#13182B] text-slate-400 hover:border-slate-500 hover:text-white"
                      }`}
                    >
                      {formatDurationShort(seconds)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Ringkasan Gaya Gambar AI Aktif + Toggle Galeri 15 Gaya agar layar tetap rapi di Desktop & Mobile */}
          <div className="border-t border-[#1E2547] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <div
                  className="flex shrink-0 overflow-hidden rounded-md border border-white/20"
                  aria-hidden="true"
                >
                  {activeStylePreset.swatches.map((hex) => (
                    <span
                      key={hex}
                      className="h-6 w-2.5"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <Palette size={13} className="text-fuchsia-400" aria-hidden="true" />
                    <span className="truncate">
                      Gaya Visual: {activeStylePreset.shortLabel}
                    </span>
                  </p>
                  <p className="truncate text-[10.5px] text-slate-400">
                    1 panel ilustrasi tunggal per scene · sinkron topik
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowStyleGallery((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-400/45 bg-fuchsia-500/15 px-3 py-1.5 text-[11px] font-bold text-fuchsia-100 transition hover:bg-fuchsia-500/25"
                >
                  <span>
                    {showStyleGallery
                      ? "Tutup Pilihan Gaya"
                      : `Ganti Gaya (${AI_IMAGE_STYLE_PRESETS.length + customStyles.length})`}
                  </span>
                  {showStyleGallery ? (
                    <ChevronUp size={13} />
                  ) : (
                    <ChevronDown size={13} />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setClonerOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#13182B] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-fuchsia-400/50 hover:text-white"
                >
                  <Plus size={12} aria-hidden="true" />
                  Kloning Style
                </button>
              </div>
            </div>

            {showStyleGallery && (
              <div className="mt-3 space-y-2.5 border-t border-[#1E2547] pt-3">
                <div className="flex flex-wrap gap-1">
                  {AI_IMAGE_STYLE_GROUPS.map((group) => {
                    const active = selectedStyleGroup === group.id;
                    const count = AI_IMAGE_STYLE_PRESETS.filter(
                      (item) => item.groupId === group.id,
                    ).length;
                    return (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() => setSelectedStyleGroup(group.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[10.5px] font-semibold transition ${
                          active
                            ? "border-fuchsia-400/70 bg-fuchsia-500/20 text-white"
                            : "border-[#252D54] bg-[#13182B] text-slate-400 hover:border-slate-500 hover:text-slate-200"
                        }`}
                      >
                        {group.shortLabel} ({count})
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setSelectedStyleGroup("custom_reference")}
                    className={`rounded-lg border px-2.5 py-1 text-[10.5px] font-semibold transition ${
                      selectedStyleGroup === "custom_reference"
                        ? "border-cyan-400/75 bg-cyan-500/20 text-cyan-50"
                        : "border-[#252D54] bg-[#13182B] text-slate-400 hover:border-cyan-400/40 hover:text-cyan-100"
                    }`}
                  >
                    ★ Referensi Saya ({customStyles.length})
                  </button>
                </div>

          {selectedStyleGroup === "custom_reference" ? (
            customStyles.length === 0 ? (
              <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-dashed border-fuchsia-400/40 bg-[#13182B]/75 p-4 text-center sm:flex-row sm:text-left">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-white">
                    Belum ada Gaya Referensi Custom — Upload gambar apapun!
                  </p>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    Upload screenshot channel favorit, komik, ilustrasi, atau tulis deskripsi gaya bebas. Sistem mengekstrak palet warna, goresan &amp; karakter konsisten untuk semua scene.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setClonerOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-3.5 py-2 text-xs font-bold text-white shadow transition hover:brightness-110"
                >
                  <Sparkles size={13} aria-hidden="true" />
                  Kloning Style Pertama
                </button>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {customStyles.map((custom) => {
                  const selected = preferredStyleId === custom.id;
                  return (
                    <div
                      key={custom.id}
                      className={`group relative flex flex-col justify-between gap-1.5 rounded-xl border p-3 text-left transition ${
                        selected
                          ? "border-cyan-400 bg-gradient-to-br from-cyan-500/20 via-violet-500/15 to-[#13182B] text-white shadow-[0_0_16px_rgba(34,211,238,0.22)]"
                          : "border-[#252D54] bg-[#13182B] text-slate-300 hover:border-slate-500 hover:text-white"
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleSelectAiStyle(custom.id)}
                        className="flex flex-1 flex-col justify-between gap-2 text-left"
                      >
                        <div className="flex items-center justify-between gap-2 pr-6">
                          <div className="flex items-center gap-1.5">
                            {custom.referenceThumbDataUrl ? (
                              <img
                                src={custom.referenceThumbDataUrl}
                                alt=""
                                className="h-6 w-10 rounded border border-white/20 object-cover"
                              />
                            ) : null}
                            <div
                              className="flex items-center overflow-hidden rounded-md border border-white/20"
                              aria-hidden="true"
                            >
                              {custom.swatches.map((hex, idx) => (
                                <span
                                  key={`${custom.id}-${idx}-${hex}`}
                                  className="h-3.5 w-3.5"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </div>
                          </div>
                          {selected ? (
                            <span className="rounded-full bg-emerald-500/25 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-200">
                              DIPILIH
                            </span>
                          ) : (
                            <span className="rounded-full bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-cyan-200">
                              CUSTOM
                            </span>
                          )}
                        </div>
                        <div>
                          <p className="truncate text-xs font-bold leading-snug text-white">
                            {custom.shortLabel || custom.label}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-slate-400">
                            {custom.description}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Hapus gaya ${custom.label}`}
                        title="Hapus gaya custom"
                        onClick={(event) => {
                          event.stopPropagation();
                          deleteCustomAiImageStyle(custom.id);
                          if (preferredStyleId === custom.id) {
                            savePreferredAiImageStyle("anime_ghibli");
                          }
                        }}
                        className="absolute right-2 top-2 rounded-md border border-white/10 bg-[#0B0E1A]/85 p-1 text-slate-400 transition hover:border-rose-400/50 hover:text-rose-300"
                      >
                        <Trash2 size={11} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setClonerOpen(true)}
                  className="flex min-h-[92px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-fuchsia-400/45 bg-[#13182B]/60 p-3 text-center text-fuchsia-200 transition hover:border-fuchsia-300 hover:bg-fuchsia-500/15"
                >
                  <Plus size={16} aria-hidden="true" />
                  <span className="text-[11px] font-bold">Tambah Referensi Baru</span>
                  <span className="text-[9.5px] text-slate-400">
                    Upload gambar / deskripsi
                  </span>
                </button>
              </div>
            )
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {visibleGroupStyles.map((style) => {
                const selected = preferredStyleId === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleSelectAiStyle(style.id)}
                    className={`flex flex-col justify-between gap-1.5 rounded-xl border p-3 text-left transition ${
                      selected
                        ? "border-fuchsia-400 bg-gradient-to-br from-fuchsia-500/20 via-violet-500/15 to-[#13182B] text-white shadow-[0_0_16px_rgba(217,70,239,0.22)]"
                        : "border-[#252D54] bg-[#13182B] text-slate-300 hover:border-slate-500 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="flex items-center overflow-hidden rounded-md border border-white/20"
                        aria-hidden="true"
                      >
                        {style.swatches.map((hex) => (
                          <span
                            key={hex}
                            className="h-3.5 w-3.5"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      {selected ? (
                        <span className="rounded-full bg-emerald-500/25 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-200">
                          DIPILIH
                        </span>
                      ) : style.isReferenceCore ? (
                        <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-200">
                          REFERENSI
                        </span>
                      ) : null}
                    </div>
                    <div>
                      <p className="text-xs font-bold leading-snug text-white">
                        {style.shortLabel}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-slate-400">
                        {style.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
              </div>
            )}
          </div>
        </div>

        {/* PENGATURAN LANJUTAN (TERLIPAT RAPI AGAR UI RINGKAS) */}
        <div className="rounded-xl border border-[#252D54] bg-[#0B0E1A]">
          <button
            type="button"
            onClick={() => setShowAdvanced((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[11px] font-semibold text-slate-300 hover:text-white"
          >
            <span className="flex flex-wrap items-center gap-2">
              <SlidersHorizontal size={13} className="text-cyan-400" />
              <span>Pengaturan Lanjutan (Opsional)</span>
              <span className="font-mono text-[10px] text-slate-400">
                · AI: {llmStatus.resolvedLabel} ·{" "}
                {autoPilotEnabled ? "Auto-Pilot ON" : "Manual"}
              </span>
            </span>
            {showAdvanced ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {showAdvanced && (
            <div className="space-y-3.5 border-t border-[#1E2547] p-3.5">
              <div className="grid gap-3 lg:grid-cols-2">
                {/* Model AI */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                      <Cpu size={13} className="text-cyan-400" aria-hidden="true" />
                      Model AI Penulis Naskah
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
                          onClick={() =>
                            setActiveLlmProvider(opt.id as LlmProviderId)
                          }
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

                {/* Auto-Pilot & Gaya Bahasa */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <p className="text-[11px] font-semibold text-white">
                          Auto-Pilot ({getRawAssetSourceLabel(savedDefaults.rawAssetSource)})
                        </p>
                        {onOpenAutoPilotSettings && (
                          <button
                            type="button"
                            onClick={onOpenAutoPilotSettings}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-cyan-300 underline hover:text-cyan-200"
                          >
                            <Settings size={10} aria-hidden="true" />
                            Setel
                          </button>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-400">
                        Otomatis ACC naskah &amp; langsung buka Editor Video.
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
                      aria-label="Aktifkan Auto-Pilot"
                    >
                      <span className="block size-5 rounded-full bg-white shadow" />
                    </button>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-[11px] font-medium text-violet-100">
                    <input
                      type="checkbox"
                      checked={autoRenderWebm}
                      disabled={!autoPilotEnabled}
                      onChange={(event) => {
                        const next = event.target.checked;
                        setAutoRenderWebm(next);
                        saveAutoPilotDefaults({ autoRenderWebm: next });
                      }}
                      className="rounded border-violet-400 bg-[#0B0E1A] text-violet-500"
                    />
                    <span>Auto-Render .webm otomatis setelah naskah siap</span>
                  </label>
                </div>
              </div>

              {/* Preset Niche Opsional */}
              <div className="space-y-2 border-t border-[#1E2547] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-300">
                    Preset Niche Naskah (Opsional)
                  </span>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory("all")}
                      className={`rounded-md border px-2 py-0.5 text-[10px] ${
                        selectedCategory === "all"
                          ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100"
                          : "border-[#252D54] bg-[#13182B] text-slate-400"
                      }`}
                    >
                      Semua
                    </button>
                    {CONTENT_PRESET_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`rounded-md border px-2 py-0.5 text-[10px] ${
                          selectedCategory === cat.id
                            ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100"
                            : "border-[#252D54] bg-[#13182B] text-slate-400"
                        }`}
                      >
                        {cat.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {visiblePresets.map((preset) => {
                    const selected = contentPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          handleSelectPreset(selected ? "" : preset.id)
                        }
                        className={`rounded-lg border px-2.5 py-1.5 text-left text-[10.5px] transition ${
                          selected
                            ? "border-violet-400/60 bg-violet-500/20 text-white"
                            : "border-[#252D54] bg-[#13182B] text-slate-300 hover:border-slate-500"
                        }`}
                      >
                        <span className="block truncate font-semibold">
                          {preset.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </form>

      {/* Active Pipeline Tracker */}
      {activeTasks.length > 0 && (
        <div className="border-t border-[#252D54] px-4 py-3.5 sm:px-5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-white">
                Progres Produksi Aktif{" "}
                <span className="font-mono text-[10px] font-normal text-slate-400">
                  ({resolvedProjectId})
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {isCompleted
                  ? "Naskah & persiapan selesai — siap dibuka di Editor Video untuk generate gambar & render .webm."
                  : waitingApprovalTask
                    ? "Menunggu persetujuan Anda di Gate 1 sebelum lanjut."
                    : "Tim AI sedang memproses tahapan produksi video Anda."}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {isCompleted && onOpenEditor && resolvedProjectId && (
                <button
                  type="button"
                  onClick={() => onOpenEditor(resolvedProjectId, false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-cyan-500 px-3 py-1.5 text-[11px] font-extrabold text-slate-950 transition hover:from-emerald-400 hover:to-cyan-400"
                >
                  <Film size={12} />
                  Buka Editor Video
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
                  Gate 1: Persetujuan Naskah Diperlukan
                </p>
                <p className="mt-0.5 text-[11px] text-amber-100/80">
                  {waitingApprovalTask.title} siap ditinjau sebelum lanjut ke Editor Video.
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
      <ReferenceStyleClonerModal
        open={clonerOpen}
        onClose={() => setClonerOpen(false)}
        onStyleSaved={(saved) => {
          handleSelectAiStyle(saved.id);
          setSelectedStyleGroup("custom_reference");
        }}
      />
      <ScriptClonerModal
        open={scriptClonerOpen}
        defaultAspectRatio={refState.aspectRatio}
        defaultDurationSeconds={durationSeconds}
        onClose={() => setScriptClonerOpen(false)}
        onStartProduction={(payload) => {
          setTopic(payload.topic);
          setDurationSeconds(payload.durationSeconds);
          launchProduction(
            payload.topic,
            payload.durationSeconds,
            preferredStyleId,
            payload.aspectRatio,
            payload.referenceScriptContext,
          );
        }}
      />
    </section>
  );
}

export default CeoCommandCenter;
