import type { TaskError } from "./agent-types.ts";
import {
  sanitizeAntiAiText,
  sanitizeNarration,
  sanitizeOnScreenText,
} from "./anti-ai-rules.ts";
import {
  isValidFoleySfxType,
  isValidSceneLayoutType,
} from "./cinematic-types.ts";
import { getContentPresetById } from "./content-presets.ts";
import { getVideoStyleCategoryById } from "./reference-style-dna.ts";
import { buildReferenceScriptCloneDirective } from "./script-cloner-client.ts";
import { getSlangStylePreset } from "./voice-style-presets.ts";
import { resolveSafeFetch } from "./safe-fetch.ts";
import {
  isValidVoiceEmotion,
  normalizeVoiceDirection,
} from "./voice-emotion.ts";
import {
  classifySceneMood,
  isValidEnergyLevel,
  isValidSceneMood,
} from "./mood-director.ts";
import type {
  ScriptHookOption,
  ScriptScene,
  WorkerBriefDuration,
  WorkerBriefFormat,
  WorkerBriefInput,
  WorkerBriefTone,
} from "./workers/scriptwriter.worker.ts";
import { buildConcreteVisualCue } from "./workers/scriptwriter.worker.ts";

export const GEMINI_API_KEY_STORAGE_KEY = "albet_ai_studio_gemini_api_key";
// Model aktif & stabil — gemini-2.5-flash diutamakan untuk produksi; 3.8 tetap ada agar discovery
// mengembalikan urutan benar saat API melaporkan model tersebut, kemudian fallback ke 2.0.
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
export const PREFERRED_GEMINI_MODELS: readonly string[] = [
  "gemini-3.8-flash-lite",
  "gemini-3.8-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.0-flash-lite",
  "gemini-2.0-flash",
] as const;
export const GEMINI_API_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/models";

const DEFAULT_TIMEOUT_MS = 30_000;
const LONG_FORM_TIMEOUT_MS = 45_000;
const DISCOVERY_TIMEOUT_MS = 15_000;
const MAX_FALLBACK_MODELS = 6;

export interface DiscoverGeminiModelsOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  forceRefresh?: boolean;
}

const discoveredModelsCache = new Map<string, readonly string[]>();

export function clearDiscoveredGeminiModelsCache(): void {
  discoveredModelsCache.clear();
}

export interface GeminiStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface GeminiScriptResult {
  model: string;
  modelUsed: string;
  hooks: readonly ScriptHookOption[];
  scenes: readonly ScriptScene[];
  totalDurationSeconds: number;
}

export interface GenerateScriptWithGeminiOptions {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  storage?: GeminiStorageLike | null;
}

export type GeminiKeyListener = () => void;

const keyListeners = new Set<GeminiKeyListener>();

function emitKeyChange(): void {
  for (const listener of keyListeners) {
    listener();
  }
}

export function subscribeGeminiApiKey(listener: GeminiKeyListener): () => void {
  keyListeners.add(listener);
  return () => {
    keyListeners.delete(listener);
  };
}

function getDefaultGeminiStorage(): GeminiStorageLike | null {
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

function resolveGeminiStorage(
  storage?: GeminiStorageLike | null,
): GeminiStorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  return getDefaultGeminiStorage();
}

export function getGeminiApiKey(
  storage?: GeminiStorageLike | null,
): string | null {
  const target = resolveGeminiStorage(storage);
  if (!target) {
    return null;
  }
  try {
    const raw = target.getItem(GEMINI_API_KEY_STORAGE_KEY);
    if (typeof raw !== "string") {
      return null;
    }
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function setGeminiApiKey(
  apiKey: string,
  storage?: GeminiStorageLike | null,
): boolean {
  const target = resolveGeminiStorage(storage);
  if (!target) {
    return false;
  }
  const trimmed = apiKey.trim();
  try {
    if (trimmed.length === 0) {
      target.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    } else {
      target.setItem(GEMINI_API_KEY_STORAGE_KEY, trimmed);
    }
    clearDiscoveredGeminiModelsCache();
    emitKeyChange();
    return true;
  } catch {
    return false;
  }
}

export function clearGeminiApiKey(storage?: GeminiStorageLike | null): void {
  const target = resolveGeminiStorage(storage);
  if (!target) {
    return;
  }
  try {
    target.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    clearDiscoveredGeminiModelsCache();
    emitKeyChange();
  } catch {
    // Abaikan jika storage tidak dapat diakses.
  }
}

export function hasGeminiApiKey(storage?: GeminiStorageLike | null): boolean {
  return getGeminiApiKey(storage) !== null;
}

export class GeminiClientError extends Error {
  readonly taskError: TaskError;

  constructor(taskError: TaskError) {
    super(taskError.message);
    this.name = "GeminiClientError";
    this.taskError = taskError;
  }
}

const SENSITIVE_KEY_PATTERN =
  /\b(AIza[0-9A-Za-z_-]{10,}|sk-[a-zA-Z0-9_-]{8,}|Bearer\s+[a-zA-Z0-9._-]+)\b/g;

function sanitizeErrorText(text: string, apiKey?: string): string {
  let clean = text.replace(SENSITIVE_KEY_PATTERN, "[REDACTED]");
  if (apiKey && apiKey.length >= 6) {
    clean = clean.split(apiKey).join("[REDACTED]");
  }
  return clean;
}

export function toGeminiTaskError(
  error: unknown,
  apiKey?: string,
): TaskError {
  if (error instanceof GeminiClientError) {
    return {
      ...error.taskError,
      message: sanitizeErrorText(error.taskError.message, apiKey),
    };
  }

  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return {
        code: "GEMINI_TIMEOUT",
        message:
          "Permintaan ke Gemini API melebihi batas waktu. Coba ulangi beberapa saat lagi.",
        retryable: true,
      };
    }

    return {
      code: "GEMINI_NETWORK_ERROR",
      message: sanitizeErrorText(
        `Gagal terhubung ke Gemini API: ${error.message || "gangguan jaringan"}.`,
        apiKey,
      ),
      retryable: true,
    };
  }

  return {
    code: "GEMINI_UNKNOWN_ERROR",
    message: "Terjadi kesalahan tidak terduga saat memanggil Gemini API.",
    retryable: true,
  };
}

const EXPECTED_SCENES_BY_DURATION: Record<WorkerBriefDuration, number> = {
  15: 3,
  30: 4,
  45: 5,
  60: 6,
  180: 9,
  300: 12,
};

const TONE_INSTRUCTIONS: Record<WorkerBriefTone, string> = {
  edukatif: "edukatif, jelas, informatif, dan terstruktur",
  santai: "santai, akrab, ringan, dan mudah dicerna",
  profesional: "profesional, lugas, strategis, dan kredibel",
  energik: "energik, cepat, antusias, dan langsung ke aksi",
  storytelling: "storytelling, naratif, membangun imajinasi dan emosi",
};

const FORMAT_INSTRUCTIONS: Record<WorkerBriefFormat, string> = {
  voice: "Voice (narasi suara utama dengan teks layar pendukung singkat)",
  text: "Text (fokus pada tipografi teks layar yang kuat dan padat dibaca)",
};

function formatPromptDuration(durationSeconds: WorkerBriefDuration): string {
  if (durationSeconds >= 180) {
    return `${durationSeconds / 60} menit (tepat ${durationSeconds} detik)`;
  }
  return `tepat ${durationSeconds} detik`;
}

export function buildScriptPrompt(brief: WorkerBriefInput): string {
  const expectedScenes = EXPECTED_SCENES_BY_DURATION[brief.durationSeconds];
  const isLongForm = brief.durationSeconds >= 180;
  const durationLabel = formatPromptDuration(brief.durationSeconds);
  const preset = getContentPresetById(brief.contentPresetId);
  const styleCategory = brief.videoStyleCategory
    ? getVideoStyleCategoryById(brief.videoStyleCategory)
    : null;
  const refDna = brief.referenceStyleDna;
  const slangStyle = brief.slangStyleId
    ? getSlangStylePreset(brief.slangStyleId)
    : null;

  const lines = [
    "Anda adalah Scriptwriter profesional di Albet AI Studio.",
    isLongForm
      ? `Buat draf naskah video YouTube berdurasi panjang (${brief.durationSeconds / 60} menit) dalam Bahasa Indonesia dengan struktur bab/segmen yang terorganisir berdasarkan brief berikut:`
      : "Buat draf naskah video pendek dalam Bahasa Indonesia berdasarkan brief berikut:",
    `- Topik: ${brief.topic.trim()}`,
    `- Target Durasi Total: ${durationLabel}`,
    `- Gaya Bahasa (Tone): ${TONE_INSTRUCTIONS[brief.tone]}`,
    ...(slangStyle
      ? [
          `- Persona Bahasa Gaul Ciri Khas Channel: ${slangStyle.label}`,
          `- ${slangStyle.promptInstruction}`,
        ]
      : []),
    `- Format Produksi: ${FORMAT_INSTRUCTIONS[brief.format]}`,
    ...(brief.aspectRatio ? [`- Rasio Layar Target: ${brief.aspectRatio}`] : []),
    ...(brief.productionMode
      ? [
          `- Mode Produksi: ${
            brief.productionMode === "hybrid"
              ? "Hybrid Talking-Head (video pribadi + overlay grafik/motion AI)"
              : "Full AI Motion & Visual"
          }`,
        ]
      : []),
    `- Jumlah Scene Disarankan: ${expectedScenes} scene`,
    ...(styleCategory
      ? [
          `- Kategori Style Video Pilihan CEO: ${styleCategory.label} (Engine: ${styleCategory.engine})`,
          `- Arahan Style Video Wajib: ${styleCategory.promptStyleDirective}`,
        ]
      : []),
    ...(refDna
      ? [
          `- Video Referensi (Style DNA): ${refDna.fileName} (${refDna.label})`,
          `- Ritme & Pacing Referensi: ${refDna.pacingLabel} (~${refDna.avgCutDurationSec}d/cut, maks ${refDna.captionMaxWords} kata teks layar, mood ${refDna.dominantMood})`,
          `- Arahan Sinkronisasi Referensi Wajib: ${refDna.promptDirective}`,
        ]
      : []),
    ...(preset
      ? [
          `- Kategori Preset Konten: ${preset.label} (${preset.categoryLabel})`,
          `- Struktur Alur Wajib: ${preset.storyStructure.join(" -> ")}`,
          `- Arahan Gaya Bahasa Genre: ${preset.languageStyle}`,
          `- Ciri Visual & B-Roll: ${preset.visualSignature}`,
          ...(preset.id === "stickman_ai" || brief.videoStyleCategory === "whiteboard_doodle"
            ? [
                "- ATURAN KHUSUS VISUAL STICKMAN AI: Setiap `visualCue` WAJIB berupa 3 kata benda/aksi visual konkret dalam Bahasa Inggris yang dimulai dengan `stickman` sesuai isi narasi (contoh: `stickman scrolling phone`, `stickman writing whiteboard`, `stickman holding lightbulb`).",
              ]
            : []),
          ...(preset.id === "paper_cutout_explainer" ||
          refDna?.id === "paper_cutout_gegara"
            ? [
                "- GAYA BAHASA & INTONASI WAJIB (PAPER-CUTOUT EXPLAINER ALA GEGARA): Tulis seakrab mungkin seperti obrolan tenang penuh rasa ingin tahu! Scene 1 buka dengan pertanyaan keseharian ('Kenapa begitu ..., kita langsung ...?'), Scene 2 ungkap 'Ternyata, salah satu biang keroknya...' dengan jeda sebelum kata kunci, Scene 3 beri analogi sederhana ('Buat otak, itu kayak ganti bab...'), Scene 4 sajikan bukti/eksperimen perbandingan nyata, Scene 5 tunjukkan syarat pemicu ('Tapi itu doang nggak cukup, efeknya paling kerasa pas...'), Scene 6 kasih 1 solusi praktis harian, dan Scene terakhir WAJIB tutup dengan CTA POLING 2 KUBU ('Kamu lebih sering yang mana? Tim [A] atau Tim [B]? Tulis di komentar.'). Atur `voiceDirection` tiap scene bernada santai, hangat, tenang dengan jeda halus sebelum punchline, dan gunakan `sfxTrigger: \"paper_tear\"` pada transisi babak.",
              ]
            : []),
          ...(preset.id === "stickman_lowpoly_story" ||
          refDna?.id === "stickman_lowpoly_sejarah"
            ? [
                "- GAYA BAHASA & INTONASI WAJIB (STICKMAN 2D + 3D LOW-POLY SEJARAH/FAKTA): Tulis dengan gaya storytelling lisan Indonesia yang renyah, ringan, dan penuh plot twist! Scene 1 mulai dari kebiasaan akrab sehari-hari lalu balikkan faktanya ('Tapi ratusan tahun lalu, ternyata nggak ada satupun...'), gunakan bahasa lisan natural ('Serius', 'nemu', 'makanya sampai sekarang', 'terus sebelum itu gimana?'), jelaskan perjalanan/asal-usulnya secara visual, dan akhiri dengan kalimat pemungkas ikonik ('Jadi yang asli itu bukan X-nya, tapi Y-nya. Dan itu, bukan cerita biasa.'). Atur `voiceDirection` bernada ekspresif, hangat, ramah, dengan penekanan antusias di kata twist dan jeda dramatis di kalimat terakhir.",
              ]
            : []),
          `- Emosi Suara Dominan: ${preset.voiceEmotions.join(", ")} (hindari klise AI kaku seperti 'di era digital saat ini')`,
        ]
      : []),
    ...(brief.referenceScriptContext
      ? ["", buildReferenceScriptCloneDirective(brief.referenceScriptContext)]
      : []),
    "",
    "Aturan wajib Standar Produksi Konten Viral:",
    "1. HUKUM 3 DETIK PERTAMA (TRIPLE HOOK): Hasilkan TEPAT 3 alternatif hook pada array `hooks` (open loop penasaran, kontras masalah tajam, janji hasil spesifik). DILARANG basa-basi seperti 'Halo guys', 'Di era digital saat ini', 'Pada kesempatan kali ini', 'Tanpa berlama-lama lagi', atau 'Pernahkah Anda merasa'.",
    `2. RITME LISAN, ANGKA KONKRET & BRIDGING: Hasilkan daftar scene pada array \`scenes\` (disarankan ${expectedScenes} scene) dengan total \`durationSeconds\` TEPAT ${brief.durationSeconds} detik (tiap scene ≥ 1 detik). Sesuaikan panjang narasi ke ritme bicara natural Indonesia ~2.3–2.6 kata per detik (${brief.durationSeconds <= 15 ? "6-10 kata/scene" : isLongForm ? "30-60 kata/scene sesuai durasi bab" : "10-24 kata/scene sesuai durasi scene"}). Sertakan contoh konkret, analogi harian, atau angka nyata—hindari kalimat abstrak/klise. DILARANG transisi datar seperti 'Selanjutnya...' atau 'Nomor dua...' — pakai bridging sebab-akibat ('Namun, itu baru awalnya...', 'Masalahnya...').`,
    isLongForm
      ? "3. STRUKTUR YOUTUBE BERDURASI PANJANG (16:9): Scene 1 = Hook Pembuka + Open Loop, Scene 2 = Intro & Peta Pembahasan, scene tengah dibagi menjadi bab bernomor terstruktur (misal `Bab 1: ...`, `Bab 2: ...`, termasuk contoh/studi kasus), dan scene terakhir = Ringkasan, Payoff jelas & CTA diskusi alami (DILARANG 'jangan lupa like dan subscribe')."
      : "3. OPEN LOOP, PAYOFF & SEAMLESS LOOP (9:16): Tanam ketegangan/pertanyaan di Scene 1 (Open Loop) yang dijawab tuntas (Payoff) di scene akhir, lalu tutup dengan CTA pertanyaan diskusi alami atau kalimat yang menyambung mulus ke Scene 1 (Seamless Loop). DILARANG CTA generik 'jangan lupa like dan subscribe'.",
    "4. SAFE ZONE TEXT HOOK, VARIASI LAYOUT & LLM SCENE VISUAL DIRECTOR: `onScreenText` WAJIB singkat, padat, & kontras maksimal **3-5 kata** (DILARANG awalan `HOOK:`, `TOP POIN:`, atau menyalin topik mentah dengan tanda kurung). Variasikan `layoutType` antar scene (pilih dari `fullscreen`, `infographic_slide`, `chapter_bumper`, `notes_callout` — isi `slidePoints` 2-4 poin singkat bila memakai `infographic_slide`). Untuk setiap scene, terapkan aturan LLM Scene Director berikut untuk mengisi `visualConcept` (ringkasan metafora visual) dan `visualCue` (prompt gambar Bahasa Inggris deskriptif):\n"
      + "   - WAJIB METAFORA VISUAL KONKRET (JANGAN terjemahkan kalimat abstrak mentah! Contoh SALAH: 'gaji bocor' -> 'leaking salary money'; Contoh BENAR: 'gaji bocor' -> 'medium wide shot of an empty leather wallet resting on the left side of a wooden desk next to scattered coffee cups and crumpled blank paper receipts, quiet apartment room, dim moody evening lighting').\n"
      + "   - STRUKTUR WAJIB `visualCue`: `[Camera Shot & Framing] + [Main Subject & Action] + [Environment/Setting] + [Lighting & Mood]`.\n"
      + "   - MAKSIMAL 1 FOKUS UTAMA per scene & KONTINUITAS ANTAR SCENE: jaga kesinambungan suasana, waktu, dan warna dengan 1 scene sebelumnya.\n"
      + "   - ANTI-TEKS & ANTI-BUG: DILARANG menggambar teks, angka, tulisan di layar HP/laptop, grafik berangka, atau papan nama (jika butuh layar tulis: `glowing screen with abstract blurred shapes, no readable text`). Hindari close-up jari/tangan kompleks atau kerumunan orang rapat (pakai `medium shot`, `wide shot`, atau fokus objek/siluet). DILARANG `split screen`, `comic panels`, `storyboard`, `collage`, atau tanda kutip di dalam `visualCue`.\n"
      + "   - SAFE ZONE MASKOT & SUBTITLE: arahkan komposisi off-center dengan subjek utama di sisi kiri atau tengah-atas, sisakan ruang gelap bersih di sisi kanan bawah (tempat maskot ALBET STUDIO) dan area bawah (tempat subtitle).",
    "5. ARAHAN VOICE OVER, MOOD DIRECTOR & SFX PER SCENE: `narration` WAJIB berupa kalimat lisan murni yang langsung diucapkan (DILARANG diawali label struktur seperti `Hook Pembuka:`, `Empati & Refleksi Diri:`, `Pergeseran Sudut Pandang:`, atau instruksi panggung dalam kurung). Sertakan `scene_mood` (`hook_shock` untuk pembuka/fakta mengejutkan/bahaya/masalah krusial | `insight_data` untuk penjelasan logis/tips/angka/perbandingan/langkah | `story_emotional` untuk cerita/analogi/refleksi/penutup mendalam | `solution_action` untuk solusi/trik jitu/pencapaian/CTA), `energy_level` (`low` | `medium` | `high` — Scene 1 wajib `high`), `voiceEmotion` (`curious` | `enthusiastic` | `empathetic` | `conversational` | `authoritative`), `voiceDirection` singkat 4-10 kata (misal 'Pelan penuh jeda dramatis, naik di pertanyaan'), dan `sfxTrigger` (`sub_drop` | `whoosh` | `soft_pop` | `marker_scribble` | `camera_shutter` | `tape_stop` | `sparkle_chime` | `heartbeat_thud` | `news_sting` | `paper_tear`) yang cocok dengan mood tiap scene.",
    "6. Semua kolom teks penonton (`id`, `angle`, `text`, `label`, `narration`, `onScreenText`) wajib terisi Bahasa Indonesia yang jelas dan tidak kosong, sedangkan `visualCue` wajib Bahasa Inggris konkret.",
    "7. Kembalikan HANYA satu objek JSON valid tanpa markdown fence atau penjelasan tambahan, mengikuti format persis ini:",
    "{",
    '  "hooks": [',
    `    { "id": "hook_1", "angle": "Pertanyaan langsung", "text": "...", "estimatedSeconds": ${isLongForm ? 10 : 4} }`,
    "  ],",
    '  "scenes": [',
    `    { "sceneNumber": 1, "label": "Hook Pembuka", "durationSeconds": ${isLongForm ? 10 : 4}, "narration": "...", "onScreenText": "...", "visualConcept": "...", "visualCue": "...", "scene_mood": "hook_shock", "energy_level": "high", "voiceEmotion": "curious", "voiceDirection": "Antusias penuh rasa ingin tahu, tekan kata kunci", "layoutType": "fullscreen", "slidePoints": ["Poin singkat 1", "Poin singkat 2"], "sfxTrigger": "sub_drop" }`,
    "  ]",
    "}",
  ];

  return lines.join("\n");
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
    // Abaikan jika body bukan JSON.
  }
  return {};
}

function formatSanitizedApiDetail(
  detailMessage: string | undefined,
  bodyText: string,
  apiKey: string,
): string {
  const raw = detailMessage?.trim() || bodyText.trim();
  if (!raw) {
    return "";
  }
  const clean = sanitizeErrorText(raw, apiKey).replace(/\s+/g, " ").slice(0, 240);
  return clean ? ` (${clean})` : "";
}

function mapHttpErrorToTaskError(
  httpStatus: number,
  bodyText: string,
  apiKey: string,
  model: string,
): TaskError {
  const detail = extractGeminiErrorDetail(bodyText);
  const combinedText = `${detail.status ?? ""} ${detail.message ?? ""} ${bodyText}`;
  const looksLikeInvalidKey =
    /API_KEY_INVALID|API key not valid|invalid api key|PERMISSION_DENIED|UNAUTHENTICATED/i.test(
      combinedText,
    );
  const safeDetail = formatSanitizedApiDetail(detail.message, bodyText, apiKey);

  if (httpStatus === 401 || httpStatus === 403 || (httpStatus === 400 && looksLikeInvalidKey)) {
    return {
      code: "GEMINI_INVALID_API_KEY",
      message: `Gemini API Key tidak valid atau ditolak oleh provider (HTTP ${httpStatus})${safeDetail}. Periksa atau perbarui API Key di pengaturan.`,
      retryable: false,
    };
  }

  if (httpStatus === 429) {
    return {
      code: "GEMINI_RATE_LIMIT",
      message: `Batas kuota atau rate limit Gemini API (${model}) tercapai${safeDetail}. Tunggu beberapa saat lalu coba ulangi.`,
      retryable: true,
    };
  }

  if (httpStatus === 408 || httpStatus >= 500) {
    return {
      code: "GEMINI_SERVER_ERROR",
      message: `Layanan Gemini API (${model}) sedang mengalami gangguan sementara (HTTP ${httpStatus})${safeDetail}. Silakan coba ulangi.`,
      retryable: true,
    };
  }

  if (httpStatus === 400 || httpStatus === 404) {
    return {
      code: "GEMINI_BAD_REQUEST",
      message: `Permintaan ke Gemini API (${model}) ditolak (HTTP ${httpStatus})${safeDetail}.`,
      retryable: false,
    };
  }

  return {
    code: "GEMINI_HTTP_ERROR",
    message: `Gemini API (${model}) mengembalikan status HTTP ${httpStatus}${safeDetail}.`,
    retryable: httpStatus >= 500,
  };
}

function stripTrailingCommas(jsonLike: string): string {
  let result = "";
  let inString = false;
  let escaped = false;

  for (let i = 0; i < jsonLike.length; i += 1) {
    const ch = jsonLike[i];

    if (inString) {
      result += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      result += ch;
      continue;
    }

    if (ch === ",") {
      let lookahead = i + 1;
      while (lookahead < jsonLike.length && /\s/.test(jsonLike[lookahead])) {
        lookahead += 1;
      }
      const nextChar = jsonLike[lookahead];
      if (nextChar === "}" || nextChar === "]") {
        continue;
      }
    }

    result += ch;
  }

  return result;
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();

  // 1. Jika ada blok markdown fence (```json ... ``` atau ``` ... ```), ambil isinya dulu.
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const unwrapped = fenceMatch ? fenceMatch[1].trim() : trimmed;

  // 2. Potong substring dari kurung kurawal pembuka `{` pertama hingga penutup `}` terakhir.
  const firstBrace = unwrapped.indexOf("{");
  const lastBrace = unwrapped.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return unwrapped.slice(firstBrace, lastBrace + 1).trim();
  }

  return unwrapped;
}

function parseJsonTolerant(rawText: string): unknown {
  const extracted = extractJsonText(rawText);
  const attempts = [extracted, stripTrailingCommas(extracted)];

  for (const candidate of attempts) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Coba kandidat berikutnya.
    }
  }

  throw new GeminiClientError({
    code: "GEMINI_INVALID_RESPONSE",
    message: "Respons Gemini API tidak berupa JSON yang valid.",
    retryable: true,
  });
}

function normalizePositiveInt(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(1, Math.round(value));
  }
  if (typeof value === "string") {
    const match = value.trim().match(/(\d+(?:\.\d+)?)/);
    if (match) {
      const parsed = Number.parseFloat(match[1]);
      if (Number.isFinite(parsed)) {
        return Math.max(1, Math.round(parsed));
      }
    }
  }
  return fallback;
}

function pickFirstString(
  record: Record<string, unknown>,
  keys: readonly string[],
): string {
  for (const key of keys) {
    const val = record[key];
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }
  return "";
}

function pickFirstDuration(
  record: Record<string, unknown>,
  keys: readonly string[],
  fallback: number,
): number {
  for (const key of keys) {
    const val = record[key];
    if (val !== undefined && val !== null && val !== "") {
      if (typeof val === "number" && Number.isFinite(val)) {
        return Math.max(1, Math.round(val));
      }
      if (typeof val === "string" && /\d/.test(val)) {
        return normalizePositiveInt(val, fallback);
      }
    }
  }
  return fallback;
}

const DEFAULT_HOOK_ANGLES: readonly string[] = [
  "Pertanyaan langsung",
  "Kontras masalah",
  "Janji hasil cepat",
];

function buildDeterministicFallbackHooks(
  brief: WorkerBriefInput,
  existingHooks: readonly ScriptHookOption[],
  defaultHookSeconds: number,
): ScriptHookOption[] {
  const topic = brief.topic.trim();
  const baseText = existingHooks[0]?.text;
  const durationText =
    brief.durationSeconds >= 180
      ? `${brief.durationSeconds / 60} menit`
      : `${brief.durationSeconds} detik`;
  const fallbackTemplates: readonly { angle: string; text: string }[] = [
    {
      angle: "Pertanyaan langsung",
      text: `Sudah tahu cara efektif menjalankan ${topic} dalam ${durationText}?`,
    },
    {
      angle: "Kontras masalah",
      text: baseText
        ? `Jangan sampai melewatkan poin ini tentang ${topic}: ${baseText}`
        : `Banyak orang masih salah langkah saat membahas ${topic}—ini cara terstrukturnya.`,
    },
    {
      angle: "Janji hasil cepat",
      text: `Simak panduan ${brief.durationSeconds >= 180 ? "lengkap" : "singkat"} ${topic} (${durationText}) yang bisa langsung diterapkan.`,
    },
  ];

  const completed: ScriptHookOption[] = [...existingHooks];
  for (let i = 0; i < fallbackTemplates.length && completed.length < 3; i += 1) {
    const template = fallbackTemplates[i];
    const alreadyExists = completed.some(
      (hook) => hook.text.toLowerCase() === template.text.toLowerCase(),
    );
    if (alreadyExists) {
      continue;
    }
    const index = completed.length + 1;
    completed.push({
      id: `hook_${index}`,
      angle: template.angle,
      text: template.text,
      estimatedSeconds: defaultHookSeconds,
    });
  }

  return completed;
}

function normalizeSceneDurations(
  scenes: ScriptScene[],
  targetDurationSeconds: WorkerBriefDuration,
): ScriptScene[] {
  const normalized = scenes.map((scene) => ({
    ...scene,
    durationSeconds: Math.max(1, Math.round(scene.durationSeconds)),
  }));

  let currentTotal = normalized.reduce((sum, item) => sum + item.durationSeconds, 0);
  if (currentTotal === targetDurationSeconds) {
    return normalized;
  }

  // Skala proporsional bila selisih besar, lalu koreksi sisa pembulatan.
  if (currentTotal > 0) {
    const scale = targetDurationSeconds / currentTotal;
    for (const scene of normalized) {
      scene.durationSeconds = Math.max(1, Math.round(scene.durationSeconds * scale));
    }
    currentTotal = normalized.reduce((sum, item) => sum + item.durationSeconds, 0);
  }

  let diff = targetDurationSeconds - currentTotal;
  if (diff > 0) {
    // Tambahkan kekurangan ke scene terpanjang (atau scene terakhir).
    const targetIndex = normalized.length > 1 ? normalized.length - 2 : 0;
    normalized[targetIndex].durationSeconds += diff;
  } else if (diff < 0) {
    // Kurangi kelebihan dari scene dengan durasi > 1 detik (mulai dari terpanjang).
    while (diff < 0) {
      let longestIndex = -1;
      let longestDuration = 1;
      for (let i = 0; i < normalized.length; i += 1) {
        if (normalized[i].durationSeconds > longestDuration) {
          longestDuration = normalized[i].durationSeconds;
          longestIndex = i;
        }
      }
      if (longestIndex === -1) {
        break;
      }
      normalized[longestIndex].durationSeconds -= 1;
      diff += 1;
    }
  }

  return normalized;
}

export function parseStructuredScriptJson(
  rawText: string,
  brief: WorkerBriefInput,
): { hooks: ScriptHookOption[]; scenes: ScriptScene[]; totalDurationSeconds: number } {
  const parsedRaw = parseJsonTolerant(rawText);

  if (!isPlainRecord(parsedRaw)) {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Respons JSON Gemini API harus berupa objek.",
      retryable: true,
    });
  }

  // Toleransi bila model membungkus payload di dalam { data: {...} } atau { result: {...} }.
  const parsed =
    isPlainRecord(parsedRaw.data) &&
    !Array.isArray(parsedRaw.scenes) &&
    !Array.isArray(parsedRaw.script)
      ? parsedRaw.data
      : isPlainRecord(parsedRaw.result) &&
          !Array.isArray(parsedRaw.scenes) &&
          !Array.isArray(parsedRaw.script)
        ? parsedRaw.result
        : parsedRaw;

  const rawHooksSource =
    parsed.hooks ?? parsed.hookOptions ?? parsed.alternatives ?? parsed.hook_options;
  const rawHooksList: unknown[] = Array.isArray(rawHooksSource)
    ? rawHooksSource
    : typeof rawHooksSource === "string" && rawHooksSource.trim().length > 0
      ? [rawHooksSource]
      : [];

  const rawScenesSource =
    parsed.scenes ?? parsed.script ?? parsed.storyboard ?? parsed.segments;
  const rawScenesList: unknown[] = Array.isArray(rawScenesSource)
    ? rawScenesSource
    : [];

  if (rawScenesList.length === 0) {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Respons JSON Gemini API tidak memiliki daftar scene (scenes/script).",
      retryable: true,
    });
  }

  const defaultHookSeconds =
    brief.durationSeconds >= 180
      ? brief.durationSeconds === 300
        ? 12
        : 10
      : Math.max(2, Math.min(5, Math.round(brief.durationSeconds * 0.15)));
  const parsedHooks: ScriptHookOption[] = [];

  for (let i = 0; i < rawHooksList.length && parsedHooks.length < 3; i += 1) {
    const item = rawHooksList[i];
    const nextIndex = parsedHooks.length + 1;
    const defaultAngle =
      DEFAULT_HOOK_ANGLES[parsedHooks.length] ?? `Alternatif ${nextIndex}`;

    if (typeof item === "string") {
      const text = item.trim();
      if (!text) {
        continue;
      }
      parsedHooks.push({
        id: `hook_${nextIndex}`,
        angle: defaultAngle,
        text,
        estimatedSeconds: defaultHookSeconds,
      });
      continue;
    }

    if (!isPlainRecord(item)) {
      continue;
    }

    const text = pickFirstString(item, [
      "text",
      "hook",
      "title",
      "content",
      "line",
      "copy",
      "option",
    ]);
    if (!text) {
      continue;
    }

    const angle =
      pickFirstString(item, ["angle", "type", "style", "label", "category"]) ||
      defaultAngle;
    const id = pickFirstString(item, ["id", "key"]) || `hook_${nextIndex}`;
    const estimatedSeconds = pickFirstDuration(
      item,
      ["estimatedSeconds", "durationSeconds", "duration", "seconds"],
      defaultHookSeconds,
    );

    parsedHooks.push({
      id,
      angle,
      text,
      estimatedSeconds,
    });
  }

  const normalizedHooks =
    parsedHooks.length < 3
      ? buildDeterministicFallbackHooks(brief, parsedHooks, defaultHookSeconds)
      : parsedHooks;

  const proportionalDuration = Math.max(
    1,
    Math.round(brief.durationSeconds / Math.max(1, rawScenesList.length)),
  );
  const rawScenes: ScriptScene[] = [];

  for (let i = 0; i < rawScenesList.length; i += 1) {
    const item = rawScenesList[i];
    const sceneNumber = rawScenes.length + 1;
    const defaultLabel =
      i === 0
        ? "Hook Pembuka"
        : i === rawScenesList.length - 1
          ? "CTA Penutup"
          : `Scene ${sceneNumber}`;

    if (typeof item === "string") {
      const text = item.trim();
      if (!text) {
        continue;
      }
      rawScenes.push({
        sceneNumber,
        label: defaultLabel,
        durationSeconds: proportionalDuration,
        narration: text,
        onScreenText: text.slice(0, 64),
        visualCue:
          brief.format === "text"
            ? `Tipografi teks layar kontras tinggi untuk ${defaultLabel}`
            : `Visual pendukung sinkron narasi untuk ${defaultLabel}`,
      });
      continue;
    }

    if (!isPlainRecord(item)) {
      continue;
    }

    const narrationRaw = pickFirstString(item, [
      "narration",
      "voiceover",
      "voiceoverText",
      "voiceOver",
      "text",
      "script",
      "audio",
      "dialogue",
      "copy",
    ]);
    const onScreenTextRaw = pickFirstString(item, [
      "onScreenText",
      "screenText",
      "caption",
      "overlayText",
      "textOverlay",
      "headline",
    ]);
    const visualCueRaw = pickFirstString(item, [
      "image_prompt",
      "imagePrompt",
      "visualCue",
      "visualDirection",
      "visual",
      "visualPrompt",
      "visual_prompt",
      "visuals",
      "shot",
      "broll",
      "description",
    ]);
    const visualConceptRaw = pickFirstString(item, [
      "visual_concept",
      "visualConcept",
    ]);
    const label =
      pickFirstString(item, ["label", "title", "name", "section", "stage"]) ||
      defaultLabel;

    if (!narrationRaw && !onScreenTextRaw && !visualCueRaw) {
      continue;
    }

    const rawNarration = narrationRaw || onScreenTextRaw || visualCueRaw;
    const narration = sanitizeNarration(rawNarration, label) || rawNarration;

    const rawOnScreen = onScreenTextRaw || label || narration.slice(0, 64);
    const onScreenText =
      sanitizeOnScreenText(rawOnScreen, label, 5) ||
      sanitizeAntiAiText(rawOnScreen).sanitized ||
      rawOnScreen;

    const visualCue =
      visualCueRaw ||
      buildConcreteVisualCue({
        narration,
        label,
        topic: brief.topic,
        contentPresetId: brief.contentPresetId,
        sceneIndex: i,
        totalScenes: rawScenesList.length,
      });
    const durationSeconds = pickFirstDuration(
      item,
      ["durationSeconds", "duration", "seconds", "length"],
      proportionalDuration,
    );

    const parsedVoiceEmotion = isValidVoiceEmotion(item.voiceEmotion)
      ? item.voiceEmotion
      : undefined;
    const rawMood = item.scene_mood ?? item.sceneMood ?? item.mood;
    const rawEnergy = item.energy_level ?? item.energyLevel ?? item.energy;
    const parsedMood = isValidSceneMood(rawMood) ? rawMood : undefined;
    const parsedEnergy = isValidEnergyLevel(rawEnergy) ? rawEnergy : undefined;
    const classifiedMood = classifySceneMood(
      {
        sceneNumber,
        label,
        narration,
        onScreenText,
        visualCue,
        voiceEmotion: parsedVoiceEmotion,
        ...(parsedMood ? { scene_mood: parsedMood } : {}),
        ...(parsedEnergy ? { energy_level: parsedEnergy } : {}),
      },
      i,
      rawScenesList.length,
      { tone: brief.tone },
    );
    const parsedVoiceDirection = normalizeVoiceDirection(
      pickFirstString(item, ["voiceDirection", "voiceActing", "delivery"]),
    );
    const parsedLayoutType = isValidSceneLayoutType(item.layoutType)
      ? item.layoutType
      : undefined;
    const parsedSfxTrigger = isValidFoleySfxType(item.sfxTrigger)
      ? item.sfxTrigger
      : undefined;
    const rawSlidePoints = item.slidePoints ?? item.points ?? item.bullets;
    const parsedSlidePoints = Array.isArray(rawSlidePoints)
      ? rawSlidePoints
          .filter(
            (pt): pt is string =>
              typeof pt === "string" && pt.trim().length > 0,
          )
          .map((pt) => pt.trim())
          .slice(0, 4)
      : undefined;

    rawScenes.push({
      sceneNumber,
      label,
      durationSeconds,
      narration,
      onScreenText,
      visualCue,
      scene_mood: classifiedMood.scene_mood,
      energy_level: classifiedMood.energy_level,
      ...(visualConceptRaw ? { visualConcept: visualConceptRaw } : {}),
      ...(parsedVoiceEmotion ? { voiceEmotion: parsedVoiceEmotion } : {}),
      ...(parsedVoiceDirection ? { voiceDirection: parsedVoiceDirection } : {}),
      ...(parsedLayoutType ? { layoutType: parsedLayoutType } : {}),
      ...(parsedSlidePoints && parsedSlidePoints.length > 0
        ? { slidePoints: parsedSlidePoints }
        : {}),
      ...(parsedSfxTrigger ? { sfxTrigger: parsedSfxTrigger } : {}),
    });
  }

  if (rawScenes.length === 0) {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Gemini API tidak mengembalikan scene naskah yang lengkap.",
      retryable: true,
    });
  }

  const scenes = normalizeSceneDurations(rawScenes, brief.durationSeconds);
  const totalDurationSeconds = scenes.reduce(
    (sum, scene) => sum + scene.durationSeconds,
    0,
  );

  return {
    hooks: normalizedHooks,
    scenes,
    totalDurationSeconds,
  };
}

function extractResponseText(payload: unknown): string {
  if (!isPlainRecord(payload) || !Array.isArray(payload.candidates)) {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Respons Gemini API tidak memuat kandidat teks.",
      retryable: true,
    });
  }

  const firstCandidate = payload.candidates[0];
  if (!isPlainRecord(firstCandidate) || !isPlainRecord(firstCandidate.content)) {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Kandidat respons Gemini API kosong.",
      retryable: true,
    });
  }

  const parts = firstCandidate.content.parts;
  if (!Array.isArray(parts)) {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Bagian teks respons Gemini API tidak ditemukan.",
      retryable: true,
    });
  }

  const validParts = parts.filter((part): part is Record<string, unknown> =>
    isPlainRecord(part),
  );
  // Abaikan bagian thought internal bila ada teks jawaban utama.
  const nonThoughtText = validParts
    .filter((part) => part.thought !== true)
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();

  const combinedText =
    nonThoughtText ||
    validParts
      .map((part) => (typeof part.text === "string" ? part.text : ""))
      .join("")
      .trim();

  if (!combinedText) {
    throw new GeminiClientError({
      code: "GEMINI_INVALID_RESPONSE",
      message: "Teks keluaran dari Gemini API kosong.",
      retryable: true,
    });
  }

  return combinedText;
}

const EXCLUDED_MODEL_PATTERNS =
  /(embedding|imagen|veo|tts|audio|robotics|computer-use|aqa|deep-research|image|bison|gecko|learnlm)/i;

function normalizeModelId(rawName: string): string {
  return rawName.trim().replace(/^models\//i, "");
}

function parseGeminiVersion(modelId: string): number {
  const match = modelId.match(/^gemini-(\d+(?:\.\d+)?)/i);
  if (!match) {
    return 0;
  }
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getModelFamilyTier(modelId: string): number {
  const lower = modelId.toLowerCase();
  if (lower.includes("flash-lite")) {
    return 0;
  }
  if (lower.includes("flash")) {
    return 1;
  }
  return 2;
}

function isPreviewOrExperimental(modelId: string): boolean {
  return /(preview|exp|experimental|beta)/i.test(modelId);
}

function compareGeminiModelPriority(a: string, b: string): number {
  const aPref = PREFERRED_GEMINI_MODELS.indexOf(a);
  const bPref = PREFERRED_GEMINI_MODELS.indexOf(b);
  if (aPref !== -1 || bPref !== -1) {
    if (aPref === -1) return 1;
    if (bPref === -1) return -1;
    return aPref - bPref;
  }

  const tierDiff = getModelFamilyTier(a) - getModelFamilyTier(b);
  if (tierDiff !== 0) {
    return tierDiff;
  }

  const versionDiff = parseGeminiVersion(b) - parseGeminiVersion(a);
  if (versionDiff !== 0) {
    return versionDiff;
  }

  const previewDiff =
    Number(isPreviewOrExperimental(a)) - Number(isPreviewOrExperimental(b));
  if (previewDiff !== 0) {
    return previewDiff;
  }

  if (a.length !== b.length) {
    return a.length - b.length;
  }

  return a.localeCompare(b);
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

export async function discoverAvailableGeminiModels(
  apiKey: string,
  options: DiscoverGeminiModelsOptions = {},
): Promise<readonly string[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new GeminiClientError({
      code: "GEMINI_API_KEY_MISSING",
      message: "Gemini API Key belum diatur.",
      retryable: false,
    });
  }

  if (!options.forceRefresh) {
    const cached = discoveredModelsCache.get(trimmedKey);
    if (cached && cached.length > 0) {
      return cached;
    }
  }

  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    throw new GeminiClientError({
      code: "GEMINI_FETCH_UNAVAILABLE",
      message: "Runtime tidak menyediakan API fetch untuk menghubungi Gemini.",
      retryable: false,
    });
  }

  const timeoutMs = options.timeoutMs ?? DISCOVERY_TIMEOUT_MS;
  const { controller, cleanup } = createTimedAbortController(
    timeoutMs,
    options.signal,
  );

  try {
    const response = await fetchImpl(GEMINI_API_BASE_URL, {
      method: "GET",
      headers: {
        "x-goog-api-key": trimmedKey,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      throw new GeminiClientError(
        mapHttpErrorToTaskError(response.status, errorBody, trimmedKey, "models"),
      );
    }

    const payload: unknown = await response.json().catch(() => {
      throw new GeminiClientError({
        code: "GEMINI_INVALID_RESPONSE",
        message: "Gagal membaca daftar model JSON dari Gemini API.",
        retryable: true,
      });
    });

    if (!isPlainRecord(payload) || !Array.isArray(payload.models)) {
      throw new GeminiClientError({
        code: "GEMINI_INVALID_RESPONSE",
        message: "Respons daftar model Gemini API tidak valid.",
        retryable: true,
      });
    }

    const discoveredSet = new Set<string>();
    for (const entry of payload.models) {
      if (!isPlainRecord(entry) || typeof entry.name !== "string") {
        continue;
      }
      const methods = entry.supportedGenerationMethods;
      const supportsGenerateContent =
        Array.isArray(methods) &&
        methods.some((method) => method === "generateContent");
      if (!supportsGenerateContent) {
        continue;
      }

      const modelId = normalizeModelId(entry.name);
      if (
        !modelId.toLowerCase().startsWith("gemini-") ||
        EXCLUDED_MODEL_PATTERNS.test(modelId)
      ) {
        continue;
      }

      discoveredSet.add(modelId);
    }

    const sortedModels = Array.from(discoveredSet).sort(compareGeminiModelPriority);
    if (sortedModels.length === 0) {
      throw new GeminiClientError({
        code: "GEMINI_NO_AVAILABLE_MODELS",
        message:
          "Tidak ditemukan model Gemini aktif yang mendukung generateContent untuk API key ini.",
        retryable: false,
      });
    }

    discoveredModelsCache.set(trimmedKey, sortedModels);
    return sortedModels;
  } catch (error) {
    if (error instanceof GeminiClientError) {
      throw error;
    }
    throw new GeminiClientError(toGeminiTaskError(error, trimmedKey));
  } finally {
    cleanup();
  }
}

async function requestScriptFromModel(
  model: string,
  brief: WorkerBriefInput,
  apiKey: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<GeminiScriptResult> {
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
            parts: [{ text: buildScriptPrompt(brief) }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.7,
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      throw new GeminiClientError(
        mapHttpErrorToTaskError(response.status, errorBody, apiKey, model),
      );
    }

    const payload: unknown = await response.json().catch(() => {
      throw new GeminiClientError({
        code: "GEMINI_INVALID_RESPONSE",
        message: `Gagal membaca payload JSON dari Gemini API (${model}).`,
        retryable: true,
      });
    });

    const rawText = extractResponseText(payload);
    const structured = parseStructuredScriptJson(rawText, brief);

    return {
      model,
      modelUsed: model,
      hooks: structured.hooks,
      scenes: structured.scenes,
      totalDurationSeconds: structured.totalDurationSeconds,
    };
  } catch (error) {
    if (error instanceof GeminiClientError) {
      throw error;
    }
    throw new GeminiClientError(toGeminiTaskError(error, apiKey));
  } finally {
    cleanup();
  }
}

function shouldFallbackModel(
  error: GeminiClientError,
  externalSignal?: AbortSignal,
): boolean {
  if (externalSignal?.aborted) {
    return false;
  }
  return (
    error.taskError.code === "GEMINI_TIMEOUT" ||
    error.taskError.code === "GEMINI_BAD_REQUEST" ||
    error.taskError.code === "GEMINI_SERVER_ERROR" ||
    error.taskError.code === "GEMINI_RATE_LIMIT" ||
    error.taskError.code === "GEMINI_INVALID_RESPONSE"
  );
}

export async function generateScriptWithGemini(
  brief: WorkerBriefInput,
  options: GenerateScriptWithGeminiOptions = {},
): Promise<GeminiScriptResult> {
  const apiKey = options.apiKey?.trim() || getGeminiApiKey(options.storage);
  if (!apiKey) {
    throw new GeminiClientError({
      code: "GEMINI_API_KEY_MISSING",
      message: "Gemini API Key belum diatur.",
      retryable: false,
    });
  }

  const fetchImpl = resolveSafeFetch(options.fetchImpl);
  if (!fetchImpl) {
    throw new GeminiClientError({
      code: "GEMINI_FETCH_UNAVAILABLE",
      message: "Runtime tidak menyediakan API fetch untuk menghubungi Gemini.",
      retryable: false,
    });
  }

  const timeoutMs =
    options.timeoutMs ??
    (brief.durationSeconds >= 180 ? LONG_FORM_TIMEOUT_MS : DEFAULT_TIMEOUT_MS);
  const explicitModel = options.model?.trim();

  let discoveredModels: readonly string[] = PREFERRED_GEMINI_MODELS;
  try {
    discoveredModels = await discoverAvailableGeminiModels(apiKey, {
      fetchImpl,
      signal: options.signal,
      timeoutMs: Math.min(timeoutMs, DISCOVERY_TIMEOUT_MS),
    });
  } catch (error) {
    const clientError =
      error instanceof GeminiClientError
        ? error
        : new GeminiClientError(toGeminiTaskError(error, apiKey));
    if (
      clientError.taskError.code === "GEMINI_API_KEY_MISSING" ||
      clientError.taskError.code === "GEMINI_INVALID_API_KEY" ||
      clientError.taskError.code === "GEMINI_FETCH_UNAVAILABLE" ||
      clientError.taskError.code === "GEMINI_NETWORK_ERROR" ||
      clientError.taskError.code === "GEMINI_TIMEOUT" ||
      options.signal?.aborted
    ) {
      throw clientError;
    }
    discoveredModels = PREFERRED_GEMINI_MODELS;
  }

  const candidateModels = (
    explicitModel
      ? [
          explicitModel,
          ...discoveredModels.filter((candidate) => candidate !== explicitModel),
        ]
      : [...discoveredModels]
  ).slice(0, MAX_FALLBACK_MODELS);

  let lastError: GeminiClientError | null = null;

  for (let index = 0; index < candidateModels.length; index += 1) {
    const model = candidateModels[index];
    try {
      return await requestScriptFromModel(
        model,
        brief,
        apiKey,
        fetchImpl,
        timeoutMs,
        options.signal,
      );
    } catch (error) {
      const clientError =
        error instanceof GeminiClientError
          ? error
          : new GeminiClientError(toGeminiTaskError(error, apiKey));
      lastError = clientError;

      const hasNextModel = index < candidateModels.length - 1;
      if (!hasNextModel || !shouldFallbackModel(clientError, options.signal)) {
        throw clientError;
      }
    }
  }

  throw (
    lastError ??
    new GeminiClientError({
      code: "GEMINI_UNKNOWN_ERROR",
      message: "Gagal menghasilkan naskah dari seluruh model Gemini yang dicoba.",
      retryable: true,
    })
  );
}
