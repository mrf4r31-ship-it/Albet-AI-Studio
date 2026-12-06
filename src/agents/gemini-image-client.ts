import type { TaskError } from "./agent-types.ts";
import {
  GEMINI_API_BASE_URL,
  getGeminiApiKey,
  type GeminiStorageLike,
} from "./gemini-client.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import type {
  SceneVisualMedia,
  ScriptScene,
  VideoAspectRatio,
} from "./workers/scriptwriter.worker.ts";

export const DEFAULT_GEMINI_IMAGE_MODEL = "gemini-2.5-flash-image";
export const PREFERRED_GEMINI_IMAGE_MODELS: readonly string[] = [
  "gemini-2.5-flash-image",
  "gemini-3.1-flash-image",
  "gemini-2.0-flash-exp-image-generation",
] as const;

export const GEMINI_IMAGE_BATCH_DELAY_MS = 1_800;
const DEFAULT_IMAGE_TIMEOUT_MS = 45_000;

export type AiIllustrationStyleId =
  | "stickman_whiteboard"
  | "stickman_dark_neon"
  | "stickman_comic";

export interface AiIllustrationStylePreset {
  id: AiIllustrationStyleId;
  label: string;
  shortLabel: string;
  description: string;
  promptDirective: string;
}

export const AI_ILLUSTRATION_STYLE_PRESETS: readonly AiIllustrationStylePreset[] =
  [
    {
      id: "stickman_whiteboard",
      label: "Stickman Whiteboard Sketch (Tinta Hitam & Stabilo)",
      shortLabel: "Whiteboard Sketch",
      description:
        "Sketsa stickman tinta hitam bersih di kertas putih hangat dengan aksen stabilo kuning/cyan ala explainer viral.",
      promptDirective:
        "Clean hand-drawn minimalist black ink stickman character illustration on a crisp warm off-white sketchbook paper background, bold expressive line art, subtle yellow and cyan highlighter accent props, expressive stickman posture and facial expression, clean uncluttered composition, modern YouTube explainer aesthetic",
    },
    {
      id: "stickman_dark_neon",
      label: "Stickman Dark Neon Chalk (Garis Putih & Glow)",
      shortLabel: "Dark Neon Chalk",
      description:
        "Karakter stickman garis putih kapur bercahaya cyan/ungu di latar gelap studio, selaras dengan tema Albet AI Studio.",
      promptDirective:
        "Minimalist expressive white chalk and glowing cyan-violet line-art stickman character illustration on a deep dark navy-slate studio background, clean crisp hand-drawn strokes, subtle neon accent props, dramatic spotlight framing, modern dark explainer video aesthetic",
    },
    {
      id: "stickman_comic",
      label: "Stickman Comic Strip (Kartun Cerita Pastel)",
      shortLabel: "Stickman Comic",
      description:
        "Ilustrasi komik stickman ekspresif dengan properti warna flat pastel bergaya storytime YouTube & TikTok.",
      promptDirective:
        "Modern YouTube storytime single-scene 2D stickman illustration, thick clean black ink stick figure character with expressive face and dynamic body pose, simple flat pastel colored background environment and props, cel-shaded editorial cartoon charm, high contrast readable silhouette",
    },
  ] as const;

export const DEFAULT_AI_ILLUSTRATION_STYLE: AiIllustrationStyleId =
  "stickman_dark_neon";

export function isValidAiIllustrationStyleId(
  value: unknown,
): value is AiIllustrationStyleId {
  return (
    value === "stickman_whiteboard" ||
    value === "stickman_dark_neon" ||
    value === "stickman_comic"
  );
}

export function getAiIllustrationStylePreset(
  styleId?: AiIllustrationStyleId | string | null,
): AiIllustrationStylePreset {
  const found = AI_ILLUSTRATION_STYLE_PRESETS.find((item) => item.id === styleId);
  return found ?? AI_ILLUSTRATION_STYLE_PRESETS[1];
}

export class GeminiImageClientError extends Error {
  readonly taskError: TaskError;

  constructor(taskError: TaskError) {
    super(taskError.message);
    this.name = "GeminiImageClientError";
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

export function toGeminiImageTaskError(
  error: unknown,
  apiKey?: string,
): TaskError {
  if (error instanceof GeminiImageClientError) {
    return {
      ...error.taskError,
      message: sanitizeErrorText(error.taskError.message, apiKey),
    };
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return {
        code: "GEMINI_IMAGE_TIMEOUT",
        message:
          "Permintaan pembuatan gambar ilustrasi AI melebihi batas waktu. Coba ulangi beberapa saat lagi.",
        retryable: true,
      };
    }
    return {
      code: "GEMINI_IMAGE_NETWORK_ERROR",
      message: sanitizeErrorText(
        `Gagal terhubung ke Gemini Image API: ${error.message || "gangguan jaringan"}.`,
        apiKey,
      ),
      retryable: true,
    };
  }
  return {
    code: "GEMINI_IMAGE_UNKNOWN_ERROR",
    message:
      "Terjadi kesalahan tidak terduga saat membuat gambar ilustrasi AI.",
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
    // Abaikan jika bukan JSON.
  }
  return {};
}

function mapHttpError(
  httpStatus: number,
  bodyText: string,
  apiKey: string,
  model: string,
): GeminiImageClientError {
  const detail = extractGeminiErrorDetail(bodyText);
  const combined = `${detail.status ?? ""} ${detail.message ?? ""} ${bodyText}`;
  const looksLikeInvalidKey =
    /API_KEY_INVALID|API key not valid|invalid api key|PERMISSION_DENIED|UNAUTHENTICATED/i.test(
      combined,
    );
  const safeDetail = sanitizeErrorText(
    detail.message?.trim() || bodyText.trim(),
    apiKey,
  )
    .replace(/\s+/g, " ")
    .slice(0, 200);
  const suffix = safeDetail ? ` (${safeDetail})` : "";

  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    (httpStatus === 400 && looksLikeInvalidKey)
  ) {
    return new GeminiImageClientError({
      code: "GEMINI_IMAGE_INVALID_API_KEY",
      message: `Gemini API Key tidak valid atau belum memiliki akses gambar${suffix}. Periksa key di Pengaturan.`,
      retryable: false,
    });
  }

  if (httpStatus === 429) {
    return new GeminiImageClientError({
      code: "GEMINI_IMAGE_RATE_LIMIT",
      message: `Batas kuota pembuatan gambar Gemini (${model}) tercapai${suffix}. Tunggu sebentar lalu coba lagi.`,
      retryable: true,
    });
  }

  if (httpStatus === 404) {
    return new GeminiImageClientError({
      code: "GEMINI_IMAGE_MODEL_NOT_FOUND",
      message: `Model gambar Gemini (${model}) tidak ditemukan pada akun ini (HTTP 404)${suffix}.`,
      retryable: true,
    });
  }

  if (httpStatus === 408 || httpStatus >= 500) {
    return new GeminiImageClientError({
      code: "GEMINI_IMAGE_SERVER_ERROR",
      message: `Layanan gambar Gemini (${model}) mengalami gangguan sementara (HTTP ${httpStatus})${suffix}.`,
      retryable: true,
    });
  }

  return new GeminiImageClientError({
    code: "GEMINI_IMAGE_HTTP_ERROR",
    message: `Gemini Image API (${model}) mengembalikan HTTP ${httpStatus}${suffix}.`,
    retryable: httpStatus >= 500,
  });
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
  throw new GeminiImageClientError({
    code: "GEMINI_IMAGE_DECODE_ERROR",
    message: "Runtime tidak mendukung dekode base64 untuk gambar ilustrasi AI.",
    retryable: false,
  });
}

function extractInlineImageFromPayload(payload: unknown): {
  base64Data: string;
  mimeType: string;
} {
  if (!isPlainRecord(payload) || !Array.isArray(payload.candidates)) {
    throw new GeminiImageClientError({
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
      const mime =
        typeof inline.mimeType === "string"
          ? inline.mimeType.trim()
          : typeof inline.mime_type === "string"
            ? inline.mime_type.trim()
            : "image/png";
      if (data && mime.toLowerCase().startsWith("image/")) {
        return { base64Data: data, mimeType: mime };
      }
    }
  }

  throw new GeminiImageClientError({
    code: "GEMINI_IMAGE_EMPTY",
    message:
      "Model Gemini tidak mengembalikan data gambar inline pada respons ini.",
    retryable: true,
  });
}

/**
 * Menyusun prompt ilustrasi Stickman AI yang konsisten antar-scene:
 * menjaga karakter stickman seragam, visual kontekstual terhadap adegan, bebas teks/watermark,
 * dan memberi ruang komposisi aman untuk overlay subtitle video.
 */
export function buildStickmanIllustrationPrompt(input: {
  scene: Pick<
    ScriptScene,
    "sceneNumber" | "label" | "narration" | "onScreenText" | "visualCue" | "voiceEmotion"
  >;
  topic?: string;
  styleId?: AiIllustrationStyleId;
  aspectRatio?: VideoAspectRatio;
}): string {
  const style = getAiIllustrationStylePreset(input.styleId);
  const ratio = input.aspectRatio === "16:9" ? "16:9 widescreen" : "9:16 vertical";
  const topicText = input.topic?.trim() ? `Video topic: ${input.topic.trim()}.` : "";
  const emotionHint = input.scene.voiceEmotion
    ? `Character facial & body emotion: ${input.scene.voiceEmotion}.`
    : "";

  return [
    `Create ONE single full-bleed standalone ${ratio} illustration (one unified continuous scene filling the entire frame edge-to-edge, never a multi-panel grid or comic strip).`,
    `Art Style: ${style.promptDirective}.`,
    topicText,
    `Scene #${input.scene.sceneNumber} (${input.scene.label}): ${input.scene.visualCue.trim()}.`,
    `Story context (depict visually without drawing any text): ${input.scene.narration.trim()}.`,
    emotionHint,
    "Visual definition & anatomy rules: crisp uniform line thickness, well-proportioned circular stickman head and clean limbs with no extra arms or detached joints, sharp foreground-background separation, single coherent perspective.",
    "Composition rules: Keep the main stickman character and key topic-relevant prop clearly centered in the upper-middle safe area with comfortable headroom, leaving clean negative space at the bottom 25% for video subtitles.",
    "STRICT NEGATIVE RULES: Strictly ONE continuous single scene only — NO multi-panel layout, NO comic strip, NO comic grid, NO split screen, NO storyboard frames, NO collage, NO borders, NO deformed hands or extra limbs, NO blurry smudges. Do NOT draw any words, letters, captions, speech bubble text, numbers, logos, or watermarks inside the image. Pure visual storytelling only.",
  ]
    .filter(Boolean)
    .join(" ");
}

export interface GeneratedAiImageAsset {
  cacheKey: string;
  projectId: string;
  sceneNumber: number;
  styleId: AiIllustrationStyleId;
  aspectRatio: VideoAspectRatio;
  modelUsed: string;
  prompt: string;
  blob: Blob;
  objectUrl: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface GenerateSceneIllustrationOptions {
  projectId: string;
  topic?: string;
  styleId?: AiIllustrationStyleId;
  aspectRatio?: VideoAspectRatio;
  apiKey?: string;
  model?: string;
  fallbackModels?: readonly string[];
  forceRegenerate?: boolean;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  storage?: GeminiStorageLike | null;
  cache?: AiImageCacheStore;
}

export interface BatchIllustrationProgressEvent {
  sceneIndex: number;
  totalScenes: number;
  sceneNumber: number;
  stage: "generating" | "cached" | "throttle_wait";
}

export interface GenerateBatchIllustrationsResult {
  totalScenes: number;
  generatedCount: number;
  cachedCount: number;
  failedCount: number;
  assetsByScene: Record<number, GeneratedAiImageAsset>;
  failedScenes: Array<{ sceneNumber: number; error: TaskError }>;
}

export function buildAiImageCacheKey(input: {
  sceneNumber: number;
  visualCue: string;
  narration: string;
  styleId: AiIllustrationStyleId;
  aspectRatio: VideoAspectRatio;
}): string {
  return `${input.sceneNumber}|${input.styleId}|${input.aspectRatio}|${input.visualCue.trim()}|${input.narration.trim()}`;
}

function buildSlotKey(projectId: string, sceneNumber: number): string {
  return `${projectId}::scene_${sceneNumber}`;
}

export class AiImageCacheStore {
  private readonly entries = new Map<string, GeneratedAiImageAsset>();

  getForScene(
    projectId: string,
    sceneNumber: number,
  ): GeneratedAiImageAsset | undefined {
    return this.entries.get(buildSlotKey(projectId, sceneNumber));
  }

  getMatchingForScene(
    projectId: string,
    sceneNumber: number,
    cacheKey: string,
  ): GeneratedAiImageAsset | undefined {
    const existing = this.getForScene(projectId, sceneNumber);
    return existing && existing.cacheKey === cacheKey ? existing : undefined;
  }

  setForScene(asset: GeneratedAiImageAsset): GeneratedAiImageAsset {
    const slotKey = buildSlotKey(asset.projectId, asset.sceneNumber);
    const previous = this.entries.get(slotKey);
    if (
      previous?.objectUrl &&
      previous.objectUrl !== asset.objectUrl &&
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
          typeof URL !== "undefined" &&
          typeof URL.revokeObjectURL === "function"
        ) {
          URL.revokeObjectURL(asset.objectUrl);
        }
        this.entries.delete(key);
      }
    }
  }

  clearAll(): void {
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      for (const asset of this.entries.values()) {
        if (asset.objectUrl) {
          URL.revokeObjectURL(asset.objectUrl);
        }
      }
    }
    this.entries.clear();
  }
}

export const aiImageCacheStore = new AiImageCacheStore();

export function aiImageAssetToSceneVisual(
  asset: GeneratedAiImageAsset,
): SceneVisualMedia {
  const stylePreset = getAiIllustrationStylePreset(asset.styleId);
  return {
    kind: "image",
    source: "ai_generated",
    url: asset.objectUrl,
    previewImageUrl: asset.objectUrl,
    orientation: asset.aspectRatio === "16:9" ? "landscape" : "portrait",
    photographer: `Gemini AI · ${stylePreset.shortLabel}`,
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

async function requestGeminiImageFromModel(input: {
  model: string;
  prompt: string;
  aspectRatio: VideoAspectRatio;
  apiKey: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  externalSignal?: AbortSignal;
}): Promise<{ blob: Blob; mimeType: string; modelUsed: string }> {
  const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(input.model)}:generateContent`;
  const { controller, cleanup } = createTimedAbortController(
    input.timeoutMs,
    input.externalSignal,
  );

  const isLegacyExpModel = input.model.includes("2.0-flash-exp");
  const generationConfig: Record<string, unknown> = isLegacyExpModel
    ? {
        responseModalities: ["TEXT", "IMAGE"],
      }
    : {
        responseModalities: ["IMAGE"],
        imageConfig: {
          aspectRatio: input.aspectRatio,
        },
      };

  try {
    const response = await input.fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": input.apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: input.prompt }],
          },
        ],
        generationConfig,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      throw mapHttpError(response.status, errBody, input.apiKey, input.model);
    }

    const payload: unknown = await response.json().catch(() => {
      throw new GeminiImageClientError({
        code: "GEMINI_IMAGE_INVALID_RESPONSE",
        message: `Gagal membaca respons JSON dari Gemini Image API (${input.model}).`,
        retryable: true,
      });
    });

    const { base64Data, mimeType } = extractInlineImageFromPayload(payload);
    const bytes = decodeBase64ToBytes(base64Data);
    if (bytes.byteLength === 0) {
      throw new GeminiImageClientError({
        code: "GEMINI_IMAGE_EMPTY",
        message: `Gemini Image API (${input.model}) mengembalikan gambar kosong (0 byte).`,
        retryable: true,
      });
    }

    const normalizedBytes = new Uint8Array(bytes.byteLength);
    normalizedBytes.set(bytes);
    return {
      blob: new Blob([normalizedBytes.buffer], { type: mimeType }),
      mimeType,
      modelUsed: input.model,
    };
  } catch (error) {
    if (error instanceof GeminiImageClientError) {
      throw error;
    }
    throw new GeminiImageClientError(
      toGeminiImageTaskError(error, input.apiKey),
    );
  } finally {
    cleanup();
  }
}

export async function generateSceneIllustrationWithGemini(
  scene: Pick<
    ScriptScene,
    "sceneNumber" | "label" | "narration" | "onScreenText" | "visualCue" | "voiceEmotion"
  >,
  options: GenerateSceneIllustrationOptions,
): Promise<{ asset: GeneratedAiImageAsset; visual: SceneVisualMedia; cached: boolean }> {
  const apiKey = options.apiKey?.trim() || getGeminiApiKey(options.storage);
  if (!apiKey) {
    throw new GeminiImageClientError({
      code: "GEMINI_IMAGE_MISSING_API_KEY",
      message:
        "Gemini API Key belum diatur. Simpan Gemini API Key di Pengaturan untuk membuat gambar ilustrasi Stickman AI.",
      retryable: false,
    });
  }

  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    throw new GeminiImageClientError({
      code: "GEMINI_IMAGE_NO_FETCH",
      message: "API fetch tidak tersedia pada lingkungan ini.",
      retryable: false,
    });
  }

  const styleId: AiIllustrationStyleId = isValidAiIllustrationStyleId(
    options.styleId,
  )
    ? options.styleId
    : DEFAULT_AI_ILLUSTRATION_STYLE;
  const aspectRatio: VideoAspectRatio =
    options.aspectRatio === "16:9" ? "16:9" : "9:16";
  const cache = options.cache ?? aiImageCacheStore;
  const cacheKey = buildAiImageCacheKey({
    sceneNumber: scene.sceneNumber,
    visualCue: scene.visualCue,
    narration: scene.narration,
    styleId,
    aspectRatio,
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

  const prompt = buildStickmanIllustrationPrompt({
    scene,
    topic: options.topic,
    styleId,
    aspectRatio,
  });
  const timeoutMs = options.timeoutMs ?? DEFAULT_IMAGE_TIMEOUT_MS;
  const baseModels =
    options.fallbackModels && options.fallbackModels.length > 0
      ? options.fallbackModels
      : PREFERRED_GEMINI_IMAGE_MODELS;
  const explicitModel = options.model?.trim();
  const candidateModels = explicitModel
    ? [explicitModel, ...baseModels.filter((m) => m !== explicitModel)]
    : [
        DEFAULT_GEMINI_IMAGE_MODEL,
        ...baseModels.filter((m) => m !== DEFAULT_GEMINI_IMAGE_MODEL),
      ];

  let lastError: GeminiImageClientError | null = null;

  for (const model of candidateModels) {
    try {
      const generated = await requestGeminiImageFromModel({
        model,
        prompt,
        aspectRatio,
        apiKey,
        fetchImpl,
        timeoutMs,
        externalSignal: options.signal,
      });

      const objectUrl =
        typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
          ? URL.createObjectURL(generated.blob)
          : `data:${generated.mimeType};base64,`;

      const asset: GeneratedAiImageAsset = cache.setForScene({
        cacheKey,
        projectId: options.projectId,
        sceneNumber: scene.sceneNumber,
        styleId,
        aspectRatio,
        modelUsed: generated.modelUsed,
        prompt,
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
    } catch (error) {
      const clientError =
        error instanceof GeminiImageClientError
          ? error
          : new GeminiImageClientError(toGeminiImageTaskError(error, apiKey));
      lastError = clientError;

      if (
        options.signal?.aborted ||
        clientError.taskError.code === "GEMINI_IMAGE_INVALID_API_KEY"
      ) {
        throw clientError;
      }
      // Lanjut coba model gambar fallback jika 404/429/5xx/empty.
    }
  }

  throw (
    lastError ??
    new GeminiImageClientError({
      code: "GEMINI_IMAGE_UNKNOWN_ERROR",
      message: "Gagal membuat ilustrasi AI pada seluruh model kandidat.",
      retryable: true,
    })
  );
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

export async function generateBatchSceneIllustrationsWithGemini(
  scenes: readonly ScriptScene[],
  options: GenerateSceneIllustrationOptions & {
    batchDelayMs?: number;
    sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>;
    onProgress?: (event: BatchIllustrationProgressEvent) => void;
  },
): Promise<GenerateBatchIllustrationsResult> {
  const sleep = options.sleepImpl ?? delayMs;
  const batchDelay = Math.max(
    0,
    options.batchDelayMs ?? GEMINI_IMAGE_BATCH_DELAY_MS,
  );
  const assetsByScene: Record<number, GeneratedAiImageAsset> = {};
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
      const res = await generateSceneIllustrationWithGemini(scene, options);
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
      const taskError = toGeminiImageTaskError(error, options.apiKey);
      failedScenes.push({ sceneNumber: scene.sceneNumber, error: taskError });
      liveRequestsSent += 1;
      if (taskError.code === "GEMINI_IMAGE_INVALID_API_KEY") {
        break;
      }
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
