import type { EmployeeRole, TaskError, WorkTask } from "./agent-types.ts";
import {
  getAiImageStylePreset,
  isValidAiImageStyleId,
  type AiImageStyleId,
} from "./ai-image-client.ts";
import {
  sanitizeNarration,
  sanitizeOnScreenText,
} from "./anti-ai-rules.ts";
import {
  DEFAULT_CINEMATIC_CONFIG,
  isValidBgmPresetId,
  isValidFoleySfxType,
  isValidSceneLayoutType,
  normalizeCinematicConfig,
  type BgmPresetId,
} from "./cinematic-types.ts";
import {
  getSlangStylePreset,
  isValidSlangStyleId,
  type SlangStyleId,
} from "./voice-style-presets.ts";
import {
  getContentPresetById,
  isValidContentPresetId,
  type ContentPresetId,
} from "./content-presets.ts";
import {
  buildTeamBriefingForPreset,
  type TeamRoleBriefingItem,
} from "./employee-skills.ts";
import { isValidElevenLabsModelId } from "./elevenlabs-client.ts";
import { hasGeminiApiKey } from "./gemini-client.ts";
import { isValidGeminiTtsVoiceName } from "./gemini-tts-client.ts";
import {
  isValidLlmProviderId,
  type LlmProviderId,
} from "./multi-llm-client.ts";
import {
  DEFAULT_NEURAL_VOICE_ID,
  isValidNeuralVoiceId,
} from "./neural-tts-client.ts";
import {
  getVideoStyleCategoryById,
  isValidVideoStyleCategoryId,
  studioReferenceStore,
  type ReferenceStyleDna,
  type StudioProductionMode,
  type VideoStyleCategoryId,
} from "./reference-style-dna.ts";
import type { ReferenceScriptCloneContext } from "./script-cloner-client.ts";
import {
  isValidVoiceEmotion,
  normalizeVoiceDirection,
} from "./voice-emotion.ts";
import { isValidVoiceEngineId } from "./voice-engine-store.ts";
import { canTransition } from "./task-state-machine.ts";
import { TaskStore, taskStore } from "./task-store.ts";
import {
  normalizeSceneAnimationOverride,
  runAnimatorWorker,
  type AnimationPlanArtifact,
} from "./workers/animator.worker.ts";
import {
  runQualityControlWorker,
  type QualityControlReport,
} from "./workers/quality-control.worker.ts";
import {
  getExpectedSceneCount,
  runScriptwriterWorker,
  type SceneVisualMedia,
  type ScriptDraftArtifact,
  type ScriptScene,
  type VideoAspectRatio,
  type WorkspaceMediaConfig,
} from "./workers/scriptwriter.worker.ts";
import {
  runVideoEditorWorker,
  type TimelineSceneClip,
  type VideoTimelineArtifact,
} from "./workers/video-editor.worker.ts";

export const BRIEF_DURATIONS = [15, 30, 45, 60, 180, 300] as const;
export type BriefDurationSeconds = (typeof BRIEF_DURATIONS)[number];

export function formatDurationShort(durationSeconds: number): string {
  if (durationSeconds >= 180 && durationSeconds % 60 === 0) {
    return `${durationSeconds / 60}m`;
  }
  return `${durationSeconds}d`;
}

export const BRIEF_TONES = [
  "edukatif",
  "santai",
  "profesional",
  "energik",
  "storytelling",
] as const;
export type BriefTone = (typeof BRIEF_TONES)[number];

export const BRIEF_FORMATS = ["voice", "text"] as const;
export type BriefFormat = (typeof BRIEF_FORMATS)[number];

export const CORE_PIPELINE_ROLES: readonly EmployeeRole[] = [
  "manager",
  "scriptwriter",
  "animator",
  "video_editor",
  "quality_control",
] as const;

export interface ProductionBrief {
  topic: string;
  durationSeconds: BriefDurationSeconds;
  tone: BriefTone;
  format: BriefFormat;
  contentPresetId?: ContentPresetId;
  videoStyleCategory?: VideoStyleCategoryId;
  aiImageStyle?: AiImageStyleId;
  productionMode?: StudioProductionMode;
  aspectRatio?: VideoAspectRatio;
  referenceStyleDna?: ReferenceStyleDna;
  referenceScriptContext?: ReferenceScriptCloneContext;
  slangStyleId?: SlangStyleId;
  bgmPreset?: BgmPresetId;
  autoPilot?: boolean;
  llmProvider?: LlmProviderId;
  projectId?: string;
}

export interface NormalizedProductionBrief {
  topic: string;
  durationSeconds: BriefDurationSeconds;
  tone: BriefTone;
  format: BriefFormat;
  contentPresetId?: ContentPresetId;
  videoStyleCategory?: VideoStyleCategoryId;
  aiImageStyle?: AiImageStyleId;
  productionMode?: StudioProductionMode;
  aspectRatio?: VideoAspectRatio;
  referenceStyleDna?: ReferenceStyleDna;
  referenceScriptContext?: ReferenceScriptCloneContext;
  slangStyleId?: SlangStyleId;
  bgmPreset?: BgmPresetId;
  autoPilot?: boolean;
  llmProvider?: LlmProviderId;
}

export type BriefValidationResult =
  | { valid: true; normalized: NormalizedProductionBrief }
  | { valid: false; errors: readonly string[] };

export interface ProductionPlan {
  projectId: string;
  brief: NormalizedProductionBrief;
  tasks: readonly WorkTask[];
}

export interface ManagerPlanArtifact {
  mode: "DEMO";
  projectId: string;
  brief: NormalizedProductionBrief;
  plannedRoles: readonly EmployeeRole[];
  expectedSceneCount: number;
  targetDurationSeconds: BriefDurationSeconds;
  contentPresetId?: ContentPresetId;
  teamBriefing?: readonly TeamRoleBriefingItem[];
  outputRef: string;
}

export interface ProjectArtifacts {
  plan?: ManagerPlanArtifact;
  script?: ScriptDraftArtifact;
  animationPlan?: AnimationPlanArtifact;
  timeline?: VideoTimelineArtifact;
  qcReport?: QualityControlReport;
  mediaConfig?: WorkspaceMediaConfig;
}

export interface WorkerExecutionOutcome {
  nextStatus: "completed" | "waiting_user" | "failed";
  stepLabel: string;
  outputRef?: string;
  outputMessage?: string;
  additionalOutputRefs?: readonly { ref: string; message?: string }[];
  transitionMessage: string;
  error?: TaskError;
  artifactsPatch?: Partial<ProjectArtifacts>;
}

// TODO: connect to Albet AI Studio v5.0 (ai/director-client.ts, audio/*, render/*, export/*)
export interface OrchestratorWorkerAdapter {
  execute(
    task: WorkTask,
    context: {
      brief: NormalizedProductionBrief;
      projectTasks: readonly WorkTask[];
      isApproved: boolean;
      artifacts: Readonly<ProjectArtifacts>;
    },
  ): WorkerExecutionOutcome | Promise<WorkerExecutionOutcome>;
}

export interface AutoRunOptions {
  stepDelayMs?: number;
}

export type RunnerStepAction =
  | { kind: "promoted"; task: WorkTask }
  | { kind: "started"; task: WorkTask }
  | { kind: "waiting_user"; task: WorkTask }
  | { kind: "completed"; task: WorkTask }
  | { kind: "failed"; task: WorkTask }
  | { kind: "idle"; reason: "waiting_user" | "completed" | "no_runnable_task" };

interface ProjectContext {
  projectId: string;
  brief: NormalizedProductionBrief;
  approvedTaskIds: Set<string>;
  artifacts: ProjectArtifacts;
}

export interface PersistedProjectContext {
  projectId: string;
  brief: NormalizedProductionBrief;
  approvedTaskIds: readonly string[];
  artifacts: ProjectArtifacts;
}

export type OrchestratorListener = () => void;

const TONE_LABELS: Record<BriefTone, string> = {
  edukatif: "Edukatif",
  santai: "Santai",
  profesional: "Profesional",
  energik: "Energik",
  storytelling: "Storytelling",
};

const FORMAT_LABELS: Record<BriefFormat, string> = {
  voice: "Voice (Narasi Suara)",
  text: "Text (Teks Layar)",
};

function generateProjectId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `proj_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `proj_${Date.now().toString(36)}`;
}

function slugifyTopic(topic: string): string {
  const slug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return slug || "produksi";
}

export function validateProductionBrief(
  brief: Partial<ProductionBrief>,
): BriefValidationResult {
  const errors: string[] = [];
  const topic = typeof brief.topic === "string" ? brief.topic.trim() : "";

  if (topic.length === 0) {
    errors.push("Topik brief wajib diisi.");
  } else if (topic.length > 180) {
    errors.push("Topik brief maksimal 180 karakter.");
  }

  if (
    brief.durationSeconds === undefined ||
    !BRIEF_DURATIONS.includes(brief.durationSeconds)
  ) {
    errors.push("Durasi harus salah satu dari 15d, 30d, 45d, 60d, 3m (180d), atau 5m (300d).");
  }

  if (brief.tone === undefined || !BRIEF_TONES.includes(brief.tone)) {
    errors.push("Gaya bahasa tidak valid.");
  }

  if (brief.format === undefined || !BRIEF_FORMATS.includes(brief.format)) {
    errors.push("Format produksi harus voice atau text.");
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    normalized: {
      topic,
      durationSeconds: brief.durationSeconds as BriefDurationSeconds,
      tone: brief.tone as BriefTone,
      format: brief.format as BriefFormat,
      ...(isValidContentPresetId(brief.contentPresetId)
        ? { contentPresetId: brief.contentPresetId }
        : {}),
      ...(isValidVideoStyleCategoryId(brief.videoStyleCategory)
        ? { videoStyleCategory: brief.videoStyleCategory }
        : {}),
      ...(isValidAiImageStyleId(brief.aiImageStyle)
        ? { aiImageStyle: brief.aiImageStyle }
        : {}),
      ...(brief.productionMode === "hybrid" || brief.productionMode === "full_ai"
        ? { productionMode: brief.productionMode }
        : {}),
      ...(brief.aspectRatio === "9:16" || brief.aspectRatio === "16:9"
        ? { aspectRatio: brief.aspectRatio }
        : {}),
      ...(brief.referenceStyleDna
        ? { referenceStyleDna: brief.referenceStyleDna }
        : {}),
      ...(brief.referenceScriptContext
        ? { referenceScriptContext: brief.referenceScriptContext }
        : {}),
      ...(isValidSlangStyleId(brief.slangStyleId)
        ? { slangStyleId: brief.slangStyleId }
        : {}),
      ...(isValidBgmPresetId(brief.bgmPreset)
        ? { bgmPreset: brief.bgmPreset }
        : {}),
      ...(brief.autoPilot === true ? { autoPilot: true } : {}),
      ...(isValidLlmProviderId(brief.llmProvider)
        ? { llmProvider: brief.llmProvider }
        : {}),
    },
  };
}

function runManagerCoordinator(
  task: WorkTask,
  brief: NormalizedProductionBrief,
): WorkerExecutionOutcome {
  const slug = slugifyTopic(brief.topic);
  const expectedSceneCount = getExpectedSceneCount(brief.durationSeconds);
  const outputRef = `demo://plan/${task.projectId}/${slug}-brief.json`;
  const preset = getContentPresetById(brief.contentPresetId);
  const teamBriefing = buildTeamBriefingForPreset(brief.contentPresetId);

  const plan: ManagerPlanArtifact = {
    mode: "DEMO",
    projectId: task.projectId,
    brief,
    plannedRoles: [...CORE_PIPELINE_ROLES],
    expectedSceneCount,
    targetDurationSeconds: brief.durationSeconds,
    ...(preset ? { contentPresetId: preset.id } : {}),
    teamBriefing,
    outputRef,
  };

  const durationLabel = formatDurationShort(brief.durationSeconds);
  const aiStyleTag = brief.aiImageStyle
    ? ` · Gaya ${getAiImageStylePreset(brief.aiImageStyle).shortLabel}`
    : "";
  const presetTag =
    aiStyleTag || (preset ? ` · Preset ${preset.shortLabel}` : "");

  return {
    nextStatus: "completed",
    stepLabel: `DEMO: Rencana produksi selesai (${expectedSceneCount} scene · ${durationLabel}${presetTag})`,
    outputRef,
    outputMessage: `DEMO: Manager menyusun rencana "${brief.topic}" (${durationLabel}, ${expectedSceneCount} scene, gaya ${TONE_LABELS[brief.tone]}${presetTag}) & membagikan arahan Rp 0 ke 10 divisi.`,
    transitionMessage:
      "DEMO: Manager menyelesaikan koordinasi rencana produksi dan meneruskan ke Scriptwriter.",
    artifactsPatch: { plan },
  };
}

// Adapter worker inti: mode produksi melarang fallback diam-diam ke template DEMO saat Gemini key kosong/error.
// TODO: connect to Albet AI Studio v5.0 (ai/director-client.ts, audio/*, render/*, export/*)
function createCoreWorkerAdapter(options: {
  allowDemoScriptFallback: boolean;
}): OrchestratorWorkerAdapter {
  return {
    async execute(task, { brief, projectTasks, isApproved, artifacts }) {
      switch (task.role) {
        case "manager":
          return runManagerCoordinator(task, brief);

        case "scriptwriter": {
          const result = await runScriptwriterWorker({
            task,
            brief,
            isApproved,
            existingScript: artifacts.script,
            allowDemoFallback: options.allowDemoScriptFallback,
          });
          return {
            nextStatus: result.nextStatus,
            stepLabel: result.stepLabel,
            outputRef: result.outputRef,
            outputMessage: result.outputMessage,
            transitionMessage: result.transitionMessage,
            error: result.error,
            ...(result.artifact ? { artifactsPatch: { script: result.artifact } } : {}),
          };
        }

        case "animator": {
          const result = await runAnimatorWorker({
            task,
            brief,
            script: artifacts.script,
          });
          return {
            nextStatus: result.nextStatus,
            stepLabel: result.stepLabel,
            outputRef: result.outputRef,
            outputMessage: result.outputMessage,
            transitionMessage: result.transitionMessage,
            error: result.error,
            ...(result.artifact
              ? { artifactsPatch: { animationPlan: result.artifact } }
              : {}),
          };
        }

        case "video_editor": {
          const result = runVideoEditorWorker({
            task,
            brief,
            script: artifacts.script,
            animationPlan: artifacts.animationPlan,
          });
          return {
            nextStatus: result.nextStatus,
            stepLabel: result.stepLabel,
            outputRef: result.outputRef,
            outputMessage: result.outputMessage,
            additionalOutputRefs: result.additionalOutputRefs,
            transitionMessage: result.transitionMessage,
            error: result.error,
            ...(result.artifact ? { artifactsPatch: { timeline: result.artifact } } : {}),
          };
        }

        case "quality_control": {
          const result = runQualityControlWorker({
            task,
            brief,
            projectTasks,
            script: artifacts.script,
            timeline: artifacts.timeline,
          });
          return {
            nextStatus: result.nextStatus,
            stepLabel: result.stepLabel,
            outputRef: result.outputRef,
            outputMessage: result.outputMessage,
            transitionMessage: result.transitionMessage,
            error: result.error,
            artifactsPatch: { qcReport: result.artifact },
          };
        }

        default:
          return {
            nextStatus: "completed",
            stepLabel: "DEMO: Tahap selesai",
            transitionMessage: `DEMO: Peran ${task.role} menyelesaikan tugas.`,
          };
      }
    },
  };
}

export const productionWorkerAdapter: OrchestratorWorkerAdapter =
  createCoreWorkerAdapter({ allowDemoScriptFallback: false });

export const deterministicCoreWorkerAdapter: OrchestratorWorkerAdapter =
  createCoreWorkerAdapter({ allowDemoScriptFallback: true });

export const deterministicDemoWorkerAdapter: OrchestratorWorkerAdapter =
  deterministicCoreWorkerAdapter;

export class TaskOrchestrator {
  private readonly store: TaskStore;
  private readonly workerAdapter: OrchestratorWorkerAdapter;
  private readonly projects = new Map<string, ProjectContext>();
  private projectsSnapshot: readonly PersistedProjectContext[] = [];
  private readonly activeTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly inFlightProjects = new Set<string>();
  private readonly runnerTokens = new Map<string, number>();
  private readonly listeners = new Set<OrchestratorListener>();

  constructor(
    store: TaskStore = taskStore,
    workerAdapter: OrchestratorWorkerAdapter = deterministicDemoWorkerAdapter,
  ) {
    this.store = store;
    this.workerAdapter = workerAdapter;
  }

  createProductionPlan(brief: ProductionBrief): ProductionPlan {
    const validation = validateProductionBrief(brief);
    if (!validation.valid) {
      throw new Error(validation.errors.join(" "));
    }

    const normalized = validation.normalized;
    const projectId = brief.projectId?.trim() || generateProjectId();

    const managerTask = this.store.createTask({
      projectId,
      role: "manager",
      title: `Pemetaan Brief: ${normalized.topic}`,
      status: "queued",
      dependsOn: [],
      currentStep: "Menunggu penjadwalan orchestrator",
    });

    const durationLabel = formatDurationShort(normalized.durationSeconds);
    const expectedSceneCount = getExpectedSceneCount(normalized.durationSeconds);

    const scriptwriterTask = this.store.createTask({
      projectId,
      parentTaskId: managerTask.id,
      role: "scriptwriter",
      title: `Hook & Naskah (${durationLabel} · ${TONE_LABELS[normalized.tone]})`,
      status: "queued",
      dependsOn: [managerTask.id],
      currentStep: "Menunggu pemetaan brief selesai",
    });

    const animatorTask = this.store.createTask({
      projectId,
      parentTaskId: managerTask.id,
      role: "animator",
      title: `Desain Motion & Animasi (${expectedSceneCount} scene)`,
      status: "queued",
      dependsOn: [scriptwriterTask.id],
      currentStep: "Menunggu persetujuan & finalisasi naskah",
    });

    const videoEditorTask = this.store.createTask({
      projectId,
      parentTaskId: managerTask.id,
      role: "video_editor",
      title: `Perakitan Timeline (${FORMAT_LABELS[normalized.format]})`,
      status: "queued",
      dependsOn: [animatorTask.id],
      currentStep: "Menunggu desain animasi dari Animator AI",
    });

    const qualityControlTask = this.store.createTask({
      projectId,
      parentTaskId: managerTask.id,
      role: "quality_control",
      title: `Validasi QC Produksi (${durationLabel})`,
      status: "queued",
      dependsOn: [videoEditorTask.id],
      currentStep: "Menunggu timeline selesai dirakit",
    });

    const preset = getContentPresetById(normalized.contentPresetId);
    const styleCat = normalized.videoStyleCategory
      ? getVideoStyleCategoryById(normalized.videoStyleCategory)
      : null;
    const refDna = normalized.referenceStyleDna;
    const resolvedAspectRatio: VideoAspectRatio =
      normalized.aspectRatio ??
      refDna?.aspectRatio ??
      preset?.recommendedAspectRatio ??
      "16:9";

    const hasExplicitAiImageStyle = Boolean(normalized.aiImageStyle);
    const isDefaultAnimeMascotStyle =
      normalized.aiImageStyle === "anime_ghibli" ||
      (!hasExplicitAiImageStyle && !preset && !styleCat && !refDna);
    const isPaperCutoutPreset =
      preset?.id === "paper_cutout_explainer" ||
      refDna?.id === "paper_cutout_gegara";
    const isStickmanLowPolyPreset =
      preset?.id === "stickman_lowpoly_story" ||
      refDna?.id === "stickman_lowpoly_sejarah";

    const initialArtifacts: ProjectArtifacts = {
      mediaConfig: {
        aspectRatio: resolvedAspectRatio,
        ttsRate: hasExplicitAiImageStyle
          ? 1.0
          : (preset?.recommendedTtsRate ?? 1.0),
        ttsEnabled: normalized.format === "voice",
        showSubtitles: true,
        voiceEngine: "edge_neural",
        ...(preset?.recommendedGeminiVoice
          ? { geminiVoiceName: preset.recommendedGeminiVoice }
          : {}),
        // Default suara Edge Neural selalu Ardi (id-ID-ArdiNeural); pengguna tetap bisa ganti manual kapan saja.
        neuralVoiceId: DEFAULT_NEURAL_VOICE_ID,
        cinematic: {
          ...DEFAULT_CINEMATIC_CONFIG,
          visualStyle: isPaperCutoutPreset
            ? "paper_cutout"
            : isStickmanLowPolyPreset
              ? "stickman_3d_lowpoly"
              : hasExplicitAiImageStyle
                ? "ai_illustration"
                : (styleCat?.visualStyle ??
                  (preset?.preferredLayout === "infographic_slide"
                    ? "motion_editorial"
                    : "ai_illustration")),
          editingStyle: isPaperCutoutPreset
            ? "paper_cutout_gegara"
            : isStickmanLowPolyPreset
              ? "stickman_pop_3d"
              : isDefaultAnimeMascotStyle
                ? "comic_mascot"
                : hasExplicitAiImageStyle
                  ? "story_illustration"
                  : (styleCat?.editingStyle ??
                    refDna?.editingStyle ??
                    (preset?.id === "stickman_ai" || preset?.id === "dongeng_anak"
                      ? "story_illustration"
                      : preset?.id === "sejarah_biografi" ||
                          preset?.id === "horor_misteri" ||
                          preset?.id === "motivasi_filosofi"
                        ? "cinematic_doc"
                        : preset?.id === "animasi_edukasi" ||
                            preset?.id === "bedah_kasus" ||
                            preset?.id === "tutorial_howto"
                          ? "vox_editorial"
                          : "comic_mascot")),
          bgmPreset:
            normalized.bgmPreset ??
            preset?.bgmPreset ??
            refDna?.bgmPreset ??
            styleCat?.bgmPreset ??
            (normalized.slangStyleId
              ? getSlangStylePreset(normalized.slangStyleId).recommendedBgm
              : DEFAULT_CINEMATIC_CONFIG.bgmPreset),
          colorGrade:
            preset?.colorGrade ??
            refDna?.colorGrade ??
            styleCat?.colorGrade ??
            DEFAULT_CINEMATIC_CONFIG.colorGrade,
          subtitleStyle: isStickmanLowPolyPreset
            ? "word_pop_outline"
            : (preset?.recommendedSubtitleStyle ??
              refDna?.subtitleStyle ??
              styleCat?.subtitleStyle ??
              DEFAULT_CINEMATIC_CONFIG.subtitleStyle),
          ...(hasExplicitAiImageStyle
            ? {
                puppetPreset:
                  normalized.aiImageStyle === "anime_ghibli"
                    ? ("chibi_comic" as const)
                    : ("none" as const),
              }
            : preset?.puppetPreset
              ? { puppetPreset: preset.puppetPreset }
              : { puppetPreset: "chibi_comic" as const }),
          ...(preset?.visualFxProfile
            ? {
                handheldStrength: preset.visualFxProfile.handheldStrength,
                filmGrainStrength: preset.visualFxProfile.filmGrainStrength,
                chromaticImpact: preset.visualFxProfile.chromaticImpact,
                bgmVolume: preset.visualFxProfile.bgmVolume,
                sfxVolume: preset.visualFxProfile.sfxVolume,
                jCutOverlapMs: preset.visualFxProfile.jCutOverlapMs,
              }
            : {}),
          illustrationsEnabled: true,
          studioVoiceEq: true,
          foleySfxEnabled: true,
          bgmAutoDucking: true,
        },
      },
    };

    this.projects.set(projectId, {
      projectId,
      brief: normalized,
      approvedTaskIds: new Set<string>(),
      artifacts: initialArtifacts,
    });
    this.rebuildProjectsSnapshot();
    this.emit();

    return {
      projectId,
      brief: normalized,
      tasks: [
        managerTask,
        scriptwriterTask,
        animatorTask,
        videoEditorTask,
        qualityControlTask,
      ],
    };
  }

  getProjectBrief(projectId: string): NormalizedProductionBrief | undefined {
    return this.projects.get(projectId)?.brief;
  }

  getProjectArtifacts(projectId: string): Readonly<ProjectArtifacts> | undefined {
    return this.projects.get(projectId)?.artifacts;
  }

  getProjectsSnapshot(): readonly PersistedProjectContext[] {
    return this.projectsSnapshot;
  }

  updateProjectScriptScenes(
    projectId: string,
    updatedScenes: readonly ScriptScene[],
    options?: { selectedHookId?: string; mediaConfig?: WorkspaceMediaConfig },
  ): ScriptDraftArtifact {
    const context = this.projects.get(projectId);
    if (!context) {
      throw new Error(`Project "${projectId}" tidak ditemukan di TaskOrchestrator.`);
    }

    const existingScript = context.artifacts.script;
    if (!existingScript) {
      throw new Error(
        `Project "${projectId}" belum memiliki artefak naskah Scriptwriter untuk disunting.`,
      );
    }

    if (updatedScenes.length === 0) {
      throw new Error("Storyboard wajib memiliki minimal 1 scene.");
    }

    const normalizeSceneMedia = (
      media?: SceneVisualMedia,
    ): SceneVisualMedia | undefined => {
      if (!media) {
        return undefined;
      }
      const validKind =
        media.kind === "video" || media.kind === "image" || media.kind === "gradient";
      const validSource =
        media.source === "pexels" ||
        media.source === "pixabay" ||
        media.source === "upload" ||
        media.source === "ai_generated" ||
        media.source === "google_flow" ||
        media.source === "gradient";
      if (!validKind || !validSource) {
        return undefined;
      }
      return {
        kind: media.kind,
        source: media.source,
        ...(media.mediaSubType === "video" ||
        media.mediaSubType === "photo" ||
        media.mediaSubType === "illustration"
          ? { mediaSubType: media.mediaSubType }
          : {}),
        ...(typeof media.url === "string" && media.url.trim()
          ? { url: media.url.trim() }
          : {}),
        ...(typeof media.previewImageUrl === "string" &&
        media.previewImageUrl.trim()
          ? { previewImageUrl: media.previewImageUrl.trim() }
          : {}),
        ...(media.orientation === "portrait" || media.orientation === "landscape"
          ? { orientation: media.orientation }
          : {}),
        ...(typeof media.photographer === "string" && media.photographer.trim()
          ? { photographer: media.photographer.trim() }
          : {}),
        ...(typeof media.pexelsUrl === "string" && media.pexelsUrl.trim()
          ? { pexelsUrl: media.pexelsUrl.trim() }
          : {}),
        ...(typeof media.pixabayUrl === "string" && media.pixabayUrl.trim()
          ? { pixabayUrl: media.pixabayUrl.trim() }
          : {}),
        ...(typeof media.query === "string" && media.query.trim()
          ? { query: media.query.trim() }
          : {}),
        ...(typeof media.beatCaption === "string" && media.beatCaption.trim()
          ? { beatCaption: media.beatCaption.trim() }
          : {}),
        ...(typeof media.fileName === "string" && media.fileName.trim()
          ? { fileName: media.fileName.trim() }
          : {}),
        ...(typeof media.gradientPresetId === "string" &&
        media.gradientPresetId.trim()
          ? { gradientPresetId: media.gradientPresetId.trim() }
          : {}),
        ...(typeof media.aiStyle === "string" && media.aiStyle.trim()
          ? { aiStyle: media.aiStyle.trim() }
          : {}),
        ...(typeof media.aiModel === "string" && media.aiModel.trim()
          ? { aiModel: media.aiModel.trim() }
          : {}),
      };
    };

    const normalizedScenes: ScriptScene[] = updatedScenes.map((scene, index) => {
      const label = scene.label.trim();
      const narration =
        sanitizeNarration(scene.narration, label) || scene.narration.trim();
      const onScreenText =
        sanitizeOnScreenText(scene.onScreenText, label, 5) ||
        scene.onScreenText.trim();
      const visualCue = scene.visualCue.trim();
      const durationSeconds = Math.round(scene.durationSeconds);

      if (!label || !narration || !onScreenText || !visualCue) {
        throw new Error(
          `Scene #${index + 1} memiliki kolom wajib yang kosong (label, narasi, teks layar, dan arahan visual harus diisi).`,
        );
      }

      if (!Number.isFinite(durationSeconds) || durationSeconds < 1) {
        throw new Error(
          `Durasi Scene #${index + 1} harus berupa angka minimal 1 detik.`,
        );
      }

      const normalizedMedia = normalizeSceneMedia(scene.media);
      const normalizedMediaSequence = Array.isArray(scene.mediaSequence)
        ? scene.mediaSequence
            .map((item) => normalizeSceneMedia(item))
            .filter((item): item is SceneVisualMedia => Boolean(item))
        : undefined;
      const validEmotion = isValidVoiceEmotion(scene.voiceEmotion)
        ? scene.voiceEmotion
        : undefined;
      const normalizedDirection = normalizeVoiceDirection(scene.voiceDirection);
      const normalizedAnimation = normalizeSceneAnimationOverride(scene.animation);
      const normalizedLayout = isValidSceneLayoutType(scene.layoutType)
        ? scene.layoutType
        : undefined;
      const normalizedSfx = isValidFoleySfxType(scene.sfxTrigger)
        ? scene.sfxTrigger
        : undefined;
      const normalizedSlidePoints = Array.isArray(scene.slidePoints)
        ? scene.slidePoints
            .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
            .map((item) => item.trim())
            .slice(0, 4)
        : undefined;

      return {
        sceneNumber: index + 1,
        label,
        durationSeconds,
        narration,
        onScreenText,
        visualCue,
        ...(normalizedMedia ? { media: normalizedMedia } : {}),
        ...(normalizedMediaSequence && normalizedMediaSequence.length > 0
          ? { mediaSequence: normalizedMediaSequence }
          : {}),
        ...(validEmotion ? { voiceEmotion: validEmotion } : {}),
        ...(normalizedDirection ? { voiceDirection: normalizedDirection } : {}),
        ...(normalizedAnimation ? { animation: normalizedAnimation } : {}),
        ...(normalizedLayout ? { layoutType: normalizedLayout } : {}),
        ...(normalizedSlidePoints && normalizedSlidePoints.length > 0
          ? { slidePoints: normalizedSlidePoints }
          : {}),
        ...(normalizedSfx ? { sfxTrigger: normalizedSfx } : {}),
      };
    });

    const totalDurationSeconds = normalizedScenes.reduce(
      (sum, scene) => sum + scene.durationSeconds,
      0,
    );

    const requestedHookId = options?.selectedHookId;
    const validSelectedHookId =
      requestedHookId &&
      existingScript.hooks.some((hook) => hook.id === requestedHookId)
        ? requestedHookId
        : existingScript.selectedHookId;

    const updatedScript: ScriptDraftArtifact = {
      ...existingScript,
      selectedHookId: validSelectedHookId,
      scenes: normalizedScenes,
      totalDurationSeconds,
    };

    let updatedTimeline = context.artifacts.timeline;
    if (updatedTimeline) {
      let cursorSecond = 0;
      const clips: TimelineSceneClip[] = normalizedScenes.map((scene, index) => {
        const startSecond = cursorSecond;
        const endSecond = startSecond + scene.durationSeconds;
        cursorSecond = endSecond;
        return {
          clipId: `clip_${String(scene.sceneNumber).padStart(2, "0")}`,
          sceneNumber: scene.sceneNumber,
          label: scene.label,
          startSecond,
          endSecond,
          durationSeconds: scene.durationSeconds,
          trackType: updatedTimeline!.format,
          caption: scene.onScreenText,
          visualCue: scene.visualCue,
          transition: index === 0 ? "fade" : "cut",
        };
      });

      updatedTimeline = {
        ...updatedTimeline,
        clips,
        totalDurationSeconds: cursorSecond,
      };
    }

    const nextMediaConfig = options?.mediaConfig
      ? {
          aspectRatio: options.mediaConfig.aspectRatio,
          ttsRate: Math.max(
            0.8,
            Math.min(1.3, Number(options.mediaConfig.ttsRate.toFixed(2))),
          ),
          ...(options.mediaConfig.ttsVoiceURI
            ? { ttsVoiceURI: options.mediaConfig.ttsVoiceURI }
            : {}),
          ttsEnabled: Boolean(options.mediaConfig.ttsEnabled),
          showSubtitles: Boolean(options.mediaConfig.showSubtitles),
          ...(isValidVoiceEngineId(options.mediaConfig.voiceEngine)
            ? { voiceEngine: options.mediaConfig.voiceEngine }
            : {}),
          ...(isValidGeminiTtsVoiceName(options.mediaConfig.geminiVoiceName)
            ? { geminiVoiceName: options.mediaConfig.geminiVoiceName }
            : {}),
          ...(isValidNeuralVoiceId(options.mediaConfig.neuralVoiceId)
            ? { neuralVoiceId: options.mediaConfig.neuralVoiceId }
            : {}),
          ...(options.mediaConfig.elevenLabsVoiceId?.trim()
            ? { elevenLabsVoiceId: options.mediaConfig.elevenLabsVoiceId.trim() }
            : {}),
          ...(isValidElevenLabsModelId(options.mediaConfig.elevenLabsModelId)
            ? { elevenLabsModelId: options.mediaConfig.elevenLabsModelId }
            : {}),
          ...(options.mediaConfig.cinematic
            ? { cinematic: normalizeCinematicConfig(options.mediaConfig.cinematic) }
            : {}),
        }
      : context.artifacts.mediaConfig;

    context.artifacts = {
      ...context.artifacts,
      script: updatedScript,
      ...(updatedTimeline ? { timeline: updatedTimeline } : {}),
      ...(nextMediaConfig ? { mediaConfig: nextMediaConfig } : {}),
    };
    this.rebuildProjectsSnapshot();

    const scriptwriterTask = this.store
      .getTasksByProject(projectId)
      .find((task) => task.role === "scriptwriter");

    if (scriptwriterTask) {
      const modePrefix = updatedScript.mode;
      this.store.recordTaskRevision(
        scriptwriterTask.id,
        `${modePrefix}: Storyboard disunting manual (${normalizedScenes.length} scene · ${totalDurationSeconds}d)`,
        `Editor Storyboard menyimpan revisi naskah (${normalizedScenes.length} scene, total ${totalDurationSeconds}d) untuk "${context.brief.topic}".`,
        {
          sceneCount: normalizedScenes.length,
          totalDurationSeconds,
          selectedHookId: validSelectedHookId,
          source: "storyboard_editor",
        },
      );
    }

    this.emit();
    return updatedScript;
  }

  updateProjectMediaConfig(
    projectId: string,
    config: WorkspaceMediaConfig,
  ): WorkspaceMediaConfig {
    const context = this.projects.get(projectId);
    if (!context) {
      throw new Error(`Project "${projectId}" tidak ditemukan di TaskOrchestrator.`);
    }

    const normalized: WorkspaceMediaConfig = {
      aspectRatio: config.aspectRatio === "16:9" ? "16:9" : "9:16",
      ttsRate: Math.max(
        0.8,
        Math.min(
          1.3,
          Number((Number.isFinite(config.ttsRate) ? config.ttsRate : 1).toFixed(2)),
        ),
      ),
      ...(config.ttsVoiceURI?.trim()
        ? { ttsVoiceURI: config.ttsVoiceURI.trim() }
        : {}),
      ttsEnabled: Boolean(config.ttsEnabled),
      showSubtitles: Boolean(config.showSubtitles),
      ...(isValidVoiceEngineId(config.voiceEngine)
        ? { voiceEngine: config.voiceEngine }
        : {}),
      ...(isValidGeminiTtsVoiceName(config.geminiVoiceName)
        ? { geminiVoiceName: config.geminiVoiceName }
        : {}),
      ...(isValidNeuralVoiceId(config.neuralVoiceId)
        ? { neuralVoiceId: config.neuralVoiceId }
        : {}),
      ...(config.elevenLabsVoiceId?.trim()
        ? { elevenLabsVoiceId: config.elevenLabsVoiceId.trim() }
        : {}),
      ...(isValidElevenLabsModelId(config.elevenLabsModelId)
        ? { elevenLabsModelId: config.elevenLabsModelId }
        : {}),
      ...(config.cinematic
        ? { cinematic: normalizeCinematicConfig(config.cinematic) }
        : {}),
    };

    context.artifacts = {
      ...context.artifacts,
      mediaConfig: normalized,
    };
    this.rebuildProjectsSnapshot();
    this.emit();
    return normalized;
  }

  recordSessionVideoExport(
    projectId: string,
    details: {
      fileName: string;
      aspectRatio: VideoAspectRatio;
      durationSeconds: number;
      sizeBytes: number;
      hasAudioTrack?: boolean;
    },
  ): void {
    const projectTasks = this.store.getTasksByProject(projectId);
    const targetTask =
      projectTasks.find((task) => task.role === "video_editor") ??
      projectTasks.find((task) => task.role === "scriptwriter") ??
      projectTasks[0];
    if (!targetTask) {
      return;
    }

    const outputRef = `session://video/${projectId}/${details.fileName}`;
    const sizeKb = Math.max(1, Math.round(details.sizeBytes / 1024));
    const audioSuffix = details.hasAudioTrack ? " · dengan Audio AI" : "";
    this.store.addTaskOutput(
      targetTask.id,
      outputRef,
      `Video preview browser (${details.aspectRatio} · ${details.durationSeconds}d · ${sizeKb} KB${audioSuffix}) dirender ke ${details.fileName}.`,
    );
  }

  hydrateProjects(projects: readonly PersistedProjectContext[]): void {
    this.dispose();
    this.projects.clear();
    for (const item of projects) {
      this.projects.set(item.projectId, {
        projectId: item.projectId,
        brief: { ...item.brief },
        approvedTaskIds: new Set(item.approvedTaskIds),
        artifacts: { ...item.artifacts },
      });
    }
    this.rebuildProjectsSnapshot();
    this.emit();
  }

  subscribe(listener: OrchestratorListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  reset(): void {
    this.dispose();
    this.projects.clear();
    this.rebuildProjectsSnapshot();
    this.emit();
  }

  promoteReadyTasks(projectId?: string): WorkTask[] {
    const tasks = projectId
      ? this.store.getTasksByProject(projectId)
      : this.store.getAllTasks();

    const promoted: WorkTask[] = [];

    for (const task of tasks) {
      if (task.status !== "queued") {
        continue;
      }

      const dependenciesMet = task.dependsOn.every((depId) => {
        const depTask = this.store.getTask(depId);
        return depTask?.status === "completed";
      });

      if (dependenciesMet && canTransition(task, "ready")) {
        const updated = this.store.transitionTask(task.id, "ready", {
          currentStep: "Siap dieksekusi oleh runner",
          message: `Dependensi terpenuhi. Task "${task.title}" siap dijalankan.`,
        });
        promoted.push(updated);
      }
    }

    return promoted;
  }

  async runNextStep(projectId: string): Promise<RunnerStepAction> {
    const context = this.projects.get(projectId);
    if (!context) {
      throw new Error(`Project "${projectId}" tidak ditemukan di TaskOrchestrator.`);
    }

    if (this.inFlightProjects.has(projectId)) {
      return { kind: "idle", reason: "no_runnable_task" };
    }

    const projectTasks = this.store.getTasksByProject(projectId);

    // 1. Jika ada task sedang running, jalankan worker (mendukung eksekusi async).
    const runningTask = projectTasks.find((task) => task.status === "running");
    if (runningTask) {
      this.inFlightProjects.add(projectId);
      let outcome: WorkerExecutionOutcome;
      try {
        outcome = await this.workerAdapter.execute(runningTask, {
          brief: context.brief,
          projectTasks,
          isApproved: context.approvedTaskIds.has(runningTask.id),
          artifacts: context.artifacts,
        });
      } finally {
        this.inFlightProjects.delete(projectId);
      }

      // Pastikan proyek & task belum dibatalkan atau direset saat menunggu worker async.
      const latestTask = this.store.getTask(runningTask.id);
      if (
        this.projects.get(projectId) !== context ||
        !latestTask ||
        latestTask.status !== "running"
      ) {
        return { kind: "idle", reason: "no_runnable_task" };
      }

      if (outcome.artifactsPatch) {
        let patchedScript = outcome.artifactsPatch.script;
        // Jika mode Hybrid dengan Video Pribadi terunggah, pasangkan otomatis ke scene pembuka & talking-head.
        if (
          patchedScript &&
          context.brief.productionMode === "hybrid" &&
          !context.approvedTaskIds.has(runningTask.id)
        ) {
          const personalFootage = studioReferenceStore.getSnapshot().personalFootage;
          if (personalFootage?.objectUrl) {
            patchedScript = {
              ...patchedScript,
              scenes: patchedScript.scenes.map((scene, idx) =>
                idx % 2 === 0
                  ? {
                      ...scene,
                      media: {
                        kind: "video",
                        source: "upload",
                        url: personalFootage.objectUrl,
                        orientation: personalFootage.orientation,
                        fileName: personalFootage.fileName,
                        photographer: "Video Pribadi CEO (Hybrid)",
                      },
                    }
                  : scene,
              ),
            };
          }
        }

        context.artifacts = {
          ...context.artifacts,
          ...outcome.artifactsPatch,
          ...(patchedScript ? { script: patchedScript } : {}),
        };
        this.rebuildProjectsSnapshot();
        this.emit();
      }

      if (outcome.outputRef) {
        this.store.addTaskOutput(
          runningTask.id,
          outcome.outputRef,
          outcome.outputMessage,
        );
      }

      if (outcome.additionalOutputRefs) {
        for (const extraOutput of outcome.additionalOutputRefs) {
          this.store.addTaskOutput(
            runningTask.id,
            extraOutput.ref,
            extraOutput.message,
          );
        }
      }

      const updated = this.store.transitionTask(runningTask.id, outcome.nextStatus, {
        currentStep: outcome.stepLabel,
        message: outcome.transitionMessage,
        ...(outcome.error ? { error: outcome.error } : {}),
        ...(outcome.nextStatus === "waiting_user" ? { eventType: "approval" } : {}),
      });

      if (outcome.nextStatus === "waiting_user") {
        // Mode Auto-Pilot Penuh: otomatis setujui Gate 1 sesuai Reference Style DNA dengan jejak audit jujur.
        if (context.brief.autoPilot === true) {
          context.approvedTaskIds.add(runningTask.id);
          this.rebuildProjectsSnapshot();
          this.emit();
          const refNote = context.brief.referenceStyleDna
            ? ` (referensi: ${context.brief.referenceStyleDna.fileName})`
            : "";
          const autoApproved = this.store.transitionTask(runningTask.id, "ready", {
            currentStep: "Auto-Pilot CEO menyetujui naskah — melanjutkan produksi",
            eventType: "approval",
            message: `Auto-Pilot CEO menyetujui draf naskah${refNote} dan meneruskan ke Animator AI, Editor & QC.`,
          });
          return { kind: "promoted", task: autoApproved };
        }
        return { kind: "waiting_user", task: updated };
      }
      if (outcome.nextStatus === "failed") {
        return { kind: "failed", task: updated };
      }
      return { kind: "completed", task: updated };
    }

    // 2. Jika ada task menunggu persetujuan CEO, berhenti dengan jujur.
    if (projectTasks.some((task) => task.status === "waiting_user")) {
      return { kind: "idle", reason: "waiting_user" };
    }

    // 3. Promosikan task queued yang dependensinya sudah selesai ke ready.
    const readyTask = projectTasks.find((task) => task.status === "ready");
    if (!readyTask) {
      const promoted = this.promoteReadyTasks(projectId);
      if (promoted.length > 0) {
        return { kind: "promoted", task: promoted[0] };
      }

      const allTerminal =
        projectTasks.length > 0 &&
        projectTasks.every(
          (task) => task.status === "completed" || task.status === "cancelled",
        );

      return {
        kind: "idle",
        reason: allTerminal ? "completed" : "no_runnable_task",
      };
    }

    // 4. Jalankan task ready pertama (ready -> running).
    const runningStepLabel = this.getRunningStepLabel(
      readyTask.role,
      context.approvedTaskIds.has(readyTask.id),
      context.artifacts,
    );
    const started = this.store.transitionTask(readyTask.id, "running", {
      currentStep: runningStepLabel,
      message: `${runningStepLabel} (${readyTask.title})`,
    });

    return { kind: "started", task: started };
  }

  async runUntilPauseOrDone(
    projectId: string,
    maxSteps = 50,
  ): Promise<RunnerStepAction> {
    let lastAction: RunnerStepAction = {
      kind: "idle",
      reason: "no_runnable_task",
    };

    for (let step = 0; step < maxSteps; step += 1) {
      lastAction = await this.runNextStep(projectId);
      if (
        lastAction.kind === "idle" ||
        lastAction.kind === "waiting_user" ||
        lastAction.kind === "failed"
      ) {
        return lastAction;
      }
    }

    return lastAction;
  }

  startProduction(
    brief: ProductionBrief,
    options: AutoRunOptions = {},
  ): ProductionPlan {
    const plan = this.createProductionPlan(brief);
    this.startAutoRunner(plan.projectId, options);
    return plan;
  }

  startAutoRunner(projectId: string, options: AutoRunOptions = {}): void {
    const stepDelayMs = options.stepDelayMs ?? 600;
    this.stopAutoRunner(projectId);

    const token = (this.runnerTokens.get(projectId) ?? 0) + 1;
    this.runnerTokens.set(projectId, token);

    if (stepDelayMs <= 0) {
      void this.runUntilPauseOrDone(projectId);
      return;
    }

    const tick = async () => {
      this.activeTimers.delete(projectId);
      if (
        this.runnerTokens.get(projectId) !== token ||
        !this.projects.has(projectId)
      ) {
        return;
      }

      const action = await this.runNextStep(projectId);

      if (
        this.runnerTokens.get(projectId) !== token ||
        !this.projects.has(projectId) ||
        action.kind === "idle" ||
        action.kind === "waiting_user" ||
        action.kind === "failed"
      ) {
        return;
      }

      const timer = setTimeout(() => {
        void tick();
      }, stepDelayMs);
      this.activeTimers.set(projectId, timer);
    };

    const initialTimer = setTimeout(() => {
      void tick();
    }, stepDelayMs);
    this.activeTimers.set(projectId, initialTimer);
  }

  stopAutoRunner(projectId: string): void {
    const existing = this.activeTimers.get(projectId);
    if (existing !== undefined) {
      clearTimeout(existing);
      this.activeTimers.delete(projectId);
    }
    this.runnerTokens.set(projectId, (this.runnerTokens.get(projectId) ?? 0) + 1);
  }

  approveTask(
    taskId: string,
    note?: string,
    options: AutoRunOptions = {},
  ): WorkTask {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task "${taskId}" tidak ditemukan.`);
    }

    if (task.status !== "waiting_user") {
      throw new Error(
        `Task "${taskId}" tidak sedang menunggu persetujuan (status saat ini: ${task.status}).`,
      );
    }

    const context = this.projects.get(task.projectId);
    if (context) {
      context.approvedTaskIds.add(task.id);
      this.rebuildProjectsSnapshot();
      this.emit();
    }

    const approvedMessage = note?.trim()
      ? `CEO menyetujui hook & naskah: ${note.trim()}`
      : "CEO menyetujui hook & naskah. Melanjutkan pipeline produksi.";

    const updated = this.store.transitionTask(task.id, "ready", {
      currentStep: "Disetujui CEO — siap dikunci & lanjut produksi",
      eventType: "approval",
      message: approvedMessage,
    });

    if (context) {
      this.startAutoRunner(task.projectId, options);
    }

    return updated;
  }

  retryTask(taskId: string, options: AutoRunOptions = {}): WorkTask {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task "${taskId}" tidak ditemukan.`);
    }

    if (task.status !== "failed" || !canTransition(task, "ready")) {
      throw new Error(
        `Task "${taskId}" tidak dapat diulang (status: ${task.status}, retryable: ${String(task.error?.retryable ?? false)}).`,
      );
    }

    const updated = this.store.transitionTask(task.id, "ready", {
      currentStep: "Dijadwalkan ulang oleh CEO — siap dijalankan",
      message: `CEO menjalankan ulang task "${task.title}" (retry).`,
    });

    if (this.projects.has(task.projectId)) {
      this.startAutoRunner(task.projectId, options);
    }

    return updated;
  }

  /**
   * Mengulang produksi yang gagal (mis. setelah API Key diperbaiki atau error kuota sementara).
   * Jika task gagal tidak retryable (mis. 401/403 sebelumnya), memulai produksi baru dengan brief yang sama.
   */
  regenerateFailedProduction(
    projectId: string,
    options: AutoRunOptions = {},
  ): { projectId: string; task: WorkTask } {
    const context = this.projects.get(projectId);
    if (!context) {
      throw new Error(`Project "${projectId}" tidak ditemukan di TaskOrchestrator.`);
    }

    const projectTasks = this.store.getTasksByProject(projectId);
    const failedTask = projectTasks.find((task) => task.status === "failed");
    if (failedTask && canTransition(failedTask, "ready")) {
      const retried = this.retryTask(failedTask.id, options);
      return { projectId, task: retried };
    }

    if (failedTask) {
      this.cancelProject(
        projectId,
        "Memulai ulang generate naskah dengan konfigurasi API terbaru.",
      );
    }
    const plan = this.startProduction(context.brief, options);
    return {
      projectId: plan.projectId,
      task:
        plan.tasks.find((task) => task.role === "scriptwriter") ?? plan.tasks[0],
    };
  }

  cancelTask(taskId: string, reason?: string): WorkTask {
    const task = this.store.getTask(taskId);
    if (!task) {
      throw new Error(`Task "${taskId}" tidak ditemukan.`);
    }

    const message = reason?.trim()
      ? `Task dibatalkan oleh CEO: ${reason.trim()}`
      : `Task "${task.title}" dibatalkan oleh CEO.`;

    const updated = this.store.transitionTask(task.id, "cancelled", {
      currentStep: "Dibatalkan",
      message,
    });

    const remainingTasks = this.store.getTasksByProject(task.projectId);
    const hasRunnable = remainingTasks.some(
      (item) =>
        item.status === "running" ||
        item.status === "ready" ||
        item.status === "queued",
    );
    if (!hasRunnable || task.status === "running") {
      this.stopAutoRunner(task.projectId);
    }

    return updated;
  }

  cancelProject(projectId: string, reason?: string): WorkTask[] {
    this.stopAutoRunner(projectId);
    const projectTasks = this.store.getTasksByProject(projectId);
    const cancelled: WorkTask[] = [];
    const message = reason?.trim()
      ? `Produksi dibatalkan oleh CEO: ${reason.trim()}`
      : "Produksi dibatalkan oleh CEO.";

    for (const task of projectTasks) {
      if (canTransition(task, "cancelled")) {
        const updated = this.store.transitionTask(task.id, "cancelled", {
          currentStep: "Dibatalkan",
          message,
        });
        cancelled.push(updated);
      }
    }

    return cancelled;
  }

  dispose(): void {
    for (const timer of this.activeTimers.values()) {
      clearTimeout(timer);
    }
    this.activeTimers.clear();
    this.inFlightProjects.clear();
    for (const [projectId, token] of this.runnerTokens.entries()) {
      this.runnerTokens.set(projectId, token + 1);
    }
  }

  private rebuildProjectsSnapshot(): void {
    this.projectsSnapshot = Array.from(this.projects.values()).map((context) => ({
      projectId: context.projectId,
      brief: { ...context.brief },
      approvedTaskIds: Array.from(context.approvedTaskIds),
      artifacts: { ...context.artifacts },
    }));
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private getRunningStepLabel(
    role: EmployeeRole,
    isApproved: boolean,
    artifacts: Readonly<ProjectArtifacts>,
  ): string {
    switch (role) {
      case "manager":
        return "DEMO: Memetakan brief ke rencana produksi";
      case "scriptwriter":
        if (isApproved) {
          const modePrefix = artifacts.script?.mode ?? "AI";
          return `${modePrefix}: Mengunci hook & naskah final`;
        }
        return this.workerAdapter === productionWorkerAdapter || hasGeminiApiKey()
          ? "AI: Menunggu respons provider Gemini"
          : "DEMO: Menyusun draf hook & naskah";
      case "animator":
        return hasGeminiApiKey()
          ? "AI: Menunggu respons provider Gemini untuk arahan animasi"
          : "DEMO: Merancang motion graphics, transisi & overlay tiap scene";
      case "video_editor":
        return "DEMO: Merakit timeline video dari naskah final";
      case "quality_control":
        return "DEMO: Menjalankan pemeriksaan QC deterministik";
      case "social_publisher":
        return "AI: Meracik judul SEO, caption anti-AI & hashtag multi-platform";
      default:
        return "DEMO: Memproses tugas";
    }
  }
}

export const taskOrchestrator = new TaskOrchestrator(
  taskStore,
  productionWorkerAdapter,
);
