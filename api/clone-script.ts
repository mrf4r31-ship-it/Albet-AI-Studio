import type { IncomingMessage, ServerResponse } from "node:http";

const MAX_BODY_BYTES = 24 * 1024;
const MAX_TRANSCRIPT_CHARS = 14_000;
const FETCH_TIMEOUT_MS = 12_000;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

export type VideoReferencePlatform =
  | "youtube"
  | "tiktok"
  | "instagram"
  | "facebook"
  | "x"
  | "other";

export interface ExtractedVideoScriptResult {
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

export function detectVideoPlatform(url: string): VideoReferencePlatform {
  try {
    const host = new URL(url).hostname.toLowerCase();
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
      host === "www.twitter.com" ||
      host === "mobile.twitter.com"
    ) {
      return "x";
    }
    return "other";
  } catch {
    return "other";
  }
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host.includes("youtu.be")) {
      const vid = parsed.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
      return /^[A-Za-z0-9_-]{11}$/.test(vid) ? vid : null;
    }
    if (host.includes("youtube.com") || host.includes("youtube-nocookie.com")) {
      const qv = parsed.searchParams.get("v");
      if (qv && /^[A-Za-z0-9_-]{11}$/.test(qv)) {
        return qv;
      }
      const match = /\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/.exec(
        parsed.pathname,
      );
      if (match) return match[1];
    }
    return null;
  } catch {
    return null;
  }
}

export function isBlockedSsrfHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (
    !lower ||
    lower === "localhost" ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower === "[::1]" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80")
  ) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  return false;
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
}

export function cleanCaptionXmlOrVtt(raw: string): string {
  if (!raw) return "";
  let text = raw;
  if (text.includes("<text") || text.includes("<p ")) {
    const chunks: string[] = [];
    const regex = /<(?:text|p|s)[^>]*>([\s\S]*?)<\/(?:text|p|s)>/gi;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      const inner = decodeHtmlEntities(m[1].replace(/<[^>]+>/g, " ")).trim();
      if (inner) chunks.push(inner);
    }
    if (chunks.length > 0) {
      text = chunks.join("\n");
    }
  }
  text = text
    .replace(/^WEBVTT[^\n]*\n?/i, "")
    .replace(/^\s*(?:Kind|Language|NOTE|STYLE|REGION):.*$/gm, "")
    .replace(
      /^\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}[^\n]*$/gm,
      "",
    )
    .replace(/^\s*\d+\s*$/gm, "")
    .replace(/<[^>]+>/g, " ");
  text = decodeHtmlEntities(text);

  const lines = text
    .split(/\r?\n/)
    .map((ln) => ln.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const deduped: string[] = [];
  for (const ln of lines) {
    if (
      deduped.length === 0 ||
      deduped[deduped.length - 1].toLowerCase() !== ln.toLowerCase()
    ) {
      deduped.push(ln);
    }
  }
  return deduped.join(" ").replace(/\s+/g, " ").trim().slice(0, MAX_TRANSCRIPT_CHARS);
}

async function fetchTextWithTimeout(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": USER_AGENT,
        "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function extractYouTubeMetadataAndCaptions(
  videoId: string,
): Promise<{
  title: string;
  author: string;
  durationSec: number;
  description: string;
  transcript: string;
  transcriptSource: ExtractedVideoScriptResult["transcriptSource"];
}> {
  let title = "";
  let author = "";
  let durationSec = 0;
  let description = "";
  let transcript = "";
  let transcriptSource: ExtractedVideoScriptResult["transcriptSource"] = "none";

  try {
    const oembedText = await fetchTextWithTimeout(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      7_000,
    );
    const oembed = JSON.parse(oembedText) as {
      title?: string;
      author_name?: string;
    };
    title = (oembed.title ?? "").trim();
    author = (oembed.author_name ?? "").trim();
  } catch {
    // Abaikan, fallback ke HTML watch page
  }

  try {
    const watchHtml = await fetchTextWithTimeout(
      `https://www.youtube.com/watch?v=${videoId}&hl=id`,
      11_000,
    );
    if (!title) {
      const mt = /<meta\s+property="og:title"\s+content="([^"]+)"/i.exec(
        watchHtml,
      );
      if (mt) title = decodeHtmlEntities(mt[1]).trim();
    }
    const md = /<meta\s+property="og:description"\s+content="([^"]+)"/i.exec(
      watchHtml,
    );
    if (md) description = decodeHtmlEntities(md[1]).trim();

    const mDur = /"lengthSeconds"\s*:\s*"(\d+)"/.exec(watchHtml);
    if (mDur) durationSec = Number(mDur[1]) || 0;

    const mTracks =
      /"captionTracks"\s*:\s*(\[[\s\S]*?\])\s*,\s*"(?:audioTracks|translationLanguages|defaultAudioTrackIndex)"/.exec(
        watchHtml,
      );
    if (mTracks) {
      const tracks = JSON.parse(mTracks[1]) as Array<{
        baseUrl?: string;
        languageCode?: string;
        kind?: string;
      }>;
      if (Array.isArray(tracks) && tracks.length > 0) {
        const rank = (t: { languageCode?: string; kind?: string }) => {
          const lang = (t.languageCode ?? "").toLowerCase();
          const asr = (t.kind ?? "").toLowerCase() === "asr";
          if (lang.startsWith("id")) return asr ? 1 : 0;
          if (lang.startsWith("en")) return asr ? 3 : 2;
          return 4;
        };
        tracks.sort((a, b) => rank(a) - rank(b));
        const baseUrl = (tracks[0]?.baseUrl ?? "").trim();
        if (baseUrl) {
          const xml = await fetchTextWithTimeout(baseUrl, 9_000);
          const cleaned = cleanCaptionXmlOrVtt(xml);
          if (cleaned.length >= 20) {
            transcript = cleaned;
            transcriptSource = "youtube_captions";
          }
        }
      }
    }
  } catch {
    // Tetap kembalikan metadata yang berhasil didapat
  }

  return {
    title,
    author,
    durationSec,
    description,
    transcript,
    transcriptSource,
  };
}

async function extractGenericMetaOrOembed(
  url: string,
  platform: VideoReferencePlatform,
): Promise<{
  title: string;
  author: string;
  description: string;
}> {
  let title = "";
  let author = "";
  let description = "";

  if (platform === "tiktok") {
    try {
      const oeText = await fetchTextWithTimeout(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,
        8_000,
      );
      const oe = JSON.parse(oeText) as { title?: string; author_name?: string };
      title = (oe.title ?? "").trim();
      author = (oe.author_name ?? "").trim();
    } catch {
      // Lanjut ke meta HTML
    }
  }

  if (!title || !description) {
    try {
      const htmlText = await fetchTextWithTimeout(url, 9_000);
      if (!title) {
        const mt =
          /<meta\s+(?:property|name)="(?:og:title|twitter:title)"\s+content="([^"]+)"/i.exec(
            htmlText,
          );
        if (mt) {
          title = decodeHtmlEntities(mt[1]).trim();
        } else {
          const mTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(htmlText);
          if (mTag) {
            title = decodeHtmlEntities(mTag[1]).replace(/\s+/g, " ").trim();
          }
        }
      }
      if (!description) {
        const md =
          /<meta\s+(?:property|name)="(?:og:description|description)"\s+content="([^"]+)"/i.exec(
            htmlText,
          );
        if (md) {
          description = decodeHtmlEntities(md[1]).trim().slice(0, 1200);
        }
      }
    } catch {
      // Abaikan bila diblokir platform
    }
  }

  return { title, author, description };
}

type NodeRequestWithOptionalBody = IncomingMessage & { body?: unknown };

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: Record<string, unknown>,
): void {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

async function readJsonBody(
  req: NodeRequestWithOptionalBody,
): Promise<Record<string, unknown> | null> {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === "string") {
    try {
      const parsed: unknown = JSON.parse(req.body);
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.byteLength;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8").trim();
        if (!raw) return resolve(null);
        const parsed: unknown = JSON.parse(raw);
        resolve(
          parsed && typeof parsed === "object"
            ? (parsed as Record<string, unknown>)
            : null,
        );
      } catch {
        resolve(null);
      }
    });
    req.on("error", reject);
  });
}

export async function handleCloneScriptNodeRequest(
  req: NodeRequestWithOptionalBody,
  res: ServerResponse,
): Promise<void> {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, {
      ok: false,
      error: "Gunakan metode POST untuk /api/clone-script.",
    });
    return;
  }

  let body: Record<string, unknown> | null = null;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, err instanceof Error && err.message === "BODY_TOO_LARGE" ? 413 : 400, {
      ok: false,
      error: "Body JSON permintaan tidak valid.",
    });
    return;
  }

  const rawUrl = typeof body?.url === "string" ? body.url.trim() : "";
  if (!rawUrl || rawUrl.length > 2048) {
    sendJson(res, 400, {
      ok: false,
      error: "Masukkan URL video referensi yang valid (YouTube, TikTok, Instagram, dll.).",
    });
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    sendJson(res, 400, {
      ok: false,
      error: "Format URL tidak valid. Pastikan diawali https://.",
    });
    return;
  }

  if (
    (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") ||
    isBlockedSsrfHost(parsedUrl.hostname)
  ) {
    sendJson(res, 403, {
      ok: false,
      error: "URL harus berupa alamat publik HTTPS/HTTP (bukan jaringan lokal/privat).",
    });
    return;
  }

  const platform = detectVideoPlatform(parsedUrl.toString());
  let title = "";
  let author = "";
  let durationSec = 0;
  let description = "";
  let transcript = "";
  let transcriptSource: ExtractedVideoScriptResult["transcriptSource"] = "none";

  // Jika backend Python lokal aktif (opsional via env STUDIO_BACKEND_URL), coba pakai yt-dlp + Gemini Audio lebih dulu untuk TikTok/IG/non-YouTube
  const localBackendUrl = (process.env.STUDIO_BACKEND_URL ?? "").trim().replace(/\/+$/, "");
  if (localBackendUrl && platform !== "youtube") {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 16_000);
      const bRes = await fetch(`${localBackendUrl}/api/script/extract-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: parsedUrl.toString() }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (bRes.ok) {
        const bJson = (await bRes.json()) as Record<string, unknown>;
        if (bJson.ok) {
          sendJson(res, 200, {
            ok: true,
            platform: String(bJson.platform ?? platform),
            url: parsedUrl.toString(),
            title: String(bJson.title ?? ""),
            author: String(bJson.author ?? ""),
            durationSec: Number(bJson.duration_sec ?? 0),
            description: String(bJson.description ?? ""),
            transcript: String(bJson.transcript ?? ""),
            transcriptSource: String(bJson.transcript_source ?? "none"),
            needsManualTranscript: Boolean(bJson.needs_manual_transcript),
            ...(bJson.warning ? { warning: String(bJson.warning) } : {}),
          });
          return;
        }
      }
    } catch {
      // Lanjut ke jalur serverless standar
    }
  }

  if (platform === "youtube") {
    const vid = extractYouTubeVideoId(parsedUrl.toString());
    if (vid) {
      const yt = await extractYouTubeMetadataAndCaptions(vid);
      title = yt.title;
      author = yt.author;
      durationSec = yt.durationSec;
      description = yt.description;
      transcript = yt.transcript;
      transcriptSource = yt.transcriptSource;
    }
  }

  if (!transcript) {
    const meta = await extractGenericMetaOrOembed(parsedUrl.toString(), platform);
    if (!title && meta.title) title = meta.title;
    if (!author && meta.author) author = meta.author;
    if (!description && meta.description) description = meta.description;
  }

  let needsManualTranscript = false;
  let warning: string | undefined;
  if (!transcript) {
    if (description.length >= 40) {
      transcript = description;
      transcriptSource = "caption_description";
      warning =
        "Subtitle publik tidak ditemukan pada link ini — caption/deskripsi video berhasil ditarik sebagai referensi. Anda bisa langsung lanjut buat ulang atau lengkapi transkrip manual.";
    } else {
      needsManualTranscript = true;
      warning =
        platform === "tiktok" || platform === "instagram"
          ? "Link TikTok/IG membutuhkan backend lokal (yt-dlp) atau tempel ringkasan/transkrip singkat di bawah agar AI tetap bisa mengkloning polanya."
          : "Subtitle otomatis tidak tersedia di link ini. Tempel ringkasan/transkrip singkat di bawah untuk tetap membuat ulang script.";
    }
  }

  sendJson(res, 200, {
    ok: true,
    platform,
    url: parsedUrl.toString(),
    title: title || `Referensi Video ${platform.toUpperCase()}`,
    author,
    durationSec,
    description,
    transcript,
    transcriptSource,
    needsManualTranscript,
    ...(warning ? { warning } : {}),
  });
}

export default handleCloneScriptNodeRequest;
