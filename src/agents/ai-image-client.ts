import type { TaskError } from "./agent-types.ts";
import type { ContentPresetId } from "./content-presets.ts";
import {
  GEMINI_API_BASE_URL,
  getGeminiApiKey,
  type GeminiStorageLike,
} from "./gemini-client.ts";
import { DEFAULT_GEMINI_IMAGE_MODEL } from "./gemini-image-client.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import type {
  SceneVisualMedia,
  ScriptScene,
  VideoAspectRatio,
} from "./workers/scriptwriter.worker.ts";

export const POLLINATIONS_IMAGE_BASE_URL = "https://image.pollinations.ai/prompt";
export const DEFAULT_POLLINATIONS_MODEL = "flux";
export const AI_IMAGE_BATCH_DELAY_MS = 450;
const DEFAULT_IMAGE_TIMEOUT_MS = 35_000;

export type AiImageStyleId =
  | "stickman"
  | "cartoon_2d"
  | "editorial_kurzgesagt"
  | "cinematic";

export interface AiImageStylePreset {
  id: AiImageStyleId;
  label: string;
  shortLabel: string;
  description: string;
  promptDirective: string;
}

export const AI_IMAGE_STYLE_PRESETS: readonly AiImageStylePreset[] = [
  {
    id: "stickman",
    label: "Stickman / Whiteboard Sketch",
    shortLabel: "Stickman",
    description:
      "Karakter stickman ekspresif dengan garis hitam tebal bersih di latar kertas atau minimalis gelap, cocok untuk edukasi & komedi.",
    promptDirective:
      "Expressive hand-drawn stickman character illustration, thick bold clean black ink lines on crisp minimalist warm off-white paper with high-contrast dark ink accents, expressive stick figure posture and facial emotion, clean whiteboard sketch explainer aesthetic",
  },
  {
    id: "cartoon_2d",
    label: "Kartun 2D / Animasi Anak",
    shortLabel: "Kartun 2D",
    description:
      "Warna cerah hangat, karakter ramah ekspresif, dan komposisi bersih bergaya buku cerita animasi.",
    promptDirective:
      "Vibrant 2D cartoon storybook animation illustration, warm bright cheerful colors, friendly rounded expressive characters, clean smooth cel-shaded outlines, charming children picture book aesthetic",
  },
  {
    id: "editorial_kurzgesagt",
    label: "Ilustrasi Editorial / Kurzgesagt",
    shortLabel: "Editorial",
    description:
      "Flat vector modern dengan bentuk geometris bersih dan palet warna kontras ala video edukasi sains.",
    promptDirective:
      "Modern flat vector editorial illustration in Kurzgesagt style, crisp geometric shapes, rich high-contrast cyan violet amber color palette on deep dark navy slate backdrop, clean modern educational vector art",
  },
  {
    id: "cinematic",
    label: "Sinematik / Realistis",
    shortLabel: "Sinematik",
    description:
      "Pencahayaan dramatis, detail tinggi realistis, dan depth of field untuk sejarah, motivasi, atau horor.",
    promptDirective:
      "Cinematic photorealistic film still, dramatic volumetric lighting, rich atmospheric depth of field, ultra detailed realistic textures, moody cinematic color grading",
  },
] as const;

export const DEFAULT_AI_IMAGE_STYLE: AiImageStyleId = "stickman";

export function isValidAiImageStyleId(value: unknown): value is AiImageStyleId {
  return (
    value === "stickman" ||
    value === "cartoon_2d" ||
    value === "editorial_kurzgesagt" ||
    value === "cinematic"
  );
}

export function getAiImageStylePreset(
  styleId?: AiImageStyleId | string | null,
): AiImageStylePreset {
  const matched = AI_IMAGE_STYLE_PRESETS.find((item) => item.id === styleId);
  return matched ?? AI_IMAGE_STYLE_PRESETS[0];
}

export function resolveDefaultAiImageStyleForPreset(
  presetId?: ContentPresetId,
): AiImageStyleId {
  switch (presetId) {
    case "stickman_ai":
    case "komedi_storytime":
      return "stickman";
    case "dongeng_anak":
      return "cartoon_2d";
    case "horor_misteri":
    case "sejarah_biografi":
    case "motivasi_filosofi":
    case "iklan_ugc":
      return "cinematic";
    case "animasi_edukasi":
    case "fakta_sains":
    case "listicle":
    case "tutorial_howto":
    case "bedah_kasus":
    case "berita_tech":
    case "review_komparasi":
      return "editorial_kurzgesagt";
    default:
      return DEFAULT_AI_IMAGE_STYLE;
  }
}

export interface AiImageDimensions {
  width: number;
  height: number;
}

export function resolveAiImageDimensions(
  aspectRatio: VideoAspectRatio,
): AiImageDimensions {
  return aspectRatio === "16:9"
    ? { width: 1280, height: 720 }
    : { width: 720, height: 1280 };
}

/**
 * Menghasilkan seed integer stabil berbasis FNV-1a agar ilustrasi tiap scene konsisten,
 * dan berubah terprediksi saat `variantOffset` dinaikkan (regenerate).
 */
export function computeStableSceneSeed(input: {
  projectId?: string;
  sceneNumber: number;
  styleId: AiImageStyleId;
  aspectRatio: VideoAspectRatio;
  variantOffset?: number;
}): number {
  const key = `${input.projectId ?? "default"}|scene:${input.sceneNumber}|${input.styleId}|${input.aspectRatio}|v:${input.variantOffset ?? 0}`;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive = (hash >>> 0) % 2_147_483_646;
  return positive + 1;
}

function compactPromptSegment(text: string | undefined, maxLength: number): string {
  if (!text) {
    return "";
  }
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) {
    return clean;
  }
  return clean.slice(0, maxLength).replace(/\s+\S*$/, "").trim();
}

export function buildAiImagePrompt(input: {
  scene: Pick<
    ScriptScene,
    "sceneNumber" | "label" | "narration" | "visualCue" | "voiceEmotion"
  >;
  topic?: string;
  styleId?: AiImageStyleId;
  aspectRatio?: VideoAspectRatio;
}): string {
  const style = getAiImageStylePreset(input.styleId);
  const aspectRatio: VideoAspectRatio =
    input.aspectRatio === "16:9" ? "16:9" : "9:16";
  const dims = resolveAiImageDimensions(aspectRatio);
  const framing =
    aspectRatio === "16:9"
      ? `16:9 widescreen cinematic frame (${dims.width}x${dims.height})`
      : `9:16 vertical portrait frame (${dims.width}x${dims.height})`;

  const visualCue = compactPromptSegment(input.scene.visualCue, 140);
  const narration = compactPromptSegment(input.scene.narration, 180);
  const topic = compactPromptSegment(input.topic, 80);
  const emotion = input.scene.voiceEmotion
    ? `Mood: ${input.scene.voiceEmotion}.`
    : "";

  return [
    `${style.promptDirective}.`,
    `Composition: ${framing}, main subject centered in upper-middle safe zone with clean space at bottom 25% for subtitles.`,
    visualCue ? `Visual scene: ${visualCue}.` : "",
    narration ? `Story context: ${narration}.` : "",
    topic ? `Topic: ${topic}.` : "",
    emotion,
    "Strict negative rules: no text, no words, no letters, no captions, no speech bubbles, no watermark, no logo.",
  ]
    .filter(Boolean)
    .join(" ");
}

export function buildPollinationsImageUrl(
  prompt: string,
  options: {
    width: number;
    height: number;
    seed: number;
    model?: string;
    nologo?: boolean;
  },
): string {
  const encodedPrompt = encodeURIComponent(prompt.trim() || "minimalist visual scene");
  const params = new URLSearchParams({
    width: String(options.width),
    height: String(options.height),
    seed: String(options.seed),
    nologo: options.nologo === false ? "false" : "true",
    model: options.model?.trim() || DEFAULT_POLLINATIONS_MODEL,
  });
  return `${POLLINATIONS_IMAGE_BASE_URL}/${encodedPrompt}?${params.toString()}`;
}

export class AiImageClientError extends Error {
  readonly taskError: TaskError;

  constructor(taskError: TaskError) {
    super(taskError.message);
    this.name = "AiImageClientError";
    this.taskError = taskError;
  }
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

export function toAiImageTaskError(error: unknown, apiKey?: string): TaskError {
  if (error instanceof AiImageClientError) {
    return {
      ...error.taskError,
      message: sanitizeErrorText(error.taskError.message, apiKey),
    };
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return {
        code: "AI_IMAGE_TIMEOUT",
        message:
          "Permintaan pembuatan ilustrasi AI melebihi batas waktu. Coba ulangi beberapa saat lagi.",
        retryable: true,
      };
    }
    return {
      code: "AI_IMAGE_NETWORK_ERROR",
      message: sanitizeErrorText(
        `Gagal terhubung ke layanan ilustrasi AI: ${error.message || "gangguan jaringan"}.`,
        apiKey,
      ),
      retryable: true,
    };
  }
  return {
    code: "AI_IMAGE_UNKNOWN_ERROR",
    message: "Terjadi kesalahan tidak terduga saat membuat ilustrasi AI.",
    retryable: true,
  };
}

export type AiImageProviderUsed = "pollinations" | "gemini";

export interface GeneratedSceneAiImageAsset {
  cacheKey: string;
  projectId: string;
  sceneNumber: number;
  styleId: AiImageStyleId;
  aspectRatio: VideoAspectRatio;
  width: number;
  height: number;
  seed: number;
  variantOffset: number;
  provider: AiImageProviderUsed;
  modelUsed: string;
  prompt: string;
  sourceUrl?: string;
  blob: Blob;
  objectUrl: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export function buildSceneAiImageCacheKey(input: {
  sceneNumber: number;
  visualCue: string;
  narration: string;
  styleId: AiImageStyleId;
  aspectRatio: VideoAspectRatio;
  variantOffset?: number;
}): string {
  return `${input.sceneNumber}|${input.styleId}|${input.aspectRatio}|v:${input.variantOffset ?? 0}|${input.visualCue.trim()}|${input.narration.trim()}`;
}

function buildSlotKey(projectId: string, sceneNumber: number): string {
  return `${projectId}::scene_${sceneNumber}`;
}

export class SceneAiImageCacheStore {
  private readonly entries = new Map<string, GeneratedSceneAiImageAsset>();
  private readonly variantCounters = new Map<string, number>();

  getForScene(
    projectId: string,
    sceneNumber: number,
  ): GeneratedSceneAiImageAsset | undefined {
    return this.entries.get(buildSlotKey(projectId, sceneNumber));
  }

  getNextVariantOffset(projectId: string, sceneNumber: number): number {
    const slotKey = buildSlotKey(projectId, sceneNumber);
    const next = (this.variantCounters.get(slotKey) ?? 0) + 1;
    this.variantCounters.set(slotKey, next);
    return next;
  }

  getCurrentVariantOffset(projectId: string, sceneNumber: number): number {
    return this.variantCounters.get(buildSlotKey(projectId, sceneNumber)) ?? 0;
  }

  getMatchingForScene(
    projectId: string,
    sceneNumber: number,
    cacheKey: string,
  ): GeneratedSceneAiImageAsset | undefined {
    const existing = this.getForScene(projectId, sceneNumber);
    return existing && existing.cacheKey === cacheKey ? existing : undefined;
  }

  setForScene(asset: GeneratedSceneAiImageAsset): GeneratedSceneAiImageAsset {
    const slotKey = buildSlotKey(asset.projectId, asset.sceneNumber);
    const previous = this.entries.get(slotKey);
    if (
      previous?.objectUrl &&
      previous.objectUrl !== asset.objectUrl &&
      previous.objectUrl.startsWith("blob:") &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(previous.objectUrl);
    }
    this.entries.set(slotKey, asset);
    return asset;
  }

  clearProject(projectId: string): void {
    const prefix = `${projectId}::`;
    for (const [key, asset] of this.entries.entries()) {
      if (key.startsWith(prefix)) {
        if (
          asset.objectUrl &&
          asset.objectUrl.startsWith("blob:") &&
          typeof URL !== "undefined" &&
          typeof URL.revokeObjectURL === "function"
        ) {
          URL.revokeObjectURL(asset.objectUrl);
        }
        this.entries.delete(key);
        this.variantCounters.delete(key);
      }
    }
  }

  clearAll(): void {
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      for (const asset of this.entries.values()) {
        if (asset.objectUrl && asset.objectUrl.startsWith("blob:")) {
          URL.revokeObjectURL(asset.objectUrl);
        }
      }
    }
    this.entries.clear();
    this.variantCounters.clear();
  }
}

export const sceneAiImageCacheStore = new SceneAiImageCacheStore();

export function aiImageAssetToSceneVisual(
  asset: GeneratedSceneAiImageAsset,
): SceneVisualMedia {
  const stylePreset = getAiImageStylePreset(asset.styleId);
  const providerLabel =
    asset.provider === "gemini" ? "Gemini AI" : "Pollinations AI";
  return {
    kind: "image",
    source: "ai_generated",
    url: asset.objectUrl,
    previewImageUrl: asset.objectUrl,
    orientation: asset.aspectRatio === "16:9" ? "landscape" : "portrait",
    photographer: `${providerLabel} · ${stylePreset.shortLabel}`,
    query: asset.prompt.slice(0, 140),
    aiStyle: asset.styleId,
    aiModel: asset.modelUsed,
  };
}

function createTimedAbortController(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    controller,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}

async function fetchPollinationsImage(input: {
  prompt: string;
  width: number;
  height: number;
  seed: number;
  model: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string; url: string; modelUsed: string }> {
  const url = buildPollinationsImageUrl(input.prompt, {
    width: input.width,
    height: input.height,
    seed: input.seed,
    model: input.model,
    nologo: true,
  });

  const { controller, cleanup } = createTimedAbortController(
    input.timeoutMs,
    input.signal,
  );

  try {
    const response = await input.fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "image/*,*/*;q=0.8",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new AiImageClientError({
        code: "POLLINATIONS_HTTP_ERROR",
        message: `Pollinations.ai mengembalikan status HTTP ${response.status}.`,
        retryable: response.status >= 500 || response.status === 429,
      });
    }

    const rawContentType = response.headers.get("content-type")?.trim() ?? "";
    if (
      rawContentType &&
      !rawContentType.toLowerCase().startsWith("image/") &&
      !rawContentType.toLowerCase().includes("octet-stream")
    ) {
      throw new AiImageClientError({
        code: "POLLINATIONS_NON_IMAGE_RESPONSE",
        message: `Pollinations.ai tidak mengembalikan berkas gambar (${rawContentType}).`,
        retryable: true,
      });
    }

    const rawBlob = await response.blob();
    if (!rawBlob || rawBlob.size === 0) {
      throw new AiImageClientError({
        code: "POLLINATIONS_EMPTY_IMAGE",
        message: "Pollinations.ai mengembalikan gambar kosong (0 byte).",
        retryable: true,
      });
    }

    const mimeType =
      rawBlob.type && rawBlob.type.toLowerCase().startsWith("image/")
        ? rawBlob.type
        : rawContentType.toLowerCase().startsWith("image/")
          ? rawContentType.split(";")[0].trim()
          : "image/jpeg";

    const blob =
      rawBlob.type === mimeType
        ? rawBlob
        : new Blob([await rawBlob.arrayBuffer()], { type: mimeType });

    return {
      blob,
      mimeType,
      url,
      modelUsed: `pollinations/${input.model}`,
    };
  } catch (error) {
    if (error instanceof AiImageClientError) {
      throw error;
    }
    throw new AiImageClientError(toAiImageTaskError(error));
  } finally {
    cleanup();
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function decodeBase64ToBytes(base64: string): Uint8Array {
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
  throw new AiImageClientError({
    code: "GEMINI_IMAGE_DECODE_ERROR",
    message: "Runtime tidak mendukung dekode base64 untuk gambar AI.",
    retryable: false,
  });
}

async function fetchGeminiFallbackImage(input: {
  prompt: string;
  aspectRatio: VideoAspectRatio;
  apiKey: string;
  model?: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string; modelUsed: string }> {
  const model = input.model?.trim() || DEFAULT_GEMINI_IMAGE_MODEL;
  const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(model)}:generateContent`;
  const { controller, cleanup } = createTimedAbortController(
    input.timeoutMs,
    input.signal,
  );

  try {
    const response = await input.fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": input.apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: input.prompt }] }],
        generationConfig: {
          responseModalities: ["IMAGE"],
          imageConfig: {
            aspectRatio: input.aspectRatio,
          },
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      throw new AiImageClientError({
        code:
          response.status === 401 || response.status === 403
            ? "GEMINI_IMAGE_INVALID_API_KEY"
            : "GEMINI_IMAGE_HTTP_ERROR",
        message: sanitizeErrorText(
          `Gemini Image fallback gagal (HTTP ${response.status})${errBody ? `: ${errBody.slice(0, 140)}` : ""}.`,
          input.apiKey,
        ),
        retryable: response.status >= 500 || response.status === 429,
      });
    }

    const payload: unknown = await response.json().catch(() => null);
    if (!isPlainRecord(payload) || !Array.isArray(payload.candidates)) {
      throw new AiImageClientError({
        code: "GEMINI_IMAGE_INVALID_RESPONSE",
        message: "Respons Gemini Image API tidak memuat kandidat gambar.",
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
            ? inline.mimeType.trim()
            : typeof inline.mime_type === "string"
              ? inline.mime_type.trim()
              : "image/png";
        if (data && mimeType.toLowerCase().startsWith("image/")) {
          const bytes = decodeBase64ToBytes(data);
          if (bytes.byteLength === 0) {
            continue;
          }
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          return {
            blob: new Blob([copy.buffer], { type: mimeType }),
            mimeType,
            modelUsed: model,
          };
        }
      }
    }

    throw new AiImageClientError({
      code: "GEMINI_IMAGE_EMPTY",
      message: "Model Gemini tidak mengembalikan gambar inline.",
      retryable: true,
    });
  } catch (error) {
    if (error instanceof AiImageClientError) {
      throw error;
    }
    throw new AiImageClientError(toAiImageTaskError(error, input.apiKey));
  } finally {
    cleanup();
  }
}

export interface GenerateSceneAiImageOptions {
  projectId: string;
  topic?: string;
  styleId?: AiImageStyleId;
  aspectRatio?: VideoAspectRatio;
  pollinationsModel?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  providerPreference?: "pollinations_first" | "gemini_first" | "pollinations_only";
  variantOffset?: number;
  forceRegenerate?: boolean;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  storage?: GeminiStorageLike | null;
  cache?: SceneAiImageCacheStore;
}

export async function generateSceneAiImage(
  scene: Pick<
    ScriptScene,
    "sceneNumber" | "label" | "narration" | "onScreenText" | "visualCue" | "voiceEmotion"
  >,
  options: GenerateSceneAiImageOptions,
): Promise<{
  asset: GeneratedSceneAiImageAsset;
  visual: SceneVisualMedia;
  cached: boolean;
}> {
  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    throw new AiImageClientError({
      code: "AI_IMAGE_NO_FETCH",
      message: "API fetch tidak tersedia pada lingkungan ini.",
      retryable: false,
    });
  }

  const styleId: AiImageStyleId = isValidAiImageStyleId(options.styleId)
    ? options.styleId
    : DEFAULT_AI_IMAGE_STYLE;
  const aspectRatio: VideoAspectRatio =
    options.aspectRatio === "16:9" ? "16:9" : "9:16";
  const dimensions = resolveAiImageDimensions(aspectRatio);
  const cache = options.cache ?? sceneAiImageCacheStore;
  const variantOffset =
    options.variantOffset !== undefined
      ? options.variantOffset
      : options.forceRegenerate
        ? cache.getNextVariantOffset(options.projectId, scene.sceneNumber)
        : cache.getCurrentVariantOffset(options.projectId, scene.sceneNumber);

  const cacheKey = buildSceneAiImageCacheKey({
    sceneNumber: scene.sceneNumber,
    visualCue: scene.visualCue,
    narration: scene.narration,
    styleId,
    aspectRatio,
    variantOffset,
  });

  if (!options.forceRegenerate) {
    const cachedAsset = cache.getMatchingForScene(
      options.projectId,
      scene.sceneNumber,
      cacheKey,
    );
    if (cachedAsset) {
      return {
        asset: cachedAsset,
        visual: aiImageAssetToSceneVisual(cachedAsset),
        cached: true,
      };
    }
  }

  const seed = computeStableSceneSeed({
    projectId: options.projectId,
    sceneNumber: scene.sceneNumber,
    styleId,
    aspectRatio,
    variantOffset,
  });
  const prompt = buildAiImagePrompt({
    scene,
    topic: options.topic,
    styleId,
    aspectRatio,
  });
  const timeoutMs = options.timeoutMs ?? DEFAULT_IMAGE_TIMEOUT_MS;
  const pollinationsModel =
    options.pollinationsModel?.trim() || DEFAULT_POLLINATIONS_MODEL;
  const geminiKey =
    options.geminiApiKey?.trim() || getGeminiApiKey(options.storage) || "";
  const preference = options.providerPreference ?? "pollinations_first";

  let generated: {
    blob: Blob;
    mimeType: string;
    modelUsed: string;
    provider: AiImageProviderUsed;
    sourceUrl?: string;
  } | null = null;
  let lastError: AiImageClientError | null = null;

  if (preference === "gemini_first" && geminiKey) {
    try {
      const gemRes = await fetchGeminiFallbackImage({
        prompt,
        aspectRatio,
        apiKey: geminiKey,
        model: options.geminiModel,
        fetchImpl,
        timeoutMs,
        signal: options.signal,
      });
      generated = { ...gemRes, provider: "gemini" };
    } catch (error) {
      lastError =
        error instanceof AiImageClientError
          ? error
          : new AiImageClientError(toAiImageTaskError(error, geminiKey));
      if (options.signal?.aborted) {
        throw lastError;
      }
    }
  }

  if (!generated) {
    try {
      const pollRes = await fetchPollinationsImage({
        prompt,
        width: dimensions.width,
        height: dimensions.height,
        seed,
        model: pollinationsModel,
        fetchImpl,
        timeoutMs,
        signal: options.signal,
      });
      generated = {
        blob: pollRes.blob,
        mimeType: pollRes.mimeType,
        modelUsed: pollRes.modelUsed,
        provider: "pollinations",
        sourceUrl: pollRes.url,
      };
    } catch (error) {
      lastError =
        error instanceof AiImageClientError
          ? error
          : new AiImageClientError(toAiImageTaskError(error));
      if (options.signal?.aborted) {
        throw lastError;
      }
    }
  }

  // Fallback otomatis ke Gemini Image jika Pollinations gagal & user punya Gemini API Key
  if (!generated && preference === "pollinations_first" && geminiKey) {
    try {
      const gemRes = await fetchGeminiFallbackImage({
        prompt,
        aspectRatio,
        apiKey: geminiKey,
        model: options.geminiModel,
        fetchImpl,
        timeoutMs,
        signal: options.signal,
      });
      generated = { ...gemRes, provider: "gemini" };
    } catch (error) {
      lastError =
        error instanceof AiImageClientError
          ? error
          : new AiImageClientError(toAiImageTaskError(error, geminiKey));
    }
  }

  if (!generated) {
    throw (
      lastError ??
      new AiImageClientError({
        code: "AI_IMAGE_GENERATION_FAILED",
        message: "Gagal membuat ilustrasi AI untuk scene ini.",
        retryable: true,
      })
    );
  }

  const objectUrl =
    typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
      ? URL.createObjectURL(generated.blob)
      : generated.sourceUrl ?? `data:${generated.mimeType};base64,`;

  const asset: GeneratedSceneAiImageAsset = cache.setForScene({
    cacheKey,
    projectId: options.projectId,
    sceneNumber: scene.sceneNumber,
    styleId,
    aspectRatio,
    width: dimensions.width,
    height: dimensions.height,
    seed,
    variantOffset,
    provider: generated.provider,
    modelUsed: generated.modelUsed,
    prompt,
    ...(generated.sourceUrl ? { sourceUrl: generated.sourceUrl } : {}),
    blob: generated.blob,
    objectUrl,
    mimeType: generated.mimeType,
    sizeBytes: generated.blob.size,
    createdAt: new Date().toISOString(),
  });

  return {
    asset,
    visual: aiImageAssetToSceneVisual(asset),
    cached: false,
  };
}

export interface BatchSceneAiImageProgressEvent {
  sceneIndex: number;
  totalScenes: number;
  sceneNumber: number;
  stage: "generating" | "cached" | "throttle_wait";
}

export interface GenerateBatchSceneAiImagesResult {
  totalScenes: number;
  generatedCount: number;
  cachedCount: number;
  failedCount: number;
  assetsByScene: Record<number, GeneratedSceneAiImageAsset>;
  failedScenes: Array<{ sceneNumber: number; error: TaskError }>;
}

function delayMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function generateBatchSceneAiImages(
  scenes: readonly ScriptScene[],
  options: GenerateSceneAiImageOptions & {
    batchDelayMs?: number;
    sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>;
    onProgress?: (event: BatchSceneAiImageProgressEvent) => void;
  },
): Promise<GenerateBatchSceneAiImagesResult> {
  const sleep = options.sleepImpl ?? delayMs;
  const batchDelay = Math.max(
    0,
    options.batchDelayMs ?? AI_IMAGE_BATCH_DELAY_MS,
  );
  const assetsByScene: Record<number, GeneratedSceneAiImageAsset> = {};
  const failedScenes: Array<{ sceneNumber: number; error: TaskError }> = [];
  let generatedCount = 0;
  let cachedCount = 0;
  let liveRequestsSent = 0;

  for (let i = 0; i < scenes.length; i += 1) {
    if (options.signal?.aborted) {
      break;
    }
    const scene = scenes[i];
    if (liveRequestsSent > 0 && batchDelay > 0) {
      options.onProgress?.({
        sceneIndex: i,
        totalScenes: scenes.length,
        sceneNumber: scene.sceneNumber,
        stage: "throttle_wait",
      });
      await sleep(batchDelay, options.signal);
    }

    options.onProgress?.({
      sceneIndex: i,
      totalScenes: scenes.length,
      sceneNumber: scene.sceneNumber,
      stage: "generating",
    });

    try {
      const res = await generateSceneAiImage(scene, options);
      assetsByScene[scene.sceneNumber] = res.asset;
      if (res.cached) {
        cachedCount += 1;
        options.onProgress?.({
          sceneIndex: i,
          totalScenes: scenes.length,
          sceneNumber: scene.sceneNumber,
          stage: "cached",
        });
      } else {
        generatedCount += 1;
        liveRequestsSent += 1;
      }
    } catch (error) {
      const taskError = toAiImageTaskError(error, options.geminiApiKey);
      failedScenes.push({ sceneNumber: scene.sceneNumber, error: taskError });
      liveRequestsSent += 1;
    }
  }

  return {
    totalScenes: scenes.length,
    generatedCount,
    cachedCount,
    failedCount: failedScenes.length,
    assetsByScene,
    failedScenes,
  };
}
