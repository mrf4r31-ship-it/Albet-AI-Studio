import { ArrayBufferTarget, Muxer } from "webm-muxer";
import { isBrightAiImageStyle } from "../../agents/ai-image-client.ts";
import {
  extractInfographicPoints,
  resolveSceneFoleySfx,
  resolveSceneLayoutType,
  sanitizeOnScreenText,
} from "../../agents/anti-ai-rules.ts";
import {
  AUDIO_SCENE_BREATH_PADDING_SEC,
  computeEffectiveSceneDurationSec,
  resolveRelativeAudioPlaybackRate,
  roundDurationToTenth,
} from "../../agents/audio-duration.ts";
import {
  normalizeBrandMascotConfig,
  normalizeCinematicConfig,
  resolveEditingStyleBehavior,
  resolveLetterboxHighlightParts,
  type BrandMascotConfig,
  type CinematicProductionConfig,
} from "../../agents/cinematic-types.ts";
import {
  resolveSceneAnimation,
  type AnimationPlanArtifact,
  type CameraMotionPreset,
  type MoodMotionGraphicsSpec,
  type MotionOverlayPreset,
  type SceneAnimationPlan,
  type TextAnimationPreset,
  type TransitionOutPreset,
} from "../../agents/workers/animator.worker.ts";
import type {
  SceneVisualMedia,
  ScriptScene,
  VideoAspectRatio,
  WorkerBriefTone,
} from "../../agents/workers/scriptwriter.worker.ts";
import {
  computeJCutVoiceSchedule,
  computeSilenceDropWindows,
  createSfxMasterBus,
  createStudioVoiceChain,
  planInteractiveSceneSfxCues,
  scheduleCinematicBgmAndRoomTone,
  scheduleFoleySfx,
  type SpeechIntervalSec,
} from "./cinematic-audio-engine.ts";
import {
  applyColorGradeOverlay,
  computeCameraImpactShake,
  computeHandheldDrift,
  computePatternInterruptScale,
  computeVoiceSyncedProgress,
  detectAudioSpeechBounds,
  drawChapterBumperLayer,
  drawChromaticImpactFlash,
  drawFilmGrain,
  drawInfographicSlideLayer,
  drawKineticSubtitle,
  drawNotesCalloutLayer,
  getActiveKineticSubtitleLine,
  getSubtitleAnchorYRatio,
  scaleSpeechAudioBounds,
  type SpeechAudioBounds,
} from "./fx-organic.ts";
import {
  resolveSceneVoiceEmotion,
} from "../../agents/voice-emotion.ts";
import {
  computeOrganicSpeechMouthLevel,
  drawProceduralPuppet,
  extractAudioLipSyncEnvelope,
  getMouthLevelAt,
  preloadManhwaMascotSprites,
  type LipSyncEnvelope,
} from "./puppet-engine.ts";
import {
  drawPaperCutoutScene,
  drawStickmanLowPoly3DScene,
} from "./procedural-explainer-renderer.ts";
import {
  detectSceneIllustrationTheme,
  drawContextualSceneIllustration,
} from "./scene-illustrations.ts";
import { formatTimecode } from "./office-utils.ts";

export const SCENE_TRANSITION_DURATION_SEC = 0.52;

export interface CameraMotionTransform {
  scale: number;
  panXRatio: number;
  panYRatio: number;
}

export interface SafeCoverViewportTransform {
  scale: number;
  minSafeScale: number;
  panXRatio: number;
  panYRatio: number;
  rotationRad: number;
}

/**
 * Kurva Ken Perlin C^2 smootherstep: kecepatan awal & akhir 0 sehingga gerak kamera bebas patah.
 */
export function smootherstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/**
 * Menghitung titik fokus vertikal pintar (0 = atas, 0.5 = tengah, 1 = bawah) saat rasio gambar
 * lebih tinggi/persegi daripada rasio video (mis. gambar AI 1:1 di dalam video 16:9).
 * Menggeser fokus sedikit ke atas (~0.32) agar kepala/wajah karakter tidak terpotong di tepi atas.
 */
export function computeSmartFocalPointY(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): number {
  if (
    sourceWidth <= 0 ||
    sourceHeight <= 0 ||
    targetWidth <= 0 ||
    targetHeight <= 0
  ) {
    return 0.5;
  }
  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = targetWidth / targetHeight;
  if (sourceRatio >= targetRatio * 0.92) {
    return 0.5;
  }
  const verticalCropExcess = Math.max(0, 1 - sourceRatio / targetRatio);
  return Math.max(0.28, Math.min(0.5, 0.5 - verticalCropExcess * 0.42));
}

/**
 * Menjamin gambar/video SELALU memenuhi 100% ukuran kanvas video tanpa celah/bingkai gelap di tepi,
 * bahkan saat dikombinasikan dengan pan horizontal/vertikal, handheld drift, impact shake, dan rotasi.
 * Dipakai bersama oleh Live Preview & Ekspor .webm agar hasil 100% identik.
 */
export function computeSafeCoverViewportTransform(input: {
  scale: number;
  panXRatio: number;
  panYRatio: number;
  rotationRad?: number;
  viewportWidth: number;
  viewportHeight: number;
  safetyMargin?: number;
}): SafeCoverViewportTransform {
  const viewportRatio =
    input.viewportWidth > 0 && input.viewportHeight > 0
      ? input.viewportWidth / input.viewportHeight
      : 16 / 9;
  const absRot = Math.abs(input.rotationRad ?? 0);
  const cosR = Math.cos(absRot);
  const sinR = Math.sin(absRot);
  const absPanX = Math.abs(input.panXRatio);
  const absPanY = Math.abs(input.panYRatio);
  const margin = input.safetyMargin ?? 0.012;

  const neededX =
    (1 + 2 * absPanX) * cosR + (1 + 2 * absPanY) * (1 / viewportRatio) * sinR;
  const neededY =
    (1 + 2 * absPanY) * cosR + (1 + 2 * absPanX) * viewportRatio * sinR;
  const minSafeScale = Math.max(1, neededX, neededY) + margin;
  const requestedScale = Number.isFinite(input.scale) ? input.scale : 1;

  return {
    scale: Math.max(requestedScale, minSafeScale),
    minSafeScale,
    panXRatio: input.panXRatio,
    panYRatio: input.panYRatio,
    rotationRad: input.rotationRad ?? 0,
  };
}

export function computeCameraMotionTransform(
  cameraMotion: CameraMotionPreset,
  sceneProgress: number,
  sceneElapsedSec: number,
  beatIndex = 0,
): CameraMotionTransform {
  const p = Math.max(0, Math.min(1, sceneProgress));
  const smoothP = smootherstep(p);
  // Padukan 35% linear + 65% smootherstep agar kamera langsung meluncur halus sejak frame pertama (tanpa jeda mati atau dip mundur)
  const glideP = p * 0.35 + smoothP * 0.65;
  const dirSign = beatIndex % 2 === 1 ? -1 : 1;
  const gentleArcY = Math.sin(smoothP * Math.PI) * 0.007;

  switch (cameraMotion) {
    case "ken-burns-in":
      return {
        scale: 1.045 + glideP * 0.09,
        panXRatio: (-0.011 + glideP * 0.022) * dirSign,
        panYRatio: 0.005 - glideP * 0.012,
      };
    case "ken-burns-out":
      return {
        scale: 1.138 - glideP * 0.09,
        panXRatio: (0.011 - glideP * 0.022) * dirSign,
        panYRatio: -0.005 + glideP * 0.011,
      };
    case "slow-ken-burns":
      // Drift lambat dan tenang untuk mood story_emotional
      return {
        scale: 1.024 + glideP * 0.044,
        panXRatio: (-0.006 + glideP * 0.012) * dirSign,
        panYRatio: 0.003 - glideP * 0.006,
      };
    case "fast-zoom-shake": {
      // Zoom-in cepat + sedikit micro-shake halus di 0.65 detik awal untuk mood hook_shock
      const punchT = Math.min(1, Math.max(0, sceneElapsedSec) / 0.55);
      const punchEase = 1 - Math.pow(2, -9 * punchT);
      const shakeDecay = Math.exp(-Math.max(0, sceneElapsedSec) * 6.5);
      const shakeX = Math.sin(sceneElapsedSec * 42) * 0.0065 * shakeDecay;
      const shakeY = Math.cos(sceneElapsedSec * 35) * 0.0045 * shakeDecay;
      return {
        scale: 1.042 + punchEase * 0.072 + glideP * 0.036,
        panXRatio: shakeX + (-0.006 + glideP * 0.012) * dirSign,
        panYRatio: shakeY + (0.004 - glideP * 0.008),
      };
    }
    case "pan-left":
      return {
        scale: 1.132 + glideP * 0.024,
        panXRatio: (0.036 - glideP * 0.072) * dirSign,
        panYRatio: -gentleArcY * 0.65,
      };
    case "pan-right":
      return {
        scale: 1.132 + glideP * 0.024,
        panXRatio: (-0.036 + glideP * 0.072) * dirSign,
        panYRatio: gentleArcY * 0.65,
      };
    case "pulse": {
      // Napas zoom sinematik lembut & kontinu + push-in pelan agar ritmis namun tidak membuat pusing
      const breath = 0.5 - 0.5 * Math.cos(sceneElapsedSec * 1.35);
      return {
        scale: 1.052 + breath * 0.026 + glideP * 0.036,
        panXRatio: Math.sin(sceneElapsedSec * 0.72) * 0.006 * dirSign,
        panYRatio: Math.cos(sceneElapsedSec * 0.58) * 0.0045,
      };
    }
  }
}

export function computeTypewriterText(
  fullText: string,
  sceneElapsedSec: number,
  sceneDurationSec: number,
): { visibleText: string; showCursor: boolean } {
  const trimmed = fullText.trim();
  if (!trimmed) {
    return { visibleText: "", showCursor: false };
  }
  const revealDuration = Math.max(0.35, Math.min(0.85, sceneDurationSec * 0.22));
  const progress = Math.max(0, Math.min(1, sceneElapsedSec / revealDuration));
  const charCount = Math.max(1, Math.ceil(trimmed.length * progress));
  const showCursor = progress < 1;
  return {
    visibleText: trimmed.slice(0, charCount),
    showCursor,
  };
}

export interface SceneGradientPreset {
  id: string;
  label: string;
  from: string;
  via: string;
  to: string;
  orbPrimary: string;
  orbSecondary: string;
  accent: string;
}

export const SCENE_GRADIENT_PRESETS: readonly SceneGradientPreset[] = [
  {
    id: "neon-violet",
    label: "Neon Violet",
    from: "#0c1330",
    via: "#150f2e",
    to: "#091829",
    orbPrimary: "rgba(139, 92, 246, 0.42)",
    orbSecondary: "rgba(34, 211, 238, 0.30)",
    accent: "#a78bfa",
  },
  {
    id: "cyber-cyan",
    label: "Cyber Cyan",
    from: "#071828",
    via: "#0d1633",
    to: "#130f2b",
    orbPrimary: "rgba(34, 211, 238, 0.38)",
    orbSecondary: "rgba(99, 102, 241, 0.34)",
    accent: "#22d3ee",
  },
  {
    id: "aurora-emerald",
    label: "Aurora Emerald",
    from: "#071c22",
    via: "#0b132b",
    to: "#181031",
    orbPrimary: "rgba(52, 211, 153, 0.34)",
    orbSecondary: "rgba(139, 92, 246, 0.32)",
    accent: "#34d399",
  },
  {
    id: "midnight-magenta",
    label: "Midnight Magenta",
    from: "#1d0f2e",
    via: "#0d1229",
    to: "#091a2d",
    orbPrimary: "rgba(232, 121, 249, 0.34)",
    orbSecondary: "rgba(56, 189, 248, 0.30)",
    accent: "#e879f9",
  },
  {
    id: "electric-indigo",
    label: "Electric Indigo",
    from: "#0a102b",
    via: "#17133a",
    to: "#0b1d2f",
    orbPrimary: "rgba(99, 102, 241, 0.42)",
    orbSecondary: "rgba(45, 212, 191, 0.28)",
    accent: "#818cf8",
  },
  {
    id: "amber-dusk",
    label: "Amber Dusk",
    from: "#19112b",
    via: "#0e1326",
    to: "#1d1424",
    orbPrimary: "rgba(251, 191, 36, 0.28)",
    orbSecondary: "rgba(139, 92, 246, 0.36)",
    accent: "#fbbf24",
  },
  {
    id: "sunset-ember",
    label: "Sunset Ember",
    from: "#2b1636",
    via: "#3b1c32",
    to: "#1e1b4b",
    orbPrimary: "rgba(251, 191, 36, 0.42)",
    orbSecondary: "rgba(244, 114, 182, 0.36)",
    accent: "#fbbf24",
  },
  {
    id: "cyber-ocean",
    label: "Cyber Ocean",
    from: "#06182c",
    via: "#0b2447",
    to: "#0a1128",
    orbPrimary: "rgba(56, 189, 248, 0.42)",
    orbSecondary: "rgba(99, 102, 241, 0.34)",
    accent: "#38bdf8",
  },
  {
    id: "midnight-indigo",
    label: "Midnight Indigo",
    from: "#050712",
    via: "#0b1024",
    to: "#12081c",
    orbPrimary: "rgba(244, 63, 94, 0.24)",
    orbSecondary: "rgba(99, 102, 241, 0.22)",
    accent: "#fb7185",
  },
  {
    id: "crimson-noir",
    label: "Crimson Noir",
    from: "#05060d",
    via: "#150714",
    to: "#07131a",
    orbPrimary: "rgba(225, 29, 72, 0.30)",
    orbSecondary: "rgba(20, 184, 166, 0.22)",
    accent: "#f43f5e",
  },
  {
    id: "golden-archive",
    label: "Golden Archive",
    from: "#1c130a",
    via: "#261a10",
    to: "#0b1d24",
    orbPrimary: "rgba(245, 158, 11, 0.36)",
    orbSecondary: "rgba(45, 212, 191, 0.26)",
    accent: "#f59e0b",
  },
  {
    id: "studio-coral",
    label: "Studio Coral",
    from: "#27102a",
    via: "#321432",
    to: "#11203b",
    orbPrimary: "rgba(251, 113, 133, 0.40)",
    orbSecondary: "rgba(250, 204, 21, 0.32)",
    accent: "#fb7185",
  },
  {
    id: "sketch-paper",
    label: "Sketch Studio",
    from: "#111827",
    via: "#1e293b",
    to: "#0f172a",
    orbPrimary: "rgba(56, 189, 248, 0.34)",
    orbSecondary: "rgba(250, 204, 21, 0.28)",
    accent: "#38bdf8",
  },
] as const;

export function getSceneGradientPreset(
  sceneIndex: number,
  presetId?: string,
): SceneGradientPreset {
  if (presetId) {
    const matched = SCENE_GRADIENT_PRESETS.find((item) => item.id === presetId);
    if (matched) {
      return matched;
    }
  }
  const safeIndex = Math.abs(sceneIndex) % SCENE_GRADIENT_PRESETS.length;
  return SCENE_GRADIENT_PRESETS[safeIndex];
}

export function splitSubtitleChunks(
  narration: string,
  maxWordsPerChunk = 8,
): string[] {
  const cleaned = narration.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return [];
  }

  const words = cleaned.split(" ");
  if (words.length <= maxWordsPerChunk) {
    return [cleaned];
  }

  const chunks: string[] = [];
  let buffer: string[] = [];
  for (const word of words) {
    buffer.push(word);
    const endsSentence = /[.!?…,:;]$/.test(word);
    if (
      buffer.length >= maxWordsPerChunk ||
      (endsSentence && buffer.length >= Math.max(4, Math.floor(maxWordsPerChunk * 0.6)))
    ) {
      chunks.push(buffer.join(" "));
      buffer = [];
    }
  }
  if (buffer.length > 0) {
    if (chunks.length > 0 && buffer.length <= 2) {
      chunks[chunks.length - 1] = `${chunks[chunks.length - 1]} ${buffer.join(" ")}`;
    } else {
      chunks.push(buffer.join(" "));
    }
  }

  return chunks;
}

export function getActiveSubtitleChunk(
  narration: string,
  sceneProgress: number,
  maxWordsPerChunk = 8,
): string {
  const chunks = splitSubtitleChunks(narration, maxWordsPerChunk);
  if (chunks.length === 0) {
    return "";
  }
  const clamped = Math.max(0, Math.min(0.9999, sceneProgress));
  const index = Math.min(chunks.length - 1, Math.floor(clamped * chunks.length));
  return chunks[index];
}

export function pickSupportedWebmMimeType(includeAudio = false): string | null {
  if (typeof MediaRecorder === "undefined") {
    return null;
  }
  // Prioritaskan codec ringan real-time (VP8 / H264) agar MediaRecorder tidak drop frame di CPU;
  // VP9 tetap tersedia sebagai fallback bila codec ringan tidak didukung browser.
  const candidates = includeAudio
    ? [
        "video/webm;codecs=vp8,opus",
        "video/webm;codecs=h264,opus",
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8",
        "video/webm;codecs=vp9",
        "video/webm",
      ]
    : [
        "video/webm;codecs=vp8",
        "video/webm;codecs=h264",
        "video/webm;codecs=vp9",
        "video/webm",
      ];
  for (const mime of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported !== "function" ||
      MediaRecorder.isTypeSupported(mime)
    ) {
      return mime;
    }
  }
  return null;
}

export function isBrowserWebmExportSupported(): boolean {
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") {
    return false;
  }
  const canvas = document.createElement("canvas");
  return (
    typeof canvas.getContext === "function" &&
    typeof canvas.captureStream === "function" &&
    pickSupportedWebmMimeType(false) !== null
  );
}

export interface WebmRenderProgress {
  phase: "preparing" | "rendering" | "finalizing";
  currentSceneIndex: number;
  totalScenes: number;
  elapsedSeconds: number;
  totalSeconds: number;
  percent: number;
  label: string;
}

export interface RenderStoryboardToWebmOptions {
  scenes: readonly ScriptScene[];
  aspectRatio: VideoAspectRatio;
  showSubtitles: boolean;
  topic: string;
  animationPlan?: AnimationPlanArtifact;
  tone?: WorkerBriefTone;
  sceneAudioBlobs?: Readonly<Record<number, Blob>>;
  sceneAudioRates?: Readonly<Record<number, number>>;
  sceneAudioPlaybackRates?: Readonly<Record<number, number>>;
  sceneAudioDurations?: Readonly<Record<number, number>>;
  cinematic?: Partial<CinematicProductionConfig>;
  breathPaddingSec?: number;
  ttsRate?: number;
  fps?: number;
  signal?: AbortSignal;
  onProgress?: (progress: WebmRenderProgress) => void;
}

export interface RenderSceneBoundary {
  sceneNumber: number;
  start: number;
  end: number;
  duration: number;
  relativePlaybackRate: number;
  isAudioSynced: boolean;
}

export function computeRenderSceneBoundaries(
  scenes: readonly Pick<ScriptScene, "sceneNumber" | "durationSeconds">[],
  options: {
    ttsRate?: number;
    sceneAudioDurations?: Readonly<Record<number, number | undefined>>;
    sceneAudioRates?: Readonly<Record<number, number | undefined>>;
    sceneAudioPlaybackRates?: Readonly<Record<number, number | undefined>>;
    breathPaddingSec?: number;
  } = {},
): {
  boundaries: RenderSceneBoundary[];
  totalDurationSeconds: number;
} {
  const boundaries: RenderSceneBoundary[] = [];
  let cursor = 0;

  for (const scene of scenes) {
    const explicitPlaybackRate = options.sceneAudioPlaybackRates?.[scene.sceneNumber];
    const bakedRate = options.sceneAudioRates?.[scene.sceneNumber];
    const relativePlaybackRate = resolveRelativeAudioPlaybackRate({
      targetRate: options.ttsRate ?? 1.0,
      bakedRate,
      explicitPlaybackRate,
    });

    const rawAudioDur = options.sceneAudioDurations?.[scene.sceneNumber];
    const hasAudioDuration =
      rawAudioDur !== undefined && Number.isFinite(rawAudioDur) && rawAudioDur > 0;
    const fallbackDuration = Math.max(
      1,
      Number.isFinite(scene.durationSeconds) ? Math.round(scene.durationSeconds) : 1,
    );

    const duration = computeEffectiveSceneDurationSec({
      fallbackDurationSec: fallbackDuration,
      audioDurationSec: hasAudioDuration ? rawAudioDur : undefined,
      explicitPlaybackRate: relativePlaybackRate,
      breathPaddingSec: options.breathPaddingSec ?? AUDIO_SCENE_BREATH_PADDING_SEC,
    });

    const start = roundDurationToTenth(cursor);
    const end = roundDurationToTenth(start + duration);
    cursor = end;

    boundaries.push({
      sceneNumber: scene.sceneNumber,
      start,
      end,
      duration,
      relativePlaybackRate,
      isAudioSynced: hasAudioDuration,
    });
  }

  return {
    boundaries,
    totalDurationSeconds:
      boundaries.length > 0 ? boundaries[boundaries.length - 1].end : 0,
  };
}

export interface RenderStoryboardToWebmResult {
  blob: Blob;
  mimeType: string;
  durationSeconds: number;
  width: number;
  height: number;
  hasAudioTrack: boolean;
}

export type VideoRenderSourceChoice =
  | "live_video"
  | "cached_frame"
  | "fallback_image"
  | "none";

/**
 * Menentukan sumber gambar paling aman untuk klip video Pixabay/Pexels pada tiap frame render.
 * Jika decoder browser sedang seek (`seeking === true` atau `readyState < 2`), otomatis bertahan
 * di `cached_frame` (Hold-Last-Good-Frame) atau `fallback_image` agar video TIDAK PERNAH
 * berkedip atau hilang kembali ke latar gradien biru!
 */
export function resolveVideoRenderSourceState(input: {
  readyState: number;
  seeking: boolean;
  videoWidth: number;
  videoHeight: number;
  hasCachedFrame: boolean;
  hasFallbackImage: boolean;
}): VideoRenderSourceChoice {
  if (
    input.readyState >= 2 &&
    !input.seeking &&
    input.videoWidth > 0 &&
    input.videoHeight > 0
  ) {
    return "live_video";
  }
  if (input.hasCachedFrame) {
    return "cached_frame";
  }
  if (input.hasFallbackImage) {
    return "fallback_image";
  }
  return "none";
}

type LoadedVideoMedia = {
  kind: "video";
  element: HTMLVideoElement;
  lastFrameCanvas?: HTMLCanvasElement;
  lastFrameWidth?: number;
  lastFrameHeight?: number;
  hasValidFrame?: boolean;
  fallbackImage?: HTMLCanvasElement | HTMLImageElement;
  fallbackWidth?: number;
  fallbackHeight?: number;
};

type LoadedSceneMedia =
  | {
      kind: "image";
      element: HTMLImageElement | HTMLCanvasElement;
      width: number;
      height: number;
    }
  | LoadedVideoMedia
  | { kind: "gradient" };

/**
 * Merasterisasi gambar (termasuk SVG data URL atau foto 4K besar) 1x saja ke kanvas bitmap
 * berukuran pas agar drawImage tiap frame menjadi blit GPU <0.4ms tanpa decode/SVG ulang.
 */
function bakeImageToBitmapCanvas(
  img: HTMLImageElement,
  maxWidth: number,
  maxHeight: number,
): { element: HTMLImageElement | HTMLCanvasElement; width: number; height: number } {
  const natW = img.naturalWidth || 0;
  const natH = img.naturalHeight || 0;
  if (natW <= 0 || natH <= 0 || typeof document === "undefined") {
    return { element: img, width: natW, height: natH };
  }
  const scale = Math.min(1, maxWidth / natW, maxHeight / natH);
  const targetW = Math.max(1, Math.round(natW * scale));
  const targetH = Math.max(1, Math.round(natH * scale));
  try {
    const bmpCanvas = document.createElement("canvas");
    bmpCanvas.width = targetW;
    bmpCanvas.height = targetH;
    const bctx = bmpCanvas.getContext("2d", { alpha: false }) ?? bmpCanvas.getContext("2d");
    if (!bctx) {
      return { element: img, width: natW, height: natH };
    }
    bctx.imageSmoothingEnabled = true;
    if ("imageSmoothingQuality" in bctx) {
      bctx.imageSmoothingQuality = "high";
    }
    bctx.drawImage(img, 0, 0, targetW, targetH);
    return { element: bmpCanvas, width: targetW, height: targetH };
  } catch {
    return { element: img, width: natW, height: natH };
  }
}

function loadImageWithCors(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!url.startsWith("blob:") && !url.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }
    const timer = setTimeout(() => {
      resolve(null);
    }, 8_000);

    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

async function loadVideoWithCors(
  url: string,
  ownedBlobUrls?: Set<string>,
  remoteBlobCache?: Map<string, string>,
): Promise<HTMLVideoElement | null> {
  // Pra-unduh video remote (mis. Pixabay MP4) ke Blob lokal di RAM agar seek frame-by-frame
  // instan (0ms buffering jaringan) dan 100% bebas CORS taint saat dirender offline 30fps!
  let resolvedSrc = url;
  if (/^https?:\/\//i.test(url) && typeof fetch === "function") {
    const cachedBlob = remoteBlobCache?.get(url);
    if (cachedBlob) {
      resolvedSrc = cachedBlob;
    } else {
      try {
        const controller = new AbortController();
        const fetchTimer = setTimeout(() => controller.abort(), 20_000);
        try {
          const resp = await fetch(url, { mode: "cors", signal: controller.signal });
          if (resp.ok) {
            const blob = await resp.blob();
            if (blob.size > 1024) {
              const localUrl = URL.createObjectURL(blob);
              ownedBlobUrls?.add(localUrl);
              remoteBlobCache?.set(url, localUrl);
              resolvedSrc = localUrl;
            }
          }
        } finally {
          clearTimeout(fetchTimer);
        }
      } catch {
        // Fallback aman ke streaming langsung dengan crossOrigin="anonymous"
        resolvedSrc = url;
      }
    }
  }

  return new Promise((resolve) => {
    const video = document.createElement("video");
    if (!resolvedSrc.startsWith("blob:") && !resolvedSrc.startsWith("data:")) {
      video.crossOrigin = "anonymous";
    }
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = "auto";

    let settled = false;
    const finish = (result: HTMLVideoElement | null) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      video.removeEventListener("loadeddata", onReady);
      video.removeEventListener("canplay", onReady);
      video.removeEventListener("error", onError);
      resolve(result);
    };

    const onReady = () => {
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        finish(video);
      }
    };
    const onError = () => {
      finish(null);
    };

    const timer = setTimeout(() => {
      finish(
        video.readyState >= 2 && video.videoWidth > 0 ? video : null,
      );
    }, 15_000);

    video.addEventListener("loadeddata", onReady);
    video.addEventListener("canplay", onReady);
    video.addEventListener("error", onError);
    video.src = resolvedSrc;
    video.load();
  });
}

function captureVideoFrameToCache(
  media: LoadedVideoMedia,
  maxWidth: number,
  maxHeight: number,
): boolean {
  const video = media.element;
  if (
    video.readyState < 2 ||
    video.seeking ||
    video.videoWidth <= 0 ||
    video.videoHeight <= 0 ||
    typeof document === "undefined"
  ) {
    return false;
  }
  const scale = Math.min(1, maxWidth / video.videoWidth, maxHeight / video.videoHeight);
  const targetW = Math.max(1, Math.round(video.videoWidth * scale));
  const targetH = Math.max(1, Math.round(video.videoHeight * scale));
  try {
    let buf = media.lastFrameCanvas;
    if (!buf || buf.width !== targetW || buf.height !== targetH) {
      buf = document.createElement("canvas");
      buf.width = targetW;
      buf.height = targetH;
      media.lastFrameCanvas = buf;
    }
    const bctx = buf.getContext("2d", { alpha: false }) ?? buf.getContext("2d");
    if (!bctx) {
      return false;
    }
    bctx.drawImage(video, 0, 0, targetW, targetH);
    media.lastFrameWidth = targetW;
    media.lastFrameHeight = targetH;
    media.hasValidFrame = true;
    return true;
  } catch {
    return false;
  }
}

function waitForVideoPlayableFrame(
  video: HTMLVideoElement,
  timeoutMs = 900,
): Promise<boolean> {
  if (video.readyState >= 2 && !video.seeking) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeEventListener("canplay", onCheck);
      video.removeEventListener("loadeddata", onCheck);
      video.removeEventListener("seeked", onCheck);
      resolve(video.readyState >= 2 && !video.seeking);
    };
    const onCheck = () => {
      if (video.readyState >= 2 && !video.seeking) {
        finish();
      }
    };
    const timer = setTimeout(finish, timeoutMs);
    video.addEventListener("canplay", onCheck);
    video.addEventListener("loadeddata", onCheck);
    video.addEventListener("seeked", onCheck);
  });
}

async function seekVideoElementExact(
  video: HTMLVideoElement,
  targetSec: number,
  timeoutMs = 900,
): Promise<void> {
  if (video.readyState < 1) {
    await waitForVideoPlayableFrame(video, timeoutMs);
    if (video.readyState < 1) {
      return;
    }
  }
  const dur =
    Number.isFinite(video.duration) && video.duration > 0.25
      ? video.duration
      : 8;
  // Hindari tepat 0.000s atau ujung akhir durasi agar decoder MP4 tidak menghasilkan frame hitam
  const safeMax = Math.max(0.04, dur - 0.06);
  const rawWrapped = targetSec % dur;
  const wrappedSec = Math.max(0.02, Math.min(safeMax, rawWrapped));
  if (!video.paused) {
    video.pause();
  }
  if (
    Math.abs(video.currentTime - wrappedSec) < 0.015 &&
    video.readyState >= 2 &&
    !video.seeking
  ) {
    return;
  }
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("canplay", onCanPlay);
      resolve();
    };
    const onCanPlay = () => {
      if (!video.seeking && video.readyState >= 2) {
        finish();
      }
    };
    const onSeeked = () => {
      if (video.readyState >= 2) {
        finish();
      }
    };
    const timer = setTimeout(finish, timeoutMs);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("canplay", onCanPlay);
    try {
      video.currentTime = wrappedSec;
    } catch {
      finish();
    }
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        break;
      }
    }
  }
  lines.push(current);

  if (lines.length > maxLines) {
    return lines.slice(0, maxLines);
  }
  return lines;
}

function drawMediaCover(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  zoomScale: number,
  panXRatio = 0,
  panYRatio = 0,
  rotationRad = 0,
): void {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return;
  }
  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = canvasWidth / canvasHeight;

  // Hitung ukuran cover dasar 1:1 terhadap viewport + titik fokus kepala aman (identik dengan CSS object-cover + object-position)
  let coverW = canvasWidth;
  let coverH = canvasHeight;
  if (sourceRatio > targetRatio) {
    coverH = canvasHeight;
    coverW = coverH * sourceRatio;
  } else {
    coverW = canvasWidth;
    coverH = coverW / sourceRatio;
  }

  const focalY = computeSmartFocalPointY(
    sourceWidth,
    sourceHeight,
    canvasWidth,
    canvasHeight,
  );
  const coverX = (canvasWidth - coverW) * 0.5;
  const coverY = (canvasHeight - coverH) * focalY;

  const safeTransform = computeSafeCoverViewportTransform({
    scale: zoomScale,
    panXRatio,
    panYRatio,
    rotationRad,
    viewportWidth: canvasWidth,
    viewportHeight: canvasHeight,
  });

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  if ("imageSmoothingQuality" in ctx) {
    ctx.imageSmoothingQuality = "high";
  }
  ctx.translate(
    canvasWidth / 2 + safeTransform.panXRatio * canvasWidth,
    canvasHeight / 2 + safeTransform.panYRatio * canvasHeight,
  );
  ctx.scale(safeTransform.scale, safeTransform.scale);
  if (safeTransform.rotationRad !== 0) {
    ctx.rotate(safeTransform.rotationRad);
  }
  ctx.translate(-canvasWidth / 2, -canvasHeight / 2);
  ctx.drawImage(source, coverX, coverY, coverW, coverH);
  ctx.restore();
}


/**
 * Merender layer Motion Graphics kontekstual berdasarkan `scene_mood` & `energy_level`
 * dengan kepatuhan ketat Safe Zone (kiri-atas aman: bebas tabrakan dengan maskot ALBET STUDIO di kanan-bawah
 * maupun subtitle di zona bawah, dan bebas pop-up mendadak pada `story_emotional`).
 */
function drawMoodMotionGraphicsLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: MoodMotionGraphicsSpec | undefined,
  sceneElapsedSec: number,
  sceneDurationSec: number,
  totalElapsedSec: number,
  sceneIndex: number,
  isPortrait: boolean,
): void {
  if (!spec) {
    return;
  }

  const expOut = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
  const remaining = Math.max(0, sceneDurationSec - sceneElapsedSec);
  const exitAlpha =
    sceneDurationSec > 1.0 && remaining < 0.28
      ? Math.max(0, remaining / 0.28)
      : 1;

  // 1. Story / Emosional: Ambient Motion Layer (partikel cahaya melayang pelan + vignette gelap), hindari pop-up mendadak
  if (spec.calloutStyle === "ambient_motion_layer") {
    ctx.save();
    const fadeIn = Math.min(1, sceneElapsedSec / 0.65);
    const layerAlpha = fadeIn * exitAlpha;
    if (spec.ambientDarkVignette) {
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        Math.min(width, height) * 0.24,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
      );
      vig.addColorStop(0, "rgba(2, 6, 23, 0)");
      vig.addColorStop(1, `rgba(2, 6, 23, ${(0.34 * layerAlpha).toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);
    }
    if (spec.ambientParticles) {
      const count = 16;
      for (let i = 0; i < count; i += 1) {
        const seed = (i + 1) * 17.13 + sceneIndex * 11.7;
        const baseX = ((Math.sin(seed * 1.9) + 1) / 2) * width * 0.9 + width * 0.05;
        const speed = 10 + (i % 4) * 5;
        const driftX = Math.sin(totalElapsedSec * 0.45 + seed) * 18;
        const x = (baseX + driftX + width) % width;
        const y =
          height * 0.85 -
          (((totalElapsedSec * speed + ((Math.cos(seed) + 1) / 2) * height * 0.8) %
            (height * 0.9)) -
            20);
        const r = (isPortrait ? 3.2 : 4.2) + (i % 3) * 2.2;
        const pulse = 0.14 + 0.12 * Math.sin(totalElapsedSec * 1.1 + seed);
        const alpha = pulse * layerAlpha;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 3.5);
        glow.addColorStop(
          0,
          i % 2 === 0
            ? `rgba(253, 230, 138, ${alpha.toFixed(3)})`
            : `rgba(196, 181, 253, ${alpha.toFixed(3)})`,
        );
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, r * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  // Untuk hook_shock, insight_data, solution_action:
  // Tampilkan callout/badge di ZONA AMAN KIRI-ATAS (bebas dari 15% atas 9:16, bebas dari subtitle bawah, & bebas dari maskot kanan-bawah)
  const labelText = (spec.calloutText || "").trim();
  if (!labelText) {
    return;
  }

  const enterDur = spec.mood === "hook_shock" ? 0.22 : 0.34;
  const enterP = expOut(Math.max(0, Math.min(1, (sceneElapsedSec - 0.06) / enterDur)));
  const alpha = enterP * exitAlpha;
  if (alpha <= 0.02) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = alpha;

  const fontSize = isPortrait ? 19 : 22;
  ctx.font = `800 ${fontSize}px "Montserrat", "Inter", system-ui, sans-serif`;
  const maxCardW = isPortrait ? width * 0.62 : width * 0.38;
  const iconBoxW = isPortrait ? 30 : 34;
  const padX = isPortrait ? 14 : 16;
  const padY = isPortrait ? 10 : 12;
  const rawTextW = ctx.measureText(labelText.toUpperCase()).width;
  const textW = Math.min(rawTextW, maxCardW - iconBoxW - padX * 2 - 10);
  const cardW = Math.min(maxCardW, iconBoxW + textW + padX * 2 + 12);
  const cardH = fontSize + padY * 2 + (spec.animatedUnderline ? 7 : 2);

  // Koordinat Safe Zone Kiri-Atas
  const x = isPortrait ? width * 0.055 : width * 0.038;
  const baseY = isPortrait ? height * 0.165 : height * 0.055;
  const slideOffsetY = (1 - enterP) * (spec.mood === "hook_shock" ? -10 : 14);
  const y = baseY + slideOffsetY;
  const scale =
    spec.mood === "hook_shock"
      ? 0.9 + enterP * 0.1 + Math.sin(enterP * Math.PI) * 0.05
      : 0.95 + enterP * 0.05;

  ctx.translate(x + cardW / 2, y + cardH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cardW / 2, -cardH / 2);

  // Kartu latar gelap semi-transparan kontras tinggi
  ctx.fillStyle = "rgba(8, 13, 24, 0.84)";
  ctx.shadowColor = "rgba(2, 6, 23, 0.55)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  drawRoundedRect(ctx, 0, 0, cardW, cardH, 12);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Border gradasi sesuai warna mood
  const borderGrad = ctx.createLinearGradient(0, 0, cardW, cardH);
  borderGrad.addColorStop(0, spec.accentPrimary);
  borderGrad.addColorStop(1, spec.accentSecondary);
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 0, 0, cardW, cardH, 12);
  ctx.stroke();

  // Badge Ikon Aksen (kiri)
  const iconCx = padX + iconBoxW * 0.42;
  const iconCy = cardH / 2;
  const iconR = iconBoxW * 0.4;

  if (spec.accentIcon === "warning_exclamation") {
    // Segitiga warning kuning-merah + tanda seru
    const warnGrad = ctx.createLinearGradient(
      iconCx,
      iconCy - iconR,
      iconCx,
      iconCy + iconR,
    );
    warnGrad.addColorStop(0, spec.accentPrimary);
    warnGrad.addColorStop(1, spec.accentSecondary);
    ctx.fillStyle = warnGrad;
    ctx.beginPath();
    ctx.moveTo(iconCx, iconCy - iconR);
    ctx.lineTo(iconCx + iconR, iconCy + iconR * 0.85);
    ctx.lineTo(iconCx - iconR, iconCy + iconR * 0.85);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#090C12";
    ctx.font = `900 ${Math.round(fontSize * 0.78)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", iconCx, iconCy + 2);
  } else if (spec.accentIcon === "insight_spark") {
    // Lingkaran cyan-biru + ikon grafik/spark
    ctx.fillStyle = "rgba(0, 229, 255, 0.2)";
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, iconR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = spec.accentPrimary;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(iconCx - iconR * 0.45, iconCy + iconR * 0.28);
    ctx.lineTo(iconCx - iconR * 0.1, iconCy - iconR * 0.12);
    ctx.lineTo(iconCx + iconR * 0.16, iconCy + iconR * 0.08);
    ctx.lineTo(iconCx + iconR * 0.48, iconCy - iconR * 0.36);
    ctx.stroke();
  } else if (spec.accentIcon === "check_arrow_up") {
    // Lingkaran hijau-teal + ceklis / panah naik
    ctx.fillStyle = "rgba(20, 184, 166, 0.24)";
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, iconR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = spec.accentPrimary;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(iconCx - iconR * 0.42, iconCy + iconR * 0.04);
    ctx.lineTo(iconCx - iconR * 0.1, iconCy + iconR * 0.36);
    ctx.lineTo(iconCx + iconR * 0.46, iconCy - iconR * 0.34);
    ctx.stroke();
  }

  const textX = padX + iconBoxW + 6;
  const textY = cardH / 2 - (spec.animatedUnderline ? 2 : 0);

  // Highlight Stabilo untuk solution_action
  if (spec.highlighterMark) {
    const hlProgress = expOut(
      Math.max(0, Math.min(1, (sceneElapsedSec - 0.16) / 0.38)),
    );
    ctx.fillStyle = "rgba(20, 184, 166, 0.28)";
    drawRoundedRect(
      ctx,
      textX - 4,
      textY - fontSize * 0.56,
      (textW + 8) * hlProgress,
      fontSize * 1.12,
      5,
    );
    ctx.fill();
  }

  // Teks Kata Kunci
  ctx.font = `800 ${fontSize}px "Montserrat", "Inter", system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle =
    spec.mood === "hook_shock" ? "#FEF08A" : "#FFFFFF";
  ctx.fillText(labelText.toUpperCase(), textX, textY, textW);

  // Animated Underline untuk insight_data
  if (spec.animatedUnderline) {
    const lineProgress = expOut(
      Math.max(0, Math.min(1, (sceneElapsedSec - 0.18) / 0.42)),
    );
    const lineY = textY + fontSize * 0.62;
    const lineGrad = ctx.createLinearGradient(textX, lineY, textX + textW, lineY);
    lineGrad.addColorStop(0, spec.accentPrimary);
    lineGrad.addColorStop(1, spec.accentSecondary);
    ctx.fillStyle = lineGrad;
    drawRoundedRect(ctx, textX, lineY, Math.max(4, textW * lineProgress), 3.2, 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Vignette radial sinematik halus di tepi frame agar fokus mata tertuju ke subjek tengah & subtitle.
 */
function drawCinematicVignette(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const minDim = Math.min(width, height);
  const maxDim = Math.max(width, height);
  ctx.save();
  const radial = ctx.createRadialGradient(
    width * 0.5,
    height * 0.46,
    minDim * 0.26,
    width * 0.5,
    height * 0.5,
    maxDim * 0.76,
  );
  radial.addColorStop(0, "rgba(2, 6, 23, 0)");
  radial.addColorStop(0.58, "rgba(2, 6, 23, 0.14)");
  radial.addColorStop(0.84, "rgba(2, 6, 23, 0.34)");
  radial.addColorStop(1, "rgba(2, 6, 23, 0.58)");
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}


/**
 * Merender layer Motion Graphics kontekstual berdasarkan `scene_mood` & `energy_level`
 * dengan kepatuhan ketat Safe Zone (kiri-atas aman: bebas tabrakan dengan maskot ALBET STUDIO di kanan-bawah
 * maupun subtitle di zona bawah, dan bebas pop-up mendadak pada `story_emotional`).
 */
function drawMoodMotionGraphicsLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: MoodMotionGraphicsSpec | undefined,
  sceneElapsedSec: number,
  sceneDurationSec: number,
  totalElapsedSec: number,
  sceneIndex: number,
  isPortrait: boolean,
): void {
  if (!spec) {
    return;
  }

  const expOut = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
  const remaining = Math.max(0, sceneDurationSec - sceneElapsedSec);
  const exitAlpha =
    sceneDurationSec > 1.0 && remaining < 0.28
      ? Math.max(0, remaining / 0.28)
      : 1;

  // 1. Story / Emosional: Ambient Motion Layer (partikel cahaya melayang pelan + vignette gelap), hindari pop-up mendadak
  if (spec.calloutStyle === "ambient_motion_layer") {
    ctx.save();
    const fadeIn = Math.min(1, sceneElapsedSec / 0.65);
    const layerAlpha = fadeIn * exitAlpha;
    if (spec.ambientDarkVignette) {
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        Math.min(width, height) * 0.24,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
      );
      vig.addColorStop(0, "rgba(2, 6, 23, 0)");
      vig.addColorStop(1, `rgba(2, 6, 23, ${(0.34 * layerAlpha).toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);
    }
    if (spec.ambientParticles) {
      const count = 16;
      for (let i = 0; i < count; i += 1) {
        const seed = (i + 1) * 17.13 + sceneIndex * 11.7;
        const baseX = ((Math.sin(seed * 1.9) + 1) / 2) * width * 0.9 + width * 0.05;
        const speed = 10 + (i % 4) * 5;
        const driftX = Math.sin(totalElapsedSec * 0.45 + seed) * 18;
        const x = (baseX + driftX + width) % width;
        const y =
          height * 0.85 -
          (((totalElapsedSec * speed + ((Math.cos(seed) + 1) / 2) * height * 0.8) %
            (height * 0.9)) -
            20);
        const r = (isPortrait ? 3.2 : 4.2) + (i % 3) * 2.2;
        const pulse = 0.14 + 0.12 * Math.sin(totalElapsedSec * 1.1 + seed);
        const alpha = pulse * layerAlpha;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 3.5);
        glow.addColorStop(
          0,
          i % 2 === 0
            ? `rgba(253, 230, 138, ${alpha.toFixed(3)})`
            : `rgba(196, 181, 253, ${alpha.toFixed(3)})`,
        );
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, r * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  // Untuk hook_shock, insight_data, solution_action:
  // Tampilkan callout/badge di ZONA AMAN KIRI-ATAS (bebas dari 15% atas 9:16, bebas dari subtitle bawah, & bebas dari maskot kanan-bawah)
  const labelText = (spec.calloutText || "").trim();
  if (!labelText) {
    return;
  }

  const enterDur = spec.mood === "hook_shock" ? 0.22 : 0.34;
  const enterP = expOut(Math.max(0, Math.min(1, (sceneElapsedSec - 0.06) / enterDur)));
  const alpha = enterP * exitAlpha;
  if (alpha <= 0.02) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = alpha;

  const fontSize = isPortrait ? 19 : 22;
  ctx.font = `800 ${fontSize}px "Montserrat", "Inter", system-ui, sans-serif`;
  const maxCardW = isPortrait ? width * 0.62 : width * 0.38;
  const iconBoxW = isPortrait ? 30 : 34;
  const padX = isPortrait ? 14 : 16;
  const padY = isPortrait ? 10 : 12;
  const rawTextW = ctx.measureText(labelText.toUpperCase()).width;
  const textW = Math.min(rawTextW, maxCardW - iconBoxW - padX * 2 - 10);
  const cardW = Math.min(maxCardW, iconBoxW + textW + padX * 2 + 12);
  const cardH = fontSize + padY * 2 + (spec.animatedUnderline ? 7 : 2);

  // Koordinat Safe Zone Kiri-Atas
  const x = isPortrait ? width * 0.055 : width * 0.038;
  const baseY = isPortrait ? height * 0.165 : height * 0.055;
  const slideOffsetY = (1 - enterP) * (spec.mood === "hook_shock" ? -10 : 14);
  const y = baseY + slideOffsetY;
  const scale =
    spec.mood === "hook_shock"
      ? 0.9 + enterP * 0.1 + Math.sin(enterP * Math.PI) * 0.05
      : 0.95 + enterP * 0.05;

  ctx.translate(x + cardW / 2, y + cardH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cardW / 2, -cardH / 2);

  // Kartu latar gelap semi-transparan kontras tinggi
  ctx.fillStyle = "rgba(8, 13, 24, 0.84)";
  ctx.shadowColor = "rgba(2, 6, 23, 0.55)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  drawRoundedRect(ctx, 0, 0, cardW, cardH, 12);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Border gradasi sesuai warna mood
  const borderGrad = ctx.createLinearGradient(0, 0, cardW, cardH);
  borderGrad.addColorStop(0, spec.accentPrimary);
  borderGrad.addColorStop(1, spec.accentSecondary);
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 0, 0, cardW, cardH, 12);
  ctx.stroke();

  // Badge Ikon Aksen (kiri)
  const iconCx = padX + iconBoxW * 0.42;
  const iconCy = cardH / 2;
  const iconR = iconBoxW * 0.4;

  if (spec.accentIcon === "warning_exclamation") {
    // Segitiga warning kuning-merah + tanda seru
    const warnGrad = ctx.createLinearGradient(
      iconCx,
      iconCy - iconR,
      iconCx,
      iconCy + iconR,
    );
    warnGrad.addColorStop(0, spec.accentPrimary);
    warnGrad.addColorStop(1, spec.accentSecondary);
    ctx.fillStyle = warnGrad;
    ctx.beginPath();
    ctx.moveTo(iconCx, iconCy - iconR);
    ctx.lineTo(iconCx + iconR, iconCy + iconR * 0.85);
    ctx.lineTo(iconCx - iconR, iconCy + iconR * 0.85);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#090C12";
    ctx.font = `900 ${Math.round(fontSize * 0.78)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", iconCx, iconCy + 2);
  } else if (spec.accentIcon === "insight_spark") {
    // Lingkaran cyan-biru + ikon grafik/spark
    ctx.fillStyle = "rgba(0, 229, 255, 0.2)";
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, iconR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = spec.accentPrimary;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(iconCx - iconR * 0.45, iconCy + iconR * 0.28);
    ctx.lineTo(iconCx - iconR * 0.1, iconCy - iconR * 0.12);
    ctx.lineTo(iconCx + iconR * 0.16, iconCy + iconR * 0.08);
    ctx.lineTo(iconCx + iconR * 0.48, iconCy - iconR * 0.36);
    ctx.stroke();
  } else if (spec.accentIcon === "check_arrow_up") {
    // Lingkaran hijau-teal + ceklis / panah naik
    ctx.fillStyle = "rgba(20, 184, 166, 0.24)";
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, iconR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = spec.accentPrimary;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(iconCx - iconR * 0.42, iconCy + iconR * 0.04);
    ctx.lineTo(iconCx - iconR * 0.1, iconCy + iconR * 0.36);
    ctx.lineTo(iconCx + iconR * 0.46, iconCy - iconR * 0.34);
    ctx.stroke();
  }

  const textX = padX + iconBoxW + 6;
  const textY = cardH / 2 - (spec.animatedUnderline ? 2 : 0);

  // Highlight Stabilo untuk solution_action
  if (spec.highlighterMark) {
    const hlProgress = expOut(
      Math.max(0, Math.min(1, (sceneElapsedSec - 0.16) / 0.38)),
    );
    ctx.fillStyle = "rgba(20, 184, 166, 0.28)";
    drawRoundedRect(
      ctx,
      textX - 4,
      textY - fontSize * 0.56,
      (textW + 8) * hlProgress,
      fontSize * 1.12,
      5,
    );
    ctx.fill();
  }

  // Teks Kata Kunci
  ctx.font = `800 ${fontSize}px "Montserrat", "Inter", system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle =
    spec.mood === "hook_shock" ? "#FEF08A" : "#FFFFFF";
  ctx.fillText(labelText.toUpperCase(), textX, textY, textW);

  // Animated Underline untuk insight_data
  if (spec.animatedUnderline) {
    const lineProgress = expOut(
      Math.max(0, Math.min(1, (sceneElapsedSec - 0.18) / 0.42)),
    );
    const lineY = textY + fontSize * 0.62;
    const lineGrad = ctx.createLinearGradient(textX, lineY, textX + textW, lineY);
    lineGrad.addColorStop(0, spec.accentPrimary);
    lineGrad.addColorStop(1, spec.accentSecondary);
    ctx.fillStyle = lineGrad;
    drawRoundedRect(ctx, textX, lineY, Math.max(4, textW * lineProgress), 3.2, 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawMotionOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  overlay: MotionOverlayPreset,
  sceneIndex: number,
  sceneElapsedSec: number,
  totalElapsedSec: number,
  accentColor: string,
): void {
  if (overlay === "none") {
    return;
  }

  ctx.save();

  if (overlay === "floating-particles") {
    const particleCount = 24;
    for (let i = 0; i < particleCount; i += 1) {
      const seed = (i + 1) * 19.37 + sceneIndex * 7.13;
      const baseX = ((Math.sin(seed * 1.7) + 1) / 2) * width;
      const speed = 22 + (i % 5) * 12;
      const driftX = Math.sin(totalElapsedSec * 0.9 + seed) * 26;
      const x = (baseX + driftX + width) % width;
      const y =
        height -
        (((totalElapsedSec * speed + ((Math.cos(seed) + 1) / 2) * height) %
          (height + 80)) -
          40);
      const radius = 2.5 + (i % 4) * 2.2;
      const alpha = 0.22 + 0.26 * Math.sin(totalElapsedSec * 2 + seed) * 0.5 + 0.14;

      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius * 3.2);
      grad.addColorStop(
        0,
        i % 2 === 0
          ? `rgba(34, 211, 238, ${alpha.toFixed(2)})`
          : `rgba(232, 121, 249, ${alpha.toFixed(2)})`,
      );
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (overlay === "tech-grid") {
    const step = Math.round(Math.min(width, height) / 11);
    const offset = (totalElapsedSec * 24) % step;
    ctx.strokeStyle = "rgba(34, 211, 238, 0.16)";
    ctx.lineWidth = 1;
    for (let x = offset; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = offset; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    // Scanning neon laser bar
    const scanY = ((totalElapsedSec * 0.32) % 1) * height;
    const scanGrad = ctx.createLinearGradient(0, scanY - 36, 0, scanY + 36);
    scanGrad.addColorStop(0, "rgba(34, 211, 238, 0)");
    scanGrad.addColorStop(0.5, "rgba(34, 211, 238, 0.28)");
    scanGrad.addColorStop(1, "rgba(34, 211, 238, 0)");
    ctx.fillStyle = scanGrad;
    ctx.fillRect(0, scanY - 36, width, 72);
  } else if (overlay === "audio-wave") {
    const barCount = 26;
    const waveWidth = width * 0.74;
    const startX = (width - waveWidth) / 2;
    const baseY = height * 0.64;
    const gap = 8;
    const barW = Math.max(4, (waveWidth - gap * (barCount - 1)) / barCount);

    for (let i = 0; i < barCount; i += 1) {
      const centerFactor =
        1 - Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
      const wave =
        0.35 +
        0.65 *
          Math.abs(
            Math.sin(sceneElapsedSec * 5.2 + i * 0.55) *
              Math.cos(sceneElapsedSec * 2.1 - i * 0.32),
          );
      const barH = Math.max(10, (16 + centerFactor * 56) * wave);
      const x = startX + i * (barW + gap);
      const y = baseY - barH / 2;

      const grad = ctx.createLinearGradient(x, y, x, y + barH);
      grad.addColorStop(0, "rgba(34, 211, 238, 0.72)");
      grad.addColorStop(1, "rgba(232, 121, 249, 0.62)");
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, x, y, barW, barH, barW / 2);
      ctx.fill();
    }
  } else if (overlay === "spotlight-glow") {
    const sweepX = width * (0.5 + Math.sin(totalElapsedSec * 1.1 + sceneIndex) * 0.26);
    const sweepY = height * (0.28 + Math.cos(totalElapsedSec * 0.8) * 0.08);
    const spot = ctx.createRadialGradient(
      sweepX,
      sweepY,
      10,
      sweepX,
      sweepY,
      Math.max(width, height) * 0.52,
    );
    spot.addColorStop(0, "rgba(232, 121, 249, 0.26)");
    spot.addColorStop(0.45, "rgba(34, 211, 238, 0.14)");
    spot.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, width, height);

    // Subtle corner accent glow
    const accentGlow = ctx.createRadialGradient(
      width * 0.5,
      height * 0.34,
      0,
      width * 0.5,
      height * 0.34,
      width * 0.42,
    );
    accentGlow.addColorStop(0, `${accentColor}22`);
    accentGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = accentGlow;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

/**
 * Merender layer Motion Graphics kontekstual berdasarkan `scene_mood` & `energy_level`
 * dengan kepatuhan ketat Safe Zone (kiri-atas aman: bebas tabrakan dengan maskot ALBET STUDIO di kanan-bawah
 * maupun subtitle di zona bawah, dan bebas pop-up mendadak pada `story_emotional`).
 */
function drawMoodMotionGraphicsLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: MoodMotionGraphicsSpec | undefined,
  sceneElapsedSec: number,
  sceneDurationSec: number,
  totalElapsedSec: number,
  sceneIndex: number,
  isPortrait: boolean,
): void {
  if (!spec) {
    return;
  }

  const expOut = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
  const remaining = Math.max(0, sceneDurationSec - sceneElapsedSec);
  const exitAlpha =
    sceneDurationSec > 1.0 && remaining < 0.28
      ? Math.max(0, remaining / 0.28)
      : 1;

  // 1. Story / Emosional: Ambient Motion Layer (partikel cahaya melayang pelan + vignette gelap), hindari pop-up mendadak
  if (spec.calloutStyle === "ambient_motion_layer") {
    ctx.save();
    const fadeIn = Math.min(1, sceneElapsedSec / 0.65);
    const layerAlpha = fadeIn * exitAlpha;
    if (spec.ambientDarkVignette) {
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        Math.min(width, height) * 0.24,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
      );
      vig.addColorStop(0, "rgba(2, 6, 23, 0)");
      vig.addColorStop(1, `rgba(2, 6, 23, ${(0.34 * layerAlpha).toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);
    }
    if (spec.ambientParticles) {
      const count = 16;
      for (let i = 0; i < count; i += 1) {
        const seed = (i + 1) * 17.13 + sceneIndex * 11.7;
        const baseX = ((Math.sin(seed * 1.9) + 1) / 2) * width * 0.9 + width * 0.05;
        const speed = 10 + (i % 4) * 5;
        const driftX = Math.sin(totalElapsedSec * 0.45 + seed) * 18;
        const x = (baseX + driftX + width) % width;
        const y =
          height * 0.85 -
          (((totalElapsedSec * speed + ((Math.cos(seed) + 1) / 2) * height * 0.8) %
            (height * 0.9)) -
            20);
        const r = (isPortrait ? 3.2 : 4.2) + (i % 3) * 2.2;
        const pulse = 0.14 + 0.12 * Math.sin(totalElapsedSec * 1.1 + seed);
        const alpha = pulse * layerAlpha;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 3.5);
        glow.addColorStop(
          0,
          i % 2 === 0
            ? `rgba(253, 230, 138, ${alpha.toFixed(3)})`
            : `rgba(196, 181, 253, ${alpha.toFixed(3)})`,
        );
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, r * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  // Untuk hook_shock, insight_data, solution_action:
  // Tampilkan callout/badge di ZONA AMAN KIRI-ATAS (bebas dari 15% atas 9:16, bebas dari subtitle bawah, & bebas dari maskot kanan-bawah)
  const labelText = (spec.calloutText || "").trim();
  if (!labelText) {
    return;
  }

  const enterDur = spec.mood === "hook_shock" ? 0.22 : 0.34;
  const enterP = expOut(Math.max(0, Math.min(1, (sceneElapsedSec - 0.06) / enterDur)));
  const alpha = enterP * exitAlpha;
  if (alpha <= 0.02) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = alpha;

  const fontSize = isPortrait ? 19 : 22;
  ctx.font = `800 ${fontSize}px "Montserrat", "Inter", system-ui, sans-serif`;
  const maxCardW = isPortrait ? width * 0.62 : width * 0.38;
  const iconBoxW = isPortrait ? 30 : 34;
  const padX = isPortrait ? 14 : 16;
  const padY = isPortrait ? 10 : 12;
  const rawTextW = ctx.measureText(labelText.toUpperCase()).width;
  const textW = Math.min(rawTextW, maxCardW - iconBoxW - padX * 2 - 10);
  const cardW = Math.min(maxCardW, iconBoxW + textW + padX * 2 + 12);
  const cardH = fontSize + padY * 2 + (spec.animatedUnderline ? 7 : 2);

  // Koordinat Safe Zone Kiri-Atas
  const x = isPortrait ? width * 0.055 : width * 0.038;
  const baseY = isPortrait ? height * 0.165 : height * 0.055;
  const slideOffsetY = (1 - enterP) * (spec.mood === "hook_shock" ? -10 : 14);
  const y = baseY + slideOffsetY;
  const scale =
    spec.mood === "hook_shock"
      ? 0.9 + enterP * 0.1 + Math.sin(enterP * Math.PI) * 0.05
      : 0.95 + enterP * 0.05;

  ctx.translate(x + cardW / 2, y + cardH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cardW / 2, -cardH / 2);

  // Kartu latar gelap semi-transparan kontras tinggi
  ctx.fillStyle = "rgba(8, 13, 24, 0.84)";
  ctx.shadowColor = "rgba(2, 6, 23, 0.55)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  drawRoundedRect(ctx, 0, 0, cardW, cardH, 12);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Border gradasi sesuai warna mood
  const borderGrad = ctx.createLinearGradient(0, 0, cardW, cardH);
  borderGrad.addColorStop(0, spec.accentPrimary);
  borderGrad.addColorStop(1, spec.accentSecondary);
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 0, 0, cardW, cardH, 12);
  ctx.stroke();

  // Badge Ikon Aksen (kiri)
  const iconCx = padX + iconBoxW * 0.42;
  const iconCy = cardH / 2;
  const iconR = iconBoxW * 0.4;

  if (spec.accentIcon === "warning_exclamation") {
    // Segitiga warning kuning-merah + tanda seru
    const warnGrad = ctx.createLinearGradient(
      iconCx,
      iconCy - iconR,
      iconCx,
      iconCy + iconR,
    );
    warnGrad.addColorStop(0, spec.accentPrimary);
    warnGrad.addColorStop(1, spec.accentSecondary);
    ctx.fillStyle = warnGrad;
    ctx.beginPath();
    ctx.moveTo(iconCx, iconCy - iconR);
    ctx.lineTo(iconCx + iconR, iconCy + iconR * 0.85);
    ctx.lineTo(iconCx - iconR, iconCy + iconR * 0.85);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#090C12";
    ctx.font = `900 ${Math.round(fontSize * 0.78)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", iconCx, iconCy + 2);
  } else if (spec.accentIcon === "insight_spark") {
    // Lingkaran cyan-biru + ikon grafik/spark
    ctx.fillStyle = "rgba(0, 229, 255, 0.2)";
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, iconR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = spec.accentPrimary;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(iconCx - iconR * 0.45, iconCy + iconR * 0.28);
    ctx.lineTo(iconCx - iconR * 0.1, iconCy - iconR * 0.12);
    ctx.lineTo(iconCx + iconR * 0.16, iconCy + iconR * 0.08);
    ctx.lineTo(iconCx + iconR * 0.48, iconCy - iconR * 0.36);
    ctx.stroke();
  } else if (spec.accentIcon === "check_arrow_up") {
    // Lingkaran hijau-teal + ceklis / panah naik
    ctx.fillStyle = "rgba(20, 184, 166, 0.24)";
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, iconR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = spec.accentPrimary;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(iconCx - iconR * 0.42, iconCy + iconR * 0.04);
    ctx.lineTo(iconCx - iconR * 0.1, iconCy + iconR * 0.36);
    ctx.lineTo(iconCx + iconR * 0.46, iconCy - iconR * 0.34);
    ctx.stroke();
  }

  const textX = padX + iconBoxW + 6;
  const textY = cardH / 2 - (spec.animatedUnderline ? 2 : 0);

  // Highlight Stabilo untuk solution_action
  if (spec.highlighterMark) {
    const hlProgress = expOut(
      Math.max(0, Math.min(1, (sceneElapsedSec - 0.16) / 0.38)),
    );
    ctx.fillStyle = "rgba(20, 184, 166, 0.28)";
    drawRoundedRect(
      ctx,
      textX - 4,
      textY - fontSize * 0.56,
      (textW + 8) * hlProgress,
      fontSize * 1.12,
      5,
    );
    ctx.fill();
  }

  // Teks Kata Kunci
  ctx.font = `800 ${fontSize}px "Montserrat", "Inter", system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle =
    spec.mood === "hook_shock" ? "#FEF08A" : "#FFFFFF";
  ctx.fillText(labelText.toUpperCase(), textX, textY, textW);

  // Animated Underline untuk insight_data
  if (spec.animatedUnderline) {
    const lineProgress = expOut(
      Math.max(0, Math.min(1, (sceneElapsedSec - 0.18) / 0.42)),
    );
    const lineY = textY + fontSize * 0.62;
    const lineGrad = ctx.createLinearGradient(textX, lineY, textX + textW, lineY);
    lineGrad.addColorStop(0, spec.accentPrimary);
    lineGrad.addColorStop(1, spec.accentSecondary);
    ctx.fillStyle = lineGrad;
    drawRoundedRect(ctx, textX, lineY, Math.max(4, textW * lineProgress), 3.2, 2);
    ctx.fill();
  }

  ctx.restore();
}

function computeTextEntranceState(
  textAnimation: TextAnimationPreset,
  sceneElapsedSec: number,
  sceneDurationSec = 6,
): {
  alpha: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  glitchStrength: number;
  accentProgress: number;
} {
  // Exponential ease-out (standar koreografi visual-director) + fade-out lembut 0.24d di akhir scene
  const expOut = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
  const remaining = Math.max(0, sceneDurationSec - sceneElapsedSec);
  const exitAlpha =
    sceneDurationSec > 1.2 && remaining < 0.24
      ? Math.max(0, remaining / 0.24)
      : 1;
  // Stagger 85ms untuk garis aksen di bawah headline
  const accentProgress = expOut(
    Math.max(0, Math.min(1, (sceneElapsedSec - 0.085) / 0.42)),
  );

  switch (textAnimation) {
    case "pop-bounce": {
      const t = Math.min(1, Math.max(0, sceneElapsedSec) / 0.48);
      // Overshoot halus 1.04x lalu menetap mulus di 1.0
      const scale =
        t < 0.58
          ? 0.86 + expOut(t / 0.58) * 0.18
          : 1.04 - smootherstep((t - 0.58) / 0.42) * 0.04;
      return {
        alpha: Math.min(1, t * 2.6) * exitAlpha,
        scale,
        offsetX: 0,
        offsetY: (1 - expOut(t)) * 16,
        glitchStrength: 0,
        accentProgress,
      };
    }
    case "slide-up": {
      const t = Math.min(1, Math.max(0, sceneElapsedSec) / 0.46);
      const eased = expOut(t);
      return {
        alpha: Math.min(1, t * 2.2) * exitAlpha,
        scale: 0.985 + eased * 0.015,
        offsetX: 0,
        offsetY: (1 - eased) * 28,
        glitchStrength: 0,
        accentProgress,
      };
    }
    case "typewriter": {
      const t = Math.min(1, Math.max(0, sceneElapsedSec) / 0.22);
      return {
        alpha: expOut(t) * exitAlpha,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        glitchStrength: 0,
        accentProgress,
      };
    }
    case "glitch-in": {
      const t = Math.min(1, Math.max(0, sceneElapsedSec) / 0.4);
      const strength = t < 1 ? Math.pow(1 - t, 1.4) : 0;
      const jitterX =
        strength > 0 ? Math.sin(sceneElapsedSec * 72) * 7 * strength : 0;
      return {
        alpha: Math.min(1, 0.4 + t * 0.85) * exitAlpha,
        scale: 1 + strength * 0.015,
        offsetX: jitterX,
        offsetY: 0,
        glitchStrength: strength,
        accentProgress,
      };
    }
    case "fade-scale": {
      const t = Math.min(1, Math.max(0, sceneElapsedSec) / 0.54);
      const eased = expOut(t);
      return {
        alpha: eased * exitAlpha,
        scale: 0.94 + eased * 0.06,
        offsetX: 0,
        offsetY: (1 - eased) * 10,
        glitchStrength: 0,
        accentProgress,
      };
    }
  }
}

function drawGradientBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  preset: SceneGradientPreset,
  sceneProgress: number,
): void {
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, preset.from);
  grad.addColorStop(0.5, preset.via);
  grad.addColorStop(1, preset.to);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Ambient moving neon orbs
  const angle = sceneProgress * Math.PI * 2;
  const orb1X = width * (0.28 + Math.cos(angle) * 0.12);
  const orb1Y = height * (0.26 + Math.sin(angle) * 0.08);
  const orb1 = ctx.createRadialGradient(
    orb1X,
    orb1Y,
    0,
    orb1X,
    orb1Y,
    Math.max(width, height) * 0.48,
  );
  orb1.addColorStop(0, preset.orbPrimary);
  orb1.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, width, height);

  const orb2X = width * (0.74 - Math.cos(angle) * 0.1);
  const orb2Y = height * (0.72 - Math.sin(angle) * 0.08);
  const orb2 = ctx.createRadialGradient(
    orb2X,
    orb2Y,
    0,
    orb2X,
    orb2Y,
    Math.max(width, height) * 0.45,
  );
  orb2.addColorStop(0, preset.orbSecondary);
  orb2.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, width, height);

  // Subtle dark-neon grid
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.045)";
  ctx.lineWidth = 1;
  const gridStep = Math.round(Math.min(width, height) / 10);
  for (let x = gridStep; x < width; x += gridStep) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = gridStep; y < height; y += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();
}


/**
 * Merender layer Motion Graphics kontekstual berdasarkan `scene_mood` & `energy_level`
 * dengan kepatuhan ketat Safe Zone (kiri-atas aman: bebas tabrakan dengan maskot ALBET STUDIO di kanan-bawah
 * maupun subtitle di zona bawah, dan bebas pop-up mendadak pada `story_emotional`).
 */
function drawMoodMotionGraphicsLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: MoodMotionGraphicsSpec | undefined,
  sceneElapsedSec: number,
  sceneDurationSec: number,
  totalElapsedSec: number,
  sceneIndex: number,
  isPortrait: boolean,
): void {
  if (!spec) {
    return;
  }

  const expOut = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
  const remaining = Math.max(0, sceneDurationSec - sceneElapsedSec);
  const exitAlpha =
    sceneDurationSec > 1.0 && remaining < 0.28
      ? Math.max(0, remaining / 0.28)
      : 1;

  // 1. Story / Emosional: Ambient Motion Layer (partikel cahaya melayang pelan + vignette gelap), hindari pop-up mendadak
  if (spec.calloutStyle === "ambient_motion_layer") {
    ctx.save();
    const fadeIn = Math.min(1, sceneElapsedSec / 0.65);
    const layerAlpha = fadeIn * exitAlpha;
    if (spec.ambientDarkVignette) {
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        Math.min(width, height) * 0.24,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
      );
      vig.addColorStop(0, "rgba(2, 6, 23, 0)");
      vig.addColorStop(1, `rgba(2, 6, 23, ${(0.34 * layerAlpha).toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);
    }
    if (spec.ambientParticles) {
      const count = 16;
      for (let i = 0; i < count; i += 1) {
        const seed = (i + 1) * 17.13 + sceneIndex * 11.7;
        const baseX = ((Math.sin(seed * 1.9) + 1) / 2) * width * 0.9 + width * 0.05;
        const speed = 10 + (i % 4) * 5;
        const driftX = Math.sin(totalElapsedSec * 0.45 + seed) * 18;
        const x = (baseX + driftX + width) % width;
        const y =
          height * 0.85 -
          (((totalElapsedSec * speed + ((Math.cos(seed) + 1) / 2) * height * 0.8) %
            (height * 0.9)) -
            20);
        const r = (isPortrait ? 3.2 : 4.2) + (i % 3) * 2.2;
        const pulse = 0.14 + 0.12 * Math.sin(totalElapsedSec * 1.1 + seed);
        const alpha = pulse * layerAlpha;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 3.5);
        glow.addColorStop(
          0,
          i % 2 === 0
            ? `rgba(253, 230, 138, ${alpha.toFixed(3)})`
            : `rgba(196, 181, 253, ${alpha.toFixed(3)})`,
        );
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, r * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  // Untuk hook_shock, insight_data, solution_action:
  // Tampilkan callout/badge di ZONA AMAN KIRI-ATAS (bebas dari 15% atas 9:16, bebas dari subtitle bawah, & bebas dari maskot kanan-bawah)
  const labelText = (spec.calloutText || "").trim();
  if (!labelText) {
    return;
  }

  const enterDur = spec.mood === "hook_shock" ? 0.22 : 0.34;
  const enterP = expOut(Math.max(0, Math.min(1, (sceneElapsedSec - 0.06) / enterDur)));
  const alpha = enterP * exitAlpha;
  if (alpha <= 0.02) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = alpha;

  const fontSize = isPortrait ? 19 : 22;
  ctx.font = `800 ${fontSize}px "Montserrat", "Inter", system-ui, sans-serif`;
  const maxCardW = isPortrait ? width * 0.62 : width * 0.38;
  const iconBoxW = isPortrait ? 30 : 34;
  const padX = isPortrait ? 14 : 16;
  const padY = isPortrait ? 10 : 12;
  const rawTextW = ctx.measureText(labelText.toUpperCase()).width;
  const textW = Math.min(rawTextW, maxCardW - iconBoxW - padX * 2 - 10);
  const cardW = Math.min(maxCardW, iconBoxW + textW + padX * 2 + 12);
  const cardH = fontSize + padY * 2 + (spec.animatedUnderline ? 7 : 2);

  // Koordinat Safe Zone Kiri-Atas
  const x = isPortrait ? width * 0.055 : width * 0.038;
  const baseY = isPortrait ? height * 0.165 : height * 0.055;
  const slideOffsetY = (1 - enterP) * (spec.mood === "hook_shock" ? -10 : 14);
  const y = baseY + slideOffsetY;
  const scale =
    spec.mood === "hook_shock"
      ? 0.9 + enterP * 0.1 + Math.sin(enterP * Math.PI) * 0.05
      : 0.95 + enterP * 0.05;

  ctx.translate(x + cardW / 2, y + cardH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cardW / 2, -cardH / 2);

  // Kartu latar gelap semi-transparan kontras tinggi
  ctx.fillStyle = "rgba(8, 13, 24, 0.84)";
  ctx.shadowColor = "rgba(2, 6, 23, 0.55)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  drawRoundedRect(ctx, 0, 0, cardW, cardH, 12);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Border gradasi sesuai warna mood
  const borderGrad = ctx.createLinearGradient(0, 0, cardW, cardH);
  borderGrad.addColorStop(0, spec.accentPrimary);
  borderGrad.addColorStop(1, spec.accentSecondary);
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 0, 0, cardW, cardH, 12);
  ctx.stroke();

  // Badge Ikon Aksen (kiri)
  const iconCx = padX + iconBoxW * 0.42;
  const iconCy = cardH / 2;
  const iconR = iconBoxW * 0.4;

  if (spec.accentIcon === "warning_exclamation") {
    // Segitiga warning kuning-merah + tanda seru
    const warnGrad = ctx.createLinearGradient(
      iconCx,
      iconCy - iconR,
      iconCx,
      iconCy + iconR,
    );
    warnGrad.addColorStop(0, spec.accentPrimary);
    warnGrad.addColorStop(1, spec.accentSecondary);
    ctx.fillStyle = warnGrad;
    ctx.beginPath();
    ctx.moveTo(iconCx, iconCy - iconR);
    ctx.lineTo(iconCx + iconR, iconCy + iconR * 0.85);
    ctx.lineTo(iconCx - iconR, iconCy + iconR * 0.85);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#090C12";
    ctx.font = `900 ${Math.round(fontSize * 0.78)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", iconCx, iconCy + 2);
  } else if (spec.accentIcon === "insight_spark") {
    // Lingkaran cyan-biru + ikon grafik/spark
    ctx.fillStyle = "rgba(0, 229, 255, 0.2)";
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, iconR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = spec.accentPrimary;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(iconCx - iconR * 0.45, iconCy + iconR * 0.28);
    ctx.lineTo(iconCx - iconR * 0.1, iconCy - iconR * 0.12);
    ctx.lineTo(iconCx + iconR * 0.16, iconCy + iconR * 0.08);
    ctx.lineTo(iconCx + iconR * 0.48, iconCy - iconR * 0.36);
    ctx.stroke();
  } else if (spec.accentIcon === "check_arrow_up") {
    // Lingkaran hijau-teal + ceklis / panah naik
    ctx.fillStyle = "rgba(20, 184, 166, 0.24)";
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, iconR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = spec.accentPrimary;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(iconCx - iconR * 0.42, iconCy + iconR * 0.04);
    ctx.lineTo(iconCx - iconR * 0.1, iconCy + iconR * 0.36);
    ctx.lineTo(iconCx + iconR * 0.46, iconCy - iconR * 0.34);
    ctx.stroke();
  }

  const textX = padX + iconBoxW + 6;
  const textY = cardH / 2 - (spec.animatedUnderline ? 2 : 0);

  // Highlight Stabilo untuk solution_action
  if (spec.highlighterMark) {
    const hlProgress = expOut(
      Math.max(0, Math.min(1, (sceneElapsedSec - 0.16) / 0.38)),
    );
    ctx.fillStyle = "rgba(20, 184, 166, 0.28)";
    drawRoundedRect(
      ctx,
      textX - 4,
      textY - fontSize * 0.56,
      (textW + 8) * hlProgress,
      fontSize * 1.12,
      5,
    );
    ctx.fill();
  }

  // Teks Kata Kunci
  ctx.font = `800 ${fontSize}px "Montserrat", "Inter", system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle =
    spec.mood === "hook_shock" ? "#FEF08A" : "#FFFFFF";
  ctx.fillText(labelText.toUpperCase(), textX, textY, textW);

  // Animated Underline untuk insight_data
  if (spec.animatedUnderline) {
    const lineProgress = expOut(
      Math.max(0, Math.min(1, (sceneElapsedSec - 0.18) / 0.42)),
    );
    const lineY = textY + fontSize * 0.62;
    const lineGrad = ctx.createLinearGradient(textX, lineY, textX + textW, lineY);
    lineGrad.addColorStop(0, spec.accentPrimary);
    lineGrad.addColorStop(1, spec.accentSecondary);
    ctx.fillStyle = lineGrad;
    drawRoundedRect(ctx, textX, lineY, Math.max(4, textW * lineProgress), 3.2, 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Pra-render lapisan overlay statis (scrim keterbacaan + vignette + color grade + bottom scrim)
 * ke satu kanvas offscreen sekali per render sehingga per frame cukup 1x drawImage.
 */
function createStaticFrameOverlayCanvas(
  width: number,
  height: number,
  cinematic: CinematicProductionConfig,
  isBrightComic = false,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  const overlay = document.createElement("canvas");
  overlay.width = width;
  overlay.height = height;
  const octx = overlay.getContext("2d");
  if (!octx) {
    return null;
  }

  if (isBrightComic) {
    // Jaga ilustrasi AI & komik tetap cerah alami di tengah, dengan scrim tipis atas & bawah agar teks sangat nyaman dibaca
    const gentleTop = octx.createLinearGradient(0, 0, 0, height * 0.24);
    gentleTop.addColorStop(0, "rgba(4, 7, 16, 0.38)");
    gentleTop.addColorStop(0.55, "rgba(4, 7, 16, 0.12)");
    gentleTop.addColorStop(1, "rgba(4, 7, 16, 0)");
    octx.fillStyle = gentleTop;
    octx.fillRect(0, 0, width, height * 0.24);

    const gentleBottom = octx.createLinearGradient(0, height * 0.64, 0, height);
    gentleBottom.addColorStop(0, "rgba(4, 7, 16, 0)");
    gentleBottom.addColorStop(0.52, "rgba(4, 7, 16, 0.20)");
    gentleBottom.addColorStop(1, "rgba(4, 7, 16, 0.56)");
    octx.fillStyle = gentleBottom;
    octx.fillRect(0, height * 0.64, width, height * 0.36);
    return overlay;
  }

  const scrim = octx.createLinearGradient(0, 0, 0, height);
  scrim.addColorStop(0, "rgba(7, 11, 20, 0.64)");
  scrim.addColorStop(0.32, "rgba(7, 11, 20, 0.16)");
  scrim.addColorStop(0.68, "rgba(7, 11, 20, 0.34)");
  scrim.addColorStop(1, "rgba(7, 11, 20, 0.82)");
  octx.fillStyle = scrim;
  octx.fillRect(0, 0, width, height);

  drawCinematicVignette(octx, width, height);
  applyColorGradeOverlay(octx, width, height, cinematic.colorGrade);

  const editBehavior = resolveEditingStyleBehavior(
    cinematic.editingStyle,
    cinematic.visualStyle,
  );
  if (editBehavior.bottomScrimStrength > 0.05) {
    const scrimTop = height * 0.56;
    const bottomScrim = octx.createLinearGradient(0, scrimTop, 0, height);
    bottomScrim.addColorStop(0, "rgba(2, 6, 23, 0)");
    bottomScrim.addColorStop(
      0.55,
      `rgba(2, 6, 23, ${(editBehavior.bottomScrimStrength * 0.55).toFixed(2)})`,
    );
    bottomScrim.addColorStop(
      1,
      `rgba(2, 6, 23, ${editBehavior.bottomScrimStrength.toFixed(2)})`,
    );
    octx.fillStyle = bottomScrim;
    octx.fillRect(0, scrimTop, width, height - scrimTop);
  }

  return overlay;
}

function drawSceneFrame(
  ctx: CanvasRenderingContext2D,
  params: {
    scene: ScriptScene;
    animation: SceneAnimationPlan;
    sceneIndex: number;
    totalScenes: number;
    media: LoadedSceneMedia;
    mediaNext?: LoadedSceneMedia;
    mediaBlendAlpha?: number;
    sceneElapsedSec: number;
    sceneDurationSec: number;
    totalElapsedSec: number;
    totalDurationSec: number;
    aspectRatio: VideoAspectRatio;
    showSubtitles: boolean;
    cinematic: CinematicProductionConfig;
    frameIndex: number;
    tone?: WorkerBriefTone;
    mouthLevel?: number;
    voiceProgress?: number;
    staticOverlayCanvas?: HTMLCanvasElement | null;
    skipFilmGrain?: boolean;
  },
): void {
  const { width, height } = ctx.canvas;
  const {
    scene,
    animation,
    sceneIndex,
    totalScenes,
    media,
    mediaNext,
    mediaBlendAlpha = 0,
    sceneElapsedSec,
    sceneDurationSec,
    totalElapsedSec,
    totalDurationSec,
    aspectRatio,
    showSubtitles,
    cinematic,
    frameIndex,
    tone,
    mouthLevel = 0,
    voiceProgress,
    staticOverlayCanvas = null,
    skipFilmGrain = false,
  } = params;
  const isPortrait = aspectRatio === "9:16";
  const sceneProgress =
    sceneDurationSec > 0 ? Math.min(1, sceneElapsedSec / sceneDurationSec) : 0;
  // Progres bicara yang dikunci ke onset/offset audio asli untuk subtitle & poin penjelasan
  const syncedSpeechProgress =
    voiceProgress !== undefined
      ? Math.max(0, Math.min(1, voiceProgress))
      : computeVoiceSyncedProgress(sceneElapsedSec, sceneDurationSec);
  const preset = getSceneGradientPreset(
    sceneIndex,
    scene.media?.gradientPresetId,
  );
  const camera = computeCameraMotionTransform(
    animation.cameraMotion,
    sceneProgress,
    sceneElapsedSec,
  );
  const drift = computeHandheldDrift(totalElapsedSec, cinematic.handheldStrength);
  const sceneSfx = resolveSceneFoleySfx(scene, sceneIndex, totalScenes, aspectRatio);
  const hasImpactShake =
    animation.scene_mood !== "story_emotional" &&
    (Boolean(animation.moodGraphics?.cameraShake) ||
      (cinematic.chromaticImpact &&
        (sceneIndex === 0 ||
          sceneIndex === totalScenes - 1 ||
          sceneSfx === "sub_drop" ||
          sceneSfx === "heartbeat_thud" ||
          sceneSfx === "tape_stop")));
  const impactShake = computeCameraImpactShake(sceneElapsedSec, hasImpactShake);
  const patternInterruptBoost = computePatternInterruptScale(
    sceneElapsedSec,
    sceneDurationSec,
  );
  const combinedPanX = camera.panXRatio + drift.xRatio + impactShake.xRatio;
  const combinedPanY = camera.panYRatio + drift.yRatio + impactShake.yRatio;
  const combinedRotation = drift.rotationRad + impactShake.rotationRad;
  const combinedScale =
    (camera.scale + (cinematic.handheldStrength > 0 ? 0.02 : 0)) *
    patternInterruptBoost;

  // 1. Visual background: gambar media penuh langsung jika siap (hemat 1x fill gradient layar penuh/frame),
  //    dan tahan frame video valid terakhir (Hold-Last-Good-Frame) agar video Pixabay TIDAK PERNAH berkedip
  //    kembali ke latar gradien saat decoder sedang seek!
  const drawLoadedVisualSafe = (
    targetMedia: LoadedSceneMedia,
    scaleFactor: number,
    panX: number,
    panY: number,
    rotation = 0,
  ): boolean => {
    if (targetMedia.kind === "video") {
      const choice = resolveVideoRenderSourceState({
        readyState: targetMedia.element.readyState,
        seeking: targetMedia.element.seeking,
        videoWidth: targetMedia.element.videoWidth,
        videoHeight: targetMedia.element.videoHeight,
        hasCachedFrame: Boolean(
          targetMedia.hasValidFrame &&
            targetMedia.lastFrameCanvas &&
            (targetMedia.lastFrameWidth ?? 0) > 0 &&
            (targetMedia.lastFrameHeight ?? 0) > 0,
        ),
        hasFallbackImage: Boolean(
          targetMedia.fallbackImage &&
            (targetMedia.fallbackWidth ?? 0) > 0 &&
            (targetMedia.fallbackHeight ?? 0) > 0,
        ),
      });

      if (choice === "live_video") {
        // Perbarui cache frame terakhir valid sebelum digambar agar frame berikutnya aman 100%
        const captured = captureVideoFrameToCache(
          targetMedia,
          Math.ceil(width * 1.25),
          Math.ceil(height * 1.25),
        );
        try {
          if (
            captured &&
            targetMedia.lastFrameCanvas &&
            targetMedia.lastFrameWidth &&
            targetMedia.lastFrameHeight
          ) {
            drawMediaCover(
              ctx,
              targetMedia.lastFrameCanvas,
              targetMedia.lastFrameWidth,
              targetMedia.lastFrameHeight,
              width,
              height,
              Math.max(1.03, scaleFactor),
              panX,
              panY,
              rotation,
            );
            return true;
          }
          drawMediaCover(
            ctx,
            targetMedia.element,
            targetMedia.element.videoWidth,
            targetMedia.element.videoHeight,
            width,
            height,
            Math.max(1.03, scaleFactor),
            panX,
            panY,
            rotation,
          );
          return true;
        } catch {
          // Jatuh ke cached_frame / fallback_image jika live draw gagal
        }
      }

      if (
        (choice === "cached_frame" || choice === "live_video") &&
        targetMedia.hasValidFrame &&
        targetMedia.lastFrameCanvas &&
        targetMedia.lastFrameWidth &&
        targetMedia.lastFrameHeight
      ) {
        try {
          drawMediaCover(
            ctx,
            targetMedia.lastFrameCanvas,
            targetMedia.lastFrameWidth,
            targetMedia.lastFrameHeight,
            width,
            height,
            Math.max(1.03, scaleFactor),
            panX,
            panY,
            rotation,
          );
          return true;
        } catch {
          // Lanjut ke fallback_image
        }
      }

      if (
        targetMedia.fallbackImage &&
        targetMedia.fallbackWidth &&
        targetMedia.fallbackHeight
      ) {
        try {
          drawMediaCover(
            ctx,
            targetMedia.fallbackImage,
            targetMedia.fallbackWidth,
            targetMedia.fallbackHeight,
            width,
            height,
            Math.max(1.03, scaleFactor),
            panX,
            panY,
            rotation,
          );
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }

    if (targetMedia.kind === "image") {
      try {
        if (targetMedia.width > 0 && targetMedia.height > 0) {
          drawMediaCover(
            ctx,
            targetMedia.element,
            targetMedia.width,
            targetMedia.height,
            width,
            height,
            scaleFactor,
            panX,
            panY,
            rotation,
          );
          return true;
        }
      } catch {
        return false;
      }
    }
    return false;
  };

  let drewOpaqueMedia = drawLoadedVisualSafe(
    media,
    combinedScale,
    combinedPanX,
    combinedPanY,
    combinedRotation,
  );

  // Transisi crossfade halus antar-panel multi-shot (mendukung gambar MAUPUN video Pixabay!)
  if (mediaBlendAlpha > 0.01 && mediaNext && mediaNext.kind !== "gradient") {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, mediaBlendAlpha));
    const drewNext = drawLoadedVisualSafe(
      mediaNext,
      combinedScale * (1.018 - mediaBlendAlpha * 0.018),
      combinedPanX * 0.85,
      combinedPanY * 0.85,
      combinedRotation * 0.85,
    );
    ctx.restore();
    if (drewNext) {
      drewOpaqueMedia = true;
    }
  }

  if (!drewOpaqueMedia) {
    ctx.save();
    ctx.translate(
      width / 2 + combinedPanX * width,
      height / 2 + combinedPanY * height,
    );
    if (combinedRotation !== 0) {
      ctx.rotate(combinedRotation);
    }
    ctx.scale(combinedScale, combinedScale);
    ctx.translate(-width / 2, -height / 2);
    drawGradientBackground(ctx, width, height, preset, sceneProgress);
    ctx.restore();
  }

  const editBehavior = resolveEditingStyleBehavior(
    cinematic.editingStyle,
    cinematic.visualStyle,
  );

  // 2. Cinematic vignette, readability scrim, color grading & bottom scrim (1x drawImage dari cache!)
  if (staticOverlayCanvas) {
    ctx.drawImage(staticOverlayCanvas, 0, 0);
  } else {
    const scrim = ctx.createLinearGradient(0, 0, 0, height);
    scrim.addColorStop(0, "rgba(7, 11, 20, 0.64)");
    scrim.addColorStop(0.32, "rgba(7, 11, 20, 0.16)");
    scrim.addColorStop(0.68, "rgba(7, 11, 20, 0.34)");
    scrim.addColorStop(1, "rgba(7, 11, 20, 0.82)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
    drawCinematicVignette(ctx, width, height);
    applyColorGradeOverlay(ctx, width, height, cinematic.colorGrade);
    if (editBehavior.bottomScrimStrength > 0.05) {
      ctx.save();
      const scrimTop = height * 0.56;
      const bottomScrim = ctx.createLinearGradient(0, scrimTop, 0, height);
      bottomScrim.addColorStop(0, "rgba(2, 6, 23, 0)");
      bottomScrim.addColorStop(
        0.55,
        `rgba(2, 6, 23, ${(editBehavior.bottomScrimStrength * 0.55).toFixed(2)})`,
      );
      bottomScrim.addColorStop(
        1,
        `rgba(2, 6, 23, ${editBehavior.bottomScrimStrength.toFixed(2)})`,
      );
      ctx.fillStyle = bottomScrim;
      ctx.fillRect(0, scrimTop, width, height - scrimTop);
      ctx.restore();
    }
  }

  // Anamorphic light-leak singkat hanya 0.35d di awal transisi scene (hindari alokasi gradient tiap frame!)
  const introLeakAlpha = Math.max(0, 1 - sceneElapsedSec / 0.35) * 0.14;
  if (introLeakAlpha > 0.02) {
    ctx.save();
    ctx.globalAlpha = introLeakAlpha;
    ctx.fillStyle = preset.accent;
    ctx.fillRect(0, 0, width, Math.round(height * 0.12));
    ctx.restore();
  }

  const isComicMascotEditing = cinematic.editingStyle === "comic_mascot";

  // 2b. Motion Overlay dari Animator AI (sembunyikan Tech Grid / scanline / partikel di atas gambar AI / foto / video agar bersih & tajam!)
  const shouldDrawOverlay = media.kind === "gradient";
  if (shouldDrawOverlay) {
    drawMotionOverlay(
      ctx,
      width,
      height,
      animation.motionOverlay,
      sceneIndex,
      sceneElapsedSec,
      totalElapsedSec,
      preset.accent,
    );
  }

  // 2c. 35mm Organic Film Grain & Chromatic Impact Flash
  // (lewati shifting noise saat real-time MediaRecorder agar VP8 tidak bottleneck pada noise acak)
  if (!skipFilmGrain) {
    drawFilmGrain(ctx, width, height, frameIndex, cinematic.filmGrainStrength);
  }
  if (cinematic.chromaticImpact) {
    drawChromaticImpactFlash(ctx, width, height, sceneElapsedSec);
  }

  const isPaperCutoutMode = cinematic.visualStyle === "paper_cutout";
  const isStickmanLowPolyMode = cinematic.visualStyle === "stickman_3d_lowpoly";

  // 2d. Mode Visual Khusus (Paper-Cutout Gaya Gegara / Stickman 2D + 3D Low-Poly / Ilustrasi Vektor Editorial)
  if (isPaperCutoutMode) {
    const emotion = resolveSceneVoiceEmotion(scene, tone);
    drawPaperCutoutScene(ctx, {
      width,
      height,
      isPortrait,
      scene,
      sceneIndex,
      totalScenes,
      sceneProgress: syncedSpeechProgress,
      sceneElapsedSec,
      totalElapsedSec,
      mouthLevel,
      emotion,
      accentColor: preset.accent,
      hasCustomMedia: media.kind !== "gradient",
    });
  } else if (isStickmanLowPolyMode) {
    const emotion = resolveSceneVoiceEmotion(scene, tone);
    drawStickmanLowPoly3DScene(ctx, {
      width,
      height,
      isPortrait,
      scene,
      sceneIndex,
      totalScenes,
      sceneProgress: syncedSpeechProgress,
      sceneElapsedSec,
      totalElapsedSec,
      mouthLevel,
      emotion,
      accentColor: preset.accent,
      hasCustomMedia: media.kind !== "gradient",
    });
  } else if (
    cinematic.illustrationsEnabled &&
    media.kind === "gradient" &&
    cinematic.visualStyle !== "minimal_kinetic"
  ) {
    const illustrationTheme = detectSceneIllustrationTheme(
      scene,
      sceneIndex,
      totalScenes,
    );
    ctx.save();
    ctx.translate(
      combinedPanX * width * 0.42,
      combinedPanY * height * 0.42,
    );
    drawContextualSceneIllustration(ctx, {
      width,
      height,
      theme: illustrationTheme,
      sceneProgress: syncedSpeechProgress,
      sceneElapsedSec,
      accentColor: preset.accent,
      isPortrait,
      opacity: 0.9,
    });
    ctx.restore();
  }

  // 2e. Context-Aware Mood Director Motion Graphics Layer (Safe Zone kiri-atas / Ambient Layer)
  if (!isPaperCutoutMode && !isStickmanLowPolyMode) {
    drawMoodMotionGraphicsLayer(
      ctx,
      width,
      height,
      animation.moodGraphics,
      sceneElapsedSec,
      sceneDurationSec,
      totalElapsedSec,
      sceneIndex,
      isPortrait,
    );
  }

  const padX = isPortrait ? 44 : 64;

  // 3. Frame video bersih: tanpa badge scene, stiker "HOOK · 3 DETIK PERTAMA", atau HUD debug.
  //    Info scene/sumber media hanya tampil di kontrol UI di luar kanvas.
  // Teks layar selalu disaring ulang saat render (aman untuk proyek lama): tanpa awalan HOOK:/label scene, maks 5 kata.
  const displayOnScreenText = sanitizeOnScreenText(scene.onScreenText, scene.label, 5);

  // 4. Layout Visual Scene: Infographic Slide / Chapter Bumper / Notes Callout / Fullscreen Headline
  //    Pada mode Komik Maskot, pertahankan panggung ilustrasi komik bersih (fullscreen punchline) tanpa tertutup kotak infografis.
  const rawLayoutType = resolveSceneLayoutType(
    scene,
    sceneIndex,
    totalScenes,
    aspectRatio,
  );
  const layoutType =
    isComicMascotEditing ||
    cinematic.visualStyle === "ai_illustration" ||
    Boolean(scene.media?.aiStyle)
      ? "fullscreen"
      : rawLayoutType;
  const isMiddleScene = sceneIndex > 0 && sceneIndex < totalScenes - 1;
  const shouldSkipHeadline =
    isPaperCutoutMode ||
    isStickmanLowPolyMode ||
    (editBehavior.hideMiddleSceneHeadline &&
      isMiddleScene &&
      layoutType === "fullscreen");

  if (layoutType === "infographic_slide") {
    drawInfographicSlideLayer(ctx, {
      width,
      height,
      padX,
      isPortrait,
      title: displayOnScreenText || scene.label,
      points: extractInfographicPoints(scene),
      accentColor: preset.accent,
      sceneElapsedSec,
      sceneProgress: syncedSpeechProgress,
    });
  } else if (layoutType === "chapter_bumper") {
    drawChapterBumperLayer(ctx, {
      width,
      height,
      padX,
      isPortrait,
      sceneNumber: scene.sceneNumber,
      label: scene.label,
      headline: displayOnScreenText,
      accentColor: preset.accent,
      sceneElapsedSec,
    });
  } else if (layoutType === "notes_callout") {
    drawNotesCalloutLayer(ctx, {
      width,
      height,
      padX,
      isPortrait,
      label: scene.label,
      headline: displayOnScreenText,
      narration: scene.narration,
      accentColor: preset.accent,
      sceneElapsedSec,
    });
  } else if (displayOnScreenText.trim() && !shouldSkipHeadline) {
    const textAnimState = computeTextEntranceState(
      animation.textAnimation,
      sceneElapsedSec,
      sceneDurationSec,
    );
    const displayHeadline =
      animation.textAnimation === "typewriter"
        ? (() => {
            const tw = computeTypewriterText(
              displayOnScreenText,
              sceneElapsedSec,
              sceneDurationSec,
            );
            return tw.showCursor ? `${tw.visibleText}|` : tw.visibleText;
          })()
        : displayOnScreenText;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, textAnimState.alpha));
    const titleFontSize = isPortrait ? 40 : 42;
    ctx.font = `800 ${titleFontSize}px Inter, system-ui, sans-serif`;
    const maxCardW = width - padX * 2;
    const textMaxW = maxCardW - 48;
    const lines = wrapCanvasText(ctx, displayHeadline, textMaxW, 3);
    const lineHeight = Math.round(titleFontSize * 1.2);

    if (editBehavior.framelessHeadline) {
      // Gaya Editorial Bersih di zona atas aman (tidak menutupi wajah karakter di tengah layar)
      const topCenterY = isPortrait ? height * 0.175 : height * 0.125;
      ctx.translate(
        width / 2 + textAnimState.offsetX,
        topCenterY + textAnimState.offsetY,
      );
      ctx.scale(textAnimState.scale, textAnimState.scale);
      ctx.translate(-width / 2, -topCenterY);

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const startY = topCenterY - ((lines.length - 1) * lineHeight) / 2;

      lines.forEach((line, idx) => {
        const y = startY + idx * lineHeight;
        // Shadow lembut berlapis + outline tipis halus (tanpa bingkai hitam tebal kaku)
        ctx.save();
        ctx.lineJoin = "round";
        ctx.miterLimit = 2;
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = "rgba(4, 7, 16, 0.42)";
        ctx.strokeText(line, width / 2, y + 3, textMaxW);
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = "rgba(4, 7, 16, 0.72)";
        ctx.strokeText(line, width / 2, y, textMaxW);
        ctx.restore();

        ctx.fillStyle = "#ffffff";
        ctx.fillText(line, width / 2, y, textMaxW);
      });

      // Garis aksen gradasi meruncing yang meluncur masuk (staggered) di bawah headline
      const barFullW = isPortrait ? 96 : 112;
      const barW = Math.max(4, barFullW * textAnimState.accentProgress);
      const barY = startY + lines.length * lineHeight - lineHeight * 0.22;
      const barGrad = ctx.createLinearGradient(
        width / 2 - barW / 2,
        barY,
        width / 2 + barW / 2,
        barY,
      );
      barGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
      barGrad.addColorStop(0.5, preset.accent);
      barGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      drawRoundedRect(ctx, width / 2 - barW / 2, barY, barW, 3, 1.5);
      ctx.fillStyle = barGrad;
      ctx.fill();
    } else {
      const cardPaddingY = isPortrait ? 24 : 20;
      const cardH = lines.length * lineHeight + cardPaddingY * 2 + 16;
      const centerY = isPortrait ? height * 0.22 : height * 0.18;

      ctx.translate(
        width / 2 + textAnimState.offsetX,
        centerY + textAnimState.offsetY,
      );
      ctx.scale(textAnimState.scale, textAnimState.scale);
      ctx.translate(-width / 2, -centerY);

      const cardY = centerY - cardH / 2;
      drawRoundedRect(ctx, padX, cardY, maxCardW, cardH, 20);
      ctx.fillStyle = "rgba(8, 13, 24, 0.76)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      const accentW = 84 * textAnimState.accentProgress;
      const accentGrad = ctx.createLinearGradient(
        width / 2 - accentW / 2,
        cardY + 14,
        width / 2 + accentW / 2,
        cardY + 14,
      );
      accentGrad.addColorStop(0, "rgba(255,255,255,0)");
      accentGrad.addColorStop(0.5, preset.accent);
      accentGrad.addColorStop(1, "rgba(255,255,255,0)");
      drawRoundedRect(ctx, width / 2 - accentW / 2, cardY + 14, Math.max(4, accentW), 3, 1.5);
      ctx.fillStyle = accentGrad;
      ctx.fill();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      lines.forEach((line, idx) => {
        const y = cardY + cardPaddingY + 14 + lineHeight * idx + lineHeight / 2;
        ctx.fillStyle = "#ffffff";
        ctx.fillText(line, width / 2, y, textMaxW);
      });
    }
    ctx.restore();
  }

  // 5. Subtitle (Kinetic Word-by-Word / Lower-Third / Classic Pill — 100% sinkron suara & bersih!)
  if (showSubtitles && scene.narration.trim()) {
    const hasMascotOnCanvas =
      cinematic.puppetPreset !== "none" && !isPaperCutoutMode && !isStickmanLowPolyMode;
    const mascotSide: "left" | "right" | null = hasMascotOnCanvas ? "right" : null;

    if (cinematic.subtitleStyle !== "classic_pill") {
      drawKineticSubtitle(ctx, {
        width,
        height,
        padX,
        isPortrait,
        narration: scene.narration,
        sceneProgress: syncedSpeechProgress,
        style: cinematic.subtitleStyle,
        accentColor: preset.accent,
        subtitleAccentColor: cinematic.subtitleAccentColor,
        frameless: editBehavior.framelessSubtitle && !scene.media?.aiStyle,
        avoidMascotSide: mascotSide,
      });
    } else {
      const lineState = getActiveKineticSubtitleLine(
        scene.narration,
        syncedSpeechProgress,
        isPortrait ? 3 : 4,
      );
      if (lineState && lineState.words.length > 0) {
        ctx.save();
        const subFontSize = isPortrait ? 30 : 28;
        ctx.font = `700 ${subFontSize}px Inter, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const popPhase = Math.min(1, lineState.activeWordProgress * 2.8);
        const activeScale = 1 + (1 - Math.pow(1 - popPhase, 3)) * 0.055;
        const spaceW = Math.max(subFontSize * 0.28, ctx.measureText(" ").width * 1.2);
        const measuredWords = lineState.words.map((w, idx) => {
          const baseWidth = ctx.measureText(w.text).width;
          const isActive = idx === lineState.activeWordIndex;
          return {
            ...w,
            index: idx,
            width: baseWidth,
            renderWidth: isActive ? baseWidth * activeScale + 4 : baseWidth,
          };
        });
        const rowW =
          measuredWords.reduce((sum, w) => sum + w.renderWidth, 0) +
          Math.max(0, measuredWords.length - 1) * spaceW;
        const pillPadX = 28;
        const pillPadY = 14;
        const pillW = Math.min(width - padX * 1.6, rowW + pillPadX * 2);
        const pillH = Math.round(subFontSize * 1.34) + pillPadY * 2;
        const centerX = width / 2;
        const centerY = height * getSubtitleAnchorYRatio(isPortrait);
        const pillX = centerX - pillW / 2;
        const pillY = centerY - pillH / 2;

        drawRoundedRect(ctx, pillX, pillY + 5, pillW, pillH, 18);
        ctx.fillStyle = "rgba(2, 6, 23, 0.34)";
        ctx.fill();

        const pillGrad = ctx.createLinearGradient(0, pillY, 0, pillY + pillH);
        pillGrad.addColorStop(0, "rgba(12, 18, 32, 0.80)");
        pillGrad.addColorStop(1, "rgba(6, 10, 20, 0.86)");
        drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 18);
        ctx.fillStyle = pillGrad;
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        let cursorX = centerX - rowW / 2;
        for (const item of measuredWords) {
          const isActive = item.index === lineState.activeWordIndex;
          const wordCenterX = cursorX + item.renderWidth / 2;
          ctx.save();
          ctx.translate(wordCenterX, centerY);
          if (isActive) {
            ctx.scale(activeScale, activeScale);
          }
          ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
          ctx.fillText(item.text, 0, 2);
          ctx.fillStyle = isActive
            ? item.highlight === "danger"
              ? "#fb7185"
              : "#fde047"
            : "#f8fafc";
          ctx.fillText(item.text, 0, 0);
          ctx.restore();
          cursorX += item.renderWidth + spaceW;
        }
        ctx.restore();
      }
    }
  }

  // 5b. Karakter Kartun 2D Lip-Sync / Maskot Ciri Khas (hindari menumpuk puppet saat mode Paper-Cutout / Stickman 3D / aset AI stickman)
  const skipRedundantStickmanPuppet =
    isPaperCutoutMode ||
    isStickmanLowPolyMode ||
    ((scene.media?.source === "google_flow" ||
      scene.media?.source === "ai_generated") &&
      cinematic.puppetPreset === "stickman_sketch");
  if (cinematic.puppetPreset !== "none" && !skipRedundantStickmanPuppet) {
    const emotion = resolveSceneVoiceEmotion(scene, tone);
    drawProceduralPuppet(ctx, {
      preset: cinematic.puppetPreset,
      width,
      height,
      isPortrait,
      elapsedSec: totalElapsedSec,
      sceneElapsedSec,
      sceneDurationSec,
      sceneIndex,
      mouthLevel,
      emotion,
      accentColor: preset.accent,
      brandMascot: cinematic.brandMascot,
    });
  }

  // 6. Tanpa watermark/kredit di dalam frame (kredit B-Roll ditampilkan di panel UI, bukan di video).
  // Timeline bar tipis di tepi bawah default OFF (hanya tampil bila cinematic.showProgressBar === true).
  if (cinematic.showProgressBar === true) {
    ctx.save();
    const barH = 4;
    const barY = height - barH;
    ctx.fillStyle = "rgba(255, 255, 255, 0.10)";
    ctx.fillRect(0, barY, width, barH);

    const totalRatio =
      totalDurationSec > 0 ? Math.min(1, totalElapsedSec / totalDurationSec) : 0;
    const fillW = width * totalRatio;
    if (fillW > 0.5) {
      const barGrad = ctx.createLinearGradient(0, barY, Math.max(1, fillW), barY);
      barGrad.addColorStop(0, "rgba(139, 92, 246, 0.92)");
      barGrad.addColorStop(0.65, "rgba(56, 189, 248, 0.92)");
      barGrad.addColorStop(1, "rgba(165, 243, 252, 0.98)");
      ctx.fillStyle = barGrad;
      ctx.fillRect(0, barY, fillW, barH);
    }
    ctx.restore();
  }
}

function compositeSceneTransition(
  ctx: CanvasRenderingContext2D,
  fromCanvas: HTMLCanvasElement,
  toCanvas: HTMLCanvasElement,
  transition: TransitionOutPreset,
  progress: number,
): void {
  const { width, height } = ctx.canvas;
  const p = Math.max(0, Math.min(1, progress));
  // Kurva C^2 smootherstep agar transisi masuk & keluar mulus tanpa sentakan
  const eased = smootherstep(p);
  const midPeak = Math.sin(p * Math.PI);

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  if (transition === "crossfade") {
    // Soft cinematic crossfade + micro depth scale (1.0 -> 1.022 / 1.022 -> 1.0)
    const outScale = 1 + eased * 0.022;
    const outW = width * outScale;
    const outH = height * outScale;
    ctx.globalAlpha = 1 - eased * 0.85;
    ctx.drawImage(fromCanvas, (width - outW) / 2, (height - outH) / 2, outW, outH);

    const inScale = 1.022 - eased * 0.022;
    const inW = width * inScale;
    const inH = height * inScale;
    ctx.globalAlpha = eased;
    ctx.drawImage(toCanvas, (width - inW) / 2, (height - inH) / 2, inW, inH);
  } else if (transition === "zoom_punch") {
    // Fast 0.2s punch-in zoom cut (hook_shock)
    const punchOut = 1 - Math.pow(2, -10 * p);
    if (p < 0.5) {
      const s = 1 + (p / 0.5) * 0.24;
      const w = width * s;
      const h = height * s;
      ctx.drawImage(fromCanvas, (width - w) / 2, (height - h) / 2, w, h);
    } else {
      const inP = (p - 0.5) / 0.5;
      const s = 0.88 + (1 - Math.pow(2, -8 * inP)) * 0.12;
      const w = width * s;
      const h = height * s;
      ctx.drawImage(toCanvas, (width - w) / 2, (height - h) / 2, w, h);
    }
    const flashAlpha = midPeak * 0.36;
    if (flashAlpha > 0.02) {
      ctx.fillStyle = `rgba(250, 204, 21, ${(flashAlpha * (0.6 + punchOut * 0.4)).toFixed(2)})`;
      ctx.fillRect(0, 0, width, height);
    }
  } else if (transition === "micro_glitch") {
    // Fast 0.2s RGB micro-glitch cut (hook_shock)
    const baseCanvas = p < 0.5 ? fromCanvas : toCanvas;
    ctx.drawImage(baseCanvas, 0, 0, width, height);
    const sliceCount = 5;
    const sliceH = Math.ceil(height / sliceCount);
    const jitter = Math.round(midPeak * width * 0.042);
    for (let s = 0; s < sliceCount; s += 1) {
      const sy = s * sliceH;
      const dir = s % 2 === 0 ? 1 : -1;
      const dx = dir * jitter * (0.6 + ((s * 37) % 10) * 0.06);
      ctx.save();
      ctx.globalAlpha = 0.78;
      ctx.drawImage(
        p < 0.5 ? toCanvas : fromCanvas,
        0,
        sy,
        width,
        sliceH,
        dx,
        sy,
        width,
        sliceH,
      );
      ctx.restore();
    }
    if (midPeak > 0.2) {
      ctx.fillStyle = `rgba(239, 68, 68, ${(midPeak * 0.22).toFixed(2)})`;
      ctx.fillRect(0, 0, width, height);
    }
  } else if (transition === "whip_pan" || transition === "whip_pan_right") {
    // 0.35s directional whip pan with smooth ease-out curve (insight_data)
    const dir = transition === "whip_pan_right" ? -1 : 1;
    const expEase = p >= 1 ? 1 : 1 - Math.pow(2, -9 * p);
    const shiftX = expEase * width * dir;
    const trailPx = midPeak * 28 * dir;
    ctx.globalAlpha = Math.max(0.15, 1 - expEase * 0.4);
    ctx.drawImage(fromCanvas, -shiftX, 0, width, height);
    if (Math.abs(trailPx) > 2) {
      ctx.globalAlpha = midPeak * 0.26;
      ctx.drawImage(fromCanvas, -shiftX + trailPx, 0, width, height);
    }
    ctx.globalAlpha = Math.min(1, 0.78 + expEase * 0.22);
    ctx.drawImage(toCanvas, dir * width - shiftX, 0, width, height);
    if (Math.abs(trailPx) > 2) {
      ctx.globalAlpha = midPeak * 0.22;
      ctx.drawImage(toCanvas, dir * width - shiftX + trailPx, 0, width, height);
    }
  } else if (transition === "diagonal_wipe") {
    // 0.32s-0.35s crisp diagonal wipe with glowing accent seam (insight_data / solution_action)
    const expEase = p >= 1 ? 1 : 1 - Math.pow(2, -8.5 * p);
    ctx.drawImage(fromCanvas, 0, 0, width, height);
    const skew = width * 0.24;
    const edgeX = -skew + expEase * (width + skew * 2);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(edgeX + skew, 0);
    ctx.lineTo(edgeX - skew, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(toCanvas, 0, 0, width, height);
    ctx.restore();
    // Garis cahaya diagonal tipis di tepi sapuan
    if (midPeak > 0.08) {
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${(midPeak * 0.82).toFixed(2)})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(edgeX + skew, 0);
      ctx.lineTo(edgeX - skew, height);
      ctx.stroke();
      ctx.restore();
    }
  } else if (transition === "slide_up") {
    // 0.32s energetic slide-up (solution_action)
    const expEase = p >= 1 ? 1 : 1 - Math.pow(2, -9 * p);
    const shiftY = expEase * height;
    ctx.globalAlpha = Math.max(0.2, 1 - expEase * 0.45);
    ctx.drawImage(fromCanvas, 0, -shiftY * 0.35, width, height);
    ctx.globalAlpha = 1;
    ctx.drawImage(toCanvas, 0, height - shiftY, width, height);
  } else if (transition === "light_flash") {
    // 0.6s soft warm light flash dissolve (story_emotional)
    ctx.globalAlpha = 1 - eased;
    ctx.drawImage(fromCanvas, 0, 0, width, height);
    ctx.globalAlpha = eased;
    ctx.drawImage(toCanvas, 0, 0, width, height);
    const glowAlpha = Math.pow(midPeak, 1.35) * 0.48;
    if (glowAlpha > 0.015) {
      ctx.globalAlpha = 1;
      const lightGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        0,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
      );
      lightGrad.addColorStop(0, `rgba(254, 243, 199, ${glowAlpha.toFixed(3)})`);
      lightGrad.addColorStop(0.55, `rgba(253, 230, 138, ${(glowAlpha * 0.45).toFixed(3)})`);
      lightGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = lightGrad;
      ctx.fillRect(0, 0, width, height);
    }
  } else if (transition === "slide-left") {
    // Slide sinematik ultra-halus tanpa ctx.filter blur (bebas frame-drop 50-150ms):
    // gunakan directional ghost trail ringan berbasis globalAlpha + drawImage GPU-fast.
    const shiftX = eased * width;
    const trailPx = midPeak * 18;
    ctx.globalAlpha = Math.max(0.12, 1 - eased * 0.35);
    ctx.drawImage(fromCanvas, -shiftX, 0, width, height);
    if (trailPx > 1.5) {
      ctx.globalAlpha = midPeak * 0.22;
      ctx.drawImage(fromCanvas, -shiftX + trailPx, 0, width, height);
    }
    ctx.globalAlpha = Math.min(1, 0.72 + eased * 0.28);
    ctx.drawImage(toCanvas, width - shiftX, 0, width, height);
    if (trailPx > 1.5) {
      ctx.globalAlpha = midPeak * 0.2;
      ctx.drawImage(toCanvas, width - shiftX + trailPx, 0, width, height);
    }
  } else if (transition === "zoom-blur") {
    // Zoom-crossfade sinematik tanpa ctx.filter blur mahal (tetap 30fps mulus di semua perangkat)
    const outScale = 1 + eased * 0.14;
    const outW = width * outScale;
    const outH = height * outScale;
    ctx.globalAlpha = 1 - eased;
    ctx.drawImage(
      fromCanvas,
      (width - outW) / 2,
      (height - outH) / 2,
      outW,
      outH,
    );
    if (midPeak > 0.15) {
      const ghostScale = outScale + midPeak * 0.045;
      const gw = width * ghostScale;
      const gh = height * ghostScale;
      ctx.globalAlpha = (1 - eased) * midPeak * 0.26;
      ctx.drawImage(fromCanvas, (width - gw) / 2, (height - gh) / 2, gw, gh);
    }

    const inScale = 0.95 + eased * 0.05;
    const inW = width * inScale;
    const inH = height * inScale;
    ctx.globalAlpha = eased;
    ctx.drawImage(
      toCanvas,
      (width - inW) / 2,
      (height - inH) / 2,
      inW,
      inH,
    );

    // Subtle neon bloom peak at transition midpoint
    const bloomAlpha = midPeak * 0.16;
    if (bloomAlpha > 0.015) {
      ctx.globalAlpha = 1;
      const bloom = ctx.createRadialGradient(
        width / 2,
        height / 2,
        0,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.58,
      );
      bloom.addColorStop(0, `rgba(167, 139, 250, ${bloomAlpha.toFixed(2)})`);
      bloom.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, width, height);
    }
  } else if (transition === "flash-cut") {
    if (p < 0.5) {
      ctx.drawImage(fromCanvas, 0, 0, width, height);
    } else {
      ctx.drawImage(toCanvas, 0, 0, width, height);
    }
    const flashAlpha = midPeak * 0.65;
    if (flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(224, 242, 254, ${flashAlpha.toFixed(2)})`;
      ctx.fillRect(0, 0, width, height);
    }
  }

  ctx.restore();
}


/**
 * Merender layer Motion Graphics kontekstual berdasarkan `scene_mood` & `energy_level`
 * dengan kepatuhan ketat Safe Zone (kiri-atas aman: bebas tabrakan dengan maskot ALBET STUDIO di kanan-bawah
 * maupun subtitle di zona bawah, dan bebas pop-up mendadak pada `story_emotional`).
 */
function drawMoodMotionGraphicsLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: MoodMotionGraphicsSpec | undefined,
  sceneElapsedSec: number,
  sceneDurationSec: number,
  totalElapsedSec: number,
  sceneIndex: number,
  isPortrait: boolean,
): void {
  if (!spec) {
    return;
  }

  const expOut = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
  const remaining = Math.max(0, sceneDurationSec - sceneElapsedSec);
  const exitAlpha =
    sceneDurationSec > 1.0 && remaining < 0.28
      ? Math.max(0, remaining / 0.28)
      : 1;

  // 1. Story / Emosional: Ambient Motion Layer (partikel cahaya melayang pelan + vignette gelap), hindari pop-up mendadak
  if (spec.calloutStyle === "ambient_motion_layer") {
    ctx.save();
    const fadeIn = Math.min(1, sceneElapsedSec / 0.65);
    const layerAlpha = fadeIn * exitAlpha;
    if (spec.ambientDarkVignette) {
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.45,
        Math.min(width, height) * 0.24,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.72,
      );
      vig.addColorStop(0, "rgba(2, 6, 23, 0)");
      vig.addColorStop(1, `rgba(2, 6, 23, ${(0.34 * layerAlpha).toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);
    }
    if (spec.ambientParticles) {
      const count = 16;
      for (let i = 0; i < count; i += 1) {
        const seed = (i + 1) * 17.13 + sceneIndex * 11.7;
        const baseX = ((Math.sin(seed * 1.9) + 1) / 2) * width * 0.9 + width * 0.05;
        const speed = 10 + (i % 4) * 5;
        const driftX = Math.sin(totalElapsedSec * 0.45 + seed) * 18;
        const x = (baseX + driftX + width) % width;
        const y =
          height * 0.85 -
          (((totalElapsedSec * speed + ((Math.cos(seed) + 1) / 2) * height * 0.8) %
            (height * 0.9)) -
            20);
        const r = (isPortrait ? 3.2 : 4.2) + (i % 3) * 2.2;
        const pulse = 0.14 + 0.12 * Math.sin(totalElapsedSec * 1.1 + seed);
        const alpha = pulse * layerAlpha;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 3.5);
        glow.addColorStop(
          0,
          i % 2 === 0
            ? `rgba(253, 230, 138, ${alpha.toFixed(3)})`
            : `rgba(196, 181, 253, ${alpha.toFixed(3)})`,
        );
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, r * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  // Untuk hook_shock, insight_data, solution_action:
  // Tampilkan callout/badge di ZONA AMAN KIRI-ATAS (bebas dari 15% atas 9:16, bebas dari subtitle bawah, & bebas dari maskot kanan-bawah)
  const labelText = (spec.calloutText || "").trim();
  if (!labelText) {
    return;
  }

  const enterDur = spec.mood === "hook_shock" ? 0.22 : 0.34;
  const enterP = expOut(Math.max(0, Math.min(1, (sceneElapsedSec - 0.06) / enterDur)));
  const alpha = enterP * exitAlpha;
  if (alpha <= 0.02) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = alpha;

  const fontSize = isPortrait ? 19 : 22;
  ctx.font = `800 ${fontSize}px "Montserrat", "Inter", system-ui, sans-serif`;
  const maxCardW = isPortrait ? width * 0.62 : width * 0.38;
  const iconBoxW = isPortrait ? 30 : 34;
  const padX = isPortrait ? 14 : 16;
  const padY = isPortrait ? 10 : 12;
  const rawTextW = ctx.measureText(labelText.toUpperCase()).width;
  const textW = Math.min(rawTextW, maxCardW - iconBoxW - padX * 2 - 10);
  const cardW = Math.min(maxCardW, iconBoxW + textW + padX * 2 + 12);
  const cardH = fontSize + padY * 2 + (spec.animatedUnderline ? 7 : 2);

  // Koordinat Safe Zone Kiri-Atas
  const x = isPortrait ? width * 0.055 : width * 0.038;
  const baseY = isPortrait ? height * 0.165 : height * 0.055;
  const slideOffsetY = (1 - enterP) * (spec.mood === "hook_shock" ? -10 : 14);
  const y = baseY + slideOffsetY;
  const scale =
    spec.mood === "hook_shock"
      ? 0.9 + enterP * 0.1 + Math.sin(enterP * Math.PI) * 0.05
      : 0.95 + enterP * 0.05;

  ctx.translate(x + cardW / 2, y + cardH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-cardW / 2, -cardH / 2);

  // Kartu latar gelap semi-transparan kontras tinggi
  ctx.fillStyle = "rgba(8, 13, 24, 0.84)";
  ctx.shadowColor = "rgba(2, 6, 23, 0.55)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  drawRoundedRect(ctx, 0, 0, cardW, cardH, 12);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Border gradasi sesuai warna mood
  const borderGrad = ctx.createLinearGradient(0, 0, cardW, cardH);
  borderGrad.addColorStop(0, spec.accentPrimary);
  borderGrad.addColorStop(1, spec.accentSecondary);
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 0, 0, cardW, cardH, 12);
  ctx.stroke();

  // Badge Ikon Aksen (kiri)
  const iconCx = padX + iconBoxW * 0.42;
  const iconCy = cardH / 2;
  const iconR = iconBoxW * 0.4;

  if (spec.accentIcon === "warning_exclamation") {
    // Segitiga warning kuning-merah + tanda seru
    const warnGrad = ctx.createLinearGradient(
      iconCx,
      iconCy - iconR,
      iconCx,
      iconCy + iconR,
    );
    warnGrad.addColorStop(0, spec.accentPrimary);
    warnGrad.addColorStop(1, spec.accentSecondary);
    ctx.fillStyle = warnGrad;
    ctx.beginPath();
    ctx.moveTo(iconCx, iconCy - iconR);
    ctx.lineTo(iconCx + iconR, iconCy + iconR * 0.85);
    ctx.lineTo(iconCx - iconR, iconCy + iconR * 0.85);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#090C12";
    ctx.font = `900 ${Math.round(fontSize * 0.78)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", iconCx, iconCy + 2);
  } else if (spec.accentIcon === "insight_spark") {
    // Lingkaran cyan-biru + ikon grafik/spark
    ctx.fillStyle = "rgba(0, 229, 255, 0.2)";
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, iconR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = spec.accentPrimary;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(iconCx - iconR * 0.45, iconCy + iconR * 0.28);
    ctx.lineTo(iconCx - iconR * 0.1, iconCy - iconR * 0.12);
    ctx.lineTo(iconCx + iconR * 0.16, iconCy + iconR * 0.08);
    ctx.lineTo(iconCx + iconR * 0.48, iconCy - iconR * 0.36);
    ctx.stroke();
  } else if (spec.accentIcon === "check_arrow_up") {
    // Lingkaran hijau-teal + ceklis / panah naik
    ctx.fillStyle = "rgba(20, 184, 166, 0.24)";
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, iconR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = spec.accentPrimary;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(iconCx - iconR * 0.42, iconCy + iconR * 0.04);
    ctx.lineTo(iconCx - iconR * 0.1, iconCy + iconR * 0.36);
    ctx.lineTo(iconCx + iconR * 0.46, iconCy - iconR * 0.34);
    ctx.stroke();
  }

  const textX = padX + iconBoxW + 6;
  const textY = cardH / 2 - (spec.animatedUnderline ? 2 : 0);

  // Highlight Stabilo untuk solution_action
  if (spec.highlighterMark) {
    const hlProgress = expOut(
      Math.max(0, Math.min(1, (sceneElapsedSec - 0.16) / 0.38)),
    );
    ctx.fillStyle = "rgba(20, 184, 166, 0.28)";
    drawRoundedRect(
      ctx,
      textX - 4,
      textY - fontSize * 0.56,
      (textW + 8) * hlProgress,
      fontSize * 1.12,
      5,
    );
    ctx.fill();
  }

  // Teks Kata Kunci
  ctx.font = `800 ${fontSize}px "Montserrat", "Inter", system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle =
    spec.mood === "hook_shock" ? "#FEF08A" : "#FFFFFF";
  ctx.fillText(labelText.toUpperCase(), textX, textY, textW);

  // Animated Underline untuk insight_data
  if (spec.animatedUnderline) {
    const lineProgress = expOut(
      Math.max(0, Math.min(1, (sceneElapsedSec - 0.18) / 0.42)),
    );
    const lineY = textY + fontSize * 0.62;
    const lineGrad = ctx.createLinearGradient(textX, lineY, textX + textW, lineY);
    lineGrad.addColorStop(0, spec.accentPrimary);
    lineGrad.addColorStop(1, spec.accentSecondary);
    ctx.fillStyle = lineGrad;
    drawRoundedRect(ctx, textX, lineY, Math.max(4, textW * lineProgress), 3.2, 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Pra-render bingkai Viral Letterbox 9:16 (gaya Ilmu Lidi) ke satu kanvas statis:
 * - Atas putih bersih: judul bold hitam + kotak highlight merah huruf putih
 * - Tengah: slot viewport komik 16:9 berbingkai tinta tipis
 * - Bawah putih bersih: PART X di kiri + tombol merah FULL VIDEO: YOUTUBE: <CHANNEL> di kanan
 */
function createViralLetterboxShellCanvas(
  width: number,
  height: number,
  stageY: number,
  stageH: number,
  topic: string,
  rawMascot?: Partial<BrandMascotConfig> | null,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  const mascot = normalizeBrandMascotConfig(rawMascot);
  const shell = document.createElement("canvas");
  shell.width = width;
  shell.height = height;
  const sctx = shell.getContext("2d");
  if (!sctx) {
    return null;
  }

  // Latar putih bersih atas & bawah
  sctx.fillStyle = "#FFFFFF";
  sctx.fillRect(0, 0, width, height);

  // Header judul bold hitam + highlight merah
  const cleanTitle = topic.replace(/\s+/g, " ").trim() || "Fakta Mengejutkan Hari Ini!";
  const { before, highlight, after } = resolveLetterboxHighlightParts(
    cleanTitle,
    mascot.highlightPhrase,
  );
  type HeaderToken = { text: string; isHighlight: boolean };
  const tokens: HeaderToken[] = [
    ...before
      .split(" ")
      .filter(Boolean)
      .map((t) => ({ text: t, isHighlight: false })),
    ...highlight
      .split(" ")
      .filter(Boolean)
      .map((t) => ({ text: t, isHighlight: true })),
    ...after
      .split(" ")
      .filter(Boolean)
      .map((t) => ({ text: t, isHighlight: false })),
  ];

  const headerFontSize = cleanTitle.length > 52 ? 42 : 48;
  sctx.font = `900 ${headerFontSize}px Inter, system-ui, sans-serif`;
  sctx.textBaseline = "middle";
  sctx.textAlign = "left";
  const maxHeaderW = width - 84;
  const spaceW = sctx.measureText(" ").width;

  const lines: HeaderToken[][] = [];
  let currentLine: HeaderToken[] = [];
  let currentW = 0;
  for (const token of tokens) {
    const tw = sctx.measureText(token.text).width + (token.isHighlight ? 10 : 0);
    const needed = currentLine.length === 0 ? tw : currentW + spaceW + tw;
    if (needed > maxHeaderW && currentLine.length > 0 && lines.length < 3) {
      lines.push(currentLine);
      currentLine = [token];
      currentW = tw;
    } else {
      currentLine.push(token);
      currentW = needed;
    }
  }
  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  const lineH = Math.round(headerFontSize * 1.24);
  const blockH = lines.length * lineH;
  const headerCenterY = Math.round(stageY * 0.54);
  const startY = headerCenterY - blockH / 2 + lineH / 2;

  for (let li = 0; li < lines.length; li += 1) {
    const lineTokens = lines[li];
    const lineW =
      lineTokens.reduce((sum, tok) => sum + sctx.measureText(tok.text).width, 0) +
      Math.max(0, lineTokens.length - 1) * spaceW;
    let cx = (width - lineW) / 2;
    const cy = startY + li * lineH;

    // Gambar kotak merah menyatu untuk run token highlight pada baris ini
    let idx = 0;
    while (idx < lineTokens.length) {
      if (!lineTokens[idx].isHighlight) {
        idx += 1;
        continue;
      }
      const runStart = idx;
      while (idx < lineTokens.length && lineTokens[idx].isHighlight) {
        idx += 1;
      }
      let rx = (width - lineW) / 2;
      for (let k = 0; k < runStart; k += 1) {
        rx += sctx.measureText(lineTokens[k].text).width + spaceW;
      }
      let rw = 0;
      for (let k = runStart; k < idx; k += 1) {
        rw += sctx.measureText(lineTokens[k].text).width;
        if (k < idx - 1) rw += spaceW;
      }
      drawRoundedRect(
        sctx,
        rx - 10,
        cy - headerFontSize * 0.56,
        rw + 20,
        headerFontSize * 1.12,
        6,
      );
      sctx.fillStyle = "#DC2626";
      sctx.fill();
    }

    for (const tok of lineTokens) {
      const tw = sctx.measureText(tok.text).width;
      sctx.fillStyle = tok.isHighlight ? "#FFFFFF" : "#0F172A";
      sctx.fillText(tok.text, cx, cy);
      cx += tw + spaceW;
    }
  }

  // Footer bawah: PART X di kiri + Tombol merah FULL VIDEO: YOUTUBE: <CHANNEL> di kanan
  const footerTop = stageY + stageH;
  const footerCenterY = footerTop + Math.round((height - footerTop) * 0.36);

  // Kiri: PART label
  const partText = mascot.partLabel || "PART 1";
  sctx.font = "900 58px Inter, system-ui, sans-serif";
  sctx.fillStyle = "#0F172A";
  sctx.textAlign = "left";
  sctx.textBaseline = "middle";
  sctx.fillText(partText, 42, footerCenterY, width * 0.36);

  // Kanan: Tombol merah bergaya YouTube CTA
  const ctaX = Math.round(width * 0.43);
  const ctaW = width - ctaX - 38;
  const ctaH = 98;
  const ctaY = footerCenterY - ctaH / 2;

  drawRoundedRect(sctx, ctaX, ctaY, ctaW, ctaH, 14);
  sctx.fillStyle = "#DC2626";
  sctx.fill();
  sctx.strokeStyle = "#0F172A";
  sctx.lineWidth = 5;
  sctx.stroke();

  drawRoundedRect(sctx, ctaX + 6, ctaY + 6, ctaW - 12, ctaH - 12, 10);
  sctx.strokeStyle = "#FFFFFF";
  sctx.lineWidth = 3;
  sctx.stroke();

  sctx.textAlign = "center";
  sctx.textBaseline = "middle";
  sctx.fillStyle = "#FFFFFF";
  sctx.font = "900 26px Inter, system-ui, sans-serif";
  sctx.fillText("FULL VIDEO:", ctaX + ctaW / 2, ctaY + 32, ctaW - 28);
  sctx.font = "900 28px Inter, system-ui, sans-serif";
  sctx.fillText(
    `YOUTUBE: ${mascot.channelName}`,
    ctaX + ctaW / 2,
    ctaY + 66,
    ctaW - 28,
  );

  // Garis bingkai panggung 16:9 tengah
  sctx.fillStyle = "#0F172A";
  sctx.fillRect(0, stageY - 3, width, 3);
  sctx.fillRect(0, stageY + stageH, width, 3);

  return shell;
}

export async function renderStoryboardToWebm(
  options: RenderStoryboardToWebmOptions,
): Promise<RenderStoryboardToWebmResult> {
  if (!isBrowserWebmExportSupported()) {
    throw new Error(
      "Browser ini belum mendukung perekaman video Canvas MediaRecorder (.webm).",
    );
  }

  const {
    scenes,
    aspectRatio,
    showSubtitles,
    topic,
    animationPlan,
    tone,
    sceneAudioBlobs,
    sceneAudioRates,
    sceneAudioPlaybackRates,
    sceneAudioDurations,
    cinematic: rawCinematic,
    breathPaddingSec,
    ttsRate = 1.0,
    signal,
    onProgress,
  } = options;
  if (scenes.length === 0) {
    throw new Error("Tidak ada scene untuk dirender.");
  }

  const cinematic = normalizeCinematicConfig(rawCinematic);

  const resolvedAnimations: SceneAnimationPlan[] = [];
  for (let idx = 0; idx < scenes.length; idx += 1) {
    const prev = idx > 0 ? resolvedAnimations[idx - 1] : undefined;
    resolvedAnimations.push(
      resolveSceneAnimation(scenes[idx], idx, scenes.length, {
        animationPlan,
        tone,
        previousPlan: prev,
      }),
    );
  }

  const fps = options.fps ?? 30;
  const width = aspectRatio === "9:16" ? 720 : 1280;
  const height = aspectRatio === "9:16" ? 1280 : 720;

  const initialPlan = computeRenderSceneBoundaries(scenes, {
    ttsRate,
    sceneAudioDurations,
    sceneAudioRates,
    sceneAudioPlaybackRates,
    breathPaddingSec,
  });

  onProgress?.({
    phase: "preparing",
    currentSceneIndex: 0,
    totalScenes: scenes.length,
    elapsedSeconds: 0,
    totalSeconds: initialPlan.totalDurationSeconds,
    percent: 0,
    label: "Memuat aset visual & audio AI setiap scene...",
  });

  const isComicMascotExport =
    cinematic.editingStyle === "comic_mascot" ||
    cinematic.puppetPreset === "chibi_comic";
  if (
    cinematic.puppetPreset === "chibi_comic" &&
    cinematic.brandMascot?.characterId !== "classic"
  ) {
    await preloadManhwaMascotSprites();
  }
  const isViralLetterbox =
    isComicMascotExport &&
    aspectRatio === "9:16" &&
    Boolean(cinematic.brandMascot?.viralLetterboxFrame);
  const stageWidth = width;
  const stageHeight = isViralLetterbox
    ? Math.round((width * 9) / 16)
    : height;
  const stageY = isViralLetterbox
    ? Math.round((height - stageHeight) / 2)
    : 0;
  const stageAspectRatio: VideoAspectRatio = isViralLetterbox
    ? "16:9"
    : aspectRatio;
  const maxBakeW = Math.ceil(stageWidth * 1.25);
  const maxBakeH = Math.ceil(stageHeight * 1.25);

  const prebufferedVideoBlobUrls = new Set<string>();
  const remoteVideoBlobCache = new Map<string, string>();
  const revokePrebufferedVideos = () => {
    for (const blobUrl of prebufferedVideoBlobUrls) {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // Abaikan jika sudah dicabut
      }
    }
    prebufferedVideoBlobUrls.clear();
    remoteVideoBlobCache.clear();
  };

  // Preload media (termasuk seluruh urutan multi-panel `mediaSequence`) per scene
  // Semua gambar (termasuk SVG data URL & foto besar) langsung di-bake 1x ke bitmap canvas ukuran pas!
  // Video Pixabay/Pexels di-praunduh ke Blob lokal RAM + pre-seed frame 0 ke `lastFrameCanvas`
  // agar seek frame-by-frame 30fps instan dan 0% kedip ke latar gradien!
  const loadSingleMediaVisual = async (
    visual?: SceneVisualMedia,
  ): Promise<LoadedSceneMedia> => {
    if (visual?.url && visual.kind === "image") {
      const img = await loadImageWithCors(visual.url);
      if (!img) {
        return { kind: "gradient" };
      }
      const baked = bakeImageToBitmapCanvas(img, maxBakeW, maxBakeH);
      return { kind: "image", ...baked };
    }
    if (visual?.url && visual.kind === "video") {
      const [vid, previewImg] = await Promise.all([
        loadVideoWithCors(
          visual.url,
          prebufferedVideoBlobUrls,
          remoteVideoBlobCache,
        ),
        visual.previewImageUrl
          ? loadImageWithCors(visual.previewImageUrl)
          : Promise.resolve(null),
      ]);
      const bakedPreview = previewImg
        ? bakeImageToBitmapCanvas(previewImg, maxBakeW, maxBakeH)
        : null;
      if (vid) {
        const videoMedia: LoadedVideoMedia = {
          kind: "video",
          element: vid,
          ...(bakedPreview
            ? {
                fallbackImage: bakedPreview.element,
                fallbackWidth: bakedPreview.width,
                fallbackHeight: bakedPreview.height,
              }
            : {}),
        };
        // Pre-warm frame awal ke `lastFrameCanvas` agar tidak pernah kosong pada frame 0
        await seekVideoElementExact(vid, 0.05, 1_400);
        captureVideoFrameToCache(videoMedia, maxBakeW, maxBakeH);
        return videoMedia;
      }
      if (bakedPreview) {
        return { kind: "image", ...bakedPreview };
      }
    }
    return { kind: "gradient" };
  };

  const loadedMedia: LoadedSceneMedia[] = [];
  const loadedMediaBeats: LoadedSceneMedia[][] = [];
  for (let i = 0; i < scenes.length; i += 1) {
    if (signal?.aborted) {
      throw new Error("Render video dibatalkan oleh pengguna.");
    }
    const scene = scenes[i];
    const sequence =
      scene.mediaSequence && scene.mediaSequence.length > 0
        ? scene.mediaSequence
        : scene.media
          ? [scene.media]
          : [];
    const beats: LoadedSceneMedia[] = [];
    for (const item of sequence) {
      if (signal?.aborted) {
        throw new Error("Render video dibatalkan oleh pengguna.");
      }
      beats.push(await loadSingleMediaVisual(item));
    }
    if (beats.length === 0) {
      beats.push({ kind: "gradient" });
    } else if (beats.length > 1) {
      // Jika salah satu klip di urutan multi-shot gagal dimuat ke gradien,
      // pertahankan klip valid lain pada scene ini agar background tidak mendadak hilang ke gradien!
      const firstValid = beats.find((b) => b.kind !== "gradient");
      if (firstValid) {
        let lastValid: LoadedSceneMedia = firstValid;
        for (let b = 0; b < beats.length; b += 1) {
          if (beats[b].kind === "gradient") {
            beats[b] = lastValid;
          } else {
            lastValid = beats[b];
          }
        }
      }
    }
    loadedMediaBeats.push(beats);
    loadedMedia.push(beats[0]);
  }

  const resolveLoadedBeatMedia = (
    sceneIdx: number,
    progress: number,
  ): {
    media: LoadedSceneMedia;
    mediaNext?: LoadedSceneMedia;
    mediaBlendAlpha: number;
  } => {
    const beats = loadedMediaBeats[sceneIdx];
    if (!beats || beats.length <= 1) {
      return {
        media: loadedMedia[sceneIdx] ?? { kind: "gradient" },
        mediaBlendAlpha: 0,
      };
    }
    const clamped = Math.max(0, Math.min(0.9999, progress));
    const scaled = clamped * beats.length;
    const beatIdx = Math.min(beats.length - 1, Math.floor(scaled));
    const beatProgress = Math.max(0, Math.min(1, scaled - beatIdx));
    const hasNextBeat =
      beatIdx + 1 < beats.length && beats[beatIdx + 1] !== beats[beatIdx];
    const fadeWindowStart = 0.82;
    const mediaBlendAlpha =
      hasNextBeat && beatProgress > fadeWindowStart
        ? smootherstep((beatProgress - fadeWindowStart) / (1 - fadeWindowStart))
        : 0;
    return {
      media: beats[beatIdx],
      ...(hasNextBeat ? { mediaNext: beats[beatIdx + 1] } : {}),
      mediaBlendAlpha,
    };
  };

  // Decode audio AI per scene + siapkan mixer Studio Voice EQ, Foley SFX, BGM Ducking & Room Tone
  let audioCtx: AudioContext | null = null;
  let audioDestination: MediaStreamAudioDestinationNode | null = null;
  const decodedAudioBySceneIndex = new Map<number, AudioBuffer>();
  const activeAudioSources: AudioScheduledSourceNode[] = [];
  let disposeVoiceChain: (() => void) | null = null;
  let disposeSfxBus: (() => void) | null = null;
  let disposeBgmChain: (() => void) | null = null;

  const AudioContextCtor =
    typeof window !== "undefined"
      ? (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext)
      : undefined;

  const hasAnySceneAudio = Boolean(
    sceneAudioBlobs &&
      scenes.some((scene) => Boolean(sceneAudioBlobs[scene.sceneNumber])),
  );
  const needsCinematicAudio =
    cinematic.foleySfxEnabled ||
    (cinematic.bgmPreset !== "none" && cinematic.bgmVolume > 0.01) ||
    cinematic.roomToneEnabled;

  if ((hasAnySceneAudio || needsCinematicAudio) && AudioContextCtor) {
    try {
      audioCtx = new AudioContextCtor();
      if (sceneAudioBlobs && hasAnySceneAudio) {
        for (let i = 0; i < scenes.length; i += 1) {
          if (signal?.aborted) {
            void audioCtx.close();
            throw new Error("Render video dibatalkan oleh pengguna.");
          }
          const blob = sceneAudioBlobs[scenes[i].sceneNumber];
          if (!blob) {
            continue;
          }
          try {
            const rawBuffer = await blob.arrayBuffer();
            const decoded = await audioCtx.decodeAudioData(rawBuffer.slice(0));
            decodedAudioBySceneIndex.set(i, decoded);
          } catch {
            // Lewati audio scene ini jika gagal decode agar render visual tetap berjalan.
          }
        }
      }

      if (decodedAudioBySceneIndex.size > 0 || needsCinematicAudio) {
        if (audioCtx.state === "suspended") {
          await audioCtx.resume();
        }
        audioDestination = audioCtx.createMediaStreamDestination();
      } else {
        void audioCtx.close();
        audioCtx = null;
      }
    } catch (error) {
      if (audioCtx) {
        void audioCtx.close();
        audioCtx = null;
      }
      if (error instanceof Error && error.message.includes("dibatalkan")) {
        throw error;
      }
    }
  }

  const hasAudioTrack = Boolean(
    audioCtx &&
      audioDestination &&
      (decodedAudioBySceneIndex.size > 0 || needsCinematicAudio),
  );
  const mimeType = pickSupportedWebmMimeType(hasAudioTrack) ?? "video/webm";

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  // PENTING: Hindari `desynchronized: true` pada canvas perekaman karena di Chromium Windows
  // `desynchronized` melewati antrean compositor sehingga captureStream / readback sering drop frame.
  const ctx =
    canvas.getContext("2d", { alpha: false }) ?? canvas.getContext("2d");
  if (!ctx) {
    if (audioCtx) {
      void audioCtx.close();
    }
    throw new Error("Gagal membuat konteks 2D HTML5 Canvas.");
  }

  const letterboxShellCanvas = isViralLetterbox
    ? createViralLetterboxShellCanvas(
        width,
        height,
        stageY,
        stageHeight,
        topic,
        cinematic.brandMascot,
      )
    : null;

  const stageCanvas = isViralLetterbox ? document.createElement("canvas") : null;
  if (stageCanvas) {
    stageCanvas.width = stageWidth;
    stageCanvas.height = stageHeight;
  }
  const stageCtx = stageCanvas
    ? (stageCanvas.getContext("2d", { alpha: false }) ?? stageCanvas.getContext("2d"))
    : null;
  const activeStageCtx: CanvasRenderingContext2D = stageCtx ?? ctx;

  const presentFrameToOutput = () => {
    if (isViralLetterbox && stageCanvas) {
      if (letterboxShellCanvas) {
        ctx.drawImage(letterboxShellCanvas, 0, 0);
      } else {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(stageCanvas, 0, stageY);
    }
  };

  // Pra-render overlay statis (scrim + vignette + color grade + bottom scrim) sekali saja
  const isBrightComicProject =
    cinematic.editingStyle === "comic_mascot" ||
    scenes.some(
      (s) =>
        isBrightAiImageStyle(s.media?.aiStyle) ||
        Boolean(s.media?.aiStyle) ||
        s.media?.mediaSubType === "illustration",
    );
  const staticOverlayCanvas = createStaticFrameOverlayCanvas(
    stageWidth,
    stageHeight,
    cinematic,
    isBrightComicProject,
  );

  // Buffer offscreen reusable untuk komposisi transisi antar-scene (tanpa alokasi per frame)
  const bufferFrom = document.createElement("canvas");
  bufferFrom.width = stageWidth;
  bufferFrom.height = stageHeight;
  const fromCtx =
    bufferFrom.getContext("2d", { alpha: false }) ?? bufferFrom.getContext("2d");

  const bufferTo = document.createElement("canvas");
  bufferTo.width = stageWidth;
  bufferTo.height = stageHeight;
  const toCtx =
    bufferTo.getContext("2d", { alpha: false }) ?? bufferTo.getContext("2d");

  // Precompute scene start/end boundaries tersinkronisasi dengan durasi asli audio hasil decode
  const resolvedAudioDurations: Record<number, number> = {
    ...(sceneAudioDurations ?? {}),
  };
  for (const [sceneIdx, audioBuffer] of decodedAudioBySceneIndex.entries()) {
    const scene = scenes[sceneIdx];
    if (scene && Number.isFinite(audioBuffer.duration) && audioBuffer.duration > 0) {
      resolvedAudioDurations[scene.sceneNumber] = audioBuffer.duration;
    }
  }

  const { boundaries, totalDurationSeconds } = computeRenderSceneBoundaries(
    scenes,
    {
      ttsRate,
      sceneAudioDurations: resolvedAudioDurations,
      sceneAudioRates,
      sceneAudioPlaybackRates,
      breathPaddingSec,
    },
  );

  // Ekstrak Lip-Sync RMS envelope dari audio tiap scene agar mulut 2D Puppet bergerak sinkron suara asli
  const lipSyncBySceneIndex = new Map<number, LipSyncEnvelope>();
  for (const [sceneIdx, audioBuffer] of decodedAudioBySceneIndex.entries()) {
    lipSyncBySceneIndex.set(sceneIdx, extractAudioLipSyncEnvelope(audioBuffer));
  }

  const speechBoundsBySceneIndex = new Map<number, SpeechAudioBounds>();
  for (const [sceneIdx, audioBuffer] of decodedAudioBySceneIndex.entries()) {
    const bound = boundaries[sceneIdx];
    const rate = Math.max(0.5, bound?.relativePlaybackRate ?? 1);
    const rawBounds = detectAudioSpeechBounds(audioBuffer);
    speechBoundsBySceneIndex.set(sceneIdx, scaleSpeechAudioBounds(rawBounds, rate));
  }

  const jCutOffsetBySceneIndex = new Map<number, number>();

  const resolveVoiceProgressForScene = (
    sceneIdx: number,
    sceneElapsed: number,
    sceneDuration: number,
  ): number => {
    const bounds = speechBoundsBySceneIndex.get(sceneIdx);
    const jCutShift = jCutOffsetBySceneIndex.get(sceneIdx) ?? 0;
    if (bounds) {
      return computeVoiceSyncedProgress(sceneElapsed - jCutShift, sceneDuration, bounds);
    }
    return computeVoiceSyncedProgress(sceneElapsed, sceneDuration);
  };

  const resolveMouthLevelForScene = (
    sceneIdx: number,
    sceneElapsed: number,
    sceneDuration: number,
  ): number => {
    const env = lipSyncBySceneIndex.get(sceneIdx);
    const bound = boundaries[sceneIdx];
    const jCutShift = jCutOffsetBySceneIndex.get(sceneIdx) ?? 0;
    if (env && bound) {
      return getMouthLevelAt(
        env,
        Math.max(0, sceneElapsed - jCutShift) * bound.relativePlaybackRate,
      );
    }
    if (cinematic.puppetPreset === "none") {
      return 0;
    }
    // Fallback ritme bicara organik (suku kata + jeda napas) bila scene tanpa berkas audio
    return computeOrganicSpeechMouthLevel(sceneElapsed, true, sceneDuration);
  };

  // =========================================================================
  // MESIN UTAMA: OFFLINE WEBCODECS CONSTANT-30FPS (0% DROP FRAME / 0% LAG!)
  // Aktif untuk SEMUA jenis visual TERMASUK Video Pixabay/Pexels HD (via seek
  // deterministik per frame pada Blob lokal), Ilustrasi AI, Pixabay Ilustrasi,
  // dan Gradien — lengkap dengan INTERLEAVING audio-video kronologis presisi!
  // =========================================================================
  const canTryOfflineWebCodecs =
    typeof VideoEncoder !== "undefined" &&
    typeof VideoFrame !== "undefined" &&
    typeof OfflineAudioContext !== "undefined" &&
    (!hasAudioTrack ||
      (typeof AudioEncoder !== "undefined" && typeof AudioData !== "undefined"));

  if (canTryOfflineWebCodecs) {
    try {
      const videoCandidates: Array<{
        webCodecsCodec: string;
        muxerCodec: "V_VP8" | "V_VP9";
        bitrate: number;
      }> = [
        {
          webCodecsCodec: "vp8",
          muxerCodec: "V_VP8",
          bitrate: aspectRatio === "16:9" ? 3_400_000 : 2_800_000,
        },
        {
          webCodecsCodec: "vp09.00.10.08",
          muxerCodec: "V_VP9",
          bitrate: aspectRatio === "16:9" ? 3_000_000 : 2_400_000,
        },
      ];

      let chosenVideoCodec: (typeof videoCandidates)[number] | null = null;
      for (const candidate of videoCandidates) {
        try {
          const support = await VideoEncoder.isConfigSupported({
            codec: candidate.webCodecsCodec,
            width,
            height,
            bitrate: candidate.bitrate,
            framerate: fps,
          });
          if (support.supported) {
            chosenVideoCodec = candidate;
            break;
          }
        } catch {
          // Coba kandidat codec berikutnya.
        }
      }

      const offlineAudioSampleRate = 48_000;
      let offlineAudioSupported = !hasAudioTrack;
      if (hasAudioTrack && typeof AudioEncoder !== "undefined") {
        try {
          const aSup = await AudioEncoder.isConfigSupported({
            codec: "opus",
            sampleRate: offlineAudioSampleRate,
            numberOfChannels: 2,
            bitrate: 128_000,
          });
          offlineAudioSupported = Boolean(aSup.supported);
        } catch {
          offlineAudioSupported = false;
        }
      }

      if (chosenVideoCodec && offlineAudioSupported) {
        if (signal?.aborted) {
          throw new Error("Render video dibatalkan oleh pengguna.");
        }

        const muxerTarget = new ArrayBufferTarget();
        const muxer = new Muxer({
          target: muxerTarget,
          video: {
            codec: chosenVideoCodec.muxerCodec,
            width,
            height,
            frameRate: fps,
          },
          ...(hasAudioTrack
            ? {
                audio: {
                  codec: "A_OPUS",
                  numberOfChannels: 2,
                  sampleRate: offlineAudioSampleRate,
                },
              }
            : {}),
          firstTimestampBehavior: "offset",
        });

        let encoderFailure: Error | null = null;

        // 1) Render & encode seluruh trek audio Studio Pro secara OFFLINE ke buffer sementara
        //    (BELUM dimasukkan ke muxer! Nanti di-interleave ketat frame-by-frame bersama video
        //     agar cluster WebM 100% berurutan kronologis dan bebas stutter/lag di semua player!)
        const bufferedAudioChunks: Array<{
          chunk: EncodedAudioChunk;
          meta?: EncodedAudioChunkMetadata;
        }> = [];

        if (hasAudioTrack) {
          onProgress?.({
            phase: "preparing",
            currentSceneIndex: 0,
            totalScenes: scenes.length,
            elapsedSeconds: 0,
            totalSeconds: totalDurationSeconds,
            percent: 4,
            label: "Mencampur Audio Studio Pro (Voice EQ + SFX + BGM) secara offline...",
          });

          const totalAudioSamples = Math.max(
            offlineAudioSampleRate,
            Math.ceil((totalDurationSeconds + 0.05) * offlineAudioSampleRate),
          );
          const offlineAudioCtx = new OfflineAudioContext(
            2,
            totalAudioSamples,
            offlineAudioSampleRate,
          );
          const offlineRegistry: AudioScheduledSourceNode[] = [];
          const voiceChain = createStudioVoiceChain(
            offlineAudioCtx,
            offlineAudioCtx.destination,
            cinematic.studioVoiceEq,
          );

          const voicePlayDurations = new Map<number, number>();
          for (const [sceneIdx, audioBuffer] of decodedAudioBySceneIndex.entries()) {
            const bound = boundaries[sceneIdx];
            if (!bound) continue;
            voicePlayDurations.set(
              sceneIdx,
              audioBuffer.duration / Math.max(0.5, bound.relativePlaybackRate),
            );
          }

          const voiceSchedule = computeJCutVoiceSchedule(
            boundaries,
            voicePlayDurations,
            cinematic.jCutOverlapMs,
          );

          const speechIntervals: SpeechIntervalSec[] = [];
          for (const [sceneIdx, audioBuffer] of decodedAudioBySceneIndex.entries()) {
            const bound = boundaries[sceneIdx];
            const slot = voiceSchedule.get(sceneIdx);
            if (!bound || !slot) continue;
            jCutOffsetBySceneIndex.set(sceneIdx, slot.startSec - bound.start);
            const source = offlineAudioCtx.createBufferSource();
            source.buffer = audioBuffer;
            source.playbackRate.value = bound.relativePlaybackRate;
            source.connect(voiceChain.input);
            source.start(slot.startSec);
            offlineRegistry.push(source);
            speechIntervals.push({
              startSec: slot.startSec,
              endSec: slot.speechEndSec,
            });
          }

          if (cinematic.foleySfxEnabled) {
            const sfxBus = createSfxMasterBus(
              offlineAudioCtx,
              offlineAudioCtx.destination,
            );
            const interactiveCues = planInteractiveSceneSfxCues({
              scenes,
              boundaries,
              aspectRatio,
              cinematic,
              speechBoundsBySceneIndex,
            });
            for (const cue of interactiveCues) {
              scheduleFoleySfx(
                offlineAudioCtx,
                sfxBus.input,
                cue.type,
                cue.atSec,
                cinematic.sfxVolume,
                offlineRegistry,
                cue.relativeWeight,
              );
            }
          }

          const silenceDropWindows = computeSilenceDropWindows(
            boundaries,
            cinematic.silenceDropEnabled,
          );
          scheduleCinematicBgmAndRoomTone({
            audioCtx: offlineAudioCtx,
            destination: offlineAudioCtx.destination,
            startAtSec: 0,
            totalDurationSec: totalDurationSeconds,
            config: cinematic,
            speechIntervals,
            silenceDropWindows,
            registry: offlineRegistry,
          });

          const mixedAudioBuffer = await offlineAudioCtx.startRendering();
          if (signal?.aborted) {
            throw new Error("Render video dibatalkan oleh pengguna.");
          }

          const audioEncoder = new AudioEncoder({
            output: (chunk, meta) => {
              bufferedAudioChunks.push({ chunk, meta });
            },
            error: (err) => {
              encoderFailure =
                err instanceof Error ? err : new Error(String(err));
            },
          });
          audioEncoder.configure({
            codec: "opus",
            sampleRate: offlineAudioSampleRate,
            numberOfChannels: 2,
            bitrate: 128_000,
          });

          const ch0 = mixedAudioBuffer.getChannelData(0);
          const ch1 =
            mixedAudioBuffer.numberOfChannels > 1
              ? mixedAudioBuffer.getChannelData(1)
              : ch0;
          const totalMixFrames = Math.min(
            mixedAudioBuffer.length,
            Math.ceil(totalDurationSeconds * offlineAudioSampleRate),
          );
          const chunkFrames = 9600; // 200ms (kelipatan tepat 960 sampel Opus 20ms)
          for (let offset = 0; offset < totalMixFrames; offset += chunkFrames) {
            if (signal?.aborted) {
              audioEncoder.close();
              throw new Error("Render video dibatalkan oleh pengguna.");
            }
            if (encoderFailure) {
              audioEncoder.close();
              throw encoderFailure;
            }
            const count = Math.min(chunkFrames, totalMixFrames - offset);
            const planar = new Float32Array(count * 2);
            planar.set(ch0.subarray(offset, offset + count), 0);
            planar.set(ch1.subarray(offset, offset + count), count);
            const audioData = new AudioData({
              format: "f32-planar",
              sampleRate: offlineAudioSampleRate,
              numberOfFrames: count,
              numberOfChannels: 2,
              timestamp: Math.round((offset * 1_000_000) / offlineAudioSampleRate),
              data: planar,
            });
            audioEncoder.encode(audioData);
            audioData.close();
            if (audioEncoder.encodeQueueSize > 8) {
              await new Promise((resolve) => setTimeout(resolve, 4));
            }
          }
          await audioEncoder.flush();
          audioEncoder.close();
        }

        // 2) Render setiap frame secara deterministik pada tepat 30.000 fps (0% drop frame!)
        //    dengan INTERLEAVING audio+video ketat berdasarkan timestamp!
        let nextAudioChunkIdx = 0;
        const flushAudioUpToTimestamp = (limitTimestampUs: number) => {
          while (nextAudioChunkIdx < bufferedAudioChunks.length) {
            const entry = bufferedAudioChunks[nextAudioChunkIdx];
            if (entry.chunk.timestamp > limitTimestampUs) {
              break;
            }
            muxer.addAudioChunk(entry.chunk, entry.meta);
            nextAudioChunkIdx += 1;
          }
        };

        const videoEncoder = new VideoEncoder({
          output: (chunk, meta) => {
            flushAudioUpToTimestamp(chunk.timestamp);
            muxer.addVideoChunk(chunk, meta);
          },
          error: (err) => {
            encoderFailure = err instanceof Error ? err : new Error(String(err));
          },
        });
        videoEncoder.configure({
          codec: chosenVideoCodec.webCodecsCodec,
          width,
          height,
          bitrate: chosenVideoCodec.bitrate,
          framerate: fps,
          latencyMode: "quality",
        });

        const totalFrames = Math.max(1, Math.ceil(totalDurationSeconds * fps));
        const frameDurationUs = Math.round(1_000_000 / fps);
        let lastOfflineProgressMs = 0;

        try {
          for (let frameIdx = 0; frameIdx < totalFrames; frameIdx += 1) {
            if (signal?.aborted) {
              throw new Error("Render video dibatalkan oleh pengguna.");
            }
            if (encoderFailure) {
              throw encoderFailure;
            }

            const elapsedSec = Math.min(totalDurationSeconds, frameIdx / fps);
            let sceneIdx = boundaries.findIndex(
              (b) => elapsedSec >= b.start && elapsedSec < b.end,
            );
            if (sceneIdx === -1) {
              sceneIdx = scenes.length - 1;
            }
            const bound = boundaries[sceneIdx];
            const sceneElapsed = Math.max(0, elapsedSec - bound.start);
            const remainingInScene = Math.max(0, bound.end - elapsedSec);
            const transitionWindow = Math.min(
              resolvedAnimations[sceneIdx]?.transitionDurationSec ??
                SCENE_TRANSITION_DURATION_SEC,
              bound.duration * 0.35,
            );
            const hasNextScene = sceneIdx < scenes.length - 1;

            if (
              hasNextScene &&
              remainingInScene <= transitionWindow &&
              transitionWindow > 0 &&
              fromCtx &&
              toCtx
            ) {
              const transitionProgress = 1 - remainingInScene / transitionWindow;
              const nextIdx = sceneIdx + 1;
              const currVoiceProg = resolveVoiceProgressForScene(
                sceneIdx,
                sceneElapsed,
                bound.duration,
              );
              const currBeat = resolveLoadedBeatMedia(sceneIdx, currVoiceProg);
              const nextElapsed =
                Math.max(0, transitionWindow - remainingInScene) * 0.4;
              const nextVoiceProg = resolveVoiceProgressForScene(
                nextIdx,
                nextElapsed,
                boundaries[nextIdx].duration,
              );
              const nextBeat = resolveLoadedBeatMedia(nextIdx, nextVoiceProg);

              // Sinkronkan posisi frame video Pixabay/Pexels secara deterministik pada 30fps
              if (currBeat.media.kind === "video") {
                await seekVideoElementExact(currBeat.media.element, sceneElapsed);
              }
              if (currBeat.mediaNext?.kind === "video") {
                await seekVideoElementExact(currBeat.mediaNext.element, sceneElapsed);
              }
              if (nextBeat.media.kind === "video") {
                await seekVideoElementExact(nextBeat.media.element, nextElapsed);
              }

              drawSceneFrame(fromCtx, {
                scene: scenes[sceneIdx],
                animation: resolvedAnimations[sceneIdx],
                sceneIndex: sceneIdx,
                totalScenes: scenes.length,
                media: currBeat.media,
                mediaNext: currBeat.mediaNext,
                mediaBlendAlpha: currBeat.mediaBlendAlpha,
                sceneElapsedSec: sceneElapsed,
                sceneDurationSec: bound.duration,
                totalElapsedSec: elapsedSec,
                totalDurationSec: totalDurationSeconds,
                aspectRatio: stageAspectRatio,
                showSubtitles,
                cinematic,
                frameIndex: frameIdx,
                tone,
                mouthLevel: resolveMouthLevelForScene(
                  sceneIdx,
                  sceneElapsed,
                  bound.duration,
                ),
                voiceProgress: currVoiceProg,
                staticOverlayCanvas,
                skipFilmGrain: true,
              });
              drawSceneFrame(toCtx, {
                scene: scenes[nextIdx],
                animation: resolvedAnimations[nextIdx],
                sceneIndex: nextIdx,
                totalScenes: scenes.length,
                media: nextBeat.media,
                mediaNext: nextBeat.mediaNext,
                mediaBlendAlpha: nextBeat.mediaBlendAlpha,
                sceneElapsedSec: nextElapsed,
                sceneDurationSec: boundaries[nextIdx].duration,
                totalElapsedSec: elapsedSec,
                totalDurationSec: totalDurationSeconds,
                aspectRatio: stageAspectRatio,
                showSubtitles,
                cinematic,
                frameIndex: frameIdx,
                tone,
                mouthLevel: resolveMouthLevelForScene(
                  nextIdx,
                  nextElapsed,
                  boundaries[nextIdx].duration,
                ),
                voiceProgress: nextVoiceProg,
                staticOverlayCanvas,
                skipFilmGrain: true,
              });
              compositeSceneTransition(
                activeStageCtx,
                bufferFrom,
                bufferTo,
                resolvedAnimations[sceneIdx].transitionOut,
                transitionProgress,
              );
            } else {
              const currVoiceProg = resolveVoiceProgressForScene(
                sceneIdx,
                sceneElapsed,
                bound.duration,
              );
              const currBeat = resolveLoadedBeatMedia(sceneIdx, currVoiceProg);
              if (currBeat.media.kind === "video") {
                await seekVideoElementExact(currBeat.media.element, sceneElapsed);
              }
              if (currBeat.mediaNext?.kind === "video") {
                await seekVideoElementExact(currBeat.mediaNext.element, sceneElapsed);
              }
              drawSceneFrame(activeStageCtx, {
                scene: scenes[sceneIdx],
                animation: resolvedAnimations[sceneIdx],
                sceneIndex: sceneIdx,
                totalScenes: scenes.length,
                media: currBeat.media,
                mediaNext: currBeat.mediaNext,
                mediaBlendAlpha: currBeat.mediaBlendAlpha,
                sceneElapsedSec: sceneElapsed,
                sceneDurationSec: bound.duration,
                totalElapsedSec: elapsedSec,
                totalDurationSec: totalDurationSeconds,
                aspectRatio: stageAspectRatio,
                showSubtitles,
                cinematic,
                frameIndex: frameIdx,
                tone,
                mouthLevel: resolveMouthLevelForScene(
                  sceneIdx,
                  sceneElapsed,
                  bound.duration,
                ),
                voiceProgress: currVoiceProg,
                staticOverlayCanvas,
                skipFilmGrain: true,
              });
            }

            presentFrameToOutput();

            const timestampUs = Math.round((frameIdx * 1_000_000) / fps);
            const videoFrame = new VideoFrame(canvas, {
              timestamp: timestampUs,
              duration: frameDurationUs,
            });
            videoEncoder.encode(videoFrame, {
              keyFrame: frameIdx % fps === 0,
            });
            videoFrame.close();

            while (videoEncoder.encodeQueueSize > 4) {
              if (signal?.aborted) {
                throw new Error("Render video dibatalkan oleh pengguna.");
              }
              await new Promise((resolve) => setTimeout(resolve, 4));
            }

            if (frameIdx % 4 === 0) {
              const nowMs = performance.now();
              if (nowMs - lastOfflineProgressMs >= 260) {
                lastOfflineProgressMs = nowMs;
                const pct = Math.min(
                  97,
                  Math.max(5, Math.round(((frameIdx + 1) / totalFrames) * 95) + 3),
                );
                onProgress?.({
                  phase: "rendering",
                  currentSceneIndex: sceneIdx,
                  totalScenes: scenes.length,
                  elapsedSeconds: elapsedSec,
                  totalSeconds: totalDurationSeconds,
                  percent: pct,
                  label: `Merender Offline 30fps Mulus · Scene ${sceneIdx + 1}/${scenes.length} (Frame ${frameIdx + 1}/${totalFrames})`,
                });
              }
              await new Promise((resolve) => setTimeout(resolve, 0));
            }
          }

          onProgress?.({
            phase: "finalizing",
            currentSceneIndex: scenes.length - 1,
            totalScenes: scenes.length,
            elapsedSeconds: totalDurationSeconds,
            totalSeconds: totalDurationSeconds,
            percent: 99,
            label: "Menyusun berkas .webm 30fps konstan...",
          });

          await videoEncoder.flush();
          videoEncoder.close();
          // Flush sisa audio akhir yang masih ada di buffer setelah frame video terakhir
          while (nextAudioChunkIdx < bufferedAudioChunks.length) {
            const entry = bufferedAudioChunks[nextAudioChunkIdx];
            muxer.addAudioChunk(entry.chunk, entry.meta);
            nextAudioChunkIdx += 1;
          }
          muxer.finalize();
        } catch (offlineErr) {
          try {
            if (videoEncoder.state !== "closed") {
              videoEncoder.close();
            }
          } catch {
            // Abaikan error penutupan encoder.
          }
          throw offlineErr;
        }

        if (audioCtx) {
          void audioCtx.close().catch(() => {});
          audioCtx = null;
        }
        revokePrebufferedVideos();

        const offlineBlob = new Blob([muxerTarget.buffer], { type: "video/webm" });
        if (offlineBlob.size === 0) {
          throw new Error("Hasil render offline kosong (0 byte).");
        }

        onProgress?.({
          phase: "finalizing",
          currentSceneIndex: scenes.length - 1,
          totalScenes: scenes.length,
          elapsedSeconds: totalDurationSeconds,
          totalSeconds: totalDurationSeconds,
          percent: 100,
          label: hasAudioTrack
            ? "Video .webm 30fps Mulus + Audio AI selesai dirender dan siap diunduh."
            : "Video .webm 30fps Mulus selesai dirender dan siap diunduh.",
        });

        return {
          blob: offlineBlob,
          mimeType: "video/webm",
          durationSeconds: totalDurationSeconds,
          width,
          height,
          hasAudioTrack,
        };
      }
    } catch (offlineError) {
      if (
        signal?.aborted ||
        (offlineError instanceof Error &&
          offlineError.message.includes("dibatalkan"))
      ) {
        if (audioCtx) {
          void audioCtx.close().catch(() => {});
          audioCtx = null;
        }
        throw offlineError;
      }
      // Jika WebCodecs gagal pada perangkat tertentu, lanjut otomatis ke fallback MediaRecorder real-time yang sudah dioptimasi.
      jCutOffsetBySceneIndex.clear();
    }
  }

  // =========================================================================
  // FALLBACK REAL-TIME MEDIARECORDER (untuk scene Video B-Roll / browser lama)
  // Menggunakan captureStream(fps) stabil + phase-locked pacing + tanpa desynchronized/filmGrain noise.
  // =========================================================================
  const canvasStream = canvas.captureStream(fps);
  const pushCanvasFrame = () => {
    // Biarkan compositor Chromium menangkap frame konstan di `fps` tanpa VFR jitter dari requestFrame manual.
  };

  const combinedStream =
    hasAudioTrack && audioDestination
      ? new MediaStream([
          ...canvasStream.getVideoTracks(),
          ...audioDestination.stream.getAudioTracks(),
        ])
      : canvasStream;

  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: aspectRatio === "16:9" ? 3_000_000 : 2_400_000,
    ...(hasAudioTrack ? { audioBitsPerSecond: 128_000 } : {}),
  });

  const recordedChunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      recordedChunks.push(event.data);
    }
  };

  const playingVideoIndices = new Set<number>();
  const ensureVideoPlaying = (sceneIdx: number, resetTime = false) => {
    if (sceneIdx < 0 || sceneIdx >= loadedMediaBeats.length) {
      return;
    }
    const beats = loadedMediaBeats[sceneIdx] ?? [];
    const videoItems = beats.filter(
      (item): item is LoadedVideoMedia => item.kind === "video",
    );
    if (videoItems.length === 0) {
      return;
    }
    if (!playingVideoIndices.has(sceneIdx)) {
      playingVideoIndices.add(sceneIdx);
      for (const item of videoItems) {
        if (resetTime) {
          try {
            item.element.currentTime = 0.02;
          } catch {
            // Abaikan bila media belum siap seek.
          }
        }
        void item.element.play().catch(() => {
          // Abaikan jika browser menolak autoplay offscreen.
        });
      }
    } else {
      for (const item of videoItems) {
        if (item.element.paused) {
          void item.element.play().catch(() => {
            // Abaikan jika browser menolak autoplay offscreen.
          });
        }
      }
    }
  };
  const syncActiveVideos = (primaryIdx: number, prewarmNextIdx: number | null) => {
    ensureVideoPlaying(primaryIdx, !playingVideoIndices.has(primaryIdx));
    if (prewarmNextIdx !== null) {
      ensureVideoPlaying(prewarmNextIdx, true);
    }
    for (const activeIdx of Array.from(playingVideoIndices)) {
      if (activeIdx !== primaryIdx && activeIdx !== prewarmNextIdx) {
        const beats = loadedMediaBeats[activeIdx] ?? [];
        for (const mediaItem of beats) {
          if (mediaItem.kind === "video") {
            mediaItem.element.pause();
          }
        }
        playingVideoIndices.delete(activeIdx);
      }
    }
  };

  const cleanupMedia = () => {
    for (const source of activeAudioSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // Abaikan jika source sudah berhenti.
      }
    }
    activeAudioSources.length = 0;
    if (disposeVoiceChain) {
      disposeVoiceChain();
      disposeVoiceChain = null;
    }
    if (disposeSfxBus) {
      disposeSfxBus();
      disposeSfxBus = null;
    }
    if (disposeBgmChain) {
      disposeBgmChain();
      disposeBgmChain = null;
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {
        // Abaikan error penutupan AudioContext.
      });
      audioCtx = null;
    }
    for (const beats of loadedMediaBeats) {
      for (const item of beats) {
        if (item.kind === "video") {
          item.element.pause();
          item.element.removeAttribute("src");
          item.element.load();
        }
      }
    }
    for (const track of canvasStream.getTracks()) {
      track.stop();
    }
    for (const track of combinedStream.getTracks()) {
      track.stop();
    }
    revokePrebufferedVideos();
  };

  return new Promise<RenderStoryboardToWebmResult>((resolve, reject) => {
    let aborted = false;
    let rafId: number | null = null;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;
    let lastProgressReportMs = 0;

    const stopLoops = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (fallbackTimer !== null) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const onAbort = () => {
      aborted = true;
      stopLoops();
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
    };

    if (signal) {
      if (signal.aborted) {
        cleanupMedia();
        reject(new Error("Render video dibatalkan oleh pengguna."));
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }

    recorder.onerror = () => {
      stopLoops();
      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
      cleanupMedia();
      reject(new Error("MediaRecorder mengalami error saat merekam video."));
    };

    recorder.onstop = () => {
      stopLoops();
      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
      cleanupMedia();

      if (aborted) {
        reject(new Error("Render video dibatalkan oleh pengguna."));
        return;
      }

      const blob = new Blob(recordedChunks, { type: mimeType });
      if (blob.size === 0) {
        reject(new Error("Hasil render video kosong (0 byte)."));
        return;
      }

      onProgress?.({
        phase: "finalizing",
        currentSceneIndex: scenes.length - 1,
        totalScenes: scenes.length,
        elapsedSeconds: totalDurationSeconds,
        totalSeconds: totalDurationSeconds,
        percent: 100,
        label: hasAudioTrack
          ? "Video .webm + Audio AI selesai dirender dan siap diunduh."
          : "Video .webm selesai dirender dan siap diunduh.",
      });

      resolve({
        blob,
        mimeType,
        durationSeconds: totalDurationSeconds,
        width,
        height,
        hasAudioTrack,
      });
    };

    // Gambar frame pertama sebelum start agar stream langsung memiliki frame valid.
    let frameCounter = 0;
    syncActiveVideos(0, null);
    drawSceneFrame(activeStageCtx, {
      scene: scenes[0],
      animation: resolvedAnimations[0],
      sceneIndex: 0,
      totalScenes: scenes.length,
      media: loadedMedia[0],
      sceneElapsedSec: 0,
      sceneDurationSec: boundaries[0].duration,
      totalElapsedSec: 0,
      totalDurationSec: totalDurationSeconds,
      aspectRatio: stageAspectRatio,
      showSubtitles,
      cinematic,
      frameIndex: 0,
      tone,
      mouthLevel: resolveMouthLevelForScene(0, 0, boundaries[0].duration),
      staticOverlayCanvas,
    });
    presentFrameToOutput();

    const startTimeMs = performance.now();
    // Timeslice 1000ms mengurangi GC & IPC stall pada main thread saat perekaman real-time.
    recorder.start(1000);
    pushCanvasFrame();

    // Jadwalkan Studio Voice EQ + J-Cut Voiceover + 6 Foley SFX + Procedural BGM Auto-Ducking + Room Tone
    let masterAudioStartSec: number | null = null;
    if (hasAudioTrack && audioCtx && audioDestination) {
      const baseAudioTime = audioCtx.currentTime + 0.03;
      masterAudioStartSec = baseAudioTime;
      const voiceChain = createStudioVoiceChain(
        audioCtx,
        audioDestination,
        cinematic.studioVoiceEq,
      );
      disposeVoiceChain = voiceChain.dispose;

      const voicePlayDurations = new Map<number, number>();
      for (const [sceneIdx, audioBuffer] of decodedAudioBySceneIndex.entries()) {
        const bound = boundaries[sceneIdx];
        if (!bound) {
          continue;
        }
        voicePlayDurations.set(
          sceneIdx,
          audioBuffer.duration / Math.max(0.5, bound.relativePlaybackRate),
        );
      }

      const voiceSchedule = computeJCutVoiceSchedule(
        boundaries,
        voicePlayDurations,
        cinematic.jCutOverlapMs,
      );

      const speechIntervals: SpeechIntervalSec[] = [];
      for (const [sceneIdx, audioBuffer] of decodedAudioBySceneIndex.entries()) {
        const bound = boundaries[sceneIdx];
        const slot = voiceSchedule.get(sceneIdx);
        if (!bound || !slot) {
          continue;
        }
        jCutOffsetBySceneIndex.set(sceneIdx, slot.startSec - bound.start);
        const source = audioCtx.createBufferSource();
        source.buffer = audioBuffer;
        source.playbackRate.value = bound.relativePlaybackRate;
        source.connect(voiceChain.input);
        // Biarkan seluruh AudioBuffer selesai berbicara secara alami (tidak pernah memotong ekor suara!)
        source.start(baseAudioTime + slot.startSec);
        activeAudioSources.push(source);
        speechIntervals.push({
          startSec: slot.startSec,
          endSec: slot.speechEndSec,
        });
      }

      // Jadwalkan SFX Interaktif sinkron momen naskah via Master SFX Bus (-12 dB di bawah narator):
      // Hook & Klimaks (riser_impact), pergantian scene (whoosh lembut), onScreenText & kata kunci (soft_pop)
      if (cinematic.foleySfxEnabled) {
        const sfxBus = createSfxMasterBus(audioCtx, audioDestination);
        disposeSfxBus = sfxBus.dispose;
        const interactiveCues = planInteractiveSceneSfxCues({
          scenes,
          boundaries,
          aspectRatio,
          cinematic,
          speechBoundsBySceneIndex,
        });
        for (const cue of interactiveCues) {
          scheduleFoleySfx(
            audioCtx,
            sfxBus.input,
            cue.type,
            baseAudioTime + cue.atSec,
            cinematic.sfxVolume,
            activeAudioSources,
            cue.relativeWeight,
          );
        }
      }

      // Jadwalkan BGM Prosedural + Dynamic Auto-Ducking + Silence Drop + Music Switch (>45d) + Ambience (-28..-34 dB)
      const silenceDropWindows = computeSilenceDropWindows(
        boundaries,
        cinematic.silenceDropEnabled,
      );
      const bgmSession = scheduleCinematicBgmAndRoomTone({
        audioCtx,
        destination: audioDestination,
        startAtSec: baseAudioTime,
        totalDurationSec: totalDurationSeconds,
        config: cinematic,
        speechIntervals,
        silenceDropWindows,
        registry: activeAudioSources,
      });
      disposeBgmChain = bgmSession.dispose;
    }

    const frameIntervalMs = 1000 / Math.max(15, fps);
    let nextFrameTargetMs = startTimeMs;
    let lastFrameRenderMs = startTimeMs;
    let lastElapsedSec = 0;
    const renderTick = (force = false) => {
      if (aborted) {
        return;
      }

      const nowMs = performance.now();
      // Phase-locked grid pacing (toleransi 3.5ms agar VSync 60Hz yang meleset 0.3ms lebih awal
      // TIDAK melompat ke frame berikutnya dan menyebabkan judder 30fps -> 20fps!)
      if (!force && nowMs < nextFrameTargetMs - 3.5) {
        return;
      }

      lastFrameRenderMs = nowMs;
      while (nextFrameTargetMs <= nowMs + 3.5) {
        nextFrameTargetMs += frameIntervalMs;
      }
      frameCounter += 1;

      // Kunci jam video ke Web Audio Master Clock (sample-accurate) agar suara, lip-sync,
      // subtitle, SFX, dan pergantian scene 100% sinkron tanpa drift!
      let elapsedSec = (nowMs - startTimeMs) / 1000;
      if (
        hasAudioTrack &&
        audioCtx &&
        audioCtx.state === "running" &&
        masterAudioStartSec !== null
      ) {
        const audioElapsed = audioCtx.currentTime - masterAudioStartSec;
        if (Number.isFinite(audioElapsed) && audioElapsed >= 0) {
          elapsedSec = Math.max(lastElapsedSec, audioElapsed);
        }
      } else {
        elapsedSec = Math.max(lastElapsedSec, elapsedSec);
      }
      lastElapsedSec = elapsedSec;

      if (elapsedSec >= totalDurationSeconds) {
        const lastIdx = scenes.length - 1;
        const lastBeats = loadedMediaBeats[lastIdx];
        const lastMedia =
          (lastBeats && lastBeats[lastBeats.length - 1]) ?? loadedMedia[lastIdx];
        drawSceneFrame(activeStageCtx, {
          scene: scenes[lastIdx],
          animation: resolvedAnimations[lastIdx],
          sceneIndex: lastIdx,
          totalScenes: scenes.length,
          media: lastMedia,
          sceneElapsedSec: boundaries[lastIdx].duration,
          sceneDurationSec: boundaries[lastIdx].duration,
          totalElapsedSec: totalDurationSeconds,
          totalDurationSec: totalDurationSeconds,
          aspectRatio: stageAspectRatio,
          showSubtitles,
          cinematic,
          frameIndex: frameCounter,
          tone,
          mouthLevel: 0,
          staticOverlayCanvas,
        });
        presentFrameToOutput();
        pushCanvasFrame();
        onProgress?.({
          phase: "finalizing",
          currentSceneIndex: lastIdx,
          totalScenes: scenes.length,
          elapsedSeconds: totalDurationSeconds,
          totalSeconds: totalDurationSeconds,
          percent: 99,
          label: "Menyusun berkas video .webm...",
        });
        stopLoops();
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
        return;
      }

      let sceneIdx = boundaries.findIndex(
        (bound) => elapsedSec >= bound.start && elapsedSec < bound.end,
      );
      if (sceneIdx === -1) {
        sceneIdx = scenes.length - 1;
      }

      const bound = boundaries[sceneIdx];
      const sceneElapsed = Math.max(0, elapsedSec - bound.start);
      const remainingInScene = bound.end - elapsedSec;
      const transitionWindow = Math.min(
        resolvedAnimations[sceneIdx]?.transitionDurationSec ??
          SCENE_TRANSITION_DURATION_SEC,
        bound.duration * 0.35,
      );
      const hasNextScene = sceneIdx < scenes.length - 1;
      const shouldPrewarmNextVideo =
        hasNextScene && remainingInScene <= transitionWindow + 0.45;
      syncActiveVideos(sceneIdx, shouldPrewarmNextVideo ? sceneIdx + 1 : null);

      if (
        hasNextScene &&
        remainingInScene <= transitionWindow &&
        transitionWindow > 0 &&
        fromCtx &&
        toCtx
      ) {
        const transitionProgress = 1 - remainingInScene / transitionWindow;
        const nextIdx = sceneIdx + 1;
        const currVoiceProg = resolveVoiceProgressForScene(
          sceneIdx,
          sceneElapsed,
          bound.duration,
        );
        const currBeat = resolveLoadedBeatMedia(sceneIdx, currVoiceProg);
        const nextElapsed = Math.max(0, transitionWindow - remainingInScene) * 0.4;
        const nextVoiceProg = resolveVoiceProgressForScene(
          nextIdx,
          nextElapsed,
          boundaries[nextIdx].duration,
        );
        const nextBeat = resolveLoadedBeatMedia(nextIdx, nextVoiceProg);
        drawSceneFrame(fromCtx, {
          scene: scenes[sceneIdx],
          animation: resolvedAnimations[sceneIdx],
          sceneIndex: sceneIdx,
          totalScenes: scenes.length,
          media: currBeat.media,
          mediaNext: currBeat.mediaNext,
          mediaBlendAlpha: currBeat.mediaBlendAlpha,
          sceneElapsedSec: sceneElapsed,
          sceneDurationSec: bound.duration,
          totalElapsedSec: elapsedSec,
          totalDurationSec: totalDurationSeconds,
          aspectRatio: stageAspectRatio,
          showSubtitles,
          cinematic,
          frameIndex: frameCounter,
          tone,
          mouthLevel: resolveMouthLevelForScene(sceneIdx, sceneElapsed, bound.duration),
          voiceProgress: currVoiceProg,
          staticOverlayCanvas,
          skipFilmGrain: true,
        });
        drawSceneFrame(toCtx, {
          scene: scenes[nextIdx],
          animation: resolvedAnimations[nextIdx],
          sceneIndex: nextIdx,
          totalScenes: scenes.length,
          media: nextBeat.media,
          mediaNext: nextBeat.mediaNext,
          mediaBlendAlpha: nextBeat.mediaBlendAlpha,
          sceneElapsedSec: nextElapsed,
          sceneDurationSec: boundaries[nextIdx].duration,
          totalElapsedSec: elapsedSec,
          totalDurationSec: totalDurationSeconds,
          aspectRatio: stageAspectRatio,
          showSubtitles,
          cinematic,
          frameIndex: frameCounter,
          tone,
          mouthLevel: resolveMouthLevelForScene(
            nextIdx,
            nextElapsed,
            boundaries[nextIdx].duration,
          ),
          voiceProgress: nextVoiceProg,
          staticOverlayCanvas,
          skipFilmGrain: true,
        });
        compositeSceneTransition(
          activeStageCtx,
          bufferFrom,
          bufferTo,
          resolvedAnimations[sceneIdx].transitionOut,
          transitionProgress,
        );
      } else {
        const currVoiceProg = resolveVoiceProgressForScene(
          sceneIdx,
          sceneElapsed,
          bound.duration,
        );
        const currBeat = resolveLoadedBeatMedia(sceneIdx, currVoiceProg);
        drawSceneFrame(activeStageCtx, {
          scene: scenes[sceneIdx],
          animation: resolvedAnimations[sceneIdx],
          sceneIndex: sceneIdx,
          totalScenes: scenes.length,
          media: currBeat.media,
          mediaNext: currBeat.mediaNext,
          mediaBlendAlpha: currBeat.mediaBlendAlpha,
          sceneElapsedSec: sceneElapsed,
          sceneDurationSec: bound.duration,
          totalElapsedSec: elapsedSec,
          totalDurationSec: totalDurationSeconds,
          aspectRatio: stageAspectRatio,
          showSubtitles,
          cinematic,
          frameIndex: frameCounter,
          tone,
          mouthLevel: resolveMouthLevelForScene(sceneIdx, sceneElapsed, bound.duration),
          voiceProgress: currVoiceProg,
          staticOverlayCanvas,
          skipFilmGrain: true,
        });
      }

      presentFrameToOutput();
      pushCanvasFrame();

      if (nowMs - lastProgressReportMs >= 1000) {
        lastProgressReportMs = nowMs;
        onProgress?.({
          phase: "rendering",
          currentSceneIndex: sceneIdx,
          totalScenes: scenes.length,
          elapsedSeconds: elapsedSec,
          totalSeconds: totalDurationSeconds,
          percent: Math.min(98, Math.round((elapsedSec / totalDurationSeconds) * 100)),
          label: `Merender Scene ${sceneIdx + 1}/${scenes.length}${hasAudioTrack ? " (+ Audio AI)" : ""} (${formatTimecode(elapsedSec)} / ${formatTimecode(totalDurationSeconds)})`,
        });
      }
    };

    const scheduleRaf = () => {
      rafId = requestAnimationFrame(() => {
        renderTick(false);
        if (!aborted && recorder.state === "recording") {
          scheduleRaf();
        }
      });
    };

    scheduleRaf();
    // Cadangan interval HANYA aktif jika rAF terlewat (mis. tab berpindah fokus) agar tetap menjaga pacing target FPS.
    const fallbackIntervalMs = Math.max(16, Math.round(frameIntervalMs));
    fallbackTimer = setInterval(() => {
      if (performance.now() - lastFrameRenderMs >= frameIntervalMs * 1.6) {
        renderTick(true);
      }
    }, fallbackIntervalMs);
  });
}
