import type { TaskError, WorkTask } from "../agent-types.ts";
import type {
  BgmPresetId,
  CinematicProductionConfig,
  FoleySfxType,
  SceneLayoutType,
} from "../cinematic-types.ts";
import {
  getSlangStylePreset,
  type SlangStyleId,
} from "../voice-style-presets.ts";
import {
  getContentPresetById,
  type ContentPresetId,
} from "../content-presets.ts";
import type { ElevenLabsModelId } from "../elevenlabs-client.ts";
import type { GeminiTtsVoiceName } from "../gemini-tts-client.ts";
import type { NeuralVoiceId } from "../neural-tts-client.ts";
import type { VoiceEmotion } from "../voice-emotion.ts";
import type { VoiceEngineId } from "../voice-engine-store.ts";
import type {
  ReferenceStyleDna,
  StudioProductionMode,
  VideoStyleCategoryId,
} from "../reference-style-dna.ts";
import type { ReferenceScriptCloneContext } from "../script-cloner-client.ts";
import type { SceneAnimationOverride } from "./animator.worker.ts";
import {
  classifySceneMood,
  type EnergyLevel,
  type SceneMood,
} from "../mood-director.ts";
import {
  sanitizeNarration,
  sanitizeOnScreenText,
} from "../anti-ai-rules.ts";
import {
  generateScriptWithGemini,
  getGeminiApiKey,
  toGeminiTaskError,
  type GenerateScriptWithGeminiOptions,
} from "../gemini-client.ts";
import {
  generateScriptWithActiveLlm,
  getActiveLlmProvider,
  getMultiLlmStatusSnapshot,
  toMultiLlmTaskError,
  type LlmProviderId,
} from "../multi-llm-client.ts";

export type WorkerBriefDuration = 15 | 30 | 45 | 60 | 180 | 300;

export type WorkerBriefTone =
  | "edukatif"
  | "santai"
  | "profesional"
  | "energik"
  | "storytelling";

export type WorkerBriefFormat = "voice" | "text";

export interface WorkerBriefInput {
  topic: string;
  durationSeconds: WorkerBriefDuration;
  tone: WorkerBriefTone;
  format: WorkerBriefFormat;
  contentPresetId?: ContentPresetId;
  videoStyleCategory?: VideoStyleCategoryId;
  productionMode?: StudioProductionMode;
  aspectRatio?: VideoAspectRatio;
  referenceStyleDna?: ReferenceStyleDna;
  referenceScriptContext?: ReferenceScriptCloneContext;
  slangStyleId?: SlangStyleId;
  bgmPreset?: BgmPresetId;
  autoPilot?: boolean;
  llmProvider?: LlmProviderId;
}

export interface ScriptHookOption {
  id: string;
  angle: string;
  text: string;
  estimatedSeconds: number;
}

export type SceneMediaKind = "video" | "image" | "gradient";
export type SceneMediaSource =
  | "pexels"
  | "pixabay"
  | "upload"
  | "ai_generated"
  | "google_flow"
  | "gradient";
export type VideoAspectRatio = "9:16" | "16:9";

export interface SceneVisualMedia {
  kind: SceneMediaKind;
  source: SceneMediaSource;
  /** Sub-kategori visual untuk membedakan Ilustrasi Pixabay vs Foto/Video B-Roll */
  mediaSubType?: "video" | "photo" | "illustration";
  url?: string;
  previewImageUrl?: string;
  orientation?: "portrait" | "landscape";
  photographer?: string;
  pexelsUrl?: string;
  pixabayUrl?: string;
  query?: string;
  /** Potongan narasi/arahan singkat yang digambarkan panel ini (multi-panel AI/Pixabay) */
  beatCaption?: string;
  fileName?: string;
  gradientPresetId?: string;
  aiStyle?: string;
  aiModel?: string;
  /** Exact prompt Bahasa Inggris yang dikirim ke provider AI (Pollinations/Cloudflare/HF/Gemini/AI Horde) */
  aiPrompt?: string;
  /** Seed yang dipakai saat generate gambar AI */
  aiSeed?: number;
}

export interface WorkspaceMediaConfig {
  aspectRatio: VideoAspectRatio;
  ttsRate: number;
  ttsVoiceURI?: string;
  ttsEnabled: boolean;
  showSubtitles: boolean;
  voiceEngine?: VoiceEngineId;
  geminiVoiceName?: GeminiTtsVoiceName;
  neuralVoiceId?: NeuralVoiceId;
  elevenLabsVoiceId?: string;
  elevenLabsModelId?: ElevenLabsModelId;
  cinematic?: CinematicProductionConfig;
}

export interface ScriptScene {
  sceneNumber: number;
  label: string;
  durationSeconds: number;
  narration: string;
  onScreenText: string;
  visualCue: string;
  /** Ringkasan metafora visual konkret hasil LLM Scene Director */
  visualConcept?: string;
  /** Prompt ilustrasi tervalidasi & tersanitasi (opsional, melengkapi visualCue) */
  imagePrompt?: string;
  media?: SceneVisualMedia;
  /** Urutan panel visual (multi-shot gambar AI / ilustrasi Pixabay) yang berganti otomatis mengikuti progres narasi scene */
  mediaSequence?: readonly SceneVisualMedia[];
  voiceEmotion?: VoiceEmotion;
  voiceDirection?: string;
  /** Klasifikasi mood/tema kontekstual scene untuk Context-Aware Mood Director */
  scene_mood?: SceneMood;
  /** Tingkat energi narasi scene (low | medium | high) untuk Pacing Engine */
  energy_level?: EnergyLevel;
  animation?: SceneAnimationOverride;
  layoutType?: SceneLayoutType;
  slidePoints?: readonly string[];
  sfxTrigger?: FoleySfxType;
}

export interface ActiveSceneMediaResolution {
  media: SceneVisualMedia | undefined;
  beatIndex: number;
  beatCount: number;
  beatProgress: number;
  nextMedia?: SceneVisualMedia;
}

/**
 * Menentukan panel visual aktif di dalam sebuah scene berdasarkan progres narasi (0..1).
 * Jika scene memiliki `mediaSequence` (mis. 2-4 panel gambar AI / ilustrasi Pixabay),
 * visual otomatis berganti secara proporsional agar video jauh lebih dinamis & tidak statis.
 */
export function resolveActiveSceneMedia(
  scene: Pick<ScriptScene, "media" | "mediaSequence"> | undefined,
  sceneProgress: number,
): ActiveSceneMediaResolution {
  if (!scene) {
    return { media: undefined, beatIndex: 0, beatCount: 0, beatProgress: 0 };
  }
  const list =
    scene.mediaSequence && scene.mediaSequence.length > 0
      ? scene.mediaSequence
      : scene.media
        ? [scene.media]
        : [];
  if (list.length === 0) {
    return { media: undefined, beatIndex: 0, beatCount: 0, beatProgress: 0 };
  }
  if (list.length === 1) {
    return {
      media: list[0],
      beatIndex: 0,
      beatCount: 1,
      beatProgress: Math.max(0, Math.min(1, sceneProgress)),
    };
  }
  const clamped = Math.max(0, Math.min(0.9999, sceneProgress));
  const scaled = clamped * list.length;
  const beatIndex = Math.min(list.length - 1, Math.floor(scaled));
  const beatProgress = Math.max(0, Math.min(1, scaled - beatIndex));
  return {
    media: list[beatIndex],
    beatIndex,
    beatCount: list.length,
    beatProgress,
    ...(beatIndex + 1 < list.length ? { nextMedia: list[beatIndex + 1] } : {}),
  };
}

export type ScriptArtifactMode = "AI" | "DEMO";

export interface ScriptDraftArtifact {
  mode: ScriptArtifactMode;
  model?: string;
  modelUsed?: string;
  projectId: string;
  topic: string;
  durationSeconds: WorkerBriefDuration;
  tone: WorkerBriefTone;
  format: WorkerBriefFormat;
  contentPresetId?: ContentPresetId;
  hooks: readonly ScriptHookOption[];
  selectedHookId: string;
  scenes: readonly ScriptScene[];
  totalDurationSeconds: number;
  approved: boolean;
  outputRef: string;
}

export interface ScriptwriterWorkerInput {
  task: WorkTask;
  brief: WorkerBriefInput;
  isApproved: boolean;
  existingScript?: ScriptDraftArtifact;
  geminiOptions?: GenerateScriptWithGeminiOptions;
  /** Harus eksplisit `true` untuk fixture uji offline; pipeline produksi dilarang fallback diam-diam ke DEMO. */
  allowDemoFallback?: boolean;
}

export interface ScriptwriterWorkerResult {
  nextStatus: "waiting_user" | "completed" | "failed";
  stepLabel: string;
  outputRef?: string;
  outputMessage?: string;
  transitionMessage: string;
  artifact?: ScriptDraftArtifact;
  error?: TaskError;
}

// TODO: connect to Albet AI Studio v5.0 (ai/director-client.ts)
export interface ScriptwriterV5Adapter {
  generateScript(
    input: ScriptwriterWorkerInput,
  ): ScriptDraftArtifact | Promise<ScriptDraftArtifact>;
}

interface SceneBlueprint {
  label: string;
  durationSeconds: number;
  buildNarration: (topic: string, tonePrefix: string, hookText: string) => string;
  buildOnScreenText: (topic: string, index: number) => string;
  visualCue: string;
}

// Hanya dipakai fixture DEMO offline (opt-in `allowDemoFallback`); pembuka lisan natural tanpa titik dua/label.
const TONE_PREFIX: Record<WorkerBriefTone, string> = {
  edukatif: "Coba perhatikan,",
  santai: "Jujur aja,",
  profesional: "Faktanya,",
  energik: "Dengar baik-baik,",
  storytelling: "Bayangkan ini,",
};

const TONE_LABELS: Record<WorkerBriefTone, string> = {
  edukatif: "Edukatif",
  santai: "Santai",
  profesional: "Profesional",
  energik: "Energik",
  storytelling: "Storytelling",
};

const SCENE_BLUEPRINTS_BY_DURATION: Record<
  WorkerBriefDuration,
  readonly SceneBlueprint[]
> = {
  15: [
    {
      label: "Hook Pembuka",
      durationSeconds: 3,
      buildNarration: (_topic, _tonePrefix, hookText) => hookText,
      buildOnScreenText: (topic) => topic,
      visualCue: "person looking surprised screen",
    },
    {
      label: "Inti Solusi",
      durationSeconds: 8,
      buildNarration: (topic, tonePrefix) =>
        `${tonePrefix} pegang satu langkah paling menentukan saat menghadapi ${topic} agar hasilnya langsung terasa.`,
      buildOnScreenText: (topic) => `Kunci Utama ${topic}`,
      visualCue: "hands writing notebook desk",
    },
    {
      label: "CTA Penutup",
      durationSeconds: 4,
      buildNarration: (topic) =>
        `Simpan catatan ${topic} ini dan mulai praktikkan satu langkah pertamanya hari ini.`,
      buildOnScreenText: () => "Simpan & Terapkan Sekarang",
      visualCue: "person smiling pointing camera",
    },
  ],
  30: [
    {
      label: "Hook Pembuka",
      durationSeconds: 4,
      buildNarration: (_topic, _tonePrefix, hookText) => hookText,
      buildOnScreenText: (topic) => topic,
      visualCue: "person thinking desk lamp",
    },
    {
      label: "Masalah & Konteks",
      durationSeconds: 8,
      buildNarration: (topic, tonePrefix) =>
        `${tonePrefix} jebakan terbesar dalam ${topic} muncul saat orang terburu-buru tanpa memahami polanya lebih dulu.`,
      buildOnScreenText: () => "Jebakan yang Sering Terjadi",
      visualCue: "tired person working laptop",
    },
    {
      label: "Langkah Inti",
      durationSeconds: 13,
      buildNarration: (topic) =>
        `Pecah ${topic} jadi tiga tahap konkret: kenali pemicunya, latih respons singkat, lalu ukur perubahan tiap minggu.`,
      buildOnScreenText: (topic) => `3 Tahap ${topic}`,
      visualCue: "student writing checklist notebook",
    },
    {
      label: "CTA Penutup",
      durationSeconds: 5,
      buildNarration: (topic) =>
        `Menurutmu bagian mana dari ${topic} yang paling menantang untuk dicoba hari ini?`,
      buildOnScreenText: () => "Mulai Langkah Pertama",
      visualCue: "person typing laptop smiling",
    },
  ],
  45: [
    {
      label: "Hook Pembuka",
      durationSeconds: 5,
      buildNarration: (_topic, _tonePrefix, hookText) => hookText,
      buildOnScreenText: (topic) => topic,
      visualCue: "person looking camera serious",
    },
    {
      label: "Konteks Masalah",
      durationSeconds: 9,
      buildNarration: (topic, tonePrefix) =>
        `${tonePrefix} tantangan terbesar dalam ${topic} adalah menjaga konsistensi hasil tanpa membuang waktu.`,
      buildOnScreenText: () => "Mengapa Banyak yang Terhambat?",
      visualCue: "stressed person facing tangled clutter on wooden desk",
    },
    {
      label: "Poin Utama 1",
      durationSeconds: 12,
      buildNarration: (topic) =>
        `Langkah pertama untuk ${topic}: tetapkan metrik keberhasilan yang jelas sejak awal.`,
      buildOnScreenText: (_topic, idx) => `Bagian ${idx}: Tetapkan Target Jelas`,
      visualCue: "focused creator highlighting glowing target milestone on desk notebook",
    },
    {
      label: "Poin Utama 2",
      durationSeconds: 13,
      buildNarration: (topic) =>
        `Langkah kedua untuk ${topic}: bangun template berulang agar kualitas eksekusi selalu stabil.`,
      buildOnScreenText: (_topic, idx) => `Bagian ${idx}: Sistemasi Eksekusi`,
      visualCue: "organized creator arranging clean numbered steps at sunlit wooden desk",
    },
    {
      label: "CTA Penutup",
      durationSeconds: 6,
      buildNarration: (topic) =>
        `Simpan ringkasan ${topic} ini dan tulis topik berikutnya yang ingin Anda bedah.`,
      buildOnScreenText: () => "Simpan & Komentar Topik Berikutnya",
      visualCue: "confident creator smiling warmly beside bright sunlit window",
    },
  ],
  60: [
    {
      label: "Hook Pembuka",
      durationSeconds: 5,
      buildNarration: (_topic, _tonePrefix, hookText) => hookText,
      buildOnScreenText: (topic) => topic,
      visualCue: "person looking camera dramatic",
    },
    {
      label: "Konteks Masalah",
      durationSeconds: 10,
      buildNarration: (topic, tonePrefix) =>
        `${tonePrefix} memahami akar masalah pada ${topic} akan menghemat separuh waktu produksi Anda.`,
      buildOnScreenText: () => "Akar Masalah yang Sering Terlewat",
      visualCue: "person reviewing messy desk notes",
    },
    {
      label: "Poin Utama 1",
      durationSeconds: 13,
      buildNarration: (topic) =>
        `Pilar pertama ${topic}: susun kerangka brief yang spesifik agar arah eksekusi tidak melebar.`,
      buildOnScreenText: () => "Pilar 1: Brief Spesifik",
      visualCue: "focused person writing structured plan in open notebook under warm desk lamp",
    },
    {
      label: "Poin Utama 2",
      durationSeconds: 13,
      buildNarration: (topic) =>
        `Pilar kedua ${topic}: pecah eksekusi ke segmen berdurasi pasti supaya ritme tetap terjaga.`,
      buildOnScreenText: () => "Pilar 2: Ritme Segmen Terukur",
      visualCue: "organized creator checking classic wall clock and desk calendar calmly",
    },
    {
      label: "Contoh & Bukti Singkat",
      durationSeconds: 12,
      buildNarration: (topic) =>
        `Dengan pola ini, tim dapat memvalidasi kualitas ${topic} sebelum dipublikasikan tanpa revisi berulang.`,
      buildOnScreenText: () => "Validasi Sebelum Publikasi",
      visualCue: "relieved creator admiring finished results on glowing laptop screen",
    },
    {
      label: "CTA Penutup",
      durationSeconds: 7,
      buildNarration: (topic) =>
        `Terapkan kerangka ${topic} ini di proyek Anda berikutnya dan ikuti untuk panduan lanjutan.`,
      buildOnScreenText: () => "Terapkan Sekarang · Albet AI Studio",
      visualCue: "determined creator stepping forward toward sunlit doorway with optimism",
    },
  ],
  180: [
    {
      label: "Hook Pembuka",
      durationSeconds: 10,
      buildNarration: (_topic, _tonePrefix, hookText) => hookText,
      buildOnScreenText: (topic) => topic,
      visualCue: "creator speaking microphone studio",
    },
    {
      label: "Intro & Peta Pembahasan",
      durationSeconds: 15,
      buildNarration: (topic, tonePrefix) =>
        `${tonePrefix} dalam 3 menit ke depan kita akan membedah ${topic} secara bertahap mulai dari akar masalah, kerangka kerja, sampai contoh penerapannya.`,
      buildOnScreenText: () => "Peta Pembahasan: 5 Bab Praktis",
      visualCue: "creator opening clean roadmap notebook on sunlit wooden studio desk",
    },
    {
      label: "Bab 1: Akar Masalah & Konteks",
      durationSeconds: 20,
      buildNarration: (topic) =>
        `Sebelum masuk ke teknik, pahami dulu mengapa banyak orang tersendat saat menjalankan ${topic}: arah brief kabur, urutan kerja acak, dan minim evaluasi terukur.`,
      buildOnScreenText: () => "Bab 1 · Akar Masalah Utama",
      visualCue: "person organizing cluttered workspace calmly",
    },
    {
      label: "Bab 2: Kerangka Strategi Utama",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Kunci keberhasilan ${topic} ada pada pemetaan tujuan yang spesifik. Tentukan audiens utama, pesan inti, serta indikator keberhasilan sebelum produksi dimulai.`,
      buildOnScreenText: () => "Bab 2 · Kerangka Strategi Inti",
      visualCue: "confident strategist pointing toward three glowing symbolic pillars on studio desk",
    },
    {
      label: "Bab 3: Langkah Praktis Bagian 1",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Masuk ke eksekusi tahap awal untuk ${topic}: pecah topik besar menjadi segmen pendek yang fokus pada satu ide per bagian agar penonton mudah mengikuti.`,
      buildOnScreenText: () => "Bab 3 · Pecah Topik ke Segmen",
      visualCue: "creator sketching plan on wooden desk",
    },
    {
      label: "Bab 4: Langkah Praktis Bagian 2",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Tahap berikutnya dalam ${topic} adalah menjaga ritme visual dan narasi. Setiap perpindahan bab perlu transisi jelas agar retensi penonton YouTube tetap tinggi.`,
      buildOnScreenText: () => "Bab 4 · Jaga Ritme & Transisi",
      visualCue: "focused creator editing glowing video timeline monitor in cozy studio",
    },
    {
      label: "Bab 5: Studi Kasus & Contoh Nyata",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Mari lihat penerapan nyata ${topic}: ketika struktur ini dipakai secara konsisten, tim produksi memangkas waktu revisi dan menghasilkan kualitas yang stabil.`,
      buildOnScreenText: () => "Bab 5 · Studi Kasus Penerapan",
      visualCue: "happy creator celebrating rising upward progress on clean desk monitor",
    },
    {
      label: "Bab 6: Kesalahan Umum & Checklist",
      durationSeconds: 20,
      buildNarration: (topic) =>
        `Hindari kesalahan klasik pada ${topic} seperti intro terlalu bertele-tele atau melompati pengecekan kualitas. Pastikan durasi, teks layar, dan audio sinkron.`,
      buildOnScreenText: () => "Checklist Evaluasi Sebelum Rilis",
      visualCue: "careful creator reviewing final green checklist notebook before launch",
    },
    {
      label: "Ringkasan & CTA Penutup",
      durationSeconds: 15,
      buildNarration: (topic) =>
        `Itulah peta lengkap 3 menit tentang ${topic}. Simpan video ini buat referensi, dan tulis bagian mana yang paling ingin kamu coba dulu di komentar!`,
      buildOnScreenText: () => "Simpan & Diskusi Komentar",
      visualCue: "creator smiling confidently at desk",
    },
  ],
  300: [
    {
      label: "Hook Pembuka",
      durationSeconds: 12,
      buildNarration: (_topic, _tonePrefix, hookText) => hookText,
      buildOnScreenText: (topic) => topic,
      visualCue: "creator speaking microphone studio",
    },
    {
      label: "Intro & Gambaran Besar",
      durationSeconds: 18,
      buildNarration: (topic, tonePrefix) =>
        `${tonePrefix} dalam panduan lengkap 5 menit ini kita akan membahas ${topic} dari fondasi sampai rencana aksi 7 hari yang siap langsung Anda terapkan.`,
      buildOnScreenText: () => "Panduan Lengkap 5 Menit · 9 Bab",
      visualCue: "creator spreading open structured master plan across bright wooden desk",
    },
    {
      label: "Bab 1: Konteks & Urgensi Topik",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Mengapa ${topic} menjadi faktor penentu hari ini? Karena perubahan ritme audiens menuntut eksekusi yang rapi, konsisten, dan relevan sejak detik pertama.`,
      buildOnScreenText: () => "Bab 1 · Mengapa Ini Krusial",
      visualCue: "curious analyst observing glowing upward trend beam in dramatic studio light",
    },
    {
      label: "Bab 2: Akar Hambatan yang Sering Terjadi",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Sebagian besar kegagalan dalam ${topic} muncul karena langsung melompat ke eksekusi tanpa validasi konsep dan struktur segmen yang jelas.`,
      buildOnScreenText: () => "Bab 2 · 3 Hambatan Terbesar",
      visualCue: "focused person looking at wall clock",
    },
    {
      label: "Bab 3: Pilar Pertama — Fondasi & Riset",
      durationSeconds: 30,
      buildNarration: (topic) =>
        `Pilar pertama ${topic} adalah fondasi brief dan riset audiens. Kumpulkan pertanyaan nyata audiens lalu rangkum menjadi satu janji nilai yang kuat.`,
      buildOnScreenText: () => "Bab 3 · Pilar 1: Fondasi Brief",
      visualCue: "focused strategist sketching clear goal outline in crisp desk journal",
    },
    {
      label: "Bab 4: Pilar Kedua — Sistem & Alur Kerja",
      durationSeconds: 30,
      buildNarration: (topic) =>
        `Pilar kedua ${topic} adalah membangun alur kerja modular. Pisahkan tahap ideasi, penulisan naskah, penyusunan visual, dan peninjauan agar tidak saling menghambat.`,
      buildOnScreenText: () => "Bab 4 · Pilar 2: Alur Modular",
      visualCue: "organized team workspace with tidy modular desks and sunlit windows",
    },
    {
      label: "Bab 5: Pilar Ketiga — Optimasi & Retensi",
      durationSeconds: 30,
      buildNarration: (topic) =>
        `Pilar ketiga ${topic} berfokus pada retensi penonton. Sisipkan pemantik rasa ingin tahu di setiap transisi bab serta visual pendukung yang berganti ritmis.`,
      buildOnScreenText: () => "Bab 5 · Pilar 3: Strategi Retensi",
      visualCue: "captivated viewer watching glowing studio screen with wide-eyed curiosity",
    },
    {
      label: "Bab 6: Demonstrasi & Alur Eksekusi",
      durationSeconds: 30,
      buildNarration: (topic) =>
        `Sekarang mari kita simulasikan langkah demi langkah ${topic}: mulai dari memilih 1 dari 3 alternatif hook, menyusun storyboard per scene, hingga sinkronisasi durasi.`,
      buildOnScreenText: () => "Bab 6 · Simulasi Eksekusi Nyata",
      visualCue: "creator reviewing notebook at sunny desk",
    },
    {
      label: "Bab 7: Studi Kasus & Analisis Hasil",
      durationSeconds: 30,
      buildNarration: (topic) =>
        `Pada studi kasus penerapan ${topic}, pendekatan terstruktur membantu menjaga konsistensi jadwal rilis sekaligus menurunkan tingkat revisi mendadak.`,
      buildOnScreenText: () => "Bab 7 · Analisis Studi Kasus",
      visualCue: "creator comparing glowing positive breakthrough result on studio desk",
    },
    {
      label: "Bab 8: Kesalahan Fatal & Cara Menghindari",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Ada tiga jebakan umum di ${topic}: terlalu banyak pesan dalam satu scene, tidak ada visual anchor, dan melewatkan pemeriksaan QC akhir.`,
      buildOnScreenText: () => "Bab 8 · Hindari 3 Jebakan Ini",
      visualCue: "alert person spotting glowing red warning obstacle and stepping onto safe lit path",
    },
    {
      label: "Bab 9: Rencana Aksi 7 Hari & Checklist",
      durationSeconds: 25,
      buildNarration: (topic) =>
        `Untuk langsung mempraktikkan ${topic}, mulai hari ini dengan membuat satu brief lengkap, kunci hook terbaik besok, dan lakukan evaluasi hasil di akhir minggu.`,
      buildOnScreenText: () => "Bab 9 · Rencana Aksi 7 Hari",
      visualCue: "motivated creator marking daily progress on sunny wall calendar at morning desk",
    },
    {
      label: "Ringkasan Utama & CTA Penutup",
      durationSeconds: 20,
      buildNarration: (topic) =>
        `Tiga hal yang wajib kamu pegang soal ${topic}: mulai dari brief tajam, jaga struktur bab, dan cek QC sebelum rilis. Menurut kamu, langkah mana yang paling menantang? Tulis di komentar!`,
      buildOnScreenText: () => "3 Kunci · Tulis Pendapatmu",
      visualCue: "smiling creator stepping toward bright window",
    },
  ],
};

function slugifyTopic(topic: string): string {
  const slug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return slug || "produksi";
}

export function getExpectedSceneCount(durationSeconds: WorkerBriefDuration): number {
  return SCENE_BLUEPRINTS_BY_DURATION[durationSeconds].length;
}

interface ConcreteVisualMatcher {
  pattern: RegExp;
  cues: readonly [string, string, string];
}

const CONCRETE_VISUAL_MATCHERS: readonly ConcreteVisualMatcher[] = [
  {
    pattern: /\b(horor|misteri|seram|teror|ketukan|pintu|lorong|hantu|bayangan|kamar kos|saksi|mencekam)\b/i,
    cues: ["dark hallway door", "shadow under door", "flashlight foggy night"],
  },
  {
    pattern: /\b(dongeng|fabel|kancil|pelangi|jembatan|peri|hutan|petualangan|pesan moral|tokoh kecil)\b/i,
    cues: ["deer forest nature", "wooden bridge forest", "colorful rainbow sky"],
  },
  {
    pattern: /\b(menabung|tabungan|celengan|uang|gaji|dompet|koin|hemat|utang|cicilan|keuangan|investasi|saham|omzet|cuan|budget|bisnis|jualan)\b/i,
    cues: ["counting coins wallet", "piggy bank coins", "person calculator desk"],
  },
  {
    pattern: /\b(tidur|begadang|kasur|ngantuk|scroll|ponsel|hp|notifikasi|layar|sosmed|jam 2|jam 3)\b/i,
    cues: ["person scrolling phone", "sleepy person bed", "putting phone desk"],
  },
  {
    pattern: /\b(masak|dapur|mie|kopi|kafe|makan|kuliner|gas habis|kompor)\b/i,
    cues: ["cooking noodles pot", "pouring coffee cup", "person cooking kitchen"],
  },
  {
    pattern: /\b(sejarah|biografi|cetak|mesin uap|peradaban|peta|klasik|kuno|warisan|arsip|tokoh)\b/i,
    cues: ["vintage map library", "ancient stone architecture", "old books candle"],
  },
  {
    pattern: /\b(sains|ilmiah|laboratorium|mikroskop|planet|bintang|angkasa|luar angkasa|reaksi|kimia|fisika|hujan|langit)\b/i,
    cues: ["science lab microscope", "earth space stars", "pouring water glass"],
  },
  {
    pattern: /\b(olahraga|lari|gym|sehat|jantung|workout|pagi)\b/i,
    cues: ["runner morning sunrise", "athlete workout gym", "healthy food table"],
  },
  {
    pattern: /\b(otak|fokus|belajar|sekolah|kuliah|buku|baca|membaca|catatan|menulis|tugas|deadline|menunda)\b/i,
    cues: ["student reading book", "writing notebook desk", "person thinking desk"],
  },
  {
    pattern: /\b(ai|teknologi|laptop|komputer|coding|kode|server|robot|otomasi|aplikasi|website|vpn|privasi|hacker|gadget|tablet|review|berita)\b/i,
    cues: ["person typing laptop", "coding computer screen", "hands holding smartphone"],
  },
  {
    pattern: /\b(kamera|video|edit|editing|mikrofon|suara|audio|youtube|tiktok|kreator|konten|storyboard|thumbnail|studio)\b/i,
    cues: ["filmmaker camera studio", "person speaking microphone", "editing video monitor"],
  },
  {
    pattern: /\b(komedi|lucu|absurd|kos|kamar|panik|plot twist|kacau|ngakak)\b/i,
    cues: ["surprised person bedroom", "laughing friends couch", "person holding phone"],
  },
];

const FALLBACK_CONCRETE_CUES: readonly string[] = [
  "person typing laptop",
  "writing notebook desk",
  "person holding coffee",
  "team talking office",
  "smiling person desk",
];

const STICKMAN_CONCRETE_CUES: readonly string[] = [
  "stickman checking phone",
  "stickman writing whiteboard",
  "stickman thinking desk",
  "stickman holding lightbulb",
  "stickman thumbsup idea",
];

/**
 * Menghasilkan 2-3 kata benda/aksi visual konkret dalam Bahasa Inggris yang cocok dengan narasi scene
 * untuk pencarian B-Roll (Pixabay/Pexels) dan prompt ilustrasi AI — bebas kata abstrak.
 */
export function buildConcreteVisualCue(input: {
  narration: string;
  label?: string;
  topic?: string;
  contentPresetId?: ContentPresetId;
  sceneIndex?: number;
  totalScenes?: number;
}): string {
  const idx = Math.max(0, input.sceneIndex ?? 0);
  const isLast =
    typeof input.totalScenes === "number" &&
    input.totalScenes > 1 &&
    idx === input.totalScenes - 1;

  if (input.contentPresetId === "stickman_ai") {
    const combined = `${input.narration} ${input.topic ?? ""}`.toLowerCase();
    if (/\b(tidur|begadang|ngantuk|kasur|scroll|ponsel|hp)\b/.test(combined)) {
      return isLast
        ? "stickman holding lightbulb"
        : idx === 0
          ? "stickman scrolling phone"
          : "stickman sleepy bed";
    }
    if (/\b(uang|menabung|celengan|gaji|koin|dompet|hemat)\b/.test(combined)) {
      return isLast
        ? "stickman piggy bank"
        : idx === 0
          ? "stickman empty wallet"
          : "stickman counting coins";
    }
    if (isLast) {
      return "stickman holding lightbulb";
    }
    return STICKMAN_CONCRETE_CUES[idx % STICKMAN_CONCRETE_CUES.length];
  }

  // Prioritaskan kecocokan konkret pada narasi scene ini dulu, lalu topik utama sebagai konteks cadangan.
  const narrationLower = input.narration.toLowerCase();
  const topicLower = (input.topic ?? "").toLowerCase();

  for (const matcher of CONCRETE_VISUAL_MATCHERS) {
    if (matcher.pattern.test(narrationLower)) {
      return matcher.cues[idx % matcher.cues.length];
    }
  }

  for (const matcher of CONCRETE_VISUAL_MATCHERS) {
    if (matcher.pattern.test(topicLower)) {
      return matcher.cues[idx % matcher.cues.length];
    }
  }

  if (isLast) {
    return "smiling person writing";
  }

  return FALLBACK_CONCRETE_CUES[idx % FALLBACK_CONCRETE_CUES.length];
}

export function formatBriefDurationLabel(durationSeconds: number): string {
  if (durationSeconds >= 180 && durationSeconds % 60 === 0) {
    return `${durationSeconds / 60} menit`;
  }
  return `${durationSeconds} detik`;
}

export function buildHookAlternatives(
  brief: WorkerBriefInput,
): readonly ScriptHookOption[] {
  const hookSeconds = SCENE_BLUEPRINTS_BY_DURATION[brief.durationSeconds][0].durationSeconds;
  const topic = brief.topic.trim();
  const durationPhrase = formatBriefDurationLabel(brief.durationSeconds);
  const preset = getContentPresetById(brief.contentPresetId);

  if (preset?.id === "stickman_ai") {
    return [
      {
        id: "hook_1_pertanyaan",
        angle: "Situasi stickman relatable",
        text: `Pernah nggak kamu ngalamin momen absurd soal ${topic} persis kayak stickman ini?`,
        estimatedSeconds: hookSeconds,
      },
      {
        id: "hook_2_kontras",
        angle: "Kontras logika vs kebiasaan",
        text: `Otak kita bilang berhenti, tapi tangan tetap lanjut soal ${topic}—kenapa bisa gitu?`,
        estimatedSeconds: hookSeconds,
      },
      {
        id: "hook_3_manfaat",
        angle: "Analogi stickman cepat",
        text: `Lihat ilustrasi stickman ${durationPhrase} ini biar paham trik simpel menghadapi ${topic}.`,
        estimatedSeconds: hookSeconds,
      },
    ];
  }

  if (preset?.id === "horor_misteri") {
    return [
      {
        id: "hook_1_pertanyaan",
        angle: "Open loop misteri",
        text: `Malam itu hening... lalu satu suara ganjil memulai misteri ${topic}...`,
        estimatedSeconds: hookSeconds,
      },
      {
        id: "hook_2_kontras",
        angle: "Peringatan tegang",
        text: `Kalau kamu mendengar suara aneh soal ${topic} lewat tengah malam, jangan langsung buka pintu...`,
        estimatedSeconds: hookSeconds,
      },
      {
        id: "hook_3_manfaat",
        angle: "Fakta janggal",
        text: `Ada satu detail kecil di balik ${topic} yang bikin semua saksi memilih bungkam.`,
        estimatedSeconds: hookSeconds,
      },
    ];
  }

  if (preset?.id === "bedah_kasus" || preset?.id === "sejarah_biografi") {
    return [
      {
        id: "hook_1_pertanyaan",
        angle: "Fakta mengejutkan",
        text: `Di balik ${topic}, ada satu keputusan krusial yang mengubah segalanya.`,
        estimatedSeconds: hookSeconds,
      },
      {
        id: "hook_2_kontras",
        angle: "Kontras data",
        text: `Banyak yang melihat hasil akhirnya saja, padahal akar cerita ${topic} justru dimulai dari sini.`,
        estimatedSeconds: hookSeconds,
      },
      {
        id: "hook_3_manfaat",
        angle: "Pelajaran strategis",
        text: `Kita bedah pola nyata di balik ${topic} dalam ${durationPhrase} agar pelajarannya bisa langsung kamu pakai.`,
        estimatedSeconds: hookSeconds,
      },
    ];
  }

  if (preset?.id === "fakta_sains" || preset?.id === "animasi_edukasi") {
    return [
      {
        id: "hook_1_pertanyaan",
        angle: "Pertanyaan pemicu penasaran",
        text: `Pernah kepikiran nggak, apa yang sebenarnya terjadi di balik ${topic}?`,
        estimatedSeconds: hookSeconds,
      },
      {
        id: "hook_2_kontras",
        angle: "Mitos vs Fakta",
        text: `Kebanyakan orang salah paham soal ${topic}—ternyata cara kerjanya jauh lebih unik!`,
        estimatedSeconds: hookSeconds,
      },
      {
        id: "hook_3_manfaat",
        angle: "Analogi cepat",
        text: `Dalam ${durationPhrase}, analogi sederhana ini bakal bikin ${topic} langsung masuk akal.`,
        estimatedSeconds: hookSeconds,
      },
    ];
  }

  if (preset?.id === "motivasi_filosofi") {
    return [
      {
        id: "hook_1_pertanyaan",
        angle: "Refleksi tajam",
        text: `Bukan kamu yang kurang mampu soal ${topic}... mungkin cuma sistem harianmu yang keliru.`,
        estimatedSeconds: hookSeconds,
      },
      {
        id: "hook_2_kontras",
        angle: "Tamparan halus",
        text: `Semakin lama kamu menunggu mood datang untuk ${topic}, semakin jauh hasilnya menjauh.`,
        estimatedSeconds: hookSeconds,
      },
      {
        id: "hook_3_manfaat",
        angle: "Pergeseran pola pikir",
        text: `Coba ubah satu sudut pandang kecil ini tentang ${topic}, dan lihat bedanya minggu ini.`,
        estimatedSeconds: hookSeconds,
      },
    ];
  }

  if (brief.slangStyleId && brief.slangStyleId !== "formal_netral") {
    const slang = getSlangStylePreset(brief.slangStyleId);
    if (slang.id === "tongkrongan_cerdas") {
      return [
        {
          id: "hook_1_pertanyaan",
          angle: "Tongkrongan Cerdas · Open Loop",
          text: `Bentar, tahan dulu... jujur aja, pernah nggak sih kamu ngerasa udah maksimal soal ${topic}, tapi hasilnya tetep gitu-gitu aja?`,
          estimatedSeconds: hookSeconds,
        },
        {
          id: "hook_2_kontras",
          angle: "Tongkrongan Cerdas · Biang Kerok",
          text: `Plot twist-nya, biang kerok masalah ${topic} sering bukan di niat kamu—tapi di satu detail sepele yang jarang disadari.`,
          estimatedSeconds: hookSeconds,
        },
        {
          id: "hook_3_manfaat",
          angle: "Tongkrongan Cerdas · Simpel Ngena",
          text: `Dalam ${durationPhrase}, kita bedah ${topic} pakai cara yang simpel tapi ngena biar langsung bisa kamu praktikkan.`,
          estimatedSeconds: hookSeconds,
        },
      ];
    }
    if (slang.id === "sarkas_halus") {
      return [
        {
          id: "hook_1_pertanyaan",
          angle: "Sarkas Halus · Tampar Lembut",
          text: `Ngaku deh... kemarin baru janji mau benerin ${topic}, ujung-ujungnya balik lagi ke pola lama. Klasik banget, kan?`,
          estimatedSeconds: hookSeconds,
        },
        {
          id: "hook_2_kontras",
          angle: "Sarkas Halus · Jebakan Klasik",
          text: `Katanya pengen hasil beda di ${topic}, tapi cara mainnya masih sama persis—fix, ini jebakan yang bikin auto nyesel.`,
          estimatedSeconds: hookSeconds,
        },
        {
          id: "hook_3_manfaat",
          angle: "Sarkas Halus · Realita Nyata",
          text: `Realitanya nggak seindah teori: dalam ${durationPhrase} kita bongkar kesalahan ${topic} biar kamu nggak ikut boncos.`,
          estimatedSeconds: hookSeconds,
        },
      ];
    }
    if (slang.id === "storyteller_malam") {
      return [
        {
          id: "hook_1_pertanyaan",
          angle: "Storyteller Malam · Penasaran",
          text: `Bayangin deh... satu hal sepele soal ${topic} ternyata diam-diam ngubah cara banyak orang melangkah. Usut punya usut, ceritanya begini...`,
          estimatedSeconds: hookSeconds,
        },
        {
          id: "hook_2_kontras",
          angle: "Storyteller Malam · Plot Twist",
          text: `Eh, tunggu dulu... di balik ${topic} yang kelihatannya biasa aja, ada satu bagian yang bikin banyak orang nggak nyangka.`,
          estimatedSeconds: hookSeconds,
        },
        {
          id: "hook_3_manfaat",
          angle: "Storyteller Malam · Bedah Alur",
          text: `Dalam ${durationPhrase}, kita ikutin pelan-pelan alur di balik ${topic} supaya kamu dapat intinya tanpa ribet.`,
          estimatedSeconds: hookSeconds,
        },
      ];
    }
    if (slang.id === "bestie_analogi") {
      return [
        {
          id: "hook_1_pertanyaan",
          angle: "Bestie Analogi · Receh Ngena",
          text: `Gampangnya gini: ngadepin ${topic} tanpa pola itu ibarat HP kebuka 40 tab sekaligus—belum mulai, udah auto nge-lag!`,
          estimatedSeconds: hookSeconds,
        },
        {
          id: "hook_2_kontras",
          angle: "Bestie Analogi · Jangan Salah Kaprah",
          text: `Jangan salah kaprah dulu soal ${topic}—cara yang kelihatan ribet ternyata bisa dibikin enteng banget.`,
          estimatedSeconds: hookSeconds,
        },
        {
          id: "hook_3_manfaat",
          angle: "Bestie Analogi · Gas Praktik",
          text: `Dalam ${durationPhrase}, kita ubah ${topic} jadi langkah simpel biar kamu bisa langsung gas praktik hari ini!`,
          estimatedSeconds: hookSeconds,
        },
      ];
    }
  }

  return [
    {
      id: "hook_1_pertanyaan",
      angle: "Pertanyaan langsung",
      text: `Pernah sadar kenapa banyak orang tersandung di bagian paling sepele soal ${topic}?`,
      estimatedSeconds: hookSeconds,
    },
    {
      id: "hook_2_kontras",
      angle: "Kontras masalah",
      text: `Sebelum lanjut soal ${topic}, cek dulu satu kebiasaan kecil yang diam-diam menentukan hasilnya.`,
      estimatedSeconds: hookSeconds,
    },
    {
      id: "hook_3_manfaat",
      angle: "Janji hasil cepat",
      text: `Dalam ${durationPhrase}, kita bedah detail paling penting dari ${topic} dengan bahasa ${TONE_LABELS[brief.tone].toLowerCase()}.`,
      estimatedSeconds: hookSeconds,
    },
  ];
}

function buildOutputRef(
  mode: ScriptArtifactMode,
  projectId: string,
  slug: string,
  isApproved: boolean,
): string {
  const scheme = mode === "AI" ? "ai" : "demo";
  return isApproved
    ? `${scheme}://script/${projectId}/${slug}-approved.md`
    : `${scheme}://script/${projectId}/${slug}-draft.md`;
}

function compactOnScreenHook(text: string, maxWords = 5): string {
  const words = text
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  if (words.length <= maxWords) {
    return words.join(" ");
  }
  return `${words.slice(0, maxWords).join(" ")}...`;
}

function buildDeterministicDemoResult(
  input: ScriptwriterWorkerInput,
): ScriptwriterWorkerResult {
  const { task, brief, isApproved } = input;
  const slug = slugifyTopic(brief.topic);
  const outputRef = buildOutputRef("DEMO", task.projectId, slug, isApproved);

  const hooks = buildHookAlternatives(brief);
  const primaryHook = hooks[0];
  const blueprints = SCENE_BLUEPRINTS_BY_DURATION[brief.durationSeconds];
  const tonePrefix = TONE_PREFIX[brief.tone];
  const preset = getContentPresetById(brief.contentPresetId);

  const scenes: ScriptScene[] = blueprints.map((blueprint, index) => {
    const presetStageLabel = preset
      ? preset.storyStructure[
          Math.min(
            preset.storyStructure.length - 1,
            Math.floor((index / Math.max(1, blueprints.length)) * preset.storyStructure.length),
          )
        ]
      : undefined;
    let presetEmotion = preset
      ? preset.voiceEmotions[index % preset.voiceEmotions.length]
      : undefined;
    const isFirst = index === 0;
    const isLast = index === blueprints.length - 1;
    const baseNarration = blueprint.buildNarration(
      brief.topic.trim(),
      tonePrefix,
      primaryHook.text,
    );
    const topicClean = brief.topic.trim();
    const isShort15 = brief.durationSeconds <= 15;
    const shortTopic = topicClean.split(/\s+/).slice(0, 4).join(" ");
    let narration = baseNarration;
    let onScreenText = compactOnScreenHook(
      blueprint.buildOnScreenText(shortTopic, index + 1),
      6,
    );
    let slidePoints: readonly string[] | undefined;

    if (preset) {
      if (preset.id === "stickman_ai") {
        narration = isShort15
          ? isFirst
            ? `Pernah nggak kamu kejebak situasi ${shortTopic} kayak gini?`
            : isLast
              ? `Cukup ubah satu kebiasaan kecil ini! Kamu tim mana di komentar?`
              : `Masalahnya, otak kita suka cari jalan pintas—eh malah bikin ${shortTopic} makin ribet!`
          : isFirst
            ? `Pernah nggak kamu ngalamin momen absurd soal ${topicClean} persis kayak karakter stickman ini?`
            : isLast
              ? `Ternyata kuncinya simpel banget: ubah satu pemicu kecil sebelum mulai. Kamu paling sering kejebak di bagian mana? Tulis di komentar!`
              : index === 1
                ? `Masalahnya, awalnya niat cuma sebentar—eh situasi ${topicClean} malah bikin otak panik dan muter di tempat!`
                : `Bayangkan otak kita kayak stickman yang rebutan tombol fokus dan tombol rebahan saat menghadapi ${topicClean}.`;
        onScreenText = compactOnScreenHook(
          isFirst
            ? `Kenapa ${shortTopic}?`
            : isLast
              ? "Trik Simpel · Komentar Yuk!"
              : `${presetStageLabel ?? blueprint.label}`,
          5,
        );
        if (!isFirst && !isLast) {
          slidePoints = [
            "Pemicu kebiasaan otomatis",
            "Reaksi spontan di kepala",
            "Trik 10 detik memutus pola",
          ];
        }
      } else if (preset.id === "dongeng_anak") {
        narration = isShort15
          ? isFirst
            ? `Pagi itu, rahasia kecil soal ${shortTopic} pun dimulai!`
            : isLast
              ? `Ternyata keberanian jadi kuncinya! Pelajaran apa yang kamu suka?`
              : `Namun itu baru awalnya... tokoh kecil melangkah menghadapi ${shortTopic} tanpa takut.`
          : isFirst
            ? `Suatu pagi yang cerah, rahasia kecil tentang ${topicClean} baru saja dimulai...`
            : isLast
              ? `Ternyata kejujuran dan berani menolong adalah jawabannya. Menurutmu, bagian mana yang paling seru?`
              : `Namun itu baru awalnya... dengan berani, tokoh kecil itu menghadapi ${topicClean} tanpa menyerah.`;
        onScreenText = compactOnScreenHook(
          isFirst
            ? /^(kisah|dongeng)\b/i.test(shortTopic)
              ? shortTopic
              : `Kisah ${shortTopic}`
            : isLast
              ? "Pesan Moral & Akhir Bahagia"
              : `${presetStageLabel ?? blueprint.label}`,
          5,
        );
      } else if (preset.id === "horor_misteri") {
        narration = isShort15
          ? isFirst
            ? `Jangan abaikan suara di balik ${shortTopic}...`
            : isLast
              ? `Sampai pagi, siapa pelakunya? Pernah mengalami hal serupa?`
              : `Namun itu baru awalnya... langkah pelan makin mendekati pintu.`
          : isFirst
            ? `Malam itu hening... lalu satu suara ganjil memulai misteri ${topicClean}...`
            : isLast
              ? `Sampai pagi tiba, misteri ${topicClean} belum terjawab. Menurutmu, apa yang sebenarnya mengetuk?`
              : `Namun itu baru awalnya... suara langkah pelan mendekat, membuat suasana ${topicClean} makin mencekam...`;
        onScreenText = compactOnScreenHook(
          isFirst
            ? /^misteri\b/i.test(shortTopic)
              ? shortTopic
              : `Misteri ${shortTopic}`
            : isLast
              ? "Siapa di Balik Pintu?"
              : `${presetStageLabel ?? blueprint.label}`,
          5,
        );
      } else if (preset.id === "komedi_storytime") {
        narration = isShort15
          ? isFirst
            ? `Serius, kamu nggak bakal percaya kejadian ${shortTopic} ini!`
            : isLast
              ? `Plot twist-nya? Cuma hal sepele! Pernah ngalamin juga?`
              : `Masalahnya, awalnya santai—eh malah makin kacau!`
          : isFirst
            ? `Serius deh, kamu nggak bakal percaya kejadian absurd soal ${topicClean} ini!`
            : isLast
              ? `Plot twist-nya? Ternyata ${topicClean} cuma gara-gara hal sepele! Kamu pernah mengalami hal begini?`
              : `Masalahnya, awalnya kelihatan santai—eh situasi ${topicClean} tiba-tiba makin kacau!`;
        onScreenText = compactOnScreenHook(
          isFirst
            ? `Kejadian Absurd ${shortTopic}`
            : isLast
              ? "Plot Twist Tak Terduga!"
              : `${presetStageLabel ?? blueprint.label}`,
          5,
        );
      } else if (preset.id === "listicle") {
        const num = String(index).padStart(2, "0");
        narration = isFirst
          ? `Ini dia daftar paling ampuh tentang ${topicClean} yang wajib langsung kamu tahu!`
          : isLast
            ? `Simpan daftar ${topicClean} ini biar nggak lupa, dan tulis nomor favoritmu di komentar!`
            : `Poin ${num}: Terapkan strategi inti ${topicClean} secara ringkas dan konsisten tiap hari.`;
        onScreenText = isFirst
          ? `TOP POIN: ${topicClean}`
          : isLast
            ? "Simpan & Praktikkan!"
            : `${num} · ${presetStageLabel ?? blueprint.label}`;
        if (!isFirst && !isLast) {
          slidePoints = [
            `Poin ${num}: Fokus langkah utama`,
            "Eksekusi cepat 2 menit",
            "Hasil langsung terasa",
          ];
        }
      } else if (preset.id === "tutorial_howto") {
        narration = isFirst
          ? `Dalam panduan ini kamu akan lihat hasil akhir ${topicClean} dan cara membuatnya langkah demi langkah.`
          : isLast
            ? `Selesai! Kamu sudah menguasai ${topicClean}. Pastikan simpan panduan ini untuk referensi praktik.`
            : `Langkah ${index}: Pastikan kamu mengikuti urutan ${presetStageLabel ?? blueprint.label} pada ${topicClean} dengan teliti.`;
        onScreenText = isFirst
          ? `Tutorial: ${topicClean}`
          : isLast
            ? "Hasil Akhir & Tips Ekstra"
            : `Langkah ${index}: ${presetStageLabel ?? blueprint.label}`;
        if (!isFirst && !isLast) {
          slidePoints = [
            `Langkah ${index}.1: Siapkan bahan & setting`,
            `Langkah ${index}.2: Jalankan konfigurasi inti`,
            `Langkah ${index}.3: Cek hasil sebelum lanjut`,
          ];
        }
      } else if (preset.id === "review_komparasi") {
        narration = isFirst
          ? `Bingung pilih mana soal ${topicClean}? Mari kita bedah jujur kelebihan dan kekurangannya!`
          : isLast
            ? `Vonis akhirnya: pilih opsi yang paling pas dengan kebutuhan dan budget harianmu untuk ${topicClean}.`
            : `${presetStageLabel ?? blueprint.label}: Perhatikan perbandingan langsung performa, efisiensi, dan nilai guna pada ${topicClean}.`;
        if (!isFirst && !isLast) {
          slidePoints = [
            "✓ Kelebihan: Praktis & hemat biaya",
            "✕ Kekurangan: Cek kebutuhan spesifik",
            "★ Skor Nilai: Unggul di kelasnya",
          ];
        }
      } else if (preset.id === "berita_tech") {
        narration = isFirst
          ? `Breaking Tech Update! Ada perkembangan besar soal ${topicClean} yang langsung berdampak ke kreator.`
          : isLast
            ? `Menurut kamu, apakah tren ${topicClean} ini akan membantu kerja kita? Tulis pendapatmu di komentar!`
            : `${presetStageLabel ?? blueprint.label}: Fakta terbaru menunjukkan perubahan cepat di ekosistem ${topicClean}.`;
        onScreenText = isFirst
          ? `BREAKING: ${topicClean}`
          : `${presetStageLabel ?? blueprint.label}`;
      } else if (preset.id === "animasi_edukasi") {
        narration = isFirst
          ? `Pernah kepikiran nggak, apa yang sebenarnya terjadi di balik ${topicClean}?`
          : isLast
            ? `Sekarang polanya jelas: ${topicClean} bekerja lewat sebab-akibat sederhana. Menurutmu, topik sains apa lagi yang seru dibedah?`
            : `Bayangkan begini—di tahap ${presetStageLabel ?? blueprint.label}, ${topicClean} bekerja persis seperti mesin yang punya pemicu utamanya.`;
        onScreenText = compactOnScreenHook(
          isFirst
            ? `Kenapa ${shortTopic}?`
            : isLast
              ? "Kesimpulan & Diskusi"
              : `${presetStageLabel ?? blueprint.label}`,
          5,
        );
        if (!isFirst && !isLast) {
          slidePoints = [
            `Konsep: ${presetStageLabel ?? blueprint.label}`,
            "Analogi harian yang konkret",
            "Dampak langsung yang sering terlewat",
          ];
        }
      } else if (preset.id === "bedah_kasus") {
        narration = isFirst
          ? `Di balik ${topicClean}, ada satu keputusan penting yang sering luput dari perhatian.`
          : isLast
            ? `Pelajaran utamanya jelas: strategi kecil yang konsisten selalu menang. Kalau kamu di posisi mereka, langkah apa yang kamu ambil?`
            : `Namun di balik itu, data ${presetStageLabel ?? blueprint.label} pada ${topicClean} menunjukkan akar masalah yang jauh lebih dalam.`;
        onScreenText = compactOnScreenHook(
          isFirst
            ? `Bedah Kasus ${shortTopic}`
            : isLast
              ? "Pelajaran Strategis Utama"
              : `${presetStageLabel ?? blueprint.label}`,
          5,
        );
        if (!isFirst && !isLast) {
          slidePoints = [
            "Fakta & konteks pemicu",
            "Titik balik keputusan kunci",
            "Pelajaran praktis untuk diterapkan",
          ];
        }
      } else if (preset.id === "sejarah_biografi") {
        narration = isFirst
          ? `Satu momen tak terduga dalam ${topicClean} mengubah arah sejarah selamanya...`
          : isLast
            ? `Warisan dari ${topicClean} masih terasa sampai hari ini. Tokoh atau peristiwa sejarah mana lagi yang ingin kamu dengar?`
            : `Kembali ke fase ${presetStageLabel ?? blueprint.label}, tantangan besar justru menempa arah perjalanan ${topicClean}.`;
        onScreenText = compactOnScreenHook(
          isFirst
            ? `Sejarah ${shortTopic}`
            : isLast
              ? "Warisan Sepanjang Masa"
              : `${presetStageLabel ?? blueprint.label}`,
          5,
        );
      } else if (preset.id === "fakta_sains") {
        narration = isFirst
          ? `Terdengar mustahil, tapi ada fakta sains unik di balik ${topicClean}!`
          : isLast
            ? `Keren banget kan mekanismenya? Tulis di komentar fakta sains lain yang bikin kamu penasaran!`
            : `Namun itu baru awalnya—secara ilmiah di bagian ${presetStageLabel ?? blueprint.label}, ${topicClean} memicu reaksi menakjubkan.`;
        onScreenText = compactOnScreenHook(
          isFirst
            ? `Fakta Unik ${shortTopic}`
            : isLast
              ? "Fakta yang Bikin Mikir!"
              : `${presetStageLabel ?? blueprint.label}`,
          5,
        );
        if (!isFirst && !isLast) {
          slidePoints = [
            "Mekanisme ilmiah ringkas",
            "Analogi visual cepat paham",
            "Bukti di kehidupan sehari-hari",
          ];
        }
      } else if (preset.id === "motivasi_filosofi") {
        narration = isFirst
          ? `Bukan kamu yang kurang mampu soal ${topicClean}... mungkin cuma caramu memulainya yang terlalu rumit.`
          : isLast
            ? `Mulai dari satu langkah kecil hari ini, bukan menunggu sempurna. Kebiasaan kecil apa yang mau kamu kunci hari ini?`
            : `Berhenti sejenak... di titik ${presetStageLabel ?? blueprint.label}, kejernihan muncul saat kamu menyederhanakan ${topicClean}.`;
        onScreenText = compactOnScreenHook(
          isFirst
            ? `Ubah Pola ${shortTopic}`
            : isLast
              ? "Mulai Satu Langkah Hari Ini"
              : `${presetStageLabel ?? blueprint.label}`,
          5,
        );
      } else if (preset.id === "paper_cutout_explainer") {
        const gegaraScenes: Array<{
          narration: string;
          onScreenText: string;
          voiceDirection: string;
          emotion: "curious" | "conversational" | "empathetic" | "authoritative";
          slidePoints?: string[];
        }> = [
          {
            narration: `Kenapa begitu kita berhadapan dengan ${topicClean.toLowerCase()}, pikiran kita sering langsung buyar dan lupa mau ngapain?`,
            onScreenText: `${shortTopic.toUpperCase()}...`,
            voiceDirection: "Santai penasaran, nada naik lembut di akhir pertanyaan",
            emotion: "curious",
          },
          {
            narration: `Ternyata... salah satu biang kerok utamanya adalah batas perpindahan fokus di otak kita sendiri.`,
            onScreenText: "BIANG KEROKNYA",
            voiceDirection: "Tenang hangat, beri jeda dramatis setelah kata ternyata",
            emotion: "conversational",
          },
          {
            narration: `Buat otak, pindah konteks soal ${shortTopic.toLowerCase()} itu kayak ganti bab. Pikiran di ruangan sebelumnya langsung dianggap selesai.`,
            onScreenText: "PINDAH = GANTI BAB",
            voiceDirection: "Santai mengalir seperti menjelaskan ke teman dekat",
            emotion: "conversational",
          },
          {
            narration: `Ini pernah diuji dalam studi psikologi. Kelompok yang berpindah batas ruangan jauh lebih sering lupa dibanding yang tetap di satu konteks.`,
            onScreenText: "BUKTI PENELITIAN",
            voiceDirection: "Tenang meyakinkan, tekan kata perbandingan lebih sering lupa",
            emotion: "conversational",
            slidePoints: ["Lewat batas konteks: lebih sering lupa", "Satu konteks tetap: memori utuh"],
          },
          {
            narration: `Tapi pemicu itu doang nggak cukup. Efeknya paling kerasa pas kepalamu lagi penuh mikirin banyak hal sekaligus.`,
            onScreenText: "KEPALA LAGI PENUH",
            voiceDirection: "Hangat empatik, tempo pelan dan tenang",
            emotion: "empathetic",
          },
          {
            narration: `Jadi sebelum mulai melangkah, ucapin pelan-pelan tujuanmu sekali saja biar niatnya ikut kebawa sampai selesai.`,
            onScreenText: "UCAPIN PELAN DULU",
            voiceDirection: "Lembut ramah dengan jeda singkat di solusi praktis",
            emotion: "conversational",
          },
          {
            narration: `Kamu lebih sering yang mana? Tim langsung lupa di tempat, atau tim ragu udah beres apa belum? Tulis di komentar.`,
            onScreenText: "KAMU TIM YANG MANA?",
            voiceDirection: "Santai interaktif, naik sedikit saat menyebut dua pilihan",
            emotion: "curious",
          },
        ];
        const picked = isFirst
          ? gegaraScenes[0]
          : isLast
            ? gegaraScenes[gegaraScenes.length - 1]
            : gegaraScenes[Math.min(gegaraScenes.length - 2, index)];
        narration = picked.narration;
        onScreenText = compactOnScreenHook(picked.onScreenText, 5);
        if (picked.slidePoints) {
          slidePoints = picked.slidePoints;
        }
        presetEmotion = picked.emotion;
      } else if (preset.id === "stickman_lowpoly_story") {
        const stickmanScenes: Array<{
          narration: string;
          onScreenText: string;
          emotion: "curious" | "enthusiastic" | "conversational" | "authoritative";
        }> = [
          {
            narration: `Hampir semua orang di sini nggak bisa lepas dari ${topicClean.toLowerCase()}. Tapi ratusan tahun lalu, ternyata ceritanya beda total!`,
            onScreenText: `${shortTopic}`,
            emotion: "curious",
          },
          {
            narration: `Serius, hal yang kita kira sudah ada sejak dulu itu ternyata bukan berasal dari sini. Asalnya jauh dari seberang samudra.`,
            onScreenText: "SERIUS, BUKAN ASLI SINI",
            emotion: "enthusiastic",
          },
          {
            narration: `Awalnya para penjelajah nemu versi aslinya secara nggak sengaja, lalu membawanya berlayar keliling dunia sampai akhirnya mendarat di Nusantara.`,
            onScreenText: "BERLAYAR KELILING DUNIA",
            emotion: "conversational",
          },
          {
            narration: `Terus, sebelum itu datang, nenek moyang kita dulu pakai cara apa buat menggantikannya?`,
            onScreenText: "SEBELUM ITU PAKAI APA?",
            emotion: "curious",
          },
          {
            narration: `Ternyata mereka punya racikan lokal sendiri yang unik dan sudah dipakai turun-temurun jauh sebelum versi modern dikenal.`,
            onScreenText: "RACIKAN GENERASI PERTAMA",
            emotion: "enthusiastic",
          },
          {
            narration: `Begitu versi baru ini masuk, daya tariknya langsung meledak, gampang diolah, dan seketika merebut perhatian semua orang.`,
            onScreenText: "LANGSUNG MEREBUT NAMA",
            emotion: "enthusiastic",
          },
          {
            narration: `Jadi yang benar-benar asli dari kita bukan cuma bahannya, tapi cara kita meraciknya. Dan itu... bukan cerita biasa.`,
            onScreenText: "BUKAN CERITA BIASA",
            emotion: "authoritative",
          },
        ];
        const picked = isFirst
          ? stickmanScenes[0]
          : isLast
            ? stickmanScenes[stickmanScenes.length - 1]
            : stickmanScenes[Math.min(stickmanScenes.length - 2, index)];
        narration = picked.narration;
        onScreenText = compactOnScreenHook(picked.onScreenText, 5);
        presetEmotion = picked.emotion;
      } else if (preset.id === "iklan_ugc") {
        narration = isFirst
          ? `Jujur, dulu aku juga sering kesel banget gara-gara masalah ${topicClean}...`
          : isLast
            ? `Beneran ngebantu banget! Cobain sekarang solusi ${topicClean} ini sebelum kelewatan!`
            : `${presetStageLabel ?? blueprint.label}: Sejak nemu cara praktis ${topicClean}, kerjaan jadi jauh lebih cepat dan ringan!`;
        onScreenText = compactOnScreenHook(
          isFirst
            ? `Solusi Praktis ${shortTopic}`
            : isLast
              ? "Cobain Sekarang Sebelum Telat!"
              : `${presetStageLabel ?? blueprint.label}`,
          5,
        );
      } else if (!isFirst && !isLast && presetStageLabel) {
        narration = baseNarration;
        if (preset.preferredLayout === "infographic_slide") {
          slidePoints = [
            "Konsep inti yang langsung relevan",
            "Analogi harian yang mudah dipahami",
            "Dampak nyata saat langsung diterapkan",
          ];
        }
      }
    }

    const resolvedPresetLayout = preset
      ? preset.id === "paper_cutout_explainer" || preset.id === "stickman_lowpoly_story"
        ? "fullscreen"
        : isFirst
          ? "fullscreen"
          : isLast
            ? preset.preferredLayout === "fullscreen"
              ? "notes_callout"
              : "fullscreen"
            : preset.preferredLayout === "fullscreen" && index % 2 === 1
              ? "notes_callout"
              : preset.preferredLayout
      : undefined;

    const customPresetVoiceDirection =
      preset?.id === "paper_cutout_explainer"
        ? isFirst
          ? "Santai penasaran, nada naik lembut di akhir pertanyaan"
          : isLast
            ? "Santai interaktif dan ramah, tekankan dua pilihan komentar"
            : "Tenang hangat seperti obrolan cerdas, beri jeda halus sebelum kata kunci"
        : preset?.id === "stickman_lowpoly_story"
          ? isFirst
            ? "Cerita akrab penuh rasa ingin tahu, penekanan punchy di twist"
            : isLast
              ? "Mantap berkesan dengan jeda dramatis sebelum punchline penutup"
              : "Storytelling lincah ekspresif dan ramah seperti bercerita ke teman"
          : preset
            ? `${preset.shortLabel}: ${preset.languageStyle}`
            : undefined;

    const sceneLabel =
      presetStageLabel && !isFirst && !isLast ? presetStageLabel : blueprint.label;
    const cleanedNarration = sanitizeNarration(narration, sceneLabel) || narration;
    const cleanedOnScreenText =
      sanitizeOnScreenText(onScreenText, sceneLabel, 5) ||
      compactOnScreenHook(onScreenText, 5);
    const concreteVisualCue = buildConcreteVisualCue({
      narration,
      label: presetStageLabel && !isFirst && !isLast ? presetStageLabel : blueprint.label,
      topic: topicClean,
      contentPresetId: preset?.id,
      sceneIndex: index,
      totalScenes: blueprints.length,
    });
    const moodMeta = classifySceneMood(
      {
        sceneNumber: index + 1,
        label: sceneLabel,
        narration: cleanedNarration,
        onScreenText: cleanedOnScreenText,
        visualCue: concreteVisualCue,
        voiceEmotion: preset ? presetEmotion : undefined,
      },
      index,
      blueprints.length,
      { tone: brief.tone },
    );

    return {
      sceneNumber: index + 1,
      label: sceneLabel,
      durationSeconds: blueprint.durationSeconds,
      narration: cleanedNarration,
      onScreenText: cleanedOnScreenText,
      visualCue: concreteVisualCue,
      scene_mood: moodMeta.scene_mood,
      energy_level: moodMeta.energy_level,
      ...(preset
        ? {
            voiceEmotion: presetEmotion,
            voiceDirection:
              customPresetVoiceDirection ?? `${preset.shortLabel}: ${preset.languageStyle}`,
            layoutType: resolvedPresetLayout,
            sfxTrigger: isFirst
              ? preset.id === "berita_tech"
                ? "news_sting"
                : preset.id === "horor_misteri" || preset.id === "motivasi_filosofi"
                  ? "sub_drop"
                  : "whoosh"
              : isLast
                ? preset.id === "komedi_storytime"
                  ? "tape_stop"
                  : "sparkle_chime"
                : preset.defaultSfx,
            ...(slidePoints ? { slidePoints } : {}),
            media: {
              kind: "gradient" as const,
              source: "gradient" as const,
              gradientPresetId: preset.gradientPresetId,
            },
          }
        : {}),
    };
  });

  const totalDurationSeconds = scenes.reduce(
    (total, scene) => total + scene.durationSeconds,
    0,
  );

  const artifact: ScriptDraftArtifact = {
    mode: "DEMO",
    projectId: task.projectId,
    topic: brief.topic.trim(),
    durationSeconds: brief.durationSeconds,
    tone: brief.tone,
    format: brief.format,
    ...(preset ? { contentPresetId: preset.id } : {}),
    hooks,
    selectedHookId: primaryHook.id,
    scenes,
    totalDurationSeconds,
    approved: isApproved,
    outputRef,
  };

  if (!isApproved) {
    return {
      nextStatus: "waiting_user",
      stepLabel: `DEMO: 3 alternatif hook & draf ${scenes.length} scene siap ditinjau CEO`,
      outputRef,
      outputMessage: `DEMO: Scriptwriter menghasilkan 3 alternatif hook dan ${scenes.length} scene (${totalDurationSeconds}d, gaya ${TONE_LABELS[brief.tone]}).`,
      transitionMessage:
        "DEMO: Draf 3 alternatif hook & naskah scene siap. Menunggu persetujuan CEO sebelum lanjut ke editing.",
      artifact,
    };
  }

  return {
    nextStatus: "completed",
    stepLabel: `DEMO: Hook & ${scenes.length} scene naskah final disetujui CEO`,
    outputRef,
    outputMessage: `DEMO: Naskah final (${hooks.length} alternatif hook, ${scenes.length} scene, ${totalDurationSeconds}d) terkunci.`,
    transitionMessage:
      "DEMO: Scriptwriter mengunci naskah final yang telah disetujui CEO.",
    artifact,
  };
}

export async function runScriptwriterWorker(
  input: ScriptwriterWorkerInput,
): Promise<ScriptwriterWorkerResult> {
  const { task, brief, isApproved, existingScript, geminiOptions } = input;
  const slug = slugifyTopic(brief.topic);

  if (isApproved && existingScript) {
    const modePrefix = existingScript.mode;
    const outputRef = buildOutputRef(
      existingScript.mode,
      task.projectId,
      slug,
      true,
    );
    const approvedArtifact: ScriptDraftArtifact = {
      ...existingScript,
      // Naskah lama/hasil edit tetap disaring ulang sebelum dikunci agar label struktur tidak bocor ke video.
      scenes: existingScript.scenes.map((scene) => ({
        ...scene,
        narration: sanitizeNarration(scene.narration, scene.label) || scene.narration,
        onScreenText:
          sanitizeOnScreenText(scene.onScreenText, scene.label, 5) || scene.onScreenText,
      })),
      approved: true,
      outputRef,
    };

    return {
      nextStatus: "completed",
      stepLabel: `${modePrefix}: Hook & ${approvedArtifact.scenes.length} scene naskah final disetujui CEO`,
      outputRef,
      outputMessage: `${modePrefix}: Naskah final (${approvedArtifact.hooks.length} alternatif hook, ${approvedArtifact.scenes.length} scene, ${approvedArtifact.totalDurationSeconds}d) terkunci setelah persetujuan CEO.`,
      transitionMessage: `${modePrefix}: Scriptwriter mengunci 3 alternatif hook dan naskah final yang disetujui CEO.`,
      artifact: approvedArtifact,
    };
  }

  const explicitGeminiKey = geminiOptions?.apiKey?.trim();
  const requestedProvider: LlmProviderId =
    brief.llmProvider ??
    (explicitGeminiKey ? "gemini" : getActiveLlmProvider(geminiOptions?.storage));
  const llmStatus = getMultiLlmStatusSnapshot(geminiOptions?.storage);
  const resolvedGeminiKey =
    explicitGeminiKey || getGeminiApiKey(geminiOptions?.storage);

  const canUseSelectedProvider =
    requestedProvider === "claude"
      ? llmStatus.hasClaudeKey
      : requestedProvider === "openai_compatible"
        ? llmStatus.hasOpenAiCompatKey
        : Boolean(resolvedGeminiKey);

  const effectiveProvider: LlmProviderId | null = canUseSelectedProvider
    ? requestedProvider
    : resolvedGeminiKey
      ? "gemini"
      : llmStatus.resolvedProvider;

  if (!effectiveProvider) {
    if (input.allowDemoFallback === true) {
      return buildDeterministicDemoResult(input);
    }
    return {
      nextStatus: "failed",
      stepLabel: "Gagal: API Key AI belum diatur",
      transitionMessage:
        "Scriptwriter gagal: belum ada API Key AI (Gemini / Claude / OpenRouter) yang aktif. Tambahkan API Key di Pengaturan lalu klik \"Coba Generate Ulang\".",
      error: {
        code: "GEMINI_API_KEY_MISSING",
        message:
          "API Key AI belum diatur. Buka Pengaturan lalu simpan API Key Gemini, Claude, atau OpenAI/OpenRouter agar naskah dibuat oleh AI (bukan template statis).",
        retryable: true,
      },
    };
  }

  try {
    const aiResult =
      effectiveProvider === "gemini"
        ? await generateScriptWithGemini(brief, {
            ...geminiOptions,
            ...(resolvedGeminiKey ? { apiKey: resolvedGeminiKey } : {}),
          })
        : await generateScriptWithActiveLlm(brief, {
            ...geminiOptions,
            provider: effectiveProvider,
          });
    const outputRef = buildOutputRef("AI", task.projectId, slug, isApproved);
    const primaryHook = aiResult.hooks[0];

    const modelUsed = aiResult.modelUsed;
    const preset = getContentPresetById(brief.contentPresetId);
    const sanitizedAiScenes: ScriptScene[] = aiResult.scenes.map((scene) => ({
      ...scene,
      narration: sanitizeNarration(scene.narration, scene.label) || scene.narration,
      onScreenText:
        sanitizeOnScreenText(scene.onScreenText, scene.label, 5) || scene.onScreenText,
    }));
    const enrichedAiScenes: ScriptScene[] = preset
      ? sanitizedAiScenes.map((scene, index, arr) => {
          const isFirst = index === 0;
          const isLast = index === arr.length - 1;
          const fallbackLayout = isFirst
            ? "fullscreen"
            : isLast
              ? preset.preferredLayout === "fullscreen"
                ? "notes_callout"
                : "fullscreen"
              : preset.preferredLayout === "fullscreen" && index % 2 === 1
                ? "notes_callout"
                : preset.preferredLayout;
          const fallbackSfx = isFirst
            ? preset.id === "berita_tech"
              ? "news_sting"
              : "sub_drop"
            : isLast
              ? "sparkle_chime"
              : preset.defaultSfx;
          return {
            ...scene,
            voiceEmotion:
              scene.voiceEmotion ??
              preset.voiceEmotions[index % preset.voiceEmotions.length],
            voiceDirection:
              scene.voiceDirection ?? `${preset.shortLabel}: ${preset.languageStyle}`,
            layoutType: scene.layoutType ?? fallbackLayout,
            sfxTrigger: scene.sfxTrigger ?? fallbackSfx,
            media: scene.media ?? {
              kind: "gradient" as const,
              source: "gradient" as const,
              gradientPresetId: preset.gradientPresetId,
            },
          };
        })
      : sanitizedAiScenes;

    const artifact: ScriptDraftArtifact = {
      mode: "AI",
      model: modelUsed,
      modelUsed,
      projectId: task.projectId,
      topic: brief.topic.trim(),
      durationSeconds: brief.durationSeconds,
      tone: brief.tone,
      format: brief.format,
      ...(preset ? { contentPresetId: preset.id } : {}),
      hooks: aiResult.hooks,
      selectedHookId: primaryHook.id,
      scenes: enrichedAiScenes,
      totalDurationSeconds: aiResult.totalDurationSeconds,
      approved: isApproved,
      outputRef,
    };

    if (!isApproved) {
      return {
        nextStatus: "waiting_user",
        stepLabel: `AI: 3 alternatif hook & draf ${aiResult.scenes.length} scene (${modelUsed}) siap ditinjau CEO`,
        outputRef,
        outputMessage: `AI (${modelUsed}): Scriptwriter menghasilkan 3 alternatif hook dan ${aiResult.scenes.length} scene (${aiResult.totalDurationSeconds}d, gaya ${TONE_LABELS[brief.tone]}).`,
        transitionMessage:
          `AI (${modelUsed}): Draf 3 alternatif hook & naskah scene dari Gemini siap. Menunggu persetujuan CEO sebelum lanjut ke editing.`,
        artifact,
      };
    }

    return {
      nextStatus: "completed",
      stepLabel: `AI: Hook & ${aiResult.scenes.length} scene naskah final (${modelUsed}) disetujui CEO`,
      outputRef,
      outputMessage: `AI (${modelUsed}): Naskah final (${aiResult.hooks.length} alternatif hook, ${aiResult.scenes.length} scene, ${aiResult.totalDurationSeconds}d) terkunci.`,
      transitionMessage:
        `AI (${modelUsed}): Scriptwriter mengunci naskah final dari Gemini yang telah disetujui CEO.`,
      artifact,
    };
  } catch (error) {
    const taskError =
      effectiveProvider === "gemini"
        ? toGeminiTaskError(error, resolvedGeminiKey ?? undefined)
        : toMultiLlmTaskError(error);
    const providerDisplay =
      effectiveProvider === "claude"
        ? "Claude API"
        : effectiveProvider === "openai_compatible"
          ? "OpenAI-Compatible API"
          : "Gemini API";
    return {
      nextStatus: "failed",
      stepLabel: `AI: Gagal menyusun naskah (${taskError.code})`,
      transitionMessage: `AI: Scriptwriter gagal menghasilkan naskah via ${providerDisplay} — ${taskError.message}`,
      error: taskError,
    };
  }
}
