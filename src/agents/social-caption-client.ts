import { sanitizeNarration } from "./anti-ai-rules.ts";
import {
  GEMINI_API_BASE_URL,
  getGeminiApiKey,
  type GeminiStorageLike,
} from "./gemini-client.ts";
import {
  CLAUDE_API_URL,
  getClaudeApiKey,
  getClaudeModel,
  getMultiLlmStatusSnapshot,
  getOpenAiCompatApiKey,
  getOpenAiCompatBaseUrl,
  getOpenAiCompatModel,
  type LlmProviderId,
} from "./multi-llm-client.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";

export interface SocialCaptionInput {
  topic: string;
  format: "reels" | "youtube";
  videoStyle?: string;
  tone?: string;
  hookText?: string;
  sceneNarrations?: readonly string[];
  contrastMetrics?: readonly { label: string; value: number; unit: string }[];
  durationSeconds?: number;
}

export interface PlatformSocialCopy {
  title: string;
  caption: string;
  hashtags: string[];
  pinnedComment: string;
}

export interface GeneratedSocialCopyPack {
  mode: "AI" | "DEMO";
  providerUsed: LlmProviderId | "local_deterministic";
  modelUsed: string;
  fallbackReason?: string;
  youtube: PlatformSocialCopy;
  tiktok: PlatformSocialCopy;
  instagram_reels: PlatformSocialCopy;
}

export interface GenerateSocialCopyOptions {
  provider?: LlmProviderId;
  geminiApiKey?: string;
  geminiModel?: string;
  claudeApiKey?: string;
  claudeModel?: string;
  openAiCompatApiKey?: string;
  openAiCompatBaseUrl?: string;
  openAiCompatModel?: string;
  storage?: GeminiStorageLike | null;
  fetchImpl?: typeof fetch;
  useProxy?: boolean;
  allowFallback?: boolean;
}

const SENSITIVE_KEY_PATTERN =
  /\b(AIza[0-9A-Za-z_-]{10,}|sk-ant-[a-zA-Z0-9_-]{8,}|sk-or-[a-zA-Z0-9_-]{8,}|sk-[a-zA-Z0-9_-]{8,}|Bearer\s+[a-zA-Z0-9._-]+)\b/g;

function sanitizeErrorMessage(text: string, secret?: string): string {
  let clean = text.replace(SENSITIVE_KEY_PATTERN, "[REDACTED]");
  if (secret && secret.length >= 6) {
    clean = clean.split(secret).join("[REDACTED]");
  }
  return clean.slice(0, 180);
}

function canUseLocalLlmProxy(): boolean {
  const maybeWindow = (
    globalThis as unknown as {
      window?: { location?: { hostname?: string } };
    }
  ).window;
  const host = maybeWindow?.location?.hostname ?? "";
  return host === "localhost" || host === "127.0.0.1";
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function slugHashtag(raw: string): string {
  const clean = raw
    .replace(/^#+/, "")
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9]/g, "");
  return clean.length >= 2 ? `#${clean}` : "";
}

function extractNicheHashtags(
  topic: string,
  videoStyle?: string,
): string[] {
  const lower = `${topic} ${videoStyle ?? ""}`.toLowerCase();
  const base: string[] = [];

  if (/(coding|ngoding|program|dev|software|ai|tech|aplikasi)/.test(lower)) {
    base.push("#BelajarCoding", "#TechIndonesia", "#TipsProgrammer");
  } else if (/(uang|keuangan|gaji|investasi|bisnis|saham|cuan|kaya)/.test(lower)) {
    base.push("#LiterasiKeuangan", "#TipsBisnis", "#FinansialCerdas");
  } else if (/(sejarah|misteri|fakta|sains|alam|dunia|otak)/.test(lower)) {
    base.push("#FaktaUnik", "#EdukasiSingkat", "#TahukahKamu");
  } else if (/(produktiv|kebiasaan|habit|fokus|belajar|mental|sukses)/.test(lower)) {
    base.push("#SelfImprovementID", "#Produktivitas", "#MindsetBerkembang");
  } else {
    base.push("#KontenEdukasi", "#InsightHarian", "#KreatorIndonesia");
  }

  // Ambil 1-2 kata penting dari topik untuk hashtag relevan
  const stopWords = new Set([
    "yang",
    "dan",
    "untuk",
    "dari",
    "pada",
    "dengan",
    "cara",
    "saat",
    "bikin",
    "buat",
    "agar",
    "jadi",
    "tidak",
    "serta",
    "video",
    "konten",
  ]);
  const words = topic
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 4 && !stopWords.has(w.toLowerCase()));

  for (const word of words.slice(0, 2)) {
    const cap = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    const tag = slugHashtag(cap);
    if (tag && !base.includes(tag)) {
      base.push(tag);
    }
  }

  return base;
}

function normalizeHashtagList(
  tags: unknown,
  fallback: string[],
  maxCount: number,
): string[] {
  if (!Array.isArray(tags)) {
    return fallback.slice(0, maxCount);
  }
  const unique: string[] = [];
  for (const item of tags) {
    if (typeof item !== "string") continue;
    const tag = slugHashtag(item.trim());
    if (tag && !unique.some((u) => u.toLowerCase() === tag.toLowerCase())) {
      unique.push(tag);
    }
    if (unique.length >= maxCount) break;
  }
  return unique.length > 0 ? unique : fallback.slice(0, maxCount);
}

function cleanCaptionText(text: string, fallback: string): string {
  const trimmed = text.trim();
  if (!trimmed) return fallback;
  return sanitizeNarration(trimmed);
}

export function buildDeterministicSocialCopyPack(
  input: SocialCaptionInput,
  fallbackReason?: string,
): GeneratedSocialCopyPack {
  const topic = (input.topic || "Konten Viral Harian").trim();
  const shortTopic = topic.length > 68 ? `${topic.slice(0, 65).trim()}...` : topic;
  const isVertical = input.format === "reels";
  const firstNarration = sanitizeNarration(
    input.hookText?.trim() ||
      input.sceneNarrations?.[0]?.trim() ||
      `Kebanyakan orang masih salah langkah soal ${shortTopic.toLowerCase()}—padahal kuncinya ada di satu detail ini.`,
  );
  const takeaway = sanitizeNarration(
    input.sceneNarrations && input.sceneNarrations.length > 1
      ? input.sceneNarrations[input.sceneNarrations.length - 1]
      : `Simpan video ini biar kamu bisa langsung praktik tanpa muter-muter lagi.`,
  );

  const metricLine =
    input.contrastMetrics && input.contrastMetrics.length >= 2
      ? `Data kunci: ${input.contrastMetrics[0].label} (${input.contrastMetrics[0].value}${input.contrastMetrics[0].unit}) vs ${input.contrastMetrics[1].label} (${input.contrastMetrics[1].value}${input.contrastMetrics[1].unit}).`
      : "";

  const nicheTags = extractNicheHashtags(topic, input.videoStyle);

  const ytTitle = isVertical
    ? `${shortTopic} — Detail yang Sering Terlewat #Shorts`.slice(0, 96)
    : `${shortTopic}: Bedah Tuntas & Cara Praktisnya`.slice(0, 96);

  const ytCaptionParts = [
    firstNarration,
    metricLine,
    `Di video ini kita langsung bedah inti dari "${shortTopic}" tanpa basa-basi panjang.`,
    takeaway,
    "Menurut kamu, bagian mana yang paling kerasa bedanya? Tulis pendapatmu di kolom komentar.",
  ].filter(Boolean);

  const ytHashtags = [
    isVertical ? "#Shorts" : "#YouTubeIndonesia",
    ...nicheTags,
  ].slice(0, 5);

  const ttTitle = `${shortTopic} — Wajib Tahu Sebelum Terlambat`.slice(0, 80);
  const ttCaption = sanitizeNarration(
    `${firstNarration}\n\n${metricLine ? `${metricLine}\n` : ""}Biar nggak lupa, klik simpan sekarang. Kamu setuju atau punya pengalaman beda? Drop di komentar!`,
  );
  const ttHashtags = ["#FYPIndonesia", "#BelajarDiTikTok", ...nicheTags].slice(0, 5);

  const igTitle = `${shortTopic} (Ringkas & Langsung Praktik)`.slice(0, 85);
  const igCaption = sanitizeNarration(
    `${firstNarration}\n\n${metricLine ? `${metricLine}\n\n` : ""}${takeaway}\n\nSave buat referensi nanti & bagikan ke teman yang lagi butuh bahasan ini.`,
  );
  const igHashtags = ["#ReelsIndonesia", "#TipsPraktis", ...nicheTags].slice(0, 6);

  return {
    mode: "DEMO",
    providerUsed: "local_deterministic",
    modelUsed: "Albet Social Copywriter Lokal (Rp 0)",
    fallbackReason,
    youtube: {
      title: ytTitle,
      caption: ytCaptionParts.join("\n\n"),
      hashtags: ytHashtags,
      pinnedComment: `Kalau kamu pernah ngalamin hal yang sama soal ${shortTopic.toLowerCase()}, cerita di bawah yuk—nanti aku balas satu-satu!`,
    },
    tiktok: {
      title: ttTitle,
      caption: ttCaption,
      hashtags: ttHashtags,
      pinnedComment: `Tim yang baru tahu hari ini atau udah praktik dari dulu? Absen di kolom komentar!`,
    },
    instagram_reels: {
      title: igTitle,
      caption: igCaption,
      hashtags: igHashtags,
      pinnedComment: `Simpan Reels ini dulu biar gampang dicek ulang kapan pun kamu butuh.`,
    },
  };
}

export function buildSocialCopyPrompt(input: SocialCaptionInput): string {
  const narrationsSummary = (input.sceneNarrations ?? [])
    .slice(0, 6)
    .map((line, i) => `Scene ${i + 1}: ${line.trim()}`)
    .join("\n");

  const metricsSummary = (input.contrastMetrics ?? [])
    .map((m) => `- ${m.label}: ${m.value}${m.unit}`)
    .join("\n");

  return [
    "Kamu adalah Social Publisher & SEO Copywriter profesional berbahasa Indonesia untuk kreator YouTube, TikTok, dan Instagram Reels.",
    "TUGAS: Buat paket metadata & caption siap unggah yang organik, punchy, dan BEBAS KLISE AI.",
    "",
    `TOPIK VIDEO: ${input.topic}`,
    `FORMAT: ${input.format === "reels" ? "Vertikal 9:16 (YouTube Shorts, TikTok, Instagram Reels)" : "Horizontal 16:9 (YouTube Reguler + Klip TikTok/Reels)"}`,
    input.videoStyle ? `GAYA VISUAL: ${input.videoStyle}` : "",
    input.tone ? `NADA: ${input.tone}` : "",
    input.hookText ? `HOOK UTAMA: ${input.hookText}` : "",
    narrationsSummary ? `RINGKASAN NASKAH:\n${narrationsSummary}` : "",
    metricsSummary ? `DATA ANGKA KONTRAS:\n${metricsSummary}` : "",
    "",
    "ATURAN ANTI-KLISE WAJIB:",
    "- DILARANG memakai kata klise AI seperti 'di era digital', 'tidak dapat dipungkiri', 'kesimpulannya', 'selamat datang di', 'mari kita bahas bersama'.",
    "- Tulis seperti kreator manusia asli Indonesia yang langsung ke inti masalah & memancing komentar.",
    "- YouTube title maksimal 85 karakter, TikTok caption padat 2-4 kalimat + CTA komentar, Instagram Reels caption enak dibaca dengan spasi paragraf.",
    "- Hashtag 4-6 buah per platform, relevan dengan niche (format '#KataTanpaSpasi').",
    "",
    "KEMBALIKAN HANYA JSON VALID TANPA MARKDOWN FENCE dengan skema persis ini:",
    JSON.stringify({
      youtube: {
        title: "string",
        caption: "string",
        hashtags: ["#Tag1", "#Tag2"],
        pinnedComment: "string",
      },
      tiktok: {
        title: "string",
        caption: "string",
        hashtags: ["#Tag1", "#Tag2"],
        pinnedComment: "string",
      },
      instagram_reels: {
        title: "string",
        caption: "string",
        hashtags: ["#Tag1", "#Tag2"],
        pinnedComment: "string",
      },
    }),
  ]
    .filter(Boolean)
    .join("\n");
}

function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();

  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed: unknown = JSON.parse(candidate);
      return isPlainRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return tryParse(cleaned.slice(start, end + 1));
  }
  return null;
}

function parsePlatformCopy(
  raw: unknown,
  fallback: PlatformSocialCopy,
  maxTags: number,
): PlatformSocialCopy {
  if (!isPlainRecord(raw)) {
    return fallback;
  }
  const title =
    typeof raw.title === "string" && raw.title.trim().length >= 4
      ? sanitizeNarration(raw.title.trim()).slice(0, 100)
      : fallback.title;
  const caption = cleanCaptionText(
    typeof raw.caption === "string" ? raw.caption : "",
    fallback.caption,
  );
  const hashtags = normalizeHashtagList(raw.hashtags, fallback.hashtags, maxTags);
  const pinnedComment =
    typeof raw.pinnedComment === "string" && raw.pinnedComment.trim().length >= 4
      ? sanitizeNarration(raw.pinnedComment.trim()).slice(0, 220)
      : fallback.pinnedComment;

  return { title, caption, hashtags, pinnedComment };
}

async function callGeminiText(
  prompt: string,
  apiKey: string,
  model: string,
  fetchImpl: typeof fetch,
): Promise<{ text: string; modelUsed: string }> {
  const candidates = [model, "gemini-2.5-flash", "gemini-2.5-flash-lite"].filter(
    (v, idx, arr) => v && arr.indexOf(v) === idx,
  );
  let lastError = "Gemini tidak mengembalikan teks.";

  for (const candidate of candidates) {
    const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(candidate)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      lastError = `Gemini HTTP ${response.status}: ${sanitizeErrorMessage(body, apiKey)}`;
      if (response.status === 404 || response.status === 429) {
        continue;
      }
      throw new Error(lastError);
    }

    const data: unknown = await response.json();
    if (isPlainRecord(data) && Array.isArray(data.candidates)) {
      const first = data.candidates[0];
      if (isPlainRecord(first) && isPlainRecord(first.content) && Array.isArray(first.content.parts)) {
        const text = first.content.parts
          .map((p) => (isPlainRecord(p) && typeof p.text === "string" ? p.text : ""))
          .join("\n")
          .trim();
        if (text) {
          return { text, modelUsed: candidate };
        }
      }
    }
  }

  throw new Error(lastError);
}

async function callClaudeText(
  prompt: string,
  apiKey: string,
  model: string,
  fetchImpl: typeof fetch,
  useProxy: boolean,
): Promise<{ text: string; modelUsed: string }> {
  const payload = {
    model,
    max_tokens: 1600,
    temperature: 0.7,
    system:
      "Kamu adalah Social Publisher & SEO Copywriter profesional berbahasa Indonesia. Selalu balas HANYA JSON valid tanpa markdown.",
    messages: [{ role: "user", content: prompt }],
  };

  const response = useProxy
    ? await fetchImpl("/api/llm-proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "claude",
          endpoint: CLAUDE_API_URL,
          apiKey,
          payload,
        }),
      })
    : await fetchImpl(CLAUDE_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify(payload),
      });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `Claude HTTP ${response.status}: ${sanitizeErrorMessage(body, apiKey)}`,
    );
  }

  const data: unknown = await response.json();
  if (isPlainRecord(data) && Array.isArray(data.content)) {
    const text = data.content
      .map((block) =>
        isPlainRecord(block) && block.type === "text" && typeof block.text === "string"
          ? block.text
          : "",
      )
      .join("\n")
      .trim();
    if (text) {
      return {
        text,
        modelUsed: typeof data.model === "string" ? data.model : model,
      };
    }
  }

  throw new Error("Claude tidak mengembalikan teks caption.");
}

async function callOpenAiCompatText(
  prompt: string,
  apiKey: string,
  baseUrl: string,
  model: string,
  fetchImpl: typeof fetch,
  useProxy: boolean,
): Promise<{ text: string; modelUsed: string }> {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const endpoint = normalizedBase.endsWith("/chat/completions")
    ? normalizedBase
    : `${normalizedBase}/chat/completions`;

  const payload = {
    model,
    temperature: 0.7,
    messages: [
      {
        role: "system",
        content:
          "Kamu adalah Social Publisher & SEO Copywriter profesional berbahasa Indonesia. Balas HANYA JSON valid tanpa markdown.",
      },
      { role: "user", content: prompt },
    ],
  };

  const response = useProxy
    ? await fetchImpl("/api/llm-proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "openai_compatible",
          endpoint,
          apiKey,
          payload,
        }),
      })
    : await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify(payload),
      });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `OpenAI-Compatible HTTP ${response.status}: ${sanitizeErrorMessage(body, apiKey)}`,
    );
  }

  const data: unknown = await response.json();
  if (isPlainRecord(data) && Array.isArray(data.choices) && data.choices.length > 0) {
    const choice = data.choices[0];
    if (isPlainRecord(choice) && isPlainRecord(choice.message) && typeof choice.message.content === "string") {
      const text = choice.message.content.trim();
      if (text) {
        return {
          text,
          modelUsed: typeof data.model === "string" ? data.model : model,
        };
      }
    }
  }

  throw new Error("Model OpenAI-compatible tidak mengembalikan teks caption.");
}

/**
 * Memanggil LLM yang sedang aktif (Gemini / Claude / OpenAI-compatible) dan mengembalikan objek JSON mentah.
 * Mengembalikan `null` bila tidak ada API key / fetch, atau respons bukan JSON valid
 * (pemanggil bertanggung jawab menyediakan fallback yang jujur).
 */
export async function requestJsonFromConfiguredLlm(
  prompt: string,
  options: GenerateSocialCopyOptions = {},
): Promise<{
  data: Record<string, unknown>;
  providerUsed: LlmProviderId;
  modelUsed: string;
} | null> {
  const snapshot = getMultiLlmStatusSnapshot(options.storage);
  const chosenProvider: LlmProviderId | null =
    options.provider ?? snapshot.resolvedProvider;

  const geminiKey = options.geminiApiKey?.trim() || getGeminiApiKey(options.storage) || "";
  const claudeKey = options.claudeApiKey?.trim() || getClaudeApiKey(options.storage) || "";
  const openAiKey =
    options.openAiCompatApiKey?.trim() || getOpenAiCompatApiKey(options.storage) || "";
  const openAiBaseUrl =
    options.openAiCompatBaseUrl?.trim() || getOpenAiCompatBaseUrl(options.storage);
  const openAiModel =
    options.openAiCompatModel?.trim() || getOpenAiCompatModel(options.storage);
  const claudeModel = options.claudeModel?.trim() || getClaudeModel(options.storage);
  const geminiModel = options.geminiModel?.trim() || "gemini-2.5-flash";
  const isLocalOllama = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(openAiBaseUrl);

  const hasKeyForChosen =
    (chosenProvider === "claude" && Boolean(claudeKey)) ||
    (chosenProvider === "gemini" && Boolean(geminiKey)) ||
    (chosenProvider === "openai_compatible" && (Boolean(openAiKey) || isLocalOllama));
  if (!chosenProvider || !hasKeyForChosen) return null;

  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) return null;
  const useProxy = options.useProxy ?? canUseLocalLlmProxy();

  try {
    const res =
      chosenProvider === "claude"
        ? await callClaudeText(prompt, claudeKey, claudeModel, fetchImpl, useProxy)
        : chosenProvider === "openai_compatible"
          ? await callOpenAiCompatText(prompt, openAiKey, openAiBaseUrl, openAiModel, fetchImpl, useProxy)
          : await callGeminiText(prompt, geminiKey, geminiModel, fetchImpl);
    const parsed = extractJsonObject(res.text);
    if (!parsed) return null;
    return { data: parsed, providerUsed: chosenProvider, modelUsed: res.modelUsed };
  } catch {
    return null;
  }
}

export async function generateSocialCopyWithAi(
  input: SocialCaptionInput,
  options: GenerateSocialCopyOptions = {},
): Promise<GeneratedSocialCopyPack> {
  const allowFallback = options.allowFallback ?? true;
  const fallbackPack = buildDeterministicSocialCopyPack(input);

  const snapshot = getMultiLlmStatusSnapshot(options.storage);
  const chosenProvider: LlmProviderId | null =
    options.provider ?? snapshot.resolvedProvider;

  const geminiKey = options.geminiApiKey?.trim() || getGeminiApiKey(options.storage) || "";
  const claudeKey = options.claudeApiKey?.trim() || getClaudeApiKey(options.storage) || "";
  const openAiKey =
    options.openAiCompatApiKey?.trim() || getOpenAiCompatApiKey(options.storage) || "";
  const openAiBaseUrl =
    options.openAiCompatBaseUrl?.trim() || getOpenAiCompatBaseUrl(options.storage);
  const openAiModel =
    options.openAiCompatModel?.trim() || getOpenAiCompatModel(options.storage);
  const claudeModel = options.claudeModel?.trim() || getClaudeModel(options.storage);
  const geminiModel = options.geminiModel?.trim() || "gemini-2.5-flash";

  const isLocalOllama = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(openAiBaseUrl);

  const hasKeyForChosen =
    (chosenProvider === "claude" && Boolean(claudeKey)) ||
    (chosenProvider === "gemini" && Boolean(geminiKey)) ||
    (chosenProvider === "openai_compatible" && (Boolean(openAiKey) || isLocalOllama));

  if (!chosenProvider || !hasKeyForChosen) {
    if (allowFallback) {
      return buildDeterministicSocialCopyPack(
        input,
        "API Key LLM belum aktif — menggunakan Social Copywriter Lokal Rp 0.",
      );
    }
    throw new Error("Belum ada API Key LLM (Gemini / Claude / OpenRouter) yang dikonfigurasi.");
  }

  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    if (allowFallback) {
      return buildDeterministicSocialCopyPack(
        input,
        "Fetch tidak tersedia di runtime saat ini — fallback lokal aktif.",
      );
    }
    throw new Error("Runtime tidak menyediakan API fetch.");
  }

  const prompt = buildSocialCopyPrompt(input);
  const useProxy = options.useProxy ?? canUseLocalLlmProxy();

  try {
    let rawText = "";
    let modelUsed = "";

    if (chosenProvider === "claude") {
      const res = await callClaudeText(prompt, claudeKey, claudeModel, fetchImpl, useProxy);
      rawText = res.text;
      modelUsed = res.modelUsed;
    } else if (chosenProvider === "openai_compatible") {
      const res = await callOpenAiCompatText(
        prompt,
        openAiKey,
        openAiBaseUrl,
        openAiModel,
        fetchImpl,
        useProxy,
      );
      rawText = res.text;
      modelUsed = res.modelUsed;
    } else {
      const res = await callGeminiText(prompt, geminiKey, geminiModel, fetchImpl);
      rawText = res.text;
      modelUsed = res.modelUsed;
    }

    const parsed = extractJsonObject(rawText);
    if (!parsed) {
      throw new Error("Respons AI tidak berbentuk JSON yang valid.");
    }

    return {
      mode: "AI",
      providerUsed: chosenProvider,
      modelUsed,
      youtube: parsePlatformCopy(parsed.youtube, fallbackPack.youtube, 6),
      tiktok: parsePlatformCopy(parsed.tiktok, fallbackPack.tiktok, 6),
      instagram_reels: parsePlatformCopy(
        parsed.instagram_reels ?? parsed.instagram,
        fallbackPack.instagram_reels,
        6,
      ),
    };
  } catch (err) {
    const safeMsg = sanitizeErrorMessage(
      err instanceof Error ? err.message : "Gagal menghubungi AI Caption.",
      claudeKey || geminiKey || openAiKey,
    );
    if (allowFallback) {
      return buildDeterministicSocialCopyPack(input, safeMsg);
    }
    throw new Error(safeMsg);
  }
}
