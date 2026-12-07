import type { TaskError } from "./agent-types.ts";
import { parseWavDurationSeconds } from "./audio-duration.ts";
import {
  GEMINI_API_BASE_URL,
  getGeminiApiKey,
  type GeminiStorageLike,
} from "./gemini-client.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import {
  DEFAULT_NEURAL_VOICE_ID,
  generateSceneNeuralAudio,
  neuralAudioCacheStore,
  type NeuralAudioCacheStore,
  type NeuralSceneAudioAsset,
  type NeuralVoiceId,
} from "./neural-tts-client.ts";
import {
  getVoiceEmotionMeta,
  isValidVoiceEmotion,
  mapToneToDefaultVoiceEmotion,
  normalizeVoiceDirection,
  type VoiceEmotion,
} from "./voice-emotion.ts";
import type { WorkerBriefTone } from "./workers/scriptwriter.worker.ts";

export const GEMINI_TTS_PREFS_STORAGE_KEY = "albet_ai_studio_gemini_tts_prefs";

export const DEFAULT_GEMINI_TTS_MODEL = "gemini-2.5-flash-preview-tts";
export const PREFERRED_GEMINI_TTS_MODELS: readonly string[] = [
  "gemini-2.5-flash-preview-tts",
  "gemini-2.5-pro-preview-tts",
] as const;

export const GEMINI_TTS_BATCH_DELAY_MS = 3_000;
export const GEMINI_TTS_RATE_LIMIT_RETRIES = 1;
export const GEMINI_TTS_RATE_LIMIT_BACKOFF_MS = 3_000;

export const GEMINI_TTS_DEFAULT_SAMPLE_RATE = 24_000;
export const GEMINI_TTS_DEFAULT_CHANNELS = 1;
export const GEMINI_TTS_DEFAULT_BITS_PER_SAMPLE = 16;

const DEFAULT_TIMEOUT_MS = 35_000;

export type GeminiTtsVoiceName = "Kore" | "Aoede" | "Puck" | "Charon";

export interface GeminiTtsVoicePreset {
  voiceName: GeminiTtsVoiceName;
  name: string;
  gender: "wanita" | "pria";
  style: string;
  label: string;
  shortLabel: string;
}

export const GEMINI_TTS_VOICE_PRESETS: readonly GeminiTtsVoicePreset[] = [
  {
    voiceName: "Kore",
    name: "Kore",
    gender: "wanita",
    style: "Tegas & Jernih",
    label: "Kore (Wanita · Tegas & Jernih)",
    shortLabel: "Kore · Wanita Tegas & Jernih",
  },
  {
    voiceName: "Aoede",
    name: "Aoede",
    gender: "wanita",
    style: "Hangat & Santai",
    label: "Aoede (Wanita · Hangat & Santai)",
    shortLabel: "Aoede · Wanita Hangat & Santai",
  },
  {
    voiceName: "Puck",
    name: "Puck",
    gender: "pria",
    style: "Enerjik & Cerah",
    label: "Puck (Pria · Enerjik & Cerah)",
    shortLabel: "Puck · Pria Enerjik & Cerah",
  },
  {
    voiceName: "Charon",
    name: "Charon",
    gender: "pria",
    style: "Berat & Informatif",
    label: "Charon (Pria · Berat & Informatif)",
    shortLabel: "Charon · Pria Berat & Informatif",
  },
] as const;

export const DEFAULT_GEMINI_TTS_VOICE: GeminiTtsVoiceName = "Kore";

export type GeminiTtsListener = () => void;

const prefsListeners = new Set<GeminiTtsListener>();

function emitPrefsChange(): void {
  for (const listener of prefsListeners) {
    listener();
  }
}

export function subscribeGeminiTtsPreferences(
  listener: GeminiTtsListener,
): () => void {
  prefsListeners.add(listener);
  return () => {
    prefsListeners.delete(listener);
  };
}

function getDefaultStorage(): GeminiStorageLike | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      const storage = globalThis.localStorage;
      if (
        storage &&
        typeof storage.getItem === "function" &&
        typeof storage.setItem === "function" &&
        typeof storage.removeItem === "function"
      ) {
        return storage;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function resolveStorage(
  storage?: GeminiStorageLike | null,
): GeminiStorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  return getDefaultStorage();
}

export function isValidGeminiTtsVoiceName(
  value: unknown,
): value is GeminiTtsVoiceName {
  return (
    value === "Kore" ||
    value === "Aoede" ||
    value === "Puck" ||
    value === "Charon"
  );
}

export function getGeminiTtsVoiceLabel(voiceName?: string): string {
  const found = GEMINI_TTS_VOICE_PRESETS.find(
    (item) => item.voiceName === voiceName,
  );
  return found ? found.shortLabel : "Kore · Wanita Tegas & Jernih";
}

export function mapGeminiVoiceToNeuralVoice(
  voiceName?: GeminiTtsVoiceName,
  fallbackVoice: NeuralVoiceId = DEFAULT_NEURAL_VOICE_ID,
): NeuralVoiceId {
  const found = GEMINI_TTS_VOICE_PRESETS.find(
    (item) => item.voiceName === voiceName,
  );
  if (!found) {
    return fallbackVoice;
  }
  return found.gender === "pria" ? "id-ID-ArdiNeural" : "id-ID-GadisNeural";
}

export function getGeminiTtsVoicePreference(
  storage?: GeminiStorageLike | null,
): GeminiTtsVoiceName {
  const target = resolveStorage(storage);
  if (!target) {
    return DEFAULT_GEMINI_TTS_VOICE;
  }
  try {
    const raw = target.getItem(GEMINI_TTS_PREFS_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_GEMINI_TTS_VOICE;
    }
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const voice = (parsed as Record<string, unknown>).voiceName;
      if (isValidGeminiTtsVoiceName(voice)) {
        return voice;
      }
    }
  } catch {
    // Gunakan default jika data storage korup.
  }
  return DEFAULT_GEMINI_TTS_VOICE;
}

export function setGeminiTtsVoicePreference(
  voiceName: GeminiTtsVoiceName,
  storage?: GeminiStorageLike | null,
): GeminiTtsVoiceName {
  const safeVoice: GeminiTtsVoiceName = isValidGeminiTtsVoiceName(voiceName)
    ? voiceName
    : DEFAULT_GEMINI_TTS_VOICE;
  const target = resolveStorage(storage);
  if (target) {
    try {
      target.setItem(
        GEMINI_TTS_PREFS_STORAGE_KEY,
        JSON.stringify({ voiceName: safeVoice }),
      );
      emitPrefsChange();
    } catch {
      // Abaikan jika storage tidak dapat ditulis.
    }
  }
  return safeVoice;
}

const TONE_NUANCE_NOTES: Record<WorkerBriefTone, string> = {
  edukatif: "jelas, terstruktur, ramah, dan mudah dipahami",
  santai: "santai, akrab, cair, dan ringan didengar",
  profesional: "profesional, mantap, lugas, namun tetap luwes",
  energik: "energik, antusias, dinamis, dan menggugah semangat",
  storytelling: "ekspresif, mengalir, imajinatif, dan penuh penghayatan cerita",
};

export function buildGeminiTtsStyleInstruction(
  tone: WorkerBriefTone = "edukatif",
  emotion?: VoiceEmotion,
  voiceDirection?: string,
): string {
  const resolvedEmotion: VoiceEmotion = isValidVoiceEmotion(emotion)
    ? emotion
    : mapToneToDefaultVoiceEmotion(tone);
  const emotionMeta = getVoiceEmotionMeta(resolvedEmotion);
  const toneNuance = TONE_NUANCE_NOTES[tone] ?? TONE_NUANCE_NOTES.edukatif;
  const cleanDirection = normalizeVoiceDirection(voiceDirection);

  const lines = [
    "Arahan akting suara (JANGAN dibacakan):",
    "- Gaya bicara: mengobrol santai, luwes, dan ekspresif dalam Bahasa Indonesia layaknya konten kreator YouTube/TikTok Indonesia — bukan gaya pembaca berita formal atau datar seperti robot.",
    `- Emosi scene (${emotionMeta.label}): ${emotionMeta.geminiDirection}`,
    `- Nuansa proyek (${tone}): ${toneNuance}.`,
  ];

  if (cleanDirection) {
    lines.push(
      `- Arahan akting suara khusus scene ini: ${cleanDirection}.`,
    );
  }

  lines.push(
    "- Dinamika suara, ritme napas & pelafalan natural Indonesia: naikkan intonasi secara alami pada kalimat tanya (?), beri penekanan ringan pada kata kunci kontras/angka, sisipkan jeda napas halus di tanda koma (,), titik dua (:), pisah panjang (—), titik (.), dan elipsis (...), jaga artikulasi tetap jelas hingga akhir kalimat tanpa terburu-buru, ucapkan nominal Rupiah & persen utuh (mis. 'Rp300.000' -> 'tiga ratus ribu rupiah'), serta lafalkan istilah campur Inggris-Indonesia & bahasa gaul (AI, API, YouTube, burnout, scroll, mindset, deadline, B-Roll, relate, fiks) secara luwes layaknya kreator Indonesia.",
    "- ATURAN WAJIB: HANYA bacakan teks narasi di dalam tanda kutip di bawah ini secara persis tanpa ikut membacakan instruksi arahan di atas.",
  );

  return lines.join("\n");
}

export function buildGeminiTtsPrompt(
  text: string,
  tone: WorkerBriefTone = "edukatif",
  emotion?: VoiceEmotion,
  voiceDirection?: string,
): string {
  const cleanText = text.trim();
  const instruction = buildGeminiTtsStyleInstruction(
    tone,
    emotion,
    voiceDirection,
  );
  return `${instruction}\n\n"${cleanText}"`;
}

export class GeminiTtsClientError extends Error {
  readonly taskError: TaskError;
  readonly retryAfterMs?: number;

  constructor(taskError: TaskError, retryAfterMs?: number) {
    super(taskError.message);
    this.name = "GeminiTtsClientError";
    this.taskError = taskError;
    if (retryAfterMs !== undefined && Number.isFinite(retryAfterMs)) {
      this.retryAfterMs = retryAfterMs;
    }
  }
}

export function isGeminiTtsRateLimitError(error: unknown): boolean {
  if (error instanceof GeminiTtsClientError) {
    return error.taskError.code === "GEMINI_TTS_RATE_LIMIT";
  }
  if (error instanceof Error) {
    return /GEMINI_TTS_RATE_LIMIT|HTTP 429|\b429\b|RESOURCE_EXHAUSTED|RATE_LIMIT_EXCEEDED|rate limit|kuota/i.test(
      error.message,
    );
  }
  return false;
}

const SENSITIVE_KEY_PATTERN =
  /\b(AIza[0-9A-Za-z_-]{10,}|sk[-_][a-zA-Z0-9_-]{8,}|Bearer\s+[a-zA-Z0-9._-]+)\b/g;

function sanitizeErrorText(text: string, apiKey?: string): string {
  let clean = text.replace(SENSITIVE_KEY_PATTERN, "[REDACTED]");
  if (apiKey && apiKey.length >= 6) {
    clean = clean.split(apiKey).join("[REDACTED]");
  }
  return clean;
}

export function toGeminiTtsTaskError(
  error: unknown,
  apiKey?: string,
): TaskError {
  if (error instanceof GeminiTtsClientError) {
    return {
      ...error.taskError,
      message: sanitizeErrorText(error.taskError.message, apiKey),
    };
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return {
        code: "GEMINI_TTS_TIMEOUT",
        message:
          "Permintaan suara Gemini TTS melebihi batas waktu. Coba ulangi beberapa saat lagi.",
        retryable: true,
      };
    }
    return {
      code: "GEMINI_TTS_NETWORK_ERROR",
      message: sanitizeErrorText(
        `Gagal terhubung ke Gemini TTS API: ${error.message || "gangguan jaringan"}.`,
        apiKey,
      ),
      retryable: true,
    };
  }
  return {
    code: "GEMINI_TTS_UNKNOWN_ERROR",
    message: "Terjadi kesalahan tidak terduga saat menghasilkan suara Gemini TTS.",
    retryable: true,
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function extractGeminiErrorDetail(bodyText: string): {
  status?: string;
  message?: string;
} {
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (isPlainRecord(parsed) && isPlainRecord(parsed.error)) {
      return {
        status:
          typeof parsed.error.status === "string"
            ? parsed.error.status
            : undefined,
        message:
          typeof parsed.error.message === "string"
            ? parsed.error.message
            : undefined,
      };
    }
  } catch {
    // Abaikan bila body bukan JSON.
  }
  return {};
}

function formatSafeDetail(
  detailMessage: string | undefined,
  bodyText: string,
  apiKey: string,
): string {
  const raw = detailMessage?.trim() || bodyText.trim();
  if (!raw) {
    return "";
  }
  const clean = sanitizeErrorText(raw, apiKey)
    .replace(/\s+/g, " ")
    .slice(0, 220);
  return clean ? ` (${clean})` : "";
}

function parseRetryAfterHeaderMs(
  retryAfterHeader?: string | null,
): number | undefined {
  if (!retryAfterHeader) {
    return undefined;
  }
  const trimmed = retryAfterHeader.trim();
  if (!trimmed) {
    return undefined;
  }
  const numericSeconds = Number(trimmed);
  if (Number.isFinite(numericSeconds) && numericSeconds > 0) {
    return Math.min(10_000, Math.max(500, Math.round(numericSeconds * 1_000)));
  }
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const deltaMs = parsedDate - Date.now();
    if (deltaMs > 0) {
      return Math.min(10_000, Math.max(500, Math.round(deltaMs)));
    }
  }
  return undefined;
}

function mapHttpError(
  httpStatus: number,
  bodyText: string,
  apiKey: string,
  model: string,
  retryAfterHeader?: string | null,
): GeminiTtsClientError {
  const detail = extractGeminiErrorDetail(bodyText);
  const combined = `${detail.status ?? ""} ${detail.message ?? ""} ${bodyText}`;
  const looksLikeInvalidKey =
    /API_KEY_INVALID|API key not valid|invalid api key|PERMISSION_DENIED|UNAUTHENTICATED/i.test(
      combined,
    );
  const looksLikeQuotaExhausted =
    /RESOURCE_EXHAUSTED|RATE_LIMIT_EXCEEDED|quota exceeded|too many requests/i.test(
      combined,
    );
  const suffix = formatSafeDetail(detail.message, bodyText, apiKey);

  if (
    httpStatus === 429 ||
    (httpStatus === 403 && looksLikeQuotaExhausted && !looksLikeInvalidKey)
  ) {
    const retryAfterMs = parseRetryAfterHeaderMs(retryAfterHeader);
    return new GeminiTtsClientError(
      {
        code: "GEMINI_TTS_RATE_LIMIT",
        message: `Batas kuota atau rate limit Gemini TTS (${model}) tercapai${suffix}. Tunggu sebentar atau lanjutkan dengan Edge Neural TTS.`,
        retryable: true,
      },
      retryAfterMs,
    );
  }

  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    (httpStatus === 400 && looksLikeInvalidKey)
  ) {
    return new GeminiTtsClientError({
      code: "GEMINI_TTS_INVALID_API_KEY",
      message: `Gemini API Key tidak valid atau ditolak oleh provider${suffix}. Periksa key di Pengaturan.`,
      retryable: false,
    });
  }

  if (httpStatus === 408 || httpStatus >= 500) {
    return new GeminiTtsClientError({
      code: "GEMINI_TTS_SERVER_ERROR",
      message: `Layanan Gemini TTS (${model}) mengalami gangguan sementara (HTTP ${httpStatus})${suffix}.`,
      retryable: true,
    });
  }

  if (httpStatus === 404) {
    return new GeminiTtsClientError({
      code: "GEMINI_TTS_MODEL_NOT_FOUND",
      message: `Model Gemini TTS (${model}) tidak ditemukan atau belum tersedia (HTTP 404)${suffix}.`,
      retryable: false,
    });
  }

  if (httpStatus === 400) {
    return new GeminiTtsClientError({
      code: "GEMINI_TTS_BAD_REQUEST",
      message: `Permintaan Gemini TTS (${model}) ditolak (HTTP 400)${suffix}.`,
      retryable: false,
    });
  }

  return new GeminiTtsClientError({
    code: "GEMINI_TTS_HTTP_ERROR",
    message: `Gemini TTS (${model}) mengembalikan HTTP ${httpStatus}${suffix}.`,
    retryable: httpStatus >= 500,
  });
}

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, "");
  if (!cleaned) {
    return new Uint8Array(0);
  }
  if (typeof atob === "function") {
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  const maybeBuffer = (
    globalThis as unknown as {
      Buffer?: { from(input: string, encoding: string): Uint8Array };
    }
  ).Buffer;
  if (maybeBuffer) {
    const buf = maybeBuffer.from(cleaned, "base64");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  throw new GeminiTtsClientError({
    code: "GEMINI_TTS_DECODE_ERROR",
    message: "Runtime tidak mendukung dekode base64 untuk audio Gemini TTS.",
    retryable: false,
  });
}

export function hasWavRiffHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) {
    return false;
  }
  return (
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x41 && // A
    bytes[10] === 0x56 && // V
    bytes[11] === 0x45 // E
  );
}

export function parsePcmMimeParameters(mimeType?: string): {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  isWav: boolean;
} {
  const raw = (mimeType ?? "").trim().toLowerCase();
  const isWav = raw.startsWith("audio/wav") || raw.startsWith("audio/x-wav");

  let sampleRate = GEMINI_TTS_DEFAULT_SAMPLE_RATE;
  const rateMatch = raw.match(/(?:rate|samplerate)\s*=\s*(\d+)/i);
  if (rateMatch) {
    const parsed = Number.parseInt(rateMatch[1], 10);
    if (Number.isFinite(parsed) && parsed >= 8_000 && parsed <= 96_000) {
      sampleRate = parsed;
    }
  }

  let numChannels = GEMINI_TTS_DEFAULT_CHANNELS;
  const chMatch = raw.match(/channels?\s*=\s*(\d+)/i);
  if (chMatch) {
    const parsed = Number.parseInt(chMatch[1], 10);
    if (parsed === 1 || parsed === 2) {
      numChannels = parsed;
    }
  }

  let bitsPerSample = GEMINI_TTS_DEFAULT_BITS_PER_SAMPLE;
  if (/audio\/l8\b/i.test(raw)) {
    bitsPerSample = 8;
  } else if (/audio\/l24\b/i.test(raw)) {
    bitsPerSample = 24;
  }

  return { sampleRate, numChannels, bitsPerSample, isWav };
}

export interface PcmToWavOptions {
  sampleRate?: number;
  numChannels?: number;
  bitsPerSample?: number;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Mengonversi byte mentah Linear PCM (default: L16 signed little-endian, 24 kHz, mono)
 * menjadi berkas WAV RIFF 44-byte yang valid untuk diputar HTMLAudioElement & Web Audio API.
 */
export function pcmL16ToWavBytes(
  pcmBytes: Uint8Array,
  options: PcmToWavOptions = {},
): Uint8Array {
  const sampleRate = options.sampleRate ?? GEMINI_TTS_DEFAULT_SAMPLE_RATE;
  const numChannels = options.numChannels ?? GEMINI_TTS_DEFAULT_CHANNELS;
  const bitsPerSample =
    options.bitsPerSample ?? GEMINI_TTS_DEFAULT_BITS_PER_SAMPLE;

  const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = pcmBytes.byteLength;

  const wavBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(wavBuffer);

  // RIFF chunk descriptor
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");

  // fmt sub-chunk (Linear PCM = 1)
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data sub-chunk
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  const wavBytes = new Uint8Array(wavBuffer);
  wavBytes.set(pcmBytes, 44);
  return wavBytes;
}

export function pcmL16ToWavBlob(
  pcmBytes: Uint8Array,
  options: PcmToWavOptions = {},
): Blob {
  if (hasWavRiffHeader(pcmBytes)) {
    const copy = new Uint8Array(pcmBytes.byteLength);
    copy.set(pcmBytes);
    return new Blob([copy], { type: "audio/wav" });
  }
  const wavBytes = pcmL16ToWavBytes(pcmBytes, options);
  const copy = new Uint8Array(wavBytes.byteLength);
  copy.set(wavBytes);
  return new Blob([copy], { type: "audio/wav" });
}

function extractInlineAudioFromPayload(payload: unknown): {
  base64Data: string;
  mimeType: string;
} {
  if (!isPlainRecord(payload) || !Array.isArray(payload.candidates)) {
    throw new GeminiTtsClientError({
      code: "GEMINI_TTS_INVALID_RESPONSE",
      message: "Respons Gemini TTS tidak memuat kandidat audio.",
      retryable: true,
    });
  }

  for (const candidate of payload.candidates) {
    if (!isPlainRecord(candidate) || !isPlainRecord(candidate.content)) {
      continue;
    }
    const parts = candidate.content.parts;
    if (!Array.isArray(parts)) {
      continue;
    }
    for (const part of parts) {
      if (!isPlainRecord(part)) {
        continue;
      }
      const inline = isPlainRecord(part.inlineData)
        ? part.inlineData
        : isPlainRecord(part.inline_data)
          ? part.inline_data
          : null;
      if (!inline) {
        continue;
      }
      const data = typeof inline.data === "string" ? inline.data.trim() : "";
      const mimeType =
        typeof inline.mimeType === "string"
          ? inline.mimeType
          : typeof inline.mime_type === "string"
            ? inline.mime_type
            : "audio/L16;codec=pcm;rate=24000";
      if (data.length > 0) {
        return { base64Data: data, mimeType };
      }
    }
  }

  throw new GeminiTtsClientError({
    code: "GEMINI_TTS_INVALID_RESPONSE",
    message: "Respons Gemini TTS tidak mengandung data audio (inlineData).",
    retryable: true,
  });
}

function createTimedAbortController(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timeoutId =
    timeoutMs > 0
      ? setTimeout(() => {
          controller.abort();
        }, timeoutMs)
      : undefined;

  return {
    controller,
    cleanup: () => {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    },
  };
}

function createAbortError(): Error {
  const err = new Error("Permintaan Gemini TTS dibatalkan.");
  err.name = "AbortError";
  return err;
}

export function delayWithAbort(
  ms: number,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  const safeMs = Math.max(0, Math.round(ms));
  if (safeMs === 0) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    const timer = setTimeout(() => {
      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
      resolve();
    }, safeMs);
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

function shouldFallbackTtsModel(
  error: GeminiTtsClientError,
  externalSignal?: AbortSignal,
): boolean {
  if (externalSignal?.aborted) {
    return false;
  }
  // Hanya fallback ke model cadangan bila model utama benar-benar tidak tersedia (HTTP 404).
  // Dilarang langsung jatuh ke gemini-2.5-pro-preview-tts saat HTTP 429 (kuota free-tier Pro jauh lebih kecil).
  return error.taskError.code === "GEMINI_TTS_MODEL_NOT_FOUND";
}

export interface GeminiTtsSynthesizeResult {
  blob: Blob;
  modelUsed: string;
  voiceName: GeminiTtsVoiceName;
  sampleRate: number;
  mimeType: "audio/wav";
  durationSeconds?: number;
}

export interface GeminiTtsRateLimitRetryInfo {
  model: string;
  attempt: number;
  maxRetries: number;
  delayMs: number;
}

export interface SynthesizeGeminiSpeechOptions {
  apiKey?: string;
  voiceName?: GeminiTtsVoiceName;
  tone?: WorkerBriefTone;
  emotion?: VoiceEmotion;
  voiceDirection?: string;
  model?: string;
  fallbackModels?: readonly string[];
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  storage?: GeminiStorageLike | null;
  /** Jumlah retry pada model yang sama saat menerima HTTP 429 (default: 1). */
  rateLimitRetries?: number;
  /** Jeda backoff singkat (ms) sebelum retry HTTP 429 (default: 3000 ms). */
  rateLimitBackoffMs?: number;
  /** Fungsi tidur opsional (terutama untuk unit test deterministik). */
  sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Callback progres jujur saat menunggu backoff retry HTTP 429. */
  onRateLimitRetry?: (info: GeminiTtsRateLimitRetryInfo) => void;
}

async function requestGeminiTtsFromModel(
  model: string,
  promptText: string,
  voiceName: GeminiTtsVoiceName,
  apiKey: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<GeminiTtsSynthesizeResult> {
  const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
  const { controller, cleanup } = createTimedAbortController(
    timeoutMs,
    externalSignal,
  );

  try {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: promptText }],
          },
        ],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName,
              },
            },
          },
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      throw mapHttpError(
        response.status,
        errorBody,
        apiKey,
        model,
        response.headers.get("retry-after"),
      );
    }

    const payload: unknown = await response.json().catch(() => {
      throw new GeminiTtsClientError({
        code: "GEMINI_TTS_INVALID_RESPONSE",
        message: `Gagal membaca respons JSON dari Gemini TTS (${model}).`,
        retryable: true,
      });
    });

    const { base64Data, mimeType } = extractInlineAudioFromPayload(payload);
    const decodedBytes = decodeBase64ToBytes(base64Data);
    if (decodedBytes.byteLength === 0) {
      throw new GeminiTtsClientError({
        code: "GEMINI_TTS_EMPTY_AUDIO",
        message: `Gemini TTS (${model}) mengembalikan audio kosong (0 byte).`,
        retryable: true,
      });
    }

    const pcmParams = parsePcmMimeParameters(mimeType);
    const isAlreadyWav = pcmParams.isWav || hasWavRiffHeader(decodedBytes);
    const wavBytes = isAlreadyWav
      ? decodedBytes
      : pcmL16ToWavBytes(decodedBytes, {
          sampleRate: pcmParams.sampleRate,
          numChannels: pcmParams.numChannels,
          bitsPerSample: pcmParams.bitsPerSample,
        });
    const wavDuration = parseWavDurationSeconds(wavBytes);
    const wavBlob = isAlreadyWav
      ? pcmL16ToWavBlob(decodedBytes)
      : pcmL16ToWavBlob(decodedBytes, {
          sampleRate: pcmParams.sampleRate,
          numChannels: pcmParams.numChannels,
          bitsPerSample: pcmParams.bitsPerSample,
        });

    return {
      blob: wavBlob,
      modelUsed: model,
      voiceName,
      sampleRate: pcmParams.sampleRate,
      mimeType: "audio/wav",
      ...(wavDuration !== null ? { durationSeconds: wavDuration } : {}),
    };
  } catch (error) {
    if (error instanceof GeminiTtsClientError) {
      throw error;
    }
    throw new GeminiTtsClientError(toGeminiTtsTaskError(error, apiKey));
  } finally {
    cleanup();
  }
}

export async function synthesizeSpeechWithGemini(
  text: string,
  options: SynthesizeGeminiSpeechOptions = {},
): Promise<GeminiTtsSynthesizeResult> {
  const apiKey = options.apiKey?.trim() || getGeminiApiKey(options.storage);
  if (!apiKey) {
    throw new GeminiTtsClientError({
      code: "GEMINI_TTS_MISSING_API_KEY",
      message:
        "Gemini API Key belum diatur. Simpan Gemini API Key di Pengaturan atau header untuk menggunakan Gemini AI Voice.",
      retryable: false,
    });
  }

  const cleanText = text.trim();
  if (!cleanText) {
    throw new GeminiTtsClientError({
      code: "GEMINI_TTS_EMPTY_TEXT",
      message: "Teks narasi kosong — tidak ada suara yang dapat disintesis.",
      retryable: false,
    });
  }

  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    throw new GeminiTtsClientError({
      code: "GEMINI_TTS_NO_FETCH",
      message: "API fetch tidak tersedia pada lingkungan ini.",
      retryable: false,
    });
  }

  const voiceName: GeminiTtsVoiceName =
    options.voiceName && isValidGeminiTtsVoiceName(options.voiceName)
      ? options.voiceName
      : getGeminiTtsVoicePreference(options.storage);
  const tone: WorkerBriefTone = options.tone ?? "edukatif";
  const emotion: VoiceEmotion = isValidVoiceEmotion(options.emotion)
    ? options.emotion
    : mapToneToDefaultVoiceEmotion(tone);
  const voiceDirection = normalizeVoiceDirection(options.voiceDirection);
  const promptText = buildGeminiTtsPrompt(
    cleanText,
    tone,
    emotion,
    voiceDirection,
  );
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const maxRateLimitRetries = Math.max(
    0,
    Math.floor(options.rateLimitRetries ?? GEMINI_TTS_RATE_LIMIT_RETRIES),
  );
  const defaultBackoffMs = Math.max(
    0,
    options.rateLimitBackoffMs ?? GEMINI_TTS_RATE_LIMIT_BACKOFF_MS,
  );
  const sleep = options.sleepImpl ?? delayWithAbort;

  const baseModels =
    options.fallbackModels && options.fallbackModels.length > 0
      ? options.fallbackModels
      : PREFERRED_GEMINI_TTS_MODELS;
  const explicitModel = options.model?.trim();
  const candidateModels = explicitModel
    ? [explicitModel, ...baseModels.filter((item) => item !== explicitModel)]
    : [
        DEFAULT_GEMINI_TTS_MODEL,
        ...baseModels.filter((item) => item !== DEFAULT_GEMINI_TTS_MODEL),
      ];

  let lastError: GeminiTtsClientError | null = null;

  for (let i = 0; i < candidateModels.length; i += 1) {
    const model = candidateModels[i];
    let rateLimitAttempt = 0;

    while (true) {
      try {
        return await requestGeminiTtsFromModel(
          model,
          promptText,
          voiceName,
          apiKey,
          fetchImpl,
          timeoutMs,
          options.signal,
        );
      } catch (error) {
        const clientError =
          error instanceof GeminiTtsClientError
            ? error
            : new GeminiTtsClientError(toGeminiTtsTaskError(error, apiKey));
        lastError = clientError;

        if (
          clientError.taskError.code === "GEMINI_TTS_RATE_LIMIT" &&
          !options.signal?.aborted &&
          rateLimitAttempt < maxRateLimitRetries
        ) {
          rateLimitAttempt += 1;
          const waitMs =
            clientError.retryAfterMs !== undefined
              ? Math.min(10_000, Math.max(defaultBackoffMs, clientError.retryAfterMs))
              : defaultBackoffMs;
          options.onRateLimitRetry?.({
            model,
            attempt: rateLimitAttempt,
            maxRetries: maxRateLimitRetries,
            delayMs: waitMs,
          });
          try {
            await sleep(waitMs, options.signal);
          } catch (sleepError) {
            throw new GeminiTtsClientError(
              toGeminiTtsTaskError(sleepError, apiKey),
            );
          }
          continue;
        }

        const hasNext = i < candidateModels.length - 1;
        if (!hasNext || !shouldFallbackTtsModel(clientError, options.signal)) {
          throw clientError;
        }
        break;
      }
    }
  }

  throw (
    lastError ??
    new GeminiTtsClientError({
      code: "GEMINI_TTS_UNKNOWN_ERROR",
      message: "Gagal menghasilkan suara dari seluruh model Gemini TTS yang dicoba.",
      retryable: true,
    })
  );
}

export interface GeminiTtsSceneAudioAsset {
  cacheKey: string;
  projectId: string;
  sceneNumber: number;
  voiceName: GeminiTtsVoiceName;
  tone: WorkerBriefTone;
  emotion: VoiceEmotion;
  voiceDirection?: string;
  modelUsed: string;
  text: string;
  blob: Blob;
  objectUrl: string;
  mimeType: "audio/wav";
  sizeBytes: number;
  sampleRate: number;
  durationSeconds?: number;
  createdAt: string;
}

export interface GenerateSceneGeminiAudioOptions
  extends SynthesizeGeminiSpeechOptions {
  projectId: string;
  sceneNumber: number;
  forceRegenerate?: boolean;
  cache?: GeminiTtsAudioCacheStore;
}

export function buildGeminiTtsCacheKey(
  sceneNumber: number,
  text: string,
  voiceName: GeminiTtsVoiceName,
  tone: WorkerBriefTone,
  emotion?: VoiceEmotion,
  voiceDirection?: string,
): string {
  const resolvedEmotion: VoiceEmotion = isValidVoiceEmotion(emotion)
    ? emotion
    : mapToneToDefaultVoiceEmotion(tone);
  const cleanDirection = normalizeVoiceDirection(voiceDirection);
  const base = `scene_${sceneNumber}|${voiceName}|${tone}|${resolvedEmotion}|${text.trim()}`;
  return cleanDirection ? `${base}|dir:${cleanDirection}` : base;
}

function buildSlotKey(projectId: string, sceneNumber: number): string {
  return `${projectId}::scene_${sceneNumber}`;
}

export class GeminiTtsAudioCacheStore {
  private entries = new Map<string, GeminiTtsSceneAudioAsset>();
  private snapshot: Readonly<Record<string, GeminiTtsSceneAudioAsset>> = {};
  private listeners = new Set<GeminiTtsListener>();

  getForScene(
    projectId: string,
    sceneNumber: number,
  ): GeminiTtsSceneAudioAsset | undefined {
    return this.entries.get(buildSlotKey(projectId, sceneNumber));
  }

  getMatchingForScene(
    projectId: string,
    sceneNumber: number,
    text: string,
    voiceName: GeminiTtsVoiceName,
    tone: WorkerBriefTone,
    emotion?: VoiceEmotion,
    voiceDirection?: string,
  ): GeminiTtsSceneAudioAsset | undefined {
    const existing = this.getForScene(projectId, sceneNumber);
    if (!existing) {
      return undefined;
    }
    const expectedKey = buildGeminiTtsCacheKey(
      sceneNumber,
      text,
      voiceName,
      tone,
      emotion,
      voiceDirection,
    );
    return existing.cacheKey === expectedKey ? existing : undefined;
  }

  setForScene(input: {
    projectId: string;
    sceneNumber: number;
    voiceName: GeminiTtsVoiceName;
    tone: WorkerBriefTone;
    emotion?: VoiceEmotion;
    voiceDirection?: string;
    modelUsed: string;
    text: string;
    blob: Blob;
    sampleRate: number;
    durationSeconds?: number;
  }): GeminiTtsSceneAudioAsset {
    const slotKey = buildSlotKey(input.projectId, input.sceneNumber);
    const previous = this.entries.get(slotKey);
    if (
      previous?.objectUrl &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(previous.objectUrl);
    }

    const objectUrl =
      typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(input.blob)
        : "";
    const resolvedEmotion: VoiceEmotion = isValidVoiceEmotion(input.emotion)
      ? input.emotion
      : mapToneToDefaultVoiceEmotion(input.tone);
    const cleanDirection = normalizeVoiceDirection(input.voiceDirection);
    const safeDuration =
      input.durationSeconds !== undefined &&
      Number.isFinite(input.durationSeconds) &&
      input.durationSeconds > 0
        ? input.durationSeconds
        : undefined;

    const asset: GeminiTtsSceneAudioAsset = {
      cacheKey: buildGeminiTtsCacheKey(
        input.sceneNumber,
        input.text,
        input.voiceName,
        input.tone,
        resolvedEmotion,
        cleanDirection,
      ),
      projectId: input.projectId,
      sceneNumber: input.sceneNumber,
      voiceName: input.voiceName,
      tone: input.tone,
      emotion: resolvedEmotion,
      ...(cleanDirection ? { voiceDirection: cleanDirection } : {}),
      modelUsed: input.modelUsed,
      text: input.text.trim(),
      blob: input.blob,
      objectUrl,
      mimeType: "audio/wav",
      sizeBytes: input.blob.size,
      sampleRate: input.sampleRate,
      ...(safeDuration !== undefined ? { durationSeconds: safeDuration } : {}),
      createdAt: new Date().toISOString(),
    };

    this.entries.set(slotKey, asset);
    this.rebuildSnapshot();
    this.emit();
    return asset;
  }

  updateDurationForScene(
    projectId: string,
    sceneNumber: number,
    durationSeconds: number,
  ): void {
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      return;
    }
    const slotKey = buildSlotKey(projectId, sceneNumber);
    const existing = this.entries.get(slotKey);
    if (!existing) {
      return;
    }
    if (
      existing.durationSeconds !== undefined &&
      Math.abs(existing.durationSeconds - durationSeconds) < 0.01
    ) {
      return;
    }
    this.entries.set(slotKey, { ...existing, durationSeconds });
    this.rebuildSnapshot();
    this.emit();
  }

  getProjectAudioMap(
    projectId: string,
  ): Record<number, GeminiTtsSceneAudioAsset> {
    const map: Record<number, GeminiTtsSceneAudioAsset> = {};
    for (const asset of this.entries.values()) {
      if (asset.projectId === projectId) {
        map[asset.sceneNumber] = asset;
      }
    }
    return map;
  }

  removeForScene(projectId: string, sceneNumber: number): boolean {
    const slotKey = buildSlotKey(projectId, sceneNumber);
    const previous = this.entries.get(slotKey);
    if (!previous) {
      return false;
    }
    if (
      previous.objectUrl &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(previous.objectUrl);
    }
    this.entries.delete(slotKey);
    this.rebuildSnapshot();
    this.emit();
    return true;
  }

  clearProject(projectId: string): void {
    let changed = false;
    for (const [slotKey, asset] of this.entries.entries()) {
      if (asset.projectId === projectId) {
        if (
          asset.objectUrl &&
          typeof URL !== "undefined" &&
          typeof URL.revokeObjectURL === "function"
        ) {
          URL.revokeObjectURL(asset.objectUrl);
        }
        this.entries.delete(slotKey);
        changed = true;
      }
    }
    if (changed) {
      this.rebuildSnapshot();
      this.emit();
    }
  }

  clearAll(): void {
    if (this.entries.size === 0) {
      return;
    }
    if (
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      for (const asset of this.entries.values()) {
        if (asset.objectUrl) {
          URL.revokeObjectURL(asset.objectUrl);
        }
      }
    }
    this.entries.clear();
    this.rebuildSnapshot();
    this.emit();
  }

  getSnapshot(): Readonly<Record<string, GeminiTtsSceneAudioAsset>> {
    return this.snapshot;
  }

  subscribe(listener: GeminiTtsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private rebuildSnapshot(): void {
    const next: Record<string, GeminiTtsSceneAudioAsset> = {};
    for (const [key, value] of this.entries.entries()) {
      next[key] = value;
    }
    this.snapshot = next;
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const geminiTtsAudioCacheStore = new GeminiTtsAudioCacheStore();

export async function generateSceneAudioWithGemini(
  text: string,
  options: GenerateSceneGeminiAudioOptions,
): Promise<{ asset: GeminiTtsSceneAudioAsset; fromCache: boolean }> {
  const cache = options.cache ?? geminiTtsAudioCacheStore;
  const voiceName: GeminiTtsVoiceName =
    options.voiceName && isValidGeminiTtsVoiceName(options.voiceName)
      ? options.voiceName
      : getGeminiTtsVoicePreference(options.storage);
  const tone: WorkerBriefTone = options.tone ?? "edukatif";
  const emotion: VoiceEmotion = isValidVoiceEmotion(options.emotion)
    ? options.emotion
    : mapToneToDefaultVoiceEmotion(tone);
  const voiceDirection = normalizeVoiceDirection(options.voiceDirection);

  if (!options.forceRegenerate) {
    const cached = cache.getMatchingForScene(
      options.projectId,
      options.sceneNumber,
      text,
      voiceName,
      tone,
      emotion,
      voiceDirection,
    );
    if (cached) {
      return { asset: cached, fromCache: true };
    }
  }

  const result = await synthesizeSpeechWithGemini(text, {
    ...options,
    voiceName,
    tone,
    emotion,
    voiceDirection,
  });

  const asset = cache.setForScene({
    projectId: options.projectId,
    sceneNumber: options.sceneNumber,
    voiceName: result.voiceName,
    tone,
    emotion,
    voiceDirection,
    modelUsed: result.modelUsed,
    text,
    blob: result.blob,
    sampleRate: result.sampleRate,
    ...(result.durationSeconds !== undefined
      ? { durationSeconds: result.durationSeconds }
      : {}),
  });

  return { asset, fromCache: false };
}

export interface GeminiBatchSceneInput {
  sceneNumber: number;
  narration: string;
  emotion?: VoiceEmotion;
  voiceDirection?: string;
}

export type GeminiBatchAudioProgressStage =
  | "throttle_wait"
  | "generating_gemini"
  | "retrying_rate_limit"
  | "fallback_edge";

export interface GeminiBatchAudioProgressEvent {
  stage: GeminiBatchAudioProgressStage;
  sceneIndex: number;
  totalScenes: number;
  sceneNumber: number;
  emotion: VoiceEmotion;
  delayMs?: number;
  attempt?: number;
  maxRetries?: number;
}

export interface GenerateBatchGeminiWithFallbackOptions {
  projectId: string;
  voiceName?: GeminiTtsVoiceName;
  tone?: WorkerBriefTone;
  edgeVoice?: NeuralVoiceId;
  edgeRate?: number;
  edgeEndpoint?: string;
  forceRegenerate?: boolean;
  skipSceneNumbers?: ReadonlySet<number>;
  /** Jeda aman antar panggilan live Gemini TTS (default: 3000 ms). */
  batchDelayMs?: number;
  rateLimitRetries?: number;
  rateLimitBackoffMs?: number;
  apiKey?: string;
  model?: string;
  fallbackModels?: readonly string[];
  fetchImpl?: typeof fetch;
  neuralFetchImpl?: typeof fetch;
  sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>;
  signal?: AbortSignal;
  timeoutMs?: number;
  storage?: GeminiStorageLike | null;
  geminiCache?: GeminiTtsAudioCacheStore;
  neuralCache?: NeuralAudioCacheStore;
  onProgress?: (event: GeminiBatchAudioProgressEvent) => void;
}

export interface GeminiBatchSceneResultItem {
  sceneNumber: number;
  engineUsed: "gemini_tts" | "edge_neural" | "preserved_human";
  fromCache: boolean;
  geminiAsset?: GeminiTtsSceneAudioAsset;
  neuralAsset?: NeuralSceneAudioAsset;
}

export interface GenerateBatchGeminiWithFallbackResult {
  totalScenes: number;
  geminiGeneratedCount: number;
  geminiCachedCount: number;
  edgeFallbackCount: number;
  edgeFallbackCachedCount: number;
  edgeFallbackScenes: number[];
  fallbackTriggeredAtScene: number | null;
  preservedCount: number;
  didFallbackToEdge: boolean;
  edgeVoiceUsed: NeuralVoiceId;
  sceneResults: GeminiBatchSceneResultItem[];
}

export async function generateBatchSceneAudioWithGeminiFallback(
  scenes: readonly GeminiBatchSceneInput[],
  options: GenerateBatchGeminiWithFallbackOptions,
): Promise<GenerateBatchGeminiWithFallbackResult> {
  const geminiCache = options.geminiCache ?? geminiTtsAudioCacheStore;
  const neuralCache = options.neuralCache ?? neuralAudioCacheStore;
  const voiceName: GeminiTtsVoiceName =
    options.voiceName && isValidGeminiTtsVoiceName(options.voiceName)
      ? options.voiceName
      : getGeminiTtsVoicePreference(options.storage);
  const tone: WorkerBriefTone = options.tone ?? "edukatif";
  const edgeVoiceUsed: NeuralVoiceId =
    options.edgeVoice ?? mapGeminiVoiceToNeuralVoice(voiceName);
  const edgeRate = options.edgeRate ?? 1.0;
  const batchDelayMs = Math.max(
    0,
    options.batchDelayMs ?? GEMINI_TTS_BATCH_DELAY_MS,
  );
  const rateLimitRetries = Math.max(
    0,
    Math.floor(options.rateLimitRetries ?? GEMINI_TTS_RATE_LIMIT_RETRIES),
  );
  const rateLimitBackoffMs = Math.max(
    0,
    options.rateLimitBackoffMs ?? GEMINI_TTS_RATE_LIMIT_BACKOFF_MS,
  );
  const sleep = options.sleepImpl ?? delayWithAbort;

  let geminiGeneratedCount = 0;
  let geminiCachedCount = 0;
  let edgeFallbackCount = 0;
  let edgeFallbackCachedCount = 0;
  let preservedCount = 0;
  let madeLiveGeminiCall = false;
  let switchedToEdgeFallback = false;
  let fallbackTriggeredAtScene: number | null = null;
  const edgeFallbackScenes: number[] = [];
  const sceneResults: GeminiBatchSceneResultItem[] = [];

  for (let i = 0; i < scenes.length; i += 1) {
    if (options.signal?.aborted) {
      throw createAbortError();
    }

    const scene = scenes[i];
    if (options.skipSceneNumbers?.has(scene.sceneNumber)) {
      preservedCount += 1;
      sceneResults.push({
        sceneNumber: scene.sceneNumber,
        engineUsed: "preserved_human",
        fromCache: true,
      });
      continue;
    }

    const resolvedEmotion: VoiceEmotion = isValidVoiceEmotion(scene.emotion)
      ? scene.emotion
      : mapToneToDefaultVoiceEmotion(tone);
    const cleanDirection = normalizeVoiceDirection(scene.voiceDirection);

    // Cek cache Gemini yang persis cocok terlebih dulu agar tidak menunggu jeda tanpa perlu.
    if (!options.forceRegenerate) {
      const cachedGemini = geminiCache.getMatchingForScene(
        options.projectId,
        scene.sceneNumber,
        scene.narration,
        voiceName,
        tone,
        resolvedEmotion,
        cleanDirection,
      );
      if (cachedGemini) {
        geminiCachedCount += 1;
        sceneResults.push({
          sceneNumber: scene.sceneNumber,
          engineUsed: "gemini_tts",
          fromCache: true,
          geminiAsset: cachedGemini,
        });
        continue;
      }
    }

    if (!switchedToEdgeFallback) {
      if (madeLiveGeminiCall && batchDelayMs > 0) {
        options.onProgress?.({
          stage: "throttle_wait",
          sceneIndex: i,
          totalScenes: scenes.length,
          sceneNumber: scene.sceneNumber,
          emotion: resolvedEmotion,
          delayMs: batchDelayMs,
        });
        await sleep(batchDelayMs, options.signal);
      }

      options.onProgress?.({
        stage: "generating_gemini",
        sceneIndex: i,
        totalScenes: scenes.length,
        sceneNumber: scene.sceneNumber,
        emotion: resolvedEmotion,
      });

      try {
        const result = await generateSceneAudioWithGemini(scene.narration, {
          projectId: options.projectId,
          sceneNumber: scene.sceneNumber,
          voiceName,
          tone,
          emotion: resolvedEmotion,
          voiceDirection: cleanDirection,
          forceRegenerate: options.forceRegenerate,
          apiKey: options.apiKey,
          model: options.model,
          fallbackModels: options.fallbackModels,
          fetchImpl: options.fetchImpl,
          signal: options.signal,
          timeoutMs: options.timeoutMs,
          storage: options.storage,
          cache: geminiCache,
          rateLimitRetries,
          rateLimitBackoffMs,
          sleepImpl: sleep,
          onRateLimitRetry: (retryInfo) => {
            options.onProgress?.({
              stage: "retrying_rate_limit",
              sceneIndex: i,
              totalScenes: scenes.length,
              sceneNumber: scene.sceneNumber,
              emotion: resolvedEmotion,
              delayMs: retryInfo.delayMs,
              attempt: retryInfo.attempt,
              maxRetries: retryInfo.maxRetries,
            });
          },
        });
        if (result.fromCache) {
          geminiCachedCount += 1;
        } else {
          geminiGeneratedCount += 1;
          madeLiveGeminiCall = true;
        }
        sceneResults.push({
          sceneNumber: scene.sceneNumber,
          engineUsed: "gemini_tts",
          fromCache: result.fromCache,
          geminiAsset: result.asset,
        });
        continue;
      } catch (error) {
        if (options.signal?.aborted || !isGeminiTtsRateLimitError(error)) {
          throw error;
        }
        switchedToEdgeFallback = true;
        fallbackTriggeredAtScene = scene.sceneNumber;
      }
    }

    // Auto-fallback cerdas ke Edge Neural TTS (/api/tts) dengan emosi & arahan yang sama.
    // Hapus cache Gemini usang untuk scene ini agar audio Edge Neural fallback tidak tertimpa.
    geminiCache.removeForScene(options.projectId, scene.sceneNumber);

    options.onProgress?.({
      stage: "fallback_edge",
      sceneIndex: i,
      totalScenes: scenes.length,
      sceneNumber: scene.sceneNumber,
      emotion: resolvedEmotion,
    });

    const edgeResult = await generateSceneNeuralAudio(scene.narration, {
      projectId: options.projectId,
      sceneNumber: scene.sceneNumber,
      sceneId: `scene_${scene.sceneNumber}`,
      voice: edgeVoiceUsed,
      rate: edgeRate,
      emotion: resolvedEmotion,
      voiceDirection: cleanDirection,
      forceRegenerate: options.forceRegenerate,
      fallbackFromGeminiVoice: voiceName,
      endpoint: options.edgeEndpoint,
      fetchImpl: options.neuralFetchImpl ?? options.fetchImpl,
      signal: options.signal,
      timeoutMs: options.timeoutMs,
      storage: options.storage,
      cache: neuralCache,
    });

    if (edgeResult.fromCache) {
      edgeFallbackCachedCount += 1;
    } else {
      edgeFallbackCount += 1;
    }
    edgeFallbackScenes.push(scene.sceneNumber);
    sceneResults.push({
      sceneNumber: scene.sceneNumber,
      engineUsed: "edge_neural",
      fromCache: edgeResult.fromCache,
      neuralAsset: edgeResult.asset,
    });
  }

  return {
    totalScenes: scenes.length,
    geminiGeneratedCount,
    geminiCachedCount,
    edgeFallbackCount,
    edgeFallbackCachedCount,
    edgeFallbackScenes,
    fallbackTriggeredAtScene,
    preservedCount,
    didFallbackToEdge: edgeFallbackScenes.length > 0,
    edgeVoiceUsed,
    sceneResults,
  };
}
