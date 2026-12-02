import {
  normalizeCinematicConfig,
} from "./cinematic-types.ts";
import {
  DEFAULT_ELEVENLABS_MODEL,
  DEFAULT_ELEVENLABS_VOICE_ID,
  ELEVENLABS_VOICE_PRESETS,
  getElevenLabsPreferences,
  getElevenLabsVoiceName,
  hasElevenLabsApiKey,
  isValidElevenLabsModelId,
  setElevenLabsPreferences,
  type ElevenLabsModelId,
  type SceneAudioAsset,
} from "./elevenlabs-client.ts";
import { hasGeminiApiKey, type GeminiStorageLike } from "./gemini-client.ts";
import {
  DEFAULT_GEMINI_TTS_VOICE,
  GEMINI_TTS_VOICE_PRESETS,
  getGeminiTtsVoiceLabel,
  getGeminiTtsVoicePreference,
  isValidGeminiTtsVoiceName,
  mapGeminiVoiceToNeuralVoice,
  setGeminiTtsVoicePreference,
  type GeminiTtsSceneAudioAsset,
  type GeminiTtsVoiceName,
} from "./gemini-tts-client.ts";
import {
  DEFAULT_NEURAL_VOICE_ID,
  NEURAL_VOICE_PRESETS,
  clampNeuralTtsRate,
  getNeuralTtsVoicePreference,
  getNeuralVoiceLabel,
  isValidNeuralVoiceId,
  setNeuralTtsVoicePreference,
  type NeuralSceneAudioAsset,
  type NeuralVoiceId,
} from "./neural-tts-client.ts";
import type { WorkspaceMediaConfig } from "./workers/scriptwriter.worker.ts";

export const VOICE_ENGINE_PREFS_STORAGE_KEY = "albet_ai_studio_voice_engine";
export const LAST_VOICE_PREFS_STORAGE_KEY = "albet_ai_studio_last_voice_prefs";

export type VoiceEngineId =
  | "gemini_tts"
  | "edge_neural"
  | "elevenlabs"
  | "web_speech";

export interface VoiceEngineOption {
  id: VoiceEngineId;
  label: string;
  shortLabel: string;
  description: string;
}

export const VOICE_ENGINE_OPTIONS: readonly VoiceEngineOption[] = [
  {
    id: "edge_neural",
    label: "Edge Neural TTS — Ardi (Default · Gratis)",
    shortLabel: "Edge Neural TTS",
    description:
      "Suara neural Microsoft Edge Bahasa Indonesia (Ardi / Gadis) gratis tanpa API Key lewat /api/tts.",
  },
  {
    id: "gemini_tts",
    label: "Gemini AI Voice (Ekspresif · Pakai Gemini Key)",
    shortLabel: "Gemini AI Voice",
    description:
      "Narasi Bahasa Indonesia ekspresif berbasis Gemini Native TTS (WAV 24kHz) yang mengikuti gaya bahasa proyek.",
  },
  {
    id: "elevenlabs",
    label: "ElevenLabs (Opsional)",
    shortLabel: "ElevenLabs AI",
    description:
      "Suara neural studio premium ElevenLabs (Multilingual v2 / Flash v2.5) menggunakan ElevenLabs API Key.",
  },
  {
    id: "web_speech",
    label: "Web Speech (Fallback)",
    shortLabel: "Web Speech",
    description:
      "Sintesis suara bawaan browser langsung tanpa panggilan API (khusus preview; tidak terekam ke .webm).",
  },
] as const;

export type VoiceEngineListener = () => void;

const engineListeners = new Set<VoiceEngineListener>();
const lastVoiceListeners = new Set<VoiceEngineListener>();

function emitEngineChange(): void {
  for (const listener of engineListeners) {
    listener();
  }
  for (const listener of lastVoiceListeners) {
    listener();
  }
}

function emitLastVoiceChange(): void {
  for (const listener of lastVoiceListeners) {
    listener();
  }
}

export function subscribeVoiceEnginePreference(
  listener: VoiceEngineListener,
): () => void {
  engineListeners.add(listener);
  return () => {
    engineListeners.delete(listener);
  };
}

export function subscribeLastUsedVoicePreferences(
  listener: VoiceEngineListener,
): () => void {
  lastVoiceListeners.add(listener);
  return () => {
    lastVoiceListeners.delete(listener);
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

export function isValidVoiceEngineId(value: unknown): value is VoiceEngineId {
  return (
    value === "gemini_tts" ||
    value === "edge_neural" ||
    value === "elevenlabs" ||
    value === "web_speech"
  );
}

export function normalizeVoiceEngineId(value: unknown): VoiceEngineId | null {
  if (isValidVoiceEngineId(value)) {
    return value;
  }
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "gemini" || normalized === "gemini_tts") {
    return "gemini_tts";
  }
  if (normalized === "edge" || normalized === "edge_neural") {
    return "edge_neural";
  }
  if (normalized === "elevenlabs") {
    return "elevenlabs";
  }
  if (normalized === "webspeech" || normalized === "web_speech") {
    return "web_speech";
  }
  return null;
}

export function getVoiceEngineLabel(engineId: VoiceEngineId): string {
  const found = VOICE_ENGINE_OPTIONS.find((item) => item.id === engineId);
  return found ? found.shortLabel : "Edge Neural TTS";
}

function readRawLastVoicePrefs(
  storage: GeminiStorageLike | null,
): Record<string, unknown> | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(LAST_VOICE_PREFS_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Abaikan jika data korup.
  }
  return null;
}

export function getVoiceEnginePreference(
  storage?: GeminiStorageLike | null,
): VoiceEngineId {
  const target = resolveStorage(storage);
  if (target) {
    try {
      const raw = target.getItem(VOICE_ENGINE_PREFS_STORAGE_KEY);
      if (raw) {
        const trimmed = raw.trim();
        const direct = normalizeVoiceEngineId(trimmed);
        if (direct) {
          return direct;
        }
        const parsed: unknown = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const engine = normalizeVoiceEngineId(
            (parsed as Record<string, unknown>).engine,
          );
          if (engine) {
            return engine;
          }
        }
      }
    } catch {
      // Gunakan fallback jika data korup.
    }

    const lastPrefs = readRawLastVoicePrefs(target);
    const fromLast = normalizeVoiceEngineId(lastPrefs?.voiceEngine);
    if (fromLast) {
      return fromLast;
    }
  }

  // Default voiceover konten: Ardi Edge Neural TTS (gratis, stabil, tanpa kuota limit)
  return "edge_neural";
}

export function setVoiceEnginePreference(
  engine: VoiceEngineId,
  storage?: GeminiStorageLike | null,
): VoiceEngineId {
  const safeEngine: VoiceEngineId =
    normalizeVoiceEngineId(engine) ?? "edge_neural";
  const target = resolveStorage(storage);
  if (target) {
    try {
      target.setItem(
        VOICE_ENGINE_PREFS_STORAGE_KEY,
        JSON.stringify({ engine: safeEngine }),
      );
      const existingLast = readRawLastVoicePrefs(target);
      if (existingLast) {
        target.setItem(
          LAST_VOICE_PREFS_STORAGE_KEY,
          JSON.stringify({ ...existingLast, voiceEngine: safeEngine }),
        );
      }
      emitEngineChange();
    } catch {
      // Abaikan jika storage tidak dapat ditulis.
    }
  }
  return safeEngine;
}

export interface LastUsedVoicePreferences {
  voiceEngine: VoiceEngineId;
  geminiVoice: GeminiTtsVoiceName;
  edgeVoice: NeuralVoiceId;
  elevenLabsVoice: string;
  elevenLabsModel: ElevenLabsModelId;
  webSpeechVoiceURI?: string;
  ttsRate: number;
}

export interface SafeVoiceEngineOptions {
  storage?: GeminiStorageLike | null;
  hasGeminiKey?: boolean;
  hasElevenLabsKey?: boolean;
  edgeAvailable?: boolean;
}

export interface ResolvedDefaultVoicePreferences
  extends LastUsedVoicePreferences {
  preferredVoiceEngine: VoiceEngineId;
  didFallback: boolean;
  fallbackReason?: string;
}

export function getLastUsedVoicePreferences(
  storage?: GeminiStorageLike | null,
): LastUsedVoicePreferences {
  const target = resolveStorage(storage);
  const raw = readRawLastVoicePrefs(target);

  const voiceEngine =
    normalizeVoiceEngineId(raw?.voiceEngine) ?? getVoiceEnginePreference(storage);

  const geminiVoice = isValidGeminiTtsVoiceName(raw?.geminiVoice)
    ? raw.geminiVoice
    : getGeminiTtsVoicePreference(storage);

  const edgeVoice = isValidNeuralVoiceId(raw?.edgeVoice)
    ? raw.edgeVoice
    : getNeuralTtsVoicePreference(storage);

  const fallbackEl = getElevenLabsPreferences(storage);
  const elevenLabsVoice =
    typeof raw?.elevenLabsVoice === "string" &&
    raw.elevenLabsVoice.trim().length > 0
      ? raw.elevenLabsVoice.trim()
      : fallbackEl.voiceId || DEFAULT_ELEVENLABS_VOICE_ID;

  const elevenLabsModel = isValidElevenLabsModelId(raw?.elevenLabsModel)
    ? raw.elevenLabsModel
    : fallbackEl.modelId || DEFAULT_ELEVENLABS_MODEL;

  const webSpeechVoiceURI =
    typeof raw?.webSpeechVoiceURI === "string" &&
    raw.webSpeechVoiceURI.trim().length > 0
      ? raw.webSpeechVoiceURI.trim()
      : undefined;

  const rawRate =
    typeof raw?.ttsRate === "number" && Number.isFinite(raw.ttsRate)
      ? raw.ttsRate
      : 1.0;
  const ttsRate = clampNeuralTtsRate(rawRate);

  return {
    voiceEngine,
    geminiVoice: geminiVoice || DEFAULT_GEMINI_TTS_VOICE,
    edgeVoice: edgeVoice || DEFAULT_NEURAL_VOICE_ID,
    elevenLabsVoice,
    elevenLabsModel,
    ...(webSpeechVoiceURI ? { webSpeechVoiceURI } : {}),
    ttsRate,
  };
}

let cachedDefaultPrefsSignature: string | null = null;
let cachedDefaultPrefsValue: LastUsedVoicePreferences | null = null;

export function getLastUsedVoicePreferencesSnapshot(): LastUsedVoicePreferences {
  const current = getLastUsedVoicePreferences();
  const signature = JSON.stringify(current);
  if (cachedDefaultPrefsValue && cachedDefaultPrefsSignature === signature) {
    return cachedDefaultPrefsValue;
  }
  cachedDefaultPrefsSignature = signature;
  cachedDefaultPrefsValue = current;
  return current;
}

export function saveLastUsedVoicePreferences(
  patch: Partial<LastUsedVoicePreferences>,
  storage?: GeminiStorageLike | null,
): LastUsedVoicePreferences {
  const current = getLastUsedVoicePreferences(storage);

  const nextVoiceEngine =
    patch.voiceEngine !== undefined
      ? (normalizeVoiceEngineId(patch.voiceEngine) ?? current.voiceEngine)
      : current.voiceEngine;

  const nextGeminiVoice =
    patch.geminiVoice !== undefined && isValidGeminiTtsVoiceName(patch.geminiVoice)
      ? patch.geminiVoice
      : current.geminiVoice;

  const nextEdgeVoice =
    patch.edgeVoice !== undefined && isValidNeuralVoiceId(patch.edgeVoice)
      ? patch.edgeVoice
      : current.edgeVoice;

  const nextElevenLabsVoice =
    typeof patch.elevenLabsVoice === "string" &&
    patch.elevenLabsVoice.trim().length > 0
      ? patch.elevenLabsVoice.trim()
      : current.elevenLabsVoice;

  const nextElevenLabsModel =
    patch.elevenLabsModel !== undefined &&
    isValidElevenLabsModelId(patch.elevenLabsModel)
      ? patch.elevenLabsModel
      : current.elevenLabsModel;

  const hasWebSpeechPatch = Object.prototype.hasOwnProperty.call(
    patch,
    "webSpeechVoiceURI",
  );
  const nextWebSpeechVoiceURI = hasWebSpeechPatch
    ? typeof patch.webSpeechVoiceURI === "string" &&
      patch.webSpeechVoiceURI.trim().length > 0
      ? patch.webSpeechVoiceURI.trim()
      : undefined
    : current.webSpeechVoiceURI;

  const nextTtsRate =
    patch.ttsRate !== undefined && Number.isFinite(patch.ttsRate)
      ? clampNeuralTtsRate(patch.ttsRate)
      : current.ttsRate;

  const next: LastUsedVoicePreferences = {
    voiceEngine: nextVoiceEngine,
    geminiVoice: nextGeminiVoice,
    edgeVoice: nextEdgeVoice,
    elevenLabsVoice: nextElevenLabsVoice,
    elevenLabsModel: nextElevenLabsModel,
    ...(nextWebSpeechVoiceURI
      ? { webSpeechVoiceURI: nextWebSpeechVoiceURI }
      : {}),
    ttsRate: nextTtsRate,
  };

  const target = resolveStorage(storage);
  if (target) {
    try {
      target.setItem(LAST_VOICE_PREFS_STORAGE_KEY, JSON.stringify(next));
      if (patch.voiceEngine !== undefined) {
        target.setItem(
          VOICE_ENGINE_PREFS_STORAGE_KEY,
          JSON.stringify({ engine: nextVoiceEngine }),
        );
      }
      if (patch.geminiVoice !== undefined) {
        setGeminiTtsVoicePreference(nextGeminiVoice, storage);
      }
      if (patch.edgeVoice !== undefined) {
        setNeuralTtsVoicePreference(nextEdgeVoice, storage);
      }
      if (
        patch.elevenLabsVoice !== undefined ||
        patch.elevenLabsModel !== undefined
      ) {
        setElevenLabsPreferences(
          {
            voiceId: nextElevenLabsVoice,
            modelId: nextElevenLabsModel,
          },
          storage,
        );
      }
      if (patch.voiceEngine !== undefined) {
        emitEngineChange();
      } else {
        emitLastVoiceChange();
      }
    } catch {
      // Abaikan jika storage tidak dapat ditulis.
    }
  }

  return next;
}

export function resolveSafeVoiceEngine(
  preferredEngine: VoiceEngineId,
  options: SafeVoiceEngineOptions = {},
): {
  engine: VoiceEngineId;
  didFallback: boolean;
  fallbackReason?: string;
} {
  const safePreferred = normalizeVoiceEngineId(preferredEngine) ?? "edge_neural";
  const hasGemini = options.hasGeminiKey ?? hasGeminiApiKey(options.storage);
  const hasElevenLabs =
    options.hasElevenLabsKey ?? hasElevenLabsApiKey(options.storage);
  const fallbackEngine: VoiceEngineId =
    options.edgeAvailable === false ? "web_speech" : "edge_neural";

  if (safePreferred === "gemini_tts" && !hasGemini) {
    return {
      engine: fallbackEngine,
      didFallback: true,
      fallbackReason:
        "Gemini API Key belum diatur — fallback otomatis ke Edge Neural TTS / Web Speech.",
    };
  }

  if (safePreferred === "elevenlabs" && !hasElevenLabs) {
    return {
      engine: fallbackEngine,
      didFallback: true,
      fallbackReason:
        "ElevenLabs API Key belum diatur — fallback otomatis ke Edge Neural TTS / Web Speech.",
    };
  }

  return {
    engine: safePreferred,
    didFallback: false,
  };
}

export function resolveDefaultVoicePreferences(
  storage?: GeminiStorageLike | null,
  options: Omit<SafeVoiceEngineOptions, "storage"> = {},
): ResolvedDefaultVoicePreferences {
  const prefs = getLastUsedVoicePreferences(storage);
  const safe = resolveSafeVoiceEngine(prefs.voiceEngine, {
    ...options,
    storage,
  });
  return {
    ...prefs,
    voiceEngine: safe.engine,
    preferredVoiceEngine: prefs.voiceEngine,
    didFallback: safe.didFallback,
    ...(safe.fallbackReason ? { fallbackReason: safe.fallbackReason } : {}),
  };
}

export function buildDefaultWorkspaceMediaConfig(
  durationSeconds: number,
  persisted?: WorkspaceMediaConfig,
  storage?: GeminiStorageLike | null,
  options: Omit<SafeVoiceEngineOptions, "storage"> = {},
): WorkspaceMediaConfig {
  const defaults = resolveDefaultVoicePreferences(storage, options);
  const requestedEngine = persisted?.voiceEngine
    ? resolveSafeVoiceEngine(persisted.voiceEngine, { ...options, storage })
        .engine
    : defaults.voiceEngine;
  const ttsVoiceURI = persisted?.ttsVoiceURI ?? defaults.webSpeechVoiceURI;

  return {
    aspectRatio:
      persisted?.aspectRatio ?? (durationSeconds >= 180 ? "16:9" : "9:16"),
    ttsRate: clampNeuralTtsRate(persisted?.ttsRate ?? defaults.ttsRate),
    ...(ttsVoiceURI ? { ttsVoiceURI } : {}),
    ttsEnabled: persisted?.ttsEnabled ?? true,
    showSubtitles: persisted?.showSubtitles ?? true,
    voiceEngine: requestedEngine,
    geminiVoiceName: persisted?.geminiVoiceName ?? defaults.geminiVoice,
    neuralVoiceId: persisted?.neuralVoiceId ?? defaults.edgeVoice,
    elevenLabsVoiceId: persisted?.elevenLabsVoiceId ?? defaults.elevenLabsVoice,
    elevenLabsModelId: persisted?.elevenLabsModelId ?? defaults.elevenLabsModel,
    cinematic: normalizeCinematicConfig(persisted?.cinematic),
  };
}

export type HumanVoiceSource = "recording" | "upload";

export interface HumanSceneAudioAsset {
  projectId: string;
  sceneNumber: number;
  source: HumanVoiceSource;
  fileName: string;
  blob: Blob;
  objectUrl: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds?: number;
  createdAt: string;
}

function buildHumanSlotKey(projectId: string, sceneNumber: number): string {
  return `${projectId}::scene_${sceneNumber}`;
}

export class HumanVoiceAudioStore {
  private entries = new Map<string, HumanSceneAudioAsset>();
  private snapshot: Readonly<Record<string, HumanSceneAudioAsset>> = {};
  private listeners = new Set<VoiceEngineListener>();

  getForScene(
    projectId: string,
    sceneNumber: number,
  ): HumanSceneAudioAsset | undefined {
    return this.entries.get(buildHumanSlotKey(projectId, sceneNumber));
  }

  setForScene(input: {
    projectId: string;
    sceneNumber: number;
    source: HumanVoiceSource;
    fileName: string;
    blob: Blob;
    durationSeconds?: number;
  }): HumanSceneAudioAsset {
    const slotKey = buildHumanSlotKey(input.projectId, input.sceneNumber);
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

    const asset: HumanSceneAudioAsset = {
      projectId: input.projectId,
      sceneNumber: input.sceneNumber,
      source: input.source,
      fileName: input.fileName.trim() || `suara-scene-${input.sceneNumber}.webm`,
      blob: input.blob,
      objectUrl,
      mimeType: input.blob.type || "audio/webm",
      sizeBytes: input.blob.size,
      ...(input.durationSeconds !== undefined &&
      Number.isFinite(input.durationSeconds)
        ? { durationSeconds: input.durationSeconds }
        : {}),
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
    const slotKey = buildHumanSlotKey(projectId, sceneNumber);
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

  removeForScene(projectId: string, sceneNumber: number): boolean {
    const slotKey = buildHumanSlotKey(projectId, sceneNumber);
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

  getProjectAudioMap(projectId: string): Record<number, HumanSceneAudioAsset> {
    const map: Record<number, HumanSceneAudioAsset> = {};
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

  getSnapshot(): Readonly<Record<string, HumanSceneAudioAsset>> {
    return this.snapshot;
  }

  subscribe(listener: VoiceEngineListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private rebuildSnapshot(): void {
    const next: Record<string, HumanSceneAudioAsset> = {};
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

export const humanVoiceAudioStore = new HumanVoiceAudioStore();

export type SceneAudioOrigin =
  | "human_recording"
  | "human_upload"
  | "gemini_tts"
  | "edge_neural"
  | "elevenlabs";

export type VoiceCharacterGender = "wanita" | "pria";

export interface ResolvedSceneAudioAsset {
  origin: SceneAudioOrigin;
  projectId: string;
  sceneNumber: number;
  blob: Blob;
  objectUrl: string;
  mimeType: string;
  sizeBytes: number;
  /** Durasi asli berkas audio dalam detik (jika sudah terukur). */
  durationSeconds?: number;
  /** Rate yang sudah tercetak pada audio (1.0 untuk Gemini/ElevenLabs/Human; rate Edge untuk Edge Neural). */
  bakedRate: number;
  /** Bila true (suara rekaman/upload manusia), pemutaran & render menjaga kecepatan natural 1.0x. */
  preserveNaturalRate?: boolean;
  /** Menandakan trek ini adalah fallback otomatis Edge Neural saat Gemini terkena rate limit. */
  isGeminiFallback?: boolean;
  badgeLabel: string;
  detailLabel: string;
}

export function mapElevenLabsVoiceToNeuralVoice(
  voiceId?: string,
  fallbackVoice: NeuralVoiceId = DEFAULT_NEURAL_VOICE_ID,
): NeuralVoiceId {
  const found = ELEVENLABS_VOICE_PRESETS.find(
    (item) => item.voiceId === voiceId,
  );
  if (!found) {
    return fallbackVoice;
  }
  return found.gender === "pria" ? "id-ID-ArdiNeural" : "id-ID-GadisNeural";
}

export function resolveVoiceCharacterGender(input: {
  voiceEngine: VoiceEngineId;
  geminiVoiceName?: GeminiTtsVoiceName;
  neuralVoiceId?: NeuralVoiceId;
  elevenLabsVoiceId?: string;
}): VoiceCharacterGender {
  if (input.voiceEngine === "gemini_tts") {
    const found = GEMINI_TTS_VOICE_PRESETS.find(
      (item) => item.voiceName === input.geminiVoiceName,
    );
    return found?.gender ?? "wanita";
  }
  if (input.voiceEngine === "edge_neural") {
    const found = NEURAL_VOICE_PRESETS.find(
      (item) => item.voiceId === input.neuralVoiceId,
    );
    return found?.gender ?? "wanita";
  }
  if (input.voiceEngine === "elevenlabs") {
    const found = ELEVENLABS_VOICE_PRESETS.find(
      (item) => item.voiceId === input.elevenLabsVoiceId,
    );
    return found?.gender ?? "wanita";
  }
  return "wanita";
}

export interface ResolveProjectSceneAudioMapInput {
  scenes: readonly { sceneNumber: number }[];
  activeVoiceEngine: VoiceEngineId;
  activeGeminiVoice: GeminiTtsVoiceName;
  activeNeuralVoice: NeuralVoiceId;
  activeElevenLabsVoice: string;
  activeElevenLabsModel: ElevenLabsModelId;
  hasGeminiKey: boolean;
  hasElevenLabsKey: boolean;
  humanVoiceMap: Readonly<Record<number, HumanSceneAudioAsset>>;
  geminiAudioMap: Readonly<Record<number, GeminiTtsSceneAudioAsset>>;
  neuralAudioMap: Readonly<Record<number, NeuralSceneAudioAsset>>;
  elevenLabsAudioMap: Readonly<Record<number, SceneAudioAsset>>;
}

export interface ResolveProjectSceneAudioMapResult {
  sceneAudioMap: Record<number, ResolvedSceneAudioAsset>;
  resolvedEngine: VoiceEngineId;
  activeGender: VoiceCharacterGender;
  recommendedEdgeVoice: NeuralVoiceId;
  geminiFallbackSceneNumbers: number[];
  missingSceneNumbers: number[];
  hasMixedGeminiFallback: boolean;
  hasPartialAudioCoverage: boolean;
  staleCharacterAudioCount: number;
}

/**
 * Membentuk `sceneAudioMap` secara ketat & konsisten sesuai mesin + karakter suara aktif:
 * - Rekaman/upload suara sendiri (human) selalu diprioritaskan untuk scene terkait.
 * - Audio AI hanya dipakai jika cocok dengan mesin & karakter suara yang sedang dipilih
 *   (tidak mencampur Kore vs Puck, Gadis vs Ardi, atau Edge lama saat memilih Gemini).
 * - Untuk fallback otomatis Gemini -> Edge Neural akibat rate limit, hanya diterima jika
 *   berasal dari fallback karakter Gemini aktif & bergender sama, sekaligus menandai
 *   `hasMixedGeminiFallback` agar UI dapat menawarkan "Samakan Semua Scene ke Edge Neural".
 */
export function resolveProjectSceneAudioMap(
  input: ResolveProjectSceneAudioMapInput,
): ResolveProjectSceneAudioMapResult {
  const safeResolution = resolveSafeVoiceEngine(input.activeVoiceEngine, {
    hasGeminiKey: input.hasGeminiKey,
    hasElevenLabsKey: input.hasElevenLabsKey,
  });
  const resolvedEngine = safeResolution.engine;

  const activeGender = resolveVoiceCharacterGender({
    voiceEngine: resolvedEngine,
    geminiVoiceName: input.activeGeminiVoice,
    neuralVoiceId: input.activeNeuralVoice,
    elevenLabsVoiceId: input.activeElevenLabsVoice,
  });

  const recommendedEdgeVoice: NeuralVoiceId =
    input.activeVoiceEngine === "gemini_tts"
      ? mapGeminiVoiceToNeuralVoice(input.activeGeminiVoice, input.activeNeuralVoice)
      : input.activeVoiceEngine === "elevenlabs"
        ? mapElevenLabsVoiceToNeuralVoice(
            input.activeElevenLabsVoice,
            input.activeNeuralVoice,
          )
        : input.activeNeuralVoice;

  const sceneAudioMap: Record<number, ResolvedSceneAudioAsset> = {};
  const geminiFallbackSceneNumbers: number[] = [];
  const missingSceneNumbers: number[] = [];
  let staleCharacterAudioCount = 0;

  for (const scene of input.scenes) {
    const num = scene.sceneNumber;
    const humanAsset = input.humanVoiceMap[num];
    if (humanAsset) {
      sceneAudioMap[num] = {
        origin:
          humanAsset.source === "recording"
            ? "human_recording"
            : "human_upload",
        projectId: humanAsset.projectId,
        sceneNumber: num,
        blob: humanAsset.blob,
        objectUrl: humanAsset.objectUrl,
        mimeType: humanAsset.mimeType,
        sizeBytes: humanAsset.sizeBytes,
        ...(humanAsset.durationSeconds !== undefined
          ? { durationSeconds: humanAsset.durationSeconds }
          : {}),
        bakedRate: 1.0,
        preserveNaturalRate: true,
        badgeLabel:
          humanAsset.source === "recording" ? "Rekaman Mic" : "Upload Audio",
        detailLabel: humanAsset.fileName,
      };
      continue;
    }

    if (resolvedEngine === "gemini_tts") {
      const geminiAsset = input.geminiAudioMap[num];
      if (geminiAsset && geminiAsset.voiceName === input.activeGeminiVoice) {
        sceneAudioMap[num] = {
          origin: "gemini_tts",
          projectId: geminiAsset.projectId,
          sceneNumber: num,
          blob: geminiAsset.blob,
          objectUrl: geminiAsset.objectUrl,
          mimeType: geminiAsset.mimeType,
          sizeBytes: geminiAsset.sizeBytes,
          ...(geminiAsset.durationSeconds !== undefined
            ? { durationSeconds: geminiAsset.durationSeconds }
            : {}),
          bakedRate: 1.0,
          badgeLabel: "Gemini WAV",
          detailLabel: `${getGeminiTtsVoiceLabel(geminiAsset.voiceName)} · ${geminiAsset.modelUsed}`,
        };
        continue;
      }

      if (geminiAsset && geminiAsset.voiceName !== input.activeGeminiVoice) {
        staleCharacterAudioCount += 1;
      }

      const expectedFallbackEdgeVoice = mapGeminiVoiceToNeuralVoice(
        input.activeGeminiVoice,
        input.activeNeuralVoice,
      );
      const edgeFallbackAsset = input.neuralAudioMap[num];
      if (
        edgeFallbackAsset &&
        edgeFallbackAsset.voice === expectedFallbackEdgeVoice &&
        edgeFallbackAsset.fallbackFromGeminiVoice === input.activeGeminiVoice
      ) {
        sceneAudioMap[num] = {
          origin: "edge_neural",
          projectId: edgeFallbackAsset.projectId,
          sceneNumber: num,
          blob: edgeFallbackAsset.blob,
          objectUrl: edgeFallbackAsset.objectUrl,
          mimeType: edgeFallbackAsset.mimeType,
          sizeBytes: edgeFallbackAsset.sizeBytes,
          ...(edgeFallbackAsset.durationSeconds !== undefined
            ? { durationSeconds: edgeFallbackAsset.durationSeconds }
            : {}),
          bakedRate: edgeFallbackAsset.rate,
          isGeminiFallback: true,
          badgeLabel: "Edge MP3 · Fallback",
          detailLabel: `${getNeuralVoiceLabel(edgeFallbackAsset.voice)} · ${edgeFallbackAsset.rate.toFixed(1)}x (Auto-Fallback Gemini)`,
        };
        geminiFallbackSceneNumbers.push(num);
        continue;
      }

      missingSceneNumbers.push(num);
      continue;
    }

    if (resolvedEngine === "edge_neural") {
      const edgeAsset = input.neuralAudioMap[num];
      if (edgeAsset && edgeAsset.voice === input.activeNeuralVoice) {
        sceneAudioMap[num] = {
          origin: "edge_neural",
          projectId: edgeAsset.projectId,
          sceneNumber: num,
          blob: edgeAsset.blob,
          objectUrl: edgeAsset.objectUrl,
          mimeType: edgeAsset.mimeType,
          sizeBytes: edgeAsset.sizeBytes,
          ...(edgeAsset.durationSeconds !== undefined
            ? { durationSeconds: edgeAsset.durationSeconds }
            : {}),
          bakedRate: edgeAsset.rate,
          badgeLabel: "Edge MP3",
          detailLabel: `${getNeuralVoiceLabel(edgeAsset.voice)} · ${edgeAsset.rate.toFixed(1)}x`,
        };
      } else {
        if (edgeAsset && edgeAsset.voice !== input.activeNeuralVoice) {
          staleCharacterAudioCount += 1;
        }
        missingSceneNumbers.push(num);
      }
      continue;
    }

    if (resolvedEngine === "elevenlabs") {
      const elAsset = input.elevenLabsAudioMap[num];
      if (
        elAsset &&
        elAsset.voiceId === input.activeElevenLabsVoice &&
        elAsset.modelId === input.activeElevenLabsModel
      ) {
        sceneAudioMap[num] = {
          origin: "elevenlabs",
          projectId: elAsset.projectId,
          sceneNumber: num,
          blob: elAsset.blob,
          objectUrl: elAsset.objectUrl,
          mimeType: elAsset.mimeType,
          sizeBytes: elAsset.sizeBytes,
          ...(elAsset.durationSeconds !== undefined
            ? { durationSeconds: elAsset.durationSeconds }
            : {}),
          bakedRate: 1.0,
          badgeLabel: "ElevenLabs MP3",
          detailLabel: `${getElevenLabsVoiceName(elAsset.voiceId)} · ${elAsset.modelId}`,
        };
      } else {
        if (elAsset) {
          staleCharacterAudioCount += 1;
        }
        missingSceneNumbers.push(num);
      }
      continue;
    }

    // Mode web_speech: hanya rekaman/upload manusia yang masuk ke sceneAudioMap.
    missingSceneNumbers.push(num);
  }

  const readyCount = Object.keys(sceneAudioMap).length;
  const hasMixedGeminiFallback =
    resolvedEngine === "gemini_tts" && geminiFallbackSceneNumbers.length > 0;
  const hasPartialAudioCoverage =
    resolvedEngine !== "web_speech" &&
    readyCount > 0 &&
    missingSceneNumbers.length > 0;

  return {
    sceneAudioMap,
    resolvedEngine,
    activeGender,
    recommendedEdgeVoice,
    geminiFallbackSceneNumbers,
    missingSceneNumbers,
    hasMixedGeminiFallback,
    hasPartialAudioCoverage,
    staleCharacterAudioCount,
  };
}
