import type { TaskError } from "./agent-types.ts";
import type { ContentPresetId } from "./content-presets.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import {
  buildPexelsSearchQuery,
  resolvePexelsOrientationForDuration,
  type BuildBrollQueryOptions,
} from "./pexels-client.ts";
import type {
  SceneVisualMedia,
  ScriptScene,
} from "./workers/scriptwriter.worker.ts";

export const PIXABAY_API_KEY_STORAGE_KEY = "albet_ai_studio_pixabay_api_key";
export const PIXABAY_VIDEOS_SEARCH_URL = "https://pixabay.com/api/videos/";
export const PIXABAY_PHOTOS_SEARCH_URL = "https://pixabay.com/api/";

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_PER_PAGE = 5;
const PIXABAY_MIN_PER_PAGE = 3;
const PIXABAY_MAX_PER_PAGE = 20;
const PIXABAY_MAX_QUERY_LENGTH = 100;

export type PixabayOrientation = "portrait" | "landscape";
export type PixabayMediaKind = "video" | "image";

export interface PixabayStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type PixabayKeyListener = () => void;

export interface PixabayMediaItem {
  id: number;
  kind: PixabayMediaKind;
  mediaSubType?: "video" | "photo" | "illustration";
  url: string;
  previewImageUrl: string;
  width: number;
  height: number;
  durationSeconds?: number;
  orientation: PixabayOrientation;
  photographer: string;
  pixabayUrl: string;
  query: string;
}

export interface PixabaySearchOptions {
  apiKey?: string;
  orientation?: PixabayOrientation;
  prefer?: "video" | "image" | "illustration" | "auto";
  perPage?: number;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  storage?: PixabayStorageLike | null;
}

const keyListeners = new Set<PixabayKeyListener>();

function emitKeyChange(): void {
  for (const listener of keyListeners) {
    listener();
  }
}

export function subscribePixabayApiKey(listener: PixabayKeyListener): () => void {
  keyListeners.add(listener);
  return () => {
    keyListeners.delete(listener);
  };
}

function getDefaultPixabayStorage(): PixabayStorageLike | null {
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

function resolvePixabayStorage(
  storage?: PixabayStorageLike | null,
): PixabayStorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  return getDefaultPixabayStorage();
}

export function getPixabayApiKey(
  storage?: PixabayStorageLike | null,
): string | null {
  const target = resolvePixabayStorage(storage);
  if (!target) {
    return null;
  }
  try {
    const raw = target.getItem(PIXABAY_API_KEY_STORAGE_KEY);
    if (typeof raw !== "string") {
      return null;
    }
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function setPixabayApiKey(
  apiKey: string,
  storage?: PixabayStorageLike | null,
): boolean {
  const target = resolvePixabayStorage(storage);
  if (!target) {
    return false;
  }
  const trimmed = apiKey.trim();
  try {
    if (trimmed.length === 0) {
      target.removeItem(PIXABAY_API_KEY_STORAGE_KEY);
    } else {
      target.setItem(PIXABAY_API_KEY_STORAGE_KEY, trimmed);
    }
    emitKeyChange();
    return true;
  } catch {
    return false;
  }
}

export function clearPixabayApiKey(storage?: PixabayStorageLike | null): void {
  const target = resolvePixabayStorage(storage);
  if (!target) {
    return;
  }
  try {
    target.removeItem(PIXABAY_API_KEY_STORAGE_KEY);
    emitKeyChange();
  } catch {
    // Abaikan jika storage tidak dapat diakses.
  }
}

export function hasPixabayApiKey(storage?: PixabayStorageLike | null): boolean {
  return getPixabayApiKey(storage) !== null;
}

export function resolvePixabayOrientationForDuration(
  durationSeconds: number,
): PixabayOrientation {
  return resolvePexelsOrientationForDuration(durationSeconds);
}

const ABSTRACT_PIXABAY_WORDS = new Set<string>([
  "foundation", "fondasi", "success", "kesuksesan", "keberhasilan", "strategy",
  "strategi", "pillar", "pilar", "context", "konteks", "system", "sistem",
  "workflow", "problem", "masalah", "solution", "solusi", "result", "hasil",
  "growth", "pertumbuhan", "innovation", "inovasi", "future", "concept", "konsep",
  "process", "proses", "structure", "struktur", "consistency", "konsistensi",
  "productivity", "produktivitas", "efficiency", "efisiensi", "management",
  "execution", "eksekusi", "summary", "ringkasan", "conclusion", "kesimpulan",
  "introduction", "theory", "teori", "principle", "prinsip", "method", "metode",
  "benefit", "manfaat", "advantage", "quality", "kualitas", "mindset", "habit",
  "kebiasaan", "discipline", "disiplin", "motivation", "motivasi", "potential",
  "potensi", "opportunity", "peluang", "impact", "dampak", "value", "nilai",
  "challenge", "tantangan", "obstacle", "hambatan", "purpose", "tujuan",
]);

function stripAbstractTokens(query: string): string {
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 2 && !ABSTRACT_PIXABAY_WORDS.has(word));
  return tokens.slice(0, 3).join(" ");
}

export function buildPixabaySearchQuery(
  visualCue: string,
  fallbackTopic?: string,
  options?: BuildBrollQueryOptions,
): string {
  const rawCueTokens = visualCue
    .toLowerCase()
    .replace(/[()]/g, " ")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  // Jika visualCue sudah berupa frasa Inggris pendek konkret (2-4 kata tanpa kata abstrak/Indonesia),
  // pertahankan kata benda/aksi Inggris tersebut secara langsung agar pencarian Pixabay tetap akurat.
  const mappedCue = buildPexelsSearchQuery(visualCue, undefined, {
    narration: options?.narration,
  });

  if (
    rawCueTokens.length >= 2 &&
    rawCueTokens.length <= 4 &&
    rawCueTokens.every((t) => /^[a-z][a-z0-9-]{1,}$/.test(t))
  ) {
    const cleanDirect = stripAbstractTokens(visualCue);
    const directWords = cleanDirect ? cleanDirect.split(" ") : [];
    if (directWords.length >= 2 && mappedCue === "cinematic technology workspace") {
      return directWords.slice(0, 3).join(" ").slice(0, PIXABAY_MAX_QUERY_LENGTH).trim();
    }
  }

  const query = buildPexelsSearchQuery(visualCue, fallbackTopic, options);
  const cleaned = stripAbstractTokens(query) || query;
  return cleaned.slice(0, PIXABAY_MAX_QUERY_LENGTH).trim();
}

export class PixabayClientError extends Error {
  readonly taskError: TaskError;

  constructor(taskError: TaskError) {
    super(taskError.message);
    this.name = "PixabayClientError";
    this.taskError = taskError;
  }
}

const SENSITIVE_PATTERN =
  /\b(AIza[0-9A-Za-z_-]{10,}|sk-[a-zA-Z0-9_-]{8,}|Bearer\s+[a-zA-Z0-9._-]+)\b/g;
const QUERY_KEY_PATTERN = /([?&]key=)[^&\s"'<>]+/gi;

function sanitizeErrorText(text: string, apiKey?: string): string {
  let clean = text
    .replace(SENSITIVE_PATTERN, "[REDACTED]")
    .replace(QUERY_KEY_PATTERN, "$1[REDACTED]");
  if (apiKey && apiKey.length >= 4) {
    clean = clean.split(apiKey).join("[REDACTED]");
    const encoded = encodeURIComponent(apiKey);
    if (encoded !== apiKey) {
      clean = clean.split(encoded).join("[REDACTED]");
    }
  }
  return clean;
}

export function toPixabayTaskError(error: unknown, apiKey?: string): TaskError {
  if (error instanceof PixabayClientError) {
    return {
      ...error.taskError,
      message: sanitizeErrorText(error.taskError.message, apiKey),
    };
  }
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return {
        code: "PIXABAY_TIMEOUT",
        message:
          "Permintaan ke Pixabay API melebihi batas waktu. Coba ulangi beberapa saat lagi.",
        retryable: true,
      };
    }
    return {
      code: "PIXABAY_NETWORK_ERROR",
      message: sanitizeErrorText(
        `Gagal terhubung ke Pixabay API: ${error.message || "gangguan jaringan"}.`,
        apiKey,
      ),
      retryable: true,
    };
  }
  return {
    code: "PIXABAY_UNKNOWN_ERROR",
    message: "Terjadi kesalahan tidak terduga saat mencari B-Roll di Pixabay.",
    retryable: true,
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function mapHttpError(
  status: number,
  bodyText: string,
  apiKey: string,
): PixabayClientError {
  const safeDetail = sanitizeErrorText(bodyText.trim(), apiKey)
    .replace(/\s+/g, " ")
    .slice(0, 180);
  const suffix = safeDetail ? ` (${safeDetail})` : "";

  const isInvalidKeyBadRequest =
    status === 400 && /invalid.*key|missing.*key|api\s*key/i.test(bodyText);

  if (status === 401 || status === 403 || isInvalidKeyBadRequest) {
    return new PixabayClientError({
      code: "PIXABAY_INVALID_API_KEY",
      message: `Pixabay API Key tidak valid atau ditolak (HTTP ${status})${suffix}. Periksa kembali key Anda di Pengaturan.`,
      retryable: false,
    });
  }
  if (status === 429) {
    return new PixabayClientError({
      code: "PIXABAY_RATE_LIMIT",
      message: `Batas permintaan Pixabay API tercapai (HTTP 429)${suffix}. Tunggu sebentar lalu coba lagi.`,
      retryable: true,
    });
  }
  if (status === 408 || status >= 500) {
    return new PixabayClientError({
      code: "PIXABAY_SERVER_ERROR",
      message: `Layanan Pixabay API sedang gangguan sementara (HTTP ${status})${suffix}.`,
      retryable: true,
    });
  }

  return new PixabayClientError({
    code: "PIXABAY_HTTP_ERROR",
    message: `Pixabay API mengembalikan HTTP ${status}${suffix}.`,
    retryable: status >= 500,
  });
}

async function fetchPixabayJson(
  url: string,
  apiKey: string,
  options: {
    fetchImpl?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<unknown> {
  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    throw new PixabayClientError({
      code: "PIXABAY_NO_FETCH",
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

  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      signal: controller.signal,
    });

    const bodyText = await response.text();
    if (!response.ok) {
      throw mapHttpError(response.status, bodyText, apiKey);
    }

    try {
      return JSON.parse(bodyText);
    } catch {
      throw new PixabayClientError({
        code: "PIXABAY_INVALID_RESPONSE",
        message: "Respons Pixabay API tidak berupa JSON yang valid.",
        retryable: true,
      });
    }
  } catch (error) {
    if (error instanceof PixabayClientError) {
      throw error;
    }
    throw new PixabayClientError(toPixabayTaskError(error, apiKey));
  } finally {
    clearTimeout(timer);
    if (options.signal) {
      options.signal.removeEventListener("abort", onParentAbort);
    }
  }
}

interface RawPixabayVideoRendition {
  url?: unknown;
  width?: unknown;
  height?: unknown;
  thumbnail?: unknown;
}

const PIXABAY_VIDEO_TIERS = ["medium", "large", "small", "tiny"] as const;

function pickBestVideoRendition(
  rawVideos: Record<string, unknown>,
  orientation: PixabayOrientation,
): {
  url: string;
  width: number;
  height: number;
  thumbnail: string;
  matchesOrientation: boolean;
} | null {
  const candidates: {
    url: string;
    width: number;
    height: number;
    thumbnail: string;
    matchesOrientation: boolean;
    score: number;
  }[] = [];

  for (const tier of PIXABAY_VIDEO_TIERS) {
    const entry = rawVideos[tier];
    if (!isPlainRecord(entry)) {
      continue;
    }
    const rendition = entry as RawPixabayVideoRendition;
    const url = typeof rendition.url === "string" ? rendition.url.trim() : "";
    if (!url) {
      continue;
    }

    const width =
      typeof rendition.width === "number" && Number.isFinite(rendition.width)
        ? rendition.width
        : 0;
    const height =
      typeof rendition.height === "number" && Number.isFinite(rendition.height)
        ? rendition.height
        : 0;
    const thumbnail =
      typeof rendition.thumbnail === "string" ? rendition.thumbnail.trim() : "";

    const matchesOrientation =
      width > 0 && height > 0
        ? orientation === "portrait"
          ? height >= width
          : width >= height
        : false;
    const maxDim = Math.max(width, height);

    let score = matchesOrientation ? 100 : 20;

    // Prioritaskan resolusi HD ringan (720p-1440p) agar render canvas cepat & mulus.
    if (maxDim >= 720 && maxDim <= 1440) {
      score += 50;
    } else if (maxDim > 1440 && maxDim <= 2000) {
      score += 40;
    } else if (maxDim > 0 && maxDim < 720) {
      score += 15;
    } else if (maxDim > 2000) {
      score += 10;
    }

    if (tier === "medium") {
      score += 15;
    } else if (tier === "large") {
      score += 12;
    } else if (tier === "small") {
      score += 8;
    }

    candidates.push({
      url,
      width,
      height,
      thumbnail,
      matchesOrientation,
      score,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] ?? null;
}

function clampPerPage(perPage?: number): number {
  return Math.max(
    PIXABAY_MIN_PER_PAGE,
    Math.min(PIXABAY_MAX_PER_PAGE, Math.round(perPage ?? DEFAULT_PER_PAGE)),
  );
}

export async function searchPixabayVideos(
  query: string,
  options: PixabaySearchOptions = {},
): Promise<PixabayMediaItem[]> {
  const apiKey = options.apiKey?.trim() || getPixabayApiKey(options.storage);
  if (!apiKey) {
    throw new PixabayClientError({
      code: "PIXABAY_MISSING_API_KEY",
      message:
        "Pixabay API Key belum diatur. Tambahkan key di menu Pengaturan untuk mencari B-Roll otomatis.",
      retryable: false,
    });
  }

  const orientation: PixabayOrientation = options.orientation ?? "portrait";
  const perPage = clampPerPage(options.perPage);
  const cleanQuery = (query.trim() || "cinematic technology workspace").slice(
    0,
    PIXABAY_MAX_QUERY_LENGTH,
  );

  const params = new URLSearchParams({
    key: apiKey,
    q: cleanQuery,
    per_page: String(perPage),
    safesearch: "true",
  });
  const url = `${PIXABAY_VIDEOS_SEARCH_URL}?${params.toString()}`;

  const parsed = await fetchPixabayJson(url, apiKey, options);
  if (!isPlainRecord(parsed) || !Array.isArray(parsed.hits)) {
    return [];
  }

  const ranked: { item: PixabayMediaItem; matchesOrientation: boolean }[] = [];

  for (const rawHit of parsed.hits) {
    if (!isPlainRecord(rawHit) || !isPlainRecord(rawHit.videos)) {
      continue;
    }
    const chosen = pickBestVideoRendition(rawHit.videos, orientation);
    if (!chosen) {
      continue;
    }

    const id = typeof rawHit.id === "number" ? rawHit.id : ranked.length + 1;
    const pictureId =
      typeof rawHit.picture_id === "string" && rawHit.picture_id.trim()
        ? rawHit.picture_id.trim()
        : "";
    const previewImageUrl =
      chosen.thumbnail ||
      (pictureId ? `https://i.vimeocdn.com/video/${pictureId}_640x360.jpg` : "");
    const durationSeconds =
      typeof rawHit.duration === "number" && Number.isFinite(rawHit.duration)
        ? rawHit.duration
        : undefined;
    const photographer =
      typeof rawHit.user === "string" && rawHit.user.trim()
        ? rawHit.user.trim()
        : "Pixabay Creator";
    const pixabayUrl =
      typeof rawHit.pageURL === "string" && rawHit.pageURL.trim()
        ? rawHit.pageURL.trim()
        : "https://pixabay.com";

    ranked.push({
      matchesOrientation: chosen.matchesOrientation,
      item: {
        id,
        kind: "video",
        url: chosen.url,
        previewImageUrl,
        width: chosen.width,
        height: chosen.height,
        ...(durationSeconds !== undefined ? { durationSeconds } : {}),
        orientation,
        photographer,
        pixabayUrl,
        query: cleanQuery,
      },
    });
  }

  // Utamakan video yang orientasinya cocok sambil mempertahankan urutan relevansi Pixabay.
  ranked.sort(
    (a, b) => Number(b.matchesOrientation) - Number(a.matchesOrientation),
  );
  return ranked.map((entry) => entry.item);
}

export async function searchPixabayPhotos(
  query: string,
  options: PixabaySearchOptions & {
    imageType?: "photo" | "illustration" | "vector";
  } = {},
): Promise<PixabayMediaItem[]> {
  const apiKey = options.apiKey?.trim() || getPixabayApiKey(options.storage);
  if (!apiKey) {
    throw new PixabayClientError({
      code: "PIXABAY_MISSING_API_KEY",
      message:
        "Pixabay API Key belum diatur. Tambahkan key di menu Pengaturan untuk mencari B-Roll & Ilustrasi Pixabay.",
      retryable: false,
    });
  }

  const orientation: PixabayOrientation = options.orientation ?? "portrait";
  const pixabayOrientation =
    orientation === "portrait" ? "vertical" : "horizontal";
  const perPage = clampPerPage(options.perPage);
  const imageType = options.imageType ?? "photo";
  const cleanQuery = (query.trim() || "cinematic technology workspace").slice(
    0,
    PIXABAY_MAX_QUERY_LENGTH,
  );

  const params = new URLSearchParams({
    key: apiKey,
    q: cleanQuery,
    image_type: imageType,
    orientation: pixabayOrientation,
    per_page: String(perPage),
    safesearch: "true",
  });
  const url = `${PIXABAY_PHOTOS_SEARCH_URL}?${params.toString()}`;

  const parsed = await fetchPixabayJson(url, apiKey, options);
  if (!isPlainRecord(parsed) || !Array.isArray(parsed.hits)) {
    return [];
  }

  const mediaSubType: "photo" | "illustration" =
    imageType === "illustration" || imageType === "vector"
      ? "illustration"
      : "photo";

  const results: PixabayMediaItem[] = [];
  for (const rawHit of parsed.hits) {
    if (!isPlainRecord(rawHit)) {
      continue;
    }
    const mediaUrl =
      (typeof rawHit.largeImageURL === "string" && rawHit.largeImageURL.trim()) ||
      (typeof rawHit.fullHDURL === "string" && rawHit.fullHDURL.trim()) ||
      (typeof rawHit.webformatURL === "string" && rawHit.webformatURL.trim()) ||
      "";
    if (!mediaUrl) {
      continue;
    }

    const previewImageUrl =
      (typeof rawHit.webformatURL === "string" && rawHit.webformatURL.trim()) ||
      (typeof rawHit.previewURL === "string" && rawHit.previewURL.trim()) ||
      mediaUrl;

    const id = typeof rawHit.id === "number" ? rawHit.id : results.length + 1;
    const width =
      typeof rawHit.imageWidth === "number" && Number.isFinite(rawHit.imageWidth)
        ? rawHit.imageWidth
        : typeof rawHit.webformatWidth === "number" &&
            Number.isFinite(rawHit.webformatWidth)
          ? rawHit.webformatWidth
          : 0;
    const height =
      typeof rawHit.imageHeight === "number" &&
      Number.isFinite(rawHit.imageHeight)
        ? rawHit.imageHeight
        : typeof rawHit.webformatHeight === "number" &&
            Number.isFinite(rawHit.webformatHeight)
          ? rawHit.webformatHeight
          : 0;
    const photographer =
      typeof rawHit.user === "string" && rawHit.user.trim()
        ? rawHit.user.trim()
        : mediaSubType === "illustration"
          ? "Pixabay Illustrator"
          : "Pixabay Photographer";
    const pixabayUrl =
      typeof rawHit.pageURL === "string" && rawHit.pageURL.trim()
        ? rawHit.pageURL.trim()
        : "https://pixabay.com";

    results.push({
      id,
      kind: "image",
      mediaSubType,
      url: mediaUrl,
      previewImageUrl,
      width,
      height,
      orientation,
      photographer,
      pixabayUrl,
      query: cleanQuery,
    });
  }

  return results;
}

/**
 * Mencari aset kategori Ilustrasi Pixabay (prioritas `image_type=illustration`,
 * fallback otomatis ke `image_type=vector`, lalu `photo` bila kosong).
 */
export async function searchPixabayIllustrations(
  query: string,
  options: PixabaySearchOptions = {},
): Promise<PixabayMediaItem[]> {
  const illustrations = await searchPixabayPhotos(query, {
    ...options,
    imageType: "illustration",
  });
  if (illustrations.length >= 2) {
    return illustrations;
  }

  const vectors = await searchPixabayPhotos(query, {
    ...options,
    imageType: "vector",
  });
  if (illustrations.length > 0 || vectors.length > 0) {
    const seen = new Set<string>(illustrations.map((item) => item.url));
    const merged = [...illustrations];
    for (const vec of vectors) {
      if (!seen.has(vec.url)) {
        seen.add(vec.url);
        merged.push(vec);
      }
    }
    return merged;
  }

  return searchPixabayPhotos(query, {
    ...options,
    imageType: "photo",
  });
}

export async function searchPixabayBroll(
  query: string,
  options: PixabaySearchOptions = {},
): Promise<PixabayMediaItem[]> {
  const prefer = options.prefer ?? "auto";

  if (prefer === "illustration") {
    return searchPixabayIllustrations(query, options);
  }

  if (prefer === "image") {
    return searchPixabayPhotos(query, options);
  }

  const videos = await searchPixabayVideos(query, options);
  if (videos.length > 0 || prefer === "video") {
    return videos;
  }

  // Fallback otomatis ke foto HD jika pencarian video tidak menemukan hasil.
  return searchPixabayPhotos(query, options);
}

export function pixabayMediaToSceneVisual(
  item: PixabayMediaItem,
): SceneVisualMedia {
  return {
    kind: item.kind,
    source: "pixabay",
    mediaSubType:
      item.mediaSubType ?? (item.kind === "video" ? "video" : "photo"),
    url: item.url,
    previewImageUrl: item.previewImageUrl,
    orientation: item.orientation,
    photographer: item.photographer,
    pixabayUrl: item.pixabayUrl,
    query: item.query,
  };
}

export async function searchPixabayForScene(
  scene: Pick<ScriptScene, "visualCue" | "label" | "onScreenText"> & {
    narration?: string;
  },
  durationSeconds: number,
  options: PixabaySearchOptions & {
    fallbackTopic?: string;
    contentPresetId?: ContentPresetId;
  } = {},
): Promise<PixabayMediaItem[]> {
  const orientation =
    options.orientation ?? resolvePixabayOrientationForDuration(durationSeconds);
  const primaryQuery = buildPixabaySearchQuery(
    scene.visualCue || scene.label,
    options.fallbackTopic,
    {
      narration: scene.narration,
      contentPresetId: options.contentPresetId,
    },
  );

  const primaryResults = await searchPixabayBroll(primaryQuery, {
    ...options,
    orientation,
  });
  if (primaryResults.length > 0) {
    return primaryResults;
  }

  // Jika query spesifik tidak menemukan hasil, coba kata kunci lebih umum dari topik / genre preset.
  const fallbackQuery = buildPixabaySearchQuery(
    options.fallbackTopic ?? "",
    undefined,
    { contentPresetId: options.contentPresetId },
  );
  if (fallbackQuery !== primaryQuery) {
    const fallbackResults = await searchPixabayBroll(fallbackQuery, {
      ...options,
      orientation,
    });
    if (fallbackResults.length > 0) {
      return fallbackResults;
    }
  }

  // Fallback terakhir khusus video agar setiap scene tetap mendapat klip video relevan (bukan kosong/gradien).
  if (options.prefer === "video" || options.prefer === "auto" || !options.prefer) {
    const firstWord = primaryQuery.split(/\s+/).find((w) => w.length >= 4);
    const broadQuery = firstWord ? `${firstWord} lifestyle` : "modern workspace technology";
    if (broadQuery !== primaryQuery && broadQuery !== fallbackQuery) {
      const broadResults = await searchPixabayBroll(broadQuery, {
        ...options,
        orientation,
      });
      if (broadResults.length > 0) {
        return broadResults;
      }
    }
  }

  return [];
}
