import type { TaskError } from "./agent-types.ts";
import { measureAudioBlobDuration } from "./audio-duration.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import {
  isValidVoiceEmotion,
  normalizeVoiceDirection,
  resolveElevenLabsVoiceSettings,
  type ElevenLabsVoiceSettings,
  type VoiceEmotion,
} from "./voice-emotion.ts";

export { resolveElevenLabsVoiceSettings };
export type { ElevenLabsVoiceSettings };

export const ELEVENLABS_API_KEY_STORAGE_KEY =
  "albet_ai_studio_elevenlabs_api_key";
export const ELEVENLABS_PREFS_STORAGE_KEY =
  "albet_ai_studio_elevenlabs_prefs";
export const ELEVENLABS_API_BASE_URL = "https://api.elevenlabs.io/v1";

const DEFAULT_TIMEOUT_MS = 25_000;

export type ElevenLabsModelId = "eleven_multilingual_v2" | "eleven_flash_v2_5";

export interface ElevenLabsModelOption {
  id: ElevenLabsModelId;
  label: string;
  description: string;
}

export const ELEVENLABS_MODELS: readonly ElevenLabsModelOption[] = [
  {
    id: "eleven_multilingual_v2",
    label: "Multilingual v2 (Natural & Ekspresif)",
    description: "Kualitas narasi paling natural & ekspresif untuk Bahasa Indonesia.",
  },
  {
    id: "eleven_flash_v2_5",
    label: "Flash v2.5 (Cepat & Hemat Kredit)",
    description: "Latensi sangat rendah (~75ms) dan hemat kuota karakter.",
  },
] as const;

export const DEFAULT_ELEVENLABS_MODEL: ElevenLabsModelId =
  "eleven_multilingual_v2";

export interface ElevenLabsVoicePreset {
  voiceId: string;
  name: string;
  gender: "wanita" | "pria";
  style: string;
  label: string;
}

export const ELEVENLABS_VOICE_PRESETS: readonly ElevenLabsVoicePreset[] = [
  {
    voiceId: "EXAVITQu4vr4xnSDxMaL",
    name: "Sarah",
    gender: "wanita",
    style: "Hangat & Profesional",
    label: "Sarah — Wanita (Hangat & Profesional)",
  },
  {
    voiceId: "21m00Tcm4TlvDq8ikWAM",
    name: "Rachel",
    gender: "wanita",
    style: "Jernih & Edukatif",
    label: "Rachel — Wanita (Jernih & Edukatif)",
  },
  {
    voiceId: "pFZP5JQG7iQjIQuC4Bku",
    name: "Lily",
    gender: "wanita",
    style: "Santai & Ramah",
    label: "Lily — Wanita (Santai & Ramah)",
  },
  {
    voiceId: "pNInz6obpgDQGcFmaJgB",
    name: "Adam",
    gender: "pria",
    style: "Narator Tegas",
    label: "Adam — Pria (Narator Tegas)",
  },
  {
    voiceId: "nPczCjzI2devNBz1zQrb",
    name: "Brian",
    gender: "pria",
    style: "Dalam & Storytelling",
    label: "Brian — Pria (Dalam & Storytelling)",
  },
  {
    voiceId: "onwK4e9ZLuTAKqWW03F9",
    name: "Daniel",
    gender: "pria",
    style: "Informatif & Kredibel",
    label: "Daniel — Pria (Informatif & Kredibel)",
  },
] as const;

export const DEFAULT_ELEVENLABS_VOICE_ID = ELEVENLABS_VOICE_PRESETS[0].voiceId;

export interface ElevenLabsPreferences {
  voiceId: string;
  modelId: ElevenLabsModelId;
}

export interface ElevenLabsStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type ElevenLabsListener = () => void;

const keyListeners = new Set<ElevenLabsListener>();
const prefsListeners = new Set<ElevenLabsListener>();

function emitKeyChange(): void {
  for (const listener of keyListeners) {
    listener();
  }
}

function emitPrefsChange(): void {
  for (const listener of prefsListeners) {
    listener();
  }
}

export function subscribeElevenLabsApiKey(
  listener: ElevenLabsListener,
): () => void {
  keyListeners.add(listener);
  return () => {
    keyListeners.delete(listener);
  };
}

export function subscribeElevenLabsPreferences(
  listener: ElevenLabsListener,
): () => void {
  prefsListeners.add(listener);
  return () => {
    prefsListeners.delete(listener);
  };
}

function getDefaultElevenLabsStorage(): ElevenLabsStorageLike | null {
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
  storage?: ElevenLabsStorageLike | null,
): ElevenLabsStorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  return getDefaultElevenLabsStorage();
}

export function getElevenLabsApiKey(
  storage?: ElevenLabsStorageLike | null,
): string | null {
  const target = resolveStorage(storage);
  if (!target) {
    return null;
  }
  try {
    const raw = target.getItem(ELEVENLABS_API_KEY_STORAGE_KEY);
    if (typeof raw !== "string") {
      return null;
    }
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function setElevenLabsApiKey(
  apiKey: string,
  storage?: ElevenLabsStorageLike | null,
): boolean {
  const target = resolveStorage(storage);
  if (!target) {
    return false;
  }
  const trimmed = apiKey.trim();
  try {
    if (trimmed.length === 0) {
      target.removeItem(ELEVENLABS_API_KEY_STORAGE_KEY);
    } else {
      target.setItem(ELEVENLABS_API_KEY_STORAGE_KEY, trimmed);
    }
    emitKeyChange();
    return true;
  } catch {
    return false;
  }
}

export function clearElevenLabsApiKey(
  storage?: ElevenLabsStorageLike | null,
): void {
  const target = resolveStorage(storage);
  if (!target) {
    return;
  }
  try {
    target.removeItem(ELEVENLABS_API_KEY_STORAGE_KEY);
    emitKeyChange();
  } catch {
    // Abaikan jika storage tidak dapat diakses.
  }
}

export function hasElevenLabsApiKey(
  storage?: ElevenLabsStorageLike | null,
): boolean {
  return getElevenLabsApiKey(storage) !== null;
}

export function isValidElevenLabsModelId(
  value: unknown,
): value is ElevenLabsModelId {
  return value === "eleven_multilingual_v2" || value === "eleven_flash_v2_5";
}

export function getElevenLabsPreferences(
  storage?: ElevenLabsStorageLike | null,
): ElevenLabsPreferences {
  const fallback: ElevenLabsPreferences = {
    voiceId: DEFAULT_ELEVENLABS_VOICE_ID,
    modelId: DEFAULT_ELEVENLABS_MODEL,
  };
  const target = resolveStorage(storage);
  if (!target) {
    return fallback;
  }
  try {
    const raw = target.getItem(ELEVENLABS_PREFS_STORAGE_KEY);
    if (!raw) {
      return fallback;
    }
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return fallback;
    }
    const rec = parsed as Record<string, unknown>;
    const voiceId =
      typeof rec.voiceId === "string" && rec.voiceId.trim().length > 0
        ? rec.voiceId.trim()
        : DEFAULT_ELEVENLABS_VOICE_ID;
    const modelId = isValidElevenLabsModelId(rec.modelId)
      ? rec.modelId
      : DEFAULT_ELEVENLABS_MODEL;
    return { voiceId, modelId };
  } catch {
    return fallback;
  }
}

export function setElevenLabsPreferences(
  patch: Partial<ElevenLabsPreferences>,
  storage?: ElevenLabsStorageLike | null,
): ElevenLabsPreferences {
  const current = getElevenLabsPreferences(storage);
  const next: ElevenLabsPreferences = {
    voiceId:
      typeof patch.voiceId === "string" && patch.voiceId.trim().length > 0
        ? patch.voiceId.trim()
        : current.voiceId,
    modelId: isValidElevenLabsModelId(patch.modelId)
      ? patch.modelId
      : current.modelId,
  };
  const target = resolveStorage(storage);
  if (target) {
    try {
      target.setItem(ELEVENLABS_PREFS_STORAGE_KEY, JSON.stringify(next));
      emitPrefsChange();
    } catch {
      // Abaikan jika storage gagal ditulis.
    }
  }
  return next;
}

export function getElevenLabsVoiceName(voiceId?: string): string {
  const found = ELEVENLABS_VOICE_PRESETS.find(
    (preset) => preset.voiceId === voiceId,
  );
  return found ? `${found.name} (${found.gender})` : "Suara AI";
}

export class ElevenLabsClientError extends Error {
  readonly taskError: TaskError;

  constructor(taskError: TaskError) {
    super(taskError.message);
    this.name = "ElevenLabsClientError";
    this.taskError = taskError;
  }
}

const SENSITIVE_KEY_PATTERN =
  /\b(sk[-_][a-zA-Z0-9_-]{8,}|AIza[0-9A-Za-z_-]{10,}|Bearer\s+[a-zA-Z0-9._-]+)\b/g;

function sanitizeErrorText(text: string, apiKey?: string): string {
  let clean = text.replace(SENSITIVE_KEY_PATTERN, "[REDACTED]");
  if (apiKey && apiKey.length >= 6) {
    clean = clean.split(apiKey).join("[REDACTED]");
  }
  return clean;
}

export function toElevenLabsTaskError(
  error: unknown,
  apiKey?: string,
): TaskError {
  if (error instanceof ElevenLabsClientError) {
    return {
      ...error.taskError,
      message: sanitizeErrorText(error.taskError.message, apiKey),
    };
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return {
        code: "ELEVENLABS_TIMEOUT",
        message:
          "Permintaan ke ElevenLabs API melebihi batas waktu. Coba ulangi beberapa saat lagi.",
        retryable: true,
      };
    }
    return {
      code: "ELEVENLABS_NETWORK_ERROR",
      message: sanitizeErrorText(
        `Gagal terhubung ke ElevenLabs API: ${error.message || "gangguan jaringan"}.`,
        apiKey,
      ),
      retryable: true,
    };
  }
  return {
    code: "ELEVENLABS_UNKNOWN_ERROR",
    message: "Terjadi kesalahan tidak terduga saat menghasilkan suara AI.",
    retryable: true,
  };
}

function extractElevenLabsErrorMessage(bodyText: string): string {
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const rec = parsed as Record<string, unknown>;
      if (typeof rec.detail === "string") {
        return rec.detail;
      }
      if (
        rec.detail &&
        typeof rec.detail === "object" &&
        !Array.isArray(rec.detail)
      ) {
        const detailRec = rec.detail as Record<string, unknown>;
        if (typeof detailRec.message === "string") {
          return detailRec.message;
        }
      }
      if (typeof rec.message === "string") {
        return rec.message;
      }
    }
  } catch {
    // Abaikan jika respons bukan JSON.
  }
  return bodyText.trim();
}

function mapHttpError(
  status: number,
  bodyText: string,
  apiKey: string,
): ElevenLabsClientError {
  const rawDetail = extractElevenLabsErrorMessage(bodyText);
  const safeDetail = sanitizeErrorText(rawDetail, apiKey)
    .replace(/\s+/g, " ")
    .slice(0, 200);
  const suffix = safeDetail ? ` (${safeDetail})` : "";

  if (status === 401 || status === 403) {
    return new ElevenLabsClientError({
      code: "ELEVENLABS_INVALID_API_KEY",
      message: `ElevenLabs API Key tidak valid atau ditolak (HTTP ${status})${suffix}. Periksa key Anda di Pengaturan.`,
      retryable: false,
    });
  }
  if (status === 429) {
    return new ElevenLabsClientError({
      code: "ELEVENLABS_RATE_LIMIT",
      message: `Kuota atau batas permintaan ElevenLabs API tercapai (HTTP 429)${suffix}. Tunggu sebentar atau periksa sisa karakter akun Anda.`,
      retryable: true,
    });
  }
  if (status === 400 || status === 422) {
    return new ElevenLabsClientError({
      code: "ELEVENLABS_BAD_REQUEST",
      message: `Permintaan sintesis suara ElevenLabs ditolak (HTTP ${status})${suffix}.`,
      retryable: false,
    });
  }
  if (status === 408 || status >= 500) {
    return new ElevenLabsClientError({
      code: "ELEVENLABS_SERVER_ERROR",
      message: `Layanan ElevenLabs API mengalami gangguan sementara (HTTP ${status})${suffix}.`,
      retryable: true,
    });
  }

  return new ElevenLabsClientError({
    code: "ELEVENLABS_HTTP_ERROR",
    message: `ElevenLabs API mengembalikan status HTTP ${status}${suffix}.`,
    retryable: status >= 500,
  });
}

export interface SceneAudioAsset {
  cacheKey: string;
  projectId: string;
  sceneNumber: number;
  voiceId: string;
  modelId: ElevenLabsModelId;
  emotion?: VoiceEmotion;
  voiceDirection?: string;
  text: string;
  blob: Blob;
  objectUrl: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds?: number;
  createdAt: string;
}

export interface SynthesizeSpeechOptions {
  apiKey?: string;
  voiceId?: string;
  modelId?: ElevenLabsModelId;
  emotion?: VoiceEmotion;
  voiceDirection?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  storage?: ElevenLabsStorageLike | null;
}

export interface GenerateSceneAudioOptions extends SynthesizeSpeechOptions {
  projectId: string;
  sceneNumber: number;
  forceRegenerate?: boolean;
  cache?: SceneAudioCacheStore;
}

export function buildElevenLabsAudioCacheKey(
  voiceId: string,
  modelId: ElevenLabsModelId,
  text: string,
  emotion?: VoiceEmotion,
  voiceDirection?: string,
): string {
  let key = `${voiceId}|${modelId}|${text.trim()}`;
  if (emotion && isValidVoiceEmotion(emotion)) {
    key = `${key}|emo:${emotion}`;
  }
  const cleanDirection = normalizeVoiceDirection(voiceDirection);
  if (cleanDirection) {
    key = `${key}|dir:${cleanDirection}`;
  }
  return key;
}

function buildSceneSlotKey(projectId: string, sceneNumber: number): string {
  return `${projectId}::scene_${sceneNumber}`;
}

export class SceneAudioCacheStore {
  private entries = new Map<string, SceneAudioAsset>();
  private snapshot: Readonly<Record<string, SceneAudioAsset>> = {};
  private listeners = new Set<ElevenLabsListener>();

  getForScene(
    projectId: string,
    sceneNumber: number,
  ): SceneAudioAsset | undefined {
    return this.entries.get(buildSceneSlotKey(projectId, sceneNumber));
  }

  getMatchingForScene(
    projectId: string,
    sceneNumber: number,
    voiceId: string,
    modelId: ElevenLabsModelId,
    text: string,
    emotion?: VoiceEmotion,
    voiceDirection?: string,
  ): SceneAudioAsset | undefined {
    const existing = this.getForScene(projectId, sceneNumber);
    if (!existing) {
      return undefined;
    }
    const expectedKey = buildElevenLabsAudioCacheKey(
      voiceId,
      modelId,
      text,
      emotion,
      voiceDirection,
    );
    return existing.cacheKey === expectedKey ? existing : undefined;
  }

  setForScene(input: {
    projectId: string;
    sceneNumber: number;
    voiceId: string;
    modelId: ElevenLabsModelId;
    emotion?: VoiceEmotion;
    voiceDirection?: string;
    text: string;
    blob: Blob;
    durationSeconds?: number;
  }): SceneAudioAsset {
    const slotKey = buildSceneSlotKey(input.projectId, input.sceneNumber);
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

    const asset: SceneAudioAsset = {
      cacheKey: buildElevenLabsAudioCacheKey(
        input.voiceId,
        input.modelId,
        input.text,
        safeEmotion,
        cleanDirection,
      ),
      projectId: input.projectId,
      sceneNumber: input.sceneNumber,
      voiceId: input.voiceId,
      modelId: input.modelId,
      ...(safeEmotion ? { emotion: safeEmotion } : {}),
      ...(cleanDirection ? { voiceDirection: cleanDirection } : {}),
      text: input.text.trim(),
      blob: input.blob,
      objectUrl,
      mimeType: input.blob.type || "audio/mpeg",
      sizeBytes: input.blob.size,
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
    const slotKey = buildSceneSlotKey(projectId, sceneNumber);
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

  getProjectAudioMap(projectId: string): Record<number, SceneAudioAsset> {
    const map: Record<number, SceneAudioAsset> = {};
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

  getSnapshot(): Readonly<Record<string, SceneAudioAsset>> {
    return this.snapshot;
  }

  subscribe(listener: ElevenLabsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private rebuildSnapshot(): void {
    const next: Record<string, SceneAudioAsset> = {};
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

export const sceneAudioCacheStore = new SceneAudioCacheStore();

export async function synthesizeSpeechWithElevenLabs(
  text: string,
  options: SynthesizeSpeechOptions = {},
): Promise<Blob> {
  const apiKey = options.apiKey?.trim() || getElevenLabsApiKey(options.storage);
  if (!apiKey) {
    throw new ElevenLabsClientError({
      code: "ELEVENLABS_MISSING_API_KEY",
      message:
        "ElevenLabs API Key belum diatur. Tambahkan key di Pengaturan atau header untuk menggunakan Suara AI neural.",
      retryable: false,
    });
  }

  const cleanText = text.trim();
  if (!cleanText) {
    throw new ElevenLabsClientError({
      code: "ELEVENLABS_EMPTY_TEXT",
      message: "Teks narasi kosong — tidak ada suara yang dapat disintesis.",
      retryable: false,
    });
  }

  const prefs = getElevenLabsPreferences(options.storage);
  const voiceId = options.voiceId?.trim() || prefs.voiceId;
  const modelId: ElevenLabsModelId = options.modelId ?? prefs.modelId;
  const emotion = isValidVoiceEmotion(options.emotion)
    ? options.emotion
    : undefined;
  const voiceDirection = normalizeVoiceDirection(options.voiceDirection);
  const voiceSettings = resolveElevenLabsVoiceSettings(emotion, voiceDirection);

  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    throw new ElevenLabsClientError({
      code: "ELEVENLABS_NO_FETCH",
      message: "API fetch tidak tersedia pada lingkungan ini.",
      retryable: false,
    });
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  const onParentAbort = () => {
    controller.abort();
  };
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      options.signal.addEventListener("abort", onParentAbort, { once: true });
    }
  }

  const endpoint = `${ELEVENLABS_API_BASE_URL}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`;

  try {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text: cleanText,
        model_id: modelId,
        voice_settings: voiceSettings,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text();
      throw mapHttpError(response.status, errText, apiKey);
    }

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength === 0) {
      throw new ElevenLabsClientError({
        code: "ELEVENLABS_EMPTY_AUDIO",
        message: "ElevenLabs API mengembalikan berkas audio kosong (0 byte).",
        retryable: true,
      });
    }

    const contentType = response.headers.get("content-type") || "audio/mpeg";
    return new Blob([buffer], {
      type: contentType.includes("audio/") ? contentType : "audio/mpeg",
    });
  } catch (error) {
    if (error instanceof ElevenLabsClientError) {
      throw error;
    }
    throw new ElevenLabsClientError(toElevenLabsTaskError(error, apiKey));
  } finally {
    clearTimeout(timer);
    if (options.signal) {
      options.signal.removeEventListener("abort", onParentAbort);
    }
  }
}

export async function generateSceneAudioWithElevenLabs(
  text: string,
  options: GenerateSceneAudioOptions,
): Promise<{ asset: SceneAudioAsset; fromCache: boolean }> {
  const cache = options.cache ?? sceneAudioCacheStore;
  const prefs = getElevenLabsPreferences(options.storage);
  const voiceId = options.voiceId?.trim() || prefs.voiceId;
  const modelId: ElevenLabsModelId = options.modelId ?? prefs.modelId;
  const emotion = isValidVoiceEmotion(options.emotion)
    ? options.emotion
    : undefined;
  const voiceDirection = normalizeVoiceDirection(options.voiceDirection);

  if (!options.forceRegenerate) {
    const cached = cache.getMatchingForScene(
      options.projectId,
      options.sceneNumber,
      voiceId,
      modelId,
      text,
      emotion,
      voiceDirection,
    );
    if (cached) {
      return { asset: cached, fromCache: true };
    }
  }

  const blob = await synthesizeSpeechWithElevenLabs(text, {
    ...options,
    voiceId,
    modelId,
    emotion,
    voiceDirection,
  });

  const measuredDuration = await measureAudioBlobDuration(blob).catch(() => null);

  const asset = cache.setForScene({
    projectId: options.projectId,
    sceneNumber: options.sceneNumber,
    voiceId,
    modelId,
    emotion,
    voiceDirection,
    text,
    blob,
    ...(measuredDuration !== null ? { durationSeconds: measuredDuration } : {}),
  });

  return { asset, fromCache: false };
}
