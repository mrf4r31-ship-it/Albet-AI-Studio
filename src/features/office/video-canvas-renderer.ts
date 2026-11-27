import {
  extractInfographicPoints,
  resolveSceneFoleySfx,
  resolveSceneLayoutType,
} from "../../agents/anti-ai-rules.ts";
import {
  AUDIO_SCENE_BREATH_PADDING_SEC,
  computeEffectiveSceneDurationSec,
  resolveRelativeAudioPlaybackRate,
  roundDurationToTenth,
} from "../../agents/audio-duration.ts";
import {
  normalizeCinematicConfig,
  type CinematicProductionConfig,
} from "../../agents/cinematic-types.ts";
import {
  resolveSceneAnimation,
  type AnimationPlanArtifact,
  type CameraMotionPreset,
  type MotionOverlayPreset,
  type SceneAnimationPlan,
  type TextAnimationPreset,
  type TransitionOutPreset,
} from "../../agents/workers/animator.worker.ts";
import type {
  ScriptScene,
  VideoAspectRatio,
  WorkerBriefTone,
} from "../../agents/workers/scriptwriter.worker.ts";
import {
  computeJCutVoiceSchedule,
  createStudioVoiceChain,
  scheduleCinematicBgmAndRoomTone,
  scheduleFoleySfx,
  type SpeechIntervalSec,
} from "./cinematic-audio-engine.ts";
import {
  applyColorGradeOverlay,
  computeHandheldDrift,
  computeVoiceSyncedProgress,
  detectAudioSpeechBounds,
  drawChapterBumperLayer,
  drawChromaticImpactFlash,
  drawFilmGrain,
  drawHookBannerOverlay,
  drawInfographicSlideLayer,
  drawKineticSubtitle,
  drawNotesCalloutLayer,
  type SpeechAudioBounds,
} from "./fx-organic.ts";
import {
  resolveSceneVoiceEmotion,
} from "../../agents/voice-emotion.ts";
import {
  drawProceduralPuppet,
  extractAudioLipSyncEnvelope,
  getMouthLevelAt,
  type LipSyncEnvelope,
} from "./puppet-engine.ts";
import {
  detectSceneIllustrationTheme,
  drawContextualSceneIllustration,
} from "./scene-illustrations.ts";
import { formatTimecode } from "./office-utils.ts";

export const SCENE_TRANSITION_DURATION_SEC = 0.45;

export interface CameraMotionTransform {
  scale: number;
  panXRatio: number;
  panYRatio: number;
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

export function computeCameraMotionTransform(
  cameraMotion: CameraMotionPreset,
  sceneProgress: number,
  sceneElapsedSec: number,
): CameraMotionTransform {
  const p = Math.max(0, Math.min(1, sceneProgress));
  const smoothP = easeInOutSine(p);
  // Opening cinematic punch-in settle (0.48s pertama terasa seperti cut editor pro)
  const punchT = Math.min(1, sceneElapsedSec / 0.48);
  const punchBoost = (1 - easeOutExpo(punchT)) * 0.045;
  const microVert = Math.sin(smoothP * Math.PI) * 0.012;

  switch (cameraMotion) {
    case "ken-burns-in":
      return {
        scale: 1.02 + smoothP * 0.13 + punchBoost,
        panXRatio: Math.sin(smoothP * Math.PI) * 0.012,
        panYRatio: -microVert,
      };
    case "ken-burns-out":
      return {
        scale: 1.15 - smoothP * 0.12 + punchBoost * 0.6,
        panXRatio: -Math.sin(smoothP * Math.PI) * 0.01,
        panYRatio: microVert * 0.8,
      };
    case "pan-left":
      return {
        scale: 1.13 + punchBoost * 0.7,
        panXRatio: 0.052 - smoothP * 0.104,
        panYRatio: -microVert * 0.6,
      };
    case "pan-right":
      return {
        scale: 1.13 + punchBoost * 0.7,
        panXRatio: -0.052 + smoothP * 0.104,
        panYRatio: microVert * 0.6,
      };
    case "pulse": {
      const beat = Math.pow(Math.abs(Math.sin(sceneElapsedSec * 2.4)), 1.6);
      return {
        scale: 1.05 + beat * 0.045 + punchBoost,
        panXRatio: Math.sin(sceneElapsedSec * 1.3) * 0.008,
        panYRatio: Math.cos(sceneElapsedSec * 1.1) * 0.006,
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
  const revealDuration = Math.max(0.55, Math.min(1.6, sceneDurationSec * 0.45));
  const progress = Math.max(0, Math.min(1, sceneElapsedSec / revealDuration));
  const charCount = Math.max(1, Math.ceil(trimmed.length * progress));
  const showCursor =
    progress < 1 || Math.floor(sceneElapsedSec * 3.5) % 2 === 0;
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
  const candidates = includeAudio
    ? [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
      ]
    : ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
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

type LoadedSceneMedia =
  | { kind: "image"; element: HTMLImageElement }
  | { kind: "video"; element: HTMLVideoElement }
  | { kind: "gradient" };

function loadImageWithCors(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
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

function loadVideoWithCors(url: string): Promise<HTMLVideoElement | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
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
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish(null);
    }, 10_000);

    video.onloadeddata = () => {
      finish(video);
    };
    video.onerror = () => {
      finish(null);
    };
    video.src = url;
    video.load();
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
  source: HTMLImageElement | HTMLVideoElement,
  sourceWidth: number,
  sourceHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  zoomScale: number,
  panXRatio = 0,
  panYRatio = 0,
): void {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return;
  }
  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = canvasWidth / canvasHeight;

  let drawW = canvasWidth;
  let drawH = canvasHeight;
  if (sourceRatio > targetRatio) {
    drawH = canvasHeight * zoomScale;
    drawW = drawH * sourceRatio;
  } else {
    drawW = canvasWidth * zoomScale;
    drawH = drawW / sourceRatio;
  }

  const dx = (canvasWidth - drawW) / 2 + panXRatio * canvasWidth;
  const dy = (canvasHeight - drawH) / 2 + panYRatio * canvasHeight;
  ctx.drawImage(source, dx, dy, drawW, drawH);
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

function computeTextEntranceState(
  textAnimation: TextAnimationPreset,
  sceneElapsedSec: number,
): {
  alpha: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  glitchStrength: number;
} {
  switch (textAnimation) {
    case "pop-bounce": {
      const t = Math.min(1, sceneElapsedSec / 0.52);
      // Elastic overshoot curve
      const scale =
        t < 0.6
          ? 0.55 + (t / 0.6) * 0.53
          : t < 0.82
            ? 1.08 - ((t - 0.6) / 0.22) * 0.11
            : 0.97 + ((t - 0.82) / 0.18) * 0.03;
      return {
        alpha: Math.min(1, t * 2.2),
        scale,
        offsetX: 0,
        offsetY: (1 - Math.min(1, t * 1.6)) * 18,
        glitchStrength: 0,
      };
    }
    case "slide-up": {
      const t = Math.min(1, sceneElapsedSec / 0.45);
      const eased = 1 - Math.pow(1 - t, 3);
      return {
        alpha: eased,
        scale: 1,
        offsetX: 0,
        offsetY: (1 - eased) * 42,
        glitchStrength: 0,
      };
    }
    case "typewriter": {
      const t = Math.min(1, sceneElapsedSec / 0.22);
      return {
        alpha: t,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        glitchStrength: 0,
      };
    }
    case "glitch-in": {
      const t = Math.min(1, sceneElapsedSec / 0.45);
      const strength = t < 1 ? 1 - t : 0;
      const jitterX =
        strength > 0 ? Math.sin(sceneElapsedSec * 90) * 10 * strength : 0;
      return {
        alpha: Math.min(1, 0.35 + t * 0.85),
        scale: 1,
        offsetX: jitterX,
        offsetY: 0,
        glitchStrength: strength,
      };
    }
    case "fade-scale": {
      const t = Math.min(1, sceneElapsedSec / 0.6);
      const eased = 1 - Math.pow(1 - t, 2);
      return {
        alpha: eased,
        scale: 0.9 + eased * 0.1,
        offsetX: 0,
        offsetY: 0,
        glitchStrength: 0,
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

function drawSceneFrame(
  ctx: CanvasRenderingContext2D,
  params: {
    scene: ScriptScene;
    animation: SceneAnimationPlan;
    sceneIndex: number;
    totalScenes: number;
    media: LoadedSceneMedia;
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
  },
): void {
  const { width, height } = ctx.canvas;
  const {
    scene,
    animation,
    sceneIndex,
    totalScenes,
    media,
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
  const combinedPanX = camera.panXRatio + drift.xRatio;
  const combinedPanY = camera.panYRatio + drift.yRatio;
  const combinedScale = camera.scale + (cinematic.handheldStrength > 0 ? 0.02 : 0);

  // 1. Visual background (video / image / fallback gradient) dengan kamera Animator AI + Handheld Drift
  ctx.save();
  ctx.translate(
    width / 2 + combinedPanX * width,
    height / 2 + combinedPanY * height,
  );
  if (drift.rotationRad !== 0) {
    ctx.rotate(drift.rotationRad);
  }
  ctx.scale(combinedScale, combinedScale);
  ctx.translate(-width / 2, -height / 2);
  drawGradientBackground(ctx, width, height, preset, sceneProgress);
  ctx.restore();

  if (media.kind === "video") {
    try {
      if (media.element.readyState >= 2) {
        drawMediaCover(
          ctx,
          media.element,
          media.element.videoWidth,
          media.element.videoHeight,
          width,
          height,
          Math.max(1.03, combinedScale),
          combinedPanX,
          combinedPanY,
        );
      }
    } catch {
      // Tetap gunakan fallback gradien bila canvas terkena CORS taint.
    }
  } else if (media.kind === "image") {
    try {
      drawMediaCover(
        ctx,
        media.element,
        media.element.naturalWidth,
        media.element.naturalHeight,
        width,
        height,
        combinedScale,
        combinedPanX,
        combinedPanY,
      );
    } catch {
      // Tetap gunakan fallback gradien bila gagal menggambar gambar.
    }
  }

  // 2. Cinematic vignette & readability scrim + Audio-Reactive Light Leak
  const scrim = ctx.createLinearGradient(0, 0, 0, height);
  scrim.addColorStop(0, "rgba(7, 11, 20, 0.72)");
  scrim.addColorStop(0.35, "rgba(7, 11, 20, 0.24)");
  scrim.addColorStop(0.68, "rgba(7, 11, 20, 0.40)");
  scrim.addColorStop(1, "rgba(7, 11, 20, 0.88)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, width, height);

  // Anamorphic light-leak halus di awal cut + denyut cahaya audio-reactive agar visual terasa hidup
  const introLeakAlpha = Math.max(0, 1 - sceneElapsedSec / 0.55) * 0.22;
  const voiceGlowAlpha = Math.min(0.16, mouthLevel * 0.18);
  if (introLeakAlpha > 0.01 || voiceGlowAlpha > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const leak = ctx.createRadialGradient(
      width * (0.2 + syncedSpeechProgress * 0.6),
      height * 0.22,
      12,
      width * 0.5,
      height * 0.4,
      Math.max(width, height) * 0.62,
    );
    leak.addColorStop(0, `${preset.accent}`);
    leak.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = introLeakAlpha + voiceGlowAlpha;
    ctx.fillStyle = leak;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  applyColorGradeOverlay(ctx, width, height, cinematic.colorGrade);

  // 2b. Motion Overlay dari Animator AI (particles / tech-grid / audio-wave / spotlight)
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

  // 2c. 35mm Organic Film Grain & Chromatic Impact Flash
  drawFilmGrain(ctx, width, height, frameIndex, cinematic.filmGrainStrength);
  if (cinematic.chromaticImpact) {
    drawChromaticImpactFlash(ctx, width, height, sceneElapsedSec);
  }

  // 2d. Ilustrasi Vektor Editorial Kontekstual yang sinkron dengan progres bicara nyata (syncedSpeechProgress)
  if (cinematic.illustrationsEnabled && media.kind === "gradient") {
    const illustrationTheme = detectSceneIllustrationTheme(
      scene,
      sceneIndex,
      totalScenes,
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
  }

  const padX = isPortrait ? 44 : 64;
  const padTop = isPortrait ? 48 : 38;

  // 3. Top HUD: Scene pill & brand / timecode
  ctx.save();
  ctx.font = `600 ${isPortrait ? 20 : 18}px Inter, system-ui, sans-serif`;
  const sceneBadgeText = `SCENE ${String(sceneIndex + 1).padStart(2, "0")}/${String(totalScenes).padStart(2, "0")} · ${scene.label.toUpperCase()}`.slice(
    0,
    46,
  );
  const badgeTextW = ctx.measureText(sceneBadgeText).width;
  const badgeW = Math.min(width - padX * 2 - 150, badgeTextW + 32);
  const badgeH = 38;

  drawRoundedRect(ctx, padX, padTop, badgeW, badgeH, 19);
  ctx.fillStyle = "rgba(10, 15, 27, 0.78)";
  ctx.fill();
  ctx.strokeStyle = "rgba(167, 139, 250, 0.55)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#ede9fe";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(sceneBadgeText, padX + 16, padTop + badgeH / 2, badgeW - 32);

  // Top-right timecode pill
  const timeText = `${formatTimecode(totalElapsedSec)} / ${formatTimecode(totalDurationSec)}`;
  ctx.font = `600 ${isPortrait ? 20 : 18}px ui-monospace, SFMono-Regular, monospace`;
  const timeW = ctx.measureText(timeText).width + 28;
  drawRoundedRect(ctx, width - padX - timeW, padTop, timeW, badgeH, 19);
  ctx.fillStyle = "rgba(10, 15, 27, 0.78)";
  ctx.fill();
  ctx.strokeStyle = "rgba(34, 211, 238, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#a5f3fc";
  ctx.textAlign = "center";
  ctx.fillText(timeText, width - padX - timeW / 2, padTop + badgeH / 2);
  ctx.restore();

  // 3b. Hook Banner Retensi pada Scene 1 (0 - 2.4 detik · badge hook unik tanpa duplikasi teks utama)
  if (sceneIndex === 0 && cinematic.showHookBanner && scene.onScreenText.trim()) {
    drawHookBannerOverlay(
      ctx,
      width,
      padX,
      padTop,
      isPortrait,
      "HOOK · 3 DETIK PERTAMA",
      sceneElapsedSec,
    );
  }

  // 4. Layout Visual Scene: Infographic Slide / Chapter Bumper / Notes Callout / Fullscreen Headline
  const layoutType = resolveSceneLayoutType(
    scene,
    sceneIndex,
    totalScenes,
    aspectRatio,
  );

  if (layoutType === "infographic_slide") {
    drawInfographicSlideLayer(ctx, {
      width,
      height,
      padX,
      isPortrait,
      title: scene.onScreenText || scene.label,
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
      headline: scene.onScreenText,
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
      headline: scene.onScreenText,
      narration: scene.narration,
      accentColor: preset.accent,
      sceneElapsedSec,
    });
  } else if (scene.onScreenText.trim()) {
    const textAnimState = computeTextEntranceState(
      animation.textAnimation,
      sceneElapsedSec,
    );
    const displayHeadline =
      animation.textAnimation === "typewriter"
        ? (() => {
            const tw = computeTypewriterText(
              scene.onScreenText,
              sceneElapsedSec,
              sceneDurationSec,
            );
            return tw.showCursor ? `${tw.visibleText}|` : tw.visibleText;
          })()
        : scene.onScreenText;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, textAnimState.alpha));
    const titleFontSize = isPortrait ? 44 : 46;
    ctx.font = `800 ${titleFontSize}px Inter, system-ui, sans-serif`;
    const maxCardW = width - padX * 2;
    const textMaxW = maxCardW - 56;
    const lines = wrapCanvasText(ctx, displayHeadline, textMaxW, 4);
    const lineHeight = Math.round(titleFontSize * 1.24);
    const cardPaddingY = isPortrait ? 34 : 28;
    const cardH = lines.length * lineHeight + cardPaddingY * 2 + 24;
    const centerY = isPortrait ? height * 0.36 : height * 0.34;

    ctx.translate(
      width / 2 + textAnimState.offsetX,
      centerY + textAnimState.offsetY,
    );
    ctx.scale(textAnimState.scale, textAnimState.scale);
    ctx.translate(-width / 2, -centerY);

    const cardY = centerY - cardH / 2;

    drawRoundedRect(ctx, padX, cardY, maxCardW, cardH, 24);
    ctx.fillStyle = "rgba(8, 13, 24, 0.68)";
    ctx.fill();
    ctx.strokeStyle =
      textAnimState.glitchStrength > 0.1
        ? "rgba(34, 211, 238, 0.72)"
        : "rgba(167, 139, 250, 0.42)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Accent bar wipe-in mengikuti progres bicara
    drawRoundedRect(ctx, width / 2 - 48, cardY + 18, 96, 5, 3);
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fill();
    drawRoundedRect(
      ctx,
      width / 2 - 48,
      cardY + 18,
      Math.max(18, 96 * Math.min(1, 0.2 + syncedSpeechProgress * 0.8)),
      5,
      3,
    );
    ctx.fillStyle = preset.accent;
    ctx.fill();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lines.forEach((line, idx) => {
      const y = cardY + cardPaddingY + 22 + lineHeight * idx + lineHeight / 2;
      if (textAnimState.glitchStrength > 0.05) {
        const shift = 5 * textAnimState.glitchStrength;
        ctx.fillStyle = "rgba(34, 211, 238, 0.8)";
        ctx.fillText(line, width / 2 - shift, y, textMaxW);
        ctx.fillStyle = "rgba(232, 121, 249, 0.8)";
        ctx.fillText(line, width / 2 + shift, y, textMaxW);
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillText(line, width / 2, y, textMaxW);
    });
    ctx.restore();
  }

  // 5. Subtitle (Kinetic Word-by-Word Editorial / Glow / Lower-Third / Classic Pill — 100% sinkron suara!)
  if (showSubtitles && scene.narration.trim()) {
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
      });
    } else {
      const activeSubtitle = getActiveSubtitleChunk(
        scene.narration,
        syncedSpeechProgress,
        isPortrait ? 7 : 11,
      );
      if (activeSubtitle) {
        ctx.save();
        const subFontSize = isPortrait ? 28 : 26;
        ctx.font = `600 ${subFontSize}px Inter, system-ui, sans-serif`;
        const maxSubW = width - padX * 2 - 48;
        const subLines = wrapCanvasText(ctx, activeSubtitle, maxSubW, 3);
        const subLineHeight = Math.round(subFontSize * 1.32);
        const pillPadX = 30;
        const pillPadY = 20;
        const measuredMax = Math.max(
          ...subLines.map((line) => ctx.measureText(line).width),
        );
        const pillW = Math.min(width - padX * 2, measuredMax + pillPadX * 2);
        const pillH = subLines.length * subLineHeight + pillPadY * 2;
        const pillX = (width - pillW) / 2;
        const pillY = height - (isPortrait ? 150 : 96) - pillH;

        drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 18);
        ctx.fillStyle = "rgba(5, 9, 18, 0.84)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        subLines.forEach((line, idx) => {
          const y = pillY + pillPadY + subLineHeight * idx + subLineHeight / 2;
          ctx.fillText(line, width / 2, y, maxSubW);
        });
        ctx.restore();
      }
    }
  }

  // 5b. Karakter Kartun 2D Lip-Sync (jika diaktifkan)
  if (cinematic.puppetPreset !== "none") {
    const emotion = resolveSceneVoiceEmotion(scene, tone);
    drawProceduralPuppet(ctx, {
      preset: cinematic.puppetPreset,
      width,
      height,
      isPortrait,
      elapsedSec: totalElapsedSec,
      mouthLevel,
      emotion,
      accentColor: preset.accent,
    });
  }

  // 6. Brand footer & timeline progress hairline
  ctx.save();
  ctx.font = `600 ${isPortrait ? 18 : 15}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = "rgba(226, 232, 240, 0.72)";
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText("ALBET AI STUDIO", padX, height - 30);

  if (
    (scene.media?.source === "pexels" || scene.media?.source === "pixabay") &&
    scene.media.photographer
  ) {
    const providerLabel =
      scene.media.source === "pixabay" ? "Pixabay" : "Pexels";
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(148, 163, 184, 0.72)";
    ctx.fillText(
      `B-Roll: ${scene.media.photographer} / ${providerLabel}`,
      width - padX,
      height - 30,
    );
  }

  // Timeline bar at bottom edge
  const barH = 8;
  const barY = height - barH;
  ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
  ctx.fillRect(0, barY, width, barH);

  const totalRatio =
    totalDurationSec > 0 ? Math.min(1, totalElapsedSec / totalDurationSec) : 0;
  const barGrad = ctx.createLinearGradient(0, barY, width, barY);
  barGrad.addColorStop(0, "#8b5cf6");
  barGrad.addColorStop(1, "#22d3ee");
  ctx.fillStyle = barGrad;
  ctx.fillRect(0, barY, width * totalRatio, barH);
  ctx.restore();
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
  const eased =
    p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  if (transition === "crossfade") {
    ctx.globalAlpha = 1;
    ctx.drawImage(fromCanvas, 0, 0, width, height);
    ctx.globalAlpha = eased;
    ctx.drawImage(toCanvas, 0, 0, width, height);
  } else if (transition === "slide-left") {
    const shiftX = eased * width;
    ctx.drawImage(fromCanvas, -shiftX, 0, width, height);
    ctx.drawImage(toCanvas, width - shiftX, 0, width, height);
  } else if (transition === "zoom-blur") {
    const outScale = 1 + eased * 0.16;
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

    const inScale = 0.94 + eased * 0.06;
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
    const bloomAlpha = Math.sin(p * Math.PI) * 0.24;
    if (bloomAlpha > 0.01) {
      ctx.globalAlpha = 1;
      const bloom = ctx.createRadialGradient(
        width / 2,
        height / 2,
        0,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.6,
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
    const flashAlpha = Math.sin(p * Math.PI) * 0.85;
    if (flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(224, 242, 254, ${flashAlpha.toFixed(2)})`;
      ctx.fillRect(0, 0, width, height);
    }
  }

  ctx.restore();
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

  const resolvedAnimations: SceneAnimationPlan[] = scenes.map((scene, idx) =>
    resolveSceneAnimation(scene, idx, scenes.length, {
      animationPlan,
      tone,
    }),
  );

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

  // Preload media per scene (fallback aman ke gradient jika CORS/load gagal)
  const loadedMedia: LoadedSceneMedia[] = [];
  for (let i = 0; i < scenes.length; i += 1) {
    if (signal?.aborted) {
      throw new Error("Render video dibatalkan oleh pengguna.");
    }
    const scene = scenes[i];
    if (scene.media?.url && scene.media.kind === "image") {
      const img = await loadImageWithCors(scene.media.url);
      loadedMedia.push(img ? { kind: "image", element: img } : { kind: "gradient" });
    } else if (scene.media?.url && scene.media.kind === "video") {
      const vid = await loadVideoWithCors(scene.media.url);
      if (vid) {
        loadedMedia.push({ kind: "video", element: vid });
      } else if (scene.media.previewImageUrl) {
        const previewImg = await loadImageWithCors(scene.media.previewImageUrl);
        loadedMedia.push(
          previewImg ? { kind: "image", element: previewImg } : { kind: "gradient" },
        );
      } else {
        loadedMedia.push({ kind: "gradient" });
      }
    } else {
      loadedMedia.push({ kind: "gradient" });
    }
  }

  // Decode audio AI per scene + siapkan mixer Studio Voice EQ, Foley SFX, BGM Ducking & Room Tone
  let audioCtx: AudioContext | null = null;
  let audioDestination: MediaStreamAudioDestinationNode | null = null;
  const decodedAudioBySceneIndex = new Map<number, AudioBuffer>();
  const activeAudioSources: AudioScheduledSourceNode[] = [];
  let disposeVoiceChain: (() => void) | null = null;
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
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    if (audioCtx) {
      void audioCtx.close();
    }
    throw new Error("Gagal membuat konteks 2D HTML5 Canvas.");
  }

  // Buffer offscreen reusable untuk komposisi transisi antar-scene (tanpa alokasi per frame)
  const bufferFrom = document.createElement("canvas");
  bufferFrom.width = width;
  bufferFrom.height = height;
  const fromCtx = bufferFrom.getContext("2d");

  const bufferTo = document.createElement("canvas");
  bufferTo.width = width;
  bufferTo.height = height;
  const toCtx = bufferTo.getContext("2d");

  const canvasStream = canvas.captureStream(fps);
  const combinedStream =
    hasAudioTrack && audioDestination
      ? new MediaStream([
          ...canvasStream.getVideoTracks(),
          ...audioDestination.stream.getAudioTracks(),
        ])
      : canvasStream;

  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: aspectRatio === "16:9" ? 4_000_000 : 3_200_000,
    ...(hasAudioTrack ? { audioBitsPerSecond: 128_000 } : {}),
  });

  const recordedChunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      recordedChunks.push(event.data);
    }
  };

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
  // Ekstrak envelope amplitudo RMS untuk Lip-Sync 2D Puppet & Audio-Reactive Glow
  for (const [sceneIdx, audioBuffer] of decodedAudioBySceneIndex.entries()) {
    lipSyncBySceneIndex.set(sceneIdx, extractAudioLipSyncEnvelope(audioBuffer));
  }

  const speechBoundsBySceneIndex = new Map<number, SpeechAudioBounds>();
  for (const [sceneIdx, audioBuffer] of decodedAudioBySceneIndex.entries()) {
    const bound = boundaries[sceneIdx];
    const rate = Math.max(0.5, bound?.relativePlaybackRate ?? 1);
    const rawBounds = detectAudioSpeechBounds(audioBuffer);
    speechBoundsBySceneIndex.set(sceneIdx, {
      speechStartSec: rawBounds.speechStartSec / rate,
      speechEndSec: rawBounds.speechEndSec / rate,
    });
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
    // Fallback osilasi bicara halus bila scene tanpa berkas audio
    return sceneElapsed < Math.max(0.2, sceneDuration - 0.35)
      ? 0.25 + 0.55 * Math.abs(Math.sin(sceneElapsed * 11.4) * Math.cos(sceneElapsed * 4.7))
      : 0;
  };

  let activeVideoIndex = -1;
  const syncActiveVideo = (sceneIdx: number) => {
    if (activeVideoIndex === sceneIdx) {
      return;
    }
    if (activeVideoIndex >= 0) {
      const prev = loadedMedia[activeVideoIndex];
      if (prev?.kind === "video") {
        prev.element.pause();
      }
    }
    activeVideoIndex = sceneIdx;
    const next = loadedMedia[sceneIdx];
    if (next?.kind === "video") {
      next.element.currentTime = 0;
      void next.element.play().catch(() => {
        // Abaikan jika browser menolak autoplay offscreen.
      });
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
    for (const item of loadedMedia) {
      if (item.kind === "video") {
        item.element.pause();
        item.element.removeAttribute("src");
        item.element.load();
      }
    }
    for (const track of canvasStream.getTracks()) {
      track.stop();
    }
    for (const track of combinedStream.getTracks()) {
      track.stop();
    }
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
    syncActiveVideo(0);
    drawSceneFrame(ctx, {
      scene: scenes[0],
      animation: resolvedAnimations[0],
      sceneIndex: 0,
      totalScenes: scenes.length,
      media: loadedMedia[0],
      sceneElapsedSec: 0,
      sceneDurationSec: boundaries[0].duration,
      totalElapsedSec: 0,
      totalDurationSec: totalDurationSeconds,
      aspectRatio,
      showSubtitles,
      cinematic,
      frameIndex: 0,
      tone,
      mouthLevel: resolveMouthLevelForScene(0, 0, boundaries[0].duration),
    });

    const startTimeMs = performance.now();
    recorder.start(250);

    // Jadwalkan Studio Voice EQ + J-Cut Voiceover + 6 Foley SFX + Procedural BGM Auto-Ducking + Room Tone
    if (hasAudioTrack && audioCtx && audioDestination) {
      const baseAudioTime = audioCtx.currentTime + 0.03;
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

      // Jadwalkan 9 Foley SFX per scene + Soft-Pop sinkron pada kemunculan poin Infographic Slide!
      if (cinematic.foleySfxEnabled) {
        for (let i = 0; i < scenes.length; i += 1) {
          const bound = boundaries[i];
          if (!bound) {
            continue;
          }
          const sfxType = resolveSceneFoleySfx(
            scenes[i],
            i,
            scenes.length,
            aspectRatio,
          );
          if (sfxType !== "none") {
            scheduleFoleySfx(
              audioCtx,
              audioDestination,
              sfxType,
              baseAudioTime + bound.start,
              cinematic.sfxVolume,
              activeAudioSources,
            );
          }

          // Poin infografis ke-2, ke-3, ke-4 juga mendapat tactile soft_pop halus tepat saat muncul
          const layout = resolveSceneLayoutType(scenes[i], i, scenes.length, aspectRatio);
          if (layout === "infographic_slide") {
            const pts = extractInfographicPoints(scenes[i]);
            const bounds = speechBoundsBySceneIndex.get(i);
            const speechStart = bounds?.speechStartSec ?? 0.08;
            const speechSpan = bounds
              ? Math.max(0.5, bounds.speechEndSec - bounds.speechStartSec)
              : Math.max(0.6, bound.duration - 0.35);
            for (let pIdx = 1; pIdx < pts.length; pIdx += 1) {
              const pointWhen =
                bound.start + speechStart + (pIdx / pts.length) * speechSpan * 0.82;
              if (pointWhen < bound.end - 0.15) {
                scheduleFoleySfx(
                  audioCtx,
                  audioDestination,
                  "soft_pop",
                  baseAudioTime + pointWhen,
                  Math.min(0.6, cinematic.sfxVolume * 0.65),
                  activeAudioSources,
                );
              }
            }
          }
        }
      }

      // Jadwalkan BGM Prosedural + Dynamic Auto-Ducking + Room Tone (-37 dB)
      const bgmSession = scheduleCinematicBgmAndRoomTone({
        audioCtx,
        destination: audioDestination,
        startAtSec: baseAudioTime,
        totalDurationSec: totalDurationSeconds,
        config: cinematic,
        speechIntervals,
        registry: activeAudioSources,
      });
      disposeBgmChain = bgmSession.dispose;
    }

    const renderTick = () => {
      if (aborted) {
        return;
      }

      frameCounter += 1;
      const nowMs = performance.now();
      const elapsedSec = (nowMs - startTimeMs) / 1000;

      if (elapsedSec >= totalDurationSeconds) {
        const lastIdx = scenes.length - 1;
        drawSceneFrame(ctx, {
          scene: scenes[lastIdx],
          animation: resolvedAnimations[lastIdx],
          sceneIndex: lastIdx,
          totalScenes: scenes.length,
          media: loadedMedia[lastIdx],
          sceneElapsedSec: boundaries[lastIdx].duration,
          sceneDurationSec: boundaries[lastIdx].duration,
          totalElapsedSec: totalDurationSeconds,
          totalDurationSec: totalDurationSeconds,
          aspectRatio,
          showSubtitles,
          cinematic,
          frameIndex: frameCounter,
          tone,
          mouthLevel: 0,
        });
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

      syncActiveVideo(sceneIdx);
      const bound = boundaries[sceneIdx];
      const sceneElapsed = Math.max(0, elapsedSec - bound.start);
      const remainingInScene = bound.end - elapsedSec;
      const transitionWindow = Math.min(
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
        drawSceneFrame(fromCtx, {
          scene: scenes[sceneIdx],
          animation: resolvedAnimations[sceneIdx],
          sceneIndex: sceneIdx,
          totalScenes: scenes.length,
          media: loadedMedia[sceneIdx],
          sceneElapsedSec: sceneElapsed,
          sceneDurationSec: bound.duration,
          totalElapsedSec: elapsedSec,
          totalDurationSec: totalDurationSeconds,
          aspectRatio,
          showSubtitles,
          cinematic,
          frameIndex: frameCounter,
          tone,
          mouthLevel: resolveMouthLevelForScene(sceneIdx, sceneElapsed, bound.duration),
          voiceProgress: resolveVoiceProgressForScene(sceneIdx, sceneElapsed, bound.duration),
        });
        drawSceneFrame(toCtx, {
          scene: scenes[nextIdx],
          animation: resolvedAnimations[nextIdx],
          sceneIndex: nextIdx,
          totalScenes: scenes.length,
          media: loadedMedia[nextIdx],
          sceneElapsedSec: Math.max(0, transitionWindow - remainingInScene) * 0.4,
          sceneDurationSec: boundaries[nextIdx].duration,
          totalElapsedSec: elapsedSec,
          totalDurationSec: totalDurationSeconds,
          aspectRatio,
          showSubtitles,
          cinematic,
          frameIndex: frameCounter,
          tone,
          mouthLevel: resolveMouthLevelForScene(
            nextIdx,
            Math.max(0, transitionWindow - remainingInScene) * 0.4,
            boundaries[nextIdx].duration,
          ),
          voiceProgress: resolveVoiceProgressForScene(
            nextIdx,
            Math.max(0, transitionWindow - remainingInScene) * 0.4,
            boundaries[nextIdx].duration,
          ),
        });
        compositeSceneTransition(
          ctx,
          bufferFrom,
          bufferTo,
          resolvedAnimations[sceneIdx].transitionOut,
          transitionProgress,
        );
      } else {
        drawSceneFrame(ctx, {
          scene: scenes[sceneIdx],
          animation: resolvedAnimations[sceneIdx],
          sceneIndex: sceneIdx,
          totalScenes: scenes.length,
          media: loadedMedia[sceneIdx],
          sceneElapsedSec: sceneElapsed,
          sceneDurationSec: bound.duration,
          totalElapsedSec: elapsedSec,
          totalDurationSec: totalDurationSeconds,
          aspectRatio,
          showSubtitles,
          cinematic,
          frameIndex: frameCounter,
          tone,
          mouthLevel: resolveMouthLevelForScene(sceneIdx, sceneElapsed, bound.duration),
          voiceProgress: resolveVoiceProgressForScene(sceneIdx, sceneElapsed, bound.duration),
        });
      }

      if (nowMs - lastProgressReportMs >= 200) {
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
        renderTick();
        if (!aborted && recorder.state === "recording") {
          scheduleRaf();
        }
      });
    };

    scheduleRaf();
    // Cadangan interval ringan jika rAF melambat saat tab tidak fokus.
    fallbackTimer = setInterval(renderTick, Math.round(1000 / Math.min(fps, 15)));
  });
}
