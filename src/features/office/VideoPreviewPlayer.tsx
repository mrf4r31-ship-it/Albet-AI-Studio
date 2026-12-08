import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Download,
  Film,
  FolderOpen,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Square,
  Subtitles,
  UserRound,
  Volume2,
  VolumeX,
  Wand2,
} from "lucide-react";
import {
  evaluateViralProductionChecklist,
  extractInfographicPoints,
  resolveSceneFoleySfx,
  resolveSceneLayoutType,
  sanitizeOnScreenText,
} from "../../agents/anti-ai-rules.ts";
import {
  computeEffectiveSceneRanges,
  formatSceneDurationSeconds,
  measureAudioBlobDuration,
  resolveRelativeAudioPlaybackRate,
} from "../../agents/audio-duration.ts";
import {
  BGM_PRESET_OPTIONS,
  COLOR_GRADE_OPTIONS,
  DEFAULT_BRAND_MASCOT_CONFIG,
  EDITING_STYLE_OPTIONS,
  MASCOT_CHARACTER_OPTIONS,
  PUPPET_PRESET_OPTIONS,
  SUBTITLE_ACCENT_OPTIONS,
  SUBTITLE_STYLE_OPTIONS,
  VISUAL_STYLE_OPTIONS,
  getFoleySfxLabel,
  getSceneLayoutLabel,
  normalizeBrandMascotConfig,
  normalizeCinematicConfig,
  resolveActiveMascotCharacter,
  resolveEditingStyleBehavior,
  resolveLetterboxHighlightParts,
  type BgmPresetId,
  type BrandMascotConfig,
  type CinematicProductionConfig,
  type ColorGradePreset,
  type EditingStylePreset,
  type MascotAccessoryId,
  type MascotCharacterId,
  type PuppetPresetId,
  type SubtitleAccentColor,
  type SubtitleStylePreset,
  type VisualStyleMode,
} from "../../agents/cinematic-types.ts";
import {
  DEFAULT_ELEVENLABS_MODEL,
  DEFAULT_ELEVENLABS_VOICE_ID,
  ELEVENLABS_MODELS,
  ELEVENLABS_VOICE_PRESETS,
  type ElevenLabsModelId,
} from "../../agents/elevenlabs-client.ts";
import {
  DEFAULT_GEMINI_TTS_VOICE,
  GEMINI_TTS_VOICE_PRESETS,
  mapGeminiVoiceToNeuralVoice,
  type GeminiTtsVoiceName,
} from "../../agents/gemini-tts-client.ts";
import {
  DEFAULT_NEURAL_VOICE_ID,
  NEURAL_VOICE_PRESETS,
  getNeuralVoiceLabel,
  type NeuralVoiceId,
} from "../../agents/neural-tts-client.ts";
import {
  getVoiceEmotionMeta,
  resolveSceneVoiceEmotion,
} from "../../agents/voice-emotion.ts";
import {
  VOICE_ENGINE_OPTIONS,
  getVoiceEngineLabel,
  getVoiceEnginePreference,
  resolveSafeVoiceEngine,
  resolveVoiceCharacterGender,
  type ResolvedSceneAudioAsset,
  type VoiceEngineId,
} from "../../agents/voice-engine-store.ts";
import {
  SCENE_MOOD_OPTIONS,
  getCameraMotionLabel,
  getEnergyLevelLabel,
  getMotionOverlayLabel,
  getSceneMoodMeta,
  getTextAnimationLabel,
  getTransitionOutLabel,
  resolveSceneAnimation,
  type AnimationPlanArtifact,
  type EnergyLevel,
  type MoodMotionGraphicsSpec,
  type MotionOverlayPreset,
  type SceneAnimationPlan,
  type SceneMood,
  type TextAnimationPreset,
} from "../../agents/workers/animator.worker.ts";
import {
  AI_IMAGE_DENSITY_OPTIONS,
  AI_IMAGE_STYLE_GROUPS,
  AI_IMAGE_STYLE_PRESETS,
  countPlannedAiPanels,
  isBrightAiImageStyle,
  type AiImageDensityMode,
  type AiImageStyleId,
} from "../../agents/ai-image-client.ts";
import {
  getCustomAiImageStylesSnapshot,
  subscribeCustomAiImageStyles,
} from "../../agents/custom-image-style-store.ts";
import {
  resolveActiveSceneMedia,
  type ScriptScene,
  type WorkerBriefTone,
  type WorkspaceMediaConfig,
} from "../../agents/workers/scriptwriter.worker.ts";
import {
  CinematicLiveAudioController,
  planInteractiveSceneSfxCues,
} from "./cinematic-audio-engine.ts";
import {
  computeCameraImpactShake,
  computeHandheldDrift,
  computePatternInterruptScale,
  computeVoiceSyncedProgress,
  detectAudioSpeechBounds,
  generateProjectSrt,
  getActiveKineticSubtitleLine,
  getSubtitleAnchorYRatio,
  resolveSubtitleMaxWords,
  scaleSpeechAudioBounds,
  type SpeechAudioBounds,
} from "./fx-organic.ts";
import {
  drawPaperCutoutScene,
  drawStickmanLowPoly3DScene,
} from "./procedural-explainer-renderer.ts";
import {
  computeOrganicSpeechMouthLevel,
  drawProceduralPuppet,
  preloadManhwaMascotSprites,
  subscribeManhwaMascotSprites,
} from "./puppet-engine.ts";
if (typeof window !== "undefined") {
  void preloadManhwaMascotSprites();
}
import { ReferenceStyleClonerModal } from "./ReferenceStyleClonerModal.tsx";
import {
  computeSyncedInfographicStep,
  detectSceneIllustrationTheme,
  drawContextualSceneIllustration,
  getIllustrationThemeLabel,
} from "./scene-illustrations.ts";
import {
  buildExportSlug,
  formatTimecode,
} from "./office-utils.ts";
import {
  formatFileSize,
  sessionVideoStore,
  triggerUrlDownload,
  type SessionVideoAsset,
} from "./session-video-store.ts";
import {
  TTS_RATE_PRESETS,
  clampTtsRate,
  isTtsSupported,
  listTtsVoices,
  pickPreferredIndonesianVoice,
  speakText,
  stopSpeaking,
  subscribeTtsVoices,
  type TtsVoiceOption,
} from "./tts-player.ts";
import {
  SCENE_TRANSITION_DURATION_SEC,
  computeCameraMotionTransform,
  computeSafeCoverViewportTransform,
  computeSmartFocalPointY,
  computeTypewriterText,
  getSceneGradientPreset,
  isBrowserWebmExportSupported,
  renderStoryboardToWebm,
  smootherstep,
  type WebmRenderProgress,
} from "./video-canvas-renderer.ts";

export interface VideoPreviewPlayerProps {
  projectId: string;
  topic: string;
  scenes: readonly ScriptScene[];
  animationPlan?: AnimationPlanArtifact;
  tone?: WorkerBriefTone;
  activeSceneIndex: number;
  onActiveSceneIndexChange: (index: number) => void;
  mediaConfig: WorkspaceMediaConfig;
  onMediaConfigChange: (patch: Partial<WorkspaceMediaConfig>) => void;
  sceneAudioMap: Readonly<Record<number, ResolvedSceneAudioAsset>>;
  measuredAudioDurations?: Readonly<Record<number, number>>;
  onAudioDurationMeasured?: (
    sceneNumber: number,
    durationSeconds: number,
    asset: ResolvedSceneAudioAsset,
  ) => void;
  hasMixedGeminiFallback?: boolean;
  hasPartialAudioCoverage?: boolean;
  staleCharacterAudioCount?: number;
  recommendedEdgeVoice?: NeuralVoiceId;
  isBatchGeneratingAudio?: boolean;
  onUnifyAllScenesToEdge?: () => void;
  geminiConfigured?: boolean;
  elevenLabsConfigured?: boolean;
  generatingAudioScene?: number | null;
  onGenerateSceneAudio?: (sceneIndex: number) => void;
  onOpenSettings?: () => void;
  reducedMotion?: boolean;
  onPrepareBeforeRender?: (options: {
    signal?: AbortSignal;
    onStatus?: (label: string) => void;
  }) => Promise<{
    scenes: readonly ScriptScene[];
    sceneAudioMap: Readonly<Record<number, ResolvedSceneAudioAsset>>;
  }>;
  isGeneratingAiVisuals?: boolean;
  aiVisualStatusLabel?: string | null;
  aiVisualNotice?: string | null;
  onGenerateComicAiVisuals?: (useLetterbox16x9: boolean) => void;
  illustrationCategory?: "pixabay_video" | "pixabay" | "ai_image";
  onIllustrationCategoryChange?: (
    category: "pixabay_video" | "pixabay" | "ai_image",
  ) => void;
  aiImageStyle?: AiImageStyleId;
  onAiImageStyleChange?: (styleId: AiImageStyleId) => void;
  aiImageDensity?: AiImageDensityMode;
  onAiImageDensityChange?: (density: AiImageDensityMode) => void;
  isGeneratingPixabayVisuals?: boolean;
  pixabayVisualStatusLabel?: string | null;
  pixabayConfigured?: boolean;
  onGeneratePixabayVideos?: (density: AiImageDensityMode) => void;
  onGeneratePixabayIllustrations?: (density: AiImageDensityMode) => void;
  onGenerateAiIllustrations?: (options: {
    useLetterbox16x9: boolean;
    density: AiImageDensityMode;
    styleId?: AiImageStyleId;
  }) => void;
  onVideoExported: (asset: SessionVideoAsset) => void;
  onOpenAssets: () => void;
  onOpenAutoPublish?: () => void;
  /** Override manual mood/energy scene langsung dari indikator Preview Player */
  onSceneMoodOverride?: (
    sceneIndex: number,
    patch: { scene_mood?: SceneMood; energy_level?: EnergyLevel },
  ) => void;
}

function buildAudioAssetDurationKey(asset: ResolvedSceneAudioAsset): string {
  return `${asset.origin}:${asset.sceneNumber}:${asset.sizeBytes}:${asset.objectUrl}`;
}

function getTextAnimationClass(
  preset: TextAnimationPreset,
  reducedMotion: boolean,
): string {
  if (reducedMotion) {
    return "";
  }
  switch (preset) {
    case "pop-bounce":
      return "animate-studio-text-pop-bounce";
    case "slide-up":
      return "animate-studio-text-slide-up";
    case "glitch-in":
      return "animate-studio-text-glitch-in";
    case "fade-scale":
      return "animate-studio-text-fade-scale";
    case "typewriter":
      return "animate-studio-text-fade-scale";
  }
}

function PreviewMotionOverlay({
  overlay,
  sceneIndex,
  sceneElapsedSec,
  displayTimeSec,
  reducedMotion,
}: {
  overlay: MotionOverlayPreset;
  sceneIndex: number;
  sceneElapsedSec: number;
  displayTimeSec: number;
  reducedMotion: boolean;
}) {
  if (overlay === "none") {
    return null;
  }

  if (overlay === "floating-particles") {
    const particles = Array.from({ length: 14 }, (_, i) => {
      const seed = (i + 1) * 19.37 + sceneIndex * 7.13;
      const leftPct = (((Math.sin(seed * 1.7) + 1) / 2) * 90 + 5 + (reducedMotion ? 0 : Math.sin(displayTimeSec * 0.9 + seed) * 4));
      const baseTop = ((Math.cos(seed) + 1) / 2) * 100;
      const topPct = reducedMotion
        ? baseTop
        : 100 - ((displayTimeSec * (8 + (i % 4) * 4) + baseTop) % 105);
      const sizePx = 4 + (i % 3) * 3;
      return { i, leftPct, topPct, sizePx };
    });

    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2] overflow-hidden"
      >
        {particles.map((p) => (
          <span
            key={p.i}
            style={{
              left: `${p.leftPct.toFixed(1)}%`,
              top: `${p.topPct.toFixed(1)}%`,
              width: `${p.sizePx}px`,
              height: `${p.sizePx}px`,
              background:
                p.i % 2 === 0
                  ? "rgba(34, 211, 238, 0.72)"
                  : "rgba(232, 121, 249, 0.68)",
              boxShadow:
                p.i % 2 === 0
                  ? "0 0 10px rgba(34, 211, 238, 0.7)"
                  : "0 0 10px rgba(232, 121, 249, 0.7)",
            }}
            className="absolute rounded-full opacity-75"
          />
        ))}
      </div>
    );
  }

  if (overlay === "tech-grid") {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2] overflow-hidden"
      >
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(34,211,238,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,211,238,0.28) 1px, transparent 1px)",
            backgroundSize: "26px 26px",
          }}
        />
        {!reducedMotion && (
          <div
            className="animate-studio-scanline absolute inset-x-0 top-0 h-12"
            style={{
              background:
                "linear-gradient(to bottom, transparent, rgba(34,211,238,0.28), transparent)",
            }}
          />
        )}
      </div>
    );
  }

  if (overlay === "audio-wave") {
    const bars = Array.from({ length: 18 }, (_, i) => {
      const centerFactor = 1 - Math.abs(i - 8.5) / 8.5;
      const wave = reducedMotion
        ? 0.55
        : 0.35 +
          0.65 *
            Math.abs(
              Math.sin(sceneElapsedSec * 5.2 + i * 0.55) *
                Math.cos(sceneElapsedSec * 2.1 - i * 0.32),
            );
      const heightPx = Math.max(6, Math.round((10 + centerFactor * 26) * wave));
      return { i, heightPx };
    });

    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-6 bottom-[28%] z-[2] flex h-10 items-center justify-center gap-1 opacity-80"
      >
        {bars.map((bar) => (
          <span
            key={bar.i}
            style={{ height: `${bar.heightPx}px` }}
            className="w-1 rounded-full bg-gradient-to-t from-fuchsia-400/80 to-cyan-300/90"
          />
        ))}
      </div>
    );
  }

  // spotlight-glow
  const sweepLeft = reducedMotion
    ? 50
    : 50 + Math.sin(displayTimeSec * 1.1 + sceneIndex) * 24;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[2] overflow-hidden"
    >
      <div
        className="absolute -top-12 h-56 w-56 -translate-x-1/2 rounded-full blur-3xl"
        style={{
          left: `${sweepLeft.toFixed(1)}%`,
          background:
            "radial-gradient(circle, rgba(232,121,249,0.34) 0%, rgba(34,211,238,0.18) 50%, transparent 75%)",
        }}
      />
    </div>
  );
}

function getMoodBadgeClasses(mood: SceneMood): string {
  switch (mood) {
    case "hook_shock":
      return "border-amber-400/50 bg-gradient-to-r from-amber-500/20 to-rose-500/20 text-amber-200";
    case "insight_data":
      return "border-cyan-400/50 bg-gradient-to-r from-cyan-500/20 to-blue-500/20 text-cyan-200";
    case "story_emotional":
      return "border-violet-400/45 bg-gradient-to-r from-violet-500/20 to-amber-400/15 text-violet-200";
    case "solution_action":
      return "border-teal-400/50 bg-gradient-to-r from-teal-500/20 to-sky-500/20 text-teal-200";
  }
}

function PreviewMoodMotionGraphics({
  spec,
  sceneIndex,
  sceneElapsedSec,
  sceneDurationSec,
  displayTimeSec,
  isPortrait,
  isPlaying,
  reducedMotion,
}: {
  spec?: MoodMotionGraphicsSpec;
  sceneIndex: number;
  sceneElapsedSec: number;
  sceneDurationSec: number;
  displayTimeSec: number;
  isPortrait: boolean;
  isPlaying: boolean;
  reducedMotion: boolean;
}) {
  if (!spec) {
    return null;
  }

  const staticPreview = reducedMotion || (!isPlaying && sceneElapsedSec <= 0.08);
  const remaining = Math.max(0, sceneDurationSec - sceneElapsedSec);
  const exitAlpha =
    !staticPreview && sceneDurationSec > 1.0 && remaining < 0.28
      ? Math.max(0, remaining / 0.28)
      : 1;

  // Story / Emosional: Ambient Motion Layer (partikel cahaya melayang pelan + vignette gelap), hindari pop-up mendadak
  if (spec.calloutStyle === "ambient_motion_layer") {
    const fadeIn = staticPreview ? 1 : Math.min(1, sceneElapsedSec / 0.65);
    const layerAlpha = fadeIn * exitAlpha;
    const particles = Array.from({ length: 12 }, (_, i) => {
      const seed = (i + 1) * 17.13 + sceneIndex * 11.7;
      const leftPct =
        ((Math.sin(seed * 1.9) + 1) / 2) * 86 +
        7 +
        (reducedMotion ? 0 : Math.sin(displayTimeSec * 0.45 + seed) * 3);
      const baseTop = ((Math.cos(seed) + 1) / 2) * 85;
      const topPct = reducedMotion
        ? baseTop
        : 92 - ((displayTimeSec * (3.5 + (i % 3) * 1.8) + baseTop) % 96);
      const sizePx = 5 + (i % 3) * 3;
      return { i, leftPct, topPct, sizePx };
    });

    return (
      <div
        aria-hidden="true"
        style={{ opacity: layerAlpha }}
        className="pointer-events-none absolute inset-0 z-[4] overflow-hidden"
      >
        {spec.ambientDarkVignette && (
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at 50% 45%, rgba(2,6,23,0) 32%, rgba(2,6,23,0.34) 100%)",
            }}
          />
        )}
        {spec.ambientParticles &&
          particles.map((p) => (
            <span
              key={p.i}
              style={{
                left: `${p.leftPct.toFixed(1)}%`,
                top: `${p.topPct.toFixed(1)}%`,
                width: `${p.sizePx}px`,
                height: `${p.sizePx}px`,
                background:
                  p.i % 2 === 0
                    ? "rgba(253, 230, 138, 0.55)"
                    : "rgba(196, 181, 253, 0.50)",
                boxShadow:
                  p.i % 2 === 0
                    ? "0 0 12px rgba(253, 230, 138, 0.55)"
                    : "0 0 12px rgba(196, 181, 253, 0.5)",
              }}
              className="absolute rounded-full blur-[0.5px]"
            />
          ))}
      </div>
    );
  }

  const labelText = (spec.calloutText || "").trim();
  if (!labelText) {
    return null;
  }

  const expOut = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
  const enterDur = spec.mood === "hook_shock" ? 0.22 : 0.34;
  const enterP = staticPreview
    ? 1
    : expOut(Math.max(0, Math.min(1, (sceneElapsedSec - 0.04) / enterDur)));
  const alpha = enterP * exitAlpha;
  if (alpha <= 0.02) {
    return null;
  }

  const underlinePct = staticPreview
    ? 100
    : Math.round(
        expOut(Math.max(0, Math.min(1, (sceneElapsedSec - 0.14) / 0.42))) * 100,
      );
  const highlightPct = staticPreview
    ? 100
    : Math.round(
        expOut(Math.max(0, Math.min(1, (sceneElapsedSec - 0.12) / 0.38))) * 100,
      );
  const translateY = (1 - enterP) * (spec.mood === "hook_shock" ? -8 : 10);

  return (
    <div
      aria-hidden="true"
      style={{
        opacity: alpha,
        transform: `translate3d(0, ${translateY.toFixed(1)}px, 0) scale(${(0.94 + enterP * 0.06).toFixed(3)})`,
      }}
      className={`pointer-events-none absolute z-[12] ${
        isPortrait
          ? "left-[5.5%] top-[16.5%] max-w-[62%]"
          : "left-[3.8%] top-[5.5%] max-w-[38%]"
      }`}
    >
      <div
        style={{
          borderColor: spec.accentPrimary,
          boxShadow: `0 6px 18px rgba(2,6,23,0.52), 0 0 0 1px ${spec.accentSecondary}44`,
        }}
        className="inline-flex items-center gap-1.5 rounded-lg border bg-[#080d18]/85 px-2.5 py-1.5 backdrop-blur-sm"
      >
        {spec.accentIcon === "warning_exclamation" && (
          <span
            style={{
              background: `linear-gradient(135deg, ${spec.accentPrimary}, ${spec.accentSecondary})`,
            }}
            className="flex size-5 shrink-0 items-center justify-center rounded-md text-[11px] font-black text-[#090c12]"
          >
            !
          </span>
        )}
        {spec.accentIcon === "insight_spark" && (
          <span
            style={{
              borderColor: `${spec.accentPrimary}99`,
              color: spec.accentPrimary,
            }}
            className="flex size-5 shrink-0 items-center justify-center rounded-full border bg-cyan-500/15 text-[10px] font-black"
          >
            ↗
          </span>
        )}
        {spec.accentIcon === "check_arrow_up" && (
          <span
            style={{
              borderColor: `${spec.accentPrimary}aa`,
              color: spec.accentPrimary,
            }}
            className="flex size-5 shrink-0 items-center justify-center rounded-full border bg-teal-500/20 text-[10px] font-black"
          >
            ✓
          </span>
        )}
        <div className="min-w-0">
          <div className="relative inline-block">
            {spec.highlighterMark && (
              <span
                style={{
                  width: `${highlightPct}%`,
                  background: "rgba(20, 184, 166, 0.32)",
                }}
                className="absolute inset-y-0 left-0 rounded-sm"
              />
            )}
            <span
              className={`relative block truncate font-extrabold tracking-wide uppercase ${
                isPortrait ? "text-[10px]" : "text-[11px]"
              } ${spec.mood === "hook_shock" ? "text-amber-200" : "text-white"}`}
            >
              {labelText}
            </span>
          </div>
          {spec.animatedUnderline && (
            <div className="mt-0.5 h-[2.5px] w-full overflow-hidden rounded-full bg-white/10">
              <div
                style={{
                  width: `${underlinePct}%`,
                  background: `linear-gradient(90deg, ${spec.accentPrimary}, ${spec.accentSecondary})`,
                }}
                className="h-full rounded-full"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function VideoPreviewPlayer({
  projectId,
  topic,
  scenes,
  animationPlan,
  tone,
  activeSceneIndex,
  onActiveSceneIndexChange,
  mediaConfig,
  onMediaConfigChange,
  sceneAudioMap,
  measuredAudioDurations,
  onAudioDurationMeasured,
  hasMixedGeminiFallback = false,
  hasPartialAudioCoverage = false,
  staleCharacterAudioCount = 0,
  recommendedEdgeVoice,
  isBatchGeneratingAudio = false,
  onUnifyAllScenesToEdge,
  geminiConfigured = false,
  elevenLabsConfigured = false,
  generatingAudioScene = null,
  onGenerateSceneAudio,
  onOpenSettings,
  reducedMotion = false,
  onPrepareBeforeRender,
  isGeneratingAiVisuals = false,
  aiVisualStatusLabel = null,
  aiVisualNotice = null,
  onGenerateComicAiVisuals,
  illustrationCategory = "pixabay_video",
  onIllustrationCategoryChange,
  aiImageStyle = "comic_opinion_2d",
  onAiImageStyleChange,
  aiImageDensity = "standard",
  onAiImageDensityChange,
  isGeneratingPixabayVisuals = false,
  pixabayVisualStatusLabel = null,
  pixabayConfigured = false,
  onGeneratePixabayVideos,
  onGeneratePixabayIllustrations,
  onGenerateAiIllustrations,
  onVideoExported,
  onOpenAssets,
  onOpenAutoPublish,
  onSceneMoodOverride,
}: VideoPreviewPlayerProps) {
  const [localAudioDurations, setLocalAudioDurations] = useState<
    Record<string, number>
  >({});
  const [localSpeechBounds, setLocalSpeechBounds] = useState<
    Record<string, SpeechAudioBounds>
  >({});
  const speechBoundsDecodedKeysRef = useRef<Set<string>>(new Set());
  const [loadedImageDims, setLoadedImageDims] = useState<
    Record<string, { w: number; h: number }>
  >({});
  const [failedImageUrls, setFailedImageUrls] = useState<
    Record<string, true>
  >({});
  const [styleClonerOpen, setStyleClonerOpen] = useState(false);
  const customAiStyles = useSyncExternalStore(
    (listener) => subscribeCustomAiImageStyles(listener),
    () => getCustomAiImageStylesSnapshot(),
    () => getCustomAiImageStylesSnapshot(),
  );

  // Ukur durasi asli audio scene yang belum memiliki metadata durasi (MP3/WebM/upload)
  useEffect(() => {
    let cancelled = false;
    const assets = Object.values(sceneAudioMap);
    for (const asset of assets) {
      if (
        asset.durationSeconds !== undefined &&
        Number.isFinite(asset.durationSeconds) &&
        asset.durationSeconds > 0
      ) {
        continue;
      }
      const key = buildAudioAssetDurationKey(asset);
      if (localAudioDurations[key] !== undefined) {
        continue;
      }
      void measureAudioBlobDuration(asset.blob, asset.objectUrl).then(
        (duration) => {
          if (cancelled || duration === null || !Number.isFinite(duration) || duration <= 0) {
            return;
          }
          setLocalAudioDurations((prev) =>
            prev[key] !== undefined && Math.abs(prev[key] - duration) < 0.01
              ? prev
              : { ...prev, [key]: duration },
          );
          onAudioDurationMeasured?.(asset.sceneNumber, duration, asset);
        },
      );
    }
    return () => {
      cancelled = true;
    };
  }, [sceneAudioMap, localAudioDurations, onAudioDurationMeasured]);

  // Ekstrak speech onset, offset, dan activityCurve (jeda napas) dari blob audio scene agar Live Preview & SRT 100% sinkron VO.
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtxCtor) {
      return;
    }
    const pendingEntries: Array<{ key: string; blob: Blob }> = [];
    for (const asset of Object.values(sceneAudioMap)) {
      if (!asset?.blob) {
        continue;
      }
      const key = buildAudioAssetDurationKey(asset);
      if (speechBoundsDecodedKeysRef.current.has(key)) {
        continue;
      }
      speechBoundsDecodedKeysRef.current.add(key);
      pendingEntries.push({ key, blob: asset.blob });
    }
    if (pendingEntries.length === 0) {
      return;
    }

    let cancelled = false;
    let ctx: AudioContext | null = null;
    const decodeAll = async () => {
      try {
        ctx = new AudioCtxCtor();
        for (const entry of pendingEntries) {
          if (cancelled) {
            break;
          }
          try {
            const arrBuf = await entry.blob.arrayBuffer();
            if (cancelled) {
              break;
            }
            const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
            const bounds = detectAudioSpeechBounds(decoded);
            if (!cancelled) {
              setLocalSpeechBounds((prev) => ({
                ...prev,
                [entry.key]: bounds,
              }));
            }
          } catch {
            // Abaikan bila blob belum bisa di-decode; fallback estimasi aman tetap berjalan.
          }
        }
      } finally {
        if (ctx) {
          void ctx.close().catch(() => {});
        }
      }
    };
    void decodeAll();

    return () => {
      cancelled = true;
    };
  }, [sceneAudioMap]);

  const resolvedAudioDurationsByScene = useMemo(() => {
    const map: Record<number, number> = {};
    for (const scene of scenes) {
      const asset = sceneAudioMap[scene.sceneNumber];
      if (!asset) {
        continue;
      }
      const key = buildAudioAssetDurationKey(asset);
      const dur =
        asset.durationSeconds ??
        measuredAudioDurations?.[scene.sceneNumber] ??
        localAudioDurations[key];
      if (dur !== undefined && Number.isFinite(dur) && dur > 0) {
        map[scene.sceneNumber] = dur;
      }
    }
    return map;
  }, [scenes, sceneAudioMap, measuredAudioDurations, localAudioDurations]);

  const effectiveTimeline = useMemo(
    () =>
      computeEffectiveSceneRanges(scenes, {
        sceneAudioMeta: sceneAudioMap,
        measuredAudioDurationsByScene: resolvedAudioDurationsByScene,
        ttsRate: mediaConfig.ttsRate,
      }),
    [scenes, sceneAudioMap, resolvedAudioDurationsByScene, mediaConfig.ttsRate],
  );
  const sceneRanges = effectiveTimeline.ranges;
  const totalDurationSeconds = effectiveTimeline.totalDurationSeconds;
  const syncedAudioSceneCount = effectiveTimeline.syncedSceneCount;

  const activeVoiceEngine: VoiceEngineId =
    mediaConfig.voiceEngine ?? getVoiceEnginePreference();
  const activeGeminiVoiceName: GeminiTtsVoiceName =
    mediaConfig.geminiVoiceName ?? DEFAULT_GEMINI_TTS_VOICE;
  const activeNeuralVoiceId: NeuralVoiceId =
    mediaConfig.neuralVoiceId ?? DEFAULT_NEURAL_VOICE_ID;
  const activeElevenLabsVoiceId: string =
    mediaConfig.elevenLabsVoiceId ?? DEFAULT_ELEVENLABS_VOICE_ID;
  const activeElevenLabsModelId: ElevenLabsModelId =
    mediaConfig.elevenLabsModelId ?? DEFAULT_ELEVENLABS_MODEL;
  const activeEngineLabel = getVoiceEngineLabel(activeVoiceEngine);
  const safeEngineResolution = resolveSafeVoiceEngine(activeVoiceEngine, {
    hasGeminiKey: geminiConfigured,
    hasElevenLabsKey: elevenLabsConfigured,
  });
  const activeVoiceGender = resolveVoiceCharacterGender({
    voiceEngine: safeEngineResolution.engine,
    geminiVoiceName: activeGeminiVoiceName,
    neuralVoiceId: activeNeuralVoiceId,
    elevenLabsVoiceId: activeElevenLabsVoiceId,
  });
  const targetEdgeVoiceForUnify: NeuralVoiceId =
    recommendedEdgeVoice ??
    (activeVoiceEngine === "gemini_tts"
      ? mapGeminiVoiceToNeuralVoice(activeGeminiVoiceName, activeNeuralVoiceId)
      : activeNeuralVoiceId);

  const safeSceneIndex = Math.min(
    activeSceneIndex,
    Math.max(0, scenes.length - 1),
  );
  const currentScene = scenes[safeSceneIndex];
  const currentRange = sceneRanges[safeSceneIndex];
  const currentNeuralAudio = currentScene
    ? sceneAudioMap[currentScene.sceneNumber]
    : undefined;

  const neuralAudioReadyCount = useMemo(
    () =>
      scenes.filter((scene) => Boolean(sceneAudioMap[scene.sceneNumber])).length,
    [scenes, sceneAudioMap],
  );

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [ttsVoices, setTtsVoices] = useState<TtsVoiceOption[]>(() =>
    listTtsVoices(),
  );
  const [speakingState, setSpeakingState] = useState<{
    sceneNumber: number;
    voiceSignature: string;
  } | null>(null);
  const [webSpeechBoundary, setWebSpeechBoundary] = useState<{
    sceneNumber: number;
    progress: number;
  } | null>(null);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);

  const voiceConfigSignature = `${activeVoiceEngine}|${activeGeminiVoiceName}|${activeNeuralVoiceId}|${activeElevenLabsVoiceId}|${activeElevenLabsModelId}`;
  const speakingSceneNumber =
    speakingState?.voiceSignature === voiceConfigSignature
      ? speakingState.sceneNumber
      : null;
  const setSpeakingSceneNumber = useCallback(
    (
      next:
        | number
        | null
        | ((prev: number | null) => number | null),
    ) => {
      setSpeakingState((prevState) => {
        const prevNum =
          prevState?.voiceSignature === voiceConfigSignature
            ? prevState.sceneNumber
            : null;
        const resolved = typeof next === "function" ? next(prevNum) : next;
        return resolved === null
          ? null
          : { sceneNumber: resolved, voiceSignature: voiceConfigSignature };
      });
    },
    [voiceConfigSignature],
  );

  const [activeControlTab, setActiveControlTab] = useState<
    "voice" | "visual" | "audio_export"
  >("voice");
  const [focusPreviewMode, setFocusPreviewMode] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [renderProgress, setRenderProgress] =
    useState<WebmRenderProgress | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [lastExportedAsset, setLastExportedAsset] =
    useState<SessionVideoAsset | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const neuralAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewArtCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveCinematicAudioRef = useRef<CinematicLiveAudioController | null>(
    null,
  );
  const firedSfxCueIdsRef = useRef<Set<string>>(new Set());
  const [manhwaSpriteRevision, setManhwaSpriteRevision] = useState(0);
  const lastAvatarPresetRef = useRef<Exclude<PuppetPresetId, "none">>(
    "chibi_comic",
  );
  const speakingSceneRef = useRef<number | null>(null);
  const audioPreRollPendingRef = useRef(false);
  const renderAbortRef = useRef<AbortController | null>(null);
  const lastSpokenSceneRef = useRef<number | null>(null);
  const autoAudioRequestedScenesRef = useRef<Set<number>>(new Set());
  const playbackAnchorRef = useRef<{ wallMs: number; videoSec: number } | null>(
    null,
  );

  const cinematic = useMemo(
    () => normalizeCinematicConfig(mediaConfig.cinematic),
    [mediaConfig.cinematic],
  );
  const brandMascot = useMemo(
    () => normalizeBrandMascotConfig(cinematic.brandMascot ?? DEFAULT_BRAND_MASCOT_CONFIG),
    [cinematic.brandMascot],
  );
  const activeMascotCharacter: MascotCharacterId = useMemo(
    () => resolveActiveMascotCharacter(cinematic),
    [cinematic],
  );
  const isComicMascotMode =
    cinematic.editingStyle === "comic_mascot" ||
    cinematic.puppetPreset === "chibi_comic";

  // Pastikan kanvas Live Preview langsung re-render segera setelah sprite PNG transparan Manhwa selesai dimuat (meski sedang jeda!)
  useEffect(() => {
    void preloadManhwaMascotSprites();
    return subscribeManhwaMascotSprites(() => {
      setManhwaSpriteRevision((rev) => rev + 1);
    });
  }, []);
  const isViralLetterbox =
    isComicMascotMode &&
    mediaConfig.aspectRatio === "9:16" &&
    Boolean(brandMascot.viralLetterboxFrame);
  const letterboxTitleParts = useMemo(
    () => resolveLetterboxHighlightParts(topic, brandMascot.highlightPhrase),
    [topic, brandMascot.highlightPhrase],
  );

  const updateBrandMascot = useCallback(
    (patch: Partial<BrandMascotConfig>) => {
      onMediaConfigChange({
        cinematic: {
          ...cinematic,
          brandMascot: normalizeBrandMascotConfig({ ...brandMascot, ...patch }),
        },
      });
    },
    [cinematic, brandMascot, onMediaConfigChange],
  );

  // Ingat preset avatar terakhir saat pengguna mematikan/menyalakan kembali Avatar Lip-Sync
  useEffect(() => {
    if (cinematic.puppetPreset !== "none") {
      lastAvatarPresetRef.current = cinematic.puppetPreset;
    }
  }, [cinematic.puppetPreset]);

  const interactiveSfxCues = useMemo(
    () =>
      planInteractiveSceneSfxCues({
        scenes,
        boundaries: sceneRanges.map((r) => ({
          sceneNumber: r.sceneNumber,
          start: r.startSecond,
          end: r.endSecond,
          duration: r.durationSeconds,
        })),
        aspectRatio: mediaConfig.aspectRatio,
        cinematic,
      }),
    [scenes, sceneRanges, mediaConfig.aspectRatio, cinematic],
  );

  const updateCinematicConfig = useCallback(
    (patch: Partial<CinematicProductionConfig>) => {
      onMediaConfigChange({
        cinematic: { ...cinematic, ...patch },
      });
    },
    [cinematic, onMediaConfigChange],
  );

  const ttsSupported = isTtsSupported();
  const webmSupported = isBrowserWebmExportSupported();

  // Derive waktu tampil agar sinkron saat user memilih scene di panel kiri dalam kondisi jeda.
  const displayTimeSec =
    !isPlaying &&
    currentRange &&
    (currentTimeSec < currentRange.startSecond ||
      currentTimeSec >= currentRange.endSecond)
      ? currentRange.startSecond
      : currentTimeSec;

  const stopNeuralAudio = useCallback(() => {
    const audioEl = neuralAudioRef.current;
    if (!audioEl) {
      return;
    }
    audioEl.pause();
    audioEl.onended = null;
    audioEl.onerror = null;
    try {
      audioEl.currentTime = 0;
    } catch {
      // Abaikan jika audio belum dimuat.
    }
  }, []);

  const stopVoiceoverOnly = useCallback(() => {
    stopSpeaking();
    stopNeuralAudio();
    audioPreRollPendingRef.current = false;
  }, [stopNeuralAudio]);

  const stopAllVoiceover = useCallback(() => {
    stopVoiceoverOnly();
    liveCinematicAudioRef.current?.stopSession();
    firedSfxCueIdsRef.current.clear();
  }, [stopVoiceoverOnly]);

  const playNeuralAudioAsset = useCallback(
    (
      asset: ResolvedSceneAudioAsset,
      options: {
        targetRate: number;
        offsetSec?: number;
        onStart?: () => void;
        onEnd?: () => void;
        onError?: (reason: string) => void;
      },
    ) => {
      if (typeof Audio === "undefined") {
        options.onError?.("Pemutar audio HTML5 tidak tersedia di lingkungan ini.");
        return;
      }
      // Hentikan hanya voiceover sebelumnya — JANGAN matikan BGM prosedural saat pindah scene!
      stopVoiceoverOnly();
      audioPreRollPendingRef.current = true;
      if (!neuralAudioRef.current) {
        neuralAudioRef.current = new Audio();
      }
      const audioEl = neuralAudioRef.current;
      audioEl.src = asset.objectUrl;
      const relativeRate = resolveRelativeAudioPlaybackRate({
        targetRate: options.targetRate,
        bakedRate: asset.bakedRate,
        preserveNaturalRate: asset.preserveNaturalRate,
      });
      audioEl.playbackRate = relativeRate;
      const startOffset = Math.max(0, options.offsetSec ?? 0);

      audioEl.onended = () => {
        audioPreRollPendingRef.current = false;
        options.onEnd?.();
      };
      audioEl.onerror = () => {
        audioPreRollPendingRef.current = false;
        options.onError?.(
          `Gagal memutar berkas audio (${asset.badgeLabel}) pada browser.`,
        );
      };

      const startPlayback = () => {
        if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
          const durationKey = buildAudioAssetDurationKey(asset);
          setLocalAudioDurations((prev) =>
            prev[durationKey] !== undefined &&
            Math.abs(prev[durationKey] - audioEl.duration) < 0.01
              ? prev
              : { ...prev, [durationKey]: audioEl.duration },
          );
          onAudioDurationMeasured?.(asset.sceneNumber, audioEl.duration, asset);
        }
        const playbackOffsetSec = startOffset * relativeRate;
        if (
          playbackOffsetSec > 0 &&
          Number.isFinite(audioEl.duration) &&
          playbackOffsetSec >= audioEl.duration
        ) {
          audioPreRollPendingRef.current = false;
          options.onEnd?.();
          return;
        }
        if (playbackOffsetSec > 0) {
          try {
            audioEl.currentTime = playbackOffsetSec;
          } catch {
            // Abaikan jika seek belum siap.
          }
        }
        options.onStart?.();
        void audioEl
          .play()
          .then(() => {
            audioPreRollPendingRef.current = false;
          })
          .catch((err: unknown) => {
            audioPreRollPendingRef.current = false;
            options.onError?.(
              err instanceof Error
                ? `Browser memblokir pemutaran audio otomatis: ${err.message}`
                : "Gagal memutar audio Neural.",
            );
          });
      };

      if (audioEl.readyState >= 1) {
        startPlayback();
      } else {
        audioEl.onloadedmetadata = () => {
          audioEl.onloadedmetadata = null;
          startPlayback();
        };
        audioEl.load();
      }
    },
    [stopVoiceoverOnly, onAudioDurationMeasured],
  );

  // Muat daftar suara Web Speech API secara reaktif saat daftar voices browser berubah.
  useEffect(() => {
    return subscribeTtsVoices(() => {
      setTtsVoices(listTtsVoices());
    });
  }, []);

  // Hentikan TTS, audio neural, BGM/SFX live & render saat komponen dibongkar.
  useEffect(() => {
    return () => {
      stopAllVoiceover();
      liveCinematicAudioRef.current?.dispose();
      liveCinematicAudioRef.current = null;
      renderAbortRef.current?.abort();
    };
  }, [stopAllVoiceover]);

  // Sinkronkan BGM Prosedural + Room Tone selama Live Preview aktif
  useEffect(() => {
    if (!isPlaying || !mediaConfig.ttsEnabled) {
      liveCinematicAudioRef.current?.stopSession();
      firedSfxCueIdsRef.current.clear();
      return;
    }
    if (!liveCinematicAudioRef.current) {
      liveCinematicAudioRef.current = new CinematicLiveAudioController();
    }
    const anchorSec = playbackAnchorRef.current?.videoSec ?? 0;
    const remaining = Math.max(1, totalDurationSeconds - anchorSec);
    liveCinematicAudioRef.current.startSession(remaining, cinematic);
    return () => {
      liveCinematicAudioRef.current?.stopSession();
    };
  }, [isPlaying, mediaConfig.ttsEnabled, totalDurationSeconds, cinematic]);

  // Auto-Ducking BGM real-time selama narasi scene berbicara & sinkronkan ref speakingScene
  useEffect(() => {
    speakingSceneRef.current = speakingSceneNumber;
    liveCinematicAudioRef.current?.setSpeechActive(speakingSceneNumber !== null);
  }, [speakingSceneNumber]);

  // Trigger SFX Interaktif tepat pada momen naskah (Hook/Klimaks riser+impact, transisi whoosh, pop onScreenText & kata kunci)
  useEffect(() => {
    if (
      !isPlaying ||
      !mediaConfig.ttsEnabled ||
      !cinematic.foleySfxEnabled ||
      interactiveSfxCues.length === 0
    ) {
      return;
    }
    if (!liveCinematicAudioRef.current) {
      liveCinematicAudioRef.current = new CinematicLiveAudioController();
    }
    for (const cue of interactiveSfxCues) {
      if (firedSfxCueIdsRef.current.has(cue.id)) {
        continue;
      }
      if (displayTimeSec >= cue.atSec - 0.03 && displayTimeSec <= cue.atSec + 0.38) {
        firedSfxCueIdsRef.current.add(cue.id);
        liveCinematicAudioRef.current.triggerSfx(
          cue.type,
          cinematic.sfxVolume,
          cue.relativeWeight,
        );
      } else if (displayTimeSec > cue.atSec + 0.38) {
        // Lewati cue yang sudah terlewati akibat seek agar tidak menumpuk saat lompat timeline
        firedSfxCueIdsRef.current.add(cue.id);
      }
    }
  }, [
    isPlaying,
    mediaConfig.ttsEnabled,
    cinematic.foleySfxEnabled,
    cinematic.sfxVolume,
    interactiveSfxCues,
    displayTimeSec,
  ]);

  // Hentikan playback bila tab browser tidak aktif (hormati efisiensi performa AGENTS.md).
  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        setIsPlaying(false);
        stopAllVoiceover();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [stopAllVoiceover]);

  // Sinkronkan video B-Roll play/pause.
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) {
      return;
    }
    if (isPlaying) {
      void videoEl.play().catch(() => {
        // Abaikan jika browser memblokir autoplay.
      });
    } else {
      videoEl.pause();
    }
  }, [isPlaying, safeSceneIndex, currentScene?.media?.url]);

  // Loop playback real-time dengan Audio-Driven Clock Lock & End-of-Speech Gate agar suara TIDAK PERNAH terpotong.
  useEffect(() => {
    if (!isPlaying || totalDurationSeconds <= 0) {
      playbackAnchorRef.current = null;
      return;
    }

    if (!playbackAnchorRef.current) {
      playbackAnchorRef.current = {
        wallMs: performance.now(),
        videoSec: 0,
      };
    }

    let rafId = 0;
    const step = (nowMs: number) => {
      const anchor = playbackAnchorRef.current;
      if (!anchor) {
        return;
      }
      let nextSec = anchor.videoSec + (nowMs - anchor.wallMs) / 1000;
      const activeRange = sceneRanges[safeSceneIndex];

      // 1) Audio Pre-Roll Gate & Clock Lock: tahan waktu di awal scene selama audio buffering, lalu kunci ke audioEl.currentTime asli!
      if (mediaConfig.ttsEnabled && currentNeuralAudio && activeRange) {
        const audioEl = neuralAudioRef.current;
        if (audioPreRollPendingRef.current) {
          nextSec = activeRange.startSecond;
          playbackAnchorRef.current = { wallMs: nowMs, videoSec: nextSec };
        } else if (
          audioEl &&
          !audioEl.paused &&
          !audioEl.ended &&
          audioEl.readyState >= 2 &&
          audioEl.playbackRate > 0 &&
          Number.isFinite(audioEl.currentTime)
        ) {
          const audioDrivenSec =
            activeRange.startSecond + audioEl.currentTime / audioEl.playbackRate;
          nextSec = Math.min(activeRange.endSecond - 0.05, audioDrivenSec);
          playbackAnchorRef.current = { wallMs: nowMs, videoSec: nextSec };
        }
      }

      // 2) End-of-Speech Gate: tahan perpindahan scene bila voiceover (AI Audio maupun Web Speech) belum selesai berbicara
      if (
        mediaConfig.ttsEnabled &&
        activeRange &&
        speakingSceneRef.current === activeRange.sceneNumber &&
        nextSec >= activeRange.endSecond - 0.04
      ) {
        nextSec = Math.max(activeRange.startSecond, activeRange.endSecond - 0.04);
        playbackAnchorRef.current = { wallMs: nowMs, videoSec: nextSec };
      }

      if (nextSec >= totalDurationSeconds) {
        setCurrentTimeSec(totalDurationSeconds);
        setIsPlaying(false);
        stopAllVoiceover();
        lastSpokenSceneRef.current = null;
        return;
      }

      setCurrentTimeSec(nextSec);

      const nextSceneIdx = sceneRanges.findIndex(
        (range) => nextSec >= range.startSecond && nextSec < range.endSecond,
      );
      if (nextSceneIdx !== -1 && nextSceneIdx !== safeSceneIndex) {
        onActiveSceneIndexChange(nextSceneIdx);
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [
    isPlaying,
    totalDurationSeconds,
    sceneRanges,
    safeSceneIndex,
    mediaConfig.ttsEnabled,
    currentNeuralAudio,
    onActiveSceneIndexChange,
    stopAllVoiceover,
  ]);

  // Hentikan voiceover eksternal bila mesin suara atau karakter suara berubah dari dropdown atas maupun panel kanan.
  useEffect(() => {
    stopAllVoiceover();
    lastSpokenSceneRef.current = null;
    autoAudioRequestedScenesRef.current.clear();
  }, [voiceConfigSignature, stopAllVoiceover]);

  const handleVoiceConfigChange = useCallback(
    (patch: Partial<WorkspaceMediaConfig>) => {
      onMediaConfigChange(patch);
    },
    [onMediaConfigChange],
  );

  // Sinkronisasi Audio AI/Rekaman atau fallback Web Speech API saat preview diputar.
  useEffect(() => {
    if (!isPlaying || !mediaConfig.ttsEnabled || !currentScene) {
      if (!isPlaying) {
        lastSpokenSceneRef.current = null;
      }
      return;
    }

    if (lastSpokenSceneRef.current === currentScene.sceneNumber) {
      return;
    }
    lastSpokenSceneRef.current = currentScene.sceneNumber;

    if (currentNeuralAudio) {
      const anchorVideoSec = playbackAnchorRef.current?.videoSec ?? 0;
      const offsetInScene = currentRange
        ? Math.max(0, anchorVideoSec - currentRange.startSecond)
        : 0;
      playNeuralAudioAsset(currentNeuralAudio, {
        targetRate: mediaConfig.ttsRate,
        offsetSec: offsetInScene,
        onStart: () => {
          setTtsNotice(null);
          setSpeakingSceneNumber(currentScene.sceneNumber);
        },
        onEnd: () =>
          setSpeakingSceneNumber((prev) =>
            prev === currentScene.sceneNumber ? null : prev,
          ),
        onError: (reason) => {
          setSpeakingSceneNumber(null);
          setTtsNotice(reason);
        },
      });
      return;
    }

    stopNeuralAudio();
    // Jika mesin suara aktif adalah Edge Neural TTS (Ardi) / Gemini / ElevenLabs, JANGAN diam-diam jatuh ke
    // suara robot Web Speech API browser — tunggu atau picu generate audio MP3 asli untuk scene ini!
    if (safeEngineResolution.engine !== "web_speech") {
      lastSpokenSceneRef.current = null;
      const expectedVoiceName =
        safeEngineResolution.engine === "edge_neural"
          ? `${getNeuralVoiceLabel(activeNeuralVoiceId)} (Edge TTS)`
          : getVoiceEngineLabel(safeEngineResolution.engine);
      if (isBatchGeneratingAudio || generatingAudioScene === currentScene.sceneNumber) {
        queueMicrotask(() => {
          setTtsNotice(
            `Suara ${expectedVoiceName} untuk Scene ${currentScene.sceneNumber} sedang disiapkan — audio otomatis diputar begitu siap.`,
          );
        });
      } else if (
        onGenerateSceneAudio &&
        !autoAudioRequestedScenesRef.current.has(currentScene.sceneNumber)
      ) {
        autoAudioRequestedScenesRef.current.add(currentScene.sceneNumber);
        queueMicrotask(() => {
          setTtsNotice(
            `Menyiapkan suara ${expectedVoiceName} untuk Scene ${currentScene.sceneNumber}...`,
          );
        });
        onGenerateSceneAudio(safeSceneIndex);
      } else {
        queueMicrotask(() => {
          setTtsNotice(
            `Suara ${expectedVoiceName} untuk Scene ${currentScene.sceneNumber} belum siap. Klik "Generate Semua" untuk mengisi suara Edge TTS Ardi.`,
          );
        });
      }
      return;
    }

    if (!ttsSupported) {
      return;
    }

    const sceneEmotion = resolveSceneVoiceEmotion(currentScene, tone);
    const narrationLen = Math.max(1, currentScene.narration.trim().length);
    const targetSceneNo = currentScene.sceneNumber;
    speakText(currentScene.narration, {
      rate: mediaConfig.ttsRate,
      voiceURI: mediaConfig.ttsVoiceURI,
      preferredGender: activeVoiceGender,
      emotion: sceneEmotion,
      voiceDirection: currentScene.voiceDirection,
      onStart: () => {
        setSpeakingSceneNumber(targetSceneNo);
        setWebSpeechBoundary({ sceneNumber: targetSceneNo, progress: 0 });
      },
      onBoundary: (charIndex) => {
        const ratio = Math.max(0, Math.min(0.995, charIndex / narrationLen));
        setWebSpeechBoundary({ sceneNumber: targetSceneNo, progress: ratio });
      },
      onEnd: () => {
        setSpeakingSceneNumber((prev) => (prev === targetSceneNo ? null : prev));
        setWebSpeechBoundary((prev) =>
          prev?.sceneNumber === targetSceneNo
            ? { sceneNumber: targetSceneNo, progress: 1 }
            : prev,
        );
      },
      onError: (reason) => {
        setSpeakingSceneNumber(null);
        setWebSpeechBoundary(null);
        setTtsNotice(reason);
      },
    });
  }, [
    isPlaying,
    mediaConfig.ttsEnabled,
    mediaConfig.ttsRate,
    mediaConfig.ttsVoiceURI,
    activeVoiceGender,
    activeNeuralVoiceId,
    safeEngineResolution.engine,
    isBatchGeneratingAudio,
    generatingAudioScene,
    onGenerateSceneAudio,
    safeSceneIndex,
    currentScene,
    currentRange,
    currentNeuralAudio,
    tone,
    ttsSupported,
    playNeuralAudioAsset,
    setSpeakingSceneNumber,
    stopNeuralAudio,
  ]);

  const seekToTime = useCallback(
    (targetSec: number) => {
      const clamped = Math.max(0, Math.min(totalDurationSeconds, targetSec));
      setCurrentTimeSec(clamped);
      if (playbackAnchorRef.current) {
        playbackAnchorRef.current = {
          wallMs: performance.now(),
          videoSec: clamped,
        };
      }
      const nextSceneIdx = sceneRanges.findIndex(
        (range) => clamped >= range.startSecond && clamped < range.endSecond,
      );
      if (nextSceneIdx !== -1) {
        lastSpokenSceneRef.current = null;
        stopAllVoiceover();
        onActiveSceneIndexChange(nextSceneIdx);
      }
    },
    [totalDurationSeconds, sceneRanges, onActiveSceneIndexChange, stopAllVoiceover],
  );

  const jumpToScene = useCallback(
    (index: number) => {
      const clampedIdx = Math.max(0, Math.min(scenes.length - 1, index));
      const targetRange = sceneRanges[clampedIdx];
      lastSpokenSceneRef.current = null;
      stopAllVoiceover();
      onActiveSceneIndexChange(clampedIdx);
      if (targetRange) {
        setCurrentTimeSec(targetRange.startSecond);
        if (playbackAnchorRef.current) {
          playbackAnchorRef.current = {
            wallMs: performance.now(),
            videoSec: targetRange.startSecond,
          };
        }
      }
    },
    [scenes.length, sceneRanges, onActiveSceneIndexChange, stopAllVoiceover],
  );

  const handleTogglePlay = () => {
    if (isRendering) {
      return;
    }
    if (isPlaying) {
      setIsPlaying(false);
      stopAllVoiceover();
      setSpeakingSceneNumber(null);
      return;
    }
    setTtsNotice(null);
    const startSec =
      displayTimeSec >= totalDurationSeconds - 0.05 ? 0 : displayTimeSec;
    setCurrentTimeSec(startSec);
    if (startSec === 0) {
      onActiveSceneIndexChange(0);
    }
    playbackAnchorRef.current = {
      wallMs: performance.now(),
      videoSec: startSec,
    };
    lastSpokenSceneRef.current = null;
    setIsPlaying(true);
  };

  const handleRestart = () => {
    stopAllVoiceover();
    setSpeakingSceneNumber(null);
    lastSpokenSceneRef.current = null;
    setCurrentTimeSec(0);
    onActiveSceneIndexChange(0);
    if (isPlaying) {
      playbackAnchorRef.current = { wallMs: performance.now(), videoSec: 0 };
    }
  };

  const handleTestCurrentSceneVoice = () => {
    if (!currentScene) {
      return;
    }
    if (speakingSceneNumber === currentScene.sceneNumber && !isPlaying) {
      stopAllVoiceover();
      setSpeakingSceneNumber(null);
      return;
    }
    setIsPlaying(false);
    setTtsNotice(null);

    if (currentNeuralAudio) {
      playNeuralAudioAsset(currentNeuralAudio, {
        targetRate: mediaConfig.ttsRate,
        onStart: () => setSpeakingSceneNumber(currentScene.sceneNumber),
        onEnd: () => setSpeakingSceneNumber(null),
        onError: (reason) => {
          setSpeakingSceneNumber(null);
          setTtsNotice(reason);
        },
      });
      return;
    }

    if (safeEngineResolution.engine !== "web_speech") {
      const expectedVoiceName =
        safeEngineResolution.engine === "edge_neural"
          ? `${getNeuralVoiceLabel(activeNeuralVoiceId)} (Edge TTS)`
          : getVoiceEngineLabel(safeEngineResolution.engine);
      if (onGenerateSceneAudio) {
        setTtsNotice(
          `Menyiapkan suara ${expectedVoiceName} untuk Scene ${currentScene.sceneNumber}...`,
        );
        onGenerateSceneAudio(safeSceneIndex);
      } else {
        setTtsNotice(
          `Audio ${expectedVoiceName} Scene ${currentScene.sceneNumber} belum dibuat. Klik "Generate Semua" terlebih dahulu.`,
        );
      }
      return;
    }

    const sceneEmotion = resolveSceneVoiceEmotion(currentScene, tone);
    speakText(currentScene.narration, {
      rate: mediaConfig.ttsRate,
      voiceURI: mediaConfig.ttsVoiceURI,
      preferredGender: activeVoiceGender,
      emotion: sceneEmotion,
      voiceDirection: currentScene.voiceDirection,
      onStart: () => setSpeakingSceneNumber(currentScene.sceneNumber),
      onEnd: () => setSpeakingSceneNumber(null),
      onError: (reason) => {
        setSpeakingSceneNumber(null);
        setTtsNotice(reason);
      },
    });
  };

  const handleRenderWebm = async () => {
    if (isRendering || scenes.length === 0) {
      return;
    }
    setIsPlaying(false);
    stopAllVoiceover();
    setSpeakingSceneNumber(null);
    setRenderError(null);
    setLastExportedAsset(null);
    setActiveControlTab("audio_export");

    const controller = new AbortController();
    renderAbortRef.current = controller;
    setIsRendering(true);

    try {
      let renderScenes: readonly ScriptScene[] = scenes;
      let renderAudioMap: Readonly<Record<number, ResolvedSceneAudioAsset>> =
        sceneAudioMap;

      if (onPrepareBeforeRender) {
        setRenderProgress({
          phase: "preparing",
          currentSceneIndex: 0,
          totalScenes: scenes.length,
          elapsedSeconds: 0,
          totalSeconds: totalDurationSeconds,
          percent: 0,
          label: "Menyiapkan ilustrasi & suara Ardi (Edge TTS)...",
        });
        const prepared = await onPrepareBeforeRender({
          signal: controller.signal,
          onStatus: (label) =>
            setRenderProgress({
              phase: "preparing",
              currentSceneIndex: 0,
              totalScenes: scenes.length,
              elapsedSeconds: 0,
              totalSeconds: totalDurationSeconds,
              percent: 0,
              label,
            }),
        });
        renderScenes = prepared.scenes;
        renderAudioMap = prepared.sceneAudioMap;
      }

      if (controller.signal.aborted) {
        throw new Error("Render video dibatalkan oleh pengguna.");
      }

      if (mediaConfig.ttsEnabled && safeEngineResolution.engine !== "web_speech") {
        const spokenScenes = renderScenes.filter(
          (s) => s.narration.trim().length > 0,
        );
        const missingAudioCount = spokenScenes.filter(
          (s) => !renderAudioMap[s.sceneNumber],
        ).length;
        if (missingAudioCount > 0) {
          setTtsNotice(
            `${missingAudioCount}/${spokenScenes.length} scene belum memiliki berkas audio Ardi Edge TTS saat render. Jika masih ada bagian tanpa suara, klik "Generate Semua" lalu render ulang.`,
          );
        }
      }

      const sceneAudioBlobs: Record<number, Blob> = {};
      const sceneAudioRates: Record<number, number> = {};
      const sceneAudioPlaybackRates: Record<number, number> = {};
      const sceneAudioDurations: Record<number, number> = {};
      for (const scene of renderScenes) {
        const audioAsset = renderAudioMap[scene.sceneNumber];
        if (audioAsset) {
          sceneAudioBlobs[scene.sceneNumber] = audioAsset.blob;
          sceneAudioRates[scene.sceneNumber] = audioAsset.bakedRate;
          if (audioAsset.preserveNaturalRate) {
            sceneAudioPlaybackRates[scene.sceneNumber] = 1.0;
          }
          const knownDur =
            audioAsset.durationSeconds ??
            resolvedAudioDurationsByScene[scene.sceneNumber];
          if (knownDur !== undefined && knownDur > 0) {
            sceneAudioDurations[scene.sceneNumber] = knownDur;
          }
        }
      }

      const result = await renderStoryboardToWebm({
        scenes: renderScenes,
        aspectRatio: mediaConfig.aspectRatio,
        showSubtitles: mediaConfig.showSubtitles,
        topic,
        animationPlan,
        tone,
        sceneAudioBlobs,
        sceneAudioRates,
        sceneAudioPlaybackRates,
        sceneAudioDurations,
        cinematic,
        ttsRate: mediaConfig.ttsRate,
        signal: controller.signal,
        onProgress: (progress) => setRenderProgress(progress),
      });

      const slug = buildExportSlug(topic, projectId);
      const ratioTag = mediaConfig.aspectRatio === "9:16" ? "9x16" : "16x9";
      const fileName = `${slug}-${ratioTag}.webm`;

      const asset = sessionVideoStore.addVideo({
        projectId,
        topic,
        fileName,
        blob: result.blob,
        mimeType: result.mimeType,
        aspectRatio: mediaConfig.aspectRatio,
        durationSeconds: result.durationSeconds,
        sceneCount: renderScenes.length,
        hasAudioTrack: result.hasAudioTrack,
      });

      setLastExportedAsset(asset);
      onVideoExported(asset);
      if (asset.objectUrl) {
        triggerUrlDownload(asset.objectUrl, asset.fileName);
      }
    } catch (error) {
      setRenderError(
        error instanceof Error
          ? error.message
          : "Gagal merender video preview (.webm).",
      );
    } finally {
      setIsRendering(false);
      renderAbortRef.current = null;
    }
  };

  const handleCancelRender = () => {
    renderAbortRef.current?.abort();
  };

  const sceneElapsedSec = currentRange
    ? Math.max(0, displayTimeSec - currentRange.startSecond)
    : 0;
  const effectiveSceneDurationSec = currentRange?.durationSeconds ?? 0;
  const sceneProgress =
    effectiveSceneDurationSec > 0
      ? Math.min(1, sceneElapsedSec / effectiveSceneDurationSec)
      : 0;
  // Progres bicara sinkron 100%: memakai Web Speech onboundary (real-time per kata) atau waveform speech bounds + activityCurve asli!
  const previewVoiceDurationSec =
    currentRange?.isAudioSynced && currentRange.audioDurationSeconds
      ? currentRange.audioDurationSeconds /
        Math.max(0.5, currentRange.relativePlaybackRate)
      : undefined;
  const currentDecodedSpeechBounds = currentNeuralAudio
    ? localSpeechBounds[buildAudioAssetDurationKey(currentNeuralAudio)]
    : undefined;
  const activeScaledSpeechBounds = currentDecodedSpeechBounds
    ? scaleSpeechAudioBounds(
        currentDecodedSpeechBounds,
        currentRange?.relativePlaybackRate ?? 1,
      )
    : previewVoiceDurationSec
      ? {
          speechStartSec: Math.min(0.07, previewVoiceDurationSec * 0.03),
          speechEndSec: Math.max(0.25, previewVoiceDurationSec - 0.09),
        }
      : null;
  const activeWebSpeechRatio =
    isPlaying &&
    !currentNeuralAudio &&
    currentScene &&
    speakingSceneNumber === currentScene.sceneNumber &&
    webSpeechBoundary?.sceneNumber === currentScene.sceneNumber
      ? webSpeechBoundary.progress
      : null;
  const voiceSyncedProgress =
    activeWebSpeechRatio !== null
      ? activeWebSpeechRatio
      : computeVoiceSyncedProgress(
          sceneElapsedSec,
          effectiveSceneDurationSec,
          activeScaledSpeechBounds,
        );
  const isPortrait = mediaConfig.aspectRatio === "9:16";
  const gradientPreset = getSceneGradientPreset(
    safeSceneIndex,
    currentScene?.media?.gradientPresetId,
  );
  const activeIllustrationTheme = currentScene
    ? detectSceneIllustrationTheme(currentScene, safeSceneIndex, scenes.length)
    : "workflow_pipeline";
  const editBehavior = useMemo(
    () =>
      resolveEditingStyleBehavior(
        cinematic.editingStyle,
        cinematic.visualStyle,
      ),
    [cinematic.editingStyle, cinematic.visualStyle],
  );
  const isPaperCutoutMode = cinematic.visualStyle === "paper_cutout";
  const isStickmanLowPolyMode = cinematic.visualStyle === "stickman_3d_lowpoly";
  const activeBeatMediaInfo = resolveActiveSceneMedia(
    currentScene,
    isPlaying ? voiceSyncedProgress : sceneProgress,
  );
  const activeDisplayMedia = activeBeatMediaInfo.media ?? currentScene?.media;
  const activeBeatBlendAlpha =
    !reducedMotion &&
    activeBeatMediaInfo.beatCount > 1 &&
    activeBeatMediaInfo.nextMedia?.kind === "image" &&
    activeBeatMediaInfo.beatProgress > 0.82
      ? smootherstep((activeBeatMediaInfo.beatProgress - 0.82) / 0.18)
      : 0;
  const plannedPanelCount = useMemo(
    () => countPlannedAiPanels(scenes, aiImageDensity),
    [scenes, aiImageDensity],
  );
  const totalAssignedPanelCount = useMemo(
    () =>
      scenes.reduce((sum, s) => {
        if (s.mediaSequence && s.mediaSequence.length > 0) {
          return sum + s.mediaSequence.length;
        }
        return sum + (s.media && s.media.source !== "gradient" ? 1 : 0);
      }, 0),
    [scenes],
  );
  const activeImageFailed = Boolean(
    activeDisplayMedia?.url && failedImageUrls[activeDisplayMedia.url],
  );
  const hasRealVisualMedia = Boolean(
    activeDisplayMedia?.url &&
      activeDisplayMedia.source !== "gradient" &&
      !activeImageFailed,
  );
  const showPreviewIllustration = Boolean(
    currentScene &&
      cinematic.illustrationsEnabled &&
      cinematic.visualStyle !== "minimal_kinetic" &&
      !isPaperCutoutMode &&
      !isStickmanLowPolyMode &&
      !hasRealVisualMedia,
  );
  const hideRedundantStickmanPuppet =
    isPaperCutoutMode ||
    isStickmanLowPolyMode ||
    ((currentScene?.media?.source === "google_flow" ||
      currentScene?.media?.source === "ai_generated") &&
      cinematic.puppetPreset === "stickman_sketch");
  const showPreviewArtCanvas = Boolean(
    currentScene &&
      (isPaperCutoutMode ||
        isStickmanLowPolyMode ||
        showPreviewIllustration ||
        (cinematic.puppetPreset !== "none" && !hideRedundantStickmanPuppet)),
  );

  // Sinkronkan kanvas ilustrasi animasi kontekstual, Paper-Cutout, Stickman 3D & Puppet di Live Preview
  useEffect(() => {
    const canvas = previewArtCanvasRef.current;
    if (!canvas || !showPreviewArtCanvas || !currentScene) {
      return;
    }
    const stageIsPortrait = isPortrait && !isViralLetterbox;
    const targetW = stageIsPortrait ? 540 : 960;
    const targetH = stageIsPortrait ? 960 : 540;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    ctx.clearRect(0, 0, targetW, targetH);

    const isSpeakingNow =
      speakingSceneNumber === currentScene.sceneNumber || isPlaying;
    const previewMouthLevel =
      isSpeakingNow && !reducedMotion
        ? computeOrganicSpeechMouthLevel(displayTimeSec, true)
        : 0;

    if (isPaperCutoutMode) {
      drawPaperCutoutScene(ctx, {
        width: targetW,
        height: targetH,
        isPortrait: stageIsPortrait,
        scene: currentScene,
        sceneIndex: safeSceneIndex,
        totalScenes: scenes.length,
        sceneProgress: isPlaying
          ? voiceSyncedProgress
          : Math.max(0.55, voiceSyncedProgress),
        sceneElapsedSec: reducedMotion ? 0.6 : sceneElapsedSec,
        totalElapsedSec: reducedMotion ? 0.6 : displayTimeSec,
        mouthLevel: previewMouthLevel,
        emotion: resolveSceneVoiceEmotion(currentScene, tone),
        accentColor: gradientPreset.accent,
        hasCustomMedia: hasRealVisualMedia,
      });
    } else if (isStickmanLowPolyMode) {
      drawStickmanLowPoly3DScene(ctx, {
        width: targetW,
        height: targetH,
        isPortrait: stageIsPortrait,
        scene: currentScene,
        sceneIndex: safeSceneIndex,
        totalScenes: scenes.length,
        sceneProgress: isPlaying
          ? voiceSyncedProgress
          : Math.max(0.55, voiceSyncedProgress),
        sceneElapsedSec: reducedMotion ? 0.6 : sceneElapsedSec,
        totalElapsedSec: reducedMotion ? 0.6 : displayTimeSec,
        mouthLevel: previewMouthLevel,
        emotion: resolveSceneVoiceEmotion(currentScene, tone),
        accentColor: gradientPreset.accent,
        hasCustomMedia: hasRealVisualMedia,
      });
    } else if (showPreviewIllustration) {
      drawContextualSceneIllustration(ctx, {
        width: targetW,
        height: targetH,
        theme: activeIllustrationTheme,
        sceneProgress: isPlaying
          ? voiceSyncedProgress
          : Math.max(0.65, voiceSyncedProgress),
        sceneElapsedSec: reducedMotion ? 0.5 : sceneElapsedSec,
        accentColor: gradientPreset.accent,
        isPortrait: stageIsPortrait,
        opacity: 0.9,
      });
    }

    if (cinematic.puppetPreset !== "none" && !hideRedundantStickmanPuppet) {
      drawProceduralPuppet(ctx, {
        preset: cinematic.puppetPreset,
        width: targetW,
        height: targetH,
        isPortrait: stageIsPortrait,
        elapsedSec: reducedMotion ? 0 : displayTimeSec,
        sceneElapsedSec: reducedMotion ? 0.6 : sceneElapsedSec,
        sceneDurationSec: effectiveSceneDurationSec,
        sceneIndex: safeSceneIndex,
        mouthLevel: previewMouthLevel,
        emotion: resolveSceneVoiceEmotion(currentScene, tone),
        accentColor: gradientPreset.accent,
        brandMascot,
      });
    }
  }, [
    showPreviewArtCanvas,
    showPreviewIllustration,
    isPaperCutoutMode,
    isStickmanLowPolyMode,
    hasRealVisualMedia,
    safeSceneIndex,
    scenes.length,
    isPortrait,
    isViralLetterbox,
    activeIllustrationTheme,
    isPlaying,
    voiceSyncedProgress,
    sceneElapsedSec,
    effectiveSceneDurationSec,
    displayTimeSec,
    reducedMotion,
    gradientPreset.accent,
    cinematic.puppetPreset,
    brandMascot,
    hideRedundantStickmanPuppet,
    speakingSceneNumber,
    currentScene,
    tone,
    manhwaSpriteRevision,
  ]);

  const shortcutActionsRef = useRef({
    togglePlay: () => {},
    prevScene: () => {},
    nextScene: () => {},
    toggleMute: () => {},
    toggleSubtitle: () => {},
  });

  useEffect(() => {
    shortcutActionsRef.current = {
      togglePlay: () => {
        if (!isRendering && currentScene) {
          handleTogglePlay();
        }
      },
      prevScene: () => {
        if (safeSceneIndex > 0) {
          jumpToScene(safeSceneIndex - 1);
        }
      },
      nextScene: () => {
        if (safeSceneIndex < scenes.length - 1) {
          jumpToScene(safeSceneIndex + 1);
        }
      },
      toggleMute: () => {
        const next = !mediaConfig.ttsEnabled;
        if (!next) {
          stopAllVoiceover();
          setSpeakingSceneNumber(null);
        }
        onMediaConfigChange({ ttsEnabled: next });
      },
      toggleSubtitle: () => {
        onMediaConfigChange({ showSubtitles: !mediaConfig.showSubtitles });
      },
    };
  });

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const handlePlayerKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.code === "Space") {
        event.preventDefault();
        shortcutActionsRef.current.togglePlay();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        shortcutActionsRef.current.prevScene();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        shortcutActionsRef.current.nextScene();
      } else if (event.key.toLowerCase() === "m") {
        shortcutActionsRef.current.toggleMute();
      } else if (event.key.toLowerCase() === "s") {
        shortcutActionsRef.current.toggleSubtitle();
      }
    };
    window.addEventListener("keydown", handlePlayerKeyDown);
    return () => {
      window.removeEventListener("keydown", handlePlayerKeyDown);
    };
  }, []);

  if (!currentScene || !currentRange) {
    return null;
  }

  const totalProgressPct =
    totalDurationSeconds > 0
      ? Math.min(100, (displayTimeSec / totalDurationSeconds) * 100)
      : 0;
  const resolvedSceneAnimations = useMemo(() => {
    const list: SceneAnimationPlan[] = [];
    for (let i = 0; i < scenes.length; i += 1) {
      const prev = i > 0 ? list[i - 1] : undefined;
      list.push(
        resolveSceneAnimation(scenes[i], i, scenes.length, {
          animationPlan,
          tone,
          previousPlan: prev,
        }),
      );
    }
    return list;
  }, [scenes, animationPlan, tone]);
  const activeAnimation =
    resolvedSceneAnimations[safeSceneIndex] ??
    resolveSceneAnimation(currentScene, safeSceneIndex, scenes.length, {
      animationPlan,
      tone,
    });
  const activeMoodMeta = getSceneMoodMeta(activeAnimation.scene_mood);
  const activeCameraProgress =
    activeBeatMediaInfo.beatCount > 1
      ? activeBeatMediaInfo.beatProgress
      : sceneProgress;
  const activeCameraBeatIndex =
    activeBeatMediaInfo.beatCount > 1 ? activeBeatMediaInfo.beatIndex : 0;
  const cameraTransform = reducedMotion
    ? { scale: 1, panXRatio: 0, panYRatio: 0 }
    : computeCameraMotionTransform(
        activeAnimation.cameraMotion,
        activeCameraProgress,
        sceneElapsedSec,
        activeCameraBeatIndex,
      );
  const handheldDrift = reducedMotion
    ? { xRatio: 0, yRatio: 0, rotationRad: 0 }
    : computeHandheldDrift(displayTimeSec, cinematic.handheldStrength);
  const activeFoleySfx = resolveSceneFoleySfx(
    currentScene,
    safeSceneIndex,
    scenes.length,
    mediaConfig.aspectRatio,
  );
  const hasImpactShake =
    !reducedMotion &&
    activeAnimation.scene_mood !== "story_emotional" &&
    (Boolean(activeAnimation.moodGraphics?.cameraShake) ||
      (cinematic.chromaticImpact &&
        (safeSceneIndex === 0 ||
          safeSceneIndex === scenes.length - 1 ||
          activeFoleySfx === "sub_drop" ||
          activeFoleySfx === "heartbeat_thud" ||
          activeFoleySfx === "tape_stop")));
  const impactShake = computeCameraImpactShake(sceneElapsedSec, hasImpactShake);
  const patternInterruptBoost = reducedMotion
    ? 1
    : computePatternInterruptScale(sceneElapsedSec, effectiveSceneDurationSec);
  const stageViewportIsPortrait = isPortrait && !isViralLetterbox;
  const stageViewportW = stageViewportIsPortrait ? 9 : 16;
  const stageViewportH = stageViewportIsPortrait ? 16 : 9;
  const rawCombinedScale =
    (cameraTransform.scale +
      (!reducedMotion && cinematic.handheldStrength > 0 ? 0.015 : 0)) *
    patternInterruptBoost;
  const safeCoverTransform = computeSafeCoverViewportTransform({
    scale: rawCombinedScale,
    panXRatio: cameraTransform.panXRatio + handheldDrift.xRatio + impactShake.xRatio,
    panYRatio: cameraTransform.panYRatio + handheldDrift.yRatio + impactShake.yRatio,
    rotationRad: handheldDrift.rotationRad + impactShake.rotationRad,
    viewportWidth: stageViewportW,
    viewportHeight: stageViewportH,
  });
  const resolveImageObjectPosition = (url?: string): string => {
    if (!url) return "50% 50%";
    const dims = loadedImageDims[url];
    if (!dims) return "50% 42%";
    const focalY = computeSmartFocalPointY(
      dims.w,
      dims.h,
      stageViewportW,
      stageViewportH,
    );
    return `50% ${(focalY * 100).toFixed(1)}%`;
  };
  const visualTransformStyle = {
    transform: `translate3d(${(safeCoverTransform.panXRatio * 100).toFixed(2)}%, ${(safeCoverTransform.panYRatio * 100).toFixed(2)}%, 0) scale(${safeCoverTransform.scale.toFixed(3)}) rotate(${(safeCoverTransform.rotationRad * 57.2958).toFixed(2)}deg)`,
  };
  const nextBeatTransformStyle = {
    transform: `translate3d(${(safeCoverTransform.panXRatio * 85).toFixed(2)}%, ${(safeCoverTransform.panYRatio * 85).toFixed(2)}%, 0) scale(${(safeCoverTransform.scale * (1.018 - activeBeatBlendAlpha * 0.018)).toFixed(3)}) rotate(${(safeCoverTransform.rotationRad * 0.85 * 57.2958).toFixed(2)}deg)`,
    opacity: activeBeatBlendAlpha,
  };
  const rawLayoutType = resolveSceneLayoutType(
    currentScene,
    safeSceneIndex,
    scenes.length,
    mediaConfig.aspectRatio,
  );
  const activeLayoutType =
    cinematic.editingStyle === "comic_mascot" ||
    cinematic.visualStyle === "ai_illustration" ||
    Boolean(activeDisplayMedia?.aiStyle)
      ? "fullscreen"
      : rawLayoutType;
  const activeInfographicPoints = extractInfographicPoints(currentScene);
  const syncedInfographicStep = computeSyncedInfographicStep(
    activeInfographicPoints.length,
    isPlaying ? voiceSyncedProgress : 1,
  );
  const kineticSubtitleLine =
    mediaConfig.showSubtitles && currentScene.narration.trim()
      ? getActiveKineticSubtitleLine(
          currentScene.narration,
          voiceSyncedProgress,
          resolveSubtitleMaxWords(isPortrait, cinematic.subtitleStyle),
        )
      : null;
  const subtitleAnchorTopPct = Math.round(
    getSubtitleAnchorYRatio(isPortrait, cinematic.subtitleStyle) * 100,
  );
  const handleDownloadSrt = () => {
    const srtContent = generateProjectSrt(
      scenes.map((scene, idx) => {
        const asset = sceneAudioMap[scene.sceneNumber];
        const rawBounds = asset
          ? localSpeechBounds[buildAudioAssetDurationKey(asset)]
          : undefined;
        const relRate = sceneRanges[idx]?.relativePlaybackRate ?? 1;
        return {
          narration: scene.narration,
          startSec: sceneRanges[idx]?.startSecond ?? 0,
          endSec: sceneRanges[idx]?.endSecond ?? scene.durationSeconds,
          speechBounds: rawBounds
            ? scaleSpeechAudioBounds(rawBounds, relRate)
            : null,
        };
      }),
      {
        isPortrait,
        style: cinematic.subtitleStyle,
      },
    );
    if (!srtContent.trim()) return;
    const blob = new Blob([srtContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const safeSlug = topic
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
    triggerUrlDownload(url, `${safeSlug || "albet-ai-studio"}-subtitles.srt`);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const viralChecklist = evaluateViralProductionChecklist({
    scenes,
    mediaConfig,
    readyAudioCount: neuralAudioReadyCount,
    hasMixedVoiceFallback: hasMixedGeminiFallback,
    staleCharacterAudioCount,
  });
  const colorGradeStyle = (() => {
    switch (cinematic.colorGrade) {
      case "kodak_warm":
        return {
          background:
            "linear-gradient(135deg, rgba(245,158,11,0.14) 0%, rgba(251,146,60,0.05) 55%, rgba(15,23,42,0.18) 100%)",
        };
      case "cyber_neon":
        return {
          background:
            "linear-gradient(135deg, rgba(34,211,238,0.12) 0%, rgba(139,92,246,0.08) 50%, rgba(232,121,249,0.12) 100%)",
        };
      case "documentary_matte":
        return {
          background:
            "radial-gradient(circle at center, rgba(148,163,184,0.06) 25%, rgba(2,6,23,0.32) 100%)",
        };
      case "editorial_clean":
        return { background: "rgba(248,250,252,0.04)" };
      case "none":
        return undefined;
    }
  })();

  // Transisi keluar halus di akhir scene saat menuju scene berikutnya (mengikuti durasi asli audio)
  const remainingInSceneSec = Math.max(
    0,
    effectiveSceneDurationSec - sceneElapsedSec,
  );
  const transitionWindowSec = Math.min(
    activeAnimation.transitionDurationSec ?? SCENE_TRANSITION_DURATION_SEC,
    effectiveSceneDurationSec * 0.35,
  );
  const isInTransitionOut =
    !reducedMotion &&
    isPlaying &&
    safeSceneIndex < scenes.length - 1 &&
    remainingInSceneSec <= transitionWindowSec &&
    transitionWindowSec > 0;
  const transitionProgress = isInTransitionOut
    ? Math.max(0, Math.min(1, 1 - remainingInSceneSec / transitionWindowSec))
    : 0;

  const nextScenePreview =
    safeSceneIndex < scenes.length - 1 ? scenes[safeSceneIndex + 1] : undefined;
  const nextScenePreviewMedia = nextScenePreview
    ? resolveActiveSceneMedia(nextScenePreview, 0).media ?? nextScenePreview.media
    : undefined;
  const nextSceneGradient = nextScenePreview
    ? getSceneGradientPreset(
        safeSceneIndex + 1,
        nextScenePreview.media?.gradientPresetId,
      )
    : undefined;

  const stageTransitionStyle = (() => {
    if (!isInTransitionOut) {
      return undefined;
    }
    const eased =
      transitionProgress *
      transitionProgress *
      transitionProgress *
      (transitionProgress * (transitionProgress * 6 - 15) + 10);
    const expEase =
      transitionProgress >= 1 ? 1 : 1 - Math.pow(2, -9 * transitionProgress);
    const midPeak = Math.sin(transitionProgress * Math.PI);
    switch (activeAnimation.transitionOut) {
      case "zoom_punch":
        return {
          transform: `scale(${(1 + expEase * 0.28).toFixed(3)})`,
          opacity: 1 - eased * 0.92,
        };
      case "micro_glitch": {
        const jitterX = (Math.sin(transitionProgress * 55) * midPeak * 5.2).toFixed(1);
        return {
          transform: `translate3d(${jitterX}%, 0, 0) scale(${(1 + midPeak * 0.05).toFixed(3)})`,
          filter: `contrast(${(1 + midPeak * 0.55).toFixed(2)}) saturate(${(1 + midPeak * 0.6).toFixed(2)})`,
          opacity: transitionProgress < 0.55 ? 1 : 1 - ((transitionProgress - 0.55) / 0.45),
        };
      }
      case "whip_pan":
        return {
          transform: `translate3d(${(-expEase * 100).toFixed(1)}%, 0, 0)`,
          filter: `blur(${(midPeak * 5.5).toFixed(1)}px)`,
          opacity: 1 - expEase * 0.25,
        };
      case "whip_pan_right":
        return {
          transform: `translate3d(${(expEase * 100).toFixed(1)}%, 0, 0)`,
          filter: `blur(${(midPeak * 5.5).toFixed(1)}px)`,
          opacity: 1 - expEase * 0.25,
        };
      case "diagonal_wipe":
        return {
          clipPath: `polygon(${(expEase * 124).toFixed(1)}% 0%, 100% 0%, 100% 100%, ${Math.max(0, expEase * 124 - 24).toFixed(1)}% 100%)`,
        };
      case "slide_up":
        return {
          transform: `translate3d(0, ${(-expEase * 100).toFixed(1)}%, 0)`,
          opacity: 1 - expEase * 0.2,
        };
      case "light_flash":
        return {
          transform: `scale(${(1 + eased * 0.035).toFixed(3)})`,
          opacity: 1 - eased,
        };
      case "crossfade":
        return {
          transform: `scale(${(1 + eased * 0.022).toFixed(3)})`,
          opacity: 1 - eased,
        };
      case "slide-left":
        return {
          transform: `translate3d(${(-eased * 100).toFixed(1)}%, 0, 0)`,
          filter: `blur(${(midPeak * 3.5).toFixed(1)}px)`,
        };
      case "zoom-blur":
        return {
          transform: `scale(${(1 + eased * 0.16).toFixed(3)})`,
          filter: `blur(${(midPeak * 4.5).toFixed(1)}px)`,
          opacity: 1 - eased,
        };
      case "flash-cut":
        return {
          opacity: transitionProgress < 0.5 ? 1 : 0,
        };
    }
  })();

  const flashCutOpacity =
    isInTransitionOut &&
    (activeAnimation.transitionOut === "flash-cut" ||
      activeAnimation.transitionOut === "zoom_punch")
      ? Math.sin(transitionProgress * Math.PI) *
        (activeAnimation.transitionOut === "zoom_punch" ? 0.36 : 0.85)
      : 0;
  const lightFlashOpacity =
    isInTransitionOut && activeAnimation.transitionOut === "light_flash"
      ? Math.pow(Math.sin(transitionProgress * Math.PI), 1.35) * 0.52
      : 0;

  // Teks layar bersih (tanpa awalan HOOK:/label scene, maks 5 kata) — sama dengan render .webm.
  const cleanOnScreenText = sanitizeOnScreenText(
    currentScene.onScreenText,
    currentScene.label,
    5,
  );

  const headlineDisplay =
    activeAnimation.textAnimation === "typewriter" &&
    !reducedMotion &&
    isPlaying
      ? computeTypewriterText(
          cleanOnScreenText,
          sceneElapsedSec,
          effectiveSceneDurationSec,
        )
      : {
          visibleText: cleanOnScreenText || "(Teks layar kosong)",
          showCursor: false,
        };

  const selectedFallbackVoiceLabel = (() => {
    if (mediaConfig.ttsVoiceURI) {
      const found = ttsVoices.find(
        (v) => v.voiceURI === mediaConfig.ttsVoiceURI,
      );
      if (found) {
        return `${found.name} (${found.lang})`;
      }
    }
    const autoVoice = pickPreferredIndonesianVoice(undefined, activeVoiceGender);
    if (autoVoice) {
      return `Otomatis · ${autoVoice.name} (${autoVoice.lang})`;
    }
    return "Otomatis (id-ID)";
  })();

  const activeSceneEmotion = resolveSceneVoiceEmotion(currentScene, tone);
  const activeSceneEmotionMeta = getVoiceEmotionMeta(activeSceneEmotion);

  return (
    <section
      aria-label="Video Preview Player & Ekspor Video Browser"
      className="rounded-xl border border-white/[0.08] bg-[#0c1220]"
    >
      {/* Header Player & Rasio / Ekspor */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-xl border-b border-white/[0.06] px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg border border-violet-400/30 bg-violet-500/15 text-violet-200">
            <Film size={15} aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">
              Video Preview Player
            </h3>
            <p className="text-[11px] text-slate-400">
              Putar seluruh scene berurutan dengan B-Roll, subtitle, &amp;{" "}
              {neuralAudioReadyCount > 0
                ? `${neuralAudioReadyCount}/${scenes.length} trek audio siap`
                : activeEngineLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Toggle Rasio Aspek */}
          <div
            role="group"
            aria-label="Rasio aspek video"
            className="flex items-center rounded-lg border border-white/[0.09] bg-[#080d18] p-0.5 text-[11px]"
          >
            {(
              [
                { value: "9:16", label: "9:16 Short" },
                { value: "16:9", label: "16:9 YouTube" },
              ] as const
            ).map((opt) => {
              const selected = mediaConfig.aspectRatio === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={selected}
                  disabled={isRendering}
                  onClick={() => onMediaConfigChange({ aspectRatio: opt.value })}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    selected
                      ? "bg-violet-500/25 text-violet-100"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Toggle Subtitle */}
          <button
            type="button"
            aria-pressed={mediaConfig.showSubtitles}
            onClick={() =>
              onMediaConfigChange({ showSubtitles: !mediaConfig.showSubtitles })
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
              mediaConfig.showSubtitles
                ? "border-cyan-400/35 bg-cyan-500/15 text-cyan-100"
                : "border-white/[0.09] bg-[#080d18] text-slate-400 hover:text-slate-200"
            }`}
          >
            <Subtitles size={13} aria-hidden="true" />
            Subtitle
          </button>

          {/* Pemilih Cepat Karakter Maskot: Karakter 1 (Manhwa - Default) vs Karakter 2 (Classic - Lama) */}
          <div
            className="inline-flex items-center rounded-lg border border-white/[0.09] bg-[#080d18] p-0.5 text-[11px]"
            role="group"
            aria-label="Pemilih Cepat Karakter Maskot"
          >
            <button
              type="button"
              aria-pressed={
                cinematic.puppetPreset !== "none" &&
                activeMascotCharacter === "manhwa"
              }
              onClick={() =>
                updateCinematicConfig({
                  puppetPreset: "chibi_comic",
                  brandMascot: {
                    ...brandMascot,
                    characterId: "manhwa",
                  },
                })
              }
              title="Karakter 1 (Default): Albet Manhwa Baru — PNG transparan pojok kanan bawah"
              className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                cinematic.puppetPreset !== "none" &&
                activeMascotCharacter === "manhwa"
                  ? "bg-cyan-500/25 text-cyan-100"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Karakter 1: Manhwa
            </button>
            <button
              type="button"
              aria-pressed={
                cinematic.puppetPreset !== "none" &&
                activeMascotCharacter === "classic"
              }
              onClick={() =>
                updateCinematicConfig({
                  puppetPreset:
                    cinematic.puppetPreset === "creator_hoodie" ||
                    cinematic.puppetPreset === "mentor_glasses" ||
                    cinematic.puppetPreset === "stickman_sketch" ||
                    cinematic.puppetPreset === "cute_bot"
                      ? cinematic.puppetPreset
                      : "creator_hoodie",
                  brandMascot: {
                    ...brandMascot,
                    characterId: "classic",
                  },
                })
              }
              title="Karakter 2 (Alternatif): Albet Classic Lama"
              className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                cinematic.puppetPreset !== "none" &&
                activeMascotCharacter === "classic"
                  ? "bg-violet-500/25 text-violet-100"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Karakter 2: Classic
            </button>
          </div>

          {/* Toggle Mode Fokus Preview */}
          <button
            type="button"
            aria-pressed={focusPreviewMode}
            onClick={() => setFocusPreviewMode((prev) => !prev)}
            title={
              focusPreviewMode
                ? "Tampilkan kembali panel pengaturan kanan"
                : "Perbesar area preview (sembunyikan panel pengaturan sementara)"
            }
            className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors lg:inline-flex ${
              focusPreviewMode
                ? "border-violet-400/45 bg-violet-500/20 text-violet-100"
                : "border-white/[0.09] bg-[#080d18] text-slate-300 hover:text-white"
            }`}
          >
            {focusPreviewMode ? (
              <Minimize2 size={12} aria-hidden="true" />
            ) : (
              <Maximize2 size={12} aria-hidden="true" />
            )}
            {focusPreviewMode ? "Tampilkan Kontrol" : "Fokus Preview"}
          </button>

          {/* Render & Unduh .webm */}
          {!isRendering && (
            <button
              type="button"
              onClick={handleDownloadSrt}
              disabled={scenes.length === 0}
              title="Ekspor file softsub .srt bersih untuk upload Closed Captions (SEO YouTube)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download size={12} aria-hidden="true" />
              Unduh .SRT (YouTube CC)
            </button>
          )}
          {isRendering ? (
            <button
              type="button"
              onClick={handleCancelRender}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-100 transition-colors hover:bg-rose-500/25"
            >
              <Square size={12} aria-hidden="true" />
              Batalkan Render
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleRenderWebm()}
              disabled={!webmSupported || scenes.length === 0}
              title={
                webmSupported
                  ? `Render ${totalDurationSeconds}d secara real-time di browser ke berkas .webm${neuralAudioReadyCount > 0 ? " beserta trek audio Neural" : ""}`
                  : "MediaRecorder Canvas tidak didukung browser ini"
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-500 to-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download size={13} aria-hidden="true" />
              Render &amp; Unduh Video (.webm)
            </button>
          )}
        </div>
      </div>

      {/* Stage Area (Sticky Kiri) + Panel Kontrol 3 Tab Ringkas (Kanan) */}
      <div
        className={`grid items-start gap-5 p-4 sm:p-5 ${
          focusPreviewMode ? "grid-cols-1" : "lg:grid-cols-[minmax(0,1fr)_360px]"
        }`}
      >
        {/* Stage Video Preview — sticky top-4 agar seimbang tanpa ruang kosong saat scroll */}
        <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.06] bg-[#070b14] p-4 lg:sticky lg:top-4 self-start">
          {/* Bar Telemetri Preview (di LUAR frame video agar tampilan video bersih 100%) */}
          <div className="mb-2.5 flex w-full max-w-[720px] flex-wrap items-center justify-between gap-2 text-[10px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md border border-violet-400/30 bg-violet-500/15 px-2 py-0.5 font-semibold text-violet-100">
                Scene {currentScene.sceneNumber}/{scenes.length} ·{" "}
                {currentScene.label}
              </span>
              {currentNeuralAudio && (
                <span className="rounded-md border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-200">
                  {currentNeuralAudio.badgeLabel}
                </span>
              )}
              <span className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-slate-300">
                {activeDisplayMedia?.source === "google_flow"
                  ? "Google Flow"
                  : activeDisplayMedia?.source === "ai_generated"
                    ? activeDisplayMedia.photographer ?? "Ilustrasi AI"
                    : activeDisplayMedia?.source === "pexels"
                      ? `Pexels · ${activeDisplayMedia.photographer ?? "HD"}`
                      : activeDisplayMedia?.source === "pixabay"
                        ? `${activeDisplayMedia.mediaSubType === "illustration" ? "Ilustrasi Pixabay" : "Pixabay"} · ${activeDisplayMedia.photographer ?? "HD"}`
                        : activeDisplayMedia?.source === "upload"
                          ? "Media Lokal"
                          : `Gradien (${gradientPreset.label})`}
              </span>
              {activeBeatMediaInfo.beatCount > 1 && (
                <span className="rounded-md border border-fuchsia-400/35 bg-fuchsia-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-fuchsia-200">
                  Panel {activeBeatMediaInfo.beatIndex + 1}/{activeBeatMediaInfo.beatCount}
                </span>
              )}
            </div>
            <span className="font-mono text-cyan-200">
              {formatTimecode(displayTimeSec)} /{" "}
              {formatTimecode(totalDurationSeconds)}
            </span>
          </div>

          <div
            className={`relative w-full overflow-hidden rounded-xl border border-violet-400/30 shadow-2xl shadow-black/60 ring-1 ring-inset ring-white/10 ${
              isPortrait
                ? "aspect-[9/16] max-h-[500px] max-w-[282px]"
                : "aspect-[16/9] max-w-[720px]"
            }`}
            style={{
              background: isViralLetterbox
                ? "#FFFFFF"
                : `linear-gradient(145deg, ${gradientPreset.from}, ${gradientPreset.via} 50%, ${gradientPreset.to})`,
            }}
          >
            {/* Header Putih Viral Letterbox 9:16 (Judul Bold Hitam + Highlight Kotak Merah) */}
            {isViralLetterbox && (
              <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex h-[34%] items-center justify-center bg-white px-3 text-center">
                <p className="text-[14px] font-black leading-[1.22] tracking-tight text-slate-950">
                  {letterboxTitleParts.before && (
                    <span>{letterboxTitleParts.before} </span>
                  )}
                  {letterboxTitleParts.highlight && (
                    <span className="inline-block rounded bg-red-600 px-1.5 py-0.5 text-white">
                      {letterboxTitleParts.highlight}
                    </span>
                  )}
                  {letterboxTitleParts.after && (
                    <span> {letterboxTitleParts.after}</span>
                  )}
                </p>
              </div>
            )}

            {/* Footer Putih Viral Letterbox 9:16 (PART X + Tombol Merah FULL VIDEO YOUTUBE) */}
            {isViralLetterbox && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex h-[34%] items-start justify-between gap-2 bg-white px-3 pt-6">
                <span className="text-[20px] font-black leading-none tracking-tight text-slate-950">
                  {brandMascot.partLabel || "PART 1"}
                </span>
                <div className="rounded-lg border-2 border-slate-950 bg-red-600 px-2.5 py-1.5 text-center text-white shadow-sm ring-1 ring-inset ring-white/80">
                  <p className="text-[8px] font-black leading-tight tracking-wide">
                    FULL VIDEO:
                  </p>
                  <p className="text-[9px] font-black leading-tight tracking-wide">
                    YOUTUBE: {brandMascot.channelName}
                  </p>
                </div>
              </div>
            )}

            {/* Incoming Scene Preview Layer (di bawah layar keluar saat transisi aktif agar whip_pan/diagonal_wipe/slide_up/crossfade menyambung mulus ke Scene berikutnya!) */}
            {isInTransitionOut && nextScenePreview && (
              <div
                aria-hidden="true"
                className={
                  isViralLetterbox
                    ? "pointer-events-none absolute inset-x-0 top-[34.18%] z-[9] h-[31.64%] overflow-hidden"
                    : "pointer-events-none absolute inset-0 z-0 overflow-hidden"
                }
                style={
                  nextSceneGradient
                    ? {
                        background: `linear-gradient(145deg, ${nextSceneGradient.from}, ${nextSceneGradient.via} 50%, ${nextSceneGradient.to})`,
                      }
                    : undefined
                }
              >
                {nextScenePreviewMedia?.url &&
                  nextScenePreviewMedia.kind === "image" &&
                  !failedImageUrls[nextScenePreviewMedia.url] && (
                    <img
                      src={nextScenePreviewMedia.url}
                      alt=""
                      style={{
                        objectPosition: resolveImageObjectPosition(
                          nextScenePreviewMedia.url,
                        ),
                      }}
                      className="absolute inset-0 size-full scale-[1.03] object-cover"
                    />
                  )}
              </div>
            )}

            {/* Visual Layer: Video B-Roll / Foto / Komik 16:9 di tengah bila Letterbox aktif */}
            <div
              key={`stage-scene-${currentScene.sceneNumber}`}
              className={
                isViralLetterbox
                  ? "absolute inset-x-0 top-[34.18%] z-10 h-[31.64%] overflow-hidden border-y-2 border-slate-950 will-change-transform"
                  : "absolute inset-0 overflow-hidden will-change-transform"
              }
              style={{
                ...(isViralLetterbox
                  ? {
                      background: `linear-gradient(145deg, ${gradientPreset.from}, ${gradientPreset.via} 50%, ${gradientPreset.to})`,
                    }
                  : {}),
                ...stageTransitionStyle,
              }}
            >
              {activeDisplayMedia?.url && activeDisplayMedia.kind === "video" ? (
                <video
                  ref={videoRef}
                  key={activeDisplayMedia.url}
                  src={activeDisplayMedia.url}
                  poster={activeDisplayMedia.previewImageUrl}
                  muted
                  loop
                  playsInline
                  crossOrigin="anonymous"
                  style={visualTransformStyle}
                  className="absolute inset-0 size-full object-cover will-change-transform"
                />
              ) : activeDisplayMedia?.url &&
                activeDisplayMedia.kind === "image" &&
                !activeImageFailed ? (
                <>
                  <img
                    key={activeDisplayMedia.url}
                    src={activeDisplayMedia.url}
                    alt={activeDisplayMedia.beatCaption || currentScene.visualCue}
                    crossOrigin={
                      activeDisplayMedia.url.startsWith("blob:") ||
                      activeDisplayMedia.url.startsWith("data:")
                        ? undefined
                        : "anonymous"
                    }
                    onError={() => {
                      const brokenUrl = activeDisplayMedia.url;
                      if (!brokenUrl) return;
                      setFailedImageUrls((prev) =>
                        prev[brokenUrl] ? prev : { ...prev, [brokenUrl]: true },
                      );
                    }}
                    onLoad={(event) => {
                      const img = event.currentTarget;
                      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                        const imgUrl = activeDisplayMedia.url;
                        if (!imgUrl) return;
                        setLoadedImageDims((prev) => {
                          const existing = prev[imgUrl];
                          if (
                            existing &&
                            existing.w === img.naturalWidth &&
                            existing.h === img.naturalHeight
                          ) {
                            return prev;
                          }
                          return {
                            ...prev,
                            [imgUrl]: {
                              w: img.naturalWidth,
                              h: img.naturalHeight,
                            },
                          };
                        });
                      }
                    }}
                    style={{
                      ...visualTransformStyle,
                      objectPosition: resolveImageObjectPosition(
                        activeDisplayMedia.url,
                      ),
                    }}
                    className="absolute inset-0 size-full object-cover will-change-transform"
                  />
                  {activeBeatBlendAlpha > 0.01 &&
                    activeBeatMediaInfo.nextMedia?.url &&
                    activeBeatMediaInfo.nextMedia.kind === "image" && (
                      <img
                        src={activeBeatMediaInfo.nextMedia.url}
                        alt=""
                        aria-hidden="true"
                        crossOrigin={
                          activeBeatMediaInfo.nextMedia.url.startsWith("blob:") ||
                          activeBeatMediaInfo.nextMedia.url.startsWith("data:")
                            ? undefined
                            : "anonymous"
                        }
                        onLoad={(event) => {
                          const img = event.currentTarget;
                          const nextUrl = activeBeatMediaInfo.nextMedia?.url;
                          if (nextUrl && img.naturalWidth > 0 && img.naturalHeight > 0) {
                            setLoadedImageDims((prev) =>
                              prev[nextUrl]
                                ? prev
                                : {
                                    ...prev,
                                    [nextUrl]: {
                                      w: img.naturalWidth,
                                      h: img.naturalHeight,
                                    },
                                  },
                            );
                          }
                        }}
                        style={{
                          ...nextBeatTransformStyle,
                          objectPosition: resolveImageObjectPosition(
                            activeBeatMediaInfo.nextMedia.url,
                          ),
                        }}
                        className="pointer-events-none absolute inset-0 size-full object-cover will-change-transform"
                      />
                    )}
                </>
              ) : (
                <div
                  aria-hidden="true"
                  style={visualTransformStyle}
                  className="pointer-events-none absolute inset-0 will-change-transform"
                >
                  <div
                    className="absolute -left-10 -top-10 size-56 rounded-full blur-3xl"
                    style={{ background: gradientPreset.orbPrimary }}
                  />
                  <div
                    className="absolute -bottom-10 -right-10 size-56 rounded-full blur-3xl"
                    style={{ background: gradientPreset.orbSecondary }}
                  />
                  <div
                    className="absolute inset-0 opacity-20"
                    style={{
                      backgroundImage:
                        "linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)",
                      backgroundSize: "32px 32px",
                    }}
                  />
                </div>
              )}

              {/* Vignette Sinematik Radial + Scrim keterbacaan teks atas & bawah yang halus agar ilustrasi AI tetap cerah di tengah */}
              {isBrightAiImageStyle(activeDisplayMedia?.aiStyle) ||
              Boolean(activeDisplayMedia?.aiStyle) ||
              activeDisplayMedia?.mediaSubType === "illustration" ||
              (cinematic.editingStyle === "comic_mascot" && hasRealVisualMedia) ? (
                <>
                  <div
                    aria-hidden="true"
                    style={{
                      background:
                        "linear-gradient(to bottom, rgba(4,7,16,0.40) 0%, rgba(4,7,16,0.13) 55%, rgba(4,7,16,0) 100%)",
                    }}
                    className="pointer-events-none absolute inset-x-0 top-0 h-[24%]"
                  />
                  <div
                    aria-hidden="true"
                    style={{
                      background:
                        "linear-gradient(to top, rgba(4,7,16,0.58) 0%, rgba(4,7,16,0.22) 52%, rgba(4,7,16,0) 100%)",
                    }}
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[36%]"
                  />
                </>
              ) : (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#070b14]/65 via-[#070b14]/15 to-[#070b14]/82"
                  />
                  <div
                    aria-hidden="true"
                    style={{
                      background:
                        "radial-gradient(circle at 50% 46%, rgba(2,6,23,0) 36%, rgba(2,6,23,0.18) 66%, rgba(2,6,23,0.56) 100%)",
                    }}
                    className="pointer-events-none absolute inset-0"
                  />
                </>
              )}

              {/* Color Grading 35mm (hanya untuk B-Roll live-action/gradien agar warna ilustrasi AI tetap akurat & tajam) */}
              {colorGradeStyle && !activeDisplayMedia?.aiStyle && (
                <div
                  aria-hidden="true"
                  style={colorGradeStyle}
                  className="pointer-events-none absolute inset-0 z-[1]"
                />
              )}

              {/* Tekstur 35mm Film Grain halus (nonaktif pada ilustrasi AI agar garis & pixel tetap tajam) */}
              {!reducedMotion &&
                !activeDisplayMedia?.aiStyle &&
                cinematic.filmGrainStrength > 0.05 && (
                <div
                  aria-hidden="true"
                  style={{
                    opacity: Math.min(0.28, cinematic.filmGrainStrength * 0.32),
                    backgroundImage:
                      "radial-gradient(rgba(255,255,255,0.22) 1px, transparent 0), radial-gradient(rgba(255,255,255,0.14) 1px, transparent 0)",
                    backgroundSize: "14px 14px",
                    backgroundPosition: "0 0, 7px 7px",
                  }}
                  className="pointer-events-none absolute inset-0 z-[1] mix-blend-overlay"
                />
              )}

              {/* Motion Overlay dari Animator AI (sembunyikan Tech Grid / scanline & partikel di atas ilustrasi AI / foto / video agar wajah & karya 100% bersih!) */}
              {!hasRealVisualMedia && (
                <PreviewMotionOverlay
                  overlay={activeAnimation.motionOverlay}
                  sceneIndex={safeSceneIndex}
                  sceneElapsedSec={sceneElapsedSec}
                  displayTimeSec={displayTimeSec}
                  reducedMotion={reducedMotion}
                />
              )}

              {/* Context-Aware Mood Director Motion Graphics Layer (Safe Zone kiri-atas / Ambient Layer) */}
              {!isPaperCutoutMode && !isStickmanLowPolyMode && (
                <PreviewMoodMotionGraphics
                  spec={activeAnimation.moodGraphics}
                  sceneIndex={safeSceneIndex}
                  sceneElapsedSec={sceneElapsedSec}
                  sceneDurationSec={effectiveSceneDurationSec}
                  displayTimeSec={displayTimeSec}
                  isPortrait={stageViewportIsPortrait}
                  isPlaying={isPlaying}
                  reducedMotion={reducedMotion}
                />
              )}

              {/* Gradasi bawah halus (Cinematic Bottom Scrim) agar subtitle tanpa kotak sangat tajam terbaca */}
              {editBehavior.bottomScrimStrength > 0.05 && (
                <div
                  aria-hidden="true"
                  style={{
                    background: `linear-gradient(to top, rgba(2,6,23,${editBehavior.bottomScrimStrength.toFixed(2)}) 0%, rgba(2,6,23,${(editBehavior.bottomScrimStrength * 0.45).toFixed(2)}) 22%, rgba(2,6,23,0) 44%)`,
                  }}
                  className="pointer-events-none absolute inset-0 z-[2]"
                />
              )}

              {/* Kanvas Ilustrasi Animasi Kontekstual & 2D Puppet Lip-Sync (identik dengan .webm) */}
              {showPreviewArtCanvas && (
                <canvas
                  ref={previewArtCanvasRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-[3] size-full"
                />
              )}
            </div>

            {/* Kilatan Flash-Cut / Zoom Punch / Light Flash Transition */}
            {flashCutOpacity > 0.01 && (
              <div
                aria-hidden="true"
                style={{ opacity: flashCutOpacity }}
                className={`pointer-events-none absolute inset-0 z-20 ${
                  activeAnimation.transitionOut === "zoom_punch"
                    ? "bg-amber-300"
                    : "bg-cyan-50"
                }`}
              />
            )}
            {lightFlashOpacity > 0.01 && (
              <div
                aria-hidden="true"
                style={{
                  opacity: lightFlashOpacity,
                  background:
                    "radial-gradient(circle at 50% 45%, rgba(254,243,199,0.95) 0%, rgba(253,230,138,0.45) 55%, rgba(255,255,255,0) 100%)",
                }}
                className="pointer-events-none absolute inset-0 z-20"
              />
            )}

            {/* Flash-cut / overlay bersih — tanpa badge debug atau stiker hook di dalam frame video */}

            {/* Panduan Safe Zone 9:16 (15% atas, 25% bawah, 15% kanan — TikTok/Reels/Shorts) */}
            {isPortrait && cinematic.safeZoneOverlay && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30"
              >
                <div className="absolute inset-x-0 top-0 h-[15%] border-b border-dashed border-rose-400/70 bg-rose-500/15 flex items-end justify-center pb-0.5">
                  <span className="font-mono text-[8px] font-bold text-rose-200">
                    ZONA ATAS 15%
                  </span>
                </div>
                <div className="absolute inset-x-0 bottom-0 h-[25%] border-t border-dashed border-rose-400/70 bg-rose-500/15 flex items-start justify-center pt-0.5">
                  <span className="font-mono text-[8px] font-bold text-rose-200">
                    ZONA CAPTION / TOMBOL 25%
                  </span>
                </div>
                <div className="absolute top-[15%] bottom-[25%] right-0 w-[15%] border-l border-dashed border-amber-400/70 bg-amber-500/15 flex items-center justify-center">
                  <span className="-rotate-90 whitespace-nowrap font-mono text-[8px] font-bold text-amber-200">
                    IKON 15%
                  </span>
                </div>
              </div>
            )}

            {/* Center Content Layer: Judul/Layout di Zona Atas Aman (Simetris Horizontal, bebas tabrakan wajah karakter) */}
            <div
              className={
                isViralLetterbox
                  ? "pointer-events-none absolute inset-x-0 top-[34.18%] z-10 flex h-[31.64%] flex-col items-center justify-start px-3 pt-1.5 pb-6"
                  : `relative z-10 flex h-full flex-col items-center justify-start ${
                      isPortrait
                        ? "px-5 pt-11 pb-[36%]"
                        : "px-8 pt-5 pb-[26%]"
                    }`
              }
            >
              {activeLayoutType === "infographic_slide" ? (
                <div
                  key={`info-${currentScene.sceneNumber}`}
                  className="my-auto w-full space-y-1.5"
                >
                  <p
                    className={`font-extrabold tracking-tight text-white ${
                      isPortrait ? "text-xs sm:text-sm" : "text-sm sm:text-base"
                    }`}
                  >
                    <span
                      className="rounded px-1"
                      style={{ backgroundColor: `${gradientPreset.accent}44` }}
                    >
                      {cleanOnScreenText || currentScene.label}
                    </span>
                  </p>
                  <ul className="space-y-1">
                    {activeInfographicPoints.slice(0, 4).map((point, idx) => {
                      const reveal = isPlaying
                        ? syncedInfographicStep.getPointReveal(idx)
                        : 1;
                      const isActivePoint =
                        idx === syncedInfographicStep.activeIndex;
                      const visible = reveal > 0.05;
                      return (
                        <li
                          key={idx}
                          className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-all duration-200 ${
                            isActivePoint
                              ? "border-amber-300/75 bg-[#0d162a]/95 shadow-md"
                              : "border-white/15 bg-[#080d18]/78"
                          } ${visible ? "translate-x-0 opacity-100" : "translate-x-4 opacity-0"}`}
                        >
                          <span
                            className="flex size-5 shrink-0 items-center justify-center rounded-md text-[10px] font-black text-[#090c12]"
                            style={{
                              backgroundColor: isActivePoint
                                ? gradientPreset.accent
                                : "rgba(148,163,184,0.45)",
                            }}
                          >
                            {idx + 1}
                          </span>
                          <span
                            className={`leading-tight ${
                              isActivePoint
                                ? "font-bold text-white"
                                : "font-medium text-slate-300"
                            } ${isPortrait ? "text-[10px]" : "text-xs"}`}
                          >
                            {point}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : activeLayoutType === "chapter_bumper" ? (
                <div
                  key={`chap-${currentScene.sceneNumber}`}
                  className="my-auto w-full space-y-2 text-center"
                >
                  <span
                    className="inline-block rounded-full border px-2.5 py-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase"
                    style={{
                      borderColor: gradientPreset.accent,
                      backgroundColor: `${gradientPreset.accent}24`,
                    }}
                  >
                    BAGIAN {String(currentScene.sceneNumber).padStart(2, "0")} ·{" "}
                    {currentScene.label}
                  </span>
                  <p
                    className={`font-black leading-tight tracking-tight text-white ${
                      isPortrait ? "text-base sm:text-lg" : "text-xl sm:text-2xl"
                    }`}
                  >
                    {cleanOnScreenText || currentScene.label}
                  </p>
                  <div
                    className="mx-auto h-1 w-16 rounded-full"
                    style={{ backgroundColor: gradientPreset.accent }}
                  />
                </div>
              ) : activeLayoutType === "notes_callout" ? (
                <div
                  key={`note-${currentScene.sceneNumber}`}
                  className="my-auto w-full -rotate-[0.6deg] rounded-xl border border-amber-300/45 bg-[#0a0f1c]/90 p-3 text-left shadow-xl backdrop-blur-sm"
                >
                  <div className="flex items-start gap-2">
                    <div className="w-1 self-stretch rounded-full bg-amber-300" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-mono text-[9px] font-bold tracking-wider text-amber-300 uppercase">
                        CATATAN · {currentScene.label}
                      </p>
                      <p
                        className={`font-extrabold leading-snug text-white ${
                          isPortrait ? "text-xs sm:text-sm" : "text-sm sm:text-base"
                        }`}
                      >
                        {cleanOnScreenText || currentScene.label}
                      </p>
                      <p className="line-clamp-2 text-[10px] leading-4 text-slate-300">
                        {currentScene.narration}
                      </p>
                    </div>
                  </div>
                </div>
              ) : isPaperCutoutMode ||
                isStickmanLowPolyMode ||
                (editBehavior.hideMiddleSceneHeadline &&
                  safeSceneIndex > 0 &&
                  safeSceneIndex < scenes.length - 1) ? null : editBehavior.framelessHeadline ? (
                <div
                  key={`ost-${currentScene.sceneNumber}-${activeAnimation.textAnimation}-${cleanOnScreenText}`}
                  className={`w-full px-2 text-center ${getTextAnimationClass(
                    activeAnimation.textAnimation,
                    reducedMotion,
                  )}`}
                >
                  <p
                    style={{
                      textShadow:
                        "0 2px 12px rgba(4,7,16,0.72), 0 1px 3px rgba(4,7,16,0.85)",
                    }}
                    className={`font-extrabold leading-tight tracking-[-0.02em] text-white ${
                      isPortrait ? "text-[15px] sm:text-base" : "text-lg sm:text-[22px]"
                    }`}
                  >
                    {headlineDisplay.visibleText}
                    {headlineDisplay.showCursor && (
                      <span className="ml-0.5 inline-block text-cyan-300">|</span>
                    )}
                  </p>
                  <div
                    className={`mx-auto mt-1.5 h-[2.5px] w-20 rounded-full ${
                      reducedMotion ? "" : "animate-studio-hairline-reveal"
                    }`}
                    style={{
                      background: `linear-gradient(90deg, transparent, ${gradientPreset.accent}, transparent)`,
                    }}
                  />
                </div>
              ) : (
                <div
                  key={`ost-${currentScene.sceneNumber}-${activeAnimation.textAnimation}-${cleanOnScreenText}`}
                  className={`w-full rounded-2xl border border-white/14 bg-[#080d18]/76 px-4 py-2.5 text-center shadow-[0_10px_28px_rgba(2,6,23,0.45)] ring-1 ring-inset ring-white/[0.07] backdrop-blur-md ${getTextAnimationClass(
                    activeAnimation.textAnimation,
                    reducedMotion,
                  )}`}
                >
                  <div
                    className={`mx-auto mb-1.5 h-[2.5px] w-16 rounded-full ${
                      reducedMotion ? "" : "animate-studio-hairline-reveal"
                    }`}
                    style={{
                      background: `linear-gradient(90deg, transparent, ${gradientPreset.accent}, transparent)`,
                    }}
                  />
                  <p
                    className={`font-extrabold leading-snug tracking-[-0.015em] text-white ${
                      isPortrait ? "text-sm sm:text-base" : "text-base sm:text-lg"
                    }`}
                  >
                    {headlineDisplay.visibleText}
                    {headlineDisplay.showCursor && (
                      <span className="ml-0.5 inline-block text-cyan-300">|</span>
                    )}
                  </p>
                </div>
              )}
            </div>

            {/* Viral Karaoke Subtitle Layer — Sinkron Canvas & Safe Zone (Dynamic Shorts / Clean Longform) */}
            {mediaConfig.showSubtitles && kineticSubtitleLine && (() => {
              const isDynamicShorts = cinematic.subtitleStyle === "dynamic_shorts";
              const isCleanLongform = cinematic.subtitleStyle === "clean_longform";
              const isFramelessSubtitle =
                isDynamicShorts ||
                isCleanLongform ||
                (editBehavior.framelessSubtitle &&
                  cinematic.subtitleStyle !== "classic_pill" &&
                  !activeDisplayMedia?.aiStyle);
              const activeHex =
                cinematic.subtitleAccentColor ??
                (cinematic.subtitleStyle === "kinetic_glow" ? "#00E5FF" : "#FFD600");
              const hasMascot =
                cinematic.puppetPreset !== "none" && !hideRedundantStickmanPuppet;
              return (
                <div
                  style={{
                    top: `${isViralLetterbox ? 58.8 : subtitleAnchorTopPct}%`,
                    paddingRight: !isPortrait && hasMascot ? "22%" : undefined,
                  }}
                  className="pointer-events-none absolute inset-x-4 z-20 flex -translate-y-1/2 justify-center text-center"
                >
                  <div
                    key={`chunk-${safeSceneIndex}-${kineticSubtitleLine.lineIndex}`}
                    className={
                      isFramelessSubtitle
                        ? `max-w-[92%] px-1 py-0.5 text-center ${
                            isDynamicShorts && !reducedMotion
                              ? "animate-studio-text-pop-bounce"
                              : ""
                          }`
                        : `max-w-[90%] rounded-2xl border px-4 py-2 text-center shadow-[0_8px_24px_rgba(2,6,23,0.48)] ring-1 ring-inset ring-white/[0.08] backdrop-blur-md ${
                            cinematic.subtitleStyle === "lower_third_clean"
                              ? "border-white/14 border-l-[3px] border-l-amber-300 bg-gradient-to-b from-[#0a101e]/88 to-[#050912]/92"
                              : cinematic.subtitleStyle === "kinetic_glow"
                                ? "border-cyan-400/35 bg-gradient-to-b from-[#0b1326]/82 to-[#050912]/88"
                                : "border-white/14 bg-gradient-to-b from-[#0c1220]/80 to-[#060a14]/86"
                          }`
                    }
                  >
                    <p
                      style={{
                        fontFamily: isDynamicShorts
                          ? "'Montserrat', 'Poppins', sans-serif"
                          : "'Montserrat', 'Inter', sans-serif",
                      }}
                      className={`flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 leading-snug tracking-[-0.01em] ${
                        isDynamicShorts
                          ? isPortrait
                            ? "text-[17px] font-black uppercase"
                            : "text-[18px] font-black uppercase"
                          : isCleanLongform
                            ? isPortrait
                              ? "text-[12.5px] font-bold"
                              : "text-[13.5px] font-bold"
                            : cinematic.subtitleStyle === "word_pop_outline"
                              ? isPortrait
                                ? "text-xl font-black uppercase"
                                : "text-2xl font-black uppercase"
                              : cinematic.subtitleStyle === "lower_third_clean"
                                ? isPortrait
                                  ? "text-xs font-bold"
                                  : "text-[13px] font-bold"
                                : isPortrait
                                  ? "text-[14px] font-extrabold"
                                  : "text-[16px] font-extrabold"
                      }`}
                    >
                      {cinematic.subtitleStyle === "word_pop_outline" ? (
                        (() => {
                          const activeWord =
                            kineticSubtitleLine.words[
                              kineticSubtitleLine.activeWordIndex
                            ] ?? kineticSubtitleLine.words[0];
                          return activeWord ? (
                            <span
                              key={`pop-${kineticSubtitleLine.activeWordIndex}-${activeWord.text}`}
                              style={{
                                paintOrder: "stroke fill",
                                WebkitTextStroke: "1.8px rgba(5, 8, 16, 0.78)",
                                textShadow:
                                  "0 1.5px 3px rgba(4,7,16,0.9), 0 4px 10px rgba(4,7,16,0.72), 0 7px 20px rgba(2,6,18,0.55)",
                              }}
                              className={`inline-block text-white transition-transform duration-150 ease-out ${
                                reducedMotion ? "" : "scale-[1.10]"
                              }`}
                            >
                              {activeWord.text}
                            </span>
                          ) : null;
                        })()
                      ) : (
                        kineticSubtitleLine.words.map((w, wIdx) => {
                          const isActive =
                            wIdx === kineticSubtitleLine.activeWordIndex;
                          const isSpoken =
                            wIdx < kineticSubtitleLine.activeWordIndex;
                          const isMarkerPill =
                            !isFramelessSubtitle &&
                            cinematic.subtitleStyle === "kinetic_marker";
                          const wordAccent =
                            w.highlight === "danger" ? "#fb7185" : activeHex;
                          const softMultiShadow =
                            "0 1.5px 3px rgba(4,7,16,0.88), 0 4px 10px rgba(4,7,16,0.68), 0 7px 18px rgba(2,6,18,0.48)";
                          const dynamicBoxStyle =
                            isActive && isDynamicShorts
                              ? {
                                  backgroundColor:
                                    w.highlight === "danger"
                                      ? "rgba(244, 63, 94, 0.88)"
                                      : activeHex === "#00E5FF"
                                        ? "rgba(0, 229, 255, 0.22)"
                                        : "rgba(255, 214, 0, 0.20)",
                                  border:
                                    w.highlight === "danger"
                                      ? "1px solid rgba(255, 228, 230, 0.45)"
                                      : activeHex === "#00E5FF"
                                        ? "1px solid rgba(0, 229, 255, 0.65)"
                                        : "1px solid rgba(255, 214, 0, 0.60)",
                                  padding: "1px 6px",
                                }
                              : undefined;
                          const textColor = isActive
                            ? isDynamicShorts && w.highlight === "danger"
                              ? "#ffffff"
                              : wordAccent
                            : isCleanLongform
                              ? w.highlight === "accent" && isSpoken
                                ? wordAccent
                                : "#ffffff"
                              : isSpoken
                                ? "#ffffff"
                                : "rgba(241, 245, 249, 0.82)";
                          return (
                            <span
                              key={`${wIdx}-${w.text}`}
                              style={{
                                color: textColor,
                                ...(isFramelessSubtitle
                                  ? {
                                      paintOrder: "stroke fill",
                                      WebkitTextStroke: isDynamicShorts
                                        ? "1.8px rgba(5, 8, 16, 0.74)"
                                        : "1.5px rgba(5, 8, 16, 0.72)",
                                      textShadow: softMultiShadow,
                                    }
                                  : {
                                      textShadow: "0 1px 4px rgba(0,0,0,0.65)",
                                    }),
                                ...dynamicBoxStyle,
                              }}
                              className={`inline-block rounded-md transition-transform duration-150 ease-out ${
                                isActive
                                  ? `${
                                      isMarkerPill
                                        ? w.highlight === "danger"
                                          ? "bg-rose-500/20 px-1.5 py-0.5"
                                          : "bg-yellow-300/15 px-1.5 py-0.5"
                                        : "px-0.5"
                                    } ${
                                      reducedMotion
                                        ? ""
                                        : isCleanLongform
                                          ? "scale-[1.08]"
                                          : "scale-[1.10]"
                                    }`
                                  : "px-0.5"
                              }`}
                            >
                              {w.text}
                            </span>
                          );
                        })
                      )}
                    </p>
                  </div>
                </div>
              );
            })()}

            <div className="absolute bottom-0 left-0 right-0 z-10 h-[3px] bg-white/10">
              <div
                className="h-full bg-gradient-to-r from-violet-400 via-sky-400 to-cyan-200 shadow-[0_0_8px_rgba(56,189,248,0.65)] transition-[width] duration-75 ease-linear"
                style={{ width: `${totalProgressPct}%` }}
              />
            </div>
          </div>

          {/* Transport Bar + Timeline Scrubber */}
          <div className="mt-4 w-full max-w-[720px] space-y-2.5">
            {/* Segmented Interactive Timeline */}
            <div className="space-y-1">
              <div
                role="group"
                aria-label="Timeline interaktif antar scene"
                className="relative flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-[#0c1220] p-0.5"
              >
                {scenes.map((scene, idx) => {
                  const range = sceneRanges[idx];
                  const segDuration = range?.durationSeconds ?? scene.durationSeconds;
                  const widthPct =
                    totalDurationSeconds > 0
                      ? (segDuration / totalDurationSeconds) * 100
                      : 100 / scenes.length;
                  const fillPct =
                    !range || segDuration <= 0
                      ? 0
                      : displayTimeSec >= range.endSecond
                        ? 100
                        : displayTimeSec <= range.startSecond
                          ? 0
                          : ((displayTimeSec - range.startSecond) /
                              segDuration) *
                            100;
                  return (
                    <button
                      key={scene.sceneNumber}
                      type="button"
                      onClick={() => jumpToScene(idx)}
                      style={{ width: `${widthPct}%` }}
                      title={`Scene ${scene.sceneNumber}: ${scene.label} (${formatSceneDurationSeconds(segDuration)}${range?.isAudioSynced ? " · Sinkron Audio" : ""})`}
                      aria-label={`Lompat ke Scene ${scene.sceneNumber}: ${scene.label}`}
                      className={`relative h-full overflow-hidden rounded-full transition-colors ${
                        idx === safeSceneIndex
                          ? "bg-violet-500/30 ring-1 ring-violet-300/60"
                          : "bg-white/[0.08] hover:bg-white/[0.15]"
                      }`}
                    >
                      <span
                        className="block h-full bg-gradient-to-r from-violet-400 to-cyan-300"
                        style={{ width: `${fillPct}%` }}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                <span>{formatTimecode(displayTimeSec)}</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, totalDurationSeconds)}
                  step={0.1}
                  value={Math.min(displayTimeSec, totalDurationSeconds)}
                  onChange={(event) =>
                    seekToTime(Number.parseFloat(event.target.value))
                  }
                  aria-label="Geser posisi waktu preview video"
                  className="mx-3 h-1 flex-1 accent-violet-400"
                />
                <span>{formatTimecode(totalDurationSeconds)}</span>
              </div>
            </div>

            {/* Badge Preset Animator AI & Context-Aware Mood Director Aktif */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-lg border border-cyan-400/20 bg-[#0c1220] px-2.5 py-1.5 text-[10px]">
              <span className="inline-flex items-center gap-1 font-semibold text-fuchsia-200">
                <Wand2 size={11} aria-hidden="true" className="text-cyan-300" />
                Mood Director:
              </span>
              <span
                title={activeAnimation.rationale ?? activeMoodMeta.description}
                className={`rounded border px-1.5 py-0.5 font-semibold ${getMoodBadgeClasses(activeAnimation.scene_mood)}`}
              >
                {activeMoodMeta.shortLabel} · Energi{" "}
                {getEnergyLevelLabel(activeAnimation.energy_level)}
              </span>
              {onSceneMoodOverride && (
                <select
                  aria-label={`Ubah mood Scene ${currentScene.sceneNumber}`}
                  title="Override manual Mood/Tema untuk scene ini"
                  value={currentScene.scene_mood ?? ""}
                  onChange={(event) => {
                    const nextMood = event.target.value as SceneMood | "";
                    onSceneMoodOverride(safeSceneIndex, {
                      scene_mood: nextMood || undefined,
                    });
                  }}
                  className="rounded border border-white/15 bg-[#080d18] px-1.5 py-0.5 text-[10px] text-slate-200 focus:border-cyan-400/60 focus:outline-none"
                >
                  <option value="">
                    Auto ({activeMoodMeta.shortLabel})
                  </option>
                  {SCENE_MOOD_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>
              )}
              <span className="rounded border border-cyan-400/25 bg-cyan-500/10 px-1.5 py-0.2 text-cyan-200">
                {getCameraMotionLabel(activeAnimation.cameraMotion)}
              </span>
              <span className="rounded border border-violet-400/25 bg-violet-500/10 px-1.5 py-0.2 text-violet-200">
                {getTransitionOutLabel(activeAnimation.transitionOut)} ·{" "}
                {(activeAnimation.transitionDurationSec ?? SCENE_TRANSITION_DURATION_SEC).toFixed(2)}d
              </span>
              <span className="rounded border border-fuchsia-400/25 bg-fuchsia-500/10 px-1.5 py-0.2 text-fuchsia-200">
                {getTextAnimationLabel(activeAnimation.textAnimation)}
              </span>
              <span className="rounded border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.2 text-emerald-200">
                {getMotionOverlayLabel(activeAnimation.motionOverlay)}
              </span>
              <span className="rounded border border-amber-400/25 bg-amber-500/10 px-1.5 py-0.2 text-amber-200">
                {getSceneLayoutLabel(activeLayoutType)}
              </span>
              {cinematic.foleySfxEnabled && activeFoleySfx !== "none" && (
                <span className="rounded border border-rose-400/25 bg-rose-500/10 px-1.5 py-0.2 text-rose-200">
                  SFX: {getFoleySfxLabel(activeFoleySfx)}
                </span>
              )}
            </div>

            {/* Transparansi Exact Prompt AI yang dikirim ke Pollinations / Provider AI */}
            {activeDisplayMedia?.source === "ai_generated" &&
              (activeDisplayMedia.aiPrompt || activeDisplayMedia.query) && (
                <details className="rounded-lg border border-fuchsia-400/25 bg-[#0a0f1c] px-2.5 py-1.5 text-[10px] text-slate-300">
                  <summary
                    title={activeDisplayMedia.aiPrompt || activeDisplayMedia.query}
                    className="flex cursor-pointer list-none items-center justify-between gap-2 text-[10px] font-medium text-fuchsia-200 hover:text-fuchsia-100"
                  >
                    <span className="truncate">
                      <strong className="text-cyan-300">
                        Exact Prompt AI (Scene #{currentScene.sceneNumber}
                        {activeDisplayMedia.aiStyle ? ` · ${activeDisplayMedia.aiStyle}` : ""}
                        {activeDisplayMedia.aiSeed ? ` · Seed ${activeDisplayMedia.aiSeed}` : ""}):
                      </strong>{" "}
                      {(activeDisplayMedia.aiPrompt || activeDisplayMedia.query || "").slice(0, 110)}
                      {(activeDisplayMedia.aiPrompt || activeDisplayMedia.query || "").length > 110
                        ? "…"
                        : ""}
                    </span>
                    <span className="shrink-0 rounded border border-fuchsia-400/30 bg-fuchsia-500/10 px-1.5 py-0.5 text-[9px] text-fuchsia-200">
                      Lihat Full
                    </span>
                  </summary>
                  <p className="mt-1.5 select-all break-words rounded border border-white/10 bg-black/40 p-2 font-mono text-[10px] leading-relaxed text-slate-200">
                    {activeDisplayMedia.aiPrompt || activeDisplayMedia.query}
                  </p>
                </details>
              )}

            {/* Playback Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleRestart}
                aria-label="Putar ulang dari awal"
                title="Mulai ulang (00:00)"
                className="flex size-8 items-center justify-center rounded-lg border border-white/10 bg-[#0c1220] text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white"
              >
                <RotateCcw size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => jumpToScene(safeSceneIndex - 1)}
                disabled={safeSceneIndex === 0}
                aria-label="Scene sebelumnya"
                className="flex size-8 items-center justify-center rounded-lg border border-white/10 bg-[#0c1220] text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-35"
              >
                <SkipBack size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                disabled={isRendering}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-violet-500 px-4 text-xs font-semibold text-white transition-colors hover:bg-violet-400 disabled:opacity-40"
              >
                {isPlaying ? (
                  <>
                    <Pause size={14} aria-hidden="true" />
                    Jeda Preview
                  </>
                ) : (
                  <>
                    <Play size={14} aria-hidden="true" />
                    Putar Preview Penuh
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => jumpToScene(safeSceneIndex + 1)}
                disabled={safeSceneIndex >= scenes.length - 1}
                aria-label="Scene berikutnya"
                className="flex size-8 items-center justify-center rounded-lg border border-white/10 bg-[#0c1220] text-slate-300 transition-colors hover:bg-white/[0.07] hover:text-white disabled:opacity-35"
              >
                <SkipForward size={13} aria-hidden="true" />
              </button>
            </div>
            <p className="text-center text-[10px] text-slate-500">
              Shortcut: <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 font-mono text-slate-300">Space</kbd> Putar/Jeda ·{" "}
              <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 font-mono text-slate-300">←/→</kbd> Scene ·{" "}
              <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 font-mono text-slate-300">M</kbd> Suara ·{" "}
              <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 font-mono text-slate-300">S</kbd> Subtitle
            </p>
          </div>
        </div>

        {/* Panel Kanan: 3 Tab Ringkas (Suara, Visual & Gaya, Audio FX & Ekspor) */}
        {!focusPreviewMode && (
        <div className="space-y-3">
          {/* Bar Navigasi 3 Tab Ringkas */}
          <div
            role="tablist"
            aria-label="Kontrol Video Preview Player"
            className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-[#080d18] p-1"
          >
            {(
              [
                {
                  id: "voice",
                  label: "Suara",
                  icon: Mic,
                },
                {
                  id: "visual",
                  label: "Visual & Gaya",
                  icon: Wand2,
                },
                {
                  id: "audio_export",
                  label: "Audio FX & Ekspor",
                  icon: Sliders,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const selected = activeControlTab === tab.id;
              const showStatusDot =
                tab.id === "audio_export" &&
                (isRendering || Boolean(lastExportedAsset) || Boolean(renderError));
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveControlTab(tab.id)}
                  className={`relative flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-semibold transition-colors ${
                    selected
                      ? "border border-violet-400/40 bg-violet-500/20 text-white shadow-xs"
                      : "border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                  }`}
                >
                  <Icon size={12} aria-hidden="true" className="shrink-0" />
                  <span className="truncate">{tab.label}</span>
                  {showStatusDot && (
                    <span
                      aria-hidden="true"
                      className={`size-1.5 shrink-0 rounded-full ${
                        renderError
                          ? "bg-rose-400"
                          : isRendering
                            ? "bg-amber-300"
                            : "bg-emerald-400"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 1: SUARA */}
          {activeControlTab === "voice" && (
            <div
              role="tabpanel"
              aria-label="Pengaturan Suara"
              className="rounded-xl border border-white/[0.07] bg-[#080d18] p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {mediaConfig.ttsEnabled ? (
                    <Volume2
                      size={14}
                      className="text-emerald-300"
                      aria-hidden="true"
                    />
                  ) : (
                    <VolumeX
                      size={14}
                      className="text-slate-500"
                      aria-hidden="true"
                    />
                  )}
                  <h4 className="text-xs font-semibold text-white">
                    Voiceover &amp; Mesin Suara
                  </h4>
                </div>
                <button
                  type="button"
                  aria-pressed={mediaConfig.ttsEnabled}
                  onClick={() => {
                    const next = !mediaConfig.ttsEnabled;
                    if (!next) {
                      stopAllVoiceover();
                      setSpeakingSceneNumber(null);
                    }
                    onMediaConfigChange({ ttsEnabled: next });
                  }}
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    mediaConfig.ttsEnabled
                      ? "border-emerald-400/35 bg-emerald-400/15 text-emerald-200"
                      : "border-white/10 bg-white/[0.04] text-slate-400"
                  }`}
                >
                  {mediaConfig.ttsEnabled ? "Sinkron Aktif" : "Bisu"}
                </button>
              </div>

              {/* Badge Status Audio Aktif & Emosi Scene */}
              <div className="mt-2.5 space-y-1.5 rounded-lg border border-white/[0.06] bg-[#0c1220] px-2.5 py-2 text-[10px]">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                    <Mic
                      size={11}
                      className={
                        neuralAudioReadyCount > 0
                          ? "text-emerald-300"
                          : "text-cyan-300"
                      }
                      aria-hidden="true"
                    />
                    {neuralAudioReadyCount > 0
                      ? `Audio Siap (${neuralAudioReadyCount}/${scenes.length} scene)`
                      : activeEngineLabel}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                      currentNeuralAudio
                        ? currentNeuralAudio.preserveNaturalRate
                          ? "bg-amber-500/20 text-amber-200"
                          : "bg-emerald-500/20 text-emerald-200"
                        : "bg-white/[0.06] text-slate-400"
                    }`}
                  >
                    {currentNeuralAudio
                      ? `Scene ini: ${currentNeuralAudio.badgeLabel}`
                      : "Fallback: Web Speech"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.05] pt-1.5">
                  <span
                    className={`rounded border px-1.5 py-0.2 text-[9px] font-medium ${activeSceneEmotionMeta.badgeClass}`}
                  >
                    Emosi: {activeSceneEmotionMeta.shortLabel}
                  </span>
                  {syncedAudioSceneCount > 0 && (
                    <span
                      title={`Durasi scene disinkronkan otomatis ke durasi asli audio + 0.35d jeda napas (${syncedAudioSceneCount}/${scenes.length} scene)`}
                      className="rounded border border-cyan-400/30 bg-cyan-500/15 px-1.5 py-0.2 text-[9px] font-medium text-cyan-200"
                    >
                      Sinkron ({formatSceneDurationSeconds(effectiveSceneDurationSec)})
                    </span>
                  )}
                  {currentScene.voiceDirection?.trim() && (
                    <span
                      title={currentScene.voiceDirection.trim()}
                      className="max-w-[190px] truncate rounded border border-indigo-400/30 bg-indigo-500/15 px-1.5 py-0.2 text-[9px] text-indigo-200"
                    >
                      Arahan: {currentScene.voiceDirection.trim()}
                    </span>
                  )}
                </div>
              </div>

              {(hasMixedGeminiFallback ||
                hasPartialAudioCoverage ||
                staleCharacterAudioCount > 0) && (
                <div className="mt-2.5 space-y-2 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5 text-[10px] text-amber-100">
                  <p className="leading-4">
                    {hasMixedGeminiFallback
                      ? "Sebagian scene memakai Edge Neural karena kuota Gemini terbatas. Samakan semua scene agar karakter suara konsisten penuh."
                      : hasPartialAudioCoverage
                        ? `Baru ${neuralAudioReadyCount}/${scenes.length} scene yang memiliki audio ${activeEngineLabel} untuk karakter suara aktif. Scene lain tidak dicampur dengan karakter lama.`
                        : `Karakter suara berubah (${staleCharacterAudioCount} scene masih memakai cache karakter lama dan disembunyikan agar tidak bercampur). Generate ulang untuk menyamakan.`}
                  </p>
                  {onUnifyAllScenesToEdge &&
                    activeVoiceEngine !== "edge_neural" &&
                    activeVoiceEngine !== "web_speech" && (
                      <button
                        type="button"
                        onClick={onUnifyAllScenesToEdge}
                        disabled={
                          isBatchGeneratingAudio || generatingAudioScene !== null
                        }
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/30 disabled:opacity-45"
                      >
                        {isBatchGeneratingAudio ? (
                          <Loader2
                            size={11}
                            aria-hidden="true"
                            className={reducedMotion ? "" : "animate-spin"}
                          />
                        ) : (
                          <Sparkles size={11} aria-hidden="true" />
                        )}
                        Samakan Semua ke Edge ({getNeuralVoiceLabel(targetEdgeVoiceForUnify)})
                      </button>
                    )}
                </div>
              )}

              <div className="mt-3 space-y-3">
                {/* Dropdown Pemilih Mesin Suara Utama */}
                <div>
                  <label
                    htmlFor="player-voice-engine"
                    className="mb-1 block text-[10px] font-medium text-violet-200"
                  >
                    Mesin Suara Utama
                  </label>
                  <select
                    id="player-voice-engine"
                    value={activeVoiceEngine}
                    onChange={(event) => {
                      stopAllVoiceover();
                      setSpeakingSceneNumber(null);
                      handleVoiceConfigChange({
                        voiceEngine: event.target.value as VoiceEngineId,
                      });
                    }}
                    className="w-full rounded-md border border-violet-400/35 bg-[#0c1220] px-2.5 py-1.5 text-[11px] font-medium text-slate-100 focus:border-violet-400/70 focus:outline-none"
                  >
                    {VOICE_ENGINE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Opsi Karakter Suara sesuai Mesin Aktif */}
                {activeVoiceEngine === "gemini_tts" && (
                  <div className="space-y-2 rounded-lg border border-violet-400/25 bg-violet-500/[0.08] p-2.5">
                    <label
                      htmlFor="player-gemini-voice"
                      className="block text-[10px] font-medium text-violet-200"
                    >
                      Karakter Suara Gemini AI (Bahasa Indonesia)
                    </label>
                    <select
                      id="player-gemini-voice"
                      value={activeGeminiVoiceName}
                      onChange={(event) =>
                        handleVoiceConfigChange({
                          geminiVoiceName: event.target
                            .value as GeminiTtsVoiceName,
                        })
                      }
                      className="w-full rounded-md border border-white/[0.1] bg-[#080d18] px-2 py-1.5 text-[11px] text-slate-100 focus:border-violet-400/60 focus:outline-none"
                    >
                      {GEMINI_TTS_VOICE_PRESETS.map((preset) => (
                        <option key={preset.voiceName} value={preset.voiceName}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                    {!geminiConfigured && (
                      <div className="flex items-center justify-between gap-2 rounded border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[10px] text-amber-200">
                        <span>
                          Gemini API Key kosong — fallback aman ke Edge Neural TTS.
                        </span>
                        {onOpenSettings && (
                          <button
                            type="button"
                            onClick={onOpenSettings}
                            className="shrink-0 font-semibold underline hover:text-white"
                          >
                            Pengaturan
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {activeVoiceEngine === "edge_neural" && (
                  <div className="rounded-lg border border-emerald-400/20 bg-emerald-500/[0.06] p-2.5">
                    <label
                      htmlFor="player-neural-voice"
                      className="mb-1 block text-[10px] font-medium text-emerald-200"
                    >
                      Suara Microsoft Neural (Bahasa Indonesia · Gratis)
                    </label>
                    <select
                      id="player-neural-voice"
                      value={activeNeuralVoiceId}
                      onChange={(event) =>
                        handleVoiceConfigChange({
                          neuralVoiceId: event.target.value as NeuralVoiceId,
                        })
                      }
                      className="w-full rounded-md border border-white/[0.1] bg-[#080d18] px-2 py-1.5 text-[11px] text-slate-100 focus:border-emerald-400/60 focus:outline-none"
                    >
                      {NEURAL_VOICE_PRESETS.map((preset) => (
                        <option key={preset.voiceId} value={preset.voiceId}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {activeVoiceEngine === "elevenlabs" && (
                  <div className="space-y-2 rounded-lg border border-cyan-400/25 bg-cyan-500/[0.06] p-2.5">
                    <div>
                      <label
                        htmlFor="player-elevenlabs-voice"
                        className="mb-1 block text-[10px] font-medium text-cyan-200"
                      >
                        Suara ElevenLabs (Opsional)
                      </label>
                      <select
                        id="player-elevenlabs-voice"
                        value={activeElevenLabsVoiceId}
                        onChange={(event) =>
                          handleVoiceConfigChange({
                            elevenLabsVoiceId: event.target.value,
                          })
                        }
                        className="w-full rounded-md border border-white/[0.1] bg-[#080d18] px-2 py-1.5 text-[11px] text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                      >
                        {ELEVENLABS_VOICE_PRESETS.map((preset) => (
                          <option key={preset.voiceId} value={preset.voiceId}>
                            {preset.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="player-elevenlabs-model"
                        className="mb-1 block text-[10px] text-slate-400"
                      >
                        Model ElevenLabs
                      </label>
                      <select
                        id="player-elevenlabs-model"
                        value={activeElevenLabsModelId}
                        onChange={(event) =>
                          handleVoiceConfigChange({
                            elevenLabsModelId: event.target
                              .value as ElevenLabsModelId,
                          })
                        }
                        className="w-full rounded-md border border-white/[0.1] bg-[#080d18] px-2 py-1.5 text-[11px] text-slate-200 focus:border-cyan-400/60 focus:outline-none"
                      >
                        {ELEVENLABS_MODELS.map((model) => (
                          <option key={model.id} value={model.id}>
                            {model.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {!elevenLabsConfigured && (
                      <div className="flex items-center justify-between gap-2 rounded border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[10px] text-amber-200">
                        <span>
                          ElevenLabs Key kosong — fallback aman ke Edge Neural TTS.
                        </span>
                        {onOpenSettings && (
                          <button
                            type="button"
                            onClick={onOpenSettings}
                            className="shrink-0 font-semibold underline hover:text-white"
                          >
                            Pengaturan
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Kecepatan Bicara */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Kecepatan Bicara</span>
                    <span className="font-mono font-semibold text-cyan-200">
                      {mediaConfig.ttsRate.toFixed(1)}x
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {TTS_RATE_PRESETS.map((rate) => {
                      const active = Math.abs(mediaConfig.ttsRate - rate) < 0.01;
                      return (
                        <button
                          key={rate}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            handleVoiceConfigChange({
                              ttsRate: clampTtsRate(rate),
                            })
                          }
                          className={`rounded border py-1 font-mono text-[10px] font-medium transition-colors ${
                            active
                              ? "border-violet-400/50 bg-violet-500/25 text-violet-100"
                              : "border-white/[0.08] bg-[#0c1220] text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {rate.toFixed(1)}x
                        </button>
                      );
                    })}
                  </div>
                  {currentNeuralAudio?.preserveNaturalRate && (
                    <p className="mt-1 text-[10px] text-amber-200/85">
                      Scene ini memakai {currentNeuralAudio.badgeLabel} (diputar
                      pada kecepatan asli 1.0x).
                    </p>
                  )}
                </div>

                {/* Tombol Uji Suara & Generate Suara Scene Aktif */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleTestCurrentSceneVoice}
                    disabled={!currentNeuralAudio && !ttsSupported}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors disabled:opacity-40 ${
                      speakingSceneNumber === currentScene.sceneNumber &&
                      !isPlaying
                        ? "border-amber-400/40 bg-amber-500/15 text-amber-100"
                        : "border-cyan-400/35 bg-cyan-500/10 text-cyan-100 hover:bg-cyan-500/20"
                    }`}
                  >
                    {speakingSceneNumber === currentScene.sceneNumber &&
                    !isPlaying ? (
                      <>
                        <Square size={12} aria-hidden="true" />
                        Stop
                      </>
                    ) : (
                      <>
                        <Volume2 size={13} aria-hidden="true" />
                        {currentNeuralAudio
                          ? `Putar ${currentNeuralAudio.badgeLabel}`
                          : "Uji Suara"}
                      </>
                    )}
                  </button>

                  {onGenerateSceneAudio && activeVoiceEngine !== "web_speech" && (
                    <button
                      type="button"
                      onClick={() => onGenerateSceneAudio(safeSceneIndex)}
                      disabled={generatingAudioScene !== null}
                      title={
                        safeEngineResolution.didFallback
                          ? safeEngineResolution.fallbackReason
                          : `Generate suara ${activeEngineLabel} untuk Scene ${currentScene.sceneNumber}`
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-2 text-xs font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/25 disabled:opacity-45"
                    >
                      {generatingAudioScene === currentScene.sceneNumber ? (
                        <Loader2
                          size={12}
                          aria-hidden="true"
                          className={reducedMotion ? "" : "animate-spin"}
                        />
                      ) : (
                        <Sparkles size={12} aria-hidden="true" />
                      )}
                      {currentNeuralAudio &&
                      !currentNeuralAudio.preserveNaturalRate
                        ? "Regenerate"
                        : safeEngineResolution.didFallback
                          ? "Generate (Edge)"
                          : activeVoiceEngine === "gemini_tts"
                            ? "Generate Gemini"
                            : activeVoiceEngine === "elevenlabs"
                              ? "Generate ElevenLabs"
                              : "Generate Neural"}
                    </button>
                  )}
                </div>

                {/* Accordion Opsi Lanjutan Browser TTS */}
                {(activeVoiceEngine === "web_speech" || !currentNeuralAudio) &&
                  ttsSupported && (
                    <details
                      open={activeVoiceEngine === "web_speech"}
                      className="group rounded-lg border border-white/[0.07] bg-[#0c1220] px-2.5 py-2"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between text-[10px] font-medium text-slate-300">
                        <span>
                          {activeVoiceEngine === "web_speech"
                            ? "Suara Browser (Web Speech API)"
                            : "Opsi Lanjutan Fallback Browser"}
                        </span>
                        <ChevronDown
                          size={12}
                          aria-hidden="true"
                          className="text-slate-400 transition-transform group-open:rotate-180"
                        />
                      </summary>
                      <div className="mt-2 space-y-1.5">
                        <select
                          id="tts-voice-select"
                          aria-label="Pilih suara browser"
                          value={mediaConfig.ttsVoiceURI ?? ""}
                          onChange={(event) =>
                            handleVoiceConfigChange({
                              ttsVoiceURI: event.target.value || undefined,
                            })
                          }
                          className="w-full rounded-md border border-white/[0.1] bg-[#080d18] px-2 py-1.5 text-[11px] text-slate-200 focus:border-violet-400/60 focus:outline-none"
                        >
                          <option value="">Otomatis (Prioritas id-ID)</option>
                          {ttsVoices.map((voice) => (
                            <option key={voice.voiceURI} value={voice.voiceURI}>
                              {voice.isIndonesian ? "★ " : ""}
                              {voice.name} ({voice.lang})
                            </option>
                          ))}
                        </select>
                        <p className="truncate text-[10px] text-slate-500">
                          Fallback aktif: {selectedFallbackVoiceLabel}
                        </p>
                      </div>
                    </details>
                  )}

                {ttsNotice && (
                  <p className="rounded-md border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                    {ttsNotice}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: VISUAL & GAYA */}
          {activeControlTab === "visual" && (
            <div
              role="tabpanel"
              aria-label="Pengaturan Visual dan Gaya"
              className="space-y-3 rounded-xl border border-cyan-400/20 bg-[#080d18] p-3.5"
            >
              {/* 0A. Kategori Sumber Ilustrasi (2 Kategori Utama: Pixabay vs Gambar AI) + Kepadatan Scene */}
              <div className="space-y-2.5 rounded-lg border border-fuchsia-400/30 bg-gradient-to-br from-fuchsia-500/10 via-[#0c1220] to-emerald-500/10 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-white">
                      Sumber Visual Utama (3 Kategori)
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Pilih Video Pixabay HD, Ilustrasi Pixabay, atau Gambar AI ({totalAssignedPanelCount} panel terpasang)
                    </p>
                  </div>
                </div>

                {/* Toggle 3 Kategori: Video Pixabay | Ilustrasi Pixabay | Gambar AI */}
                <div
                  role="group"
                  aria-label="Pilih kategori sumber visual"
                  className="grid grid-cols-3 gap-1"
                >
                  <button
                    type="button"
                    aria-pressed={illustrationCategory === "pixabay_video"}
                    onClick={() => onIllustrationCategoryChange?.("pixabay_video")}
                    className={`rounded-lg border px-1.5 py-1.5 text-left transition ${
                      illustrationCategory === "pixabay_video"
                        ? "border-cyan-400/70 bg-cyan-500/20 text-cyan-50"
                        : "border-white/10 bg-[#070b14] text-slate-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <p className="truncate text-[9.5px] font-bold">1. Video Pixabay</p>
                    <p className="truncate text-[8.5px] text-slate-400">
                      Klip HD relevan
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-pressed={illustrationCategory === "pixabay"}
                    onClick={() => onIllustrationCategoryChange?.("pixabay")}
                    className={`rounded-lg border px-1.5 py-1.5 text-left transition ${
                      illustrationCategory === "pixabay"
                        ? "border-emerald-400/70 bg-emerald-500/20 text-emerald-50"
                        : "border-white/10 bg-[#070b14] text-slate-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <p className="truncate text-[9.5px] font-bold">2. Ilustrasi</p>
                    <p className="truncate text-[8.5px] text-slate-400">
                      Vektor Pixabay
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-pressed={illustrationCategory === "ai_image"}
                    onClick={() => onIllustrationCategoryChange?.("ai_image")}
                    className={`rounded-lg border px-1.5 py-1.5 text-left transition ${
                      illustrationCategory === "ai_image"
                        ? "border-fuchsia-400/70 bg-fuchsia-500/20 text-fuchsia-50"
                        : "border-white/10 bg-[#070b14] text-slate-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <p className="truncate text-[9.5px] font-bold">3. Gambar AI</p>
                    <p className="truncate text-[8.5px] text-slate-400">
                      {AI_IMAGE_STYLE_PRESETS.length + customAiStyles.length} gaya + kloning
                    </p>
                  </button>
                </div>

                {/* Pemilih Kepadatan Panel / Jumlah Scene Gambar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-semibold text-slate-300">
                      Jumlah Cut Visual Relevan Topik
                    </span>
                    <span className="font-mono text-[9px] text-cyan-200">
                      {scenes.length} scene → {plannedPanelCount} klip/panel
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {AI_IMAGE_DENSITY_OPTIONS.map((opt) => {
                      const active = aiImageDensity === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.description}
                          aria-pressed={active}
                          onClick={() => onAiImageDensityChange?.(opt.id)}
                          className={`rounded-md border px-1.5 py-1 text-center text-[9px] font-bold transition ${
                            active
                              ? "border-cyan-400/70 bg-cyan-500/20 text-cyan-100"
                              : "border-white/10 bg-[#070b14] text-slate-400 hover:border-white/25 hover:text-slate-200"
                          }`}
                        >
                          {opt.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {illustrationCategory === "pixabay_video" ? (
                  <div className="space-y-1.5">
                    {onGeneratePixabayVideos && (
                      <button
                        type="button"
                        disabled={isGeneratingPixabayVisuals || isGeneratingAiVisuals}
                        onClick={() => onGeneratePixabayVideos(aiImageDensity)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-cyan-400/50 bg-gradient-to-r from-cyan-600/85 to-sky-600/85 px-3 py-1.5 text-[11px] font-bold text-white shadow transition hover:brightness-110 disabled:opacity-60"
                      >
                        {isGeneratingPixabayVisuals ? (
                          <>
                            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                            <span>
                              {pixabayVisualStatusLabel || "Mencari Video Pixabay HD..."}
                            </span>
                          </>
                        ) : (
                          <>
                            <Film size={12} aria-hidden="true" />
                            <span>
                              Isi Video Pixabay ({plannedPanelCount} Klip · {scenes.length} Scene)
                            </span>
                          </>
                        )}
                      </button>
                    )}
                    {!pixabayConfigured && onOpenSettings && (
                      <div className="rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[9.5px] text-amber-100">
                        <p>
                          Pixabay API Key gratis belum diisi. Tambahkan key di Pengaturan agar Video Pixabay otomatis terisi di setiap scene.
                        </p>
                        <button
                          type="button"
                          onClick={onOpenSettings}
                          className="mt-1 inline-flex items-center gap-1 rounded border border-amber-300/40 bg-amber-400/15 px-2 py-0.5 text-[9.5px] font-bold text-amber-100 hover:bg-amber-400/25"
                        >
                          Buka Pengaturan Pixabay Key ↗
                        </button>
                      </div>
                    )}
                  </div>
                ) : illustrationCategory === "pixabay" ? (
                  <div className="space-y-1.5">
                    {onGeneratePixabayIllustrations && (
                      <button
                        type="button"
                        disabled={isGeneratingPixabayVisuals || isGeneratingAiVisuals}
                        onClick={() =>
                          onGeneratePixabayIllustrations(aiImageDensity)
                        }
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400/50 bg-gradient-to-r from-emerald-600/80 to-teal-600/80 px-3 py-1.5 text-[11px] font-bold text-white shadow transition hover:brightness-110 disabled:opacity-60"
                      >
                        {isGeneratingPixabayVisuals ? (
                          <>
                            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                            <span>
                              {pixabayVisualStatusLabel || "Mencari Ilustrasi Pixabay..."}
                            </span>
                          </>
                        ) : (
                          <>
                            <Sparkles size={12} aria-hidden="true" />
                            <span>
                              Isi Ilustrasi Pixabay ({plannedPanelCount} Panel · {scenes.length} Scene)
                            </span>
                          </>
                        )}
                      </button>
                    )}
                    {!pixabayConfigured && onOpenSettings && (
                      <div className="rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[9.5px] text-amber-100">
                        <p>
                          Pixabay API Key gratis belum diisi. Tambahkan key di Pengaturan untuk memakai kategori Ilustrasi Pixabay.
                        </p>
                        <button
                          type="button"
                          onClick={onOpenSettings}
                          className="mt-1 inline-flex items-center gap-1 rounded border border-amber-300/40 bg-amber-400/15 px-2 py-0.5 text-[9.5px] font-bold text-amber-100 hover:bg-amber-400/25"
                        >
                          Buka Pengaturan Pixabay Key ↗
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {onAiImageStyleChange && (
                      <div className="space-y-1.5">
                        <span className="block text-[10px] font-medium text-slate-300">
                          4 Gaya Referensi Utama (1-Klik)
                        </span>
                        <div className="grid grid-cols-2 gap-1">
                          {AI_IMAGE_STYLE_PRESETS.filter(
                            (st) => st.isReferenceCore,
                          ).map((st) => {
                            const active = aiImageStyle === st.id;
                            const compactChipLabel =
                              st.id === "comic_opinion_2d"
                                ? "Cozy"
                                : st.id === "stickman_moody_glow"
                                  ? "Bohlam"
                                  : st.id === "stickman_spotlight"
                                    ? "Spotlight"
                                    : st.id === "pixel_art_cozy"
                                      ? "Pixel 16-Bit"
                                      : st.shortLabel;
                            return (
                              <button
                                key={st.id}
                                type="button"
                                title={st.label}
                                disabled={isGeneratingAiVisuals}
                                onClick={() => {
                                  onAiImageStyleChange(st.id);
                                  if (isComicMascotMode || brandMascot.viralLetterboxFrame) {
                                    updateCinematicConfig({
                                      editingStyle: "clean_viral",
                                      puppetPreset: "none",
                                      brandMascot: {
                                        ...brandMascot,
                                        viralLetterboxFrame: false,
                                      },
                                    });
                                  }
                                }}
                                className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-left text-[10px] font-semibold transition ${
                                  active
                                    ? "border-fuchsia-400 bg-fuchsia-500/20 text-white"
                                    : "border-white/10 bg-[#070b14] text-slate-300 hover:border-white/25 hover:text-white"
                                }`}
                              >
                                <span
                                  className="inline-flex shrink-0 overflow-hidden rounded-sm border border-white/20"
                                  aria-hidden="true"
                                >
                                  {st.swatches.map((hex) => (
                                    <span
                                      key={hex}
                                      className="h-2.5 w-1.5"
                                      style={{ backgroundColor: hex }}
                                    />
                                  ))}
                                </span>
                                <span className="truncate">{compactChipLabel}</span>
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          disabled={isGeneratingAiVisuals}
                          onClick={() => setStyleClonerOpen(true)}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-fuchsia-400/55 bg-fuchsia-500/10 px-2 py-1.5 text-[10px] font-bold text-fuchsia-100 transition hover:border-fuchsia-300 hover:bg-fuchsia-500/20 disabled:opacity-50"
                        >
                          <Plus size={11} aria-hidden="true" />
                          <span>Kloning Style dari Gambar Referensi</span>
                        </button>
                        <label className="block space-y-0.5 text-[10px] text-slate-300">
                          <span>
                            Semua Gaya Gambar AI ({AI_IMAGE_STYLE_PRESETS.length} Bawaan
                            {customAiStyles.length > 0
                              ? ` + ${customAiStyles.length} Custom`
                              : ""}
                            )
                          </span>
                          <select
                            aria-label="Pilih gaya gambar AI"
                            value={aiImageStyle}
                            onChange={(e) =>
                              onAiImageStyleChange(e.target.value as AiImageStyleId)
                            }
                            disabled={isGeneratingAiVisuals}
                            className="w-full rounded-md border border-fuchsia-400/35 bg-[#070b14] px-2 py-1 text-[10.5px] text-fuchsia-100 focus:border-fuchsia-400 focus:outline-none"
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
                                  (st) => st.groupId === group.id,
                                ).map((st) => (
                                  <option key={st.id} value={st.id}>
                                    {st.isReferenceCore ? "★ " : ""}
                                    {st.label}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                          </select>
                        </label>
                      </div>
                    )}
                    {(onGenerateAiIllustrations || onGenerateComicAiVisuals) && (
                      <button
                        type="button"
                        disabled={isGeneratingAiVisuals || isGeneratingPixabayVisuals}
                        onClick={() => {
                          if (brandMascot.viralLetterboxFrame && !isPortrait) {
                            updateCinematicConfig({
                              brandMascot: {
                                ...brandMascot,
                                viralLetterboxFrame: false,
                              },
                            });
                          }
                          if (onGenerateAiIllustrations) {
                            onGenerateAiIllustrations({
                              useLetterbox16x9: false,
                              density: aiImageDensity,
                              styleId: aiImageStyle,
                            });
                          } else {
                            onGenerateComicAiVisuals?.(false);
                          }
                        }}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-fuchsia-400/50 bg-gradient-to-r from-violet-600/85 to-fuchsia-600/85 px-3 py-1.5 text-[11px] font-bold text-white shadow transition hover:brightness-110 disabled:opacity-60"
                      >
                        {isGeneratingAiVisuals ? (
                          <>
                            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                            <span>
                              {aiVisualStatusLabel || "Membuat Panel Gambar AI..."}
                            </span>
                          </>
                        ) : (
                          <>
                            <Sparkles size={12} aria-hidden="true" />
                            <span>
                              Generate Gambar AI ({plannedPanelCount} Panel Relevan Topik)
                            </span>
                          </>
                        )}
                      </button>
                    )}
                    {aiVisualNotice && (
                      <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-2 text-[10px] leading-relaxed text-amber-100">
                        <p>{aiVisualNotice}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {onGenerateAiIllustrations && (
                            <button
                              type="button"
                              disabled={isGeneratingAiVisuals}
                              onClick={() =>
                                onGenerateAiIllustrations({
                                  useLetterbox16x9:
                                    isPortrait && brandMascot.viralLetterboxFrame,
                                  density: aiImageDensity,
                                  styleId: aiImageStyle,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded border border-fuchsia-300/45 bg-fuchsia-500/20 px-2 py-0.5 text-[10px] font-bold text-fuchsia-100 hover:bg-fuchsia-500/30 disabled:opacity-50"
                            >
                              Coba Ulang ke AI
                            </button>
                          )}
                          {onOpenSettings && (
                            <button
                              type="button"
                              onClick={onOpenSettings}
                              className="inline-flex items-center gap-1 rounded border border-amber-300/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-100 hover:bg-amber-400/25"
                            >
                              Atur API Key (Cloudflare / HF / Pollinations) ↗
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 0B. Pemilih Karakter Maskot Video (Default: Karakter 1 Albet Manhwa Baru | Opsi 2: Albet Classic Lama) */}
              <div className="rounded-lg border border-white/10 bg-[#0c1220] p-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-slate-100">
                      Karakter Maskot Video
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Default Karakter 1 (Albet Manhwa Baru) — pojok kanan bawah transparan &amp; bebas tabrak subtitle.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (cinematic.puppetPreset !== "none") {
                        updateCinematicConfig({
                          editingStyle:
                            cinematic.editingStyle === "comic_mascot"
                              ? "clean_viral"
                              : cinematic.editingStyle,
                          puppetPreset: "none",
                          brandMascot: {
                            ...brandMascot,
                            viralLetterboxFrame: false,
                          },
                        });
                      } else {
                        updateCinematicConfig({
                          visualStyle: "ai_illustration",
                          editingStyle: "comic_mascot",
                          puppetPreset: "chibi_comic",
                          brandMascot: {
                            ...brandMascot,
                            characterId: "manhwa",
                            viralLetterboxFrame: mediaConfig.aspectRatio === "9:16",
                          },
                        });
                      }
                    }}
                    className={`shrink-0 rounded-lg border px-2.5 py-1 text-[10px] font-bold transition ${
                      cinematic.puppetPreset !== "none"
                        ? "border-rose-400/50 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30"
                        : "border-cyan-400/45 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25"
                    }`}
                  >
                    {cinematic.puppetPreset !== "none" ? "Matikan" : "Aktifkan"}
                  </button>
                </div>

                {/* Tombol Switch Karakter 1: Manhwa (Default) vs Karakter 2: Classic (Lama) */}
                <div
                  className="grid grid-cols-2 gap-1.5"
                  role="group"
                  aria-label="Pilihan Karakter Maskot Video"
                >
                  {MASCOT_CHARACTER_OPTIONS.map((charOpt) => {
                    const isSelected =
                      cinematic.puppetPreset !== "none" &&
                      activeMascotCharacter === charOpt.id;
                    return (
                      <button
                        key={charOpt.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          if (charOpt.id === "manhwa") {
                            updateCinematicConfig({
                              puppetPreset: "chibi_comic",
                              brandMascot: {
                                ...brandMascot,
                                characterId: "manhwa",
                              },
                            });
                          } else {
                            updateCinematicConfig({
                              puppetPreset:
                                cinematic.puppetPreset === "creator_hoodie" ||
                                cinematic.puppetPreset === "mentor_glasses" ||
                                cinematic.puppetPreset === "stickman_sketch" ||
                                cinematic.puppetPreset === "cute_bot"
                                  ? cinematic.puppetPreset
                                  : "creator_hoodie",
                              brandMascot: {
                                ...brandMascot,
                                characterId: "classic",
                              },
                            });
                          }
                        }}
                        className={`flex items-center gap-2 rounded-lg border p-2 text-left transition ${
                          isSelected
                            ? "border-cyan-400/65 bg-cyan-500/15 text-white shadow-[0_0_12px_rgba(34,211,238,0.16)]"
                            : "border-white/10 bg-[#070b14] text-slate-300 hover:border-white/25 hover:text-white"
                        }`}
                      >
                        {charOpt.id === "manhwa" ? (
                          <img
                            src="/assets/mascot-manhwa-right.png"
                            alt="Albet Manhwa"
                            className="h-9 w-9 shrink-0 rounded-md bg-slate-900/80 object-contain p-0.5 ring-1 ring-cyan-400/35"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-indigo-950/80 text-indigo-300 ring-1 ring-white/15">
                            <UserRound size={18} aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="truncate text-[10px] font-bold">
                              {charOpt.shortLabel}
                            </span>
                            {charOpt.id === "manhwa" && (
                              <span className="rounded bg-cyan-500/25 px-1 py-0.2 text-[8px] font-bold text-cyan-200">
                                Default
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[9px] text-slate-400">
                            {charOpt.label}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {cinematic.puppetPreset !== "none" && activeMascotCharacter === "classic" && (
                  <div className="border-t border-white/[0.08] pt-2">
                    <label
                      htmlFor="classic-mascot-variant"
                      className="mb-1 block text-[10px] text-slate-400"
                    >
                      Varian Karakter 2 (Albet Classic)
                    </label>
                    <select
                      id="classic-mascot-variant"
                      value={
                        cinematic.puppetPreset === "chibi_comic"
                          ? "classic_vector"
                          : cinematic.puppetPreset
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "classic_vector") {
                          updateCinematicConfig({
                            puppetPreset: "chibi_comic",
                            brandMascot: { ...brandMascot, characterId: "classic" },
                          });
                        } else {
                          updateCinematicConfig({
                            puppetPreset: val as PuppetPresetId,
                            brandMascot: { ...brandMascot, characterId: "classic" },
                          });
                        }
                      }}
                      className="w-full rounded-md border border-white/[0.1] bg-[#070b14] px-2 py-1 text-[11px] text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                    >
                      <option value="creator_hoodie">Albet Classic — Creator Hoodie</option>
                      <option value="mentor_glasses">Albet Classic — Mentor Kacamata</option>
                      <option value="classic_vector">Albet Classic — Vektor Full-Body</option>
                      <option value="stickman_sketch">Stickman Sketsa 2D</option>
                      <option value="cute_bot">Albet Bot 2D</option>
                    </select>
                  </div>
                )}

                {isComicMascotMode && (
                  <div className="grid grid-cols-2 gap-2 border-t border-white/[0.08] pt-2">
                    <label className="space-y-0.5 text-[10px] text-slate-300">
                      <span>Nama Channel (di Kaos &amp; CTA)</span>
                      <input
                        type="text"
                        maxLength={22}
                        value={brandMascot.channelName}
                        onChange={(e) =>
                          updateBrandMascot({ channelName: e.target.value })
                        }
                        placeholder="ALBET STUDIO"
                        className="w-full rounded border border-white/15 bg-[#070b14] px-2 py-1 text-[11px] font-bold uppercase text-white focus:border-amber-400/60 focus:outline-none"
                      />
                    </label>
                    <label className="space-y-0.5 text-[10px] text-slate-300">
                      <span>Label Episode (Bawah Kiri)</span>
                      <input
                        type="text"
                        maxLength={14}
                        value={brandMascot.partLabel ?? "PART 1"}
                        onChange={(e) =>
                          updateBrandMascot({ partLabel: e.target.value })
                        }
                        placeholder="PART 1"
                        className="w-full rounded border border-white/15 bg-[#070b14] px-2 py-1 text-[11px] font-bold uppercase text-white focus:border-amber-400/60 focus:outline-none"
                      />
                    </label>
                    <label className="space-y-0.5 text-[10px] text-slate-300">
                      <span>Aksesori Ciri Khas</span>
                      <select
                        value={brandMascot.accessory}
                        onChange={(e) =>
                          updateBrandMascot({
                            accessory: e.target.value as MascotAccessoryId,
                          })
                        }
                        className="w-full rounded border border-white/15 bg-[#070b14] px-2 py-1 text-[11px] text-white focus:border-amber-400/60 focus:outline-none"
                      >
                        <option value="backpack">Tas Ransel (Chibi)</option>
                        <option value="glasses">Kacamata Pintar</option>
                        <option value="cap">Topi Kreator</option>
                        <option value="none">Polos Tanpa Aksesori</option>
                      </select>
                    </label>
                    <div className="space-y-0.5 text-[10px] text-slate-300">
                      <span>Warna Kaos Ciri Khas</span>
                      <div className="flex items-center gap-1.5 pt-0.5">
                        {["#2563EB", "#DC2626", "#059669", "#7C3AED", "#EA580C", "#0F172A"].map(
                          (hex) => (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`Warna kaos ${hex}`}
                              onClick={() => updateBrandMascot({ shirtColor: hex })}
                              style={{ backgroundColor: hex }}
                              className={`size-5 rounded-full border-2 transition ${
                                brandMascot.shirtColor.toLowerCase() === hex.toLowerCase()
                                  ? "scale-110 border-white"
                                  : "border-white/25 hover:scale-105"
                              }`}
                            />
                          ),
                        )}
                      </div>
                    </div>
                    <label className="col-span-2 space-y-0.5 text-[10px] text-slate-300">
                      <span>Kata Highlight Merah (opsional — kosongkan untuk otomatis)</span>
                      <input
                        type="text"
                        maxLength={42}
                        value={brandMascot.highlightPhrase ?? ""}
                        onChange={(e) =>
                          updateBrandMascot({ highlightPhrase: e.target.value })
                        }
                        placeholder="Otomatis menyorot kata kunci hook di judul"
                        className="w-full rounded border border-white/15 bg-[#070b14] px-2 py-1 text-[11px] text-white focus:border-amber-400/60 focus:outline-none"
                      />
                    </label>
                    {isPortrait && (
                      <label className="col-span-2 flex cursor-pointer items-center justify-between rounded border border-white/10 bg-[#070b14] px-2 py-1.5 text-[10px] text-slate-200">
                        <span>Bingkai Letterbox 9:16 (Atas-Bawah Putih + YouTube CTA)</span>
                        <input
                          type="checkbox"
                          checked={brandMascot.viralLetterboxFrame}
                          onChange={(e) =>
                            updateBrandMascot({
                              viralLetterboxFrame: e.target.checked,
                            })
                          }
                          className="accent-red-500"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>

              {/* 1. Gaya Visual */}
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold text-slate-300">
                  1. Gaya Visual Utama
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {VISUAL_STYLE_OPTIONS.map((opt) => {
                    const active = cinematic.visualStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.description}
                        onClick={() => {
                          const patch: Partial<CinematicProductionConfig> = {
                            visualStyle: opt.id as VisualStyleMode,
                          };
                          if (opt.id === "ai_illustration") {
                            patch.editingStyle = "story_illustration";
                            patch.puppetPreset = "none";
                          } else if (opt.id === "pexels_broll") {
                            patch.editingStyle = "clean_viral";
                            patch.puppetPreset = "none";
                          } else if (opt.id === "motion_editorial") {
                            patch.editingStyle = "vox_editorial";
                            patch.illustrationsEnabled = true;
                          } else if (opt.id === "minimal_kinetic") {
                            patch.editingStyle = "clean_viral";
                            patch.illustrationsEnabled = false;
                            patch.puppetPreset = "none";
                          }
                          updateCinematicConfig(patch);
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-left text-[10px] font-semibold transition-colors ${
                          active
                            ? "border-cyan-400/70 bg-cyan-500/20 text-cyan-100"
                            : "border-white/[0.08] bg-[#0c1220] text-slate-300 hover:border-white/20 hover:text-white"
                        }`}
                      >
                        {opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Gaya Editing */}
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold text-slate-300">
                  2. Gaya Editing &amp; Framing
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {EDITING_STYLE_OPTIONS.map((opt) => {
                    const active = cinematic.editingStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.description}
                        onClick={() => {
                          const patch: Partial<CinematicProductionConfig> = {
                            editingStyle: opt.id as EditingStylePreset,
                          };
                          if (opt.id === "clean_viral") {
                            patch.subtitleStyle = "kinetic_marker";
                            patch.puppetPreset = "none";
                          } else if (opt.id === "cinematic_doc") {
                            patch.subtitleStyle = "lower_third_clean";
                            patch.colorGrade = "golden_cinema";
                            patch.puppetPreset = "none";
                          } else if (opt.id === "story_illustration") {
                            patch.subtitleStyle = "kinetic_marker";
                            patch.colorGrade = "editorial_clean";
                          } else if (opt.id === "vox_editorial") {
                            patch.subtitleStyle = "kinetic_marker";
                            patch.colorGrade = "editorial_clean";
                          }
                          updateCinematicConfig(patch);
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-left text-[10px] font-semibold transition-colors ${
                          active
                            ? "border-violet-400/70 bg-violet-500/20 text-violet-100"
                            : "border-white/[0.08] bg-[#0c1220] text-slate-300 hover:border-white/20 hover:text-white"
                        }`}
                      >
                        {opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Color Grade & Gaya Subtitle */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="cinematic-color-grade"
                    className="mb-1 block text-[10px] text-slate-400"
                  >
                    Color Grade 35mm
                  </label>
                  <select
                    id="cinematic-color-grade"
                    value={cinematic.colorGrade}
                    onChange={(event) =>
                      updateCinematicConfig({
                        colorGrade: event.target.value as ColorGradePreset,
                      })
                    }
                    className="w-full rounded-md border border-white/[0.1] bg-[#0c1220] px-2 py-1.5 text-[10px] text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                  >
                    {COLOR_GRADE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="cinematic-subtitle-style"
                    className="mb-1 block text-[10px] text-slate-400"
                  >
                    Tipografi Subtitle
                  </label>
                  <select
                    id="cinematic-subtitle-style"
                    value={cinematic.subtitleStyle}
                    onChange={(event) =>
                      updateCinematicConfig({
                        subtitleStyle: event.target.value as SubtitleStylePreset,
                      })
                    }
                    className="w-full rounded-md border border-white/[0.1] bg-[#0c1220] px-2 py-1.5 text-[10px] text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                  >
                    {SUBTITLE_STYLE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.shortLabel}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1.5 flex items-center gap-1">
                    {SUBTITLE_ACCENT_OPTIONS.map((acc) => {
                      const active = (cinematic.subtitleAccentColor ?? "#FFD600") === acc.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() =>
                            updateCinematicConfig({
                              subtitleAccentColor: acc.id as SubtitleAccentColor,
                            })
                          }
                          className={`flex flex-1 items-center justify-center gap-1 rounded border px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                            active
                              ? "border-white/40 bg-white/10 text-white"
                              : "border-white/[0.08] bg-[#070b14] text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          <span
                            className="inline-block size-2 rounded-full"
                            style={{ backgroundColor: acc.id }}
                          />
                          <span>{acc.id === "#FFD600" ? "Kuning" : "Cyan"}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 4. Avatar & Karakter Lip-Sync (Sinkron real-time dengan Karakter 1: Manhwa / Karakter 2: Classic) */}
              <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0c1220] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <UserRound
                      size={12}
                      className={
                        cinematic.puppetPreset === "none"
                          ? "text-slate-400"
                          : "text-cyan-300"
                      }
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-[11px] font-semibold text-white">
                        Avatar Lip-Sync
                      </p>
                      <p className="text-[9px] text-slate-400">
                        {cinematic.puppetPreset === "none"
                          ? "Nonaktif"
                          : activeMascotCharacter === "manhwa"
                            ? "Aktif: Karakter 1 — Albet Manhwa (Baru)"
                            : "Aktif: Karakter 2 — Albet Classic (Lama)"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-pressed={cinematic.puppetPreset !== "none"}
                    onClick={() =>
                      updateCinematicConfig(
                        cinematic.puppetPreset === "none"
                          ? {
                              puppetPreset: lastAvatarPresetRef.current || "chibi_comic",
                              brandMascot: {
                                ...brandMascot,
                                characterId:
                                  lastAvatarPresetRef.current === "chibi_comic"
                                    ? "manhwa"
                                    : brandMascot.characterId ?? "manhwa",
                              },
                            }
                          : { puppetPreset: "none" },
                      )
                    }
                    className={`rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors ${
                      cinematic.puppetPreset === "none"
                        ? "border-white/15 bg-white/[0.04] text-slate-300 hover:text-white"
                        : "border-cyan-400/45 bg-cyan-500/20 text-cyan-100"
                    }`}
                  >
                    {cinematic.puppetPreset === "none" ? "Aktifkan" : "Aktif"}
                  </button>
                </div>

                {cinematic.puppetPreset !== "none" && (
                  <div>
                    <label
                      htmlFor="cinematic-puppet-preset"
                      className="mb-1 block text-[10px] text-slate-400"
                    >
                      Pilih Preset Karakter
                    </label>
                    <select
                      id="cinematic-puppet-preset"
                      value={cinematic.puppetPreset}
                      onChange={(event) => {
                        const nextPreset = event.target.value as PuppetPresetId;
                        updateCinematicConfig({
                          puppetPreset: nextPreset,
                          brandMascot: {
                            ...brandMascot,
                            characterId:
                              nextPreset === "chibi_comic" ? "manhwa" : "classic",
                          },
                        });
                      }}
                      className="w-full rounded-md border border-white/[0.1] bg-[#080d18] px-2 py-1.5 text-[11px] text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                    >
                      {PUPPET_PRESET_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* 5. Accordion Detail Visual & Safe Zone */}
              <details className="group rounded-lg border border-white/[0.07] bg-[#0c1220] px-2.5 py-2">
                <summary className="flex cursor-pointer list-none items-center justify-between text-[10px] font-semibold text-slate-300">
                  <span>Detail Visual &amp; Safe Zone</span>
                  <ChevronDown
                    size={12}
                    aria-hidden="true"
                    className="text-slate-400 transition-transform group-open:rotate-180"
                  />
                </summary>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(
                    [
                      {
                        key: "illustrationsEnabled",
                        label: `Ilustrasi (${getIllustrationThemeLabel(activeIllustrationTheme)})`,
                        active: cinematic.illustrationsEnabled,
                        onToggle: () =>
                          updateCinematicConfig({
                            illustrationsEnabled:
                              !cinematic.illustrationsEnabled,
                          }),
                      },
                      {
                        key: "organicFx",
                        label: "35mm Grain + Handheld",
                        active:
                          cinematic.handheldStrength > 0 ||
                          cinematic.filmGrainStrength > 0,
                        onToggle: () => {
                          const nextOn =
                            cinematic.handheldStrength === 0 &&
                            cinematic.filmGrainStrength === 0;
                          updateCinematicConfig({
                            handheldStrength: nextOn ? 0.55 : 0,
                            filmGrainStrength: nextOn ? 0.3 : 0,
                          });
                        },
                      },
                      {
                        key: "safeZoneOverlay",
                        label: "Safe Zone 9:16",
                        active: cinematic.safeZoneOverlay,
                        onToggle: () =>
                          updateCinematicConfig({
                            safeZoneOverlay: !cinematic.safeZoneOverlay,
                          }),
                      },
                    ] as const
                  ).map((toggle) => (
                    <button
                      key={toggle.key}
                      type="button"
                      aria-pressed={toggle.active}
                      onClick={toggle.onToggle}
                      className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                        toggle.active
                          ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-100"
                          : "border-white/[0.08] bg-[#080d18] text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {toggle.active ? "✓ " : ""}
                      {toggle.label}
                    </button>
                  ))}
                </div>
              </details>
            </div>
          )}

          {/* TAB 3: AUDIO FX & EKSPOR */}
          {activeControlTab === "audio_export" && (
            <div
              role="tabpanel"
              aria-label="Audio FX dan Ekspor Video"
              className="space-y-3"
            >
              {/* Audio FX Interaktif & Musik Latar */}
              <div className="space-y-2.5 rounded-xl border border-amber-400/20 bg-[#080d18] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Sparkles
                      size={13}
                      className="text-amber-300"
                      aria-hidden="true"
                    />
                    <h4 className="text-xs font-semibold text-white">
                      Musik &amp; SFX Interaktif
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!liveCinematicAudioRef.current) {
                        liveCinematicAudioRef.current =
                          new CinematicLiveAudioController();
                      }
                      liveCinematicAudioRef.current.triggerSfx(
                        safeSceneIndex === 0 ? "riser_impact" : "whoosh",
                        cinematic.sfxVolume,
                      );
                    }}
                    className="rounded border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200 transition-colors hover:bg-amber-500/20"
                  >
                    Uji SFX (
                    {getFoleySfxLabel(
                      safeSceneIndex === 0 ? "riser_impact" : "whoosh",
                    )}
                    )
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="cinematic-bgm-preset"
                    className="mb-1 block text-[10px] text-slate-400"
                  >
                    Musik Latar Prosedural (Rp0 · Bebas Hak Cipta)
                  </label>
                  <select
                    id="cinematic-bgm-preset"
                    value={cinematic.bgmPreset}
                    onChange={(event) =>
                      updateCinematicConfig({
                        bgmPreset: event.target.value as BgmPresetId,
                      })
                    }
                    className="w-full rounded-md border border-white/[0.1] bg-[#0c1220] px-2 py-1.5 text-[11px] text-slate-100 focus:border-amber-400/60 focus:outline-none"
                  >
                    {BGM_PRESET_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Toggle SFX Interaktif Momen (-12 dB di bawah narator) */}
                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0c1220] px-2.5 py-2">
                  <div>
                    <p className="text-[11px] font-semibold text-slate-100">
                      SFX Sinkron Momen (-12 dB)
                    </p>
                    <p className="text-[9px] text-slate-400">
                      {cinematic.foleySfxEnabled
                        ? `${interactiveSfxCues.length} cue aktif · Whoosh, Pop teks, Riser Hook/Klimaks`
                        : "SFX interaktif dimatikan"}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={cinematic.foleySfxEnabled}
                    onClick={() =>
                      updateCinematicConfig({
                        foleySfxEnabled: !cinematic.foleySfxEnabled,
                      })
                    }
                    className={`rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors ${
                      cinematic.foleySfxEnabled
                        ? "border-amber-400/45 bg-amber-500/15 text-amber-100"
                        : "border-white/10 bg-white/[0.04] text-slate-400"
                    }`}
                  >
                    {cinematic.foleySfxEnabled ? "Aktif" : "Mati"}
                  </button>
                </div>

                {/* Accordion Detail Audio Pro */}
                <details className="group rounded-lg border border-white/[0.07] bg-[#0c1220] px-2.5 py-2">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-[10px] font-semibold text-slate-300">
                    <span>Pengaturan Audio Pro (EQ, Ducking, J-Cut)</span>
                    <ChevronDown
                      size={12}
                      aria-hidden="true"
                      className="text-slate-400 transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(
                      [
                        {
                          key: "studioVoiceEq",
                          label: "Studio Mic EQ",
                          active: cinematic.studioVoiceEq,
                          onToggle: () =>
                            updateCinematicConfig({
                              studioVoiceEq: !cinematic.studioVoiceEq,
                            }),
                        },
                        {
                          key: "bgmAutoDucking",
                          label: "BGM Ducking",
                          active: cinematic.bgmAutoDucking,
                          onToggle: () =>
                            updateCinematicConfig({
                              bgmAutoDucking: !cinematic.bgmAutoDucking,
                            }),
                        },
                        {
                          key: "jCut",
                          label: "J-Cut 180ms",
                          active: cinematic.jCutOverlapMs > 0,
                          onToggle: () =>
                            updateCinematicConfig({
                              jCutOverlapMs:
                                cinematic.jCutOverlapMs > 0 ? 0 : 180,
                            }),
                        },
                        {
                          key: "silenceDrop",
                          label: "Silence Drop",
                          active: cinematic.silenceDropEnabled,
                          onToggle: () =>
                            updateCinematicConfig({
                              silenceDropEnabled: !cinematic.silenceDropEnabled,
                            }),
                        },
                        {
                          key: "musicSwitch",
                          label: "Music Switch >45d",
                          active: cinematic.musicSwitchEnabled,
                          onToggle: () =>
                            updateCinematicConfig({
                              musicSwitchEnabled: !cinematic.musicSwitchEnabled,
                            }),
                        },
                      ] as const
                    ).map((toggle) => (
                      <button
                        key={toggle.key}
                        type="button"
                        aria-pressed={toggle.active}
                        onClick={toggle.onToggle}
                        className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                          toggle.active
                            ? "border-amber-400/40 bg-amber-500/15 text-amber-100"
                            : "border-white/[0.08] bg-[#080d18] text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {toggle.active ? "✓ " : ""}
                        {toggle.label}
                      </button>
                    ))}
                  </div>
                </details>
              </div>

              {/* Ekspor Video Browser (.webm) + Accordion Checklist QC */}
              <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#080d18] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-white">
                    Ekspor Video Browser (.webm)
                  </h4>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${
                      neuralAudioReadyCount > 0
                        ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                        : "border-white/10 bg-white/[0.04] text-slate-400"
                    }`}
                  >
                    {neuralAudioReadyCount > 0
                      ? `+ Audio (${neuralAudioReadyCount}/${scenes.length})`
                      : "Visual + Subtitle"}
                  </span>
                </div>
                <p className="text-[11px] leading-4 text-slate-400">
                  {scenes.length} scene ({formatTimecode(totalDurationSeconds)})
                  · {isPortrait ? "720×1280 (9:16)" : "1280×720 (16:9)"}.{" "}
                  {neuralAudioReadyCount > 0
                    ? "Voiceover, BGM ducking, dan SFX momen (-12 dB) digabung bersih via Web Audio API."
                    : "Generate suara AI atau rekam suara per scene agar narasi ikut terekam ke .webm."}
                </p>

                {/* Accordion Checklist QC Standar Viral */}
                <details className="group rounded-lg border border-white/[0.06] bg-[#0c1220] px-2.5 py-2">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-slate-200">
                      Checklist QC Standar Viral
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                          viralChecklist.allPassed
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                            : "border-amber-400/35 bg-amber-500/10 text-amber-200"
                        }`}
                      >
                        {viralChecklist.passedCount}/{viralChecklist.totalCount}{" "}
                        Lulus
                      </span>
                      <ChevronDown
                        size={12}
                        aria-hidden="true"
                        className="text-slate-400 transition-transform group-open:rotate-180"
                      />
                    </div>
                  </summary>
                  <div className="mt-2 grid grid-cols-2 gap-1">
                    {viralChecklist.checks.map((item) => (
                      <div
                        key={item.id}
                        title={item.detail}
                        className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[9px] font-medium ${
                          item.passed
                            ? "border-emerald-400/20 bg-emerald-500/[0.07] text-emerald-200"
                            : "border-amber-400/25 bg-amber-500/[0.08] text-amber-200"
                        }`}
                      >
                        <span aria-hidden="true">
                          {item.passed ? "✓" : "!"}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </div>
                    ))}
                    </div>
                  </details>

                {/* Tombol Langsung Render & Unduh .webm di dalam Tab Ekspor */}
                {!isRendering && (
            <button
              type="button"
              onClick={handleDownloadSrt}
              disabled={scenes.length === 0}
              title="Ekspor file softsub .srt bersih untuk upload Closed Captions (SEO YouTube)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download size={12} aria-hidden="true" />
              Unduh .SRT (YouTube CC)
            </button>
          )}
          {isRendering ? (
                  <button
                    type="button"
                    onClick={handleCancelRender}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-100 transition-colors hover:bg-rose-500/25"
                  >
                    <Square size={12} aria-hidden="true" />
                    Batalkan Render
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleRenderWebm()}
                    disabled={!webmSupported || scenes.length === 0}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-500 to-cyan-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Download size={13} aria-hidden="true" />
                    Render &amp; Unduh Video (.webm)
                  </button>
                )}

                {isRendering && renderProgress && (
                  <div className="space-y-2 rounded-lg border border-violet-400/30 bg-violet-500/10 p-2.5">
                    <div className="flex items-center gap-2 text-[11px] font-medium text-violet-100">
                      <Loader2
                        size={13}
                        aria-hidden="true"
                        className={reducedMotion ? "" : "animate-spin"}
                      />
                      <span className="truncate">{renderProgress.label}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full bg-gradient-to-r from-violet-400 to-cyan-300 transition-[width] duration-200"
                        style={{ width: `${renderProgress.percent}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-slate-400">
                      Progres nyata real-time ({renderProgress.percent}%) —
                      jangan tutup tab selama perekaman.
                    </p>
                  </div>
                )}

                {renderError && (
                  <p
                    role="alert"
                    className="flex items-start gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-200"
                  >
                    <AlertCircle
                      size={13}
                      className="mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{renderError}</span>
                  </p>
                )}

                {lastExportedAsset && !isRendering && (
                  <div
                    role="status"
                    className="space-y-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-2.5"
                  >
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-200">
                      <CheckCircle2 size={13} aria-hidden="true" />
                      Video selesai ({formatFileSize(lastExportedAsset.sizeBytes)}
                      {lastExportedAsset.hasAudioTrack
                        ? " · + Audio Neural"
                        : ""}
                      )
                    </p>
                    <p className="truncate font-mono text-[10px] text-slate-300">
                      {lastExportedAsset.fileName}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          triggerUrlDownload(
                            lastExportedAsset.objectUrl,
                            lastExportedAsset.fileName,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/20 px-2 py-1 text-[10px] font-medium text-emerald-100 hover:bg-emerald-500/30"
                      >
                        <Download size={11} aria-hidden="true" />
                        Unduh Ulang
                      </button>
                      <button
                        type="button"
                        onClick={onOpenAssets}
                        className="inline-flex items-center gap-1 rounded-md border border-cyan-400/35 bg-cyan-500/15 px-2 py-1 text-[10px] font-medium text-cyan-100 hover:bg-cyan-500/25"
                      >
                        <FolderOpen size={11} aria-hidden="true" />
                        Lihat di Aset Saya
                      </button>
                      {onOpenAutoPublish && (
                        <button
                          type="button"
                          onClick={onOpenAutoPublish}
                          className="inline-flex items-center gap-1 rounded-md border border-violet-400/35 bg-violet-500/15 px-2 py-1 text-[10px] font-semibold text-violet-100 hover:bg-violet-500/25"
                        >
                          <Send size={11} aria-hidden="true" />
                          Lanjut Auto-Publish
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        )}
      </div>
      <ReferenceStyleClonerModal
        open={styleClonerOpen}
        onClose={() => setStyleClonerOpen(false)}
        onStyleSaved={(saved) => {
          onAiImageStyleChange?.(saved.id);
        }}
      />
    </section>
  );
}

export default VideoPreviewPlayer;
