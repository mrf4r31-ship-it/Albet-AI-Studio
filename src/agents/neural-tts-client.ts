import type { TaskError } from "./agent-types.ts";
import { measureAudioBlobDuration } from "./audio-duration.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import {
  isValidVoiceEmotion,
  normalizeVoiceDirection,
  type VoiceEmotion,
} from "./voice-emotion.ts";

export const NEURAL_TTS_ENDPOINT = "/api/tts";
export const NEURAL_TTS_PREFS_STORAGE_KEY = "albet_ai_studio_neural_tts_prefs";

export const NEURAL_TTS_TIMEOUT_MS = 25_000;
export const NEURAL_TTS_RETRY_COUNT = 1;
export const NEURAL_TTS_RETRY_DELAY_MS = 1_500;
export const NEURAL_TTS_BATCH_DELAY_MS = 500;

const DEFAULT_TIMEOUT_MS = NEURAL_TTS_TIMEOUT_MS;
const MIN_RATE = 0.8;
const MAX_RATE = 1.3;

export type NeuralVoiceId = "id-ID-GadisNeural" | "id-ID-ArdiNeural";

export interface NeuralVoicePreset {
  voiceId: NeuralVoiceId;
  name: string;
  gender: "wanita" | "pria";
  locale: "id-ID";
  label: string;
  shortLabel: string;
}

export const NEURAL_VOICE_PRESETS: readonly NeuralVoicePreset[] = [
  {
    voiceId: "id-ID-ArdiNeural",
    name: "Ardi",
    gender: "pria",
    locale: "id-ID",
    label: "Ardi (Pria · Default Edge TTS id-ID-ArdiNeural)",
    shortLabel: "Ardi · Pria Natural",
  },
  {
    voiceId: "id-ID-GadisNeural",
    name: "Gadis",
    gender: "wanita",
    locale: "id-ID",
    label: "Gadis (Wanita · Natural id-ID-GadisNeural)",
    shortLabel: "Gadis · Wanita Natural",
  },
] as const;

export const DEFAULT_NEURAL_VOICE_ID: NeuralVoiceId = "id-ID-ArdiNeural";

export interface NeuralTtsStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type NeuralTtsListener = () => void;

const prefsListeners = new Set<NeuralTtsListener>();

function emitPrefsChange(): void {
  for (const listener of prefsListeners) {
    listener();
  }
}

export function subscribeNeuralTtsPreferences(
  listener: NeuralTtsListener,
): () => void {
  prefsListeners.add(listener);
  return () => {
    prefsListeners.delete(listener);
  };
}

function getDefaultStorage(): NeuralTtsStorageLike | null {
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
  storage?: NeuralTtsStorageLike | null,
): NeuralTtsStorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  return getDefaultStorage();
}

export function isValidNeuralVoiceId(value: unknown): value is NeuralVoiceId {
  return value === "id-ID-GadisNeural" || value === "id-ID-ArdiNeural";
}

export function clampNeuralTtsRate(rate: number): number {
  if (!Number.isFinite(rate)) {
    return 1.0;
  }
  return Number(Math.max(MIN_RATE, Math.min(MAX_RATE, rate)).toFixed(2));
}

export function getNeuralVoiceLabel(voiceId?: string): string {
  const found = NEURAL_VOICE_PRESETS.find((item) => item.voiceId === voiceId);
  return found ? found.shortLabel : "Ardi · Pria Natural";
}

export function getNeuralTtsVoicePreference(
  storage?: NeuralTtsStorageLike | null,
): NeuralVoiceId {
  const target = resolveStorage(storage);
  if (!target) {
    return DEFAULT_NEURAL_VOICE_ID;
  }
  try {
    const raw = target.getItem(NEURAL_TTS_PREFS_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_NEURAL_VOICE_ID;
    }
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const voice = (parsed as Record<string, unknown>).voiceId;
      if (isValidNeuralVoiceId(voice)) {
        return voice;
      }
    }
  } catch {
    // Gunakan default jika data storage korup.
  }
  return DEFAULT_NEURAL_VOICE_ID;
}

export function setNeuralTtsVoicePreference(
  voiceId: NeuralVoiceId,
  storage?: NeuralTtsStorageLike | null,
): NeuralVoiceId {
  const safeVoice: NeuralVoiceId = isValidNeuralVoiceId(voiceId)
    ? voiceId
    : DEFAULT_NEURAL_VOICE_ID;
  const target = resolveStorage(storage);
  if (target) {
    try {
      target.setItem(
        NEURAL_TTS_PREFS_STORAGE_KEY,
        JSON.stringify({ voiceId: safeVoice }),
      );
      emitPrefsChange();
    } catch {
      // Abaikan jika storage gagal ditulis.
    }
  }
  return safeVoice;
}

export class NeuralTtsClientError extends Error {
  readonly taskError: TaskError;
  readonly httpStatus?: number;

  constructor(taskError: TaskError, httpStatus?: number) {
    super(taskError.message);
    this.name = "NeuralTtsClientError";
    this.taskError = taskError;
    if (httpStatus !== undefined && Number.isFinite(httpStatus)) {
      this.httpStatus = httpStatus;
    }
  }
}

function createAbortError(): Error {
  const err = new Error("Permintaan Neural TTS dibatalkan.");
  err.name = "AbortError";
  return err;
}

function delayWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function resolveNeuralRetryReason(
  error: NeuralTtsClientError,
): "timeout" | "server_error" | null {
  if (error.taskError.code === "NEURAL_TTS_TIMEOUT") {
    return "timeout";
  }
  if (
    error.httpStatus !== undefined &&
    error.httpStatus >= 500 &&
    error.httpStatus < 600
  ) {
    return "server_error";
  }
  return null;
}

export function toNeuralTtsTaskError(error: unknown): TaskError {
  if (error instanceof NeuralTtsClientError) {
    return error.taskError;
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return {
        code: "NEURAL_TTS_TIMEOUT",
        message:
          "Permintaan suara Neural TTS melebihi batas waktu. Sistem akan memakai fallback Web Speech API.",
        retryable: true,
      };
    }
    return {
      code: "NEURAL_TTS_UNREACHABLE",
      message: `Endpoint /api/tts tidak terjangkau (${error.message || "gangguan jaringan"}). Fallback ke Web Speech API tersedia.`,
      retryable: true,
    };
  }
  return {
    code: "NEURAL_TTS_UNKNOWN_ERROR",
    message: "Terjadi kesalahan tidak terduga saat menghasilkan suara Neural TTS.",
    retryable: true,
  };
}

function extractServerErrorMessage(bodyText: string): string {
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const rec = parsed as Record<string, unknown>;
      if (typeof rec.error === "string" && rec.error.trim()) {
        return rec.error.trim();
      }
      if (typeof rec.message === "string" && rec.message.trim()) {
        return rec.message.trim();
      }
    }
  } catch {
    // Abaikan jika bukan JSON.
  }
  return bodyText.trim().slice(0, 180);
}

function mapHttpStatusToError(
  status: number,
  bodyText: string,
): NeuralTtsClientError {
  const detail = extractServerErrorMessage(bodyText);
  const suffix = detail ? ` (${detail})` : "";

  if (status === 404 || status === 405) {
    return new NeuralTtsClientError(
      {
        code: "NEURAL_TTS_UNREACHABLE",
        message: `Endpoint /api/tts tidak tersedia pada server saat ini (HTTP ${status})${suffix}. Gunakan fallback Web Speech API.`,
        retryable: true,
      },
      status,
    );
  }
  if (status === 400 || status === 413 || status === 422) {
    return new NeuralTtsClientError(
      {
        code: "NEURAL_TTS_BAD_REQUEST",
        message: `Permintaan Neural TTS ditolak (HTTP ${status})${suffix}.`,
        retryable: false,
      },
      status,
    );
  }
  if (status === 429) {
    return new NeuralTtsClientError(
      {
        code: "NEURAL_TTS_RATE_LIMIT",
        message: `Permintaan Neural TTS terlalu cepat (HTTP 429)${suffix}. Tunggu sebentar lalu coba lagi.`,
        retryable: true,
      },
      status,
    );
  }
  return new NeuralTtsClientError(
    {
      code: "NEURAL_TTS_SERVER_ERROR",
      message: `Layanan Neural TTS gagal memproses audio (HTTP ${status})${suffix}.`,
      retryable: true,
    },
    status,
  );
}

export interface NeuralSceneAudioAsset {
  cacheKey: string;
  projectId: string;
  sceneId: string;
  sceneNumber: number;
  voice: NeuralVoiceId;
  rate: number;
  emotion?: VoiceEmotion;
  voiceDirection?: string;
  text: string;
  blob: Blob;
  objectUrl: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds?: number;
  fallbackFromGeminiVoice?: string;
  createdAt: string;
}

export interface NeuralTtsRetryInfo {
  attempt: number;
  maxRetries: number;
  delayMs: number;
  reason: "timeout" | "server_error";
  error: NeuralTtsClientError;
}

export interface SynthesizeNeuralSpeechOptions {
  voice?: NeuralVoiceId;
  rate?: number;
  emotion?: VoiceEmotion;
  voiceDirection?: string;
  endpoint?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Jumlah auto-retry khusus saat timeout (AbortError) atau HTTP 5xx (default: 1). */
  maxRetries?: number;
  /** Jeda tunggu sebelum auto-retry dalam milidetik (default: 1500 ms). */
  retryDelayMs?: number;
  sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>;
  onRetry?: (info: NeuralTtsRetryInfo) => void;
  storage?: NeuralTtsStorageLike | null;
}

export interface GenerateSceneNeuralAudioOptions
  extends SynthesizeNeuralSpeechOptions {
  projectId: string;
  sceneNumber: number;
  sceneId?: string;
  forceRegenerate?: boolean;
  fallbackFromGeminiVoice?: string;
  cache?: NeuralAudioCacheStore;
}

export interface NeuralBatchSceneInput {
  sceneNumber: number;
  sceneId?: string;
  narration: string;
  emotion?: VoiceEmotion;
  voiceDirection?: string;
}

export type NeuralBatchAudioProgressStage =
  | "throttle_wait"
  | "generating"
  | "retrying";

export interface NeuralBatchAudioProgressEvent {
  stage: NeuralBatchAudioProgressStage;
  sceneIndex: number;
  totalScenes: number;
  sceneNumber: number;
  emotion?: VoiceEmotion;
  delayMs?: number;
  attempt?: number;
  maxRetries?: number;
  retryReason?: "timeout" | "server_error";
}

export interface NeuralBatchSceneFailure {
  sceneNumber: number;
  sceneId: string;
  error: TaskError;
}

export interface NeuralBatchSceneResultItem {
  sceneNumber: number;
  sceneId: string;
  status: "generated" | "cached" | "preserved_human" | "failed";
  asset?: NeuralSceneAudioAsset;
  error?: TaskError;
}

export interface GenerateBatchSceneNeuralAudioOptions
  extends SynthesizeNeuralSpeechOptions {
  projectId: string;
  forceRegenerate?: boolean;
  skipSceneNumbers?: ReadonlySet<number>;
  /** Jeda ringan antar request live Edge Neural TTS (default: 500 ms). */
  batchDelayMs?: number;
  cache?: NeuralAudioCacheStore;
  onProgress?: (event: NeuralBatchAudioProgressEvent) => void;
}

export interface GenerateBatchSceneNeuralAudioResult {
  totalScenes: number;
  generatedCount: number;
  cachedCount: number;
  preservedCount: number;
  failedCount: number;
  failedScenes: NeuralBatchSceneFailure[];
  sceneResults: NeuralBatchSceneResultItem[];
}

export function buildNeuralAudioCacheKey(
  sceneId: string,
  text: string,
  voice: NeuralVoiceId,
  rate: number,
  emotion?: VoiceEmotion,
  voiceDirection?: string,
): string {
  let key = `${sceneId}|${voice}|${clampNeuralTtsRate(rate).toFixed(2)}|${text.trim()}`;
  if (emotion && isValidVoiceEmotion(emotion)) {
    key = `${key}|${emotion}`;
  }
  const cleanDirection = normalizeVoiceDirection(voiceDirection);
  if (cleanDirection) {
    key = `${key}|dir:${cleanDirection}`;
  }
  return key;
}

function buildSceneSlotKey(projectId: string, sceneId: string): string {
  return `${projectId}::${sceneId}`;
}

export class NeuralAudioCacheStore {
  private entries = new Map<string, NeuralSceneAudioAsset>();
  private snapshot: Readonly<Record<string, NeuralSceneAudioAsset>> = {};
  private listeners = new Set<NeuralTtsListener>();

  getForScene(
    projectId: string,
    sceneId: string,
  ): NeuralSceneAudioAsset | undefined {
    return this.entries.get(buildSceneSlotKey(projectId, sceneId));
  }

  getMatchingForScene(
    projectId: string,
    sceneId: string,
    text: string,
    voice: NeuralVoiceId,
    rate: number,
    emotion?: VoiceEmotion,
    voiceDirection?: string,
  ): NeuralSceneAudioAsset | undefined {
    const existing = this.getForScene(projectId, sceneId);
    if (!existing) {
      return undefined;
    }
    const expectedKey = buildNeuralAudioCacheKey(
      sceneId,
      text,
      voice,
      rate,
      emotion,
      voiceDirection,
    );
    return existing.cacheKey === expectedKey ? existing : undefined;
  }

  setForScene(input: {
    projectId: string;
    sceneId: string;
    sceneNumber: number;
    voice: NeuralVoiceId;
    rate: number;
    emotion?: VoiceEmotion;
    voiceDirection?: string;
    text: string;
    blob: Blob;
    durationSeconds?: number;
    fallbackFromGeminiVoice?: string;
  }): NeuralSceneAudioAsset {
    const slotKey = buildSceneSlotKey(input.projectId, input.sceneId);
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
    const normalizedRate = clampNeuralTtsRate(input.rate);
    const safeEmotion = isValidVoiceEmotion(input.emotion)
      ? input.emotion
      : undefined;
    const cleanDirection = normalizeVoiceDirection(input.voiceDirection);
    const safeDuration =
      input.durationSeconds !== undefined &&
      Number.isFinite(input.durationSeconds) &&
      input.durationSeconds > 0
        ? input.durationSeconds
        : undefined;
    const safeFallbackFrom =
      typeof input.fallbackFromGeminiVoice === "string" &&
      input.fallbackFromGeminiVoice.trim().length > 0
        ? input.fallbackFromGeminiVoice.trim()
        : undefined;

    const asset: NeuralSceneAudioAsset = {
      cacheKey: buildNeuralAudioCacheKey(
        input.sceneId,
        input.text,
        input.voice,
        normalizedRate,
        safeEmotion,
        cleanDirection,
      ),
      projectId: input.projectId,
      sceneId: input.sceneId,
      sceneNumber: input.sceneNumber,
      voice: input.voice,
      rate: normalizedRate,
      ...(safeEmotion ? { emotion: safeEmotion } : {}),
      ...(cleanDirection ? { voiceDirection: cleanDirection } : {}),
      text: input.text.trim(),
      blob: input.blob,
      objectUrl,
      mimeType: input.blob.type || "audio/mpeg",
      sizeBytes: input.blob.size,
      ...(safeDuration !== undefined ? { durationSeconds: safeDuration } : {}),
      ...(safeFallbackFrom ? { fallbackFromGeminiVoice: safeFallbackFrom } : {}),
      createdAt: new Date().toISOString(),
    };

    this.entries.set(slotKey, asset);
    this.rebuildSnapshot();
    this.emit();
    return asset;
  }

  updateDurationForScene(
    projectId: string,
    sceneId: string,
    durationSeconds: number,
  ): void {
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      return;
    }
    const slotKey = buildSceneSlotKey(projectId, sceneId);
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

  markFallbackFromGeminiVoice(
    projectId: string,
    sceneId: string,
    geminiVoice?: string,
  ): NeuralSceneAudioAsset | undefined {
    const slotKey = buildSceneSlotKey(projectId, sceneId);
    const existing = this.entries.get(slotKey);
    if (!existing) {
      return undefined;
    }
    const nextFallback =
      typeof geminiVoice === "string" && geminiVoice.trim().length > 0
        ? geminiVoice.trim()
        : undefined;
    if (existing.fallbackFromGeminiVoice === nextFallback) {
      return existing;
    }
    const updated: NeuralSceneAudioAsset = { ...existing };
    if (nextFallback) {
      updated.fallbackFromGeminiVoice = nextFallback;
    } else {
      delete updated.fallbackFromGeminiVoice;
    }
    this.entries.set(slotKey, updated);
    this.rebuildSnapshot();
    this.emit();
    return updated;
  }

  getProjectAudioMap(projectId: string): Record<number, NeuralSceneAudioAsset> {
    const map: Record<number, NeuralSceneAudioAsset> = {};
    for (const asset of this.entries.values()) {
      if (asset.projectId === projectId) {
        map[asset.sceneNumber] = asset;
      }
    }
    return map;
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
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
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

  getSnapshot(): Readonly<Record<string, NeuralSceneAudioAsset>> {
    return this.snapshot;
  }

  subscribe(listener: NeuralTtsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private rebuildSnapshot(): void {
    const next: Record<string, NeuralSceneAudioAsset> = {};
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

export const neuralAudioCacheStore = new NeuralAudioCacheStore();

async function executeNeuralSpeechFetchAttempt(input: {
  endpoint: string;
  payloadJson: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  parentSignal?: AbortSignal;
}): Promise<Blob> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, input.timeoutMs);

  const onParentAbort = () => {
    controller.abort();
  };
  if (input.parentSignal) {
    if (input.parentSignal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      input.parentSignal.addEventListener("abort", onParentAbort, {
        once: true,
      });
    }
  }

  try {
    const safeFetch = input.fetchImpl;
    const response = await safeFetch(input.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: input.payloadJson,
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text();
      throw mapHttpStatusToError(response.status, errText);
    }

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new NeuralTtsClientError({
        code: "NEURAL_TTS_EMPTY_AUDIO",
        message: "Server /api/tts mengembalikan berkas audio kosong (0 byte).",
        retryable: true,
      });
    }

    const contentType = response.headers.get("content-type") || "audio/mpeg";
    return new Blob([buffer], {
      type: contentType.includes("audio/") ? contentType : "audio/mpeg",
    });
  } catch (error) {
    if (error instanceof NeuralTtsClientError) {
      throw error;
    }
    if (timedOut && !input.parentSignal?.aborted) {
      throw new NeuralTtsClientError({
        code: "NEURAL_TTS_TIMEOUT",
        message:
          "Permintaan suara Neural TTS melebihi batas waktu. Sistem akan memakai fallback Web Speech API.",
        retryable: true,
      });
    }
    throw new NeuralTtsClientError(toNeuralTtsTaskError(error));
  } finally {
    clearTimeout(timer);
    if (input.parentSignal) {
      input.parentSignal.removeEventListener("abort", onParentAbort);
    }
  }
}

export async function synthesizeNeuralSpeech(
  text: string,
  options: SynthesizeNeuralSpeechOptions = {},
): Promise<Blob> {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new NeuralTtsClientError({
      code: "NEURAL_TTS_EMPTY_TEXT",
      message: "Teks narasi kosong — tidak ada suara yang dapat disintesis.",
      retryable: false,
    });
  }

  const voice: NeuralVoiceId =
    options.voice && isValidNeuralVoiceId(options.voice)
      ? options.voice
      : getNeuralTtsVoicePreference(options.storage);
  const rate = clampNeuralTtsRate(options.rate ?? 1.0);
  const emotion = isValidVoiceEmotion(options.emotion)
    ? options.emotion
    : undefined;
  const voiceDirection = normalizeVoiceDirection(options.voiceDirection);
  const endpoint = options.endpoint ?? NEURAL_TTS_ENDPOINT;

  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    throw new NeuralTtsClientError({
      code: "NEURAL_TTS_NO_FETCH",
      message: "API fetch tidak tersedia pada lingkungan ini.",
      retryable: false,
    });
  }

  const timeoutMs = Math.max(1, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const maxRetries = Math.max(
    0,
    Math.floor(options.maxRetries ?? NEURAL_TTS_RETRY_COUNT),
  );
  const retryDelayMs = Math.max(
    0,
    options.retryDelayMs ?? NEURAL_TTS_RETRY_DELAY_MS,
  );
  const sleep = options.sleepImpl ?? delayWithAbort;
  const payloadJson = JSON.stringify({
    text: cleanText,
    voice,
    rate,
    ...(emotion ? { emotion } : {}),
    ...(voiceDirection ? { voiceDirection } : {}),
  });

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await executeNeuralSpeechFetchAttempt({
        endpoint,
        payloadJson,
        fetchImpl,
        timeoutMs,
        parentSignal: options.signal,
      });
    } catch (error) {
      const clientError =
        error instanceof NeuralTtsClientError
          ? error
          : new NeuralTtsClientError(toNeuralTtsTaskError(error));

      if (options.signal?.aborted) {
        throw clientError;
      }

      const retryReason = resolveNeuralRetryReason(clientError);
      if (attempt < maxRetries && retryReason !== null) {
        options.onRetry?.({
          attempt: attempt + 1,
          maxRetries,
          delayMs: retryDelayMs,
          reason: retryReason,
          error: clientError,
        });
        try {
          await sleep(retryDelayMs, options.signal);
        } catch (sleepError) {
          throw new NeuralTtsClientError(toNeuralTtsTaskError(sleepError));
        }
        continue;
      }

      throw clientError;
    }
  }

  throw new NeuralTtsClientError({
    code: "NEURAL_TTS_UNKNOWN_ERROR",
    message: "Terjadi kesalahan tidak terduga saat menghasilkan suara Neural TTS.",
    retryable: true,
  });
}

export async function generateSceneNeuralAudio(
  text: string,
  options: GenerateSceneNeuralAudioOptions,
): Promise<{ asset: NeuralSceneAudioAsset; fromCache: boolean }> {
  const cache = options.cache ?? neuralAudioCacheStore;
  const sceneId = options.sceneId?.trim() || `scene_${options.sceneNumber}`;
  const voice: NeuralVoiceId =
    options.voice && isValidNeuralVoiceId(options.voice)
      ? options.voice
      : getNeuralTtsVoicePreference(options.storage);
  const rate = clampNeuralTtsRate(options.rate ?? 1.0);
  const emotion = isValidVoiceEmotion(options.emotion)
    ? options.emotion
    : undefined;
  const voiceDirection = normalizeVoiceDirection(options.voiceDirection);

  if (!options.forceRegenerate) {
    const cached = cache.getMatchingForScene(
      options.projectId,
      sceneId,
      text,
      voice,
      rate,
      emotion,
      voiceDirection,
    );
    if (cached) {
      const synced =
        options.fallbackFromGeminiVoice !== undefined
          ? (cache.markFallbackFromGeminiVoice(
              options.projectId,
              sceneId,
              options.fallbackFromGeminiVoice,
            ) ?? cached)
          : cached;
      return { asset: synced, fromCache: true };
    }
  }

  const blob = await synthesizeNeuralSpeech(text, {
    ...options,
    voice,
    rate,
    emotion,
    voiceDirection,
  });

  const measuredDuration = await measureAudioBlobDuration(blob).catch(() => null);

  const asset = cache.setForScene({
    projectId: options.projectId,
    sceneId,
    sceneNumber: options.sceneNumber,
    voice,
    rate,
    emotion,
    voiceDirection,
    text,
    blob,
    ...(measuredDuration !== null ? { durationSeconds: measuredDuration } : {}),
    ...(options.fallbackFromGeminiVoice
      ? { fallbackFromGeminiVoice: options.fallbackFromGeminiVoice }
      : {}),
  });

  return { asset, fromCache: false };
}

export async function generateBatchSceneNeuralAudio(
  scenes: readonly NeuralBatchSceneInput[],
  options: GenerateBatchSceneNeuralAudioOptions,
): Promise<GenerateBatchSceneNeuralAudioResult> {
  const cache = options.cache ?? neuralAudioCacheStore;
  const voice: NeuralVoiceId =
    options.voice && isValidNeuralVoiceId(options.voice)
      ? options.voice
      : getNeuralTtsVoicePreference(options.storage);
  const rate = clampNeuralTtsRate(options.rate ?? 1.0);
  const batchDelayMs = Math.max(
    0,
    options.batchDelayMs ?? NEURAL_TTS_BATCH_DELAY_MS,
  );
  const sleep = options.sleepImpl ?? delayWithAbort;

  let generatedCount = 0;
  let cachedCount = 0;
  let preservedCount = 0;
  let failedCount = 0;
  let madeLiveRequest = false;
  const failedScenes: NeuralBatchSceneFailure[] = [];
  const sceneResults: NeuralBatchSceneResultItem[] = [];

  for (let i = 0; i < scenes.length; i += 1) {
    if (options.signal?.aborted) {
      throw createAbortError();
    }

    const scene = scenes[i];
    const sceneId = scene.sceneId?.trim() || `scene_${scene.sceneNumber}`;

    if (options.skipSceneNumbers?.has(scene.sceneNumber)) {
      preservedCount += 1;
      sceneResults.push({
        sceneNumber: scene.sceneNumber,
        sceneId,
        status: "preserved_human",
      });
      continue;
    }

    const emotion = isValidVoiceEmotion(scene.emotion)
      ? scene.emotion
      : undefined;
    const voiceDirection = normalizeVoiceDirection(scene.voiceDirection);

    if (!options.forceRegenerate) {
      const cached = cache.getMatchingForScene(
        options.projectId,
        sceneId,
        scene.narration,
        voice,
        rate,
        emotion,
        voiceDirection,
      );
      if (cached) {
        cachedCount += 1;
        sceneResults.push({
          sceneNumber: scene.sceneNumber,
          sceneId,
          status: "cached",
          asset: cached,
        });
        continue;
      }
    }

    // Jeda ringan antar request live agar koneksi WebSocket Edge TTS tidak diblokir saat batch.
    if (madeLiveRequest && batchDelayMs > 0) {
      options.onProgress?.({
        stage: "throttle_wait",
        sceneIndex: i,
        totalScenes: scenes.length,
        sceneNumber: scene.sceneNumber,
        emotion,
        delayMs: batchDelayMs,
      });
      await sleep(batchDelayMs, options.signal);
    }

    options.onProgress?.({
      stage: "generating",
      sceneIndex: i,
      totalScenes: scenes.length,
      sceneNumber: scene.sceneNumber,
      emotion,
    });

    madeLiveRequest = true;

    try {
      const result = await generateSceneNeuralAudio(scene.narration, {
        ...options,
        projectId: options.projectId,
        sceneNumber: scene.sceneNumber,
        sceneId,
        voice,
        rate,
        emotion,
        voiceDirection,
        cache,
        sleepImpl: sleep,
        onRetry: (retryInfo) => {
          options.onRetry?.(retryInfo);
          options.onProgress?.({
            stage: "retrying",
            sceneIndex: i,
            totalScenes: scenes.length,
            sceneNumber: scene.sceneNumber,
            emotion,
            delayMs: retryInfo.delayMs,
            attempt: retryInfo.attempt,
            maxRetries: retryInfo.maxRetries,
            retryReason: retryInfo.reason,
          });
        },
      });

      if (result.fromCache) {
        cachedCount += 1;
        sceneResults.push({
          sceneNumber: scene.sceneNumber,
          sceneId,
          status: "cached",
          asset: result.asset,
        });
      } else {
        generatedCount += 1;
        sceneResults.push({
          sceneNumber: scene.sceneNumber,
          sceneId,
          status: "generated",
          asset: result.asset,
        });
      }
    } catch (error) {
      if (options.signal?.aborted) {
        throw createAbortError();
      }
      const taskError = toNeuralTtsTaskError(error);
      failedCount += 1;
      failedScenes.push({
        sceneNumber: scene.sceneNumber,
        sceneId,
        error: taskError,
      });
      sceneResults.push({
        sceneNumber: scene.sceneNumber,
        sceneId,
        status: "failed",
        error: taskError,
      });
    }
  }

  return {
    totalScenes: scenes.length,
    generatedCount,
    cachedCount,
    preservedCount,
    failedCount,
    failedScenes,
    sceneResults,
  };
}
