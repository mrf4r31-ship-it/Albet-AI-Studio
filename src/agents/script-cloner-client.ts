/**
 * Albet AI Studio — Client Ekstraksi Link Video & Script Cloner (YouTube, TikTok, IG Reels, dll.).
 *
 * Alur kerja bersih & anti-gagal:
 * 1. Validasi link publik & deteksi platform (YouTube, TikTok, Instagram, Facebook, X, lainnya).
 * 2. Tarik judul + transkrip/subtitle otomatis:
 *    - YouTube / Shorts: jalur cepat `/api/clone-script` (Vercel/Vite) -> fallback backend lokal (`yt-dlp`).
 *    - TikTok / IG Reels / link lain: coba backend lokal (`yt-dlp` + Gemini Audio) -> fallback `/api/clone-script`.
 * 3. Susun instruksi Script Cloner (`rewrite_same` atau `clone_new_topic`) untuk disuntikkan
 *    langsung ke pipeline resmi `TaskOrchestrator` (bekerja dengan Gemini, Claude, & OpenAI-compatible).
 */

import { resolveSafeFetch } from "./safe-fetch.ts";

export type VideoReferencePlatform =
  | "youtube"
  | "tiktok"
  | "instagram"
  | "facebook"
  | "x"
  | "other";

export type ScriptCloneMode = "rewrite_same" | "clone_new_topic";

export interface ExtractedVideoLinkScript {
  ok: boolean;
  platform: VideoReferencePlatform;
  url: string;
  title: string;
  author: string;
  durationSec: number;
  description: string;
  transcript: string;
  transcriptSource:
    | "youtube_captions"
    | "yt_dlp_subtitles"
    | "gemini_audio_transcription"
    | "caption_description"
    | "metadata_only"
    | "manual"
    | "none";
  needsManualTranscript: boolean;
  warning?: string;
  error?: string;
}

export interface ReferenceScriptCloneContext {
  sourceUrl: string;
  platform: VideoReferencePlatform;
  referenceTitle: string;
  referenceTranscript: string;
  mode: ScriptCloneMode;
  targetTopic?: string;
}

const DEFAULT_LOCAL_BACKEND_URL = "http://127.0.0.1:8000";

export function detectVideoPlatformFromUrl(rawUrl: string): VideoReferencePlatform {
  try {
    const host = new URL(rawUrl.trim()).hostname.toLowerCase();
    if (
      host.includes("youtube.com") ||
      host.includes("youtu.be") ||
      host.includes("youtube-nocookie.com")
    ) {
      return "youtube";
    }
    if (host.includes("tiktok.com")) return "tiktok";
    if (host.includes("instagram.com") || host.includes("instagr.am")) {
      return "instagram";
    }
    if (
      host.includes("facebook.com") ||
      host.includes("fb.watch") ||
      host.includes("fb.com")
    ) {
      return "facebook";
    }
    if (
      host === "x.com" ||
      host === "www.x.com" ||
      host === "twitter.com" ||
      host === "www.twitter.com"
    ) {
      return "x";
    }
    return "other";
  } catch {
    return "other";
  }
}

export function getVideoPlatformLabel(platform: VideoReferencePlatform): string {
  switch (platform) {
    case "youtube":
      return "YouTube";
    case "tiktok":
      return "TikTok";
    case "instagram":
      return "Instagram";
    case "facebook":
      return "Facebook";
    case "x":
      return "X / Twitter";
    default:
      return "Link Video";
  }
}

export function isValidPublicVideoUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const h = u.hostname.toLowerCase();
    if (
      !h ||
      h === "localhost" ||
      h === "127.0.0.1" ||
      h === "0.0.0.0" ||
      h.endsWith(".local")
    ) {
      return false;
    }
    return h.includes(".");
  } catch {
    return false;
  }
}

function normalizeExtractedPayload(
  raw: Record<string, unknown>,
  fallbackUrl: string,
): ExtractedVideoLinkScript {
  const platform =
    raw.platform === "youtube" ||
    raw.platform === "tiktok" ||
    raw.platform === "instagram" ||
    raw.platform === "facebook" ||
    raw.platform === "x" ||
    raw.platform === "other"
      ? raw.platform
      : detectVideoPlatformFromUrl(fallbackUrl);

  const src = String(raw.transcriptSource ?? raw.transcript_source ?? "none");
  const validSources = new Set([
    "youtube_captions",
    "yt_dlp_subtitles",
    "gemini_audio_transcription",
    "caption_description",
    "metadata_only",
    "manual",
    "none",
  ]);

  return {
    ok: Boolean(raw.ok),
    platform,
    url: typeof raw.url === "string" && raw.url.trim() ? raw.url.trim() : fallbackUrl,
    title: typeof raw.title === "string" ? raw.title.trim() : "",
    author: typeof raw.author === "string" ? raw.author.trim() : "",
    durationSec: Number(raw.durationSec ?? raw.duration_sec ?? 0) || 0,
    description: typeof raw.description === "string" ? raw.description.trim() : "",
    transcript: typeof raw.transcript === "string" ? raw.transcript.trim() : "",
    transcriptSource: (validSources.has(src)
      ? src
      : "none") as ExtractedVideoLinkScript["transcriptSource"],
    needsManualTranscript: Boolean(
      raw.needsManualTranscript ?? raw.needs_manual_transcript ?? false,
    ),
    ...(typeof raw.warning === "string" && raw.warning.trim()
      ? { warning: raw.warning.trim() }
      : {}),
    ...(typeof raw.error === "string" && raw.error.trim()
      ? { error: raw.error.trim() }
      : {}),
  };
}

async function fetchJsonWithTimeout(
  fetchFn: typeof fetch,
  endpoint: string,
  payload: Record<string, unknown>,
  timeoutMs: number,
): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    if (!json || typeof json !== "object") return null;
    return json;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Menarik judul & transkrip dari link YouTube / Shorts / TikTok / IG Reels / video lainnya.
 * Menggabungkan endpoint `/api/clone-script` (Vercel/Vite) dan backend Python lokal (`yt-dlp` + Gemini Audio).
 */
export async function extractReferenceScriptFromLink(
  rawUrl: string,
  options: {
    fetchImpl?: typeof fetch;
    localBackendUrl?: string;
    skipLocalBackend?: boolean;
  } = {},
): Promise<ExtractedVideoLinkScript> {
  const url = (rawUrl || "").trim();
  const platform = detectVideoPlatformFromUrl(url);
  if (!isValidPublicVideoUrl(url)) {
    return {
      ok: false,
      platform,
      url,
      title: "",
      author: "",
      durationSec: 0,
      description: "",
      transcript: "",
      transcriptSource: "none",
      needsManualTranscript: true,
      error: "Masukkan link video publik yang valid (diawali https://).",
    };
  }

  const fetchFn = resolveSafeFetch(options.fetchImpl);
  if (!fetchFn) {
    return {
      ok: false,
      platform,
      url,
      title: "",
      author: "",
      durationSec: 0,
      description: "",
      transcript: "",
      transcriptSource: "none",
      needsManualTranscript: true,
      error: "API fetch tidak tersedia pada lingkungan ini.",
    };
  }

  const runtimeHostname =
    typeof globalThis !== "undefined" &&
    "location" in globalThis &&
    typeof (globalThis as { location?: { hostname?: string } }).location?.hostname ===
      "string"
      ? (globalThis as { location?: { hostname?: string } }).location!.hostname!
      : "";
  const isLocalBrowser = /^(localhost|127\.0\.0\.1)$/i.test(runtimeHostname);
  const canTryLocalBackend =
    !options.skipLocalBackend &&
    (Boolean(options.localBackendUrl) || isLocalBrowser);
  const backendBase = (
    options.localBackendUrl ?? DEFAULT_LOCAL_BACKEND_URL
  ).replace(/\/+$/, "");

  let bestResult: ExtractedVideoLinkScript | null = null;

  // Untuk TikTok/IG/non-YouTube di mesin lokal, prioritaskan backend Python (yt-dlp + Gemini Audio)
  if (canTryLocalBackend && platform !== "youtube") {
    const pyRaw = await fetchJsonWithTimeout(
      fetchFn,
      `${backendBase}/api/script/extract-url`,
      { url },
      28_000,
    );
    if (pyRaw) {
      const pyRes = normalizeExtractedPayload(pyRaw, url);
      if (pyRes.ok && pyRes.transcript.length >= 25) {
        return pyRes;
      }
      bestResult = pyRes;
    }
  }

  // Jalur utama Vercel / Vite middleware (`/api/clone-script`)
  const apiRaw = await fetchJsonWithTimeout(
    fetchFn,
    "/api/clone-script",
    { url },
    16_000,
  );
  if (apiRaw) {
    const apiRes = normalizeExtractedPayload(apiRaw, url);
    if (apiRes.ok && apiRes.transcript.length >= 25) {
      return apiRes;
    }
    if (!bestResult || (!bestResult.title && apiRes.title)) {
      bestResult = apiRes;
    }
  }

  // Fallback: jika YouTube belum dapat caption via halaman web, coba backend lokal yt-dlp + Gemini Audio
  if (
    canTryLocalBackend &&
    platform === "youtube" &&
    (!bestResult || bestResult.transcript.length < 25)
  ) {
    const pyRaw = await fetchJsonWithTimeout(
      fetchFn,
      `${backendBase}/api/script/extract-url`,
      { url },
      28_000,
    );
    if (pyRaw) {
      const pyRes = normalizeExtractedPayload(pyRaw, url);
      if (pyRes.ok && (pyRes.transcript.length > (bestResult?.transcript.length ?? 0) || !bestResult?.ok)) {
        return pyRes;
      }
    }
  }

  if (bestResult) {
    return bestResult;
  }

  return {
    ok: false,
    platform,
    url,
    title: "",
    author: "",
    durationSec: 0,
    description: "",
    transcript: "",
    transcriptSource: "none",
    needsManualTranscript: true,
    error:
      "Gagal menarik data dari link tersebut. Anda tetap bisa menempel ringkasan/transkrip manual di bawah.",
  };
}

/**
 * Menentukan topik proyek bersih (<= 140 karakter) untuk pipeline Studio Lab.
 */
export function resolveClonedProjectTopic(input: {
  mode: ScriptCloneMode;
  newTopic?: string;
  referenceTitle?: string;
  referenceTranscript?: string;
}): string {
  const cleanNew = (input.newTopic ?? "").replace(/\s+/g, " ").trim();
  if (input.mode === "clone_new_topic" && cleanNew.length >= 3) {
    return cleanNew.slice(0, 140);
  }
  const cleanTitle = (input.referenceTitle ?? "")
    .replace(/\s*\|\s*.*$/, "")
    .replace(/#\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleanTitle.length >= 4 && !/^referensi video/i.test(cleanTitle)) {
    return cleanTitle.slice(0, 140);
  }
  const fromTranscript = (input.referenceTranscript ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .split(/[.!?\n]/)[0]
    ?.trim();
  if (fromTranscript && fromTranscript.length >= 4) {
    return fromTranscript.slice(0, 120);
  }
  return cleanNew.slice(0, 140) || "Konten Viral Buat Ulang Referensi";
}

/**
 * Menyusun instruksi khusus Script Cloner untuk disuntikkan ke `buildScriptPrompt`.
 * Membedah pola Hook/Retensi/Pacing/CTA dari video referensi dan menulis ulang 100% original.
 */
export function buildReferenceScriptCloneDirective(
  ctx: ReferenceScriptCloneContext,
): string {
  const platformLabel = getVideoPlatformLabel(ctx.platform);
  const safeTranscript = ctx.referenceTranscript
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 6_000);
  const modeRule =
    ctx.mode === "clone_new_topic"
      ? `MODE CLONE STRUKTUR UNTUK TOPIK BARU ("${(ctx.targetTopic ?? "").trim()}"): Bedah pola viral video referensi (rumus Hook 3 detik pertama, ritme kalimat, cara membangun ketegangan/plot twist, struktur argumen, dan gaya CTA), lalu TERAPKAN struktur & ritme yang sama persis untuk membahas TOPIK BARU di atas. JANGAN menyalin isi topik lama.`
      : "MODE REWRITE TOPIK SAMA (100% ORIGINAL ANTI-PLAGIAT): Pertahankan sudut pandang kuat, struktur Hook 3 detik, alur retensi, dan inti pesan dari video referensi, tetapi TULIS ULANG seluruh kalimat dari nol dengan sudut segar, contoh/analogi baru, dan gaya bahasa khas Albet AI Studio. DILARANG menyalin kalimat mentah (0% plagiat).";

  return [
    `=== REFERENSI CLONE SCRIPT (${platformLabel.toUpperCase()}) ===`,
    `- Link Referensi: ${ctx.sourceUrl}`,
    ...(ctx.referenceTitle ? [`- Judul Video Referensi: ${ctx.referenceTitle}`] : []),
    `- ${modeRule}`,
    `- Transkrip / Materi Video Referensi:`,
    safeTranscript || "(Gunakan judul referensi sebagai acuan pola hook & struktur cerita.)",
    "=== AKHIR REFERENSI CLONE SCRIPT ===",
  ].join("\n");
}
