export const AUDIO_SCENE_BREATH_PADDING_SEC = 0.35;
export const MIN_EFFECTIVE_SCENE_DURATION_SEC = 1;

const MIN_TTS_RATE = 0.8;
const MAX_TTS_RATE = 1.3;
const MIN_PLAYBACK_RATE = 0.5;
const MAX_PLAYBACK_RATE = 2.0;

function clampTtsSpeed(rate: number): number {
  if (!Number.isFinite(rate)) {
    return 1.0;
  }
  return Number(Math.max(MIN_TTS_RATE, Math.min(MAX_TTS_RATE, rate)).toFixed(2));
}

export function roundDurationToTenth(seconds: number): number {
  if (!Number.isFinite(seconds)) {
    return 0;
  }
  return Math.round(seconds * 10) / 10;
}

export function formatSceneDurationSeconds(seconds: number): string {
  const safe = Math.max(0, roundDurationToTenth(seconds));
  return Number.isInteger(safe) ? `${safe}d` : `${safe.toFixed(1)}d`;
}

export interface RelativeAudioPlaybackRateOptions {
  targetRate?: number;
  bakedRate?: number;
  preserveNaturalRate?: boolean;
  explicitPlaybackRate?: number;
}

export function resolveRelativeAudioPlaybackRate(
  options: RelativeAudioPlaybackRateOptions = {},
): number {
  if (
    options.explicitPlaybackRate !== undefined &&
    Number.isFinite(options.explicitPlaybackRate) &&
    options.explicitPlaybackRate > 0
  ) {
    return Math.max(
      MIN_PLAYBACK_RATE,
      Math.min(MAX_PLAYBACK_RATE, options.explicitPlaybackRate),
    );
  }

  if (options.preserveNaturalRate) {
    return 1.0;
  }

  const target = clampTtsSpeed(options.targetRate ?? 1.0);
  const baked =
    options.bakedRate !== undefined &&
    Number.isFinite(options.bakedRate) &&
    options.bakedRate > 0
      ? clampTtsSpeed(options.bakedRate)
      : 1.0;

  return Math.max(MIN_PLAYBACK_RATE, Math.min(MAX_PLAYBACK_RATE, target / baked));
}

export interface EffectiveSceneDurationOptions
  extends RelativeAudioPlaybackRateOptions {
  fallbackDurationSec: number;
  audioDurationSec?: number | null;
  breathPaddingSec?: number;
}

/**
 * Menghitung durasi efektif sebuah scene agar tersinkronisasi dengan durasi asli audio:
 * `Math.ceil((audioDuration / relativePlaybackRate + 0.35) * 10) / 10`
 * (minimal 1 detik, sehingga voiceover tidak pernah terpotong dan tanpa jeda kosong berlebih).
 */
export function computeEffectiveSceneDurationSec(
  options: EffectiveSceneDurationOptions,
): number {
  if (
    options.audioDurationSec !== undefined &&
    options.audioDurationSec !== null &&
    Number.isFinite(options.audioDurationSec) &&
    options.audioDurationSec > 0
  ) {
    const relativeRate = resolveRelativeAudioPlaybackRate(options);
    const padding =
      options.breathPaddingSec !== undefined &&
      Number.isFinite(options.breathPaddingSec) &&
      options.breathPaddingSec >= 0
        ? options.breathPaddingSec
        : AUDIO_SCENE_BREATH_PADDING_SEC;
    const rawSec = options.audioDurationSec / relativeRate + padding;
    const ceiledTenth = Math.ceil(rawSec * 10 - 1e-9) / 10;
    return Math.max(MIN_EFFECTIVE_SCENE_DURATION_SEC, ceiledTenth);
  }

  const fallback = Number.isFinite(options.fallbackDurationSec)
    ? options.fallbackDurationSec
    : MIN_EFFECTIVE_SCENE_DURATION_SEC;
  return Math.max(MIN_EFFECTIVE_SCENE_DURATION_SEC, fallback);
}

/**
 * Menghitung durasi audio langsung dari header RIFF/WAVE PCM (seperti WAV 24kHz Gemini TTS)
 * secara deterministik tanpa membutuhkan AudioContext maupun DOM.
 */
export function parseWavDurationSeconds(bytes: Uint8Array): number | null {
  if (bytes.byteLength < 44) {
    return null;
  }
  const isRiff =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45;
  if (!isRiff) {
    return null;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;

  while (offset + 8 <= bytes.byteLength) {
    const chunkId = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3],
    );
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkDataStart = offset + 8;

    if (chunkId === "fmt " && chunkSize >= 16 && chunkDataStart + 12 <= bytes.byteLength) {
      byteRate = view.getUint32(chunkDataStart + 8, true);
    } else if (chunkId === "data") {
      const availableBytes = Math.max(0, bytes.byteLength - chunkDataStart);
      dataSize = chunkSize > 0 ? Math.min(chunkSize, availableBytes) : availableBytes;
      if (byteRate > 0) {
        break;
      }
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    const nextOffset = chunkDataStart + paddedSize;
    if (nextOffset <= offset) {
      break;
    }
    offset = nextOffset;
  }

  if (byteRate <= 0 || dataSize <= 0) {
    return null;
  }
  const duration = dataSize / byteRate;
  return Number.isFinite(duration) && duration > 0 ? duration : null;
}

interface DecodedAudioBufferLike {
  duration: number;
}

interface AudioContextLike {
  decodeAudioData(audioData: ArrayBuffer): Promise<DecodedAudioBufferLike>;
  close(): Promise<void>;
}

type AudioContextConstructorLike = new () => AudioContextLike;

interface HtmlAudioElementLike {
  preload: string;
  src: string;
  duration: number;
  currentTime: number;
  onloadedmetadata: (() => void) | null;
  ondurationchange: (() => void) | null;
  onerror: (() => void) | null;
  pause(): void;
  removeAttribute(name: string): void;
  load(): void;
}

type HtmlAudioConstructorLike = new () => HtmlAudioElementLike;

function measureDurationViaHtmlAudio(
  blob: Blob,
  existingObjectUrl?: string,
  timeoutMs = 5_000,
): Promise<number | null> {
  const AudioCtor =
    typeof globalThis !== "undefined"
      ? (globalThis as unknown as { Audio?: HtmlAudioConstructorLike }).Audio
      : undefined;
  if (typeof AudioCtor !== "function") {
    return Promise.resolve(null);
  }

  let tempUrl: string | null = null;
  const srcUrl =
    existingObjectUrl && existingObjectUrl.trim().length > 0
      ? existingObjectUrl
      : typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
        ? (tempUrl = URL.createObjectURL(blob))
        : "";

  if (!srcUrl) {
    return Promise.resolve(null);
  }

  return new Promise<number | null>((resolve) => {
    const audio = new AudioCtor();
    audio.preload = "metadata";
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.ondurationchange = null;
      audio.onerror = null;
      try {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      } catch {
        // Abaikan error cleanup elemen audio.
      }
      if (
        tempUrl &&
        typeof URL !== "undefined" &&
        typeof URL.revokeObjectURL === "function"
      ) {
        URL.revokeObjectURL(tempUrl);
        tempUrl = null;
      }
    };

    const finish = (value: number | null) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolve(
        value !== null && Number.isFinite(value) && value > 0 ? value : null,
      );
    };

    const timer = setTimeout(() => finish(null), timeoutMs);

    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        finish(audio.duration);
        return;
      }
      // Beberapa berkas WebM/MediaRecorder melaporkan Infinity sampai durationchange/seek.
      if (audio.duration === Number.POSITIVE_INFINITY) {
        audio.ondurationchange = () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            finish(audio.duration);
          }
        };
        try {
          audio.currentTime = 1e6;
        } catch {
          finish(null);
        }
        return;
      }
      finish(null);
    };

    audio.onerror = () => {
      finish(null);
    };

    audio.src = srcUrl;
    try {
      audio.load();
    } catch {
      finish(null);
    }
  });
}

/**
 * Mengukur durasi asli berkas audio (WAV/MP3/WebM/OGG/M4A) secara akurat:
 * 1) Parser header RIFF/WAVE deterministik (instan untuk Gemini WAV)
 * 2) Web Audio API `AudioContext.decodeAudioData`
 * 3) Fallback `HTMLAudioElement.onloadedmetadata`
 */
export async function measureAudioBlobDuration(
  blob: Blob,
  existingObjectUrl?: string,
): Promise<number | null> {
  if (!blob || blob.size === 0) {
    return null;
  }

  let arrayBuffer: ArrayBuffer | null = null;
  try {
    arrayBuffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const wavDuration = parseWavDurationSeconds(bytes);
    if (wavDuration !== null) {
      return wavDuration;
    }
  } catch {
    arrayBuffer = null;
  }

  const AudioContextCtor =
    typeof globalThis !== "undefined"
      ? ((globalThis as unknown as {
          AudioContext?: AudioContextConstructorLike;
          webkitAudioContext?: AudioContextConstructorLike;
        }).AudioContext ??
        (globalThis as unknown as {
          webkitAudioContext?: AudioContextConstructorLike;
        }).webkitAudioContext)
      : undefined;

  if (arrayBuffer && typeof AudioContextCtor === "function") {
    let ctx: AudioContextLike | null = null;
    try {
      ctx = new AudioContextCtor();
      const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
        return decoded.duration;
      }
    } catch {
      // Lanjut ke fallback HTMLAudioElement.onloadedmetadata.
    } finally {
      if (ctx) {
        void ctx.close().catch(() => {
          // Abaikan error penutupan AudioContext.
        });
      }
    }
  }

  return measureDurationViaHtmlAudio(blob, existingObjectUrl);
}

export interface SceneDurationInput {
  sceneNumber: number;
  durationSeconds: number;
}

export interface SceneAudioDurationMeta {
  durationSeconds?: number;
  bakedRate?: number;
  preserveNaturalRate?: boolean;
  explicitPlaybackRate?: number;
  objectUrl?: string;
}

export interface EffectiveSceneRange {
  sceneNumber: number;
  startSecond: number;
  endSecond: number;
  durationSeconds: number;
  scriptDurationSeconds: number;
  audioDurationSeconds?: number;
  isAudioSynced: boolean;
  relativePlaybackRate: number;
}

export function computeEffectiveSceneRanges(
  scenes: readonly SceneDurationInput[],
  options: {
    sceneAudioMeta?: Readonly<Record<number, SceneAudioDurationMeta | undefined>>;
    measuredAudioDurationsByScene?: Readonly<Record<number, number | undefined>>;
    ttsRate?: number;
    breathPaddingSec?: number;
  } = {},
): {
  ranges: EffectiveSceneRange[];
  totalDurationSeconds: number;
  syncedSceneCount: number;
} {
  let cursor = 0;
  let syncedSceneCount = 0;
  const ranges: EffectiveSceneRange[] = [];

  for (const scene of scenes) {
    const meta = options.sceneAudioMeta?.[scene.sceneNumber];
    const measuredDuration =
      meta?.durationSeconds !== undefined &&
      Number.isFinite(meta.durationSeconds) &&
      meta.durationSeconds > 0
        ? meta.durationSeconds
        : options.measuredAudioDurationsByScene?.[scene.sceneNumber];

    const hasAudioDuration =
      measuredDuration !== undefined &&
      Number.isFinite(measuredDuration) &&
      measuredDuration > 0;

    const relativePlaybackRate = resolveRelativeAudioPlaybackRate({
      targetRate: options.ttsRate,
      bakedRate: meta?.bakedRate,
      preserveNaturalRate: meta?.preserveNaturalRate,
      explicitPlaybackRate: meta?.explicitPlaybackRate,
    });

    const scriptDuration = Math.max(
      MIN_EFFECTIVE_SCENE_DURATION_SEC,
      Number.isFinite(scene.durationSeconds)
        ? Math.round(scene.durationSeconds)
        : MIN_EFFECTIVE_SCENE_DURATION_SEC,
    );

    const durationSeconds = computeEffectiveSceneDurationSec({
      fallbackDurationSec: scriptDuration,
      audioDurationSec: hasAudioDuration ? measuredDuration : undefined,
      explicitPlaybackRate: relativePlaybackRate,
      breathPaddingSec: options.breathPaddingSec,
    });

    if (hasAudioDuration) {
      syncedSceneCount += 1;
    }

    const startSecond = roundDurationToTenth(cursor);
    const endSecond = roundDurationToTenth(startSecond + durationSeconds);
    cursor = endSecond;

    ranges.push({
      sceneNumber: scene.sceneNumber,
      startSecond,
      endSecond,
      durationSeconds,
      scriptDurationSeconds: scriptDuration,
      ...(hasAudioDuration ? { audioDurationSeconds: measuredDuration } : {}),
      isAudioSynced: hasAudioDuration,
      relativePlaybackRate,
    });
  }

  return {
    ranges,
    totalDurationSeconds:
      ranges.length > 0 ? ranges[ranges.length - 1].endSecond : 0,
    syncedSceneCount,
  };
}
