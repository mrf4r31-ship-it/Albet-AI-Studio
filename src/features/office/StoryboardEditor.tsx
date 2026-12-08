import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
} from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Mic,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
  Wand2,
  Zap,
} from "lucide-react";
import type { EmployeeRole } from "../../agents/agent-types.ts";
import {
  calculateHumanFeelScore,
  polishScenesAntiAi,
  resolveSceneFoleySfx,
  resolveSceneLayoutType,
} from "../../agents/anti-ai-rules.ts";
import {
  computeEffectiveSceneRanges,
  formatSceneDurationSeconds,
  measureAudioBlobDuration,
} from "../../agents/audio-duration.ts";
import {
  FOLEY_SFX_OPTIONS,
  SCENE_LAYOUT_OPTIONS,
  getFoleySfxLabel,
  getSceneLayoutLabel,
  normalizeBrandMascotConfig,
  normalizeCinematicConfig,
  type FoleySfxType,
  type SceneLayoutType,
} from "../../agents/cinematic-types.ts";
import {
  DEFAULT_ELEVENLABS_MODEL,
  DEFAULT_ELEVENLABS_VOICE_ID,
  ELEVENLABS_VOICE_PRESETS,
  generateSceneAudioWithElevenLabs,
  getElevenLabsVoiceName,
  hasElevenLabsApiKey,
  sceneAudioCacheStore,
  subscribeElevenLabsApiKey,
  type ElevenLabsModelId,
} from "../../agents/elevenlabs-client.ts";
import {
  hasGeminiApiKey,
  subscribeGeminiApiKey,
} from "../../agents/gemini-client.ts";
import { getContentPresetById } from "../../agents/content-presets.ts";
import { getVideoStyleCategoryById } from "../../agents/reference-style-dna.ts";
import {
  AI_IMAGE_DENSITY_OPTIONS,
  AI_IMAGE_STYLE_GROUPS,
  AI_IMAGE_STYLE_PRESETS,
  DEFAULT_AI_IMAGE_DENSITY,
  DEFAULT_AI_IMAGE_STYLE,
  aiImageAssetToSceneVisual,
  buildProjectVisualBible,
  buildSceneVisualBeats,
  countPlannedAiPanels,
  generateBatchSceneAiImages,
  generateSceneAiImage,
  getAiImageStylePreset,
  getPreferredAiImageStyle,
  resolveDefaultAiImageStyleForPreset,
  savePreferredAiImageStyle,
  sceneAiImageCacheStore,
  resolveTargetBeatsForScene,
  splitNarrationIntoVisualBeats,
  toAiImageTaskError,
  type AiImageDensityMode,
  type AiImageStyleId,
} from "../../agents/ai-image-client.ts";
import {
  getCustomAiImageStylesSnapshot,
  subscribeCustomAiImageStyles,
} from "../../agents/custom-image-style-store.ts";
import {
  DEFAULT_GOOGLE_FLOW_STYLE,
  GOOGLE_FLOW_STICKMAN_STYLES,
  GOOGLE_FLOW_STUDIO_URL,
  buildGoogleFlowCharacterAnchor,
  buildGoogleFlowPromptPackMarkdown,
  buildGoogleFlowSceneMedia,
  buildGoogleFlowScenePrompt,
  mapGoogleFlowFilesToScenes,
  type GoogleFlowStickmanStyleId,
} from "../../agents/google-flow-bridge.ts";
import {
  DEFAULT_GEMINI_TTS_VOICE,
  GEMINI_TTS_BATCH_DELAY_MS,
  GEMINI_TTS_RATE_LIMIT_BACKOFF_MS,
  GEMINI_TTS_RATE_LIMIT_RETRIES,
  GEMINI_TTS_VOICE_PRESETS,
  geminiTtsAudioCacheStore,
  generateBatchSceneAudioWithGeminiFallback,
  generateSceneAudioWithGemini,
  getGeminiTtsVoiceLabel,
  isGeminiTtsRateLimitError,
  mapGeminiVoiceToNeuralVoice,
  type GeminiTtsVoiceName,
} from "../../agents/gemini-tts-client.ts";
import {
  DEFAULT_NEURAL_VOICE_ID,
  NEURAL_TTS_BATCH_DELAY_MS,
  NEURAL_TTS_RETRY_COUNT,
  NEURAL_TTS_RETRY_DELAY_MS,
  NEURAL_VOICE_PRESETS,
  generateBatchSceneNeuralAudio,
  generateSceneNeuralAudio,
  getNeuralVoiceLabel,
  neuralAudioCacheStore,
  type NeuralVoiceId,
} from "../../agents/neural-tts-client.ts";
import {
  MAX_VOICE_DIRECTION_LENGTH,
  VOICE_EMOTION_PRESETS,
  detectSceneVoiceEmotion,
  getVoiceEmotionMeta,
  resolveSceneVoiceEmotion,
  type VoiceEmotion,
} from "../../agents/voice-emotion.ts";
import {
  getPreferredSlangStyle,
  resolveStyleSyncedVoiceDirection,
} from "../../agents/voice-style-presets.ts";
import {
  VOICE_ENGINE_OPTIONS,
  buildDefaultWorkspaceMediaConfig,
  getLastUsedVoicePreferences,
  getVoiceEngineLabel,
  getVoiceEnginePreference,
  humanVoiceAudioStore,
  resolveProjectSceneAudioMap,
  resolveSafeVoiceEngine,
  saveLastUsedVoicePreferences,
  subscribeLastUsedVoicePreferences,
  type ResolvedSceneAudioAsset,
  type VoiceEngineId,
} from "../../agents/voice-engine-store.ts";
import {
  hasPexelsApiKey,
  pexelsMediaToSceneVisual,
  resolvePexelsOrientationForDuration,
  searchPexelsForScene,
  subscribePexelsApiKey,
} from "../../agents/pexels-client.ts";
import {
  hasPixabayApiKey,
  pixabayMediaToSceneVisual,
  searchPixabayForScene,
  subscribePixabayApiKey,
} from "../../agents/pixabay-client.ts";
import {
  TaskOrchestrator,
  taskOrchestrator,
} from "../../agents/task-orchestrator.ts";
import { getAutoPilotDefaultsSnapshot } from "../../agents/autopilot-defaults.ts";
import { saveRenderedVideoToBackend } from "../../agents/studio-api-client.ts";
import { TaskStore, taskStore } from "../../agents/task-store.ts";
import {
  CAMERA_MOTION_PRESETS,
  ENERGY_LEVEL_VALUES,
  MOTION_OVERLAY_PRESETS,
  SCENE_MOOD_OPTIONS,
  TEXT_ANIMATION_PRESETS,
  TRANSITION_OUT_PRESETS,
  deriveDeterministicSceneAnimation,
  getCameraMotionLabel,
  getEnergyLevelLabel,
  getMotionOverlayLabel,
  getSceneMoodMeta,
  getTextAnimationLabel,
  getTransitionOutLabel,
  resolveSceneAnimation,
  type CameraMotionPreset,
  type EnergyLevel,
  type MotionOverlayPreset,
  type SceneAnimationOverride,
  type SceneMood,
  type TextAnimationPreset,
  type TransitionOutPreset,
} from "../../agents/workers/animator.worker.ts";
import type {
  SceneVisualMedia,
  ScriptDraftArtifact,
  ScriptScene,
  VideoAspectRatio,
  WorkspaceMediaConfig,
} from "../../agents/workers/scriptwriter.worker.ts";
import {
  FORMAT_LABELS_MAP,
  TONE_LABELS_MAP,
  buildExportSlug,
  deriveProjectRecords,
  formatDurationDetailed,
  formatTimecode,
  rebalanceScenesToTargetDuration,
  type DerivedProjectRecord,
} from "./office-utils.ts";
import {
  sessionVideoStore,
  triggerUrlDownload,
  type SessionVideoAsset,
} from "./session-video-store.ts";
import TeleprompterModal from "./TeleprompterModal.tsx";
import {
  isTtsSupported,
  speakText,
  stopSpeaking,
} from "./tts-player.ts";
import {
  SCENE_GRADIENT_PRESETS,
  isBrowserWebmExportSupported,
  renderStoryboardToWebm,
} from "./video-canvas-renderer.ts";
import VideoPreviewPlayer from "./VideoPreviewPlayer.tsx";
import { ScriptGenerationErrorBanner } from "./ScriptGenerationErrorBanner.tsx";

export interface StoryboardEditorProps {
  initialProjectId?: string | null;
  autoRunProduceOnMount?: boolean;
  onAutoRunConsumed?: () => void;
  store?: TaskStore;
  orchestrator?: TaskOrchestrator;
  stepDelayMs?: number;
  reducedMotion?: boolean;
  onOpenRoleDrawer: (role: EmployeeRole, taskId?: string) => void;
  onOpenAssets: (projectId: string) => void;
  onOpenThumbnailLab?: (projectId: string) => void;
  onOpenAutoPublish?: (projectId: string) => void;
  onCreateNewProduction: () => void;
  onOpenSettings?: () => void;
}

function cloneScenes(scenes: readonly ScriptScene[]): ScriptScene[] {
  return scenes.map((scene) => ({
    ...scene,
    ...(scene.media ? { media: { ...scene.media } } : {}),
    ...(scene.mediaSequence
      ? { mediaSequence: scene.mediaSequence.map((item) => ({ ...item })) }
      : {}),
    ...(scene.animation ? { animation: { ...scene.animation } } : {}),
  }));
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

function buildDefaultMediaConfig(
  durationSeconds: number,
  persisted?: WorkspaceMediaConfig,
): WorkspaceMediaConfig {
  return buildDefaultWorkspaceMediaConfig(durationSeconds, persisted);
}

function pickSupportedAudioRecordingMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") {
    return undefined;
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported !== "function" ||
      MediaRecorder.isTypeSupported(mime)
    ) {
      return mime;
    }
  }
  return undefined;
}

function extensionForAudioMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a")) return "m4a";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  return "webm";
}

interface BrollCandidateItem {
  key: string;
  source: "pixabay" | "pexels";
  kind: "video" | "image";
  url: string;
  previewImageUrl: string;
  photographer: string;
  visual: SceneVisualMedia;
}

function describeSceneMediaBadge(media?: SceneVisualMedia): {
  label: string;
  className: string;
} {
  if (!media || media.source === "gradient") {
    return {
      label: "Gradien",
      className: "border-white/10 bg-white/[0.04] text-slate-400",
    };
  }
  if (media.source === "pixabay") {
    return {
      label:
        media.mediaSubType === "illustration"
          ? "Ilustrasi Pixabay"
          : media.kind === "video"
            ? "Pixabay Video"
            : "Pixabay Foto",
      className: "border-emerald-400/30 bg-emerald-500/15 text-emerald-200",
    };
  }
  if (media.source === "pexels") {
    return {
      label: media.kind === "video" ? "Pexels Video" : "Pexels Foto",
      className: "border-cyan-400/30 bg-cyan-500/15 text-cyan-200",
    };
  }
  if (media.source === "google_flow") {
    return {
      label: media.kind === "video" ? "Google Flow Video" : "Google Flow",
      className: "border-sky-400/40 bg-sky-500/20 text-sky-100",
    };
  }
  if (media.source === "ai_generated") {
    const styleLabel = media.aiStyle
      ? getAiImageStylePreset(media.aiStyle).shortLabel
      : null;
    const isLocalStudio =
      media.aiModel === "albet-vector-studio/v1" ||
      Boolean(media.photographer?.startsWith("Studio Lokal"));
    return {
      label: isLocalStudio
        ? styleLabel
          ? `Studio Lokal · ${styleLabel}`
          : "Studio Lokal"
        : styleLabel
          ? `Ilustrasi AI · ${styleLabel}`
          : "Ilustrasi AI",
      className: isLocalStudio
        ? "border-violet-400/35 bg-violet-500/15 text-violet-200"
        : "border-fuchsia-400/35 bg-fuchsia-500/15 text-fuchsia-200",
    };
  }
  return {
    label: media.kind === "video" ? "Upload Video" : "Upload Foto",
    className: "border-emerald-400/30 bg-emerald-500/15 text-emerald-200",
  };
}

export function StoryboardEditor({
  initialProjectId = null,
  autoRunProduceOnMount = false,
  onAutoRunConsumed,
  store = taskStore,
  orchestrator = taskOrchestrator,
  stepDelayMs = 600,
  reducedMotion = false,
  onOpenRoleDrawer,
  onOpenAssets,
  onOpenThumbnailLab,
  onOpenAutoPublish,
  onCreateNewProduction,
  onOpenSettings,
}: StoryboardEditorProps) {
  const snapshot = useSyncExternalStore(
    (listener) => store.subscribe(listener),
    () => store.getSnapshot(),
    () => store.getSnapshot(),
  );

  const projectsSnapshot = useSyncExternalStore(
    (listener) => orchestrator.subscribe(listener),
    () => orchestrator.getProjectsSnapshot(),
    () => orchestrator.getProjectsSnapshot(),
  );

  const allRecords = deriveProjectRecords(snapshot.tasks, projectsSnapshot);
  const editableRecords = allRecords.filter((record) =>
    Boolean(record.context?.artifacts.script),
  );

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    initialProjectId,
  );

  const activeRecord: DerivedProjectRecord | undefined =
    editableRecords.find((item) => item.projectId === selectedProjectId) ??
    editableRecords[0];

  const activeScript: ScriptDraftArtifact | undefined =
    activeRecord?.context?.artifacts.script;

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1.5 text-[10px] font-semibold tracking-[0.2em] text-violet-300">
            VIDEO PREVIEW &amp; MEDIA WORKSPACE
          </p>
          <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
            Editor Storyboard, B-Roll &amp; Preview Video
          </h1>
          <p className="mt-1 text-xs text-slate-400 sm:text-sm">
            Pasangkan B-Roll HD Pixabay/Pexels atau media lokal, uji narasi TTS bahasa Indonesia, putar preview interaktif, lalu render langsung ke .webm di browser.
          </p>
        </div>

        {editableRecords.length > 0 && activeRecord && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="editor-project-select" className="sr-only">
              Pilih proyek storyboard
            </label>
            <select
              id="editor-project-select"
              value={activeRecord.projectId}
              onChange={(event) => setSelectedProjectId(event.target.value)}
              className="max-w-[320px] rounded-lg border border-white/[0.1] bg-[#0c1220] px-3 py-2 text-xs text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
            >
              {editableRecords.map((record) => (
                <option key={record.projectId} value={record.projectId}>
                  {record.topic} ({record.mode} ·{" "}
                  {formatDurationDetailed(record.durationSeconds)})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onOpenAssets(activeRecord.projectId)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0c1220] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-violet-400/40 hover:text-white"
            >
              <FolderOpen size={14} aria-hidden="true" />
              Aset Saya
            </button>
          </div>
        )}
      </section>

      <ScriptGenerationErrorBanner
        tasks={snapshot.tasks}
        orchestrator={orchestrator}
        stepDelayMs={stepDelayMs}
        onOpenSettings={onOpenSettings}
        onRegenerated={(projectId) => setSelectedProjectId(projectId)}
      />

      {!activeRecord || !activeScript ? (
        <section className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.1] bg-[#0c1220] px-6 py-14 text-center">
          <div className="mb-3 flex size-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] text-slate-400">
            <Film size={18} aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-white">
            Belum ada artefak Scriptwriter untuk disunting
          </h2>
          <p className="mt-1 max-w-md text-xs leading-5 text-slate-400">
            Mulai produksi baru di Beranda / Studio dan tunggu Scriptwriter menghasilkan draf naskah agar storyboard &amp; video preview muncul di sini.
          </p>
          <button
            type="button"
            onClick={onCreateNewProduction}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-violet-500 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400"
          >
            <Sparkles size={14} aria-hidden="true" />
            Buka CEO Command Center
          </button>
        </section>
      ) : (
        <StoryboardEditorWorkspace
          key={`${activeRecord.projectId}:${activeScript.outputRef}:${activeScript.scenes.length}`}
          record={activeRecord}
          script={activeScript}
          orchestrator={orchestrator}
          stepDelayMs={stepDelayMs}
          reducedMotion={reducedMotion}
          autoRunProduceOnMount={
            autoRunProduceOnMount &&
            (!initialProjectId || activeRecord.projectId === initialProjectId)
          }
          onAutoRunConsumed={onAutoRunConsumed}
          onOpenRoleDrawer={onOpenRoleDrawer}
          onOpenAssets={() => onOpenAssets(activeRecord.projectId)}
          onOpenThumbnailLab={
            onOpenThumbnailLab
              ? () => onOpenThumbnailLab(activeRecord.projectId)
              : undefined
          }
          onOpenAutoPublish={
            onOpenAutoPublish
              ? () => onOpenAutoPublish(activeRecord.projectId)
              : undefined
          }
          onOpenSettings={onOpenSettings}
        />
      )}
    </div>
  );
}

interface StoryboardEditorWorkspaceProps {
  record: DerivedProjectRecord;
  script: ScriptDraftArtifact;
  orchestrator: TaskOrchestrator;
  stepDelayMs: number;
  reducedMotion: boolean;
  autoRunProduceOnMount?: boolean;
  onAutoRunConsumed?: () => void;
  onOpenRoleDrawer: (role: EmployeeRole, taskId?: string) => void;
  onOpenAssets: () => void;
  onOpenThumbnailLab?: () => void;
  onOpenAutoPublish?: () => void;
  onOpenSettings?: () => void;
}

function StoryboardEditorWorkspace({
  record,
  script,
  orchestrator,
  stepDelayMs,
  reducedMotion,
  autoRunProduceOnMount = false,
  onAutoRunConsumed,
  onOpenRoleDrawer,
  onOpenAssets,
  onOpenThumbnailLab,
  onOpenAutoPublish,
  onOpenSettings,
}: StoryboardEditorWorkspaceProps) {
  const [draftScenes, setDraftScenes] = useState<ScriptScene[]>(() =>
    cloneScenes(script.scenes),
  );
  const draftScenesRef = useRef<ScriptScene[]>(draftScenes);
  useEffect(() => {
    draftScenesRef.current = draftScenes;
  }, [draftScenes]);
  const batchAiGeneratingRef = useRef<boolean>(false);
  const [selectedHookId, setSelectedHookId] = useState<string>(
    script.selectedHookId,
  );
  const [mediaConfig, setMediaConfig] = useState<WorkspaceMediaConfig>(() =>
    buildDefaultMediaConfig(
      script.durationSeconds,
      record.context?.artifacts.mediaConfig,
    ),
  );
  const [activeSceneIndex, setActiveSceneIndex] = useState<number>(0);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [brollLoadingScene, setBrollLoadingScene] = useState<number | null>(
    null,
  );
  const [batchBrollStatus, setBatchBrollStatus] = useState<string | null>(null);
  const [brollFeedback, setBrollFeedback] = useState<string | null>(null);
  const [brollError, setBrollError] = useState<string | null>(null);
  const [brollCandidatesByScene, setBrollCandidatesByScene] = useState<
    Record<number, readonly BrollCandidateItem[]>
  >({});
  const [speakingSceneNumber, setSpeakingSceneNumber] = useState<number | null>(
    null,
  );
  const [generatingAudioScene, setGeneratingAudioScene] = useState<
    number | null
  >(null);
  const [batchAudioStatus, setBatchAudioStatus] = useState<string | null>(null);
  const [audioFeedback, setAudioFeedback] = useState<string | null>(null);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [savedReviewNotice, setSavedReviewNotice] = useState<{
    fileName: string;
    savedPath: string;
    mode: "backend" | "local_demo";
  } | null>(null);
  const [recordingSceneNumber, setRecordingSceneNumber] = useState<
    number | null
  >(null);
  const [recordingElapsedSec, setRecordingElapsedSec] = useState<number>(0);
  const [teleprompterOpen, setTeleprompterOpen] = useState<boolean>(false);
  const [autoProduceStatus, setAutoProduceStatus] = useState<string | null>(
    null,
  );
  const [copiedKitField, setCopiedKitField] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioUploadInputRef = useRef<HTMLInputElement | null>(null);
  const pendingAudioUploadSceneRef = useRef<number | null>(null);
  const uploadedBlobUrlsRef = useRef<Set<string>>(new Set());
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const batchAudioAbortRef = useRef<AbortController | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingStartedAtRef = useRef<number>(0);

  const geminiConfigured = useSyncExternalStore(
    (listener) => subscribeGeminiApiKey(listener),
    () => hasGeminiApiKey(),
    () => false,
  );

  const elevenLabsConfigured = useSyncExternalStore(
    (listener) => subscribeElevenLabsApiKey(listener),
    () => hasElevenLabsApiKey(),
    () => false,
  );

  const pixabayConfigured = useSyncExternalStore(
    (listener) => subscribePixabayApiKey(listener),
    () => hasPixabayApiKey(),
    () => false,
  );

  const pexelsConfigured = useSyncExternalStore(
    (listener) => subscribePexelsApiKey(listener),
    () => hasPexelsApiKey(),
    () => false,
  );

  const activeBrollProvider: "pixabay" | "pexels" | null = pixabayConfigured
    ? "pixabay"
    : pexelsConfigured
      ? "pexels"
      : null;
  const brollConfigured = activeBrollProvider !== null;
  const activeBrollProviderLabel =
    activeBrollProvider === "pixabay"
      ? "Pixabay"
      : activeBrollProvider === "pexels"
        ? "Pexels"
        : "Pixabay / Pexels";

  const activeContentPreset = getContentPresetById(script.contentPresetId);
  const activeSlangStyleId =
    record.context?.brief.slangStyleId ?? getPreferredSlangStyle();
  const resolveEffectiveVoiceDirection = (sceneDir?: string) =>
    resolveStyleSyncedVoiceDirection(activeSlangStyleId, sceneDir);
  const [flowStyle, setFlowStyle] = useState<GoogleFlowStickmanStyleId>(
    DEFAULT_GOOGLE_FLOW_STYLE,
  );
  const [flowCopyFeedback, setFlowCopyFeedback] = useState<string | null>(null);
  const flowSingleInputRef = useRef<HTMLInputElement | null>(null);
  const flowBatchInputRef = useRef<HTMLInputElement | null>(null);

  const copyFlowText = async (text: string, successLabel: string) => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setFlowCopyFeedback(successLabel);
        setTimeout(() => setFlowCopyFeedback(null), 2600);
        return;
      }
      setFlowCopyFeedback("Clipboard tidak tersedia di browser ini.");
    } catch {
      setFlowCopyFeedback("Gagal menyalin otomatis — pilih teks lalu tekan Ctrl+C.");
    }
  };

  const handleDownloadFlowPromptPack = () => {
    const markdown = buildGoogleFlowPromptPackMarkdown({
      topic: record.topic,
      scenes: draftScenes,
      styleId: flowStyle,
      aspectRatio: mediaConfig.aspectRatio,
    });
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    triggerUrlDownload(
      url,
      `google-flow-stickman-${buildExportSlug(record.topic, record.projectId)}.md`,
    );
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setFlowCopyFeedback("Paket prompt Google Flow (.md) diunduh!");
    setTimeout(() => setFlowCopyFeedback(null), 2600);
  };

  const handleImportFlowSingleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    const isVideo =
      file.type.startsWith("video/") || /\.(mp4|webm|mov)$/i.test(file.name);
    const isImage =
      file.type.startsWith("image/") ||
      /\.(png|jpe?g|webp|gif)$/i.test(file.name);
    if (!isVideo && !isImage) {
      setBrollError("File Google Flow harus berupa gambar (PNG/JPG/WebP) atau video (MP4/WebM).");
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    uploadedBlobUrlsRef.current.add(objectUrl);
    const visual = buildGoogleFlowSceneMedia({
      objectUrl,
      kind: isVideo ? "video" : "image",
      fileName: file.name,
      aspectRatio: mediaConfig.aspectRatio,
      styleId: flowStyle,
    });
    const targetIdx = Math.min(activeSceneIndex, Math.max(0, draftScenes.length - 1));
    setDraftScenes((prev) =>
      prev.map((scene, idx) =>
        idx === targetIdx ? { ...scene, media: visual } : scene,
      ),
    );
    setIsDirty(true);
    setBrollError(null);
    setSaveMessage(
      `Aset Google Flow "${file.name}" terpasang di Scene #${targetIdx + 1}. Klik "Simpan ke TaskStore" untuk mengunci.`,
    );
  };

  const handleImportFlowBatchFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) {
      return;
    }
    const files = Array.from(fileList);
    event.target.value = "";
    const assignments = mapGoogleFlowFilesToScenes(files, draftScenes.length);
    if (assignments.length === 0) {
      setBrollError(
        "Tidak ada file gambar (PNG/JPG/WebP) atau video (MP4/WebM) yang valid untuk diimpor dari Google Flow.",
      );
      return;
    }

    const byIndex = new Map<number, ReturnType<typeof buildGoogleFlowSceneMedia>>();
    for (const item of assignments) {
      const objectUrl = URL.createObjectURL(item.file);
      uploadedBlobUrlsRef.current.add(objectUrl);
      byIndex.set(
        item.sceneIndex,
        buildGoogleFlowSceneMedia({
          objectUrl,
          kind: item.kind,
          fileName: item.file.name,
          aspectRatio: mediaConfig.aspectRatio,
          styleId: flowStyle,
        }),
      );
    }

    setDraftScenes((prev) =>
      prev.map((scene, idx) => {
        const nextMedia = byIndex.get(idx);
        return nextMedia ? { ...scene, media: nextMedia } : scene;
      }),
    );
    setIsDirty(true);
    setBrollError(null);
    const mappedNums = assignments.map((a) => `#${a.sceneNumber}`).join(", ");
    setSaveMessage(
      `Berhasil mengimpor ${assignments.length} aset Google Flow ke Scene ${mappedNums}! Klik "Simpan ke TaskStore" lalu cek Video Preview.`,
    );
  };

  const [illustrationCategory, setIllustrationCategory] = useState<
    "pixabay_video" | "pixabay" | "ai_image"
  >(() => {
    const firstMedia = script.scenes.find((s) => s.media)?.media;
    if (firstMedia?.source === "pixabay") {
      return firstMedia.kind === "video" ? "pixabay_video" : "pixabay";
    }
    if (firstMedia?.source === "ai_generated") {
      return "ai_image";
    }
    return "ai_image";
  });
  const [aiImageDensity, setAiImageDensity] = useState<AiImageDensityMode>(
    DEFAULT_AI_IMAGE_DENSITY,
  );
  const [panelLoadingKey, setPanelLoadingKey] = useState<string | null>(null);
  const [aiImageStyleByProject, setAiImageStyleByProject] = useState<{
    projectId: string;
    styleId: AiImageStyleId;
  }>(() => {
    const briefAiStyle = record.context?.brief.aiImageStyle;
    if (briefAiStyle) {
      return { projectId: record.projectId, styleId: briefAiStyle };
    }
    const savedPreferred = getPreferredAiImageStyle();
    if (savedPreferred) {
      return { projectId: record.projectId, styleId: savedPreferred };
    }
    const briefStyleCat = record.context?.brief.videoStyleCategory;
    if (briefStyleCat) {
      return {
        projectId: record.projectId,
        styleId: getVideoStyleCategoryById(briefStyleCat).aiImageStyle,
      };
    }
    return { projectId: record.projectId, styleId: DEFAULT_AI_IMAGE_STYLE };
  });
  const aiImageStyle: AiImageStyleId =
    aiImageStyleByProject.projectId === record.projectId
      ? aiImageStyleByProject.styleId
      : (record.context?.brief.aiImageStyle ??
        getPreferredAiImageStyle() ??
        DEFAULT_AI_IMAGE_STYLE);
  const setAiImageStyle = (nextStyle: AiImageStyleId) => {
    setAiImageStyleByProject({ projectId: record.projectId, styleId: nextStyle });
    savePreferredAiImageStyle(nextStyle);
  };
  const customAiStyles = useSyncExternalStore(
    (listener) => subscribeCustomAiImageStyles(listener),
    () => getCustomAiImageStylesSnapshot(),
    () => getCustomAiImageStylesSnapshot(),
  );
  const autoRunTriggeredRef = useRef<boolean>(false);
  const lastAutoHydratedProjectIdRef = useRef<string | null>(null);
  const autoHydratePromiseRef = useRef<Promise<{
    scenes: readonly ScriptScene[];
    sceneAudioMap: Readonly<Record<number, ResolvedSceneAudioAsset>>;
  }> | null>(null);
  const [aiImageLoadingScene, setAiImageLoadingScene] = useState<number | null>(
    null,
  );
  const [batchAiImageStatus, setBatchAiImageStatus] = useState<string | null>(
    null,
  );
  const [aiImageFallbackNotice, setAiImageFallbackNotice] = useState<
    string | null
  >(null);

  const handleGenerateAiIllustrationForScene = async (
    sceneIndex: number,
    forceRegenerate = false,
  ) => {
    const targetScene = draftScenes[sceneIndex];
    if (!targetScene) {
      return;
    }
    setAiImageLoadingScene(targetScene.sceneNumber);
    setBrollError(null);
    setBrollFeedback(null);
    setAiImageFallbackNotice(null);
    setSaveMessage(null);
    try {
      const sharedBible = buildProjectVisualBible({
        topic: record.topic,
        styleId: aiImageStyle,
        scenes: draftScenes,
      });
      const prevScene = sceneIndex > 0 ? draftScenes[sceneIndex - 1] : undefined;
      const beats = buildSceneVisualBeats(targetScene, {
        topic: record.topic,
        density: aiImageDensity,
      });
      const generatedSequence: SceneVisualMedia[] = [];
      let lastProviderLabel = "Pollinations.ai";
      let lastFallbackReason: string | undefined;
      let prevCueChain = prevScene?.visualCue || prevScene?.onScreenText;
      const targetAspect: VideoAspectRatio =
        mediaConfig.aspectRatio === "9:16" &&
        mediaConfig.cinematic?.brandMascot?.viralLetterboxFrame
          ? "16:9"
          : mediaConfig.aspectRatio;

      for (let b = 0; b < beats.length; b += 1) {
        const beat = beats[b];
        const beatSceneInput =
          beats.length > 1
            ? {
                ...targetScene,
                narration: beat.beatNarration,
                visualCue: beat.beatVisualCue,
              }
            : targetScene;
        const result = await generateSceneAiImage(beatSceneInput, {
          projectId: record.projectId,
          topic: record.topic,
          styleId: aiImageStyle,
          aspectRatio: targetAspect,
          visualBible: sharedBible,
          previousVisualCue: prevCueChain,
          totalScenes: draftScenes.length,
          beatIndex: beat.beatIndex,
          beatCount: beat.beatCount,
          shotDirectiveOverride: beats.length > 1 ? beat.shotDirective : undefined,
          beatCaption: beats.length > 1 ? beat.beatNarration.slice(0, 85) : undefined,
          providerPreference: "pollinations_first",
          forceRegenerate,
          allowLocalFallback: true,
        });
        generatedSequence.push(result.visual);
        prevCueChain = beat.beatVisualCue;
        lastProviderLabel =
          result.asset.provider === "gemini"
            ? "Gemini Image"
            : result.asset.provider === "huggingface"
              ? "Hugging Face FLUX"
              : result.asset.provider === "local_studio"
                ? "Studio Vektor Lokal (Rp 0)"
                : "Pollinations.ai";
        if (result.asset.provider === "local_studio" && result.fallbackReason) {
          lastFallbackReason = result.fallbackReason;
        }
      }

      if (generatedSequence.length > 0) {
        updateSceneAt(
          sceneIndex,
          {
            media: generatedSequence[0],
            mediaSequence:
              generatedSequence.length > 1 ? generatedSequence : undefined,
          },
          true,
        );
      }
      const styleLabel = getAiImageStylePreset(aiImageStyle).shortLabel;
      setBrollFeedback(
        `${generatedSequence.length} panel Gambar AI (${styleLabel} · ${lastProviderLabel}) untuk Scene #${targetScene.sceneNumber} siap.`,
      );
      if (lastFallbackReason) {
        setAiImageFallbackNotice(
          `Provider AI eksternal sedang terbatas (${lastFallbackReason}) — Scene #${targetScene.sceneNumber} otomatis dilengkapi dengan Ilustrasi Studio Lokal (gratis, tanpa kuota).`,
        );
      }
    } catch (error) {
      const taskErr = toAiImageTaskError(error);
      setBrollError(taskErr.message);
    } finally {
      setAiImageLoadingScene(null);
    }
  };

  const handleAddAiPanelToScene = async (sceneIndex: number) => {
    const targetScene = draftScenes[sceneIndex];
    if (!targetScene) {
      return;
    }
    const existingSeq: SceneVisualMedia[] =
      targetScene.mediaSequence && targetScene.mediaSequence.length > 0
        ? [...targetScene.mediaSequence]
        : targetScene.media && targetScene.media.source !== "gradient"
          ? [targetScene.media]
          : [];
    if (existingSeq.length >= 4) {
      setBrollFeedback(
        `Scene #${targetScene.sceneNumber} sudah memiliki maksimal 4 panel visual agar ritme cut tetap nyaman ditonton.`,
      );
      return;
    }
    const nextBeatIndex = existingSeq.length;
    const nextTotalBeats = nextBeatIndex + 1;
    const loadingId = `${targetScene.sceneNumber}:${nextBeatIndex}`;
    setPanelLoadingKey(loadingId);
    setBrollError(null);
    setBrollFeedback(null);
    try {
      const sharedBible = buildProjectVisualBible({
        topic: record.topic,
        styleId: aiImageStyle,
        scenes: draftScenes,
      });
      const beats = buildSceneVisualBeats(targetScene, {
        topic: record.topic,
        targetCount: nextTotalBeats,
      });
      const newBeat = beats[nextBeatIndex] ?? beats[beats.length - 1];
      const prevCue =
        existingSeq[existingSeq.length - 1]?.beatCaption ||
        existingSeq[existingSeq.length - 1]?.query ||
        targetScene.visualCue;
      const targetAspect: VideoAspectRatio =
        mediaConfig.aspectRatio === "9:16" &&
        mediaConfig.cinematic?.brandMascot?.viralLetterboxFrame
          ? "16:9"
          : mediaConfig.aspectRatio;
      const result = await generateSceneAiImage(
        {
          ...targetScene,
          narration: newBeat.beatNarration,
          visualCue: newBeat.beatVisualCue,
        },
        {
          projectId: record.projectId,
          topic: record.topic,
          styleId: aiImageStyle,
          aspectRatio: targetAspect,
          visualBible: sharedBible,
          previousVisualCue: prevCue,
          totalScenes: draftScenes.length,
          beatIndex: nextBeatIndex,
          beatCount: nextTotalBeats,
          shotDirectiveOverride: newBeat.shotDirective,
          beatCaption: newBeat.beatNarration.slice(0, 85),
          providerPreference: "pollinations_first",
          forceRegenerate: true,
          allowLocalFallback: true,
        },
      );
      const updatedSeq = [...existingSeq, result.visual];
      updateSceneAt(
        sceneIndex,
        {
          media: updatedSeq[0],
          mediaSequence: updatedSeq,
        },
        true,
      );
      setBrollFeedback(
        `Panel #${updatedSeq.length} Gambar AI relevan topik ditambahkan ke Scene #${targetScene.sceneNumber} (total ${updatedSeq.length} panel).`,
      );
    } catch (error) {
      setBrollError(toAiImageTaskError(error).message);
    } finally {
      setPanelLoadingKey(null);
    }
  };

  const handleRegenerateAiPanelAt = async (
    sceneIndex: number,
    panelIndex: number,
  ) => {
    const targetScene = draftScenes[sceneIndex];
    if (!targetScene) {
      return;
    }
    const existingSeq: SceneVisualMedia[] =
      targetScene.mediaSequence && targetScene.mediaSequence.length > 0
        ? [...targetScene.mediaSequence]
        : targetScene.media
          ? [targetScene.media]
          : [];
    const totalBeats = Math.max(1, existingSeq.length);
    const loadingId = `${targetScene.sceneNumber}:${panelIndex}`;
    setPanelLoadingKey(loadingId);
    setBrollError(null);
    setBrollFeedback(null);
    try {
      const sharedBible = buildProjectVisualBible({
        topic: record.topic,
        styleId: aiImageStyle,
        scenes: draftScenes,
      });
      const beats = buildSceneVisualBeats(targetScene, {
        topic: record.topic,
        targetCount: totalBeats,
      });
      const beat = beats[panelIndex] ?? beats[0];
      const prevCue =
        panelIndex > 0
          ? existingSeq[panelIndex - 1]?.beatCaption || targetScene.visualCue
          : sceneIndex > 0
            ? draftScenes[sceneIndex - 1]?.visualCue
            : undefined;
      const targetAspect: VideoAspectRatio =
        mediaConfig.aspectRatio === "9:16" &&
        mediaConfig.cinematic?.brandMascot?.viralLetterboxFrame
          ? "16:9"
          : mediaConfig.aspectRatio;
      const result = await generateSceneAiImage(
        {
          ...targetScene,
          narration: beat.beatNarration,
          visualCue: beat.beatVisualCue,
        },
        {
          projectId: record.projectId,
          topic: record.topic,
          styleId: aiImageStyle,
          aspectRatio: targetAspect,
          visualBible: sharedBible,
          previousVisualCue: prevCue,
          totalScenes: draftScenes.length,
          beatIndex: panelIndex,
          beatCount: totalBeats,
          shotDirectiveOverride: totalBeats > 1 ? beat.shotDirective : undefined,
          beatCaption: totalBeats > 1 ? beat.beatNarration.slice(0, 85) : undefined,
          providerPreference: "pollinations_first",
          forceRegenerate: true,
          allowLocalFallback: true,
        },
      );
      const nextSeq = existingSeq.map((item, idx) =>
        idx === panelIndex ? result.visual : item,
      );
      if (nextSeq.length === 0) {
        nextSeq.push(result.visual);
      }
      updateSceneAt(
        sceneIndex,
        {
          media: nextSeq[0],
          mediaSequence: nextSeq.length > 1 ? nextSeq : undefined,
        },
        true,
      );
      setBrollFeedback(
        `Panel #${panelIndex + 1} pada Scene #${targetScene.sceneNumber} berhasil di-regenerate dengan style terkunci.`,
      );
    } catch (error) {
      setBrollError(toAiImageTaskError(error).message);
    } finally {
      setPanelLoadingKey(null);
    }
  };

  const handleRemovePanelAt = (sceneIndex: number, panelIndex: number) => {
    const targetScene = draftScenes[sceneIndex];
    if (!targetScene?.mediaSequence || targetScene.mediaSequence.length <= 1) {
      return;
    }
    const nextSeq = targetScene.mediaSequence.filter((_, idx) => idx !== panelIndex);
    updateSceneAt(
      sceneIndex,
      {
        media: nextSeq[0],
        mediaSequence: nextSeq.length > 1 ? nextSeq : undefined,
      },
      true,
    );
    setBrollFeedback(
      `Panel #${panelIndex + 1} dihapus dari Scene #${targetScene.sceneNumber} (tersisa ${nextSeq.length} panel).`,
    );
  };

  const sceneNeedsVisualHydration = (scene: ScriptScene): boolean => {
    const m = scene.media;
    if (!m || m.source === "gradient" || !m.url) {
      return true;
    }
    if (
      m.url.startsWith("blob:") &&
      !uploadedBlobUrlsRef.current.has(m.url) &&
      !sceneAiImageCacheStore.hasLiveObjectUrl(m.url)
    ) {
      return true;
    }
    if (m.source === "ai_generated" && m.aiModel?.includes("local-studio")) {
      return true;
    }
    return false;
  };

  const handleGenerateAllAiIllustrations = async (
    forceRegenerate = false,
    overrideStyleId?: AiImageStyleId,
    overrideAspectRatio?: VideoAspectRatio,
    overrideDensity?: AiImageDensityMode,
  ) => {
    if (batchAiGeneratingRef.current) {
      return;
    }
    batchAiGeneratingRef.current = true;
    const latestScenesSnapshot = cloneScenes(draftScenesRef.current);
    const latestConfig = mediaConfigRef.current;
    const resolvedStyle = overrideStyleId ?? aiImageStyle;
    const resolvedDensity = overrideDensity ?? aiImageDensity;
    const resolvedAspect =
      overrideAspectRatio ??
      (latestConfig.aspectRatio === "9:16" &&
      latestConfig.cinematic?.brandMascot?.viralLetterboxFrame
        ? "16:9"
        : latestConfig.aspectRatio);
    if (overrideStyleId && overrideStyleId !== aiImageStyle) {
      setAiImageStyle(overrideStyleId);
    }
    if (overrideDensity && overrideDensity !== aiImageDensity) {
      setAiImageDensity(overrideDensity);
    }
    setIllustrationCategory("ai_image");
    const styleLabel = getAiImageStylePreset(resolvedStyle).shortLabel;
    const plannedTotal = countPlannedAiPanels(latestScenesSnapshot, resolvedDensity);
    setBatchAiImageStatus(
      `Menyiapkan ${plannedTotal} panel Gambar AI (${styleLabel}) untuk ${latestScenesSnapshot.length} scene...`,
    );
    setBrollError(null);
    setBrollFeedback(null);
    setAiImageFallbackNotice(null);
    setSaveMessage(null);
    try {
      const batchRes = await generateBatchSceneAiImages(latestScenesSnapshot, {
        projectId: record.projectId,
        topic: record.topic,
        styleId: resolvedStyle,
        aspectRatio: resolvedAspect,
        density: resolvedDensity,
        providerPreference: "pollinations_first",
        forceRegenerate,
        allowLocalFallback: true,
        onSceneReady: ({ sceneNumber, visual, mediaSequence }) => {
          setDraftScenes((prev) => {
            const next = prev.map((scene) =>
              scene.sceneNumber === sceneNumber
                ? {
                    ...scene,
                    media: visual,
                    mediaSequence:
                      mediaSequence.length > 1 ? mediaSequence : undefined,
                  }
                : scene,
            );
            draftScenesRef.current = next;
            return next;
          });
        },
        onProgress: (ev) => {
          const panelTag =
            ev.totalPanels && ev.totalPanels > ev.totalScenes
              ? `Panel ${(ev.panelIndex ?? ev.sceneIndex) + 1}/${ev.totalPanels} (Scene ${ev.sceneNumber} · Shot ${(ev.beatIndex ?? 0) + 1}/${ev.beatCount ?? 1})`
              : `Scene ${ev.sceneIndex + 1}/${ev.totalScenes}`;
          setBatchAiImageStatus(
            ev.stage === "throttle_wait"
              ? `Menunggu jeda aman sebelum ${panelTag}...`
              : ev.stage === "local_fallback"
                ? `Menyusun ilustrasi Studio Lokal (${styleLabel}) ${panelTag}...`
                : `Membuat Gambar AI (${styleLabel}) ${panelTag}...`,
          );
        },
      });
      const updated = draftScenesRef.current.map((scene) => {
        const seq = batchRes.mediaSequenceByScene[scene.sceneNumber];
        if (seq && seq.length > 0) {
          return {
            ...scene,
            media: seq[0],
            mediaSequence: seq.length > 1 ? seq : undefined,
          };
        }
        const asset = batchRes.assetsByScene[scene.sceneNumber];
        return asset
          ? {
              ...scene,
              media: aiImageAssetToSceneVisual(asset),
              mediaSequence: undefined,
            }
          : scene;
      });
      draftScenesRef.current = updated;
      setDraftScenes(updated);
      const readyTotal = batchRes.generatedCount + batchRes.cachedCount;
      if (readyTotal > 0) {
        const normalizedCinematic = normalizeCinematicConfig(
          mediaConfigRef.current.cinematic,
        );
        const effectiveMediaConfig: WorkspaceMediaConfig = {
          ...mediaConfigRef.current,
          cinematic: {
            ...normalizedCinematic,
            visualStyle: "ai_illustration",
          },
        };
        mediaConfigRef.current = effectiveMediaConfig;
        setMediaConfig(effectiveMediaConfig);
        try {
          orchestrator.updateProjectScriptScenes(record.projectId, updated, {
            selectedHookId,
            mediaConfig: effectiveMediaConfig,
          });
          setIsDirty(false);
        } catch {
          setIsDirty(true);
        }
      }
      if (batchRes.localFallbackCount > 0) {
        const externalCount = Math.max(
          0,
          readyTotal - batchRes.localFallbackCount,
        );
        const reasonPart = batchRes.externalFallbackReason
          ? ` (${batchRes.externalFallbackReason})`
          : "";
        setAiImageFallbackNotice(
          `Kuota provider gambar AI eksternal sedang penuh/terbatas${reasonPart}. ${batchRes.localFallbackCount}/${batchRes.totalPanels} panel otomatis dilengkapi dengan Ilustrasi Studio Lokal (${styleLabel}, Rp 0) agar seluruh video tetap siap diputar & dirender ke .webm.`,
        );
        setBrollFeedback(
          `${readyTotal}/${batchRes.totalPanels} panel Gambar AI (${styleLabel}) siap untuk ${batchRes.totalScenes} scene (${externalCount} AI eksternal, ${batchRes.localFallbackCount} Studio Lokal).`,
        );
      } else if (batchRes.failedCount > 0) {
        const firstErr = batchRes.failedScenes[0]?.error.message ?? "";
        setBrollError(
          `Sebagian gambar AI gagal (${batchRes.failedCount}/${batchRes.totalPanels}): ${firstErr}`,
        );
      } else {
        setBrollFeedback(
          `${readyTotal} panel Gambar AI (${styleLabel}) relevan topik siap untuk ${batchRes.totalScenes} scene (${batchRes.generatedCount} baru, ${batchRes.cachedCount} cache).`,
        );
      }
    } catch (error) {
      setBrollError(toAiImageTaskError(error).message);
    } finally {
      batchAiGeneratingRef.current = false;
      setBatchAiImageStatus(null);
    }
  };

  const handleIllustrationCategoryChange = (
    nextCat: "pixabay_video" | "pixabay" | "ai_image",
  ) => {
    setIllustrationCategory(nextCat);
    if (
      nextCat === "ai_image" &&
      !batchAiGeneratingRef.current &&
      draftScenesRef.current.some((s) => sceneNeedsVisualHydration(s))
    ) {
      void handleGenerateAllAiIllustrations(false, aiImageStyle, undefined, aiImageDensity);
    }
  };

  const handleAiImageStyleChangeAndAutoApply = (nextStyle: AiImageStyleId) => {
    setAiImageStyle(nextStyle);
    if (illustrationCategory === "ai_image" && !batchAiGeneratingRef.current) {
      void handleGenerateAllAiIllustrations(true, nextStyle, undefined, aiImageDensity);
    }
  };

  const geminiAudioSnapshot = useSyncExternalStore(
    (listener) => geminiTtsAudioCacheStore.subscribe(listener),
    () => geminiTtsAudioCacheStore.getSnapshot(),
    () => geminiTtsAudioCacheStore.getSnapshot(),
  );

  const neuralAudioSnapshot = useSyncExternalStore(
    (listener) => neuralAudioCacheStore.subscribe(listener),
    () => neuralAudioCacheStore.getSnapshot(),
    () => neuralAudioCacheStore.getSnapshot(),
  );

  const elevenLabsAudioSnapshot = useSyncExternalStore(
    (listener) => sceneAudioCacheStore.subscribe(listener),
    () => sceneAudioCacheStore.getSnapshot(),
    () => sceneAudioCacheStore.getSnapshot(),
  );

  const humanVoiceSnapshot = useSyncExternalStore(
    (listener) => humanVoiceAudioStore.subscribe(listener),
    () => humanVoiceAudioStore.getSnapshot(),
    () => humanVoiceAudioStore.getSnapshot(),
  );

  const activeVoiceEngine: VoiceEngineId =
    mediaConfig.voiceEngine ?? getVoiceEnginePreference();
  const activeGeminiVoice: GeminiTtsVoiceName =
    mediaConfig.geminiVoiceName ?? DEFAULT_GEMINI_TTS_VOICE;
  const activeNeuralVoice: NeuralVoiceId =
    mediaConfig.neuralVoiceId ?? DEFAULT_NEURAL_VOICE_ID;
  const activeElevenLabsVoice: string =
    mediaConfig.elevenLabsVoiceId ?? DEFAULT_ELEVENLABS_VOICE_ID;
  const activeElevenLabsModel: ElevenLabsModelId =
    mediaConfig.elevenLabsModelId ?? DEFAULT_ELEVENLABS_MODEL;
  const activeEngineLabel = getVoiceEngineLabel(activeVoiceEngine);

  const humanVoiceMap: Record<
    number,
    (typeof humanVoiceSnapshot)[string]
  > = {};
  for (const asset of Object.values(humanVoiceSnapshot)) {
    if (asset.projectId === record.projectId) {
      humanVoiceMap[asset.sceneNumber] = asset;
    }
  }

  const geminiAudioMap: Record<
    number,
    (typeof geminiAudioSnapshot)[string]
  > = {};
  for (const asset of Object.values(geminiAudioSnapshot)) {
    if (asset.projectId === record.projectId) {
      geminiAudioMap[asset.sceneNumber] = asset;
    }
  }

  const neuralAudioMap: Record<
    number,
    (typeof neuralAudioSnapshot)[string]
  > = {};
  for (const asset of Object.values(neuralAudioSnapshot)) {
    if (asset.projectId === record.projectId) {
      neuralAudioMap[asset.sceneNumber] = asset;
    }
  }

  const elevenLabsAudioMap: Record<
    number,
    (typeof elevenLabsAudioSnapshot)[string]
  > = {};
  for (const asset of Object.values(elevenLabsAudioSnapshot)) {
    if (asset.projectId === record.projectId) {
      elevenLabsAudioMap[asset.sceneNumber] = asset;
    }
  }

  const sceneAudioResolution = resolveProjectSceneAudioMap({
    scenes: draftScenes,
    activeVoiceEngine,
    activeGeminiVoice,
    activeNeuralVoice,
    activeElevenLabsVoice,
    activeElevenLabsModel,
    hasGeminiKey: geminiConfigured,
    hasElevenLabsKey: elevenLabsConfigured,
    humanVoiceMap,
    geminiAudioMap,
    neuralAudioMap,
    elevenLabsAudioMap,
  });
  const sceneAudioMap = sceneAudioResolution.sceneAudioMap;
  const activeVoiceGender = sceneAudioResolution.activeGender;
  const recommendedEdgeVoice = sceneAudioResolution.recommendedEdgeVoice;
  const hasMixedGeminiFallback = sceneAudioResolution.hasMixedGeminiFallback;
  const hasPartialAudioCoverage = sceneAudioResolution.hasPartialAudioCoverage;
  const staleCharacterAudioCount = sceneAudioResolution.staleCharacterAudioCount;

  const readyAudioCount = draftScenes.filter((scene) =>
    Boolean(sceneAudioMap[scene.sceneNumber]),
  ).length;
  const humanVoiceCount = draftScenes.filter((scene) =>
    Boolean(humanVoiceMap[scene.sceneNumber]),
  ).length;
  const humanFeelReport = calculateHumanFeelScore({
    scenes: draftScenes,
    mediaConfig,
    readyAudioCount,
  });

  const handlePolishAntiAi = () => {
    const result = polishScenesAntiAi(draftScenes);
    const hasChanges =
      result.totalClichesFixed > 0 ||
      result.safeZoneFixedCount > 0 ||
      result.layoutDiversified;
    if (!hasChanges) {
      setSaveMessage(
        "Naskah, teks Safe Zone, & variasi layout sudah optimal! Human-Feel Meter dalam kondisi prima.",
      );
      return;
    }
    const notes: string[] = [];
    if (result.totalClichesFixed > 0) {
      notes.push(`${result.totalClichesFixed} klise AI dibersihkan`);
    }
    if (result.safeZoneFixedCount > 0) {
      notes.push(`${result.safeZoneFixedCount} teks layar dipadatkan ke Safe Zone`);
    }
    if (result.layoutDiversified) {
      notes.push("variasi layout anti-statis ditambahkan");
    }
    setDraftScenes(result.scenes);
    setIsDirty(true);
    setSaveError(null);
    setSaveMessage(
      `Poles Anti-AI selesai (${notes.join(" · ")}) pada Scene ${result.affectedSceneNumbers.join(", ")}. Klik "Simpan ke TaskStore" untuk mengunci.`,
    );
  };

  const mediaConfigRef = useRef<WorkspaceMediaConfig>(mediaConfig);
  useEffect(() => {
    mediaConfigRef.current = mediaConfig;
  }, [mediaConfig]);

  // Sinkronkan preferensi suara bila berubah dari Pengaturan global (single source of truth).
  useEffect(() => {
    return subscribeLastUsedVoicePreferences(() => {
      const latest = getLastUsedVoicePreferences();
      const prev = mediaConfigRef.current;
      if (
        prev.voiceEngine === latest.voiceEngine &&
        prev.geminiVoiceName === latest.geminiVoice &&
        prev.neuralVoiceId === latest.edgeVoice &&
        prev.elevenLabsVoiceId === latest.elevenLabsVoice &&
        prev.elevenLabsModelId === latest.elevenLabsModel &&
        prev.ttsVoiceURI === latest.webSpeechVoiceURI &&
        Math.abs(prev.ttsRate - latest.ttsRate) < 0.001
      ) {
        return;
      }
      const next: WorkspaceMediaConfig = {
        ...prev,
        voiceEngine: latest.voiceEngine,
        geminiVoiceName: latest.geminiVoice,
        neuralVoiceId: latest.edgeVoice,
        elevenLabsVoiceId: latest.elevenLabsVoice,
        elevenLabsModelId: latest.elevenLabsModel,
        ttsRate: latest.ttsRate,
        ...(latest.webSpeechVoiceURI
          ? { ttsVoiceURI: latest.webSpeechVoiceURI }
          : { ttsVoiceURI: undefined }),
      };
      mediaConfigRef.current = next;
      setMediaConfig(next);
      try {
        orchestrator.updateProjectMediaConfig(record.projectId, next);
      } catch {
        // Abaikan jika proyek tidak ditemukan.
      }
    });
  }, [orchestrator, record.projectId]);

  useEffect(() => {
    const trackedUrls = uploadedBlobUrlsRef.current;
    return () => {
      batchAudioAbortRef.current?.abort();
      batchAudioAbortRef.current = null;
      stopSpeaking();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Abaikan jika recorder sudah berhenti.
        }
      }
      if (recordingStreamRef.current) {
        for (const track of recordingStreamRef.current.getTracks()) {
          track.stop();
        }
        recordingStreamRef.current = null;
      }
      if (
        typeof URL !== "undefined" &&
        typeof URL.revokeObjectURL === "function"
      ) {
        for (const url of trackedUrls) {
          URL.revokeObjectURL(url);
        }
        trackedUrls.clear();
      }
    };
  }, []);

  const safeIndex = Math.min(
    activeSceneIndex,
    Math.max(0, draftScenes.length - 1),
  );
  const currentScene = draftScenes[safeIndex];
  const effectiveTimeline = computeEffectiveSceneRanges(draftScenes, {
    sceneAudioMeta: sceneAudioMap,
    ttsRate: mediaConfig.ttsRate,
  });
  const sceneRanges = effectiveTimeline.ranges;
  const currentRange = sceneRanges[safeIndex];
  const syncedAudioSceneCount = effectiveTimeline.syncedSceneCount;
  const totalEffectiveDuration = effectiveTimeline.totalDurationSeconds;

  const totalDraftDuration = draftScenes.reduce(
    (sum, scene) =>
      sum +
      (Number.isFinite(scene.durationSeconds)
        ? Math.max(0, scene.durationSeconds)
        : 0),
    0,
  );
  const durationDiff = totalDraftDuration - script.durationSeconds;

  const handleAudioDurationMeasured = (
    sceneNumber: number,
    durationSeconds: number,
    asset: ResolvedSceneAudioAsset,
  ) => {
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      return;
    }
    if (asset.origin === "gemini_tts") {
      geminiTtsAudioCacheStore.updateDurationForScene(
        record.projectId,
        sceneNumber,
        durationSeconds,
      );
    } else if (asset.origin === "edge_neural") {
      neuralAudioCacheStore.updateDurationForScene(
        record.projectId,
        `scene_${sceneNumber}`,
        durationSeconds,
      );
    } else if (asset.origin === "elevenlabs") {
      sceneAudioCacheStore.updateDurationForScene(
        record.projectId,
        sceneNumber,
        durationSeconds,
      );
    } else {
      humanVoiceAudioStore.updateDurationForScene(
        record.projectId,
        sceneNumber,
        durationSeconds,
      );
    }
  };

  const scriptwriterTask = record.tasks.find(
    (task) => task.role === "scriptwriter",
  );
  const animatorTask = record.tasks.find((task) => task.role === "animator");
  const animationPlan = record.context?.artifacts.animationPlan;
  const isWaitingApproval = scriptwriterTask?.status === "waiting_user";
  const brollAssignedCount = draftScenes.filter(
    (scene) => scene.media && scene.media.source !== "gradient",
  ).length;
  const stockBrollCount = draftScenes.filter(
    (scene) =>
      scene.media?.source === "pixabay" || scene.media?.source === "pexels",
  ).length;
  const aiIllustrationCount = draftScenes.filter(
    (scene) =>
      scene.media?.source === "ai_generated" ||
      scene.media?.source === "google_flow",
  ).length;
  const visualSummaryLabel = (() => {
    if (brollAssignedCount === 0) {
      return `Visual: 0/${draftScenes.length} (Gradien)`;
    }
    if (stockBrollCount === brollAssignedCount) {
      return `Visual: ${brollAssignedCount}/${draftScenes.length} B-Roll`;
    }
    if (aiIllustrationCount === brollAssignedCount) {
      return `Visual: ${brollAssignedCount}/${draftScenes.length} Ilustrasi`;
    }
    return `Visual: ${brollAssignedCount}/${draftScenes.length} Media`;
  })();
  const audioTargetDiff =
    syncedAudioSceneCount > 0
      ? Math.round((totalEffectiveDuration - script.durationSeconds) * 10) / 10
      : 0;
  const audioTargetToleranceSec = Math.max(3, script.durationSeconds * 0.1);
  const hasSignificantAudioTargetGap =
    syncedAudioSceneCount > 0 &&
    Math.abs(audioTargetDiff) > audioTargetToleranceSec;
  const activeAiStyleShortLabel = getAiImageStylePreset(aiImageStyle).shortLabel;

  const updateSceneAt = (
    targetIndex: number,
    patch: Partial<ScriptScene>,
    autoPersistNonBlob = false,
  ) => {
    const nextScenes = draftScenes.map((scene, idx) =>
      idx === targetIndex ? { ...scene, ...patch } : scene,
    );
    setDraftScenes(nextScenes);
    setSaveMessage(null);
    setSaveError(null);

    if (autoPersistNonBlob) {
      try {
        orchestrator.updateProjectScriptScenes(record.projectId, nextScenes, {
          selectedHookId,
          mediaConfig,
        });
        setIsDirty(false);
        return;
      } catch {
        // Jika ada kolom wajib yang sedang kosong, biarkan tersimpan sebagai draft lokal.
      }
    }
    setIsDirty(true);
  };

  const updateCurrentScene = (patch: Partial<ScriptScene>) => {
    updateSceneAt(safeIndex, patch, false);
  };

  const persistActiveVoicePreferences = (
    config: WorkspaceMediaConfig = mediaConfig,
  ) => {
    saveLastUsedVoicePreferences({
      voiceEngine: config.voiceEngine ?? activeVoiceEngine,
      geminiVoice: config.geminiVoiceName ?? activeGeminiVoice,
      edgeVoice: config.neuralVoiceId ?? activeNeuralVoice,
      elevenLabsVoice: config.elevenLabsVoiceId ?? activeElevenLabsVoice,
      elevenLabsModel: config.elevenLabsModelId ?? activeElevenLabsModel,
      webSpeechVoiceURI: config.ttsVoiceURI,
      ttsRate: config.ttsRate,
    });
  };

  const handleMediaConfigChange = (patch: Partial<WorkspaceMediaConfig>) => {
    const hasEngineOrCharacterPatch =
      patch.voiceEngine !== undefined ||
      patch.geminiVoiceName !== undefined ||
      patch.neuralVoiceId !== undefined ||
      patch.elevenLabsVoiceId !== undefined ||
      patch.elevenLabsModelId !== undefined;

    if (hasEngineOrCharacterPatch) {
      stopSpeaking();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.currentTime = 0;
      }
      setSpeakingSceneNumber(null);
    }

    const hasVoicePatch =
      hasEngineOrCharacterPatch ||
      patch.ttsRate !== undefined ||
      Object.prototype.hasOwnProperty.call(patch, "ttsVoiceURI");

    if (hasVoicePatch) {
      saveLastUsedVoicePreferences({
        ...(patch.voiceEngine !== undefined
          ? { voiceEngine: patch.voiceEngine }
          : {}),
        ...(patch.geminiVoiceName !== undefined
          ? { geminiVoice: patch.geminiVoiceName }
          : {}),
        ...(patch.neuralVoiceId !== undefined
          ? { edgeVoice: patch.neuralVoiceId }
          : {}),
        ...(patch.elevenLabsVoiceId !== undefined
          ? { elevenLabsVoice: patch.elevenLabsVoiceId }
          : {}),
        ...(patch.elevenLabsModelId !== undefined
          ? { elevenLabsModel: patch.elevenLabsModelId }
          : {}),
        ...(Object.prototype.hasOwnProperty.call(patch, "ttsVoiceURI")
          ? { webSpeechVoiceURI: patch.ttsVoiceURI }
          : {}),
        ...(patch.ttsRate !== undefined ? { ttsRate: patch.ttsRate } : {}),
      });
    }

    const next: WorkspaceMediaConfig = { ...mediaConfigRef.current, ...patch };
    mediaConfigRef.current = next;
    setMediaConfig(next);
    try {
      orchestrator.updateProjectMediaConfig(record.projectId, next);
    } catch {
      // Abaikan jika proyek tidak ditemukan.
    }
  };

  const handleSelectHook = (hookId: string, applyToSceneOne = false) => {
    setSelectedHookId(hookId);
    if (applyToSceneOne) {
      const hook = script.hooks.find((item) => item.id === hookId);
      if (hook && draftScenes.length > 0) {
        setDraftScenes((prev) =>
          prev.map((scene, idx) =>
            idx === 0 ? { ...scene, narration: hook.text } : scene,
          ),
        );
      }
    }
    setIsDirty(true);
    setSaveMessage(null);
    setSaveError(null);
  };

  const handleRebalanceDuration = () => {
    const rebalanced = rebalanceScenesToTargetDuration(
      draftScenes,
      script.durationSeconds,
    );
    setDraftScenes(rebalanced);
    setIsDirty(true);
    setSaveMessage(null);
    setSaveError(null);
  };

  const handleResetChanges = () => {
    setDraftScenes(cloneScenes(script.scenes));
    setSelectedHookId(script.selectedHookId);
    setIsDirty(false);
    setSaveError(null);
    setSaveMessage(
      "Perubahan lokal dibatalkan dan dikembalikan ke versi TaskStore.",
    );
  };

  const handleSave = (): boolean => {
    try {
      setSaveError(null);
      const updated = orchestrator.updateProjectScriptScenes(
        record.projectId,
        draftScenes,
        { selectedHookId, mediaConfig },
      );
      setDraftScenes(cloneScenes(updated.scenes));
      setSelectedHookId(updated.selectedHookId);
      setIsDirty(false);
      setSaveMessage(
        `Perubahan tersimpan ke TaskStore (${updated.scenes.length} scene · ${formatDurationDetailed(updated.totalDurationSeconds)}).`,
      );
      return true;
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Gagal menyimpan perubahan storyboard.",
      );
      return false;
    }
  };

  const handleSaveAndApprove = () => {
    if (!scriptwriterTask || !isWaitingApproval) {
      return;
    }
    const ok = isDirty ? handleSave() : true;
    if (!ok) {
      return;
    }
    try {
      orchestrator.approveTask(
        scriptwriterTask.id,
        "Disetujui melalui Editor Storyboard",
        { stepDelayMs },
      );
      setSaveMessage(
        "Storyboard tersimpan dan disetujui CEO. Pipeline berlanjut ke Animator AI, Video Editor & QC.",
      );
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Gagal menyetujui naskah.",
      );
    }
  };

  const resolveActiveOrientation = () =>
    mediaConfig.aspectRatio === "16:9"
      ? "landscape"
      : resolvePexelsOrientationForDuration(script.durationSeconds);

  const searchActiveBrollCandidates = async (
    scene: ScriptScene,
    orientation: "portrait" | "landscape",
    prefer: "auto" | "video" | "image",
    signal?: AbortSignal,
  ): Promise<{
    provider: "pixabay" | "pexels";
    providerLabel: string;
    items: BrollCandidateItem[];
  }> => {
    const activeContentPresetId =
      script.contentPresetId ?? record.context?.brief.contentPresetId;

    const searchFromProvider = async (
      provider: "pixabay" | "pexels",
    ): Promise<{
      provider: "pixabay" | "pexels";
      providerLabel: string;
      items: BrollCandidateItem[];
    }> => {
      if (provider === "pixabay") {
        const pixabayItems = await searchPixabayForScene(
          scene,
          script.durationSeconds,
          {
            orientation,
            prefer,
            perPage: 6,
            fallbackTopic: script.topic,
            contentPresetId: activeContentPresetId,
            signal,
          },
        );
        return {
          provider: "pixabay",
          providerLabel: "Pixabay",
          items: pixabayItems.map((item) => ({
            key: `pixabay-${item.kind}-${item.id}`,
            source: "pixabay",
            kind: item.kind,
            url: item.url,
            previewImageUrl: item.previewImageUrl,
            photographer: item.photographer,
            visual: pixabayMediaToSceneVisual(item),
          })),
        };
      }

      const pexelsItems = await searchPexelsForScene(
        scene,
        script.durationSeconds,
        {
          orientation,
          prefer,
          perPage: 6,
          fallbackTopic: script.topic,
          contentPresetId: activeContentPresetId,
          signal,
        },
      );
      return {
        provider: "pexels",
        providerLabel: "Pexels",
        items: pexelsItems.map((item) => ({
          key: `pexels-${item.kind}-${item.id}`,
          source: "pexels",
          kind: item.kind,
          url: item.url,
          previewImageUrl: item.previewImageUrl,
          photographer: item.photographer,
          visual: pexelsMediaToSceneVisual(item),
        })),
      };
    };

    const providers: ("pixabay" | "pexels")[] = [];
    if (pixabayConfigured) providers.push("pixabay");
    if (pexelsConfigured) providers.push("pexels");
    if (providers.length === 0) {
      return { provider: "pexels", providerLabel: "Pexels", items: [] };
    }

    let lastError: unknown = null;
    for (let i = 0; i < providers.length; i += 1) {
      try {
        const result = await searchFromProvider(providers[i]);
        if (result.items.length > 0 || i === providers.length - 1) {
          return result;
        }
      } catch (error) {
        if (signal?.aborted) {
          throw error;
        }
        lastError = error;
      }
    }
    if (lastError) {
      throw lastError;
    }
    return {
      provider: providers[0],
      providerLabel: providers[0] === "pixabay" ? "Pixabay" : "Pexels",
      items: [],
    };
  };

  const handleSearchBrollForScene = async (
    targetIndex: number,
    prefer: "auto" | "video" | "image" = "auto",
  ) => {
    const scene = draftScenes[targetIndex];
    if (!scene) {
      return;
    }
    setBrollError(null);
    setBrollFeedback(null);

    if (!activeBrollProvider) {
      setBrollError(
        "Pixabay / Pexels API Key belum diisi. Atur key opsional di header/Pengaturan, atau unggah media lokal / gunakan gradien animasi.",
      );
      return;
    }

    setBrollLoadingScene(scene.sceneNumber);
    try {
      const orientation = resolveActiveOrientation();
      const { providerLabel, items } = await searchActiveBrollCandidates(
        scene,
        orientation,
        prefer,
      );

      if (items.length === 0) {
        setBrollError(
          `Tidak ditemukan B-Roll ${providerLabel} untuk Scene ${scene.sceneNumber}. Coba ubah Arahan Visual atau unggah media lokal.`,
        );
        return;
      }

      setBrollCandidatesByScene((prev) => ({
        ...prev,
        [scene.sceneNumber]: items,
      }));
      const topVisual = items[0].visual;
      updateSceneAt(targetIndex, { media: topVisual }, true);
      setBrollFeedback(
        `B-Roll ${topVisual.kind === "video" ? "video" : "foto"} HD ${providerLabel} diterapkan ke Scene ${scene.sceneNumber} (${items.length} kandidat ditemukan).`,
      );
    } catch (error) {
      setBrollError(
        error instanceof Error
          ? error.message
          : `Gagal mencari B-Roll dari ${activeBrollProviderLabel} API.`,
      );
    } finally {
      setBrollLoadingScene(null);
    }
  };

  const handleSearchBrollAllScenes = async () => {
    setBrollError(null);
    setBrollFeedback(null);

    if (!activeBrollProvider) {
      setBrollError(
        "Pixabay / Pexels API Key belum diisi. Tambahkan Pixabay API Key gratis di menu Pengaturan atau header untuk pencarian otomatis semua scene.",
      );
      return;
    }

    const orientation = resolveActiveOrientation();
    const updatedScenes = cloneScenes(draftScenes);
    const nextCandidates: Record<number, readonly BrollCandidateItem[]> = {
      ...brollCandidatesByScene,
    };
    let successCount = 0;
    const providerLabel = activeBrollProviderLabel;

    const usedMediaUrls = new Set<string>();
    try {
      for (let i = 0; i < updatedScenes.length; i += 1) {
        const scene = updatedScenes[i];
        setBatchBrollStatus(
          `Mencari B-Roll ${providerLabel} Scene ${i + 1}/${updatedScenes.length} (${orientation})...`,
        );
        const { items } = await searchActiveBrollCandidates(
          scene,
          orientation,
          "auto",
        );
        if (items.length > 0) {
          nextCandidates[scene.sceneNumber] = items;
          // Pilih kandidat yang belum dipakai scene sebelumnya agar visual setiap adegan segar & tidak kembar!
          const freshPick =
            items.find((cand) => !usedMediaUrls.has(cand.url)) ??
            items[i % items.length];
          usedMediaUrls.add(freshPick.url);
          updatedScenes[i] = {
            ...scene,
            media: freshPick.visual,
          };
          successCount += 1;
        }
      }

      setBrollCandidatesByScene(nextCandidates);
      setDraftScenes(updatedScenes);
      try {
        orchestrator.updateProjectScriptScenes(record.projectId, updatedScenes, {
          selectedHookId,
          mediaConfig,
        });
        setIsDirty(false);
      } catch {
        setIsDirty(true);
      }

      if (successCount > 0) {
        setBrollFeedback(
          `B-Roll ${providerLabel} (${orientation}) berhasil diterapkan ke ${successCount} dari ${updatedScenes.length} scene dan disinkronkan ke TaskStore.`,
        );
      } else {
        setBrollError(
          `Tidak ada B-Roll ${providerLabel} yang cocok untuk scene proyek ini.`,
        );
      }
    } catch (error) {
      setBrollError(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat mencari B-Roll otomatis.",
      );
    } finally {
      setBatchBrollStatus(null);
    }
  };

  const handleSearchPixabayIllustrationsForScene = async (
    targetIndex: number,
    densityOverride?: AiImageDensityMode,
  ) => {
    const scene = draftScenes[targetIndex];
    if (!scene) {
      return;
    }
    setBrollError(null);
    setBrollFeedback(null);
    setIllustrationCategory("pixabay");

    if (!pixabayConfigured) {
      setBrollError(
        "Pixabay API Key belum diisi. Tambahkan Pixabay API Key gratis di menu Pengaturan untuk menggunakan kategori Ilustrasi Pixabay.",
      );
      return;
    }

    setBrollLoadingScene(scene.sceneNumber);
    try {
      const orientation = resolveActiveOrientation();
      const activeContentPresetId =
        script.contentPresetId ?? record.context?.brief.contentPresetId;
      const pixabayItems = await searchPixabayForScene(
        scene,
        script.durationSeconds,
        {
          orientation,
          prefer: "illustration",
          perPage: 8,
          fallbackTopic: script.topic,
          contentPresetId: activeContentPresetId,
        },
      );

      if (pixabayItems.length === 0) {
        setBrollError(
          `Tidak ditemukan Ilustrasi Pixabay untuk Scene ${scene.sceneNumber}. Coba ubah Arahan Visual atau beralih ke kategori Gambar AI.`,
        );
        return;
      }

      const candidateItems: BrollCandidateItem[] = pixabayItems.map((item) => ({
        key: `pixabay-illus-${item.id}`,
        source: "pixabay",
        kind: item.kind,
        url: item.url,
        previewImageUrl: item.previewImageUrl,
        photographer: item.photographer,
        visual: pixabayMediaToSceneVisual(item),
      }));
      setBrollCandidatesByScene((prev) => ({
        ...prev,
        [scene.sceneNumber]: candidateItems,
      }));

      const targetCount = resolveTargetBeatsForScene(
        scene,
        densityOverride ?? aiImageDensity,
      );
      const beatCaptions = splitNarrationIntoVisualBeats(
        scene.narration,
        targetCount,
      );
      const pickedSequence: SceneVisualMedia[] = candidateItems
        .slice(0, Math.min(targetCount, candidateItems.length))
        .map((cand, idx) => ({
          ...cand.visual,
          ...(targetCount > 1 && beatCaptions[idx]
            ? { beatCaption: beatCaptions[idx].slice(0, 85) }
            : {}),
        }));

      updateSceneAt(
        targetIndex,
        {
          media: pickedSequence[0],
          mediaSequence: pickedSequence.length > 1 ? pickedSequence : undefined,
        },
        true,
      );
      setBrollFeedback(
        `${pickedSequence.length} panel Ilustrasi Pixabay diterapkan ke Scene ${scene.sceneNumber} (${candidateItems.length} kandidat ditemukan).`,
      );
    } catch (error) {
      setBrollError(
        error instanceof Error
          ? error.message
          : "Gagal mencari Ilustrasi dari Pixabay API.",
      );
    } finally {
      setBrollLoadingScene(null);
    }
  };

  const handleSearchPixabayVideosForScene = async (sceneIndex: number) => {
    const scene = draftScenes[sceneIndex];
    if (!scene) return;
    setBrollError(null);
    setBrollFeedback(null);
    setIllustrationCategory("pixabay_video");

    if (!pixabayConfigured) {
      setBrollError(
        "Pixabay API Key belum diisi. Tambahkan Pixabay API Key gratis di menu Pengaturan untuk menggunakan Video Pixabay.",
      );
      return;
    }

    setBrollLoadingScene(scene.sceneNumber);
    try {
      const orientation = resolveActiveOrientation();
      const activeContentPresetId =
        script.contentPresetId ?? record.context?.brief.contentPresetId;
      const pixabayItems = await searchPixabayForScene(
        scene,
        script.durationSeconds,
        {
          orientation,
          prefer: "video",
          perPage: 10,
          fallbackTopic: script.topic,
          contentPresetId: activeContentPresetId,
        },
      );
      if (pixabayItems.length === 0) {
        setBrollError(
          `Tidak ditemukan Video Pixabay untuk Scene ${scene.sceneNumber}. Coba ubah Arahan Visual atau pilih Ilustrasi Pixabay / Gambar AI.`,
        );
        return;
      }

      const candidateItems: BrollCandidateItem[] = pixabayItems.map((item) => ({
        key: `pixabay-vid-${item.id}`,
        source: "pixabay",
        kind: item.kind,
        url: item.url,
        previewImageUrl: item.previewImageUrl,
        photographer: item.photographer,
        visual: pixabayMediaToSceneVisual(item),
      }));

      setBrollCandidatesByScene((prev) => ({
        ...prev,
        [scene.sceneNumber]: candidateItems,
      }));

      const targetCount = resolveTargetBeatsForScene(scene, aiImageDensity);
      const beatCaptions = splitNarrationIntoVisualBeats(
        scene.narration,
        targetCount,
      );
      const pickedSequence: SceneVisualMedia[] = candidateItems
        .slice(0, Math.min(targetCount, candidateItems.length))
        .map((cand, idx) => ({
          ...cand.visual,
          ...(targetCount > 1 && beatCaptions[idx]
            ? { beatCaption: beatCaptions[idx].slice(0, 85) }
            : {}),
        }));

      const nextScenes = draftScenes.map((s, idx) =>
        idx === sceneIndex
          ? {
              ...s,
              media: pickedSequence[0],
              mediaSequence:
                pickedSequence.length > 1 ? pickedSequence : undefined,
            }
          : s,
      );
      const nextMediaConfig: WorkspaceMediaConfig = {
        ...mediaConfig,
        cinematic: {
          ...normalizeCinematicConfig(mediaConfig.cinematic),
          visualStyle: "pexels_broll",
          editingStyle: "clean_viral",
          puppetPreset: "none",
        },
      };
      setMediaConfig(nextMediaConfig);
      setDraftScenes(nextScenes);
      try {
        orchestrator.updateProjectScriptScenes(record.projectId, nextScenes, {
          selectedHookId,
          mediaConfig: nextMediaConfig,
        });
        setIsDirty(false);
      } catch {
        setIsDirty(true);
      }
      setBrollFeedback(
        `${pickedSequence.length} klip Video Pixabay HD diterapkan ke Scene ${scene.sceneNumber} (${candidateItems.length} kandidat relevan).`,
      );
    } catch (error) {
      setBrollError(
        error instanceof Error
          ? error.message
          : "Gagal mencari Video Pixabay untuk scene ini.",
      );
    } finally {
      setBrollLoadingScene(null);
    }
  };

  const handleSearchPixabayVideosAllScenes = async (
    densityOverride?: AiImageDensityMode,
  ) => {
    setBrollError(null);
    setBrollFeedback(null);
    setIllustrationCategory("pixabay_video");

    const resolvedDensity = densityOverride ?? aiImageDensity;
    if (densityOverride && densityOverride !== aiImageDensity) {
      setAiImageDensity(densityOverride);
    }

    if (!pixabayConfigured) {
      setBrollError(
        "Pixabay API Key belum diisi. Tambahkan Pixabay API Key gratis di menu Pengaturan untuk mengisi Video Pixabay semua scene.",
      );
      return;
    }

    const orientation = resolveActiveOrientation();
    const activeContentPresetId =
      script.contentPresetId ?? record.context?.brief.contentPresetId;
    const baseScenes = cloneScenes(draftScenes);
    const updatedScenes: ScriptScene[] = [];
    const nextCandidates: Record<number, readonly BrollCandidateItem[]> = {
      ...brollCandidatesByScene,
    };
    const usedMediaUrls = new Set<string>();
    let filledScenesCount = 0;
    let totalClipsFilled = 0;

    try {
      for (let i = 0; i < baseScenes.length; i += 1) {
        const scene = baseScenes[i];
        setBatchBrollStatus(
          `Mencari Video Pixabay HD Scene ${i + 1}/${baseScenes.length}...`,
        );
        const pixabayItems = await searchPixabayForScene(
          scene,
          script.durationSeconds,
          {
            orientation,
            prefer: "video",
            perPage: 10,
            fallbackTopic: script.topic,
            contentPresetId: activeContentPresetId,
          },
        );
        if (pixabayItems.length > 0) {
          const candidateItems: BrollCandidateItem[] = pixabayItems.map(
            (item) => ({
              key: `pixabay-vid-${item.id}`,
              source: "pixabay",
              kind: item.kind,
              url: item.url,
              previewImageUrl: item.previewImageUrl,
              photographer: item.photographer,
              visual: pixabayMediaToSceneVisual(item),
            }),
          );
          nextCandidates[scene.sceneNumber] = candidateItems;

          const targetCount = resolveTargetBeatsForScene(scene, resolvedDensity);
          const beatCaptions = splitNarrationIntoVisualBeats(
            scene.narration,
            targetCount,
          );
          const freshPool = candidateItems.filter(
            (cand) => !usedMediaUrls.has(cand.url),
          );
          const sourcePool =
            freshPool.length >= targetCount ? freshPool : candidateItems;
          const sceneSeq: SceneVisualMedia[] = [];
          for (let b = 0; b < Math.min(targetCount, sourcePool.length); b += 1) {
            const pick = sourcePool[b];
            usedMediaUrls.add(pick.url);
            sceneSeq.push({
              ...pick.visual,
              ...(targetCount > 1 && beatCaptions[b]
                ? { beatCaption: beatCaptions[b].slice(0, 85) }
                : {}),
            });
          }
          if (sceneSeq.length > 0) {
            updatedScenes.push({
              ...scene,
              media: sceneSeq[0],
              mediaSequence: sceneSeq.length > 1 ? sceneSeq : undefined,
            });
            filledScenesCount += 1;
            totalClipsFilled += sceneSeq.length;
            continue;
          }
        }
        updatedScenes.push(scene);
      }

      const nextMediaConfig: WorkspaceMediaConfig = {
        ...mediaConfig,
        cinematic: {
          ...normalizeCinematicConfig(mediaConfig.cinematic),
          visualStyle: "pexels_broll",
          editingStyle: "clean_viral",
          puppetPreset: "none",
          brandMascot: {
            ...normalizeBrandMascotConfig(mediaConfig.cinematic?.brandMascot),
            viralLetterboxFrame: false,
          },
        },
      };
      setMediaConfig(nextMediaConfig);
      setBrollCandidatesByScene(nextCandidates);
      setDraftScenes(updatedScenes);
      try {
        orchestrator.updateProjectScriptScenes(record.projectId, updatedScenes, {
          selectedHookId,
          mediaConfig: nextMediaConfig,
        });
        setIsDirty(false);
      } catch {
        setIsDirty(true);
      }

      if (filledScenesCount > 0) {
        setBrollFeedback(
          `${totalClipsFilled} klip Video Pixabay HD relevan berhasil diterapkan ke ${filledScenesCount}/${updatedScenes.length} scene.`,
        );
      } else {
        setBrollError(
          "Tidak ada Video Pixabay yang cocok. Coba periksa Pixabay API Key atau beralih ke Ilustrasi Pixabay / Gambar AI.",
        );
      }
    } catch (error) {
      setBrollError(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat mencari Video Pixabay.",
      );
    } finally {
      setBatchBrollStatus(null);
    }
  };

  const handleSearchPixabayIllustrationsAllScenes = async (
    densityOverride?: AiImageDensityMode,
  ) => {
    setBrollError(null);
    setBrollFeedback(null);
    setIllustrationCategory("pixabay");

    const resolvedDensity = densityOverride ?? aiImageDensity;
    if (densityOverride && densityOverride !== aiImageDensity) {
      setAiImageDensity(densityOverride);
    }

    if (!pixabayConfigured) {
      setBrollError(
        "Pixabay API Key belum diisi. Tambahkan Pixabay API Key gratis di menu Pengaturan untuk mengisi Ilustrasi Pixabay semua scene.",
      );
      return;
    }

    const orientation = resolveActiveOrientation();
    const activeContentPresetId =
      script.contentPresetId ?? record.context?.brief.contentPresetId;
    const baseScenes = cloneScenes(draftScenes);
    const updatedScenes: ScriptScene[] = [];
    const nextCandidates: Record<number, readonly BrollCandidateItem[]> = {
      ...brollCandidatesByScene,
    };
    const usedMediaUrls = new Set<string>();
    let filledScenesCount = 0;
    let totalPanelsFilled = 0;

    try {
      for (let i = 0; i < baseScenes.length; i += 1) {
        const scene = baseScenes[i];
        setBatchBrollStatus(
          `Mencari Ilustrasi Pixabay Scene ${i + 1}/${baseScenes.length}...`,
        );
        const pixabayItems = await searchPixabayForScene(
          scene,
          script.durationSeconds,
          {
            orientation,
            prefer: "illustration",
            perPage: 10,
            fallbackTopic: script.topic,
            contentPresetId: activeContentPresetId,
          },
        );
        if (pixabayItems.length > 0) {
          const candidateItems: BrollCandidateItem[] = pixabayItems.map(
            (item) => ({
              key: `pixabay-illus-${item.id}`,
              source: "pixabay",
              kind: item.kind,
              url: item.url,
              previewImageUrl: item.previewImageUrl,
              photographer: item.photographer,
              visual: pixabayMediaToSceneVisual(item),
            }),
          );
          nextCandidates[scene.sceneNumber] = candidateItems;

          const targetCount = resolveTargetBeatsForScene(scene, resolvedDensity);
          const beatCaptions = splitNarrationIntoVisualBeats(
            scene.narration,
            targetCount,
          );
          const freshPool = candidateItems.filter(
            (cand) => !usedMediaUrls.has(cand.url),
          );
          const sourcePool =
            freshPool.length >= targetCount ? freshPool : candidateItems;
          const sceneSeq: SceneVisualMedia[] = [];
          for (let b = 0; b < Math.min(targetCount, sourcePool.length); b += 1) {
            const pick = sourcePool[b];
            usedMediaUrls.add(pick.url);
            sceneSeq.push({
              ...pick.visual,
              ...(targetCount > 1 && beatCaptions[b]
                ? { beatCaption: beatCaptions[b].slice(0, 85) }
                : {}),
            });
          }
          if (sceneSeq.length > 0) {
            updatedScenes.push({
              ...scene,
              media: sceneSeq[0],
              mediaSequence: sceneSeq.length > 1 ? sceneSeq : undefined,
            });
            filledScenesCount += 1;
            totalPanelsFilled += sceneSeq.length;
            continue;
          }
        }
        updatedScenes.push(scene);
      }

      setBrollCandidatesByScene(nextCandidates);
      setDraftScenes(updatedScenes);
      try {
        orchestrator.updateProjectScriptScenes(record.projectId, updatedScenes, {
          selectedHookId,
          mediaConfig,
        });
        setIsDirty(false);
      } catch {
        setIsDirty(true);
      }

      if (filledScenesCount > 0) {
        setBrollFeedback(
          `${totalPanelsFilled} panel Ilustrasi Pixabay berhasil diterapkan ke ${filledScenesCount}/${updatedScenes.length} scene.`,
        );
      } else {
        setBrollError(
          "Tidak ada Ilustrasi Pixabay yang cocok untuk scene proyek ini. Coba beralih ke kategori Gambar AI.",
        );
      }
    } catch (error) {
      setBrollError(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat mencari Ilustrasi Pixabay.",
      );
    } finally {
      setBatchBrollStatus(null);
    }
  };

  const handleLocalFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !currentScene) {
      return;
    }

    const isVideo = file.type.startsWith("video/");
    const isImage = file.type.startsWith("image/");
    if (!isVideo && !isImage) {
      setBrollError(
        "Format file tidak didukung. Pilih file gambar (JPG/PNG/WebP) atau video (MP4/WebM).",
      );
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    uploadedBlobUrlsRef.current.add(objectUrl);

    const localMedia: SceneVisualMedia = {
      kind: isVideo ? "video" : "image",
      source: "upload",
      url: objectUrl,
      fileName: file.name,
      orientation: mediaConfig.aspectRatio === "16:9" ? "landscape" : "portrait",
    };

    setBrollError(null);
    setBrollFeedback(
      `Media lokal "${file.name}" diterapkan ke Scene ${currentScene.sceneNumber} (aktif selama sesi ini).`,
    );
    updateSceneAt(safeIndex, { media: localMedia }, false);
  };

  const handleSelectGradientPreset = (presetId: string) => {
    setBrollError(null);
    updateSceneAt(
      safeIndex,
      {
        media: {
          kind: "gradient",
          source: "gradient",
          gradientPresetId: presetId,
        },
      },
      true,
    );
  };

  const handleClearSceneMedia = () => {
    setBrollError(null);
    updateSceneAt(safeIndex, { media: undefined, mediaSequence: undefined }, true);
    setBrollFeedback(
      `Scene ${currentScene?.sceneNumber ?? ""} dikembalikan ke latar gradien animasi.`,
    );
  };

  const handleSpeakScene = (scene: ScriptScene) => {
    if (speakingSceneNumber === scene.sceneNumber) {
      stopSpeaking();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.currentTime = 0;
      }
      setSpeakingSceneNumber(null);
      return;
    }

    persistActiveVoicePreferences();
    const sceneEmotion = resolveSceneVoiceEmotion(scene, script.tone);

    const sceneAudio = sceneAudioMap[scene.sceneNumber];
    if (sceneAudio && typeof Audio !== "undefined") {
      stopSpeaking();
      if (!previewAudioRef.current) {
        previewAudioRef.current = new Audio();
      }
      const audioEl = previewAudioRef.current;
      audioEl.pause();
      audioEl.src = sceneAudio.objectUrl;
      audioEl.playbackRate = sceneAudio.preserveNaturalRate
        ? 1.0
        : Math.max(
            0.5,
            Math.min(2.0, mediaConfig.ttsRate / sceneAudio.bakedRate),
          );
      audioEl.onended = () => setSpeakingSceneNumber(null);
      audioEl.onerror = () => setSpeakingSceneNumber(null);
      setSpeakingSceneNumber(scene.sceneNumber);
      void audioEl.play().catch(() => setSpeakingSceneNumber(null));
      return;
    }

    speakText(scene.narration, {
      rate: mediaConfig.ttsRate,
      voiceURI: mediaConfig.ttsVoiceURI,
      preferredGender: activeVoiceGender,
      emotion: sceneEmotion,
      voiceDirection: resolveEffectiveVoiceDirection(scene.voiceDirection),
      onStart: () => setSpeakingSceneNumber(scene.sceneNumber),
      onEnd: () => setSpeakingSceneNumber(null),
      onError: () => setSpeakingSceneNumber(null),
    });
  };

  const cleanupRecordingHandles = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (recordingStreamRef.current) {
      for (const track of recordingStreamRef.current.getTracks()) {
        track.stop();
      }
      recordingStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  const handleToggleRecordMicForScene = async (sceneNumber: number) => {
    setAudioError(null);
    setAudioFeedback(null);

    if (recordingSceneNumber === sceneNumber) {
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        recorder.stop();
      } else {
        cleanupRecordingHandles();
        setRecordingSceneNumber(null);
        setRecordingElapsedSec(0);
      }
      return;
    }

    if (
      recordingSceneNumber !== null &&
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function" ||
      typeof MediaRecorder === "undefined"
    ) {
      setAudioError(
        "Browser ini belum mendukung perekaman mikrofon (MediaRecorder API). Gunakan Upload Audio (.mp3/.wav) sebagai alternatif.",
      );
      return;
    }

    stopSpeaking();
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setSpeakingSceneNumber(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = pickSupportedAudioRecordingMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recordingStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recordingChunksRef.current = [];
      recordingStartedAtRef.current = Date.now();
      setRecordingSceneNumber(sceneNumber);
      setRecordingElapsedSec(0);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordingChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        cleanupRecordingHandles();
        setRecordingSceneNumber(null);
        setRecordingElapsedSec(0);
        setAudioError(
          `Perekaman mikrofon untuk Scene ${sceneNumber} mengalami gangguan.`,
        );
      };

      recorder.onstop = () => {
        const elapsedSec = Math.max(
          1,
          Math.round((Date.now() - recordingStartedAtRef.current) / 1000),
        );
        const finalMime =
          recorder.mimeType || preferredMime || "audio/webm";
        const recordedBlob = new Blob(recordingChunksRef.current, {
          type: finalMime,
        });
        recordingChunksRef.current = [];
        cleanupRecordingHandles();
        setRecordingSceneNumber(null);
        setRecordingElapsedSec(0);

        if (recordedBlob.size === 0) {
          setAudioError(
            `Rekaman suara Scene ${sceneNumber} kosong (0 byte). Pastikan mikrofon aktif lalu coba lagi.`,
          );
          return;
        }

        const ext = extensionForAudioMime(finalMime);
        const savedRecording = humanVoiceAudioStore.setForScene({
          projectId: record.projectId,
          sceneNumber,
          source: "recording",
          fileName: `rekaman-scene-${sceneNumber}.${ext}`,
          blob: recordedBlob,
          durationSeconds: elapsedSec,
        });
        void measureAudioBlobDuration(recordedBlob, savedRecording.objectUrl).then(
          (measuredSec) => {
            if (measuredSec !== null && measuredSec > 0) {
              humanVoiceAudioStore.updateDurationForScene(
                record.projectId,
                sceneNumber,
                measuredSec,
              );
            }
          },
        );
        setAudioFeedback(
          `Rekaman suara sendiri Scene ${sceneNumber} (${formatTimecode(elapsedSec)}) tersimpan di sesi & otomatis dipakai saat preview serta ekspor .webm.`,
        );
      };

      recorder.start(250);
      recordingTimerRef.current = setInterval(() => {
        setRecordingElapsedSec(
          Math.floor((Date.now() - recordingStartedAtRef.current) / 1000),
        );
      }, 250);
    } catch (error) {
      cleanupRecordingHandles();
      setRecordingSceneNumber(null);
      setRecordingElapsedSec(0);
      const isDenied =
        error instanceof Error &&
        (error.name === "NotAllowedError" ||
          error.name === "PermissionDeniedError");
      setAudioError(
        isDenied
          ? "Izin mikrofon ditolak browser. Aktifkan izin mikrofon di address bar atau gunakan tombol Upload Audio (.mp3/.wav)."
          : error instanceof Error
            ? `Gagal mengakses mikrofon: ${error.message}`
            : "Tidak dapat mengakses mikrofon perangkat Anda.",
      );
    }
  };

  const handleTriggerAudioUploadForScene = (sceneNumber: number) => {
    pendingAudioUploadSceneRef.current = sceneNumber;
    audioUploadInputRef.current?.click();
  };

  const handleAudioFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    const targetSceneNumber =
      pendingAudioUploadSceneRef.current ?? currentScene?.sceneNumber ?? null;
    pendingAudioUploadSceneRef.current = null;
    if (!file || targetSceneNumber === null) {
      return;
    }

    const isAudio =
      file.type.startsWith("audio/") ||
      /\.(mp3|wav|m4a|ogg|webm)$/i.test(file.name);
    if (!isAudio) {
      setAudioError(
        "Format audio tidak didukung. Unggah berkas suara .mp3 atau .wav.",
      );
      return;
    }

    setAudioError(null);
    const savedUpload = humanVoiceAudioStore.setForScene({
      projectId: record.projectId,
      sceneNumber: targetSceneNumber,
      source: "upload",
      fileName: file.name,
      blob: file,
    });
    void measureAudioBlobDuration(file, savedUpload.objectUrl).then(
      (measuredSec) => {
        if (measuredSec !== null && measuredSec > 0) {
          humanVoiceAudioStore.updateDurationForScene(
            record.projectId,
            targetSceneNumber,
            measuredSec,
          );
        }
      },
    );
    setAudioFeedback(
      `Audio lokal "${file.name}" diterapkan ke Scene ${targetSceneNumber} & otomatis tercampur ke preview serta ekspor .webm.`,
    );
  };

  const handleRemoveHumanVoice = (sceneNumber: number) => {
    if (speakingSceneNumber === sceneNumber && previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
      setSpeakingSceneNumber(null);
    }
    const removed = humanVoiceAudioStore.removeForScene(
      record.projectId,
      sceneNumber,
    );
    if (removed) {
      setAudioError(null);
      setAudioFeedback(
        `Suara manusia Scene ${sceneNumber} dihapus. Scene kembali menggunakan mesin suara ${activeEngineLabel}.`,
      );
    }
  };

  const handleGenerateVoiceForScene = async (
    targetIndex: number,
    forceRegenerate = false,
  ) => {
    const scene = draftScenes[targetIndex];
    if (!scene) {
      return;
    }
    setAudioError(null);
    setAudioFeedback(null);
    setAudioNotice(null);
    persistActiveVoicePreferences();

    if (activeVoiceEngine === "web_speech") {
      setAudioFeedback(
        "Mode Web Speech berjalan langsung di browser tanpa generate berkas (emosi & arahan suara tetap diterapkan). Pilih Gemini AI Voice, Edge Neural TTS, atau ElevenLabs agar audio ikut terekam ke .webm.",
      );
      return;
    }

    const safeResolution = resolveSafeVoiceEngine(activeVoiceEngine, {
      hasGeminiKey: geminiConfigured,
      hasElevenLabsKey: elevenLabsConfigured,
    });
    const effectiveEngine = safeResolution.engine;
    const fallbackNote = safeResolution.didFallback
      ? ` (${safeResolution.fallbackReason ?? "fallback aman ke Edge Neural TTS"})`
      : "";

    // Jika user secara eksplisit generate suara AI pada scene tertentu, lepas override suara manusia scene itu.
    if (humanVoiceMap[scene.sceneNumber]) {
      humanVoiceAudioStore.removeForScene(record.projectId, scene.sceneNumber);
    }

    const sceneEmotion = resolveSceneVoiceEmotion(scene, script.tone);
    const sceneEmotionMeta = getVoiceEmotionMeta(sceneEmotion);
    const directionNote = scene.voiceDirection?.trim()
      ? " · + Arahan Suara"
      : "";

    setGeneratingAudioScene(scene.sceneNumber);
    try {
      if (effectiveEngine === "gemini_tts") {
        const voiceLabel = getGeminiTtsVoiceLabel(activeGeminiVoice);
        try {
          const { asset, fromCache } = await generateSceneAudioWithGemini(
            scene.narration,
            {
              projectId: record.projectId,
              sceneNumber: scene.sceneNumber,
              voiceName: activeGeminiVoice,
              tone: script.tone,
              emotion: sceneEmotion,
              voiceDirection: resolveEffectiveVoiceDirection(scene.voiceDirection),
              forceRegenerate,
              rateLimitRetries: GEMINI_TTS_RATE_LIMIT_RETRIES,
              rateLimitBackoffMs: GEMINI_TTS_RATE_LIMIT_BACKOFF_MS,
            },
          );
          setAudioFeedback(
            fromCache
              ? `Suara Gemini AI Scene ${scene.sceneNumber} (${voiceLabel} · ${sceneEmotionMeta.shortLabel}${directionNote}) dimuat dari cache sesi.`
              : `Suara Gemini AI Scene ${scene.sceneNumber} (${voiceLabel} · ${asset.modelUsed} · emosi ${sceneEmotionMeta.label}${directionNote}) siap diputar & dirender ke .webm.`,
          );
        } catch (geminiError) {
          if (!isGeminiTtsRateLimitError(geminiError)) {
            throw geminiError;
          }
          // Auto-fallback cerdas ke Edge Neural TTS (/api/tts) agar scene tetap memiliki audio natural untuk .webm.
          geminiTtsAudioCacheStore.removeForScene(
            record.projectId,
            scene.sceneNumber,
          );
          const fallbackEdgeVoice = mapGeminiVoiceToNeuralVoice(
            activeGeminiVoice,
            activeNeuralVoice,
          );
          const edgeVoiceLabel = getNeuralVoiceLabel(fallbackEdgeVoice);
          await generateSceneNeuralAudio(scene.narration, {
            projectId: record.projectId,
            sceneNumber: scene.sceneNumber,
            sceneId: `scene_${scene.sceneNumber}`,
            voice: fallbackEdgeVoice,
            rate: mediaConfig.ttsRate,
            emotion: sceneEmotion,
            voiceDirection: resolveEffectiveVoiceDirection(scene.voiceDirection),
            forceRegenerate,
            fallbackFromGeminiVoice: activeGeminiVoice,
          });
          setAudioFeedback(
            `Suara Scene ${scene.sceneNumber} (${edgeVoiceLabel} · emosi ${sceneEmotionMeta.label}${directionNote}) siap diputar & dirender ke .webm melalui Edge Neural TTS.`,
          );
          setAudioNotice(
            `Rate limit / kuota Gemini TTS tercapai pada Scene ${scene.sceneNumber} — otomatis dilanjutkan dengan Edge Neural TTS (/api/tts) memakai emosi & arahan yang sama agar audio tetap terekam ke .webm.`,
          );
        }
      } else if (effectiveEngine === "elevenlabs") {
        const voiceLabel = getElevenLabsVoiceName(activeElevenLabsVoice);
        const { fromCache } = await generateSceneAudioWithElevenLabs(
          scene.narration,
          {
            projectId: record.projectId,
            sceneNumber: scene.sceneNumber,
            voiceId: activeElevenLabsVoice,
            modelId: activeElevenLabsModel,
            emotion: sceneEmotion,
            voiceDirection: resolveEffectiveVoiceDirection(scene.voiceDirection),
            forceRegenerate,
          },
        );
        setAudioFeedback(
          fromCache
            ? `Suara ElevenLabs Scene ${scene.sceneNumber} (${voiceLabel} · ${sceneEmotionMeta.shortLabel}${directionNote}) dimuat dari cache sesi.`
            : `Suara ElevenLabs Scene ${scene.sceneNumber} (${voiceLabel} · emosi ${sceneEmotionMeta.label}${directionNote}) siap diputar & dirender ke .webm.`,
        );
      } else {
        const voiceLabel = getNeuralVoiceLabel(activeNeuralVoice);
        const { fromCache } = await generateSceneNeuralAudio(scene.narration, {
          projectId: record.projectId,
          sceneNumber: scene.sceneNumber,
          sceneId: `scene_${scene.sceneNumber}`,
          voice: activeNeuralVoice,
          rate: mediaConfig.ttsRate,
          emotion: sceneEmotion,
          voiceDirection: resolveEffectiveVoiceDirection(scene.voiceDirection),
          forceRegenerate,
        });
        setAudioFeedback(
          fromCache
            ? `Suara Edge Neural Scene ${scene.sceneNumber} (${voiceLabel} · ${sceneEmotionMeta.shortLabel}${directionNote}) dimuat dari cache sesi${fallbackNote}.`
            : `Suara Edge Neural Scene ${scene.sceneNumber} (${voiceLabel} · emosi ${sceneEmotionMeta.label}${directionNote} · ${mediaConfig.ttsRate.toFixed(1)}x) siap diputar & dirender ke .webm${fallbackNote}.`,
        );
      }
    } catch (error) {
      setAudioError(
        error instanceof Error
          ? `${error.message} Anda tetap dapat memutar narasi memakai fallback Web Speech API.`
          : "Gagal menghasilkan suara AI — fallback Web Speech API tetap aktif.",
      );
    } finally {
      setGeneratingAudioScene(null);
    }
  };

  const handleGenerateVoiceAllScenes = async () => {
    setAudioError(null);
    setAudioFeedback(null);
    setAudioNotice(null);
    persistActiveVoicePreferences();

    if (activeVoiceEngine === "web_speech") {
      setAudioFeedback(
        "Mode Web Speech berjalan langsung saat preview (dengan penyesuaian emosi & arahan suara). Pilih Gemini AI Voice, Edge Neural TTS, atau ElevenLabs untuk men-generate audio seluruh scene.",
      );
      return;
    }

    const safeResolution = resolveSafeVoiceEngine(activeVoiceEngine, {
      hasGeminiKey: geminiConfigured,
      hasElevenLabsKey: elevenLabsConfigured,
    });
    const effectiveEngine = safeResolution.engine;
    const effectiveEngineLabel = getVoiceEngineLabel(effectiveEngine);
    const fallbackNote = safeResolution.didFallback
      ? ` — ${safeResolution.fallbackReason ?? "otomatis fallback ke Edge Neural TTS"}`
      : "";

    batchAudioAbortRef.current?.abort();
    const controller = new AbortController();
    batchAudioAbortRef.current = controller;

    let generatedCount = 0;
    let cachedCount = 0;
    let preservedHumanCount = 0;

    try {
      if (effectiveEngine === "gemini_tts") {
        const skipSceneNumbers = new Set<number>(
          Object.keys(humanVoiceMap).map((key) => Number(key)),
        );
        const fallbackEdgeVoice = mapGeminiVoiceToNeuralVoice(
          activeGeminiVoice,
          activeNeuralVoice,
        );
        const batchResult = await generateBatchSceneAudioWithGeminiFallback(
          draftScenes.map((scene) => ({
            sceneNumber: scene.sceneNumber,
            narration: scene.narration,
            emotion: resolveSceneVoiceEmotion(scene, script.tone),
            voiceDirection: resolveEffectiveVoiceDirection(scene.voiceDirection),
          })),
          {
            projectId: record.projectId,
            voiceName: activeGeminiVoice,
            tone: script.tone,
            edgeVoice: fallbackEdgeVoice,
            edgeRate: mediaConfig.ttsRate,
            skipSceneNumbers,
            batchDelayMs: GEMINI_TTS_BATCH_DELAY_MS,
            rateLimitRetries: GEMINI_TTS_RATE_LIMIT_RETRIES,
            rateLimitBackoffMs: GEMINI_TTS_RATE_LIMIT_BACKOFF_MS,
            signal: controller.signal,
            onProgress: (event) => {
              const emotionMeta = getVoiceEmotionMeta(event.emotion);
              const pos = `${event.sceneIndex + 1}/${event.totalScenes}`;
              if (event.stage === "throttle_wait") {
                const waitSec = Math.max(
                  1,
                  Math.round(
                    (event.delayMs ?? GEMINI_TTS_BATCH_DELAY_MS) / 1000,
                  ),
                );
                setBatchAudioStatus(
                  `Jeda aman antrean Gemini TTS (${waitSec}d) sebelum Scene ${pos}...`,
                );
              } else if (event.stage === "retrying_rate_limit") {
                const waitSec = Math.max(
                  1,
                  Math.round(
                    (event.delayMs ?? GEMINI_TTS_RATE_LIMIT_BACKOFF_MS) / 1000,
                  ),
                );
                setBatchAudioStatus(
                  `Rate limit Gemini TTS (HTTP 429) pada Scene ${pos} — menunggu ${waitSec}d lalu retry ${event.attempt ?? 1}/${event.maxRetries ?? 1}...`,
                );
              } else if (event.stage === "fallback_edge") {
                setBatchAudioStatus(
                  `Kuota Gemini TTS terbatas — melanjutkan Scene ${pos} otomatis via Edge Neural TTS (${emotionMeta.shortLabel})...`,
                );
              } else {
                setBatchAudioStatus(
                  `Menghasilkan ${effectiveEngineLabel} Scene ${pos} (${emotionMeta.shortLabel})...`,
                );
              }
            },
          },
        );

        const humanNote =
          batchResult.preservedCount > 0
            ? `, ${batchResult.preservedCount} scene suara sendiri dipertahankan`
            : "";

        if (batchResult.didFallbackToEdge) {
          const geminiTotal =
            batchResult.geminiGeneratedCount + batchResult.geminiCachedCount;
          const edgeTotal =
            batchResult.edgeFallbackCount + batchResult.edgeFallbackCachedCount;
          const edgeVoiceLabel = getNeuralVoiceLabel(batchResult.edgeVoiceUsed);
          const triggerScene =
            batchResult.fallbackTriggeredAtScene ??
            batchResult.edgeFallbackScenes[0] ??
            1;
          setAudioFeedback(
            `Audio natural siap untuk ${draftScenes.length}/${draftScenes.length} scene (${geminiTotal} Gemini AI Voice, ${edgeTotal} Edge Neural TTS${humanNote}). Seluruh narasi sinkron di preview & ikut terekam ke ekspor .webm.`,
          );
          setAudioNotice(
            `Sebagian scene otomatis dilanjutkan dengan Edge Neural TTS (${edgeVoiceLabel}) mulai Scene ${triggerScene} (${edgeTotal}/${draftScenes.length} scene) dengan emosi & arahan suara yang sama karena kuota / rate limit Gemini TTS tercapai.`,
          );
        } else {
          setAudioFeedback(
            `${effectiveEngineLabel} siap untuk ${draftScenes.length} scene (${batchResult.geminiGeneratedCount} baru, ${batchResult.geminiCachedCount} dari cache sesi${humanNote})${fallbackNote}. Audio otomatis sinkron di preview & terekam ke .webm.`,
          );
        }
        return;
      }

      if (effectiveEngine === "edge_neural") {
        const skipSceneNumbers = new Set<number>(
          Object.keys(humanVoiceMap).map((key) => Number(key)),
        );
        const batchResult = await generateBatchSceneNeuralAudio(
          draftScenes.map((scene) => ({
            sceneNumber: scene.sceneNumber,
            sceneId: `scene_${scene.sceneNumber}`,
            narration: scene.narration,
            emotion: resolveSceneVoiceEmotion(scene, script.tone),
            voiceDirection: resolveEffectiveVoiceDirection(scene.voiceDirection),
          })),
          {
            projectId: record.projectId,
            voice: activeNeuralVoice,
            rate: mediaConfig.ttsRate,
            skipSceneNumbers,
            batchDelayMs: NEURAL_TTS_BATCH_DELAY_MS,
            maxRetries: NEURAL_TTS_RETRY_COUNT,
            retryDelayMs: NEURAL_TTS_RETRY_DELAY_MS,
            signal: controller.signal,
            onProgress: (event) => {
              const emotionMeta = getVoiceEmotionMeta(
                event.emotion ?? "conversational",
              );
              const pos = `${event.sceneIndex + 1}/${event.totalScenes}`;
              if (event.stage === "throttle_wait") {
                setBatchAudioStatus(
                  `Jeda ringan ${effectiveEngineLabel} (${event.delayMs ?? NEURAL_TTS_BATCH_DELAY_MS} ms) sebelum Scene ${pos}...`,
                );
              } else if (event.stage === "retrying") {
                const reasonLabel =
                  event.retryReason === "timeout" ? "timeout" : "error server";
                setBatchAudioStatus(
                  `Scene ${pos} mengalami ${reasonLabel} — mencoba ulang (${event.attempt ?? 1}/${event.maxRetries ?? NEURAL_TTS_RETRY_COUNT})...`,
                );
              } else {
                setBatchAudioStatus(
                  `Menghasilkan ${effectiveEngineLabel} Scene ${pos} (${emotionMeta.shortLabel})...`,
                );
              }
            },
          },
        );

        const humanNote =
          batchResult.preservedCount > 0
            ? `, ${batchResult.preservedCount} scene suara sendiri dipertahankan`
            : "";
        const readyTotal =
          batchResult.generatedCount +
          batchResult.cachedCount +
          batchResult.preservedCount;

        if (batchResult.failedCount > 0) {
          const failedList = batchResult.failedScenes
            .map((item) => `Scene ${item.sceneNumber}`)
            .join(", ");
          const firstReason = batchResult.failedScenes[0]?.error.message;
          if (readyTotal > 0) {
            setAudioFeedback(
              `${effectiveEngineLabel} selesai untuk ${readyTotal}/${draftScenes.length} scene (${batchResult.generatedCount} baru, ${batchResult.cachedCount} dari cache sesi${humanNote})${fallbackNote}. Audio yang berhasil otomatis sinkron di preview & terekam ke .webm.`,
            );
          }
          setAudioError(
            `${batchResult.failedCount} scene tetap gagal setelah auto-retry (${failedList}${firstReason ? ` — ${firstReason}` : ""}). Scene lain tetap dilanjutkan, dan scene gagal memakai fallback Web Speech API saat preview.`,
          );
        } else {
          setAudioFeedback(
            `${effectiveEngineLabel} siap untuk ${draftScenes.length} scene (${batchResult.generatedCount} baru, ${batchResult.cachedCount} dari cache sesi${humanNote})${fallbackNote}. Audio otomatis sinkron di preview & terekam ke .webm.`,
          );
        }
        return;
      }

      const failedScenes: Array<{ sceneNumber: number; message: string }> = [];

      for (let i = 0; i < draftScenes.length; i += 1) {
        if (controller.signal.aborted) {
          return;
        }
        const scene = draftScenes[i];
        if (humanVoiceMap[scene.sceneNumber]) {
          preservedHumanCount += 1;
          continue;
        }
        const sceneEmotion = resolveSceneVoiceEmotion(scene, script.tone);
        const sceneEmotionMeta = getVoiceEmotionMeta(sceneEmotion);
        setBatchAudioStatus(
          `Menghasilkan ${effectiveEngineLabel} Scene ${i + 1}/${draftScenes.length} (${sceneEmotionMeta.shortLabel})...`,
        );

        try {
          const result = await generateSceneAudioWithElevenLabs(
            scene.narration,
            {
              projectId: record.projectId,
              sceneNumber: scene.sceneNumber,
              voiceId: activeElevenLabsVoice,
              modelId: activeElevenLabsModel,
              emotion: sceneEmotion,
              voiceDirection: resolveEffectiveVoiceDirection(scene.voiceDirection),
              signal: controller.signal,
            },
          );
          if (result.fromCache) {
            cachedCount += 1;
          } else {
            generatedCount += 1;
          }
        } catch (sceneError) {
          if (controller.signal.aborted) {
            return;
          }
          failedScenes.push({
            sceneNumber: scene.sceneNumber,
            message:
              sceneError instanceof Error
                ? sceneError.message
                : "Gagal menghasilkan audio scene.",
          });
        }
      }

      const humanNote =
        preservedHumanCount > 0
          ? `, ${preservedHumanCount} scene suara sendiri dipertahankan`
          : "";
      const readyTotal = generatedCount + cachedCount + preservedHumanCount;

      if (failedScenes.length > 0) {
        const failedList = failedScenes
          .map((item) => `Scene ${item.sceneNumber}`)
          .join(", ");
        const firstReason = failedScenes[0]?.message;
        if (readyTotal > 0) {
          setAudioFeedback(
            `${effectiveEngineLabel} selesai untuk ${readyTotal}/${draftScenes.length} scene (${generatedCount} baru, ${cachedCount} dari cache sesi${humanNote})${fallbackNote}. Audio yang berhasil otomatis sinkron di preview & terekam ke .webm.`,
          );
        }
        setAudioError(
          `${failedScenes.length} scene gagal dibuat (${failedList}${firstReason ? ` — ${firstReason}` : ""}). Antrean tetap dilanjutkan hingga selesai, dan scene gagal memakai fallback Web Speech API saat preview.`,
        );
      } else {
        setAudioFeedback(
          `${effectiveEngineLabel} siap untuk ${draftScenes.length} scene (${generatedCount} baru, ${cachedCount} dari cache sesi${humanNote})${fallbackNote}. Audio otomatis sinkron di preview & terekam ke .webm.`,
        );
      }
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      setAudioError(
        error instanceof Error
          ? `${error.message} Preview tetap dapat diputar memakai fallback Web Speech API.`
          : "Terjadi kesalahan saat menghasilkan suara — fallback Web Speech API tetap aktif.",
      );
    } finally {
      if (batchAudioAbortRef.current === controller) {
        batchAudioAbortRef.current = null;
      }
      setBatchAudioStatus(null);
    }
  };

  const handleUnifyAllScenesToEdge = async () => {
    setAudioError(null);
    setAudioFeedback(null);
    setAudioNotice(null);

    const targetEdgeVoice = recommendedEdgeVoice;
    const edgeVoiceLabel = getNeuralVoiceLabel(targetEdgeVoice);

    // Pindahkan single source of truth ke Edge Neural dengan gender yang konsisten
    handleMediaConfigChange({
      voiceEngine: "edge_neural",
      neuralVoiceId: targetEdgeVoice,
    });

    batchAudioAbortRef.current?.abort();
    const controller = new AbortController();
    batchAudioAbortRef.current = controller;

    try {
      const skipSceneNumbers = new Set<number>(
        Object.keys(humanVoiceMap).map((key) => Number(key)),
      );
      const batchResult = await generateBatchSceneNeuralAudio(
        draftScenes.map((scene) => ({
          sceneNumber: scene.sceneNumber,
          sceneId: `scene_${scene.sceneNumber}`,
          narration: scene.narration,
          emotion: resolveSceneVoiceEmotion(scene, script.tone),
          voiceDirection: resolveEffectiveVoiceDirection(scene.voiceDirection),
        })),
        {
          projectId: record.projectId,
          voice: targetEdgeVoice,
          rate: mediaConfig.ttsRate,
          skipSceneNumbers,
          batchDelayMs: NEURAL_TTS_BATCH_DELAY_MS,
          maxRetries: NEURAL_TTS_RETRY_COUNT,
          retryDelayMs: NEURAL_TTS_RETRY_DELAY_MS,
          signal: controller.signal,
          onProgress: (event) => {
            const emotionMeta = getVoiceEmotionMeta(
              event.emotion ?? "conversational",
            );
            const pos = `${event.sceneIndex + 1}/${event.totalScenes}`;
            if (event.stage === "throttle_wait") {
              setBatchAudioStatus(
                `Menyamakan ke Edge Neural (${edgeVoiceLabel}) — jeda ringan sebelum Scene ${pos}...`,
              );
            } else if (event.stage === "retrying") {
              setBatchAudioStatus(
                `Menyamakan ke Edge Neural Scene ${pos} — mencoba ulang (${event.attempt ?? 1}/${event.maxRetries ?? NEURAL_TTS_RETRY_COUNT})...`,
              );
            } else {
              setBatchAudioStatus(
                `Menyamakan Scene ${pos} ke Edge Neural (${edgeVoiceLabel} · ${emotionMeta.shortLabel})...`,
              );
            }
          },
        },
      );

      const humanNote =
        batchResult.preservedCount > 0
          ? `, ${batchResult.preservedCount} scene suara sendiri dipertahankan`
          : "";
      const readyTotal =
        batchResult.generatedCount +
        batchResult.cachedCount +
        batchResult.preservedCount;

      if (batchResult.failedCount > 0) {
        const failedList = batchResult.failedScenes
          .map((item) => `Scene ${item.sceneNumber}`)
          .join(", ");
        const firstReason = batchResult.failedScenes[0]?.error.message;
        if (readyTotal > 0) {
          setAudioFeedback(
            `Berhasil menyamakan ${readyTotal}/${draftScenes.length} scene ke Edge Neural (${edgeVoiceLabel}${humanNote}).`,
          );
        }
        setAudioError(
          `${batchResult.failedCount} scene gagal disamakan ke Edge Neural (${failedList}${firstReason ? ` — ${firstReason}` : ""}).`,
        );
      } else {
        setAudioFeedback(
          `Seluruh ${draftScenes.length} scene berhasil disamakan ke 1 karakter konsisten: Edge Neural (${edgeVoiceLabel}${humanNote}). Durasi timeline otomatis tersinkronisasi.`,
        );
      }
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      setAudioError(
        error instanceof Error
          ? `Gagal menyamakan seluruh scene ke Edge Neural: ${error.message}`
          : "Gagal menyamakan seluruh scene ke Edge Neural.",
      );
    } finally {
      if (batchAudioAbortRef.current === controller) {
        batchAudioAbortRef.current = null;
      }
      setBatchAudioStatus(null);
    }
  };

  const handleVideoExported = (asset: SessionVideoAsset) => {
    orchestrator.recordSessionVideoExport(record.projectId, {
      fileName: asset.fileName,
      aspectRatio: asset.aspectRatio,
      durationSeconds: asset.durationSeconds,
      sizeBytes: asset.sizeBytes,
      hasAudioTrack: asset.hasAudioTrack,
    });
    // Simpan otomatis hasil render ke backend (output/) dengan status menunggu cek CEO (Gate 2) sebelum Up Otomatis
    const blueprintScenes = draftScenes.map((s, idx) => {
      const range = sceneRanges[idx];
      return {
        scene_id: `scene-${String(s.sceneNumber).padStart(2, "0")}`,
        phase: idx === 0 ? "hook" : idx === draftScenes.length - 1 ? "cta" : "retention",
        start_sec: Number((range?.startSecond ?? idx * 5).toFixed(2)),
        end_sec: Number((range?.endSecond ?? (idx + 1) * 5).toFixed(2)),
        narration: s.narration,
        on_screen_text: s.onScreenText,
        highlight_words: s.onScreenText.split(/\s+/).filter(Boolean).slice(0, 4),
        visual_component: "BrollSceneLayer",
        visual_payload: {
          source: s.media?.source ?? "broll",
          visualCue: s.visualCue,
        },
        motion_preset: "pop_overshoot",
        sfx_cue: "assets/sfx/whoosh_fast.wav",
      };
    });
    if (!asset.blob) {
      return;
    }
    const savedDefaults = getAutoPilotDefaultsSnapshot();
    void saveRenderedVideoToBackend({
      blob: asset.blob,
      fileName: asset.fileName,
      projectId: record.projectId,
      theme: script.topic,
      format: asset.aspectRatio === "16:9" ? "youtube" : "reels",
      voiceId: activeNeuralVoice,
      rawAssetSource: savedDefaults.rawAssetSource,
      scenes: blueprintScenes,
    }).then((res) => {
      setSavedReviewNotice({
        fileName: asset.fileName,
        savedPath: res.path,
        mode: res.mode,
      });
    });
  };

  /**
   * 1-Klik Produksi Video Konten Otomatis:
   * 1) Poles Anti-AI (hapus klise otomatis)
   * 2) Cari B-Roll HD bila API key Pixabay/Pexels aktif (atau gunakan Ilustrasi Animasi Kontekstual)
   * 3) Generate Voiceover konsisten untuk semua scene + ukur durasi asli audio
   * 4) Render & Unduh Video .webm lengkap (Studio Mic EQ + 6 Foley SFX + BGM Auto-Ducking + 35mm FX + Kinetic Subtitle)
   */
  const handleAutoProduceVideo = async () => {
    if (
      autoProduceStatus ||
      Boolean(batchAudioStatus) ||
      Boolean(batchBrollStatus) ||
      Boolean(batchAiImageStatus) ||
      aiImageLoadingScene !== null
    ) {
      return;
    }
    setAudioError(null);
    setAudioFeedback(null);
    setAudioNotice(null);
    setBrollError(null);
    setAiImageFallbackNotice(null);
    setSaveError(null);

    try {
      // Tahap 1: Poles Anti-AI otomatis (klise + Safe Zone + variasi layout)
      setAutoProduceStatus("1/4 Memoles naskah Anti-AI & menyusun layout scene...");
      const polished = polishScenesAntiAi(draftScenes);
      let workingScenes = polished.scenes;
      if (
        polished.totalClichesFixed > 0 ||
        polished.safeZoneFixedCount > 0 ||
        polished.layoutDiversified
      ) {
        setDraftScenes(workingScenes);
      }

      // Tahap 2: Ikuti setelan default aset mentahan Auto-Pilot (default: B-Roll HD Pixabay/Pexels).
      // Mode Paper-Cutout / Stickman 3D mempertahankan panggung diorama 60fps;
      // Mode Kartun 2D / Whiteboard / Ilustrasi AI eksplisit atau default "ai_illustration" menggunakan Ilustrasi AI.
      const savedAutoDefaults = getAutoPilotDefaultsSnapshot();
      const isProceduralExplainerVisual =
        mediaConfig.cinematic?.visualStyle === "paper_cutout" ||
        mediaConfig.cinematic?.visualStyle === "stickman_3d_lowpoly";
      const briefStyleCat = record.context?.brief.videoStyleCategory;
      const briefAiStyle = record.context?.brief.aiImageStyle;
      const isComicMascotMode =
        mediaConfig.cinematic?.editingStyle === "comic_mascot" ||
        mediaConfig.cinematic?.puppetPreset === "chibi_comic";
      const explicitlyRequestsIllustration =
        isComicMascotMode ||
        Boolean(briefAiStyle) ||
        record.context?.brief.productionMode === "full_ai" ||
        savedAutoDefaults.rawAssetSource === "ai_illustration" ||
        mediaConfig.cinematic?.visualStyle === "ai_illustration" ||
        briefStyleCat === "cartoon_2d" ||
        briefStyleCat === "whiteboard_doodle" ||
        briefStyleCat === "illustration_3d";
      const prefersBrollVisual =
        !isProceduralExplainerVisual &&
        !explicitlyRequestsIllustration &&
        Boolean(activeBrollProvider);

      if (isProceduralExplainerVisual) {
        setAutoProduceStatus(
          mediaConfig.cinematic?.visualStyle === "paper_cutout"
            ? "2/4 Panggung Paper-Cutout Diorama 60fps & transisi sobekan kertas siap..."
            : "2/4 Panggung Stickman 2D + Diorama 3D Low-Poly 60fps siap...",
        );
      } else if (prefersBrollVisual) {
        const orientation = resolveActiveOrientation();
        const updatedScenes = cloneScenes(workingScenes);
        const missingScenes: ScriptScene[] = [];
        const usedMediaUrls = new Set<string>(
          updatedScenes
            .map((s) => s.media?.url)
            .filter((url): url is string => Boolean(url)),
        );
        for (let i = 0; i < updatedScenes.length; i += 1) {
          const scene = updatedScenes[i];
          if (scene.media && scene.media.source !== "gradient") {
            continue;
          }
          setAutoProduceStatus(
            `2/4 Mengambil aset mentahan B-Roll ${activeBrollProviderLabel} Scene ${i + 1}/${updatedScenes.length}...`,
          );
          try {
            const { items } = await searchActiveBrollCandidates(
              scene,
              orientation,
              "auto",
            );
            if (items.length > 0) {
              const freshPick =
                items.find((cand) => !usedMediaUrls.has(cand.url)) ??
                items[i % items.length];
              usedMediaUrls.add(freshPick.url);
              updatedScenes[i] = { ...scene, media: freshPick.visual };
            } else {
              missingScenes.push(scene);
            }
          } catch {
            missingScenes.push(scene);
          }
        }
        // Fallback aman: jika ada scene tertentu yang B-Roll-nya kosong, isi ilustrasi Studio Lokal agar tidak kosong
        if (missingScenes.length > 0) {
          const fallbackStyle =
            aiImageStyle ??
            resolveDefaultAiImageStyleForPreset(
              activeContentPreset?.id,
              record.topic,
            );
          const batchFallback = await generateBatchSceneAiImages(missingScenes, {
            projectId: record.projectId,
            topic: record.topic,
            styleId: fallbackStyle,
            aspectRatio: mediaConfig.aspectRatio,
            allowLocalFallback: true,
          });
          for (let i = 0; i < updatedScenes.length; i += 1) {
            const currentItem = updatedScenes[i];
            if (!currentItem) continue;
            const asset = batchFallback.assetsByScene[currentItem.sceneNumber];
            if (asset && (!currentItem.media || currentItem.media.source === "gradient")) {
              updatedScenes[i] = {
                ...currentItem,
                media: aiImageAssetToSceneVisual(asset),
              };
            }
          }
        }
        workingScenes = updatedScenes;
        setDraftScenes(workingScenes);
      } else {
        const targetStyle =
          briefAiStyle ??
          aiImageStyle ??
          DEFAULT_AI_IMAGE_STYLE;
        const targetImageAspect =
          isComicMascotMode && mediaConfig.cinematic?.brandMascot?.viralLetterboxFrame
            ? "16:9"
            : mediaConfig.aspectRatio;
        const scenesNeedingArt = workingScenes.filter(
          (s) => !s.media || s.media.source === "gradient",
        );
        if (scenesNeedingArt.length > 0) {
          const styleShortLabel = getAiImageStylePreset(targetStyle).shortLabel;
          const batchArt = await generateBatchSceneAiImages(scenesNeedingArt, {
            projectId: record.projectId,
            topic: record.topic,
            styleId: targetStyle,
            aspectRatio: targetImageAspect,
            density: aiImageDensity,
            providerPreference: "pollinations_first",
            allowLocalFallback: true,
            onSceneReady: ({ sceneNumber, visual, mediaSequence }) => {
              workingScenes = workingScenes.map((scene) =>
                scene.sceneNumber === sceneNumber
                  ? {
                      ...scene,
                      media: visual,
                      mediaSequence:
                        mediaSequence.length > 1 ? mediaSequence : undefined,
                    }
                  : scene,
              );
              setDraftScenes([...workingScenes]);
            },
            onProgress: (ev) => {
              const panelInfo =
                ev.totalPanels && ev.totalPanels > ev.totalScenes
                  ? `Panel ${(ev.panelIndex ?? ev.sceneIndex) + 1}/${ev.totalPanels}`
                  : `Scene ${ev.sceneIndex + 1}/${ev.totalScenes}`;
              setAutoProduceStatus(
                ev.stage === "local_fallback"
                  ? `2/4 Menyusun ilustrasi ${styleShortLabel} (Studio Lokal) ${panelInfo}...`
                  : `2/4 Membuat Gambar AI (${styleShortLabel}) ${panelInfo}...`,
              );
            },
          });
          workingScenes = workingScenes.map((scene) => {
            const seq = batchArt.mediaSequenceByScene[scene.sceneNumber];
            if (seq && seq.length > 0) {
              return {
                ...scene,
                media: seq[0],
                mediaSequence: seq.length > 1 ? seq : undefined,
              };
            }
            const asset = batchArt.assetsByScene[scene.sceneNumber];
            return asset
              ? { ...scene, media: aiImageAssetToSceneVisual(asset) }
              : scene;
          });
          setDraftScenes(workingScenes);
        }
      }

      // Tahap 3: Generate Voiceover konsisten untuk seluruh scene (jika mesin bukan web_speech)
      const safeRes = resolveSafeVoiceEngine(activeVoiceEngine, {
        hasGeminiKey: geminiConfigured,
        hasElevenLabsKey: elevenLabsConfigured,
      });
      const skipHuman = new Set<number>(
        Object.keys(humanVoiceMap).map((k) => Number(k)),
      );
      let effectiveVoiceEngine = safeRes.engine;
      let effectiveNeuralVoice = activeNeuralVoice;

      if (effectiveVoiceEngine === "gemini_tts") {
        const fallbackEdgeVoice = mapGeminiVoiceToNeuralVoice(
          activeGeminiVoice,
          activeNeuralVoice,
        );
        const batchRes = await generateBatchSceneAudioWithGeminiFallback(
          workingScenes.map((s) => ({
            sceneNumber: s.sceneNumber,
            narration: s.narration,
            emotion: resolveSceneVoiceEmotion(s, script.tone),
            voiceDirection: resolveEffectiveVoiceDirection(s.voiceDirection),
          })),
          {
            projectId: record.projectId,
            voiceName: activeGeminiVoice,
            tone: script.tone,
            edgeVoice: fallbackEdgeVoice,
            edgeRate: mediaConfig.ttsRate,
            skipSceneNumbers: skipHuman,
            batchDelayMs: GEMINI_TTS_BATCH_DELAY_MS,
            rateLimitRetries: GEMINI_TTS_RATE_LIMIT_RETRIES,
            rateLimitBackoffMs: GEMINI_TTS_RATE_LIMIT_BACKOFF_MS,
            onProgress: (ev) => {
              setAutoProduceStatus(
                `3/4 Menghasilkan suara Scene ${ev.sceneIndex + 1}/${ev.totalScenes}...`,
              );
            },
          },
        );
        if (batchRes.didFallbackToEdge) {
          effectiveVoiceEngine = "edge_neural";
          effectiveNeuralVoice = batchRes.edgeVoiceUsed;
          handleMediaConfigChange({
            voiceEngine: "edge_neural",
            neuralVoiceId: effectiveNeuralVoice,
          });
          await generateBatchSceneNeuralAudio(
            workingScenes.map((s) => ({
              sceneNumber: s.sceneNumber,
              sceneId: `scene_${s.sceneNumber}`,
              narration: s.narration,
              emotion: resolveSceneVoiceEmotion(s, script.tone),
              voiceDirection: resolveEffectiveVoiceDirection(s.voiceDirection),
            })),
            {
              projectId: record.projectId,
              voice: effectiveNeuralVoice,
              rate: mediaConfig.ttsRate,
              skipSceneNumbers: skipHuman,
              onProgress: (ev) => {
                setAutoProduceStatus(
                  `3/4 Menyamakan suara konsisten Scene ${ev.sceneIndex + 1}/${ev.totalScenes}...`,
                );
              },
            },
          );
        }
      } else if (effectiveVoiceEngine === "edge_neural") {
        await generateBatchSceneNeuralAudio(
          workingScenes.map((s) => ({
            sceneNumber: s.sceneNumber,
            sceneId: `scene_${s.sceneNumber}`,
            narration: s.narration,
            emotion: resolveSceneVoiceEmotion(s, script.tone),
            voiceDirection: resolveEffectiveVoiceDirection(s.voiceDirection),
          })),
          {
            projectId: record.projectId,
            voice: effectiveNeuralVoice,
            rate: mediaConfig.ttsRate,
            skipSceneNumbers: skipHuman,
            onProgress: (ev) => {
              setAutoProduceStatus(
                `3/4 Menghasilkan Edge Neural Scene ${ev.sceneIndex + 1}/${ev.totalScenes}...`,
              );
            },
          },
        );
      } else if (effectiveVoiceEngine === "elevenlabs") {
        for (let i = 0; i < workingScenes.length; i += 1) {
          const s = workingScenes[i];
          if (skipHuman.has(s.sceneNumber)) continue;
          setAutoProduceStatus(
            `3/4 Menghasilkan ElevenLabs Scene ${i + 1}/${workingScenes.length}...`,
          );
          await generateSceneAudioWithElevenLabs(s.narration, {
            projectId: record.projectId,
            sceneNumber: s.sceneNumber,
            voiceId: activeElevenLabsVoice,
            modelId: activeElevenLabsModel,
            emotion: resolveSceneVoiceEmotion(s, script.tone),
            voiceDirection: resolveEffectiveVoiceDirection(s.voiceDirection),
          });
        }
      }

      // Kumpulkan peta audio terbaru pasca-generate
      const freshResolution = resolveProjectSceneAudioMap({
        scenes: workingScenes,
        activeVoiceEngine: effectiveVoiceEngine,
        activeGeminiVoice,
        activeNeuralVoice: effectiveNeuralVoice,
        activeElevenLabsVoice,
        activeElevenLabsModel,
        hasGeminiKey: geminiConfigured,
        hasElevenLabsKey: elevenLabsConfigured,
        humanVoiceMap: humanVoiceAudioStore.getProjectAudioMap(record.projectId),
        geminiAudioMap: geminiTtsAudioCacheStore.getProjectAudioMap(
          record.projectId,
        ),
        neuralAudioMap: neuralAudioCacheStore.getProjectAudioMap(record.projectId),
        elevenLabsAudioMap: sceneAudioCacheStore.getProjectAudioMap(
          record.projectId,
        ),
      });

      const sceneAudioBlobs: Record<number, Blob> = {};
      const sceneAudioRates: Record<number, number> = {};
      const sceneAudioPlaybackRates: Record<number, number> = {};
      const sceneAudioDurations: Record<number, number> = {};
      for (const s of workingScenes) {
        const asset = freshResolution.sceneAudioMap[s.sceneNumber];
        if (asset) {
          sceneAudioBlobs[s.sceneNumber] = asset.blob;
          sceneAudioRates[s.sceneNumber] = asset.bakedRate;
          if (asset.preserveNaturalRate) {
            sceneAudioPlaybackRates[s.sceneNumber] = 1.0;
          }
          if (asset.durationSeconds && asset.durationSeconds > 0) {
            sceneAudioDurations[s.sceneNumber] = asset.durationSeconds;
          }
        }
      }

      // Tahap 4: Render & Unduh Video .webm Otomatis
      if (!isBrowserWebmExportSupported()) {
        setAudioFeedback(
          "Audio, ilustrasi, dan naskah siap! Browser ini tidak mendukung MediaRecorder .webm, gunakan Preview untuk memutar.",
        );
        return;
      }

      setAutoProduceStatus("4/4 Merender video .webm + Audio Studio Pro...");
      const result = await renderStoryboardToWebm({
        scenes: workingScenes,
        aspectRatio: mediaConfig.aspectRatio,
        showSubtitles: mediaConfig.showSubtitles,
        topic: script.topic,
        animationPlan,
        tone: script.tone,
        sceneAudioBlobs,
        sceneAudioRates,
        sceneAudioPlaybackRates,
        sceneAudioDurations,
        cinematic: mediaConfig.cinematic,
        ttsRate: mediaConfig.ttsRate,
        onProgress: (prog) => {
          setAutoProduceStatus(`4/4 ${prog.label} (${prog.percent}%)`);
        },
      });

      const slug = buildExportSlug(script.topic, record.projectId);
      const ratioTag = mediaConfig.aspectRatio === "9:16" ? "9x16" : "16x9";
      const fileName = `${slug}-${ratioTag}.webm`;
      const savedAsset = sessionVideoStore.addVideo({
        projectId: record.projectId,
        topic: script.topic,
        fileName,
        blob: result.blob,
        mimeType: result.mimeType,
        aspectRatio: mediaConfig.aspectRatio,
        durationSeconds: result.durationSeconds,
        sceneCount: workingScenes.length,
        hasAudioTrack: result.hasAudioTrack,
      });
      handleVideoExported(savedAsset);
      if (savedAsset.objectUrl) {
        triggerUrlDownload(savedAsset.objectUrl, savedAsset.fileName);
      }
      const visualModeLabel = prefersBrollVisual
        ? `B-Roll ${activeBrollProviderLabel}`
        : `Ilustrasi ${getAiImageStylePreset(briefAiStyle ?? aiImageStyle).shortLabel}`;
      const voiceModeLabel =
        effectiveVoiceEngine === "edge_neural"
          ? `${getNeuralVoiceLabel(effectiveNeuralVoice)} (Edge TTS)`
          : getVoiceEngineLabel(effectiveVoiceEngine);
      setAudioFeedback(
        `Produksi Otomatis (${visualModeLabel} + ${voiceModeLabel}) selesai! "${savedAsset.fileName}" (${formatTimecode(result.durationSeconds)}) tersimpan & menunggu cek Anda sebelum Up Otomatis.`,
      );
    } catch (error) {
      setAudioError(
        error instanceof Error
          ? `Produksi otomatis terhenti: ${error.message}`
          : "Terjadi kendala saat menjalankan produksi video otomatis.",
      );
    } finally {
      setAutoProduceStatus(null);
    }
  };

  /**
   * Pastikan setiap scene secara otomatis memiliki:
   * 1) Visual B-Roll HD dari Pexels / Pixabay (bila API key aktif & mode default B-Roll)
   * 2) Voiceover Edge Neural Ardi (id-ID-ArdiNeural) default untuk setiap scene yang belum punya audio
   */
  const ensureDefaultVisualsAndArdiVoice = async (options: {
    signal?: AbortSignal;
    onStatus?: (label: string) => void;
    silentIfAlreadyReady?: boolean;
  } = {}): Promise<{
    scenes: readonly ScriptScene[];
    sceneAudioMap: Readonly<Record<number, ResolvedSceneAudioAsset>>;
  }> => {
    if (autoHydratePromiseRef.current) {
      return autoHydratePromiseRef.current;
    }

    const runner = (async () => {
      const { signal, onStatus } = options;
      const latestConfig = mediaConfigRef.current;
      let workingScenes = cloneScenes(draftScenesRef.current);
      let visualsUpdated = false;
      let effectiveMediaConfig = latestConfig;

      // 1) Tugas Visual Otomatis: Hormati Gaya Visual Gambar AI pilihan pengguna (mis. Kartun 2D, Anime, Pixel Art)
      //    sebelum memakai B-Roll Pixabay/Pexels, dan perbarui preview secara progresif tiap scene selesai!
      const hydrateVisuals = async () => {
        const isProceduralExplainerVisual =
          latestConfig.cinematic?.visualStyle === "paper_cutout" ||
          latestConfig.cinematic?.visualStyle === "stickman_3d_lowpoly";
        const scenesMissingMedia = workingScenes.filter((s) =>
          sceneNeedsVisualHydration(s),
        );

        if (
          (isProceduralExplainerVisual && illustrationCategory !== "ai_image") ||
          scenesMissingMedia.length === 0
        ) {
          return;
        }

        const savedAutoDefaults = getAutoPilotDefaultsSnapshot();
        const briefStyleCat = record.context?.brief.videoStyleCategory;
        const briefAiStyle = record.context?.brief.aiImageStyle;
        const activeContentPresetId =
          script.contentPresetId ?? record.context?.brief.contentPresetId;
        const targetArtStyle: AiImageStyleId =
          aiImageStyle ??
          briefAiStyle ??
          DEFAULT_AI_IMAGE_STYLE;
        const prefersAiIllustration =
          illustrationCategory === "ai_image" ||
          Boolean(briefAiStyle) ||
          record.context?.brief.productionMode === "full_ai" ||
          latestConfig.cinematic?.visualStyle === "ai_illustration" ||
          savedAutoDefaults.rawAssetSource === "ai_illustration" ||
          briefStyleCat === "cartoon_2d" ||
          briefStyleCat === "whiteboard_doodle" ||
          briefStyleCat === "illustration_3d";

        const fillRemainingWithAiIllustrations = async (
          targetScenes: readonly ScriptScene[],
        ) => {
          if (targetScenes.length === 0 || signal?.aborted || batchAiGeneratingRef.current) {
            return;
          }
          batchAiGeneratingRef.current = true;
          setIllustrationCategory("ai_image");
          const styleLabel = getAiImageStylePreset(targetArtStyle).shortLabel;
          const initMsg = `Membuat Ilustrasi AI (${styleLabel}) untuk ${targetScenes.length} scene...`;
          setBatchAiImageStatus(initMsg);
          onStatus?.(initMsg);
          try {
            const batchArt = await generateBatchSceneAiImages(targetScenes, {
              projectId: record.projectId,
              topic: record.topic,
              styleId: targetArtStyle,
              aspectRatio: latestConfig.aspectRatio,
              density: "standard",
              providerPreference: "pollinations_first",
              allowLocalFallback: true,
              signal,
              onSceneReady: ({ sceneNumber, visual, mediaSequence }) => {
                workingScenes = workingScenes.map((scene) =>
                  scene.sceneNumber === sceneNumber
                    ? {
                        ...scene,
                        media: visual,
                        mediaSequence:
                          mediaSequence.length > 1 ? mediaSequence : undefined,
                      }
                    : scene,
                );
                visualsUpdated = true;
                draftScenesRef.current = [...workingScenes];
                setDraftScenes([...workingScenes]);
              },
              onProgress: (ev) => {
                const msg =
                  ev.stage === "local_fallback"
                    ? `Menyusun Ilustrasi ${styleLabel} (Studio Lokal) Scene ${ev.sceneIndex + 1}/${ev.totalScenes}...`
                    : `Membuat Ilustrasi AI (${styleLabel}) Scene ${ev.sceneIndex + 1}/${ev.totalScenes}...`;
                setBatchAiImageStatus(msg);
                onStatus?.(msg);
              },
            });
            workingScenes = workingScenes.map((scene) => {
              const seq = batchArt.mediaSequenceByScene[scene.sceneNumber];
              if (seq && seq.length > 0) {
                return {
                  ...scene,
                  media: seq[0],
                  mediaSequence: seq.length > 1 ? seq : undefined,
                };
              }
              const asset = batchArt.assetsByScene[scene.sceneNumber];
              return asset
                ? { ...scene, media: aiImageAssetToSceneVisual(asset) }
                : scene;
            });
            visualsUpdated = true;
            const normalizedCurrentCinematic = normalizeCinematicConfig(
              latestConfig.cinematic,
            );
            const keepMascotOverlay =
              normalizedCurrentCinematic.puppetPreset === "chibi_comic" ||
              normalizedCurrentCinematic.editingStyle === "comic_mascot";
            effectiveMediaConfig = {
              ...latestConfig,
              cinematic: {
                ...normalizedCurrentCinematic,
                visualStyle: "ai_illustration",
                editingStyle: keepMascotOverlay
                  ? "comic_mascot"
                  : normalizedCurrentCinematic.editingStyle,
                puppetPreset: keepMascotOverlay
                  ? "chibi_comic"
                  : normalizedCurrentCinematic.puppetPreset,
              },
            };
            mediaConfigRef.current = effectiveMediaConfig;
            setMediaConfig(effectiveMediaConfig);
            draftScenesRef.current = [...workingScenes];
            setDraftScenes([...workingScenes]);
            const readyCount = batchArt.generatedCount + batchArt.cachedCount;
            if (batchArt.localFallbackCount > 0 && batchArt.externalFallbackReason) {
              setAiImageFallbackNotice(
                `Ilustrasi ${styleLabel} memakai Studio Lokal (${batchArt.localFallbackCount} scene) karena provider AI eksternal sedang dibatasi. ${batchArt.externalFallbackReason}`,
              );
            }
            setBrollFeedback(
              `${readyCount}/${workingScenes.length} scene otomatis diisi Ilustrasi ${styleLabel} sesuai pilihan proyek.`,
            );
            try {
              orchestrator.updateProjectScriptScenes(
                record.projectId,
                workingScenes,
                {
                  selectedHookId,
                  mediaConfig: effectiveMediaConfig,
                },
              );
            } catch {
              // Biarkan draft lokal tetap terpasang.
            }
          } catch {
            // Jangan blokir editor bila gagal.
          } finally {
            batchAiGeneratingRef.current = false;
            setBatchAiImageStatus(null);
          }
        };

        if (prefersAiIllustration) {
          await fillRemainingWithAiIllustrations(scenesMissingMedia);
          return;
        }

        const orientation = resolveActiveOrientation();
        const usedMediaUrls = new Set<string>(
          workingScenes
            .map((s) => s.media?.url)
            .filter((url): url is string => Boolean(url)),
        );
        const nextCandidates: Record<number, readonly BrollCandidateItem[]> = {
          ...brollCandidatesByScene,
        };
        let filledCount = 0;

        if (pixabayConfigured) {
          setIllustrationCategory("pixabay_video");
          for (let i = 0; i < workingScenes.length; i += 1) {
            if (signal?.aborted) break;
            const scene = workingScenes[i];
            if (scene.media && scene.media.source !== "gradient") continue;
            const statusMsg = `Mengisi Video Pixabay relevan Scene ${i + 1}/${workingScenes.length}...`;
            setBatchBrollStatus(statusMsg);
            onStatus?.(statusMsg);
            try {
              const pixabayItems = await searchPixabayForScene(
                scene,
                script.durationSeconds,
                {
                  orientation,
                  prefer: "video",
                  perPage: 10,
                  fallbackTopic: script.topic,
                  contentPresetId: activeContentPresetId,
                  signal,
                },
              );
              if (pixabayItems.length > 0) {
                const candidateItems: BrollCandidateItem[] = pixabayItems.map(
                  (item) => ({
                    key: `pixabay-vid-${item.id}`,
                    source: "pixabay",
                    kind: item.kind,
                    url: item.url,
                    previewImageUrl: item.previewImageUrl,
                    photographer: item.photographer,
                    visual: pixabayMediaToSceneVisual(item),
                  }),
                );
                nextCandidates[scene.sceneNumber] = candidateItems;
                const freshPick =
                  candidateItems.find((cand) => !usedMediaUrls.has(cand.url)) ??
                  candidateItems[i % candidateItems.length];
                usedMediaUrls.add(freshPick.url);
                workingScenes[i] = { ...scene, media: freshPick.visual };
                filledCount += 1;
                visualsUpdated = true;
                setDraftScenes([...workingScenes]);
              }
            } catch {
              // Lanjut ke scene berikutnya agar scene lain tetap terisi video.
            }
          }
          setBatchBrollStatus(null);
          if (visualsUpdated) {
            effectiveMediaConfig = {
              ...latestConfig,
              cinematic: {
                ...normalizeCinematicConfig(latestConfig.cinematic),
                visualStyle: "pexels_broll",
                editingStyle: "clean_viral",
                puppetPreset: "none",
                brandMascot: {
                  ...normalizeBrandMascotConfig(
                    latestConfig.cinematic?.brandMascot,
                  ),
                  viralLetterboxFrame: false,
                },
              },
            };
            mediaConfigRef.current = effectiveMediaConfig;
            setMediaConfig(effectiveMediaConfig);
            setBrollCandidatesByScene(nextCandidates);
            setDraftScenes([...workingScenes]);
            setBrollFeedback(
              `${filledCount}/${workingScenes.length} scene otomatis diisi Video Pixabay HD yang relevan.`,
            );
            try {
              orchestrator.updateProjectScriptScenes(
                record.projectId,
                workingScenes,
                {
                  selectedHookId,
                  mediaConfig: effectiveMediaConfig,
                },
              );
            } catch {
              // Biarkan draft lokal tetap terpasang.
            }
          }
          // Lengkapi scene sisa yang gagal ditemukan di Pixabay dengan Ilustrasi AI agar tidak ada yang Gradien kosong
          const stillMissingAfterPixabay = workingScenes.filter(
            (s) => !s.media || s.media.source === "gradient",
          );
          if (stillMissingAfterPixabay.length > 0 && !signal?.aborted) {
            await fillRemainingWithAiIllustrations(stillMissingAfterPixabay);
          }
          return;
        } else if (activeBrollProvider) {
          for (let i = 0; i < workingScenes.length; i += 1) {
            if (signal?.aborted) break;
            const scene = workingScenes[i];
            if (scene.media && scene.media.source !== "gradient") continue;
            const statusMsg = `Mencari visual otomatis ${activeBrollProviderLabel} Scene ${i + 1}/${workingScenes.length}...`;
            setBatchBrollStatus(statusMsg);
            onStatus?.(statusMsg);
            try {
              const { items } = await searchActiveBrollCandidates(
                scene,
                orientation,
                "video",
                signal,
              );
              if (items.length > 0) {
                nextCandidates[scene.sceneNumber] = items;
                const freshPick =
                  items.find((cand) => !usedMediaUrls.has(cand.url)) ??
                  items[i % items.length];
                usedMediaUrls.add(freshPick.url);
                workingScenes[i] = { ...scene, media: freshPick.visual };
                filledCount += 1;
                visualsUpdated = true;
                setDraftScenes([...workingScenes]);
              }
            } catch {
              // Lewati scene yang gagal agar scene lain tetap terisi otomatis.
            }
          }
          setBatchBrollStatus(null);
          if (visualsUpdated) {
            setBrollCandidatesByScene(nextCandidates);
            setDraftScenes([...workingScenes]);
            setBrollFeedback(
              `${filledCount}/${workingScenes.length} scene otomatis diisi Video B-Roll HD (${activeBrollProviderLabel}).`,
            );
            try {
              orchestrator.updateProjectScriptScenes(
                record.projectId,
                workingScenes,
                {
                  selectedHookId,
                  mediaConfig: effectiveMediaConfig,
                },
              );
            } catch {
              // Biarkan draft lokal tetap terpasang.
            }
          }
          const stillMissingAfterBroll = workingScenes.filter(
            (s) => !s.media || s.media.source === "gradient",
          );
          if (stillMissingAfterBroll.length > 0 && !signal?.aborted) {
            await fillRemainingWithAiIllustrations(stillMissingAfterBroll);
          }
          return;
        }

        // Jika belum ada Pixabay/Pexels API Key, isi dengan Gambar AI sesuai gaya terpilih agar tidak kosong (gradien)
        await fillRemainingWithAiIllustrations(scenesMissingMedia);
      };

      // 2) Tugas Suara Otomatis: Edge Neural Ardi (id-ID-ArdiNeural) BERJALAN PARALEL dengan Visual!
      const resolvedSafe = resolveSafeVoiceEngine(
        latestConfig.voiceEngine ?? activeVoiceEngine,
        {
          hasGeminiKey: geminiConfigured,
          hasElevenLabsKey: elevenLabsConfigured,
        },
      );
      const targetEngine: VoiceEngineId =
        resolvedSafe.engine === "web_speech" ? "edge_neural" : resolvedSafe.engine;
      const targetArdiVoice: NeuralVoiceId =
        latestConfig.neuralVoiceId ?? DEFAULT_NEURAL_VOICE_ID;

      const hydrateArdiVoice = async () => {
        const currentAudioResolution = resolveProjectSceneAudioMap({
          scenes: workingScenes,
          activeVoiceEngine: targetEngine,
          activeGeminiVoice: latestConfig.geminiVoiceName ?? activeGeminiVoice,
          activeNeuralVoice: targetArdiVoice,
          activeElevenLabsVoice:
            latestConfig.elevenLabsVoiceId ?? activeElevenLabsVoice,
          activeElevenLabsModel:
            latestConfig.elevenLabsModelId ?? activeElevenLabsModel,
          hasGeminiKey: geminiConfigured,
          hasElevenLabsKey: elevenLabsConfigured,
          humanVoiceMap: humanVoiceAudioStore.getProjectAudioMap(
            record.projectId,
          ),
          geminiAudioMap: geminiTtsAudioCacheStore.getProjectAudioMap(
            record.projectId,
          ),
          neuralAudioMap: neuralAudioCacheStore.getProjectAudioMap(
            record.projectId,
          ),
          elevenLabsAudioMap: sceneAudioCacheStore.getProjectAudioMap(
            record.projectId,
          ),
        });

        const scenesMissingAudio = workingScenes.filter(
          (s) =>
            s.narration.trim().length > 0 &&
            !currentAudioResolution.sceneAudioMap[s.sceneNumber],
        );

        if (
          !latestConfig.ttsEnabled ||
          scenesMissingAudio.length === 0 ||
          signal?.aborted
        ) {
          return;
        }

        const skipReady = new Set<number>(
          workingScenes
            .filter((s) =>
              Boolean(currentAudioResolution.sceneAudioMap[s.sceneNumber]),
            )
            .map((s) => s.sceneNumber),
        );
        try {
          if (targetEngine === "edge_neural") {
            const voiceLabel = getNeuralVoiceLabel(targetArdiVoice);
            const initMsg = `Mengisi suara otomatis ${voiceLabel} untuk ${scenesMissingAudio.length} scene...`;
            setBatchAudioStatus(initMsg);
            onStatus?.(initMsg);
            const batchVoiceRes = await generateBatchSceneNeuralAudio(
              workingScenes.map((s) => ({
                sceneNumber: s.sceneNumber,
                sceneId: `scene_${s.sceneNumber}`,
                narration: s.narration,
                emotion: resolveSceneVoiceEmotion(s, script.tone),
                voiceDirection: resolveEffectiveVoiceDirection(s.voiceDirection),
              })),
              {
                projectId: record.projectId,
                voice: targetArdiVoice,
                rate: latestConfig.ttsRate,
                skipSceneNumbers: skipReady,
                signal,
                onProgress: (ev) => {
                  const msg = `Mengisi suara ${voiceLabel} Scene ${ev.sceneIndex + 1}/${ev.totalScenes}...`;
                  setBatchAudioStatus(msg);
                  onStatus?.(msg);
                },
              },
            );
            const totalReady =
              batchVoiceRes.generatedCount + batchVoiceRes.cachedCount;
            if (totalReady > 0) {
              setAudioFeedback(
                `Suara ${voiceLabel} otomatis siap untuk ${totalReady}/${workingScenes.length} scene.`,
              );
            } else if (batchVoiceRes.failedScenes.length > 0) {
              setAudioError(
                `Gagal menghasilkan suara Ardi otomatis (${batchVoiceRes.failedScenes[0]?.error.message ?? "Server /api/tts belum merespons"}). Klik "Generate Semua" untuk mencoba ulang.`,
              );
            }
          } else if (targetEngine === "gemini_tts") {
            const fallbackEdgeVoice = mapGeminiVoiceToNeuralVoice(
              latestConfig.geminiVoiceName ?? activeGeminiVoice,
              targetArdiVoice,
            );
            setBatchAudioStatus("Mengisi suara otomatis Gemini / Ardi...");
            onStatus?.("Mengisi suara otomatis Gemini / Ardi...");
            await generateBatchSceneAudioWithGeminiFallback(
              workingScenes.map((s) => ({
                sceneNumber: s.sceneNumber,
                narration: s.narration,
                emotion: resolveSceneVoiceEmotion(s, script.tone),
                voiceDirection: resolveEffectiveVoiceDirection(s.voiceDirection),
              })),
              {
                projectId: record.projectId,
                voiceName: latestConfig.geminiVoiceName ?? activeGeminiVoice,
                tone: script.tone,
                edgeVoice: fallbackEdgeVoice,
                edgeRate: latestConfig.ttsRate,
                skipSceneNumbers: skipReady,
                batchDelayMs: GEMINI_TTS_BATCH_DELAY_MS,
                rateLimitRetries: GEMINI_TTS_RATE_LIMIT_RETRIES,
                rateLimitBackoffMs: GEMINI_TTS_RATE_LIMIT_BACKOFF_MS,
                signal,
                onProgress: (ev) => {
                  const msg = `Mengisi suara otomatis Scene ${ev.sceneIndex + 1}/${ev.totalScenes}...`;
                  setBatchAudioStatus(msg);
                  onStatus?.(msg);
                },
              },
            );
          }
        } catch (err) {
          setAudioError(
            err instanceof Error
              ? `Gagal mengisi suara Ardi otomatis: ${err.message}`
              : "Gagal menghubungi server suara Ardi (/api/tts). Klik 'Generate Semua' untuk coba ulang.",
          );
        } finally {
          setBatchAudioStatus(null);
        }
      };

      // Jalankan Visual Video Pixabay & Suara Ardi BERSAMAAN agar Ardi langsung siap dalam hitungan detik!
      await Promise.all([hydrateVisuals(), hydrateArdiVoice()]);

      const finalResolution = resolveProjectSceneAudioMap({
        scenes: workingScenes,
        activeVoiceEngine: targetEngine,
        activeGeminiVoice: latestConfig.geminiVoiceName ?? activeGeminiVoice,
        activeNeuralVoice: targetArdiVoice,
        activeElevenLabsVoice: latestConfig.elevenLabsVoiceId ?? activeElevenLabsVoice,
        activeElevenLabsModel: latestConfig.elevenLabsModelId ?? activeElevenLabsModel,
        hasGeminiKey: geminiConfigured,
        hasElevenLabsKey: elevenLabsConfigured,
        humanVoiceMap: humanVoiceAudioStore.getProjectAudioMap(record.projectId),
        geminiAudioMap: geminiTtsAudioCacheStore.getProjectAudioMap(
          record.projectId,
        ),
        neuralAudioMap: neuralAudioCacheStore.getProjectAudioMap(record.projectId),
        elevenLabsAudioMap: sceneAudioCacheStore.getProjectAudioMap(
          record.projectId,
        ),
      });

      return {
        scenes: workingScenes,
        sceneAudioMap: finalResolution.sceneAudioMap,
      };
    })();

    autoHydratePromiseRef.current = runner;
    try {
      return await runner;
    } finally {
      if (autoHydratePromiseRef.current === runner) {
        autoHydratePromiseRef.current = null;
      }
    }
  };

  useEffect(() => {
    if (!autoRunProduceOnMount || autoRunTriggeredRef.current) {
      return;
    }
    const timer = setTimeout(() => {
      if (autoRunTriggeredRef.current) return;
      autoRunTriggeredRef.current = true;
      lastAutoHydratedProjectIdRef.current = record.projectId;
      onAutoRunConsumed?.();
      void handleAutoProduceVideo();
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRunProduceOnMount]);

  // Saat proyek dibuka di Editor (termasuk setelah reload/StrictMode), otomatis lengkapi Gambar AI & suara Edge Neural Ardi.
  useEffect(() => {
    if (
      autoRunProduceOnMount ||
      lastAutoHydratedProjectIdRef.current === record.projectId
    ) {
      return;
    }
    const timer = setTimeout(() => {
      if (lastAutoHydratedProjectIdRef.current === record.projectId) {
        return;
      }
      lastAutoHydratedProjectIdRef.current = record.projectId;
      void ensureDefaultVisualsAndArdiVoice({
        silentIfAlreadyReady: true,
      });
    }, 180);
    return () => {
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.projectId]);

  const youtubeAutoTimestamps = sceneRanges
    .map((range, idx) => {
      const s = draftScenes[idx];
      return `${formatTimecode(range.startSecond)} ${s?.label ?? `Scene ${idx + 1}`}`;
    })
    .join("\n");

  const publishingHashtags = (() => {
    const tokens = script.topic
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4)
      .slice(0, 4)
      .map((w) => `#${w}`);
    return Array.from(
      new Set([...tokens, "#albetaistudio", "#edukasi", "#kontenviral"]),
    ).join(" ");
  })();

  const handleCopyKitText = async (field: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKitField(field);
      setTimeout(() => {
        setCopiedKitField((prev) => (prev === field ? null : prev));
      }, 2000);
    } catch {
      // Abaikan bila clipboard diblokir.
    }
  };

  const currentCandidates = currentScene
    ? (brollCandidatesByScene[currentScene.sceneNumber] ?? [])
    : [];

  return (
    <div className="space-y-5">
      {/* Header Status Proyek & Save Bar */}
      <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] text-slate-500">
                {record.projectId}
              </span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] ${
                  script.mode === "AI"
                    ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                    : "border-violet-400/25 bg-violet-400/10 text-violet-200"
                }`}
              >
                {script.mode}
              </span>
              {(script.modelUsed ?? script.model) && (
                <span className="rounded border border-cyan-400/25 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[9px] text-cyan-200">
                  {script.modelUsed ?? script.model}
                </span>
              )}
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                  script.approved
                    ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                    : "border-amber-400/30 bg-amber-400/10 text-amber-200"
                }`}
              >
                {script.approved
                  ? "Naskah Disetujui CEO"
                  : "Draf · Menunggu Persetujuan"}
              </span>
              <span className="rounded border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300">
                {visualSummaryLabel}
              </span>
              <span
                className={`rounded border px-2 py-0.5 text-[10px] ${
                  readyAudioCount > 0
                    ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                    : "border-white/10 bg-white/[0.04] text-slate-300"
                }`}
              >
                Audio: {readyAudioCount}/{draftScenes.length}
                {humanVoiceCount > 0 ? ` (${humanVoiceCount} Suara Sendiri)` : ""}
              </span>
              <span
                title={
                  humanFeelReport.suggestions.length > 0
                    ? `Saran: ${humanFeelReport.suggestions.join(" · ")}`
                    : `Kekuatan: ${humanFeelReport.strengths.join(" · ")}`
                }
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                  humanFeelReport.score >= 85
                    ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                    : humanFeelReport.score >= 70
                      ? "border-cyan-400/35 bg-cyan-500/15 text-cyan-200"
                      : "border-amber-400/35 bg-amber-500/15 text-amber-200"
                }`}
              >
                Human-Feel: {humanFeelReport.score}/100 ({humanFeelReport.grade})
              </span>
              {humanFeelReport.clicheCount > 0 && (
                <button
                  type="button"
                  onClick={handlePolishAntiAi}
                  className="inline-flex items-center gap-1 rounded border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-100 transition-colors hover:bg-amber-500/25"
                >
                  <Sparkles size={10} aria-hidden="true" />
                  Poles Anti-AI ({humanFeelReport.clicheCount} Klise)
                </button>
              )}
              {isDirty && (
                <span className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  Perubahan belum disimpan
                </span>
              )}
            </div>
            <h2 className="mt-1.5 truncate text-sm font-semibold text-white sm:text-base">
              {script.topic}
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {draftScenes.length} scene · Gaya {TONE_LABELS_MAP[script.tone]} ·{" "}
              {FORMAT_LABELS_MAP[script.format]} · Target{" "}
              {formatDurationDetailed(script.durationSeconds)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleAutoProduceVideo()}
              disabled={
                Boolean(autoProduceStatus) ||
                Boolean(batchAudioStatus) ||
                Boolean(batchBrollStatus) ||
                Boolean(batchAiImageStatus) ||
                aiImageLoadingScene !== null ||
                generatingAudioScene !== null
              }
              title="Jalankan Poles Anti-AI, B-Roll/Ilustrasi, Voiceover Konsisten, dan Render .webm Otomatis dalam 1 klik"
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-400 via-violet-400 to-cyan-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {autoProduceStatus ? (
                <Loader2
                  size={13}
                  aria-hidden="true"
                  className={reducedMotion ? "" : "animate-spin"}
                />
              ) : (
                <Zap size={13} aria-hidden="true" />
              )}
              1-Klik Hasilkan Video (.webm)
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={!isDirty}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-500 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Save size={13} aria-hidden="true" />
              Simpan
            </button>

            {isWaitingApproval && (
              <button
                type="button"
                onClick={handleSaveAndApprove}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                <CheckCircle2 size={13} aria-hidden="true" />
                {isDirty ? "Simpan & Setujui Naskah" : "Setujui Naskah"}
              </button>
            )}

            <button
              type="button"
              onClick={handleResetChanges}
              disabled={!isDirty}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] px-2.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw size={13} aria-hidden="true" />
              Reset
            </button>
          </div>
        </div>

        {/* Bilah Alat Produksi Terkelompok & Indikator Kesiapan Scene */}
        {(() => {
          const visualReadyCount = draftScenes.filter(
            (s) => s.media && s.media.source !== "gradient",
          ).length;
          return (
            <div className="mt-3.5 grid gap-2.5 rounded-xl border border-white/[0.07] bg-[#080d18] p-3 lg:grid-cols-3">
              {/* Grup 1: Visual Scene */}
              <div className="space-y-1.5 rounded-lg border border-white/[0.06] bg-[#0c1220] p-2.5">
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-bold text-cyan-200">
                    1. Visual ({visualReadyCount}/{draftScenes.length} scene)
                  </span>
                  <span className="font-mono text-[9.5px] text-slate-400">
                    {visualReadyCount === draftScenes.length ? "Lengkap" : "Opsional"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleSearchPixabayVideosAllScenes()}
                    disabled={
                      Boolean(batchBrollStatus) ||
                      brollLoadingScene !== null ||
                      Boolean(batchAiImageStatus)
                    }
                    title={
                      pixabayConfigured
                        ? "Isi seluruh scene dengan Video Pixabay HD relevan topik"
                        : "Isi Pixabay API Key gratis di Pengaturan untuk Video Pixabay"
                    }
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-cyan-400/45 bg-cyan-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/30 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {batchBrollStatus ? (
                      <Loader2
                        size={12}
                        aria-hidden="true"
                        className={reducedMotion ? "" : "animate-spin"}
                      />
                    ) : (
                      <Film size={12} aria-hidden="true" />
                    )}
                    Video Pixabay
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSearchPixabayIllustrationsAllScenes()}
                    disabled={
                      Boolean(batchBrollStatus) ||
                      brollLoadingScene !== null ||
                      Boolean(batchAiImageStatus)
                    }
                    title={
                      pixabayConfigured
                        ? "Isi seluruh scene dengan kategori Ilustrasi Pixabay (vektor & ilustrasi bebas hak cipta)"
                        : "Isi Pixabay API Key gratis di Pengaturan untuk kategori Ilustrasi Pixabay"
                    }
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-100 transition-colors hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {batchBrollStatus ? (
                      <Loader2
                        size={12}
                        aria-hidden="true"
                        className={reducedMotion ? "" : "animate-spin"}
                      />
                    ) : (
                      <Wand2 size={12} aria-hidden="true" />
                    )}
                    Ilustrasi Pixabay
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleGenerateAllAiIllustrations(false)}
                    disabled={
                      Boolean(batchAiImageStatus) ||
                      aiImageLoadingScene !== null ||
                      Boolean(batchBrollStatus)
                    }
                    title={`Buat ${countPlannedAiPanels(draftScenes, aiImageDensity)} panel Gambar AI (${activeAiStyleShortLabel}) relevan topik`}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-fuchsia-400/35 bg-fuchsia-500/15 px-2.5 py-1.5 text-[11px] font-medium text-fuchsia-100 transition-colors hover:bg-fuchsia-500/25 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {batchAiImageStatus ? (
                      <Loader2
                        size={12}
                        aria-hidden="true"
                        className={reducedMotion ? "" : "animate-spin"}
                      />
                    ) : (
                      <Sparkles size={12} aria-hidden="true" />
                    )}
                    Gambar AI · {countPlannedAiPanels(draftScenes, aiImageDensity)}
                  </button>
                </div>
              </div>

              {/* Grup 2: Suara & Rekaman */}
              <div className="space-y-1.5 rounded-lg border border-white/[0.06] bg-[#0c1220] p-2.5">
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-bold text-emerald-200">
                    2. Suara ({readyAudioCount}/{draftScenes.length} scene)
                  </span>
                  <span className="truncate font-mono text-[9.5px] text-slate-400">
                    {activeEngineLabel}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleGenerateVoiceAllScenes()}
                    disabled={
                      Boolean(batchAudioStatus) ||
                      generatingAudioScene !== null ||
                      activeVoiceEngine === "web_speech"
                    }
                    title={`Generate suara narasi ${activeEngineLabel} untuk seluruh scene (scene dengan rekaman/upload suara sendiri dipertahankan)`}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-100 transition-colors hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {batchAudioStatus ? (
                      <Loader2
                        size={12}
                        aria-hidden="true"
                        className={reducedMotion ? "" : "animate-spin"}
                      />
                    ) : (
                      <Mic size={12} aria-hidden="true" />
                    )}
                    Generate Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeleprompterOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-100 transition-colors hover:bg-amber-500/25"
                  >
                    <Mic size={12} aria-hidden="true" />
                    Teleprompter
                  </button>
                </div>
              </div>

              {/* Grup 3: Lanjut & Inspeksi */}
              <div className="space-y-1.5 rounded-lg border border-white/[0.06] bg-[#0c1220] p-2.5">
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span className="font-bold text-violet-200">
                    3. Langkah Lanjutan &amp; Detail
                  </span>
                  <span className="font-mono text-[9.5px] text-slate-400">
                    Siap tayang
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {onOpenThumbnailLab && (
                    <button
                      type="button"
                      onClick={onOpenThumbnailLab}
                      className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-400/35 bg-fuchsia-500/15 px-2.5 py-1.5 text-[11px] font-medium text-fuchsia-100 transition-colors hover:bg-fuchsia-500/25"
                    >
                      <ImageIcon size={12} aria-hidden="true" />
                      Thumbnail
                    </button>
                  )}
                  {onOpenAutoPublish && (
                    <button
                      type="button"
                      onClick={onOpenAutoPublish}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-100 transition-colors hover:bg-emerald-500/25"
                    >
                      <Send size={12} aria-hidden="true" />
                      Auto-Publish
                    </button>
                  )}
                  {animatorTask && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenRoleDrawer("animator", animatorTask.id)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/[0.09]"
                    >
                      <Wand2
                        size={11}
                        aria-hidden="true"
                        className="text-cyan-300"
                      />
                      Animator
                    </button>
                  )}
                  {scriptwriterTask && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenRoleDrawer("scriptwriter", scriptwriterTask.id)
                      }
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/[0.09]"
                    >
                      Task
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Durasi Aktual vs Target Brief */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#080d18] px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <Clock3 size={13} className="text-cyan-300" aria-hidden="true" />
              {syncedAudioSceneCount > 0
                ? "Durasi Timeline (Sinkron Audio):"
                : "Total Durasi Storyboard:"}{" "}
              <strong className="font-mono text-white">
                {syncedAudioSceneCount > 0
                  ? `${formatTimecode(totalEffectiveDuration)} (${formatSceneDurationSeconds(totalEffectiveDuration)})`
                  : formatDurationDetailed(totalDraftDuration)}
              </strong>
            </span>
            {syncedAudioSceneCount > 0 && (
              <>
                <span className="text-slate-600">|</span>
                <span className="text-slate-400">
                  Draf Naskah:{" "}
                  <strong className="font-mono text-slate-200">
                    {formatDurationDetailed(totalDraftDuration)}
                  </strong>
                </span>
              </>
            )}
            <span className="text-slate-600">|</span>
            <span className="text-slate-400">
              Target Brief:{" "}
              <strong className="font-mono text-slate-200">
                {formatDurationDetailed(script.durationSeconds)}
              </strong>
            </span>
            {durationDiff === 0 ? (
              hasSignificantAudioTargetGap ? (
                <span
                  title={`Draf naskah sesuai target QC (${script.durationSeconds}d), namun durasi aktual audio voiceover ${audioTargetDiff > 0 ? "lebih panjang" : "lebih singkat"} ${Math.abs(audioTargetDiff).toFixed(1)} detik dari target brief. Tambahkan/kurangi teks narasi atau atur kecepatan suara bila ingin lebih dekat ke target.`}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-200"
                >
                  <AlertCircle size={11} aria-hidden="true" />
                  Draf sesuai QC · Audio{" "}
                  {audioTargetDiff > 0
                    ? `+${audioTargetDiff.toFixed(1)}d`
                    : `${audioTargetDiff.toFixed(1)}d`}{" "}
                  dari target
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                  <CheckCircle2 size={11} aria-hidden="true" />
                  Sesuai target QC
                </span>
              )
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                <AlertCircle size={11} aria-hidden="true" />
                Selisih {durationDiff > 0 ? `+${durationDiff}d` : `${durationDiff}d`}{" "}
                dari target brief
              </span>
            )}
          </div>

          {durationDiff !== 0 && (
            <button
              type="button"
              onClick={handleRebalanceDuration}
              className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-100 transition-colors hover:bg-cyan-500/20"
            >
              <SlidersHorizontal size={12} aria-hidden="true" />
              Sesuaikan Proporsional ke{" "}
              {formatDurationDetailed(script.durationSeconds)}
            </button>
          )}
        </div>

        {/* Bar Pemilih Mesin Suara Utama (Voice Engine Selector) */}
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-violet-400/20 bg-[#080d18] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Volume2 size={14} className="text-violet-300" aria-hidden="true" />
            <label
              htmlFor="editor-voice-engine-select"
              className="text-[11px] font-semibold text-slate-200"
            >
              Mesin Suara Utama:
            </label>
          </div>
          <select
            id="editor-voice-engine-select"
            value={activeVoiceEngine}
            onChange={(event) =>
              handleMediaConfigChange({
                voiceEngine: event.target.value as VoiceEngineId,
              })
            }
            className="min-w-[240px] flex-1 rounded-md border border-white/[0.12] bg-[#0c1220] px-2.5 py-1.5 text-[11px] font-medium text-white focus:border-violet-400/60 focus:outline-none sm:flex-initial"
          >
            {VOICE_ENGINE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          {activeVoiceEngine === "gemini_tts" && (
            <select
              aria-label="Pilih karakter suara Gemini AI"
              value={activeGeminiVoice}
              onChange={(event) =>
                handleMediaConfigChange({
                  geminiVoiceName: event.target.value as GeminiTtsVoiceName,
                })
              }
              className="rounded-md border border-violet-400/30 bg-[#0c1220] px-2.5 py-1.5 text-[11px] text-violet-100 focus:border-violet-400/60 focus:outline-none"
            >
              {GEMINI_TTS_VOICE_PRESETS.map((preset) => (
                <option key={preset.voiceName} value={preset.voiceName}>
                  {preset.label}
                </option>
              ))}
            </select>
          )}

          {activeVoiceEngine === "edge_neural" && (
            <select
              aria-label="Pilih suara Edge Neural TTS"
              value={activeNeuralVoice}
              onChange={(event) =>
                handleMediaConfigChange({
                  neuralVoiceId: event.target.value as NeuralVoiceId,
                })
              }
              className="rounded-md border border-emerald-400/30 bg-[#0c1220] px-2.5 py-1.5 text-[11px] text-emerald-100 focus:border-emerald-400/60 focus:outline-none"
            >
              {NEURAL_VOICE_PRESETS.map((preset) => (
                <option key={preset.voiceId} value={preset.voiceId}>
                  {preset.label}
                </option>
              ))}
            </select>
          )}

          {activeVoiceEngine === "elevenlabs" && (
            <select
              aria-label="Pilih suara ElevenLabs"
              value={activeElevenLabsVoice}
              onChange={(event) =>
                handleMediaConfigChange({
                  elevenLabsVoiceId: event.target.value,
                })
              }
              className="rounded-md border border-cyan-400/30 bg-[#0c1220] px-2.5 py-1.5 text-[11px] text-cyan-100 focus:border-cyan-400/60 focus:outline-none"
            >
              {ELEVENLABS_VOICE_PRESETS.map((preset) => (
                <option key={preset.voiceId} value={preset.voiceId}>
                  {preset.label}
                </option>
              ))}
            </select>
          )}

          {((activeVoiceEngine === "gemini_tts" && !geminiConfigured) ||
            (activeVoiceEngine === "elevenlabs" && !elevenLabsConfigured)) &&
            onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="ml-auto rounded-md border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-100 transition-colors hover:bg-amber-500/25"
              >
                Atur API Key di Pengaturan
              </button>
            )}
        </div>

        {autoProduceStatus && (
          <p
            role="status"
            className="mt-3 flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-100"
          >
            <Loader2
              size={14}
              aria-hidden="true"
              className={reducedMotion ? "" : "animate-spin"}
            />
            {autoProduceStatus}
          </p>
        )}

        {batchBrollStatus && (
          <p
            role="status"
            className="mt-3 flex items-center gap-2 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100"
          >
            <Loader2
              size={14}
              aria-hidden="true"
              className={reducedMotion ? "" : "animate-spin"}
            />
            {batchBrollStatus}
          </p>
        )}

        {batchAiImageStatus && (
          <p
            role="status"
            className="mt-3 flex items-center gap-2 rounded-lg border border-fuchsia-400/30 bg-fuchsia-500/10 px-3 py-2 text-xs text-fuchsia-100"
          >
            <Loader2
              size={14}
              aria-hidden="true"
              className={reducedMotion ? "" : "animate-spin"}
            />
            {batchAiImageStatus}
          </p>
        )}

        {aiImageFallbackNotice && !batchAiImageStatus && (
          <div
            role="status"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-400/35 bg-violet-500/10 px-3 py-2 text-xs text-violet-100"
          >
            <span className="flex items-center gap-1.5">
              <Sparkles size={14} className="shrink-0 text-violet-300" aria-hidden="true" />
              <span>{aiImageFallbackNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setAiImageFallbackNotice(null)}
              className="shrink-0 rounded border border-violet-400/30 bg-violet-400/10 px-2 py-0.5 text-[10px] font-medium text-violet-100 transition-colors hover:bg-violet-400/20"
            >
              Tutup
            </button>
          </div>
        )}

        {brollFeedback && !batchBrollStatus && !batchAiImageStatus && (
          <p
            role="status"
            className="mt-3 flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100"
          >
            <CheckCircle2 size={14} className="shrink-0" aria-hidden="true" />
            {brollFeedback}
          </p>
        )}

        {brollError && (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-100"
          >
            <span className="flex items-center gap-1.5">
              <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
              <span>{brollError}</span>
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              {!brollConfigured &&
                onOpenSettings &&
                /pixabay|pexels|b-roll/i.test(brollError) && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="rounded-md border border-amber-300/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-400/25"
                  >
                    Buka Pengaturan B-Roll
                  </button>
                )}
              <button
                type="button"
                onClick={() => setBrollError(null)}
                className="rounded border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-100 transition-colors hover:bg-amber-400/20"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {batchAudioStatus && (
          <p
            role="status"
            className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100"
          >
            <Loader2
              size={14}
              aria-hidden="true"
              className={reducedMotion ? "" : "animate-spin"}
            />
            {batchAudioStatus}
          </p>
        )}

        {audioFeedback && !batchAudioStatus && (
          <p
            role="status"
            className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100"
          >
            <CheckCircle2 size={14} aria-hidden="true" />
            {audioFeedback}
          </p>
        )}

        {(hasMixedGeminiFallback ||
          (activeVoiceEngine === "gemini_tts" && hasPartialAudioCoverage)) &&
          !batchAudioStatus && (
            <div
              role="status"
              className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-100"
            >
              <span className="flex items-center gap-1.5">
                <AlertCircle size={14} className="shrink-0 text-amber-300" aria-hidden="true" />
                <span>
                  {hasMixedGeminiFallback
                    ? "Kuota Gemini TTS terbatas pada sebagian scene — klik untuk menyamakan seluruh scene ke 1 suara konsisten."
                    : `Baru ${readyAudioCount}/${draftScenes.length} scene memiliki audio ${activeEngineLabel}. Samakan semua scene ke Edge Neural agar karakter suara konsisten penuh.`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void handleUnifyAllScenesToEdge()}
                disabled={Boolean(batchAudioStatus) || generatingAudioScene !== null}
                className="shrink-0 inline-flex items-center gap-1.5 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/30 disabled:opacity-45"
              >
                <Sparkles size={12} aria-hidden="true" />
                Samakan Semua Scene ke Edge Neural ({getNeuralVoiceLabel(recommendedEdgeVoice)})
              </button>
            </div>
          )}

        {audioNotice && !batchAudioStatus && (
          <div
            role="status"
            className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100"
          >
            <span className="flex items-center gap-1.5">
              <Sparkles size={14} className="shrink-0 text-cyan-300" aria-hidden="true" />
              <span>{audioNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setAudioNotice(null)}
              className="shrink-0 rounded border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-medium text-cyan-100 transition-colors hover:bg-cyan-400/20"
            >
              Tutup
            </button>
          </div>
        )}

        {audioError && (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-100"
          >
            <span className="flex items-center gap-1.5">
              <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
              {audioError}
            </span>
          </div>
        )}

        {savedReviewNotice && (
          <div
            role="status"
            className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3.5 py-2.5 text-xs text-emerald-100"
          >
            <div className="flex min-w-0 items-center gap-2">
              <CheckCircle2 size={15} className="shrink-0 text-emerald-300" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-bold text-white">
                  Hasil Tersimpan &amp; Menunggu Cek Anda (Gate 2)
                </p>
                <p className="truncate text-[11px] text-emerald-200/90">
                  File <span className="font-mono">{savedReviewNotice.savedPath}</span>{" "}
                  ({savedReviewNotice.mode === "backend" ? "Tersimpan di disk output/" : "Tersimpan di sesi browser"}) — belum di-upload otomatis sebelum Anda ACC.
                </p>
              </div>
            </div>
            {onOpenAutoPublish && (
              <button
                type="button"
                onClick={onOpenAutoPublish}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-300"
              >
                <Send size={13} aria-hidden="true" />
                Cek Hasil &amp; Up Otomatis
              </button>
            )}
          </div>
        )}

        {saveMessage && (
          <p
            role="status"
            className="mt-3 flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
          >
            <CheckCircle2 size={14} aria-hidden="true" />
            {saveMessage}
          </p>
        )}

        {saveError && (
          <p
            role="alert"
            className="mt-3 flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
          >
            <AlertCircle size={14} aria-hidden="true" />
            {saveError}
          </p>
        )}
      </section>

      {/* Input tersembunyi untuk Upload Audio (.mp3/.wav) per Scene */}
      <input
        ref={audioUploadInputRef}
        type="file"
        accept=".mp3,.wav,audio/mpeg,audio/wav,audio/x-wav,audio/*"
        onChange={handleAudioFileUpload}
        className="hidden"
        aria-label="Unggah berkas audio mp3 atau wav untuk scene"
      />

      {/* Interactive Video Preview Player & Ekspor Video Browser */}
      <VideoPreviewPlayer
        projectId={record.projectId}
        topic={script.topic}
        scenes={draftScenes}
        animationPlan={animationPlan}
        tone={script.tone}
        activeSceneIndex={safeIndex}
        onActiveSceneIndexChange={setActiveSceneIndex}
        mediaConfig={mediaConfig}
        onMediaConfigChange={handleMediaConfigChange}
        sceneAudioMap={sceneAudioMap}
        onAudioDurationMeasured={handleAudioDurationMeasured}
        hasMixedGeminiFallback={hasMixedGeminiFallback}
        hasPartialAudioCoverage={hasPartialAudioCoverage}
        staleCharacterAudioCount={staleCharacterAudioCount}
        recommendedEdgeVoice={recommendedEdgeVoice}
        isBatchGeneratingAudio={Boolean(batchAudioStatus)}
        onUnifyAllScenesToEdge={() => void handleUnifyAllScenesToEdge()}
        geminiConfigured={geminiConfigured}
        elevenLabsConfigured={elevenLabsConfigured}
        generatingAudioScene={generatingAudioScene}
        onGenerateSceneAudio={(idx) =>
          void handleGenerateVoiceForScene(
            idx,
            Boolean(sceneAudioMap[draftScenes[idx]?.sceneNumber ?? -1]),
          )
        }
        onOpenSettings={onOpenSettings}
        reducedMotion={reducedMotion}
        onPrepareBeforeRender={(opts) => ensureDefaultVisualsAndArdiVoice(opts)}
        isGeneratingAiVisuals={Boolean(batchAiImageStatus)}
        aiVisualStatusLabel={batchAiImageStatus}
        aiVisualNotice={aiImageFallbackNotice}
        onGenerateComicAiVisuals={(useLetterbox16x9) =>
          void handleGenerateAllAiIllustrations(
            true,
            aiImageStyle,
            useLetterbox16x9 ? "16:9" : mediaConfig.aspectRatio,
            aiImageDensity,
          )
        }
        illustrationCategory={illustrationCategory}
        onIllustrationCategoryChange={handleIllustrationCategoryChange}
        aiImageStyle={aiImageStyle}
        onAiImageStyleChange={handleAiImageStyleChangeAndAutoApply}
        aiImageDensity={aiImageDensity}
        onAiImageDensityChange={setAiImageDensity}
        isGeneratingPixabayVisuals={Boolean(batchBrollStatus)}
        pixabayVisualStatusLabel={batchBrollStatus}
        pixabayConfigured={pixabayConfigured}
        onGeneratePixabayVideos={(density) =>
          void handleSearchPixabayVideosAllScenes(density)
        }
        onGeneratePixabayIllustrations={(density) =>
          void handleSearchPixabayIllustrationsAllScenes(density)
        }
        onGenerateAiIllustrations={({ useLetterbox16x9, density, styleId }) =>
          void handleGenerateAllAiIllustrations(
            true,
            styleId ?? aiImageStyle,
            useLetterbox16x9 ? "16:9" : mediaConfig.aspectRatio,
            density,
          )
        }
        onVideoExported={handleVideoExported}
        onOpenAssets={onOpenAssets}
        onOpenAutoPublish={onOpenAutoPublish}
        onSceneMoodOverride={(idx, patch) => {
          updateSceneAt(
            idx,
            {
              scene_mood: patch.scene_mood,
              ...(patch.energy_level !== undefined
                ? { energy_level: patch.energy_level }
                : {}),
            },
            true,
          );
        }}
      />

      {/* Split Workspace: Daftar Scene Storyboard + Media B-Roll & Form Editor */}
      <div className="grid items-start gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        {/* Kiri: Daftar Scene Storyboard */}
        <section
          aria-label="Daftar scene storyboard"
          className="rounded-xl border border-white/[0.07] bg-[#0c1220]"
        >
          <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Daftar Scene ({draftScenes.length})
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Klik scene untuk menyunting naskah, B-Roll &amp; suara
              </p>
            </div>
            <span className="font-mono text-[11px] text-cyan-200">
              {formatTimecode(
                syncedAudioSceneCount > 0
                  ? totalEffectiveDuration
                  : totalDraftDuration,
              )}
            </span>
          </div>

          <ol className="office-scrollbar max-h-[620px] space-y-2 overflow-y-auto p-3">
            {draftScenes.map((scene, idx) => {
              const selected = idx === safeIndex;
              const range = sceneRanges[idx];
              const mediaBadge = describeSceneMediaBadge(scene.media);
              const isSceneSpeaking = speakingSceneNumber === scene.sceneNumber;
              const isSceneRecording =
                recordingSceneNumber === scene.sceneNumber;
              const sceneAudio = sceneAudioMap[scene.sceneNumber];
              const hasSceneAudio = Boolean(sceneAudio);
              const hasHumanAudio = Boolean(humanVoiceMap[scene.sceneNumber]);
              const autoEmotion = detectSceneVoiceEmotion(scene, script.tone);
              const autoEmotionMeta = getVoiceEmotionMeta(autoEmotion);
              const activeEmotion = resolveSceneVoiceEmotion(
                scene,
                script.tone,
              );
              const activeEmotionMeta = getVoiceEmotionMeta(activeEmotion);
              const isManualEmotion = Boolean(scene.voiceEmotion);
              const resolvedAnim = resolveSceneAnimation(
                scene,
                idx,
                draftScenes.length,
                { animationPlan, tone: script.tone, format: script.format },
              );
              const isManualAnim = Boolean(
                scene.animation && Object.keys(scene.animation).length > 0,
              );

              return (
                <li key={scene.sceneNumber}>
                  <div
                    className={`rounded-lg border transition-colors ${
                      selected
                        ? "border-violet-400/55 bg-violet-500/15"
                        : "border-white/[0.06] bg-[#080d18] hover:border-white/15 hover:bg-white/[0.03]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveSceneIndex(idx)}
                      aria-current={selected ? "step" : undefined}
                      className="w-full px-3 pt-2.5 pb-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-white">
                          {scene.sceneNumber}. {scene.label || "(Tanpa judul)"}
                        </span>
                        <span
                          title={
                            range?.isAudioSynced
                              ? `Durasi sinkron audio: ${formatSceneDurationSeconds(range.durationSeconds)} (draf naskah: ${scene.durationSeconds}d)`
                              : `Durasi naskah: ${scene.durationSeconds}d`
                          }
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                            range?.isAudioSynced
                              ? "border border-cyan-400/30 bg-cyan-500/15 text-cyan-200"
                              : "bg-white/[0.06] text-cyan-200"
                          }`}
                        >
                          {formatSceneDurationSeconds(
                            range?.durationSeconds ?? scene.durationSeconds,
                          )}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] text-slate-500">
                          {range
                            ? `${formatTimecode(range.startSecond)} – ${formatTimecode(range.endSecond)}`
                            : "00:00"}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.2 text-[9px] font-medium ${mediaBadge.className}`}
                        >
                          {mediaBadge.label}
                        </span>
                        <span
                          title={
                            isManualEmotion
                              ? `Emosi manual: ${activeEmotionMeta.label}`
                              : `Emosi otomatis: ${activeEmotionMeta.label}`
                          }
                          className={`rounded border px-1.5 py-0.2 text-[9px] font-medium ${activeEmotionMeta.badgeClass}`}
                        >
                          {isManualEmotion ? "" : "Auto · "}
                          {activeEmotionMeta.shortLabel}
                        </span>
                        {scene.voiceDirection?.trim() && (
                          <span
                            title={`Arahan suara: ${scene.voiceDirection.trim()}`}
                            className="rounded border border-indigo-400/35 bg-indigo-500/15 px-1.5 py-0.2 text-[9px] font-medium text-indigo-200"
                          >
                            Arahan
                          </span>
                        )}
                        <span
                          title={`Animator AI · Kamera: ${getCameraMotionLabel(resolvedAnim.cameraMotion)}, Teks: ${getTextAnimationLabel(resolvedAnim.textAnimation)}, Transisi: ${getTransitionOutLabel(resolvedAnim.transitionOut)}, Overlay: ${getMotionOverlayLabel(resolvedAnim.motionOverlay)}`}
                          className={`rounded border px-1.5 py-0.2 text-[9px] font-medium ${
                            isManualAnim
                              ? "border-fuchsia-400/35 bg-fuchsia-500/15 text-fuchsia-200"
                              : "border-cyan-400/25 bg-cyan-500/10 text-cyan-200"
                          }`}
                        >
                          {isManualAnim ? "Manual · " : "Anim · "}
                          {getCameraMotionLabel(resolvedAnim.cameraMotion)}
                        </span>
                        {sceneAudio && (
                          <span
                            title={sceneAudio.detailLabel}
                            className={`rounded border px-1.5 py-0.2 text-[9px] font-semibold ${
                              hasHumanAudio
                                ? "border-amber-400/35 bg-amber-500/15 text-amber-200"
                                : sceneAudio.origin === "gemini_tts"
                                  ? "border-violet-400/35 bg-violet-500/15 text-violet-200"
                                  : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                            }`}
                          >
                            {sceneAudio.badgeLabel}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-slate-400">
                        {scene.narration || "Belum ada narasi"}
                      </p>
                    </button>

                    {/* Pemilih Emosi Suara per Scene (Otomatis / Manual) */}
                    <div className="flex items-center justify-between gap-2 border-t border-white/[0.04] px-2.5 py-1.5">
                      <label
                        htmlFor={`scene-emotion-${scene.sceneNumber}`}
                        className="shrink-0 text-[10px] font-medium text-slate-400"
                      >
                        Emosi Suara
                      </label>
                      <select
                        id={`scene-emotion-${scene.sceneNumber}`}
                        value={scene.voiceEmotion ?? ""}
                        onChange={(event) => {
                          const raw = event.target.value;
                          updateSceneAt(
                            idx,
                            {
                              voiceEmotion: raw
                                ? (raw as VoiceEmotion)
                                : undefined,
                            },
                            true,
                          );
                        }}
                        className="min-w-0 flex-1 rounded border border-white/[0.09] bg-[#0c1220] px-1.5 py-0.5 text-[10px] text-slate-200 focus:border-violet-400/60 focus:outline-none"
                      >
                        <option value="">
                          Otomatis ({autoEmotionMeta.shortLabel})
                        </option>
                        {VOICE_EMOTION_PRESETS.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Quick Scene Actions: B-Roll, AI Voice, Rekam Mic, Upload Audio & Uji Suara */}
                    <div className="flex flex-wrap items-center justify-between gap-1 border-t border-white/[0.05] px-2.5 py-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSceneIndex(idx);
                            void handleSearchBrollForScene(idx, "auto");
                          }}
                          disabled={
                            brollLoadingScene === scene.sceneNumber ||
                            Boolean(batchBrollStatus)
                          }
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-cyan-200 transition-colors hover:bg-cyan-500/15 disabled:opacity-40"
                        >
                          {brollLoadingScene === scene.sceneNumber ? (
                            <Loader2
                              size={10}
                              aria-hidden="true"
                              className={reducedMotion ? "" : "animate-spin"}
                            />
                          ) : (
                            <Search size={10} aria-hidden="true" />
                          )}
                          B-Roll
                        </button>

                        {activeVoiceEngine !== "web_speech" && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSceneIndex(idx);
                              void handleGenerateVoiceForScene(
                                idx,
                                hasSceneAudio && !hasHumanAudio,
                              );
                            }}
                            disabled={
                              generatingAudioScene === scene.sceneNumber ||
                              Boolean(batchAudioStatus) ||
                              isSceneRecording
                            }
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-emerald-200 transition-colors hover:bg-emerald-500/15 disabled:opacity-40"
                          >
                            {generatingAudioScene === scene.sceneNumber ? (
                              <Loader2
                                size={10}
                                aria-hidden="true"
                                className={reducedMotion ? "" : "animate-spin"}
                              />
                            ) : (
                              <Sparkles size={10} aria-hidden="true" />
                            )}
                            {hasSceneAudio && !hasHumanAudio
                              ? "Regen AI"
                              : activeVoiceEngine === "gemini_tts"
                                ? "Gemini"
                                : activeVoiceEngine === "elevenlabs"
                                  ? "ElevenLabs"
                                  : "Neural"}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setActiveSceneIndex(idx);
                            void handleToggleRecordMicForScene(
                              scene.sceneNumber,
                            );
                          }}
                          disabled={
                            Boolean(batchAudioStatus) ||
                            generatingAudioScene === scene.sceneNumber
                          }
                          title={
                            isSceneRecording
                              ? "Hentikan rekaman mikrofon"
                              : `Rekam suara sendiri untuk Scene ${scene.sceneNumber}`
                          }
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-40 ${
                            isSceneRecording
                              ? "bg-rose-500/25 text-rose-200 ring-1 ring-rose-400/50"
                              : "text-amber-200 hover:bg-amber-500/15"
                          }`}
                        >
                          {isSceneRecording ? (
                            <>
                              <Square size={9} aria-hidden="true" />
                              Stop ({formatTimecode(recordingElapsedSec)})
                            </>
                          ) : (
                            <>
                              <Mic size={10} aria-hidden="true" />
                              Rekam Mic
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setActiveSceneIndex(idx);
                            handleTriggerAudioUploadForScene(scene.sceneNumber);
                          }}
                          disabled={isSceneRecording}
                          title={`Upload berkas audio .mp3 atau .wav untuk Scene ${scene.sceneNumber}`}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-violet-200 transition-colors hover:bg-violet-500/15 disabled:opacity-40"
                        >
                          <FileAudio size={10} aria-hidden="true" />
                          Upload Audio
                        </button>

                        {hasHumanAudio && (
                          <button
                            type="button"
                            onClick={() =>
                              handleRemoveHumanVoice(scene.sceneNumber)
                            }
                            title={`Hapus suara manusia Scene ${scene.sceneNumber}`}
                            aria-label={`Hapus suara manusia Scene ${scene.sceneNumber}`}
                            className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium text-rose-300 transition-colors hover:bg-rose-500/15"
                          >
                            <Trash2 size={10} aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {(hasSceneAudio || isTtsSupported()) && (
                        <button
                          type="button"
                          onClick={() => handleSpeakScene(scene)}
                          disabled={isSceneRecording}
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-40 ${
                            isSceneSpeaking
                              ? "bg-amber-500/20 text-amber-200"
                              : "text-slate-300 hover:bg-white/[0.07] hover:text-white"
                          }`}
                        >
                          {isSceneSpeaking ? (
                            <>
                              <Square size={9} aria-hidden="true" />
                              Stop
                            </>
                          ) : (
                            <>
                              <Volume2 size={10} aria-hidden="true" />
                              {hasSceneAudio ? "Putar" : "Uji Suara"}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Kanan: Visual B-Roll Controls + Form Penyuntingan Scene */}
        {currentScene && (
          <section className="space-y-4">
            {/* Panel Visual B-Roll & Media Scene Aktif */}
            <div className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                <div className="flex items-center gap-2">
                  <Video
                    size={14}
                    className="text-cyan-300"
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-semibold text-white">
                    Visual B-Roll &amp; Latar — Scene {currentScene.sceneNumber}
                  </h3>
                  <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    {currentRange
                      ? `${formatTimecode(currentRange.startSecond)}–${formatTimecode(currentRange.endSecond)}`
                      : `${currentScene.durationSeconds}d`}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSceneIndex(Math.max(0, safeIndex - 1))
                    }
                    disabled={safeIndex === 0}
                    aria-label="Scene sebelumnya"
                    className="flex size-7 items-center justify-center rounded-md border border-white/10 bg-[#080d18] text-slate-300 hover:bg-white/[0.06] disabled:opacity-35"
                  >
                    <ChevronLeft size={14} aria-hidden="true" />
                  </button>
                  <span className="px-1.5 font-mono text-[11px] text-slate-300">
                    {safeIndex + 1}/{draftScenes.length}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSceneIndex(
                        Math.min(draftScenes.length - 1, safeIndex + 1),
                      )
                    }
                    disabled={safeIndex >= draftScenes.length - 1}
                    aria-label="Scene berikutnya"
                    className="flex size-7 items-center justify-center rounded-md border border-white/10 bg-[#080d18] text-slate-300 hover:bg-white/[0.06] disabled:opacity-35"
                  >
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Kategori Visual 3 Sumber Utama (Video Pixabay vs Ilustrasi Pixabay vs Gambar AI) */}
              <div className="mt-3.5 space-y-3 rounded-lg border border-white/[0.08] bg-[#080d18] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="Kategori sumber visual"
                    className="inline-flex flex-wrap rounded-lg border border-white/10 bg-[#0c1220] p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={illustrationCategory === "pixabay_video"}
                      onClick={() => setIllustrationCategory("pixabay_video")}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        illustrationCategory === "pixabay_video"
                          ? "border border-cyan-400/45 bg-cyan-500/25 text-cyan-100"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      1. Video Pixabay
                    </button>
                    <button
                      type="button"
                      aria-pressed={illustrationCategory === "pixabay"}
                      onClick={() => setIllustrationCategory("pixabay")}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        illustrationCategory === "pixabay"
                          ? "border border-emerald-400/45 bg-emerald-500/25 text-emerald-100"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      2. Ilustrasi Pixabay
                    </button>
                    <button
                      type="button"
                      aria-pressed={illustrationCategory === "ai_image"}
                      onClick={() => handleIllustrationCategoryChange("ai_image")}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        illustrationCategory === "ai_image"
                          ? "border border-fuchsia-400/45 bg-fuchsia-500/25 text-fuchsia-100"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      3. Gambar AI
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-400">
                      Kepadatan Panel:
                    </span>
                    {AI_IMAGE_DENSITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.description}
                        aria-pressed={aiImageDensity === opt.id}
                        onClick={() => setAiImageDensity(opt.id)}
                        className={`rounded-md border px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                          aiImageDensity === opt.id
                            ? "border-cyan-400/55 bg-cyan-500/20 text-cyan-100"
                            : "border-white/10 bg-[#0c1220] text-slate-400 hover:text-white"
                        }`}
                      >
                        {opt.shortLabel}
                      </button>
                    ))}
                    <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                      {countPlannedAiPanels(draftScenes, aiImageDensity)} panel
                    </span>
                  </div>
                </div>

                {illustrationCategory === "pixabay_video" ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSearchPixabayVideosAllScenes()}
                      disabled={
                        brollLoadingScene !== null ||
                        Boolean(batchBrollStatus) ||
                        Boolean(batchAiImageStatus)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/45 bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/30 disabled:opacity-45"
                    >
                      {batchBrollStatus ? (
                        <Loader2
                          size={13}
                          aria-hidden="true"
                          className={reducedMotion ? "" : "animate-spin"}
                        />
                      ) : (
                        <Film size={13} aria-hidden="true" />
                      )}
                      Isi Video Pixabay ({countPlannedAiPanels(draftScenes, aiImageDensity)} Klip · Semua Scene)
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void handleSearchPixabayVideosForScene(safeIndex)
                      }
                      disabled={
                        brollLoadingScene === currentScene.sceneNumber ||
                        Boolean(batchBrollStatus) ||
                        Boolean(batchAiImageStatus)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-100 transition-colors hover:bg-sky-500/25 disabled:opacity-45"
                    >
                      {brollLoadingScene === currentScene.sceneNumber ? (
                        <Loader2
                          size={13}
                          aria-hidden="true"
                          className={reducedMotion ? "" : "animate-spin"}
                        />
                      ) : (
                        <Search size={13} aria-hidden="true" />
                      )}
                      Cari Video Pixabay (Scene Ini)
                    </button>
                  </div>
                ) : illustrationCategory === "pixabay" ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSearchPixabayIllustrationsAllScenes()}
                      disabled={
                        brollLoadingScene !== null ||
                        Boolean(batchBrollStatus) ||
                        Boolean(batchAiImageStatus)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/30 disabled:opacity-45"
                    >
                      {batchBrollStatus ? (
                        <Loader2
                          size={13}
                          aria-hidden="true"
                          className={reducedMotion ? "" : "animate-spin"}
                        />
                      ) : (
                        <Sparkles size={13} aria-hidden="true" />
                      )}
                      Isi Ilustrasi Pixabay ({countPlannedAiPanels(draftScenes, aiImageDensity)} Panel · Semua Scene)
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void handleSearchPixabayIllustrationsForScene(safeIndex)
                      }
                      disabled={
                        brollLoadingScene === currentScene.sceneNumber ||
                        Boolean(batchBrollStatus) ||
                        Boolean(batchAiImageStatus)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-teal-400/40 bg-teal-500/15 px-3 py-1.5 text-xs font-semibold text-teal-100 transition-colors hover:bg-teal-500/25 disabled:opacity-45"
                    >
                      {brollLoadingScene === currentScene.sceneNumber ? (
                        <Loader2
                          size={13}
                          aria-hidden="true"
                          className={reducedMotion ? "" : "animate-spin"}
                        />
                      ) : (
                        <Search size={13} aria-hidden="true" />
                      )}
                      Cari Ilustrasi Pixabay (Scene Ini)
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSearchBrollAllScenes()}
                      disabled={
                        brollLoadingScene !== null ||
                        Boolean(batchBrollStatus) ||
                        Boolean(batchAiImageStatus)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25 disabled:opacity-45"
                    >
                      <Video size={13} aria-hidden="true" />
                      B-Roll Video/Foto (Semua)
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void handleSearchBrollForScene(safeIndex, "auto")
                      }
                      disabled={
                        brollLoadingScene === currentScene.sceneNumber ||
                        Boolean(batchBrollStatus) ||
                        Boolean(batchAiImageStatus)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0c1220] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/35 hover:text-white disabled:opacity-45"
                    >
                      <Search size={13} aria-hidden="true" />
                      B-Roll (Scene Ini)
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void handleSearchBrollForScene(safeIndex, "image")
                      }
                      disabled={
                        brollLoadingScene === currentScene.sceneNumber ||
                        Boolean(batchBrollStatus)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0c1220] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/35 hover:text-white disabled:opacity-45"
                    >
                      <ImageIcon size={13} aria-hidden="true" />
                      Cari Foto HD
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleGenerateAllAiIllustrations(false)}
                      disabled={
                        aiImageLoadingScene !== null ||
                        Boolean(batchAiImageStatus) ||
                        Boolean(batchBrollStatus)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-400/45 bg-fuchsia-500/20 px-3 py-1.5 text-xs font-semibold text-fuchsia-100 transition-colors hover:bg-fuchsia-500/30 disabled:opacity-45"
                    >
                      {batchAiImageStatus ? (
                        <Loader2
                          size={13}
                          aria-hidden="true"
                          className={reducedMotion ? "" : "animate-spin"}
                        />
                      ) : (
                        <Sparkles size={13} aria-hidden="true" />
                      )}
                      Buat Gambar AI ({countPlannedAiPanels(draftScenes, aiImageDensity)} Panel Relevan Topik)
                    </button>

                    <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-fuchsia-200">
                      <span>Gaya:</span>
                      <select
                        aria-label="Pilih Gaya Ilustrasi AI"
                        value={aiImageStyle}
                        onChange={(event) =>
                          setAiImageStyle(event.target.value as AiImageStyleId)
                        }
                        disabled={
                          aiImageLoadingScene !== null || Boolean(batchAiImageStatus)
                        }
                        className="rounded-lg border border-fuchsia-400/35 bg-[#0c1220] px-2.5 py-1.5 text-xs text-fuchsia-100 outline-none focus:border-fuchsia-400"
                      >
                        {customAiStyles.length > 0 && (
                          <optgroup label="★ Gaya Referensi Saya (Custom)">
                            {customAiStyles.map((custom) => (
                              <option key={custom.id} value={custom.id}>
                                ★ {custom.label} (Referensi Custom)
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {AI_IMAGE_STYLE_GROUPS.map((group) => (
                          <optgroup key={group.id} label={group.label}>
                            {AI_IMAGE_STYLE_PRESETS.filter(
                              (styleOpt) => styleOpt.groupId === group.id,
                            ).map((styleOpt) => (
                              <option key={styleOpt.id} value={styleOpt.id}>
                                {styleOpt.isReferenceCore ? "★ " : ""}
                                {styleOpt.label}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        void handleGenerateAiIllustrationForScene(
                          safeIndex,
                          currentScene.media?.source === "ai_generated",
                        )
                      }
                      disabled={
                        aiImageLoadingScene === currentScene.sceneNumber ||
                        Boolean(batchAiImageStatus)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/40 bg-violet-500/20 px-3 py-1.5 text-xs font-semibold text-violet-100 transition-colors hover:bg-violet-500/30 disabled:opacity-45"
                    >
                      {aiImageLoadingScene === currentScene.sceneNumber ? (
                        <Loader2
                          size={13}
                          aria-hidden="true"
                          className={reducedMotion ? "" : "animate-spin"}
                        />
                      ) : (
                        <RotateCcw size={13} aria-hidden="true" />
                      )}
                      {currentScene.media?.source === "ai_generated"
                        ? "Regenerate Scene Ini"
                        : "Buat Gambar AI (Scene Ini)"}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleAddAiPanelToScene(safeIndex)}
                      disabled={
                        panelLoadingKey !== null ||
                        aiImageLoadingScene !== null ||
                        Boolean(batchAiImageStatus) ||
                        (currentScene.mediaSequence?.length ?? 0) >= 4
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/25 disabled:opacity-45"
                    >
                      {panelLoadingKey?.startsWith(`${currentScene.sceneNumber}:`) ? (
                        <Loader2
                          size={13}
                          aria-hidden="true"
                          className={reducedMotion ? "" : "animate-spin"}
                        />
                      ) : (
                        <Plus size={13} aria-hidden="true" />
                      )}
                      + Tambah 1 Panel AI (Scene Ini)
                    </button>
                  </div>
                )}

                {/* Upload Lokal & Reset Gradien */}
                <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*"
                    onChange={handleLocalFileUpload}
                    className="hidden"
                    aria-label="Unggah gambar atau video lokal untuk scene"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-100 transition-colors hover:bg-emerald-500/20"
                  >
                    <Upload size={12} aria-hidden="true" />
                    Upload Gambar/Video Lokal
                  </button>

                  {currentScene.media && currentScene.media.source !== "gradient" && (
                    <button
                      type="button"
                      onClick={handleClearSceneMedia}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-200 transition-colors hover:bg-rose-500/20"
                    >
                      <Trash2 size={11} aria-hidden="true" />
                      Pakai Gradien
                    </button>
                  )}
                </div>
              </div>

              {/* Strip Multi-Panel Visual Scene Ini (tampil jika scene punya >= 2 panel AI / Pixabay) */}
              {currentScene.mediaSequence && currentScene.mediaSequence.length > 1 && (
                <div className="mt-3 rounded-lg border border-fuchsia-400/25 bg-fuchsia-500/[0.06] p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold text-fuchsia-100">
                      Urutan {currentScene.mediaSequence.length} Panel Visual Scene #{currentScene.sceneNumber} (Otomatis Berganti Mengikuti Narasi)
                    </p>
                    <span className="font-mono text-[10px] text-slate-400">
                      ~{(currentScene.durationSeconds / currentScene.mediaSequence.length).toFixed(1)}d / panel
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {currentScene.mediaSequence.map((panel, pIdx) => {
                      const isPanelBusy =
                        panelLoadingKey === `${currentScene.sceneNumber}:${pIdx}`;
                      return (
                        <div
                          key={`${currentScene.sceneNumber}-panel-${pIdx}-${panel.url ?? pIdx}`}
                          className="overflow-hidden rounded-lg border border-white/10 bg-[#080d18]"
                        >
                          <div className="relative h-20 w-full bg-[#070b14]">
                            {panel.url && (
                              <img
                                src={panel.previewImageUrl || panel.url}
                                alt={panel.beatCaption || `Panel ${pIdx + 1}`}
                                className="h-full w-full object-cover"
                              />
                            )}
                            <span className="absolute left-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                              Panel {pIdx + 1}
                            </span>
                          </div>
                          <div className="space-y-1.5 p-2">
                            <p className="line-clamp-2 min-h-[26px] text-[10px] leading-tight text-slate-300">
                              {panel.beatCaption || panel.photographer || `Shot ${pIdx + 1}`}
                            </p>
                            <div className="flex items-center gap-1">
                              {panel.source === "ai_generated" && (
                                <button
                                  type="button"
                                  disabled={isPanelBusy || Boolean(batchAiImageStatus)}
                                  onClick={() =>
                                    void handleRegenerateAiPanelAt(safeIndex, pIdx)
                                  }
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-violet-400/35 bg-violet-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-violet-100 hover:bg-violet-500/25 disabled:opacity-45"
                                >
                                  {isPanelBusy ? (
                                    <Loader2 size={9} className="animate-spin" aria-hidden="true" />
                                  ) : (
                                    <RotateCcw size={9} aria-hidden="true" />
                                  )}
                                  Ulang
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemovePanelAt(safeIndex, pIdx)
                                }
                                aria-label={`Hapus Panel ${pIdx + 1}`}
                                className="inline-flex items-center justify-center rounded border border-rose-400/30 bg-rose-500/10 px-1.5 py-0.5 text-[9.5px] text-rose-200 hover:bg-rose-500/20"
                              >
                                <Trash2 size={9} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Panel Google Flow Studio Bridge — Aset Visual Stickman */}
              <div className="mt-3 space-y-2.5 rounded-lg border border-sky-400/30 bg-sky-500/[0.07] px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-100">
                      <Sparkles size={13} className="text-sky-300" aria-hidden="true" />
                      Google Flow — Aset Visual Stickman
                    </span>
                    <select
                      aria-label="Pilih gaya Stickman untuk Google Flow"
                      value={flowStyle}
                      onChange={(event) =>
                        setFlowStyle(event.target.value as GoogleFlowStickmanStyleId)
                      }
                      className="rounded-md border border-sky-400/35 bg-[#080d18] px-2 py-1 text-[11px] text-sky-100 outline-none focus:border-sky-400"
                    >
                      {GOOGLE_FLOW_STICKMAN_STYLES.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.shortLabel}
                        </option>
                      ))}
                    </select>
                  </div>

                  <a
                    href={GOOGLE_FLOW_STUDIO_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-sky-400/40 bg-sky-500/20 px-2.5 py-1 text-[11px] font-semibold text-sky-100 transition-colors hover:bg-sky-500/30"
                  >
                    Buka Google Flow
                    <ExternalLink size={11} aria-hidden="true" />
                  </a>
                </div>

                <p className="rounded-md border border-white/[0.06] bg-[#080d18] p-2 font-mono text-[10px] leading-relaxed text-slate-300 select-all">
                  {buildGoogleFlowScenePrompt({
                    scene: currentScene,
                    topic: record.topic,
                    styleId: flowStyle,
                    aspectRatio: mediaConfig.aspectRatio,
                  })}
                </p>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void copyFlowText(
                        buildGoogleFlowScenePrompt({
                          scene: currentScene,
                          topic: record.topic,
                          styleId: flowStyle,
                          aspectRatio: mediaConfig.aspectRatio,
                        }),
                        `Prompt Google Flow Scene #${currentScene.sceneNumber} tersalin!`,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-sky-400/40 bg-sky-500/20 px-2.5 py-1 text-[11px] font-semibold text-sky-100 transition-colors hover:bg-sky-500/30"
                  >
                    <Copy size={11} aria-hidden="true" />
                    Salin Prompt Scene #{currentScene.sceneNumber}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void copyFlowText(
                        buildGoogleFlowCharacterAnchor(flowStyle, record.topic),
                        "Master Character Anchor (Ingredients) tersalin!",
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#080d18] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-sky-400/40 hover:text-white"
                  >
                    <Copy size={11} aria-hidden="true" />
                    Salin Character Anchor
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void copyFlowText(
                        buildGoogleFlowPromptPackMarkdown({
                          topic: record.topic,
                          scenes: draftScenes,
                          styleId: flowStyle,
                          aspectRatio: mediaConfig.aspectRatio,
                        }),
                        `Seluruh paket prompt (${draftScenes.length} scene) tersalin!`,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#080d18] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-sky-400/40 hover:text-white"
                  >
                    <Copy size={11} aria-hidden="true" />
                    Salin Semua ({draftScenes.length} Scene)
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadFlowPromptPack}
                    className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#080d18] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-sky-400/40 hover:text-white"
                  >
                    <Download size={11} aria-hidden="true" />
                    Unduh Prompt Pack (.md)
                  </button>

                  <input
                    ref={flowSingleInputRef}
                    type="file"
                    accept="image/*,video/*"
                    onChange={handleImportFlowSingleFile}
                    className="hidden"
                    aria-label="Impor satu file gambar atau video hasil Google Flow"
                  />
                  <button
                    type="button"
                    onClick={() => flowSingleInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/30"
                  >
                    <Upload size={11} aria-hidden="true" />
                    Impor Flow (Scene #{currentScene.sceneNumber})
                  </button>

                  <input
                    ref={flowBatchInputRef}
                    type="file"
                    multiple
                    accept="image/*,video/*"
                    onChange={handleImportFlowBatchFiles}
                    className="hidden"
                    aria-label="Impor batch semua file gambar atau video hasil Google Flow"
                  />
                  <button
                    type="button"
                    onClick={() => flowBatchInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-400/50 bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-50 transition-colors hover:bg-emerald-500/35"
                  >
                    <FolderOpen size={11} aria-hidden="true" />
                    Impor Batch Semua Scene (Multi-File)
                  </button>
                </div>

                {flowCopyFeedback && (
                  <p className="text-[10px] font-medium text-emerald-300">
                    ✓ {flowCopyFeedback}
                  </p>
                )}
              </div>

              {/* Status Media Aktif + Fallback Gradien Swatches */}
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#080d18] px-3 py-2.5">
                <div className="min-w-0 text-[11px] text-slate-300">
                  {currentScene.media?.source === "pixabay" ? (
                    <p className="truncate">
                      <span className="font-semibold text-emerald-200">
                        Pixabay{" "}
                        {currentScene.media.kind === "video" ? "Video" : "Foto"}:
                      </span>{" "}
                      {currentScene.media.photographer ?? "Creator"} · kata kunci{" "}
                      <span className="font-mono text-slate-400">
                        "{currentScene.media.query}"
                      </span>
                    </p>
                  ) : currentScene.media?.source === "pexels" ? (
                    <p className="truncate">
                      <span className="font-semibold text-cyan-200">
                        Pexels {currentScene.media.kind === "video" ? "Video" : "Foto"}:
                      </span>{" "}
                      {currentScene.media.photographer ?? "Creator"} · kata kunci{" "}
                      <span className="font-mono text-slate-400">
                        "{currentScene.media.query}"
                      </span>
                    </p>
                  ) : currentScene.media?.source === "google_flow" ? (
                    <p className="truncate">
                      <span className="font-semibold text-sky-200">
                        Google Flow ({currentScene.media.kind === "video" ? "Video" : "Gambar"}):
                      </span>{" "}
                      {currentScene.media.fileName ?? currentScene.media.photographer ?? "Aset Stickman"}
                    </p>
                  ) : currentScene.media?.source === "ai_generated" ? (
                    <p className="truncate">
                      <span className="font-semibold text-fuchsia-200">
                        Ilustrasi AI ({currentScene.media.aiStyle ? getAiImageStylePreset(currentScene.media.aiStyle).shortLabel : "Otomatis"}):
                      </span>{" "}
                      {currentScene.media.photographer ?? "Pollinations AI"}{" "}
                      {currentScene.media.aiModel
                        ? `(${currentScene.media.aiModel})`
                        : ""}
                    </p>
                  ) : currentScene.media?.source === "upload" ? (
                    <p className="truncate">
                      <span className="font-semibold text-emerald-200">
                        Upload Lokal:
                      </span>{" "}
                      {currentScene.media.fileName ?? "Media sesi"} (tidak disimpan ke localStorage)
                    </p>
                  ) : (
                    <p>
                      <span className="font-semibold text-violet-200">
                        Fallback Gradien Animasi:
                      </span>{" "}
                      {brollConfigured
                        ? `Klik Cari B-Roll Otomatis (${activeBrollProviderLabel}) atau pilih warna gradien.`
                        : "Pixabay / Pexels API Key belum diisi — latar gradien siap dipakai & dirender."}
                    </p>
                  )}
                </div>

                {/* Pemilih Preset Gradien */}
                <div
                  role="group"
                  aria-label="Pilih preset latar gradien animasi"
                  className="flex items-center gap-1.5"
                >
                  <Palette
                    size={12}
                    className="text-slate-500"
                    aria-hidden="true"
                  />
                  {SCENE_GRADIENT_PRESETS.map((preset) => {
                    const isSelected =
                      currentScene.media?.gradientPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectGradientPreset(preset.id)}
                        title={`Gradien ${preset.label}`}
                        aria-label={`Gunakan latar gradien ${preset.label}`}
                        className={`size-5 rounded-full border transition-transform hover:scale-110 ${
                          isSelected
                            ? "border-white ring-2 ring-violet-400/60"
                            : "border-white/25"
                        }`}
                        style={{
                          background: `linear-gradient(135deg, ${preset.from}, ${preset.accent})`,
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Kandidat Alternatif B-Roll jika baru dicari */}
              {currentCandidates.length > 1 && (
                <div className="mt-3">
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Alternatif B-Roll{" "}
                    {currentCandidates[0]?.source === "pixabay"
                      ? "Pixabay"
                      : "Pexels"}{" "}
                    untuk Scene {currentScene.sceneNumber}
                  </p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {currentCandidates.map((item) => {
                      const active = currentScene.media?.url === item.url;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() =>
                            updateSceneAt(
                              safeIndex,
                              { media: item.visual },
                              true,
                            )
                          }
                          className={`group relative overflow-hidden rounded-lg border text-left transition-all ${
                            active
                              ? "border-cyan-400 ring-2 ring-cyan-400/35"
                              : "border-white/10 hover:border-white/30"
                          }`}
                        >
                          <img
                            src={item.previewImageUrl || item.url}
                            alt={`${item.kind} oleh ${item.photographer}`}
                            className="h-20 w-full object-cover"
                          />
                          <div className="bg-[#080d18]/90 px-2 py-1 text-[10px]">
                            <p className="truncate font-medium text-white">
                              {item.kind === "video" ? "Video" : "Foto"} ·{" "}
                              {item.photographer}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Kontrol Cepat Animasi & Motion Graphics per Scene (Context-Aware Mood Director) */}
            {(() => {
              const prevResolvedAnim =
                safeIndex > 0
                  ? resolveSceneAnimation(
                      draftScenes[safeIndex - 1],
                      safeIndex - 1,
                      draftScenes.length,
                      { animationPlan, tone: script.tone, format: script.format },
                    )
                  : undefined;
              const baseAnimatorPlan =
                animationPlan?.scenes.find(
                  (item) => item.sceneNumber === currentScene.sceneNumber,
                ) ??
                deriveDeterministicSceneAnimation(
                  currentScene,
                  safeIndex,
                  draftScenes.length,
                  {
                    tone: script.tone,
                    format: script.format,
                    previous: prevResolvedAnim,
                  },
                );
              const resolvedCurrentAnim = resolveSceneAnimation(
                currentScene,
                safeIndex,
                draftScenes.length,
                {
                  animationPlan,
                  tone: script.tone,
                  format: script.format,
                  previousPlan: prevResolvedAnim,
                },
              );
              const currentMoodMeta = getSceneMoodMeta(resolvedCurrentAnim.scene_mood);
              const currentOverride = currentScene.animation;
              const hasManualOverride = Boolean(
                (currentOverride && Object.keys(currentOverride).length > 0) ||
                  currentScene.scene_mood !== undefined ||
                  currentScene.energy_level !== undefined,
              );

              const updateSceneAnimationField = <
                K extends keyof SceneAnimationOverride,
              >(
                key: K,
                rawValue: string,
              ) => {
                const nextOverride: SceneAnimationOverride = {
                  ...(currentScene.animation ?? {}),
                };
                if (!rawValue) {
                  delete nextOverride[key];
                } else {
                  nextOverride[key] = rawValue as SceneAnimationOverride[K];
                }
                const cleaned =
                  Object.keys(nextOverride).length > 0
                    ? nextOverride
                    : undefined;
                updateSceneAt(safeIndex, { animation: cleaned }, true);
              };

              return (
                <div className="rounded-xl border border-cyan-400/20 bg-[#0c1220] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Wand2
                        size={14}
                        className="text-fuchsia-300"
                        aria-hidden="true"
                      />
                      <h3 className="text-sm font-semibold text-white">
                        Animasi &amp; Motion Graphics — Scene{" "}
                        {currentScene.sceneNumber}
                      </h3>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-bold tracking-wider ${
                          hasManualOverride
                            ? "border-fuchsia-400/35 bg-fuchsia-500/15 text-fuchsia-200"
                            : animationPlan?.mode === "AI"
                              ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                              : "border-cyan-400/30 bg-cyan-500/10 text-cyan-200"
                        }`}
                      >
                        {hasManualOverride
                          ? "OVERRIDE MANUAL"
                          : animationPlan
                            ? `ANIMATOR ${animationPlan.mode}`
                            : "AUTO PRESET"}
                      </span>
                    </div>

                    {hasManualOverride && (
                      <button
                        type="button"
                        onClick={() =>
                          updateSceneAt(
                            safeIndex,
                            {
                              animation: undefined,
                              scene_mood: undefined,
                              energy_level: undefined,
                            },
                            true,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-medium text-cyan-200 transition-colors hover:bg-cyan-500/20"
                      >
                        <RotateCcw size={11} aria-hidden="true" />
                        Reset ke Animator AI
                      </button>
                    )}
                  </div>

                  {/* Ringkasan Context-Aware Mood Director */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#080d18] px-3 py-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        style={{
                          borderColor: `${currentMoodMeta.accentPrimary}88`,
                          color: currentMoodMeta.accentPrimary,
                        }}
                        className="rounded border bg-white/[0.04] px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase"
                      >
                        {currentMoodMeta.badgeText}
                      </span>
                      <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-slate-200">
                        Energi {getEnergyLevelLabel(resolvedCurrentAnim.energy_level)}
                      </span>
                      <span className="rounded border border-violet-400/30 bg-violet-500/10 px-1.5 py-0.5 text-[10px] text-violet-200">
                        Transisi {resolvedCurrentAnim.transitionDurationSec.toFixed(2)}d
                      </span>
                    </div>
                    {resolvedCurrentAnim.rationale && (
                      <p className="text-[10px] text-slate-400">
                        {resolvedCurrentAnim.rationale}
                      </p>
                    )}
                  </div>

                  <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="scene-mood-director"
                        className="mb-1 block text-[11px] font-medium text-amber-200"
                      >
                        Mood / Tema Scene (Mood Director)
                      </label>
                      <select
                        id="scene-mood-director"
                        value={currentScene.scene_mood ?? ""}
                        onChange={(event) => {
                          const raw = event.target.value as SceneMood | "";
                          updateSceneAt(
                            safeIndex,
                            { scene_mood: raw || undefined },
                            true,
                          );
                        }}
                        className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-1.5 text-xs text-white focus:border-amber-400/60 focus:outline-none"
                      >
                        <option value="">
                          Auto · {currentMoodMeta.shortLabel}
                        </option>
                        {SCENE_MOOD_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="scene-energy-level"
                        className="mb-1 block text-[11px] font-medium text-rose-200"
                      >
                        Level Energi Narasi
                      </label>
                      <select
                        id="scene-energy-level"
                        value={currentScene.energy_level ?? ""}
                        onChange={(event) => {
                          const raw = event.target.value as EnergyLevel | "";
                          updateSceneAt(
                            safeIndex,
                            { energy_level: raw || undefined },
                            true,
                          );
                        }}
                        className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-1.5 text-xs text-white focus:border-rose-400/60 focus:outline-none"
                      >
                        <option value="">
                          Auto · Energi {getEnergyLevelLabel(resolvedCurrentAnim.energy_level)}
                        </option>
                        {ENERGY_LEVEL_VALUES.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            Energi {getEnergyLevelLabel(lvl)} ({lvl})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="scene-anim-camera"
                        className="mb-1 block text-[11px] font-medium text-cyan-200"
                      >
                        Gerakan Kamera
                      </label>
                      <select
                        id="scene-anim-camera"
                        value={currentOverride?.cameraMotion ?? ""}
                        onChange={(event) =>
                          updateSceneAnimationField(
                            "cameraMotion",
                            event.target.value as CameraMotionPreset | "",
                          )
                        }
                        className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-1.5 text-xs text-white focus:border-cyan-400/60 focus:outline-none"
                      >
                        <option value="">
                          Animator AI ·{" "}
                          {getCameraMotionLabel(baseAnimatorPlan.cameraMotion)}
                        </option>
                        {CAMERA_MOTION_PRESETS.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="scene-anim-text"
                        className="mb-1 block text-[11px] font-medium text-fuchsia-200"
                      >
                        Animasi Teks Layar
                      </label>
                      <select
                        id="scene-anim-text"
                        value={currentOverride?.textAnimation ?? ""}
                        onChange={(event) =>
                          updateSceneAnimationField(
                            "textAnimation",
                            event.target.value as TextAnimationPreset | "",
                          )
                        }
                        className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-1.5 text-xs text-white focus:border-fuchsia-400/60 focus:outline-none"
                      >
                        <option value="">
                          Animator AI ·{" "}
                          {getTextAnimationLabel(baseAnimatorPlan.textAnimation)}
                        </option>
                        {TEXT_ANIMATION_PRESETS.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="scene-anim-transition"
                        className="mb-1 block text-[11px] font-medium text-violet-200"
                      >
                        Transisi Keluar Scene
                      </label>
                      <select
                        id="scene-anim-transition"
                        value={currentOverride?.transitionOut ?? ""}
                        onChange={(event) =>
                          updateSceneAnimationField(
                            "transitionOut",
                            event.target.value as TransitionOutPreset | "",
                          )
                        }
                        className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-1.5 text-xs text-white focus:border-violet-400/60 focus:outline-none"
                      >
                        <option value="">
                          Animator AI ·{" "}
                          {getTransitionOutLabel(baseAnimatorPlan.transitionOut)}
                        </option>
                        {TRANSITION_OUT_PRESETS.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="scene-anim-overlay"
                        className="mb-1 block text-[11px] font-medium text-emerald-200"
                      >
                        Motion Overlay
                      </label>
                      <select
                        id="scene-anim-overlay"
                        value={currentOverride?.motionOverlay ?? ""}
                        onChange={(event) =>
                          updateSceneAnimationField(
                            "motionOverlay",
                            event.target.value as MotionOverlayPreset | "",
                          )
                        }
                        className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-1.5 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
                      >
                        <option value="">
                          Animator AI ·{" "}
                          {getMotionOverlayLabel(baseAnimatorPlan.motionOverlay)}
                        </option>
                        {MOTION_OVERLAY_PRESETS.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="scene-cinematic-layout"
                        className="mb-1 block text-[11px] font-medium text-amber-200"
                      >
                        Layout Visual Scene
                      </label>
                      <select
                        id="scene-cinematic-layout"
                        value={currentScene.layoutType ?? ""}
                        onChange={(event) => {
                          const raw = event.target.value;
                          updateSceneAt(
                            safeIndex,
                            {
                              layoutType: raw
                                ? (raw as SceneLayoutType)
                                : undefined,
                            },
                            true,
                          );
                        }}
                        className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-1.5 text-xs text-white focus:border-amber-400/60 focus:outline-none"
                      >
                        <option value="">
                          Otomatis ·{" "}
                          {getSceneLayoutLabel(
                            resolveSceneLayoutType(
                              { ...currentScene, layoutType: undefined },
                              safeIndex,
                              draftScenes.length,
                              mediaConfig.aspectRatio,
                            ),
                          )}
                        </option>
                        {SCENE_LAYOUT_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="scene-cinematic-sfx"
                        className="mb-1 block text-[11px] font-medium text-rose-200"
                      >
                        Efek Suara (Foley SFX)
                      </label>
                      <select
                        id="scene-cinematic-sfx"
                        value={currentScene.sfxTrigger ?? ""}
                        onChange={(event) => {
                          const raw = event.target.value;
                          updateSceneAt(
                            safeIndex,
                            {
                              sfxTrigger: raw ? (raw as FoleySfxType) : undefined,
                            },
                            true,
                          );
                        }}
                        className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-2.5 py-1.5 text-xs text-white focus:border-rose-400/60 focus:outline-none"
                      >
                        <option value="">
                          Otomatis ·{" "}
                          {getFoleySfxLabel(
                            resolveSceneFoleySfx(
                              { ...currentScene, sfxTrigger: undefined },
                              safeIndex,
                              draftScenes.length,
                              mediaConfig.aspectRatio,
                            ),
                          )}
                        </option>
                        {FOLEY_SFX_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {resolvedCurrentAnim.rationale && (
                    <p className="mt-3 rounded-lg border border-white/[0.06] bg-[#080d18] px-3 py-2 text-[11px] text-slate-400">
                      <span className="font-semibold text-cyan-200">
                        Catatan Animator AI:
                      </span>{" "}
                      {resolvedCurrentAnim.rationale}
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Form Penyuntingan Scene */}
            <div className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">
                  Sunting Detail Scene {currentScene.sceneNumber}
                </h3>
                <span className="text-[11px] text-slate-400">
                  {countWords(currentScene.narration)} kata narasi
                </span>
              </div>

              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
                  <div>
                    <label
                      htmlFor="scene-label-input"
                      className="mb-1.5 block text-xs font-medium text-slate-200"
                    >
                      Label / Bab Scene
                    </label>
                    <input
                      id="scene-label-input"
                      type="text"
                      value={currentScene.label}
                      onChange={(event) =>
                        updateCurrentScene({ label: event.target.value })
                      }
                      className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2 text-xs text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="scene-duration-input"
                      className="mb-1.5 block text-xs font-medium text-slate-200"
                    >
                      Durasi (detik)
                    </label>
                    <input
                      id="scene-duration-input"
                      type="number"
                      min={1}
                      max={600}
                      step={1}
                      value={currentScene.durationSeconds}
                      onChange={(event) => {
                        const parsed = Number.parseInt(event.target.value, 10);
                        updateCurrentScene({
                          durationSeconds: Number.isNaN(parsed)
                            ? 1
                            : Math.max(1, parsed),
                        });
                      }}
                      className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2 font-mono text-xs text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="scene-narration-input"
                      className="block text-xs font-medium text-slate-200"
                    >
                      Teks Narasi (Voiceover / Subtitle)
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleRecordMicForScene(
                            currentScene.sceneNumber,
                          )
                        }
                        disabled={
                          generatingAudioScene === currentScene.sceneNumber ||
                          Boolean(batchAudioStatus)
                        }
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-45 ${
                          recordingSceneNumber === currentScene.sceneNumber
                            ? "border-rose-400/50 bg-rose-500/25 text-rose-100"
                            : "border-amber-400/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                        }`}
                      >
                        {recordingSceneNumber === currentScene.sceneNumber ? (
                          <>
                            <Square size={10} aria-hidden="true" />
                            Stop Rekam ({formatTimecode(recordingElapsedSec)})
                          </>
                        ) : (
                          <>
                            <Mic size={10} aria-hidden="true" />
                            Rekam Mic
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleTriggerAudioUploadForScene(
                            currentScene.sceneNumber,
                          )
                        }
                        disabled={
                          recordingSceneNumber === currentScene.sceneNumber
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[10px] font-medium text-violet-200 hover:bg-violet-500/25 disabled:opacity-45"
                      >
                        <FileAudio size={10} aria-hidden="true" />
                        Upload Audio (.mp3/.wav)
                      </button>

                      {humanVoiceMap[currentScene.sceneNumber] && (
                        <button
                          type="button"
                          onClick={() =>
                            handleRemoveHumanVoice(currentScene.sceneNumber)
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-rose-400/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-200 hover:bg-rose-500/20"
                        >
                          <Trash2 size={10} aria-hidden="true" />
                          Hapus Suara
                        </button>
                      )}

                      {activeVoiceEngine !== "web_speech" && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleGenerateVoiceForScene(
                              safeIndex,
                              Boolean(sceneAudioMap[currentScene.sceneNumber]) &&
                                !humanVoiceMap[currentScene.sceneNumber],
                            )
                          }
                          disabled={
                            generatingAudioScene === currentScene.sceneNumber ||
                            Boolean(batchAudioStatus) ||
                            recordingSceneNumber === currentScene.sceneNumber
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-45"
                        >
                          {generatingAudioScene === currentScene.sceneNumber ? (
                            <Loader2
                              size={10}
                              aria-hidden="true"
                              className={reducedMotion ? "" : "animate-spin"}
                            />
                          ) : (
                            <Sparkles size={10} aria-hidden="true" />
                          )}
                          {sceneAudioMap[currentScene.sceneNumber] &&
                          !humanVoiceMap[currentScene.sceneNumber]
                            ? `Regen ${activeEngineLabel}`
                            : `Generate ${activeEngineLabel}`}
                        </button>
                      )}

                      {(sceneAudioMap[currentScene.sceneNumber] ||
                        isTtsSupported()) && (
                        <button
                          type="button"
                          onClick={() => handleSpeakScene(currentScene)}
                          disabled={
                            recordingSceneNumber === currentScene.sceneNumber
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-medium text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-45"
                        >
                          {speakingSceneNumber === currentScene.sceneNumber ? (
                            <>
                              <Square size={10} aria-hidden="true" />
                              Stop Suara
                            </>
                          ) : (
                            <>
                              <Volume2 size={11} aria-hidden="true" />
                              {sceneAudioMap[currentScene.sceneNumber]
                                ? `Putar ${sceneAudioMap[currentScene.sceneNumber].badgeLabel}`
                                : `Uji Suara (${mediaConfig.ttsRate.toFixed(1)}x)`}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    id="scene-narration-input"
                    rows={4}
                    value={currentScene.narration}
                    onChange={(event) =>
                      updateCurrentScene({ narration: event.target.value })
                    }
                    className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2.5 text-xs leading-relaxed text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                  />
                  {(() => {
                    const currentAutoEmotion = detectSceneVoiceEmotion(
                      currentScene,
                      script.tone,
                    );
                    const currentAutoMeta =
                      getVoiceEmotionMeta(currentAutoEmotion);
                    const currentResolvedEmotion = resolveSceneVoiceEmotion(
                      currentScene,
                      script.tone,
                    );
                    const currentResolvedMeta = getVoiceEmotionMeta(
                      currentResolvedEmotion,
                    );
                    return (
                      <div className="mt-2.5 space-y-2.5 rounded-lg border border-white/[0.06] bg-[#080d18] p-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="scene-emotion-detail-select"
                              className="mb-1 block text-[11px] font-medium text-slate-200"
                            >
                              Emosi Suara Scene {currentScene.sceneNumber}
                            </label>
                            <select
                              id="scene-emotion-detail-select"
                              value={currentScene.voiceEmotion ?? ""}
                              onChange={(event) => {
                                const raw = event.target.value;
                                updateCurrentScene({
                                  voiceEmotion: raw
                                    ? (raw as VoiceEmotion)
                                    : undefined,
                                });
                              }}
                              className="w-full rounded-md border border-white/[0.12] bg-[#0c1220] px-2.5 py-1.5 text-[11px] text-white focus:border-violet-400/60 focus:outline-none"
                            >
                              <option value="">
                                Otomatis · {currentAutoMeta.label}
                              </option>
                              {VOICE_EMOTION_PRESETS.map((preset) => (
                                <option key={preset.id} value={preset.id}>
                                  Manual · {preset.label}
                                </option>
                              ))}
                            </select>
                            <p className="mt-1 text-[10px] text-slate-400">
                              {currentResolvedMeta.description}
                            </p>
                          </div>

                          <div>
                            <label
                              htmlFor="scene-voice-direction-input"
                              className="mb-1 block text-[11px] font-medium text-slate-200"
                            >
                              Arahan Akting Suara (Opsional)
                            </label>
                            <input
                              id="scene-voice-direction-input"
                              type="text"
                              maxLength={MAX_VOICE_DIRECTION_LENGTH}
                              value={currentScene.voiceDirection ?? ""}
                              onChange={(event) =>
                                updateCurrentScene({
                                  voiceDirection: event.target.value,
                                })
                              }
                              placeholder="cth: lebih antusias di awal, pelankan sedikit di kalimat terakhir"
                              className="w-full rounded-md border border-white/[0.12] bg-[#0c1220] px-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-500 focus:border-violet-400/60 focus:outline-none"
                            />
                            <p className="mt-1 text-[10px] text-slate-400">
                              Dibaca oleh Gemini AI Voice, Edge Neural TTS, ElevenLabs, dan Web Speech.
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div>
                  <label
                    htmlFor="scene-onscreen-input"
                    className="mb-1.5 block text-xs font-medium text-slate-200"
                  >
                    Teks Layar (On-Screen Text)
                  </label>
                  <input
                    id="scene-onscreen-input"
                    type="text"
                    value={currentScene.onScreenText}
                    onChange={(event) =>
                      updateCurrentScene({ onScreenText: event.target.value })
                    }
                    className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2 text-xs text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="scene-visual-input"
                    className="mb-1.5 block text-xs font-medium text-slate-200"
                  >
                    Arahan Visual (Visual Cue — digunakan untuk pencarian B-Roll Pixabay/Pexels)
                  </label>
                  <textarea
                    id="scene-visual-input"
                    rows={3}
                    value={currentScene.visualCue}
                    onChange={(event) =>
                      updateCurrentScene({ visualCue: event.target.value })
                    }
                    className="w-full rounded-lg border border-white/[0.1] bg-[#080d18] px-3 py-2.5 text-xs leading-relaxed text-white focus:border-violet-400/60 focus:outline-none focus:ring-2 focus:ring-violet-400/20"
                  />
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Pilihan 3 Alternatif Hook */}
      <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles
              size={14}
              className="text-violet-300"
              aria-hidden="true"
            />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              3 Alternatif Hook Pembuka
            </h3>
          </div>
          <p className="text-[11px] text-slate-500">
            Pilih hook aktif atau terapkan langsung ke narasi Scene 1.
          </p>
        </div>
        <div className="grid gap-2.5 md:grid-cols-3">
          {script.hooks.map((hook, index) => {
            const isSelected = hook.id === selectedHookId;
            return (
              <div
                key={hook.id}
                className={`flex flex-col justify-between rounded-lg border p-3 transition-colors ${
                  isSelected
                    ? "border-violet-400/50 bg-violet-500/10"
                    : "border-white/[0.07] bg-[#080d18]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-semibold text-violet-200">
                      #{index + 1} · {hook.angle}
                    </span>
                    <span className="font-mono text-slate-400">
                      {hook.estimatedSeconds}d
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                    {hook.text}
                  </p>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/[0.05] pt-2">
                  <button
                    type="button"
                    onClick={() => handleSelectHook(hook.id, false)}
                    className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                      isSelected
                        ? "border-violet-400/40 bg-violet-500/25 text-violet-100"
                        : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
                    }`}
                  >
                    {isSelected ? "Hook Aktif" : "Pilih Hook"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectHook(hook.id, true);
                      setActiveSceneIndex(0);
                    }}
                    className="rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-medium text-cyan-200 transition-colors hover:bg-cyan-500/20"
                  >
                    Terapkan ke Scene 1
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Viral Publishing Kit & YouTube Auto-Timestamps */}
      <section className="rounded-xl border border-white/[0.07] bg-[#0c1220] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap size={14} className="text-amber-300" aria-hidden="true" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Viral Publishing Kit &amp; YouTube Auto-Timestamps
            </h3>
          </div>
          <p className="text-[11px] text-slate-500">
            Siap salin langsung ke YouTube, TikTok, dan Reels (sinkron dengan durasi audio).
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-white/[0.07] bg-[#080d18] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase text-cyan-200">
                Judul &amp; Hashtag SEO
              </span>
              <button
                type="button"
                onClick={() =>
                  void handleCopyKitText(
                    "title",
                    `${script.topic}\n\n${publishingHashtags}`,
                  )
                }
                className="inline-flex items-center gap-1 rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
              >
                {copiedKitField === "title" ? (
                  <Check size={10} />
                ) : (
                  <Copy size={10} />
                )}
                {copiedKitField === "title" ? "Disalin" : "Salin"}
              </button>
            </div>
            <p className="mt-1.5 text-xs font-semibold text-white">
              {script.topic}
            </p>
            <p className="mt-2 font-mono text-[10px] text-cyan-300/85">
              {publishingHashtags}
            </p>
          </div>

          <div className="rounded-lg border border-white/[0.07] bg-[#080d18] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase text-amber-200">
                YouTube Auto-Timestamps
              </span>
              <button
                type="button"
                onClick={() =>
                  void handleCopyKitText("timestamps", youtubeAutoTimestamps)
                }
                className="inline-flex items-center gap-1 rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
              >
                {copiedKitField === "timestamps" ? (
                  <Check size={10} />
                ) : (
                  <Copy size={10} />
                )}
                {copiedKitField === "timestamps" ? "Disalin" : "Salin"}
              </button>
            </div>
            <pre className="mt-1.5 max-h-24 overflow-y-auto whitespace-pre-wrap font-mono text-[10px] leading-4 text-slate-300">
              {youtubeAutoTimestamps}
            </pre>
          </div>

          <div className="rounded-lg border border-white/[0.07] bg-[#080d18] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase text-emerald-200">
                Ringkasan Caption
              </span>
              <button
                type="button"
                onClick={() =>
                  void handleCopyKitText(
                    "caption",
                    `${draftScenes[0]?.narration ?? script.topic}\n\n${youtubeAutoTimestamps}\n\n${publishingHashtags}`,
                  )
                }
                className="inline-flex items-center gap-1 rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
              >
                {copiedKitField === "caption" ? (
                  <Check size={10} />
                ) : (
                  <Copy size={10} />
                )}
                {copiedKitField === "caption" ? "Disalin" : "Salin"}
              </button>
            </div>
            <p className="mt-1.5 line-clamp-4 text-[11px] leading-4 text-slate-300">
              {draftScenes[0]?.narration ?? script.topic}
            </p>
          </div>
        </div>
      </section>

      <TeleprompterModal
        key={`teleprompter-${teleprompterOpen ? "open" : "closed"}-${safeIndex}`}
        open={teleprompterOpen}
        projectId={record.projectId}
        scenes={draftScenes}
        tone={script.tone}
        initialSceneIndex={safeIndex}
        onClose={() => setTeleprompterOpen(false)}
      />
    </div>
  );
}

export default StoryboardEditor;
